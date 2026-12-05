"""Logika modułu `votes`: oddawanie i cofanie głosów zaufania.

Waga głosu = poziom głosującego ograniczony `vote_weight_cap`; zapisywana w `content_votes.weight`,
więc cofnięcie głosu odejmuje dokładnie tyle, ile głos dodał.
"""

from fastapi import HTTPException, status
from sqlalchemy import case, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import Component, ContentVote, Device, Listing, User
from app.core.points import vote_weight_for
from app.core.trust import trust_rank
from app.modules.votes.schemas import VoteRequest, VoteResult

_ITEM_MODELS = {"component": Component, "device": Device, "listing": Listing}
_ITEM_LABELS = {"component": "komponentu", "device": "urządzenia", "listing": "ogłoszenia"}


def _owner_id(item: Component | Device | Listing) -> int:
    return item.user_id if isinstance(item, Listing) else item.created_by


async def _locked_item(db: AsyncSession, item_type: str, item_id: int) -> Component | Device | Listing:
    """Pobiera treść z blokadą wiersza (FOR UPDATE); brak lub usunięta → 404."""
    model = _ITEM_MODELS[item_type]
    query = select(model).where(model.id == item_id).with_for_update()
    if hasattr(model, "deleted_at"):
        query = query.where(model.deleted_at.is_(None))
    item = await db.scalar(query)
    if item is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, detail=f"Nie ma {_ITEM_LABELS[item_type]} o id {item_id}."
        )
    return item


async def _trust_points(db: AsyncSession, item_type: str, item_id: int) -> int:
    model = _ITEM_MODELS[item_type]
    return int(await db.scalar(select(model.trust_points).where(model.id == item_id)) or 0)


async def cast_vote(db: AsyncSession, user: User, data: VoteRequest) -> VoteResult:
    item = await _locked_item(db, data.item_type, data.item_id)
    if _owner_id(item) == user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Nie można głosować na własną treść.")

    existing = await db.scalar(
        select(ContentVote.id).where(
            ContentVote.user_id == user.id,
            ContentVote.item_type == data.item_type,
            ContentVote.item_id == data.item_id,
        )
    )
    if existing is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Już oddano głos na tę treść.")

    weight = vote_weight_for(user.points)
    model = _ITEM_MODELS[data.item_type]
    db.add(ContentVote(user_id=user.id, item_type=data.item_type, item_id=data.item_id, weight=weight))
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Już oddano głos na tę treść.") from exc
    await db.execute(
        update(model)
        .where(model.id == data.item_id)
        .values(trust_points=model.trust_points + weight)
        .execution_options(synchronize_session=False)
    )
    await db.commit()

    points = await _trust_points(db, data.item_type, data.item_id)
    return VoteResult(
        item_type=data.item_type,
        item_id=data.item_id,
        weight=weight,
        voted=True,
        trust_points=points,
        trust_rank=trust_rank(points),
    )


async def remove_vote(db: AsyncSession, user: User, data: VoteRequest) -> VoteResult:
    await _locked_item(db, data.item_type, data.item_id)
    vote = await db.scalar(
        select(ContentVote).where(
            ContentVote.user_id == user.id,
            ContentVote.item_type == data.item_type,
            ContentVote.item_id == data.item_id,
        )
    )
    if vote is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Nie oddano głosu na tę treść.")

    weight = vote.weight
    model = _ITEM_MODELS[data.item_type]
    await db.delete(vote)
    # Kolumna jest UNSIGNED, więc zamiast odejmowania poniżej zera ustawiamy 0.
    await db.execute(
        update(model)
        .where(model.id == data.item_id)
        .values(
            trust_points=case(
                (model.trust_points >= weight, model.trust_points - weight),
                else_=0,
            )
        )
        .execution_options(synchronize_session=False)
    )
    await db.commit()

    points = await _trust_points(db, data.item_type, data.item_id)
    return VoteResult(
        item_type=data.item_type,
        item_id=data.item_id,
        weight=weight,
        voted=False,
        trust_points=points,
        trust_rank=trust_rank(points),
    )
