"""Logika modułu `forum`: wątki z tagami, posty, punkty `forum_post_added` za każdy nowy post."""

from collections.abc import Iterable

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import ForumPost, ForumThread, ForumThreadTag, User
from app.core.pagination import Page, PageParams
from app.core.points import award, level_for
from app.modules.forum.schemas import (
    PostCreate,
    PostOut,
    TagCount,
    ThreadCreate,
    ThreadDetail,
    ThreadSort,
    ThreadSummary,
    normalize_tag,
    normalize_tags,
)


def _post_out(post: ForumPost, author: User) -> PostOut:
    return PostOut(
        id=post.id,
        thread_id=post.thread_id,
        author=author.username,
        author_level=level_for(author.points),
        content=post.content,
        created_at=post.created_at,
        updated_at=post.updated_at,
    )


async def _tags_by_thread(db: AsyncSession, thread_ids: Iterable[int]) -> dict[int, list[str]]:
    """Tagi wątków w kolejności dodania."""
    ids = list(thread_ids)
    tags: dict[int, list[str]] = {thread_id: [] for thread_id in ids}
    if not ids:
        return tags
    rows = await db.execute(
        select(ForumThreadTag.thread_id, ForumThreadTag.tag)
        .where(ForumThreadTag.thread_id.in_(ids))
        .order_by(ForumThreadTag.id)
    )
    for thread_id, tag in rows:
        tags[thread_id].append(tag)
    return tags


async def list_threads(
    db: AsyncSession,
    page: PageParams,
    *,
    tags: list[str] | None = None,
    q: str | None = None,
    sort: ThreadSort = "active",
) -> Page[ThreadSummary]:
    """Wątki z filtrami: wszystkie podane tagi naraz, fraza w tytule albo tagach, sortowanie.

    `unanswered` zostawia tylko wątki bez odpowiedzi (sam pierwszy post), najnowsze pierwsze.
    """
    stats = (
        select(
            ForumPost.thread_id.label("thread_id"),
            func.count(ForumPost.id).label("post_count"),
            func.max(ForumPost.created_at).label("last_post_at"),
        )
        .group_by(ForumPost.thread_id)
        .subquery()
    )
    post_count = func.coalesce(stats.c.post_count, 0)
    last_activity = func.coalesce(stats.c.last_post_at, ForumThread.created_at)

    conditions = []
    wanted = normalize_tags(tags or [])
    if wanted:
        with_all_tags = (
            select(ForumThreadTag.thread_id)
            .where(ForumThreadTag.tag.in_(wanted))
            .group_by(ForumThreadTag.thread_id)
            .having(func.count(func.distinct(ForumThreadTag.tag)) == len(wanted))
        )
        conditions.append(ForumThread.id.in_(with_all_tags))
    needle = (q or "").strip()
    if needle:
        matches = [ForumThread.title.contains(needle, autoescape=True)]
        tag_needle = normalize_tag(needle)
        if tag_needle:
            matches.append(
                ForumThread.id.in_(
                    select(ForumThreadTag.thread_id).where(ForumThreadTag.tag.contains(tag_needle, autoescape=True))
                )
            )
        conditions.append(or_(*matches))
    if sort == "unanswered":
        conditions.append(post_count <= 1)

    order_by = {
        "active": (last_activity.desc(), ForumThread.id.desc()),
        "newest": (ForumThread.created_at.desc(), ForumThread.id.desc()),
        "popular": (post_count.desc(), last_activity.desc(), ForumThread.id.desc()),
        "unanswered": (ForumThread.created_at.desc(), ForumThread.id.desc()),
    }[sort]

    base = (
        select(ForumThread, User.username, post_count, last_activity)
        .join(User, User.id == ForumThread.author_id)
        .outerjoin(stats, stats.c.thread_id == ForumThread.id)
        .where(*conditions)
    )
    rows = (await db.execute(base.order_by(*order_by).limit(page.limit).offset(page.offset))).all()
    total = await db.scalar(select(func.count()).select_from(base.subquery()))
    tags_by_thread = await _tags_by_thread(db, (thread.id for thread, *_ in rows))
    items = [
        ThreadSummary(
            id=thread.id,
            title=thread.title,
            author=username,
            reply_count=max(int(count) - 1, 0),
            tags=tags_by_thread[thread.id],
            created_at=thread.created_at,
            last_post_at=last_post_at,
        )
        for thread, username, count, last_post_at in rows
    ]
    return Page(items=items, total=total or 0, limit=page.limit, offset=page.offset)


