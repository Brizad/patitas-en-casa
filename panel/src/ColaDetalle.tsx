// Detalle del caso (#522), como docs/prototipo/panel-veterinario.html: foto grande (o franja lila con la
// patita), qué pasó, dónde, datos del reporte, sugerencia y la decisión con los MISMOS botones de
// siempre (Confirmar, Ajustar y Descartar). En el celular ocupa toda la pantalla y tiene «Volver».
import { CSSProperties, useEffect, useRef } from "react";
import type { ReporteEnCola } from "./api";
import { fechaExacta } from "./bandejas";
import { ICONO } from "./ColaLado";
import Confirmar from "./Confirmar";
import Descartar from "./Descartar";
import { FotoPrivada } from "./Evidencias";
import { FLECHA, Huella, Icono } from "./Ilustraciones";
import {
  NOMBRE_PRIORIDAD, evidenciaLegible, explicarSugerencia, haceCuanto, nombreModelo, sugerida,
} from "./mensajes";
import MapaTurno from "./MapaTurno";
import { Lugar } from "./MiniMapa";
import { barrasCalidad, esperaCorta, etiquetaDeteccion, momentoCorto, queEs, zonaDe } from "./panelVet";
import VideoDelReporte from "./VideoDelReporte";
import "./vet-detalle.css";

function Anillo({ confianza }: { confianza: number }) {
  const pct = Math.round(confianza * 100);
  return <span className="vet-anillo" aria-hidden="true" style={{ "--pct": `${pct}%` } as CSSProperties}><span>{pct}%</span></span>;
}

