// Panel del veterinario (#522): tarjetas de resumen, «Tu semana» y «Actividad reciente». Solo dibujan
// datos reales; si una carga falla, un aviso con «Reintentar» en vez de 0 o «—» (#557), y las
// etiquetas de la derecha solo salen si aplican.
import { NOMBRE_PRIORIDAD, haceCuanto } from "./mensajes";
import { Icono } from "./Ilustraciones";
import { fechaExacta } from "./bandejas";
import {
  EVENTO, Evento, Resumen, Semana, barrasSemana, estadoTarjeta, semanaVacia, textoMinutos, tituloEvento,
} from "./panelVet";

/** Trazos de 24×24 (como los del prototipo). */
export const ICONO = {
  lista: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  alerta: "M12 3l10 18H2zM12 10v5M12 18v.5",
  reloj: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7v5l3 2",
  visto: "M4 12l5 5L20 6",
  lupa: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM21 21l-4.5-4.5",
  actualizar: "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5",
  moto: "M5.5 14a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM18.5 14a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM8.5 17h7l-3-7h-3M15 6h3l2 5",
  pin: "M12 21s-7-7-7-12a7 7 0 0 1 14 0c0 5-7 12-7 12zM12 6.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z",
  camara: "M6 6h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM12 9.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7zM8 6l2-3h4l2 3",
};

const ICONO_EVENTO: Record<Evento["tipo"], string> = {
  nuevo: ICONO.lista, triaje: ICONO.visto, en_camino: ICONO.moto, en_sitio: ICONO.pin, atendido: ICONO.visto,
  informe: ICONO.camara,
};

function Tarjeta({ icono, color, valor, nombre, chip = null, alRevisar }: {
  icono: string; color: string; valor: number | null; nombre: string; chip?: string | null; alRevisar?: () => void;
}) {
  // #546: solo resalta lo que necesita atención (con «Revisar →»); lo que está en 0 se ve tenue.
  const estado = estadoTarjeta(valor, alRevisar !== undefined);
  return (
    <div className={`vet-kpi vet-kpi--${estado}`}>
      <span className={`vet-ic vet-ic--${color}`}><Icono d={icono} tam={22} grosor={2.2} /></span>
      <span><b>{valor ?? "—"}</b><span>{nombre}</span></span>
      {estado === "alerta" ? (
        <button type="button" className="vet-revisar" onClick={alRevisar} aria-label={`Revisar: ${nombre}`}>
          Revisar <span aria-hidden="true">→</span></button>)
        : chip && <span className={`vet-chip vet-chip--${color}`}>{chip}</span>}
    </div>
  );
}

/** #557: lo que se ve mientras una carga falla (nunca ceros que parezcan datos reales). */
function ErrorCarga({ que, alReintentar }: { que: string; alReintentar: () => void }) {
  return (
    <div className="vet-error-carga" role="alert">
      <p>No se pudo cargar {que}.</p>
      <button type="button" className="vet-bt" onClick={alReintentar}>Reintentar</button>
    </div>
  );
}

/** Las 4 tarjetas de arriba. Críticos y Atrasados abren su pestaña de la cola con «Revisar →». */
export function ResumenCola({ resumen, revisadosHoy, alRevisar, error = false, alReintentar = () => {} }: {
  resumen: Resumen; revisadosHoy: number | null; alRevisar: (pestana: "revisar" | "atrasados") => void;
  error?: boolean; alReintentar?: () => void;
}) {
  if (error) return <div className="vet-kpis vet-kpis--error"><ErrorCarga que="el resumen del turno" alReintentar={alReintentar} /></div>;
  return (
    <div className="vet-kpis">
      <Tarjeta icono={ICONO.lista} color="lila" valor={resumen.porRevisar} nombre="Por revisar"
        chip={resumen.nuevosHoy > 0 ? `+${resumen.nuevosHoy} hoy` : null} />
      <Tarjeta icono={ICONO.alerta} color="rosa" valor={resumen.criticos} nombre="Críticos"
        alRevisar={() => alRevisar("revisar")} />
      <Tarjeta icono={ICONO.reloj} color="amarillo" valor={resumen.atrasados} nombre="Atrasados (+72 h)"
        alRevisar={() => alRevisar("atrasados")} />
      <Tarjeta icono={ICONO.visto} color="menta" valor={revisadosHoy} nombre="Revisados hoy"
        chip={revisadosHoy ? "¡Bien!" : null} />
    </div>
  );
}

/** Lo que ESTE veterinario revisó cada día (lunes a domingo); hoy en lila fuerte. */
export function TuSemana({ semana, alReintentar = () => {} }: { semana: Semana | null | "error"; alReintentar?: () => void }) {
  return (
    <section className="vet-card" aria-labelledby="vet-semana">
      <h3 id="vet-semana">Tu semana</h3>
      {semana === "error" ? <ErrorCarga que="tu semana" alReintentar={alReintentar} />
        : !semana ? <p className="ds-suave">Cargando…</p> : semanaVacia(semana) ? (
        <p className="vet-semana-vacia">Aún no revisas casos esta semana.<small>Lo que confirmes, ajustes o
          descartes aparecerá aquí, día por día.</small></p>) : <>
        <ul className="vet-semana" aria-label="Revisados por día">
          {barrasSemana(semana).map((b) => (
            <li key={b.fecha} className={b.hoy ? "hoy" : ""} aria-label={`${b.dia}: ${b.futuro ? "aún no" : b.valor}`}>
              <span className="v">{b.futuro ? "" : b.valor}</span>
              <i className={b.futuro ? "futuro" : undefined} style={{ height: `${b.futuro ? 6 : b.alto}%` }} />
              <small>{b.dia}</small></li>))}
        </ul>
        <div className="vet-tot"><p><b>{semana.total}</b><small>Revisados</small></p>
          <p><b>{textoMinutos(semana.tiempo_medio_minutos)}</b><small>Tiempo medio</small></p></div>
      </>}
    </section>
  );
}

/** Los últimos eventos reales (código, zona o el nombre de pila del rescatista). */
export function Actividad({ eventos, alReintentar = () => {} }: { eventos: Evento[] | null | "error"; alReintentar?: () => void }) {
  return (
    <section className="vet-card" aria-labelledby="vet-actividad">
      <h3 id="vet-actividad">Actividad reciente</h3>
      {eventos === "error" ? <ErrorCarga que="la actividad reciente" alReintentar={alReintentar} />
        : !eventos ? <p className="ds-suave">Cargando…</p> : eventos.length === 0
        ? <p className="ds-suave">Aún no hay actividad.</p> : (
          <ul className="vet-eventos">
            {eventos.map((e) => {
              const v = EVENTO[e.tipo];
              const detalle = e.tipo === "triaje" && e.detalle
                ? `Prioridad ${(NOMBRE_PRIORIDAD[e.detalle] ?? e.detalle).toLowerCase()}` : e.detalle;
              return (
                <li key={`${e.tipo}-${e.codigo}-${e.fecha}`} className="vet-ev">
                  <span className={`vet-ic vet-ic--chico vet-ic--${v.color}`}><Icono d={ICONO_EVENTO[e.tipo]} tam={18} grosor={2.2} /></span>
                  <span className="t"><b>{tituloEvento(e)}</b><small><code>{e.codigo}</code>{detalle ? ` · ${detalle}` : ""}</small></span>
                  <time className="vet-hora" dateTime={e.fecha} title={fechaExacta(e.fecha)}>{haceCuanto(e.fecha)}</time>
                </li>);
            })}
          </ul>)}
    </section>
  );
}
