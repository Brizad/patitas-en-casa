"""#558: cuántos animales publicados en adopción NO cumplen RN-09 (no se despublican solos).

    NEON_DATABASE_URL=... python -m scripts.operacion.publicados_sin_rn09

Lo usa `.github/workflows/publicados-rn09.yml` (manual, después de la migración 0045) con el
secreto NEON_DATABASE_URL. Solo lee e imprime números (publicados, cuántos no cumplen, cuántos son
de la demo y cuántos por requisito): nunca nombres, correos ni secretos, y no cambia nada.
"""
from __future__ import annotations

import os
import sys
from collections import Counter
from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from app.adopciones.requisitos import requisitos_de_publicacion
from app.demo import correo
from app.dominio.modelos import Animal, Especie
from scripts.operacion.cuentas_demo_extra import _url_sqlalchemy

CONSULTA = text("""
    SELECT a.nombre, a.especie, a.estado_salud, a.vacunado, a.esterilizado,
           a.esterilizacion_programada, a.concepto_apto,
           (SELECT count(*) FROM historial_clinico h WHERE h.animal_id = a.id) AS notas,
           EXISTS (SELECT 1 FROM historial_clinico h WHERE h.animal_id = a.id
                   AND h.autor = :vet_demo AND h.texto LIKE 'Ingreso de %') AS de_demo
    FROM animales a JOIN publicaciones p ON p.animal_id = a.id
    WHERE p.estado = 'disponible'""")


def contar(publicados: Iterable[tuple[Animal, int, bool]], hoy: date) -> dict:
    """Totales a partir de (animal, notas clínicas, es de la demo)."""
    total = no_cumplen = de_demo = 0
    por_requisito: Counter[str] = Counter()
    for animal, notas, es_demo in publicados:
        total += 1
        faltan = [r.clave for r in requisitos_de_publicacion(animal, notas, hoy) if not r.cumple]
        if faltan:
            no_cumplen += 1
            de_demo += es_demo
            por_requisito.update(faltan)
    return {"publicados": total, "no_cumplen": no_cumplen, "de_la_demo": de_demo,
            "por_requisito": dict(por_requisito)}


def leer(motor: Engine, hoy: date) -> dict:
    with motor.connect() as conexion:
        filas = conexion.execute(CONSULTA, {"vet_demo": correo("veterinaria")}).mappings()
        return contar(((Animal(f["nombre"], Especie(f["especie"]), f["estado_salud"],
                               vacunado=f["vacunado"], esterilizado=f["esterilizado"],
                               esterilizacion_programada=f["esterilizacion_programada"],
                               concepto_apto=f["concepto_apto"]), f["notas"], f["de_demo"])
                        for f in filas), hoy)


def main() -> int:
    url = os.environ.get("NEON_DATABASE_URL", "")
    if not url:
        print("::warning::Falta NEON_DATABASE_URL: no se revisó nada.")
        return 0
    hoy = datetime.now(timezone(timedelta(hours=-5))).date()
    datos = leer(create_engine(_url_sqlalchemy(url)), hoy)
    print(f"Publicados en adopción: {datos['publicados']}. No cumplen RN-09: "
          f"{datos['no_cumplen']} (de la demo: {datos['de_la_demo']}).")
    print(f"Faltantes por requisito: {datos['por_requisito']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
