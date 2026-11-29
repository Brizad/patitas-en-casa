// Panel del veterinario (#522): tarjetas de resumen, «Tu semana» y «Actividad reciente». Solo dibujan
// datos reales; si un dato no llegó, «—», y las etiquetas de la derecha solo salen si aplican.
import { NOMBRE_PRIORIDAD } from "./mensajes";
import { Icono } from "./Ilustraciones";
import { EVENTO, Evento, Resumen, Semana, barrasSemana, textoMinutos, tituloEvento } from "./panelVet";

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

function Tarjeta({ icono, color, valor, nombre, chip }: {
  icono: string; color: string; valor: number | null; nombre: string; chip: string | null;
}) {
  return (
    <div className="vet-kpi">
      <span className={`vet-ic vet-ic--${color}`}><Icono d={icono} tam={22} grosor={2.2} /></span>
      <span><b>{valor ?? "—"}</b><span>{nombre}</span></span>
      {chip && <span className={`vet-chip vet-chip--${color}`}>{chip}</span>}
    </div>
  );
}

/** Las 4 tarjetas de arriba. La etiqueta solo aparece si aplica (nada que celebrar en cero). */
export function ResumenCola({ resumen, revisadosHoy }: { resumen: Resumen; revisadosHoy: number | null }) {
  return (
    <div className="vet-kpis">
      <Tarjeta icono={ICONO.lista} color="lila" valor={resumen.porRevisar} nombre="Por revisar"
        chip={resumen.nuevosHoy > 0 ? `+${resumen.nuevosHoy} hoy` : null} />
      <Tarjeta icono={ICONO.alerta} color="rosa" valor={resumen.criticos} nombre="Críticos"
        chip={resumen.criticos > 0 ? "Atender ya" : null} />
      <Tarjeta icono={ICONO.reloj} color="amarillo" valor={resumen.atrasados} nombre="Atrasados (+72 h)"
        chip={resumen.atrasados > 0 ? "Revisar" : null} />
      <Tarjeta icono={ICONO.visto} color="menta" valor={revisadosHoy} nombre="Revisados hoy"
        chip={revisadosHoy ? "¡Bien!" : null} />
    </div>
  );
}

/** Lo que ESTE veterinario revisó cada día (lunes a domingo); hoy en lila fuerte. */
export function TuSemana({ semana }: { semana: Semana | null }) {
  return (
    <section className="vet-card" aria-labelledby="vet-semana">
      <h3 id="vet-semana">Tu semana</h3>
      {!semana ? <p className="ds-suave">—</p> : <>
        <ul className="vet-semana" aria-label="Revisados por día">
          {barrasSemana(semana).map((b) => (
            <li key={b.fecha} className={b.hoy ? "hoy" : ""} aria-label={`${b.dia}: ${b.futuro ? "aún no" : b.valor}`}>
              <span className="v">{b.futuro ? "" : b.valor}</span>
              <i style={{ height: `${b.futuro ? 6 : b.alto}%` }} /><small>{b.dia}</small></li>))}
        </ul>
        <p className="vet-tot"><span>Revisados: <b>{semana.total}</b></span>
          <span>Tiempo medio: <b>{textoMinutos(semana.tiempo_medio_minutos)}</b></span></p>
      </>}
    </section>
  );
}

/** Los últimos eventos reales (código, zona o el nombre de pila del rescatista). */
export function Actividad({ eventos }: { eventos: Evento[] | null }) {
  return (
    <section className="vet-card" aria-labelledby="vet-actividad">
      <h3 id="vet-actividad">Actividad reciente</h3>
      {!eventos ? <p className="ds-suave">—</p> : eventos.length === 0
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
                  <span className={`vet-est vet-chip--${v.color}`}>{v.estado}</span>
                </li>);
            })}
          </ul>)}
    </section>
  );
}
