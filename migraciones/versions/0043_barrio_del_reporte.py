"""Barrio del reporte (#528).

Revisión: 0043
Anterior: 0042
Fecha: 2026-11-29

Aditiva: una columna nueva y opcional (NULL) en reportes con el barrio que la persona eligió del
autocompletado de «Reportar». La comuna NO se borra: los reportes viejos la conservan y los nuevos
la dejan vacía. El downgrade solo quita la columna nueva.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0043"
down_revision: str | None = "0042"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("reportes", sa.Column("barrio", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("reportes", "barrio")
