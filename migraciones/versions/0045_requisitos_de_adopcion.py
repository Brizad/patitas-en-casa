"""Requisitos de salud para publicar en adopción, RN-09 (#558).

Revisión: 0045
Anterior: 0044
Fecha: 2026-12-04

Aditiva: columnas nuevas y opcionales (NULL) en animales; los animales de antes quedan sin dato.
- esterilizacion_programada: fecha en que se esterilizará (si aún no se esterilizó);
- concepto_apto: concepto del veterinario (true apto, false no apto, NULL sin concepto);
- concepto_por y concepto_en: quién lo dio y cuándo (CHECK: concepto y fecha juntos o ninguno).
El downgrade solo quita estas columnas.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0045"
down_revision: str | None = "0044"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("animales", sa.Column("esterilizacion_programada", sa.Date(), nullable=True))
    op.add_column("animales", sa.Column("concepto_apto", sa.Boolean(), nullable=True))
    op.add_column("animales", sa.Column("concepto_por", sa.Text(), nullable=True))
    op.add_column("animales", sa.Column("concepto_en", sa.DateTime(timezone=True), nullable=True))
    op.create_check_constraint("ck_animales_concepto_completo", "animales",
                               "(concepto_apto IS NULL) = (concepto_en IS NULL)")


def downgrade() -> None:
    op.drop_constraint("ck_animales_concepto_completo", "animales", type_="check")
    for nombre in ("concepto_en", "concepto_por", "concepto_apto", "esterilizacion_programada"):
        op.drop_column("animales", nombre)