async def list_tags(db: AsyncSession, limit: int) -> list[TagCount]:
    """Najpopularniejsze tagi (najwięcej wątków pierwsze, potem alfabetycznie)."""
    thread_count = func.count(ForumThreadTag.thread_id)
    rows = await db.execute(
        select(ForumThreadTag.tag, thread_count)
        .group_by(ForumThreadTag.tag)
        .order_by(thread_count.desc(), ForumThreadTag.tag)
        .limit(limit)
    )
    return [TagCount(tag=tag, thread_count=count) for tag, count in rows]


async def get_thread(db: AsyncSession, thread_id: int) -> ThreadDetail:
    row = (
        await db.execute(
            select(ForumThread, User.username)
            .join(User, User.id == ForumThread.author_id)
            .where(ForumThread.id == thread_id)
            .execution_options(populate_existing=True)
        )
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma wątku o id {thread_id}.")
    thread, author = row
    posts = await db.execute(
        select(ForumPost, User)
        .join(User, User.id == ForumPost.author_id)
        .where(ForumPost.thread_id == thread_id)
        .order_by(ForumPost.created_at, ForumPost.id)
        .execution_options(populate_existing=True)
    )
    tags = await _tags_by_thread(db, [thread.id])
    return ThreadDetail(
        id=thread.id,
        title=thread.title,
        author=author,
        tags=tags[thread.id],
        created_at=thread.created_at,
        posts=[_post_out(post, user) for post, user in posts],
    )


async def create_thread(db: AsyncSession, user: User, data: ThreadCreate) -> ThreadDetail:
    thread = ForumThread(author_id=user.id, title=data.title)
    db.add(thread)
    await db.flush()
    db.add_all(ForumThreadTag(thread_id=thread.id, tag=tag) for tag in data.tags)
    post = ForumPost(thread_id=thread.id, author_id=user.id, content=data.content)
    db.add(post)
    await db.flush()
    await award(db, user.id, "forum_post_added", ref_id=post.id)
    await db.commit()
    return await get_thread(db, thread.id)


async def _post_with_author(db: AsyncSession, post_id: int) -> PostOut:
    post, author = (
        await db.execute(
            select(ForumPost, User)
            .join(User, User.id == ForumPost.author_id)
            .where(ForumPost.id == post_id)
            .execution_options(populate_existing=True)
        )
    ).one()
    return _post_out(post, author)


async def add_post(db: AsyncSession, user: User, thread_id: int, data: PostCreate) -> PostOut:
    exists = await db.scalar(select(ForumThread.id).where(ForumThread.id == thread_id))
    if exists is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma wątku o id {thread_id}.")
    post = ForumPost(thread_id=thread_id, author_id=user.id, content=data.content)
    db.add(post)
    await db.flush()
    await award(db, user.id, "forum_post_added", ref_id=post.id)
    await db.commit()
    return await _post_with_author(db, post.id)


async def _own_post(db: AsyncSession, user: User, post_id: int) -> ForumPost:
    post = await db.scalar(select(ForumPost).where(ForumPost.id == post_id))
    if post is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma posta o id {post_id}.")
    if post.author_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Można zmieniać tylko własne posty.")
    return post


async def edit_post(db: AsyncSession, user: User, post_id: int, data: PostCreate) -> PostOut:
    post = await _own_post(db, user, post_id)
    post.content = data.content
    await db.commit()
    return await _post_with_author(db, post_id)


async def delete_post(db: AsyncSession, user: User, post_id: int) -> None:
    """Usuwa post (punkty zostają). Wątek bez żadnego posta też jest usuwany."""
    post = await _own_post(db, user, post_id)
    thread_id = post.thread_id
    await db.delete(post)
    await db.flush()
    remaining = await db.scalar(
        select(func.count()).select_from(ForumPost).where(ForumPost.thread_id == thread_id)
    )
    if not remaining:
        thread = await db.get(ForumThread, thread_id)
        if thread is not None:
            await db.delete(thread)
    await db.commit()
