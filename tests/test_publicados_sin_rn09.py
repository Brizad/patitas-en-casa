"""#558: conteo de publicados que no cumplen RN-09 (solo números, sin datos; no despublica)."""
from dataclasses import replace
from datetime import UTC, date, datetime

import pytest

from app.adopciones.modelos import Energia, Publicacion, Tamano
from app.adopciones.repositorio_postgres import RepositorioAdopcionesPostgres
from app.cupos.repositorio_postgres import RepositorioCuposPostgres
from app.dominio.modelos import Animal, Especie, NotaClinica, TipoNota
from scripts.operacion.publicados_sin_rn09 import contar, leer
from tests.conftest import preparar_refugio

HOY = date(2026, 12, 4)
APTO = Animal("Toby", Especie.PERRO, "Sano", vacunado=True, esterilizado=True,
              concepto_apto=True)


def test_cuenta_los_que_no_cumplen_y_por_que():
    datos = contar([(APTO, 1, False), (replace(APTO, concepto_apto=None), 1, True),
                    (replace(APTO, vacunado=False, concepto_apto=None), 0, False)], HOY)
    assert datos == {"publicados": 3, "no_cumplen": 2, "de_la_demo": 1,
                     "por_requisito": {"concepto": 2, "vacunas": 1, "ficha": 1}}
    assert contar([], HOY)["publicados"] == 0


@pytest.mark.postgres
def test_lee_la_base_sin_cambiar_nada(bd_limpia):
    preparar_refugio(bd_limpia, 10, 0)
    cupos = RepositorioCuposPostgres.primer_refugio(bd_limpia)
    adopciones = RepositorioAdopcionesPostgres(bd_limpia)
    for nombre, cumple in (("Toby", True), ("Michi", False)):
        animal = Animal(nombre, Especie.PERRO, "Sano", vacunado=True, esterilizado=True)
        cupos.ocupar_cupo(animal)
        cupos.agregar_nota(NotaClinica(animal_id=animal.id, autor="vet@refugio.co",
                                       tipo=TipoNota.OBSERVACION, texto="Revisión general",
                                       registrada_en=datetime.now(UTC)))
        if cumple:
            cupos.actualizar_salud(replace(animal, concepto_apto=True,
                                           concepto_por="vet@refugio.co",
                                           concepto_en=datetime.now(UTC)))
        adopciones.publicar(Publicacion(animal.id, "Perro tranquilo y cariñoso", Tamano.MEDIANO,
                                        Energia.MEDIA, 24, True, True, False))
    assert leer(bd_limpia, HOY) == {"publicados": 2, "no_cumplen": 1, "de_la_demo": 0,
                                    "por_requisito": {"concepto": 1}}
    assert len(adopciones.disponibles()) == 2  # no despublica nada
