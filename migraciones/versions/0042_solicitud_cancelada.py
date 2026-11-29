"""Solicitudes de adopción canceladas por el adoptante (#520).

Revisión: 0042
Anterior: 0041
Fecha: 2026-11-29

Aditiva: solo amplía el CHECK de estados con «cancelada» (no cambia ni borra filas). El motivo
opcional va en la columna razon, como los demás cierres. Bajar la revisión falla si ya hay
solicitudes canceladas: no se cambian en silencio.
"""
from collections.abc import Sequence

from alembic import op

revision: str = "0042"
down_revision: str | None = "0041"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ANTES = "'pendiente', 'visita', 'aprobada', 'rechazada', 'devuelta'"


def upgrade() -> None:
    op.drop_constraint("ck_solicitudes_estado", "solicitudes", type_="check")
    op.create_check_constraint("ck_solicitudes_estado", "solicitudes",
                               f"estado IN ({ANTES}, 'cancelada')")


def downgrade() -> None:
    op.drop_constraint("ck_solicitudes_estado", "solicitudes", type_="check")
    op.create_check_constraint("ck_solicitudes_estado", "solicitudes", f"estado IN ({ANTES})")
