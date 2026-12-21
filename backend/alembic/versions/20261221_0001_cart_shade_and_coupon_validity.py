"""include shade in cart_items unique key and extend built-in coupon validity

Revision ID: 20261221_0001
Revises: 20261211_0001
Create Date: 2026-12-21 00:00:00.000000
"""

from __future__ import annotations

from datetime import date

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = "20261221_0001"
down_revision = "20261211_0001"
branch_labels = None
depends_on = None

_EXTEND_CODES = ("FIRST100", "BULK10", "CEMENT50", "PAINT15", "FREESHIP", "LIGHT200")


def upgrade() -> None:
    # 1. Normalize NULL shades to '' and remove duplicate (user, product, variant, shade) rows.
    op.execute(sa.text("UPDATE cart_items SET shade = '' WHERE shade IS NULL"))
    # Dedupe before the new unique constraint: keep the highest-quantity row
    # per key (ties: latest id), drop the rest. Window functions work on
    # both PostgreSQL (prod) and SQLite (local/test).
    op.execute(
        sa.text(
            "DELETE FROM cart_items WHERE id NOT IN ("
            "SELECT id FROM ("
            "SELECT id, ROW_NUMBER() OVER ("
            "PARTITION BY user_id, product_id, variant_key, shade "
            "ORDER BY quantity DESC, id DESC"
            ") AS rn FROM cart_items"
            ") ranked WHERE rn = 1)"
        )
    )

    bind = op.get_bind()
    insp = sa.inspect(bind)
    existing_uqs = {uc["name"] for uc in insp.get_unique_constraints("cart_items")}

    with op.batch_alter_table("cart_items") as batch_op:
        batch_op.alter_column(
            "shade",
            existing_type=sa.String(length=100),
            nullable=False,
            server_default="",
        )
        if "uq_cart_items_user_product_variant" in existing_uqs:
            batch_op.drop_constraint("uq_cart_items_user_product_variant", type_="unique")
        if "uq_cart_items_user_product_variant_shade" not in existing_uqs:
            batch_op.create_unique_constraint(
                "uq_cart_items_user_product_variant_shade",
                ["user_id", "product_id", "variant_key", "shade"],
            )

    # 2. Extend seeded platform_coupons through 2027-12-31 and uncap FIRST100 single-use bottleneck.
    coupons = sa.table(
        "platform_coupons",
        sa.column("code", sa.String()),
        sa.column("valid_till", sa.Date()),
        sa.column("usage_limit", sa.Integer()),
    )
    op.execute(
        coupons.update()
        .where(
            coupons.c.code.in_(_EXTEND_CODES),
            sa.or_(
                coupons.c.valid_till.is_(None),
                coupons.c.valid_till <= date(2026, 12, 31),
            ),
        )
        .values(valid_till=date(2027, 12, 31))
    )
    op.execute(
        coupons.update()
        .where(coupons.c.code == "FIRST100", coupons.c.usage_limit == 1)
        .values(usage_limit=1000)
    )


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    existing_uqs = {uc["name"] for uc in insp.get_unique_constraints("cart_items")}

    with op.batch_alter_table("cart_items") as batch_op:
        if "uq_cart_items_user_product_variant_shade" in existing_uqs:
            batch_op.drop_constraint("uq_cart_items_user_product_variant_shade", type_="unique")
        if "uq_cart_items_user_product_variant" not in existing_uqs:
            batch_op.create_unique_constraint(
                "uq_cart_items_user_product_variant",
                ["user_id", "product_id", "variant_key"],
            )
        batch_op.alter_column(
            "shade",
            existing_type=sa.String(length=100),
            nullable=True,
            server_default=None,
        )
