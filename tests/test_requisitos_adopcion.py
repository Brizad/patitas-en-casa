"""RN-09 (ERS v5.0, #558): requisitos de salud para publicar en adopción, sin API ni base."""
from datetime import UTC, date, datetime

import pytest

from app.adopciones.requisitos import (
    AnimalYaEgreso,
    RequisitosIncompletos,
    exigir_publicable,
    requisitos_de_publicacion,
)
from app.dominio.modelos import Animal, Especie, MotivoEgreso

HOY = date(2026, 12, 4)


def apto(**cambios) -> Animal:
    datos = {"nombre": "Toby", "especie": Especie.PERRO, "estado_salud": "Sano",
             "vacunado": True, "esterilizado": True, "concepto_apto": True,
             "concepto_por": "vet@refugio.co", "concepto_en": datetime(2026, 12, 1, tzinfo=UTC)}
    return Animal(**{**datos, **cambios})


def faltan(animal: Animal, notas: int = 1) -> list[str]:
    return [r.clave for r in requisitos_de_publicacion(animal, notas, HOY) if not r.cumple]


def test_con_todo_cumplido_se_puede_publicar():
    assert faltan(apto()) == []
    exigir_publicable(apto(), 1, HOY)  # no lanza


@pytest.mark.parametrize(("animal", "notas", "clave"), [
    (apto(estado_salud="  "), 1, "ficha"),
    (apto(), 0, "ficha"),  # sin ninguna nota del veterinario
    (apto(vacunado=False), 1, "vacunas"),
    (apto(esterilizado=False), 1, "esterilizacion"),
    (apto(concepto_apto=None, concepto_por=None, concepto_en=None), 1, "concepto"),
    (apto(concepto_apto=False), 1, "concepto"),  # «no apto» tampoco sirve
])
def test_cada_requisito_faltante_por_separado(animal, notas, clave):
    assert faltan(animal, notas) == [clave]
    with pytest.raises(RequisitosIncompletos):
        exigir_publicable(animal, notas, HOY)


def test_la_esterilizacion_programada_hoy_o_despues_vale():
    assert faltan(apto(esterilizado=False, esterilizacion_programada=HOY)) == []
    assert faltan(apto(esterilizado=False, esterilizacion_programada=date(2027, 1, 15))) == []


def test_una_esterilizacion_programada_que_ya_paso_no_vale():
    animal = apto(esterilizado=False, esterilizacion_programada=date(2026, 11, 30))
    (requisito,) = [r for r in requisitos_de_publicacion(animal, 1, HOY) if not r.cumple]
    assert requisito.clave == "esterilizacion"
    assert "ya pasó" in requisito.falta


def test_el_mensaje_dice_exactamente_que_falta():
    sin_concepto = apto(concepto_apto=None, concepto_por=None, concepto_en=None, vacunado=False)
    with pytest.raises(RequisitosIncompletos) as error:
        exigir_publicable(sin_concepto, 1, HOY)
    assert str(error.value) == ("No se puede publicar a Toby: falta la vacunación al día; "
                                "falta el concepto “apto” del veterinario.")
    assert [r.clave for r in error.value.faltan] == ["vacunas", "concepto"]


def test_no_apto_se_nombra_distinto_de_sin_concepto():
    (requisito,) = [r for r in requisitos_de_publicacion(apto(concepto_apto=False), 1, HOY)
                    if not r.cumple]
    assert requisito.falta == "el veterinario dio el concepto “no apto”"


def test_un_animal_que_egreso_no_se_publica_aunque_cumpla():
    animal = apto(egresado_en=datetime(2026, 12, 2, tzinfo=UTC),
                  motivo_egreso=MotivoEgreso.TRASLADO)
    with pytest.raises(AnimalYaEgreso, match="Toby ya egresó."):
        exigir_publicable(animal, 1, HOY)
