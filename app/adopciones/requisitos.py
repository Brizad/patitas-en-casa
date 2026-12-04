"""RN-09 (ERS v5.0, #558): requisitos de salud para publicar un animal en adopción.

Un animal solo se publica si sigue en el refugio y cumple los cuatro requisitos:
1. Ficha clínica completa: el estado de salud escrito y al menos una nota del veterinario.
2. Vacunación al día (`vacunado` de la ficha).
3. Esterilización realizada o programada para hoy o una fecha futura.
4. Concepto «apto» del veterinario (quién y cuándo quedan en la ficha).

Los publicados antes de la regla no se despublican solos: la regla se exige al publicar.
Sin FastAPI ni base de datos (tests/test_arquitectura.py).
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from app.dominio.modelos import Animal


@dataclass(frozen=True)
class Requisito:
    clave: str  # ficha, vacunas, esterilizacion o concepto
    nombre: str  # lo que ve el coordinador en la lista (✓ o ✗)
    cumple: bool
    falta: str  # qué falta, en minúscula: va dentro del mensaje del 409


class AnimalYaEgreso(Exception):
    pass


class RequisitosIncompletos(Exception):
    def __init__(self, nombre: str, faltan: list[Requisito]) -> None:
        super().__init__(f"No se puede publicar a {nombre}: "
                         + "; ".join(r.falta for r in faltan) + ".")
        self.faltan = faltan


def _esterilizacion(animal: Animal, hoy: date) -> tuple[bool, str]:
    if animal.esterilizado:
        return True, ""
    programada = animal.esterilizacion_programada
    if programada is None:
        return False, "falta la esterilización (realizada o programada con fecha)"
    if programada < hoy:
        return False, ("la esterilización programada ya pasó: márcala como realizada o "
                       "prográmala de nuevo")
    return True, ""


def requisitos_de_publicacion(animal: Animal, notas_clinicas: int,
                              hoy: date) -> list[Requisito]:
    """Los cuatro requisitos, cumplidos o no, en el orden en que se muestran."""
    esterilizacion, falta_esterilizacion = _esterilizacion(animal, hoy)
    concepto = ("el veterinario dio el concepto “no apto”" if animal.concepto_apto is False
                else "falta el concepto “apto” del veterinario")
    return [
        Requisito("ficha", "Ficha clínica completa",
                  bool(animal.estado_salud.strip()) and notas_clinicas > 0,
                  "falta completar la ficha clínica (estado de salud y una nota del veterinario)"),
        Requisito("vacunas", "Vacunación al día", animal.vacunado,
                  "falta la vacunación al día"),
        Requisito("esterilizacion", "Esterilización realizada o programada", esterilizacion,
                  falta_esterilizacion),
        Requisito("concepto", "Concepto «apto» del veterinario", animal.concepto_apto is True,
                  concepto),
    ]


def exigir_publicable(animal: Animal, notas_clinicas: int, hoy: date) -> None:
    """Lanza AnimalYaEgreso o RequisitosIncompletos (con lo que falta); si no, se publica."""
    if animal.egresado_en is not None:
        raise AnimalYaEgreso(f"{animal.nombre} ya egresó.")
    faltan = [r for r in requisitos_de_publicacion(animal, notas_clinicas, hoy) if not r.cumple]
    if faltan:
        raise RequisitosIncompletos(animal.nombre, faltan)
