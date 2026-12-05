"""Ficha clínica e historial de los animales del refugio (RF-06, RF-24, #75)."""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, date, datetime

from app.cupos.repositorio import RepositorioCupos
from app.dominio.modelos import Animal, NotaClinica, Rol, TipoNota, Usuario

MIN_LETRAS_NOTA = 3


class NotaInvalida(ValueError):
    pass


class AnimalNoEncontrado(LookupError):
    pass


class ServicioFichas:
    def __init__(self, repositorio: RepositorioCupos,
                 reloj: Callable[[], datetime] | None = None) -> None:
        self._repositorio = repositorio
        self._reloj = reloj or (lambda: datetime.now(UTC))

    def agregar_nota(self, animal_id: int, autor: Usuario, tipo: TipoNota,
                     texto: str) -> NotaClinica:
        """El historial solo crece: no hay editar ni borrar. Si una nota está mal, se agrega
        otra que la corrige, y así queda la traza de quién dijo qué y cuándo (RF-32)."""
        if autor.rol != Rol.VETERINARIO:
            raise PermissionError("Solo el veterinario escribe en la ficha clínica.")
        texto = texto.strip()
        if sum(letra.isalpha() for letra in texto) < MIN_LETRAS_NOTA:
            raise NotaInvalida("Escribe la nota con palabras.")
        # El repositorio solo ve los animales de su refugio: uno de otro refugio «no existe».
        if self._repositorio.animal(animal_id) is None:
            raise AnimalNoEncontrado(f"No hay un animal {animal_id} en este refugio.")
        nota = NotaClinica(animal_id=animal_id, autor=autor.correo, tipo=tipo, texto=texto,
                           registrada_en=self._reloj())
        self._repositorio.agregar_nota(nota)
        return nota

    def actualizar_salud(self, animal_id: int, autor: Usuario, *, vacunado: bool,
                         esterilizado: bool, esterilizacion_programada: date | None,
                         concepto_apto: bool | None) -> tuple[Animal, Animal]:
        """RN-09 (#558): solo el veterinario. Devuelve (antes, después) para la bitácora. Si el
        concepto cambia, quedan su correo y la hora; sin concepto, ninguno de los dos."""
        if autor.rol != Rol.VETERINARIO:
            raise PermissionError("Solo el veterinario cambia la salud y el concepto.")
        antes = self._repositorio.animal(animal_id)
        if antes is None:
            raise AnimalNoEncontrado(f"No hay un animal {animal_id} en este refugio.")
        despues = replace(antes, vacunado=vacunado, esterilizado=esterilizado,
                          esterilizacion_programada=esterilizacion_programada,
                          concepto_apto=concepto_apto)
        if concepto_apto != antes.concepto_apto:
            despues.concepto_por, despues.concepto_en = (
                (None, None) if concepto_apto is None else (autor.correo, self._reloj()))
        self._repositorio.actualizar_salud(despues)
        return antes, despues
