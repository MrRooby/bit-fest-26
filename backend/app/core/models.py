"""Modele SQLAlchemy mapujące tabele z `db/schema.sql`.

Tabele tworzy wyłącznie `db/schema.sql` (bez migracji i bez `create_all`). Przy zmianie schematu
trzeba zmienić oba miejsca. Kolumny z wartością domyślną w bazie mają `server_default`,
żeby wartości ustawiała MariaDB.
"""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    CHAR,
    DECIMAL,
    TEXT,
    VARCHAR,
    Boolean,
    DateTime,
    Enum,
    ForeignKey,
    text,
)
from sqlalchemy.dialects.mysql import BIGINT, INTEGER, MEDIUMBLOB, MEDIUMTEXT, TINYINT
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

ID = BIGINT(unsigned=True)
UINT = INTEGER(unsigned=True)

NOW = text("CURRENT_TIMESTAMP")
NOW_ON_UPDATE = text("CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP")

LISTING_TYPES = ("give", "seek", "sell", "trade")
POINT_ACTIONS = (
    "instruction_added",
    "component_added",
    "device_added",
    "doc_added",
    "forum_post_added",
    "listing_added",
    "item_sold",
    "item_bought",
)
VOTE_ITEM_TYPES = ("component", "device", "listing")
PRICE_ITEM_TYPES = ("component", "device")
PRICE_PERIODS = ("week", "month", "all")
IMAGE_ITEM_TYPES = ("component", "device", "listing", "instruction", "user")


class Base(DeclarativeBase):
    pass


def _created() -> Mapped[datetime]:
    return mapped_column(DateTime, nullable=False, server_default=NOW)


def _updated() -> Mapped[datetime]:
    return mapped_column(DateTime, nullable=False, server_default=NOW_ON_UPDATE)


