"""Lo que vio el detector del teléfono en el reporte (#532).

Revisión: 0044
Anterior: 0043
Fecha: 2026-11-29

Aditiva: columnas nuevas y opcionales (NULL) en reportes; los reportes de antes quedan sin dato.
- animal_detectado: perro, gato, ninguno o sin_analizar (CHECK);
- animal_confianza: la confianza máxima (0 a 1);
- foto_cajas: los recuadros de la foto (JSONB, en proporción de 0 a 1);
- video_visible, video_luz, video_nitidez, video_duracion: % de cuadros con el animal y las notas
  de calidad del video (0 a 1).
El downgrade solo quita estas columnas.
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0044"
down_revision: str | None = "0043"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NOTAS = ("animal_confianza", "video_visible", "video_luz", "video_nitidez", "video_duracion")


def upgrade() -> None:
    op.add_column("reportes", sa.Column("animal_detectado", sa.String(12), nullable=True))
    for nombre in NOTAS:
        op.add_column("reportes", sa.Column(nombre, sa.Double(), nullable=True))
    op.add_column("reportes", sa.Column("foto_cajas", JSONB(), nullable=True))
    op.create_check_constraint(
        "ck_reportes_animal_detectado", "reportes",
        "animal_detectado IN ('perro', 'gato', 'ninguno', 'sin_analizar')")


def downgrade() -> None:
    op.drop_constraint("ck_reportes_animal_detectado", "reportes", type_="check")
    for nombre in ("foto_cajas", *NOTAS, "animal_detectado"):
        op.drop_column("reportes", nombre)
