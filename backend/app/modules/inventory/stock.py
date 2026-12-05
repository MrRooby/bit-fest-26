"""Zapytania o zapas liczony po komponentach (luzem + z urządzeń przez `device_components`).

Wspólne dla `/inventory/buildable` i `/instructions/{id}/missing`. Urządzenie w zapasie liczy się
jako zestaw jego komponentów: ilość = `inventory_items.quantity` x `device_components.quantity`.
Pomijane są usunięte (miękko) urządzenia i wpisy `device_components`.
"""

from dataclasses import dataclass

from sqlalchemy import bindparam, text
from sqlalchemy.ext.asyncio import AsyncSession

# Zapas użytkownika :uid jako (component_id, qty). Do użycia w klauzuli WITH.
USER_STOCK_CTE = """
user_stock AS (
    SELECT s.component_id, SUM(s.qty) AS qty
    FROM (
        SELECT ii.component_id, ii.quantity AS qty
        FROM inventory_items ii
        WHERE ii.user_id = :uid AND ii.component_id IS NOT NULL
        UNION ALL
        SELECT dc.component_id, ii.quantity * dc.quantity AS qty
        FROM inventory_items ii
        JOIN devices d ON d.id = ii.device_id AND d.deleted_at IS NULL
        JOIN device_components dc ON dc.device_id = ii.device_id AND dc.deleted_at IS NULL
        WHERE ii.user_id = :uid
    ) s
    GROUP BY s.component_id
)
"""

# Wymagania aktywnych instrukcji (bez usuniętych instrukcji, wpisów i komponentów).
REQUIREMENTS_CTE = """
requirements AS (
    SELECT ic.instruction_id, ic.component_id, ic.quantity
    FROM instruction_components ic
    JOIN instructions i ON i.id = ic.instruction_id AND i.deleted_at IS NULL
    JOIN components c ON c.id = ic.component_id AND c.deleted_at IS NULL
    WHERE ic.deleted_at IS NULL
)
"""


async def user_stock(db: AsyncSession, user_id: int, component_ids: list[int]) -> dict[int, int]:
    """Ilość posiadanych sztuk każdego z podanych komponentów (luzem + z urządzeń)."""
    if not component_ids:
        return {}
    stmt = text(
        f"WITH {USER_STOCK_CTE} SELECT component_id, qty FROM user_stock WHERE component_id IN :ids"
    ).bindparams(bindparam("ids", expanding=True))
    rows = await db.execute(stmt, {"uid": user_id, "ids": component_ids})
    return {int(r.component_id): int(r.qty) for r in rows}


@dataclass
class Holder:
    component_id: int
    username: str
    quantity: int
    device_id: int | None
    device_manufacturer: str | None
    device_model: str | None


async def public_holders(db: AsyncSession, user_id: int, component_ids: list[int]) -> list[Holder]:
    """Inni użytkownicy z publicznym zapasem podanych komponentów (luzem albo w urządzeniach)."""
    if not component_ids:
        return []
    stmt = text(
        """
        SELECT x.component_id, u.username, x.qty, d.id AS device_id,
               d.manufacturer AS device_manufacturer, d.model AS device_model
        FROM (
            SELECT ii.user_id, ii.component_id, ii.quantity AS qty, NULL AS device_id
            FROM inventory_items ii
            WHERE ii.is_public = TRUE AND ii.user_id <> :uid AND ii.component_id IN :ids
            UNION ALL
            SELECT ii.user_id, dc.component_id, ii.quantity * dc.quantity AS qty, ii.device_id
            FROM inventory_items ii
            JOIN devices dv ON dv.id = ii.device_id AND dv.deleted_at IS NULL
            JOIN device_components dc ON dc.device_id = ii.device_id AND dc.deleted_at IS NULL
            WHERE ii.is_public = TRUE AND ii.user_id <> :uid AND dc.component_id IN :ids
        ) x
        JOIN users u ON u.id = x.user_id
        LEFT JOIN devices d ON d.id = x.device_id
        ORDER BY x.component_id, x.qty DESC, u.username
        """
    ).bindparams(bindparam("ids", expanding=True))
    rows = await db.execute(stmt, {"uid": user_id, "ids": component_ids})
    return [
        Holder(
            component_id=int(r.component_id),
            username=r.username,
            quantity=int(r.qty),
            device_id=r.device_id,
            device_manufacturer=r.device_manufacturer,
            device_model=r.device_model,
        )
        for r in rows
    ]
