"""Logika modułu `forum`: wątki, posty, punkty `forum_post_added` za każdy nowy post."""

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import ForumPost, ForumThread, User
from app.core.pagination import Page, PageParams
from app.core.points import award, level_for
from app.modules.forum.schemas import (
    PostCreate,
    PostOut,
    ThreadCreate,
    ThreadDetail,
    ThreadSummary,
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


async def list_threads(db: AsyncSession, page: PageParams) -> Page[ThreadSummary]:
    stats = (
        select(
            ForumPost.thread_id.label("thread_id"),
            func.count(ForumPost.id).label("post_count"),
            func.max(ForumPost.created_at).label("last_post_at"),
        )
        .group_by(ForumPost.thread_id)
        .subquery()
    )
    last_activity = func.coalesce(stats.c.last_post_at, ForumThread.created_at)
    rows = await db.execute(
        select(ForumThread, User.username, func.coalesce(stats.c.post_count, 0), last_activity)
        .join(User, User.id == ForumThread.author_id)
        .outerjoin(stats, stats.c.thread_id == ForumThread.id)
        .order_by(last_activity.desc(), ForumThread.id.desc())
        .limit(page.limit)
        .offset(page.offset)
    )
    total = await db.scalar(select(func.count()).select_from(ForumThread))
    items = [
        ThreadSummary(
            id=thread.id,
            title=thread.title,
            author=username,
            reply_count=max(int(post_count) - 1, 0),
            created_at=thread.created_at,
            last_post_at=last_post_at,
        )
        for thread, username, post_count, last_post_at in rows
    ]
    return Page(items=items, total=total or 0, limit=page.limit, offset=page.offset)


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
    return ThreadDetail(
        id=thread.id,
        title=thread.title,
        author=author,
        created_at=thread.created_at,
        posts=[_post_out(post, user) for post, user in posts],
    )


async def create_thread(db: AsyncSession, user: User, data: ThreadCreate) -> ThreadDetail:
    thread = ForumThread(author_id=user.id, title=data.title)
    db.add(thread)
    await db.flush()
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
