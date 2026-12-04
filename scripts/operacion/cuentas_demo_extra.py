"""#551: cuántas cuentas del dominio de demostración hay en la base que NO son de app/demo.py.

    NEON_DATABASE_URL=... python -m scripts.operacion.cuentas_demo_extra

Lo usa `.github/workflows/cuentas-demo.yml` (manual) con el secreto NEON_DATABASE_URL. Solo lee
e imprime dos números (de más y cuántas siguen activas): nunca correos, nombres ni secretos, y
no cambia nada. Antes del arreglo, cualquiera podía registrarse como loquesea@demo.patitas.co.
"""
from __future__ import annotations

import os
import sys
from collections.abc import Iterable

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from app.demo import DOMINIO, es_cuenta_demo, es_dominio_demo


def contar(cuentas: Iterable[tuple[str, bool]]) -> tuple[int, int]:
    """(de más, de más y activas) entre pares (correo, activo)."""
    extra = [activo for correo, activo in cuentas
             if es_dominio_demo(correo) and not es_cuenta_demo(correo)]
    return len(extra), sum(extra)


def leer(motor: Engine) -> tuple[int, int]:
    with motor.connect() as conexion:
        filas = conexion.execute(
            text("SELECT correo, activo FROM usuarios WHERE lower(correo) LIKE :dominio"),
            {"dominio": f"%{DOMINIO}"})
        return contar((correo, activo) for correo, activo in filas)


def _url_sqlalchemy(url: str) -> str:
    for prefijo in ("postgresql://", "postgres://"):
        if url.startswith(prefijo):
            return "postgresql+psycopg://" + url.removeprefix(prefijo)
    return url


def main() -> int:
    url = os.environ.get("NEON_DATABASE_URL", "")
    if not url:
        print("::warning::Falta NEON_DATABASE_URL: no se revisó nada.")
        return 0
    extra, activas = leer(create_engine(_url_sqlalchemy(url)))
    print(f"Cuentas @{DOMINIO} que no son de app/demo.py: {extra} (activas: {activas}).")
    if activas:
        print(f"::error::Hay {activas} cuenta(s) de demostración de más activas: revisar (#551).")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