const minutosYSegundos = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export default function ColaDetalle({ token, esVet, reporte: r, casos, alElegir, alCerrar, alTerminar }: {
  token: string; esVet: boolean; reporte: ReporteEnCola | null; casos: ReporteEnCola[];
  alElegir: (codigo: string) => void; alCerrar: () => void; alTerminar: (codigo: string, texto: string) => void;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  // Al elegir un caso, el foco (y la vista) van al detalle, donde están las acciones (#121).
  useEffect(() => {
    if (r) { titulo.current?.focus(); titulo.current?.scrollIntoView?.({ block: "nearest" }); }
  }, [r?.codigo]);
  // #546: sin reporte elegido, el «Mapa del turno» en vez del recuadro vacío.
  if (!r) return <MapaTurno casos={casos} alElegir={alElegir} />;
  const zona = zonaDe(r.ubicacion);
  const que = queEs(r);
  const u = r.ubicacion;
  const datos: [string, string, string, string][] = [
    ...(que ? [[ICONO.lista, "lila", "Animal", que.replace(" ", " · ")] as [string, string, string, string]] : []),
    ...(u.latitud !== null && u.longitud !== null
      ? [[ICONO.pin, "azul", "GPS", `${u.latitud.toFixed(4)}, ${u.longitud.toFixed(4)}`] as [string, string, string, string]] : []),
    ...(u.direccion ? [[ICONO.pin, "amarillo", "Dirección", u.direccion] as [string, string, string, string]] : []),
    // Todo reporte llega del formulario público, sin cuenta (RF-01): nunca hay nombre ni contacto aquí.
    [ICONO.visto, "menta", "Reportó", "Ciudadano sin cuenta"],
  ];
  const fin = (texto: string) => alTerminar(r.codigo, texto);
  return (
    <article className="vet-card vet-detalle" aria-labelledby="vet-detalle-titulo">
      <button className="vet-volver" onClick={alCerrar}><Icono d={FLECHA.izq} tam={18} /> Volver a la cola</button>
      <button className="vet-volver-mapa" onClick={alCerrar}><span aria-hidden="true">←</span> Volver al mapa</button>
      <div className={`vet-hero${r.foto ? "" : " vet-hero--sin-foto"}`}>
        {r.foto ? <FotoPrivada token={token} url={r.foto} alt={`Foto del reporte ${r.codigo}`} className="vet-hero-foto" />
          : <span className="vet-hero-patita" aria-hidden="true"><Huella tam={92} color="#C9BDF5" /></span>}
        {(r.foto || r.video_segundos !== null) && (
          <div className="vet-medios">
            {r.foto && <span>📷 Con foto</span>}
            {r.video_segundos !== null && <span>🎥 Video · {minutosYSegundos(r.video_segundos)}</span>}
          </div>)}
        <div className="vet-flotantes">
          <div className="vet-flot">
            {r.confianza !== null && <Anillo confianza={r.confianza} />}
            <span><small>Sugerencia del sistema</small><b>{NOMBRE_PRIORIDAD[sugerida(r.estado, r.prioridad)]}</b></span>
          </div>
          <div className="vet-flot"><Icono d={ICONO.reloj} tam={22} grosor={2.2} />
            <span><small>Esperando</small><b>{esperaCorta(r.creado_en)}</b></span></div>
        </div>
        <div className="vet-cab">
          <small title={`${fechaExacta(r.creado_en)} (${haceCuanto(r.creado_en)})`}>Reportado {momentoCorto(r.creado_en)}{zona ? ` · ${zona}` : ""}</small>
          <h2 id="vet-detalle-titulo" tabIndex={-1} ref={titulo}>Reporte <code>{r.codigo}</code></h2>
        </div>
      </div>
      <div className="vet-cuerpo">
        <p className="vet-lbl">Qué pasó</p>
        <blockquote className="vet-que">{r.descripcion}</blockquote>
        <div className="vet-dos">
          <div><p className="vet-lbl">Dónde</p><Lugar u={u} /></div>
          <div className="vet-datos"><p className="vet-lbl">Datos del reporte</p>
            {datos.map(([icono, color, nombre, valor]) => (
              <div key={nombre} className="vet-dato"><span className={`vet-ic vet-ic--chico vet-ic--${color}`}>
                <Icono d={icono} tam={18} grosor={2.2} /></span><span><small>{nombre}</small><b>{valor}</b></span></div>))}
          </div>
        </div>
        <div className="vet-sug">
          {r.confianza !== null && <Anillo confianza={r.confianza} />}
          <div>
            <p>{explicarSugerencia(r.estado, r.prioridad, r.confianza, r.version_modelo)}</p>
            {r.evidencias.length > 0 && (
              <ul className="evidencias evidencias--chips" aria-label="En qué se basa">
                {r.evidencias.map((ev) => <li key={ev}>{evidenciaLegible(ev)}</li>)}</ul>)}
            {r.version_modelo && <small>Sugerencia hecha con {nombreModelo(r.version_modelo)}.</small>}
          </div>
        </div>
        {r.posibles_duplicados.length > 0 && (
          <p className="vet-dup">Posible duplicado de {r.posibles_duplicados.join(", ")}: reportado a menos de 200 m
            y 2 horas.</p>)}
        <LoQueVioElDetector token={token} r={r} />
        {r.video_segundos !== null && <VideoDelReporte token={token} codigo={r.codigo} />}
        <div className="vet-decide">
          <p className="vet-lbl">Tu decisión</p>
          {esVet ? (
            <div className="vet-acciones">
              <Confirmar key={r.codigo} token={token} reporte={r} alTerminar={fin} />
              <Descartar key={`d-${r.codigo}`} token={token} reporte={r} alTerminar={fin} />
            </div>
          ) : <p className="ds-suave">Solo un veterinario puede confirmar la prioridad.</p>}
        </div>
      </div>
    </article>
  );
}

/** #532: lo que vio el detector del teléfono: la foto con los mismos recuadros y las barras de
 *  calidad del video. Sin resultado (reportes de antes), no se muestra. */
function LoQueVioElDetector({ token, r }: { token: string; r: ReporteEnCola }) {
  const d = r.deteccion;
  const etiqueta = etiquetaDeteccion(d);
  const barras = barrasCalidad(d);
  if (!d) return null;
  return (
    <section className="vet-detector" aria-labelledby={`det-${r.codigo}`}>
      <p className="vet-lbl" id={`det-${r.codigo}`}>Lo que vio el detector del teléfono</p>
      {etiqueta ? <p className={`vet-det vet-det--${etiqueta.bien ? "si" : "no"}`}>{etiqueta.texto}</p>
        : <p className="ds-suave">El detector no se pudo usar en el teléfono (sin analizar).</p>}
      {r.foto && d.cajas.length > 0 && (
        <div className="vet-detector-foto">
          <FotoPrivada token={token} url={r.foto} alt={`Foto del reporte ${r.codigo} con lo que vio el detector`} />
          {d.cajas.map((c, i) => (
            <span key={i} className="vet-caja" aria-hidden="true"
              style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` }}>
              <span>{c.clase === "perro" ? "Perro" : "Gato"} {Math.round(c.score * 100)} %</span></span>))}
        </div>)}
      {barras.length > 0 && (
        <ul className="vet-calidad" aria-label="Calidad del video">
          {barras.map((b) => (
            <li key={b.nombre}><span>{b.nombre}</span>
              <span className="vet-calidad-barra" role="meter" aria-label={b.nombre} aria-valuemin={0}
                aria-valuemax={100} aria-valuenow={b.valor}><i style={{ width: `${b.valor}%` }} /></span>
              <b>{b.valor} %</b></li>))}
        </ul>)}
    </section>
  );
}
