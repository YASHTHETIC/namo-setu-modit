"""add standalone product lookup indexes on slug and sku

Revision ID: 20261211_0001
Revises: 20261022_0001
Create Date: 2026-12-11 00:00:00.000000
"""

from __future__ import annotations

from alembic import op

# revision identifiers, used by Alembic.
revision = "20261211_0001"
down_revision = "20261022_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_products_slug", "products", ["slug"], unique=False, if_not_exists=True)
    op.create_index("ix_products_sku", "products", ["sku"], unique=False, if_not_exists=True)


def downgrade() -> None:
    op.drop_index("ix_products_sku", table_name="products", if_exists=True)
    op.drop_index("ix_products_slug", table_name="products", if_exists=True)
