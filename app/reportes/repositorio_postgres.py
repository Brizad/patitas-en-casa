"""Persistencia de reportes en PostgreSQL (DT-01), detrás de RepositorioReportes."""
from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import Engine, RowMapping, select, true, update
from sqlalchemy import insert as insertar
from sqlalchemy.dialects.postgresql import insert

from app.avisos.modelos import AvisoNuevo
from app.avisos.repositorio_postgres import insertar_avisos
from app.bd.esquema import decisiones_triaje, descartes, reportes
from app.dominio.modelos import (
    DECIDIDOS,
    DecisionTriaje,
    Descarte,
    Deteccion,
    EstadoReporte,
    MotivoDescarte,
    Prioridad,
    Reporte,
    Ubicacion,
)

PENDIENTE = reportes.c.estado.not_in([e.value for e in DECIDIDOS])


class RepositorioPostgres:
    def __init__(self, motor: Engine) -> None:
        self._motor = motor

    def guardar(self, reporte: Reporte) -> None:
        """Inserta el reporte o, si el código ya existe, lo actualiza (upsert)."""
        fila = _a_fila(reporte)
        sentencia = insert(reportes).values(**fila)
        sentencia = sentencia.on_conflict_do_update(
            index_elements=[reportes.c.codigo],
            set_={columna: sentencia.excluded[columna] for columna in fila if columna != "codigo"},
        )
        with self._motor.begin() as conexion:
            conexion.execute(sentencia)

    def buscar(self, codigo: str) -> Reporte | None:
        with self._motor.connect() as conexion:
            fila = conexion.execute(
                select(reportes).where(reportes.c.codigo == codigo)
            ).mappings().first()
        return None if fila is None else _a_reporte(fila)

    def todos(self) -> list[Reporte]:
        with self._motor.connect() as conexion:
            filas = conexion.execute(select(reportes).order_by(reportes.c.creado_en)).mappings()
            return [_a_reporte(fila) for fila in filas]

    def _donde(self, *condiciones) -> list[Reporte]:
        with self._motor.connect() as conexion:
            filas = conexion.execute(select(reportes).where(*condiciones)
                                     .order_by(reportes.c.creado_en)).mappings()
            return [_a_reporte(fila) for fila in filas]

    def buscar_varios(self, codigos: Sequence[str]) -> dict[str, Reporte]:
        if not codigos:
            return {}
        return {r.codigo: r for r in self._donde(reportes.c.codigo.in_(list(set(codigos))))}

    def pendientes(self) -> list[Reporte]:
        return self._donde(reportes.c.estado.not_in([e.value for e in DECIDIDOS]))

    def creados_desde(self, limite: datetime) -> list[Reporte]:
        return self._donde(reportes.c.creado_en >= limite)

    def confirmados_de_rescate(self) -> list[Reporte]:
        return self._donde(reportes.c.estado == EstadoReporte.CONFIRMADO.value,
                           reportes.c.prioridad.in_([Prioridad.CRITICA.value,
                                                    Prioridad.ALTA.value]))

    def guardar_con_clave(self, reporte: Reporte, clave: str) -> Reporte:
        """ON CONFLICT DO NOTHING sobre la columna única: si dos reenvíos llegan a la vez,
        PostgreSQL hace esperar al segundo, que no inserta y lee el reporte del primero."""
        sentencia = (insert(reportes).values(**_a_fila(reporte), clave_idempotencia=clave)
                     .on_conflict_do_nothing(index_elements=[reportes.c.clave_idempotencia])
                     .returning(reportes.c.codigo))
        with self._motor.begin() as conexion:
            if conexion.execute(sentencia).first() is not None:
                return reporte
            fila = conexion.execute(
                select(reportes).where(reportes.c.clave_idempotencia == clave)
            ).mappings().one()
        return _a_reporte(fila)

    def buscar_por_clave(self, clave: str) -> Reporte | None:
        with self._motor.connect() as conexion:
            fila = conexion.execute(
                select(reportes).where(reportes.c.clave_idempotencia == clave)
            ).mappings().first()
        return None if fila is None else _a_reporte(fila)

    def confirmar(self, decision: DecisionTriaje, avisos: Sequence[AvisoNuevo] = ()) -> bool:
        """UPDATE condicional: si dos veterinarios confirman a la vez, PostgreSQL bloquea la
        fila y el segundo ya no cumple "estado <> confirmado" (mismo patrón que DT-05).
        #63: los avisos se insertan en la misma transacción; si algo falla, nada queda."""
        with self._motor.begin() as conexion:
            cambio = conexion.execute(
                update(reportes)
                .where(reportes.c.codigo == decision.codigo, PENDIENTE)
                .values(estado=EstadoReporte.CONFIRMADO.value,
                        prioridad=decision.prioridad_final.value)
            )
            if cambio.rowcount == 0:
                return False
            conexion.execute(insertar(decisiones_triaje).values(
                reporte_codigo=decision.codigo, veterinario=decision.veterinario,
                prioridad_sugerida=decision.prioridad_sugerida.value,
                prioridad_final=decision.prioridad_final.value,
                justificacion=decision.justificacion, decidido_en=decision.decidido_en,
                version_modelo=decision.version_modelo,
            ))
            insertar_avisos(conexion, decision.codigo, avisos, decision.decidido_en)
        return True

    def actualizar_triaje(self, reporte: Reporte) -> bool:
        """#125: mismo UPDATE condicional que confirmar; si el veterinario ya decidió, el
        resultado del video no deshace su decisión."""
        with self._motor.begin() as conexion:
            cambio = conexion.execute(
                update(reportes).where(reportes.c.codigo == reporte.codigo, PENDIENTE)
                .values(estado=reporte.estado.value, confianza=reporte.confianza,
                        prioridad=reporte.prioridad.value if reporte.prioridad else None,
                        evidencias=list(reporte.evidencias)))
        return cambio.rowcount == 1

    def decisiones(self, codigo: str) -> list[DecisionTriaje]:
        return self._decisiones(decisiones_triaje.c.reporte_codigo == codigo)

    def decisiones_de(self, veterinario: str) -> list[DecisionTriaje]:
        return self._decisiones(decisiones_triaje.c.veterinario == veterinario)

    def ultimas_decisiones(self) -> dict[str, DecisionTriaje]:
        # Vienen ordenadas por fecha: si un reporte tuviera varias, queda la última.
        return {d.codigo: d for d in self._decisiones(true())}

    def _decisiones(self, condicion) -> list[DecisionTriaje]:
        with self._motor.connect() as conexion:
            filas = conexion.execute(
                select(decisiones_triaje).where(condicion).order_by(decisiones_triaje.c.decidido_en)
            ).mappings()
            return [DecisionTriaje(
                codigo=f["reporte_codigo"], veterinario=f["veterinario"],
                prioridad_sugerida=Prioridad(f["prioridad_sugerida"]),
                prioridad_final=Prioridad(f["prioridad_final"]),
                justificacion=f["justificacion"], decidido_en=f["decidido_en"],
                version_modelo=f["version_modelo"],
            ) for f in filas]

    def descartes_de(self, veterinario: str) -> list[Descarte]:
        with self._motor.connect() as conexion:
            filas = conexion.execute(select(descartes).where(descartes.c.veterinario == veterinario)
                                     .order_by(descartes.c.descartado_en)).mappings()
            return [_a_descarte(f) for f in filas]

    def descartar(self, descarte: Descarte) -> bool:
        """Mismo UPDATE condicional que confirmar: confirmar y descartar a la vez no pueden
        ganar los dos."""
        with self._motor.begin() as conexion:
            cambio = conexion.execute(
                update(reportes).where(reportes.c.codigo == descarte.codigo, PENDIENTE)
                .values(estado=EstadoReporte.DESCARTADO.value))
            if cambio.rowcount == 0:
                return False
            conexion.execute(insertar(descartes).values(
                reporte_codigo=descarte.codigo, veterinario=descarte.veterinario,
                motivo=descarte.motivo.value, duplicado_de=descarte.duplicado_de,
                justificacion=descarte.justificacion, descartado_en=descarte.descartado_en))
        return True

    def descarte(self, codigo: str) -> Descarte | None:
        with self._motor.connect() as conexion:
            f = conexion.execute(select(descartes).where(descartes.c.reporte_codigo == codigo)
                                 ).mappings().first()
        return None if f is None else _a_descarte(f)