def _deleted() -> Mapped[datetime | None]:
    return mapped_column(DateTime, nullable=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(VARCHAR(50), nullable=False, unique=True)
    email: Mapped[str] = mapped_column(VARCHAR(255), nullable=False, unique=True)
    # Bez logowania w MVP: nowe konta dostają "!" (nie da się na nie zalogować hasłem).
    password_hash: Mapped[str] = mapped_column(VARCHAR(255), nullable=False, default="!")
    points: Mapped[int] = mapped_column(UINT, nullable=False, server_default=text("0"), default=0)
    created_at: Mapped[datetime] = _created()


class Component(Base):
    __tablename__ = "components"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    part_number: Mapped[str] = mapped_column(VARCHAR(100), nullable=False)
    name: Mapped[str] = mapped_column(VARCHAR(255), nullable=False)
    manufacturer: Mapped[str | None] = mapped_column(VARCHAR(255))
    category: Mapped[str | None] = mapped_column(VARCHAR(100))
    description: Mapped[str | None] = mapped_column(TEXT)
    manufacturer_doc_url: Mapped[str | None] = mapped_column(VARCHAR(2048))
    alldatasheet_url: Mapped[str | None] = mapped_column(VARCHAR(2048))
    trust_points: Mapped[int] = mapped_column(UINT, nullable=False, server_default=text("0"), default=0)
    created_by: Mapped[int] = mapped_column(ID, ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()
    deleted_at: Mapped[datetime | None] = _deleted()


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    manufacturer: Mapped[str] = mapped_column(VARCHAR(255), nullable=False)
    model: Mapped[str] = mapped_column(VARCHAR(255), nullable=False)
    category: Mapped[str | None] = mapped_column(VARCHAR(100))
    description: Mapped[str | None] = mapped_column(TEXT)
    manufacturer_doc_url: Mapped[str | None] = mapped_column(VARCHAR(2048))
    trust_points: Mapped[int] = mapped_column(UINT, nullable=False, server_default=text("0"), default=0)
    created_by: Mapped[int] = mapped_column(ID, ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()
    deleted_at: Mapped[datetime | None] = _deleted()


class DeviceTradeName(Base):
    __tablename__ = "device_trade_names"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(ID, ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    trade_name: Mapped[str] = mapped_column(VARCHAR(255), nullable=False)
    updated_at: Mapped[datetime] = _updated()
    deleted_at: Mapped[datetime | None] = _deleted()


class DeviceEan(Base):
    __tablename__ = "device_eans"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(ID, ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    ean: Mapped[str] = mapped_column(CHAR(13), nullable=False)
    updated_at: Mapped[datetime] = _updated()
    deleted_at: Mapped[datetime | None] = _deleted()


class DeviceComponent(Base):
    __tablename__ = "device_components"

    device_id: Mapped[int] = mapped_column(ID, ForeignKey("devices.id", ondelete="CASCADE"), primary_key=True)
    component_id: Mapped[int] = mapped_column(ID, ForeignKey("components.id", ondelete="CASCADE"), primary_key=True)
    quantity: Mapped[int] = mapped_column(UINT, nullable=False, server_default=text("1"), default=1)
    updated_at: Mapped[datetime] = _updated()
    deleted_at: Mapped[datetime | None] = _deleted()


class Instruction(Base):
    __tablename__ = "instructions"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(VARCHAR(255), nullable=False)
    content: Mapped[str] = mapped_column(MEDIUMTEXT, nullable=False)
    author_id: Mapped[int] = mapped_column(ID, ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()
    deleted_at: Mapped[datetime | None] = _deleted()


class InstructionComponent(Base):
    __tablename__ = "instruction_components"

    instruction_id: Mapped[int] = mapped_column(ID, ForeignKey("instructions.id", ondelete="CASCADE"), primary_key=True)
    component_id: Mapped[int] = mapped_column(ID, ForeignKey("components.id", ondelete="CASCADE"), primary_key=True)
    quantity: Mapped[int] = mapped_column(UINT, nullable=False, server_default=text("1"), default=1)
    updated_at: Mapped[datetime] = _updated()
    deleted_at: Mapped[datetime | None] = _deleted()


class InventoryItem(Base):
    """Pozycja zapasu: dokładnie jedno z `component_id` / `device_id` (CHECK w bazie)."""

    __tablename__ = "inventory_items"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    component_id: Mapped[int | None] = mapped_column(ID, ForeignKey("components.id"))
    device_id: Mapped[int | None] = mapped_column(ID, ForeignKey("devices.id"))
    quantity: Mapped[int] = mapped_column(UINT, nullable=False, server_default=text("1"), default=1)
    is_public: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("1"), default=True)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class Listing(Base):
    """Ogłoszenie (market i mapa w jednej tabeli)."""

    __tablename__ = "listings"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ID, ForeignKey("users.id"), nullable=False)
    type: Mapped[str] = mapped_column(Enum(*LISTING_TYPES, name="listing_type"), nullable=False)
    title: Mapped[str] = mapped_column(VARCHAR(255), nullable=False)
    description: Mapped[str | None] = mapped_column(TEXT)
    component_id: Mapped[int | None] = mapped_column(ID, ForeignKey("components.id"))
    device_id: Mapped[int | None] = mapped_column(ID, ForeignKey("devices.id"))
    price: Mapped[Decimal | None] = mapped_column(DECIMAL(10, 2))
    latitude: Mapped[Decimal | None] = mapped_column(DECIMAL(9, 6))
    longitude: Mapped[Decimal | None] = mapped_column(DECIMAL(9, 6))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("1"), default=True)
    trust_points: Mapped[int] = mapped_column(UINT, nullable=False, server_default=text("0"), default=0)
    sold_price: Mapped[Decimal | None] = mapped_column(DECIMAL(10, 2))
    buyer_id: Mapped[int | None] = mapped_column(ID, ForeignKey("users.id"))
    sold_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class Fault(Base):
    """Usterka egzemplarza: dokładnie jedno z `inventory_item_id` / `listing_id` (CHECK w bazie)."""

    __tablename__ = "faults"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    inventory_item_id: Mapped[int | None] = mapped_column(ID, ForeignKey("inventory_items.id", ondelete="CASCADE"))
    listing_id: Mapped[int | None] = mapped_column(ID, ForeignKey("listings.id", ondelete="CASCADE"))
    component_id: Mapped[int | None] = mapped_column(ID, ForeignKey("components.id"))
    description: Mapped[str] = mapped_column(TEXT, nullable=False)
    created_at: Mapped[datetime] = _created()


class ForumThread(Base):
    __tablename__ = "forum_threads"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    author_id: Mapped[int] = mapped_column(ID, ForeignKey("users.id"), nullable=False)
    title: Mapped[str] = mapped_column(VARCHAR(255), nullable=False)
    created_at: Mapped[datetime] = _created()


class ForumPost(Base):
    __tablename__ = "forum_posts"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    thread_id: Mapped[int] = mapped_column(ID, ForeignKey("forum_threads.id", ondelete="CASCADE"), nullable=False)
    author_id: Mapped[int] = mapped_column(ID, ForeignKey("users.id"), nullable=False)
    content: Mapped[str] = mapped_column(TEXT, nullable=False)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()


class ForumThreadTag(Base):
    __tablename__ = "forum_thread_tags"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    thread_id: Mapped[int] = mapped_column(ID, ForeignKey("forum_threads.id", ondelete="CASCADE"), nullable=False)
    tag: Mapped[str] = mapped_column(VARCHAR(40), nullable=False)


class PointEvent(Base):
    __tablename__ = "point_events"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    action: Mapped[str] = mapped_column(Enum(*POINT_ACTIONS, name="point_action"), nullable=False)
    ref_id: Mapped[int | None] = mapped_column(ID)
    points: Mapped[int] = mapped_column(UINT, nullable=False)
    created_at: Mapped[datetime] = _created()


class PriceStat(Base):
    __tablename__ = "price_stats"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    item_type: Mapped[str] = mapped_column(Enum(*PRICE_ITEM_TYPES, name="price_item_type"), nullable=False)
    item_id: Mapped[int] = mapped_column(ID, nullable=False)
    period: Mapped[str] = mapped_column(Enum(*PRICE_PERIODS, name="price_period"), nullable=False)
    median_price: Mapped[Decimal | None] = mapped_column(DECIMAL(10, 2))
    sales_count: Mapped[int] = mapped_column(UINT, nullable=False, server_default=text("0"), default=0)
    computed_at: Mapped[datetime] = _created()


class ContentVote(Base):
    __tablename__ = "content_votes"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    item_type: Mapped[str] = mapped_column(Enum(*VOTE_ITEM_TYPES, name="vote_item_type"), nullable=False)
    item_id: Mapped[int] = mapped_column(ID, nullable=False)
    weight: Mapped[int] = mapped_column(TINYINT(unsigned=True), nullable=False, server_default=text("1"), default=1)
    created_at: Mapped[datetime] = _created()


class Image(Base):
    __tablename__ = "images"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    item_type: Mapped[str] = mapped_column(Enum(*IMAGE_ITEM_TYPES, name="image_item_type"), nullable=False)
    item_id: Mapped[int] = mapped_column(ID, nullable=False)
    data: Mapped[bytes] = mapped_column(MEDIUMBLOB, nullable=False)
    mime_type: Mapped[str] = mapped_column(VARCHAR(50), nullable=False)
    source_url: Mapped[str | None] = mapped_column(VARCHAR(2048))
    author: Mapped[str | None] = mapped_column(VARCHAR(255))
    license: Mapped[str | None] = mapped_column(VARCHAR(100))
    uploaded_by: Mapped[int] = mapped_column(ID, ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _updated()
    deleted_at: Mapped[datetime | None] = _deleted()


class Message(Base):
    """Wiadomość czatu przy ogłoszeniu (jak na OLX): rozmowa = ogłoszenie + dwie osoby."""

    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(ID, primary_key=True, autoincrement=True)
    listing_id: Mapped[int] = mapped_column(ID, ForeignKey("listings.id", ondelete="CASCADE"), nullable=False)
    sender_id: Mapped[int] = mapped_column(ID, ForeignKey("users.id"), nullable=False)
    recipient_id: Mapped[int] = mapped_column(ID, ForeignKey("users.id"), nullable=False)
    body: Mapped[str] = mapped_column(TEXT, nullable=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = _created()
