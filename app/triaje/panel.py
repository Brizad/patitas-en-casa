"""Panel del veterinario (#522): «Tu semana» y «Actividad reciente», solo de lectura.

Funciones puras sobre lo que ya guarda el sistema (decisiones, descartes, reportes, rescates e
informes): nada se inventa. Los días van en la hora de Colombia (UTC-5 todo el año, sin horario de
verano), de lunes a domingo.
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from app.dominio.modelos import (
    DecisionTriaje,
    Descarte,
    EstadoRescate,
    InformeRescate,
    Reporte,
    Rescate,
)

COLOMBIA = timezone(timedelta(hours=-5))
EVENTOS_MAXIMOS = 6


def dia_colombia(momento: datetime) -> date:
    return momento.astimezone(COLOMBIA).date()


def semana(revisiones: Iterable[tuple[datetime, datetime | None]], ahora: datetime) -> dict:
    """Revisiones = (cuándo decidió, cuándo llegó el reporte). Cuenta las de esta semana (lunes a
    domingo de Colombia) por día, el total y el tiempo medio desde que llega el reporte hasta el
    triaje (None si no hay con qué medirlo)."""
    hoy = dia_colombia(ahora)
    lunes = hoy - timedelta(days=hoy.weekday())
    dias = [lunes + timedelta(days=i) for i in range(7)]
    conteo = dict.fromkeys(dias, 0)
    esperas: list[float] = []
    for decidido, llegado in revisiones:
        dia = dia_colombia(decidido)
        if dia not in conteo:
            continue
        conteo[dia] += 1
        if llegado is not None and decidido >= llegado:
            esperas.append((decidido - llegado).total_seconds() / 60)
    return {"dias": [{"fecha": d.isoformat(), "revisados": conteo[d]} for d in dias],
            "hoy": hoy.isoformat(), "total": sum(conteo.values()),
            "revisados_hoy": conteo[hoy],
            "tiempo_medio_minutos": round(sum(esperas) / len(esperas)) if esperas else None}


def revisiones_de(decisiones: Iterable[DecisionTriaje], descartes: Iterable[Descarte],
                  reportes: Mapping[str, Reporte]) -> list[tuple[datetime, datetime | None]]:
    """Lo que el veterinario revisó: confirmó, ajustó, descartó o archivó."""
    def llegada(codigo: str) -> datetime | None:
        reporte = reportes.get(codigo)
        return reporte.creado_en if reporte else None
    return ([(d.decidido_en, llegada(d.codigo)) for d in decisiones]
            + [(x.descartado_en, llegada(x.codigo)) for x in descartes])


@dataclass(frozen=True)
class Evento:
    tipo: str  # nuevo, triaje, en_camino, en_sitio, atendido, informe
    codigo: str
    fecha: datetime
    detalle: str | None = None  # zona, nombre de pila del rescatista o prioridad
    fotos: int | None = None  # solo en «informe»


def actividad(nuevos: Iterable[Reporte], decisiones: Iterable[DecisionTriaje],
              rescates: Iterable[Rescate], informes: Iterable[InformeRescate],
              fotos: Mapping[str, int], nombres: Mapping[str, str],
              limite: int = EVENTOS_MAXIMOS) -> list[Evento]:
    """Los últimos eventos reales, del más reciente al más viejo. Del rescatista, solo su nombre
    de pila (nunca el correo); del reporte, solo la zona (nunca la descripción ni el contacto)."""
    def pila(correo: str) -> str | None:
        nombre = (nombres.get(correo) or "").split()
        return nombre[0] if nombre else None
    eventos = [Evento("nuevo", r.codigo, r.creado_en, zona(r)) for r in nuevos]
    eventos += [Evento("triaje", d.codigo, d.decidido_en, d.prioridad_final.value)
                for d in decisiones]
    for r in rescates:
        eventos.append(Evento("en_camino", r.codigo, r.aceptado_en, pila(r.rescatista)))
        if r.llegada_en is not None:
            eventos.append(Evento("en_sitio", r.codigo, r.llegada_en, pila(r.rescatista)))
        if r.estado == EstadoRescate.ATENDIDO:
            eventos.append(Evento("atendido", r.codigo, r.actualizado_en, pila(r.rescatista)))
    eventos += [Evento("informe", i.codigo, i.creado_en, pila(i.rescatista), fotos.get(i.codigo, 0))
                for i in informes]
    return sorted(eventos, key=lambda e: e.fecha, reverse=True)[:limite]


def zona(reporte: Reporte) -> str | None:
    """Barrio o zona del reporte, si la tiene (nunca la dirección completa)."""
    if reporte.ubicacion.barrio:
        return reporte.ubicacion.barrio
    comuna = reporte.ubicacion.comuna
    return f"Comuna {comuna}" if comuna else None