def _a_descarte(f) -> Descarte:
    return Descarte(codigo=f["reporte_codigo"], veterinario=f["veterinario"],
                    motivo=MotivoDescarte(f["motivo"]), justificacion=f["justificacion"],
                    duplicado_de=f["duplicado_de"], descartado_en=f["descartado_en"])


def _a_fila(reporte: Reporte) -> dict:
    return {
        "codigo": reporte.codigo,
        "descripcion": reporte.descripcion,
        "latitud": reporte.ubicacion.latitud,
        "longitud": reporte.ubicacion.longitud,
        "direccion": reporte.ubicacion.direccion,
        "comuna": reporte.ubicacion.comuna,
        "barrio": reporte.ubicacion.barrio,
        **_columnas_deteccion(reporte.deteccion),
        "video_segundos": reporte.video_segundos,
        "estado": reporte.estado.value,
        "prioridad": reporte.prioridad.value if reporte.prioridad else None,
        "confianza": reporte.confianza,
        "evidencias": list(reporte.evidencias),
        "creado_en": reporte.creado_en,
        "version_modelo": reporte.version_modelo,
        "contacto_cifrado": reporte.contacto_cifrado,
    }


_NOTAS_VIDEO = ("video_visible", "video_luz", "video_nitidez", "video_duracion")


def _columnas_deteccion(d: Deteccion | None) -> dict:
    """#532: una columna por dato (la migración 0044 solo agrega columnas)."""
    if d is None:
        return {"animal_detectado": None, "animal_confianza": None, "foto_cajas": None,
                **dict.fromkeys(_NOTAS_VIDEO)}
    return {"animal_detectado": d.animal, "animal_confianza": d.confianza,
            "foto_cajas": list(d.cajas), **{n: getattr(d, n) for n in _NOTAS_VIDEO}}


def _deteccion(fila: RowMapping) -> Deteccion | None:
    if fila["animal_detectado"] is None:
        return None
    return Deteccion(animal=fila["animal_detectado"], confianza=fila["animal_confianza"],
                     cajas=tuple(fila["foto_cajas"] or ()), **{n: fila[n] for n in _NOTAS_VIDEO})


def _a_reporte(fila: RowMapping) -> Reporte:
    return Reporte(
        codigo=fila["codigo"],
        descripcion=fila["descripcion"],
        ubicacion=Ubicacion(fila["latitud"], fila["longitud"], fila["direccion"],
                            fila["comuna"], fila["barrio"]),
        video_segundos=fila["video_segundos"],
        estado=EstadoReporte(fila["estado"]),
        prioridad=Prioridad(fila["prioridad"]) if fila["prioridad"] else None,
        confianza=fila["confianza"],
        evidencias=list(fila["evidencias"]),
        creado_en=fila["creado_en"],
        version_modelo=fila["version_modelo"],
        contacto_cifrado=fila["contacto_cifrado"],
        deteccion=_deteccion(fila),
    )
