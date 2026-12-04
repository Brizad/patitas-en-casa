import { useCallback, useEffect, useRef, useState } from "react";
import { Cuenta, ReporteEnCola, cola, descartar } from "./api";
import { FilaHistorial, NOMBRE_ACCION, historial } from "./apiHistorial";
import { colorEspera, esDeHoy, fechaExacta } from "./bandejas";
import Cargando from "./Cargando";
import "./vet.css"; // antes que el detalle: sus reglas del celular van después y ganan
import ColaDetalle from "./ColaDetalle";
import { Actividad, ICONO, ResumenCola, TuSemana } from "./ColaLado";
import { resumenAvisos } from "./Confirmar";
import { FotoPrivada } from "./Evidencias";
import { Huella, Icono } from "./Ilustraciones";
import { NOMBRE_PRIORIDAD, etiquetaEstado, faltaJustificacion, haceCuanto, textoError } from "./mensajes";
import {
  Evento, Semana, actividadReciente, esperaCorta, etiquetaDeteccion, fechaDeHoy, filtrarCola, miSemana, nombreCorto, queEs,
  resumenCola, zonaDe,
} from "./panelVet";

type Pestana = "revisar" | "atrasados" | "hoy";
const REFRESCO_MS = 30_000; // #522: la cola no se refrescaba sola; ahora cada 30 s

/** Cola priorizada (RF-04) con el orden único del servidor (#496): nivel y luego el más antiguo.
 *  #522: panel renovado (docs/prototipo/panel-veterinario.html) con los mismos datos y acciones. */
export default function Cola({ token, cuenta, alContar }: {
  token: string; cuenta: Cuenta; alContar?: (porRevisar: number) => void;
}) {
  const esVet = cuenta.rol === "veterinario";
  const [reportes, setReportes] = useState<ReporteEnCola[]>([]);
  // #557: "error" = la última carga falló (se muestra «Reintentar», no «—»).
  const [semana, setSemana] = useState<Semana | null | "error">(null);
  const [eventos, setEventos] = useState<Evento[] | null | "error">(null);
  const [falloCola, setFalloCola] = useState(false);
  const [elegido, setElegido] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [buscar, setBuscar] = useState("");
  const titulo = useRef<HTMLHeadingElement>(null);
  const [aviso, setAviso] = useState<{ codigo: string; texto: string; estado?: string } | null>(null);
  const [pestana, setPestana] = useState<Pestana>("revisar");
  const [archivando, setArchivando] = useState<string | null>(null);

  const recargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCargando(true);
    if (esVet) { // solo de lectura y solo del veterinario: si fallan, esas tarjetas piden «Reintentar»
      miSemana(token).then(setSemana).catch(() => setSemana("error"));
      actividadReciente(token).then(setEventos).catch(() => setEventos("error"));
    }
    try {
      setReportes(await cola(token));
      setError("");
      setFalloCola(false);
    } catch (e) {
      setError(textoError(e));
      setFalloCola(true);
    } finally {
      setCargando(false);
    }
  }, [token, esVet]);

  useEffect(() => { void recargar(); }, [recargar]);
  useEffect(() => {
    const id = window.setInterval(() => { if (!document.hidden) void recargar(true); }, REFRESCO_MS);
    return () => window.clearInterval(id);
  }, [recargar]);

  const resumen = resumenCola(reportes);
  useEffect(() => { alContar?.(resumen.porRevisar); }, [alContar, resumen.porRevisar]);
  const filtrados = filtrarCola(reportes, buscar);
  const porRevisar = filtrados.filter((r) => !r.atrasado);
  const atrasados = filtrados.filter((r) => r.atrasado);
  const visibles = pestana === "atrasados" ? atrasados : porRevisar;
  const detalle = reportes.find((r) => r.codigo === elegido) ?? null;

  function terminado(codigo: string, texto: string) {
    setAviso({ codigo, texto });
    setElegido(null);
    void recargar();
    titulo.current?.focus(); // D-08: con teclado, el foco vuelve a la cola
  }

  return (
    <section className={`vet${detalle ? " vet--con-detalle" : ""}`}>
      <header className="vet-top">
        <div className="vet-saludo">
          <small className="vet-fecha">{fechaDeHoy()}</small>
          <h1>¡Buen turno{cuenta.nombre ? `, ${nombreCorto(cuenta.nombre)}` : ""}! <span aria-hidden="true">🩺</span></h1>
        </div>
        <label className="vet-buscar"><Icono d={ICONO.lupa} tam={18} grosor={2.2} />
          <span className="visualmente-oculto">Buscar por código o barrio</span>
          <input type="search" value={buscar} placeholder="Buscar por código o barrio…"
            onChange={(e) => setBuscar(e.target.value)} /></label>
        <span className="vet-vivo"><i aria-hidden="true" />Se actualiza solo</span>
        <button className="vet-bt" onClick={() => void recargar()} disabled={cargando}>
          <Icono d={ICONO.actualizar} tam={16} grosor={2.2} /> Actualizar</button>
      </header>
      <ResumenCola resumen={resumen} error={falloCola || (esVet && semana === "error")} alReintentar={() => void recargar()}
        revisadosHoy={esVet && semana && semana !== "error" ? semana.revisados_hoy : null}
        alRevisar={(p) => { setPestana(p); setBuscar(""); titulo.current?.focus(); }} />
      {error && <p className="ds-msg ds-msg--error" role="alert">{error}</p>}
      {aviso && (
        <div className="ds-msg ds-msg--ok" role="status">
          <p><code>{aviso.codigo}</code>: {aviso.texto}</p>
          {aviso.estado && <p>{aviso.estado}</p>}
          <button onClick={async () => setAviso({ ...aviso, estado: await resumenAvisos(token, aviso.codigo) })}>
            Ver estado de los avisos</button>
        </div>)}
      <div className="vet-grid">
        <div className="vet-card vet-cola">
          <h2 id="cola" tabIndex={-1} ref={titulo}>Cola de triaje</h2>
          <div className="pestanas-bandeja" role="tablist" aria-label="Bandeja del veterinario">
            {([["revisar", "Por revisar", porRevisar.length], ["atrasados", "Atrasados", atrasados.length],
              ["hoy", "Revisados hoy", null]] as [Pestana, string, number | null][]).map(([id, nombre, n]) => (
              <button key={id} role="tab" aria-selected={pestana === id} onClick={() => setPestana(id)}>
                {nombre}{n !== null && <span className="contador">{n}</span>}</button>))}
          </div>
          {pestana === "hoy" ? <RevisadosHoy token={token} /> : (
            <>
              {cargando && !error && reportes.length === 0 && <Cargando que="la cola" />}
              {pestana === "atrasados" && atrasados.length > 0 && (
                <p className="ds-msg aviso-atrasados">Estos casos llevan más de 3 días sin avanzar. Revísalos o archívalos.</p>)}
              {!cargando && !error && visibles.length === 0 && (buscar.trim()
                ? <p className="ds-vacio"><strong>Nada coincide con «{buscar.trim()}».</strong></p>
                : pestana === "revisar" ? (
                  <div className="ds-vacio vet-vacio"><img src="/diseno/ilustraciones/sin-reportes.svg" alt="" width="160" height="120" />
                    <strong>Nada nuevo por revisar</strong>
                    <span>Cuando llegue un reporte aparecerá aquí, ordenado por urgencia.</span>
                    {atrasados.length > 0 && ( /* #546: la cola guía a lo que sí espera */
                      <p className="vet-pista"><Icono d={ICONO.reloj} tam={22} grosor={2.2} />
                        <span><b>Tienes {atrasados.length} {atrasados.length === 1 ? "caso atrasado" : "casos atrasados"}</b>
                          <small>Llevan más de 72 horas sin avanzar.</small></span>
                        <button type="button" onClick={() => setPestana("atrasados")}>Ver</button></p>)}
                  </div>)
                  : <p className="ds-vacio"><strong>No hay casos atrasados.</strong></p>)}
              <ul className="vet-casos">
                {visibles.map((r) => (
                  <li key={r.codigo}>
                    <TarjetaCaso token={token} r={r} elegido={r.codigo === elegido} alElegir={() => setElegido(r.codigo)} />
                    {r.atrasado && esVet && (
                      <div className="acciones acciones-atrasado">
                        <button onClick={() => setElegido(r.codigo)}>Revisar ahora</button>
                        <button onClick={() => setArchivando(archivando === r.codigo ? null : r.codigo)}
                          aria-expanded={archivando === r.codigo}>Archivar: no se pudo verificar</button>
                      </div>)}
                    {archivando === r.codigo && (
                      <Archivar token={token} codigo={r.codigo} alCancelar={() => setArchivando(null)}
                        alTerminar={(texto) => { setArchivando(null); terminado(r.codigo, texto); }} />)}
                  </li>))}
              </ul>
            </>)}
        </div>
        <ColaDetalle token={token} esVet={esVet} reporte={detalle} casos={filtrados} alCerrar={() => setElegido(null)}
          alElegir={(codigo) => { // #546: un pin del mapa abre el caso y su pestaña de la cola
            setPestana(reportes.find((x) => x.codigo === codigo)?.atrasado ? "atrasados" : "revisar");
            setElegido(codigo);
          }} alTerminar={terminado} />
        {esVet && (
          <div className="vet-lado">
            <TuSemana semana={semana} alReintentar={() => void recargar()} />
            <Actividad eventos={eventos} alReintentar={() => void recargar()} />
          </div>)}
      </div>
    </section>
  );
}

/** #522: miniatura (o patita), código y animal, zona, «hace X», espera con color y prioridad. */
function TarjetaCaso({ token, r, elegido, alElegir }: {
  token: string; r: ReporteEnCola; elegido: boolean; alElegir: () => void;
}) {
  const zona = zonaDe(r.ubicacion);
  const que = queEs(r);
  const revisar = r.estado === "requiere_revision" || r.estado === "sin_clasificar";
  const detector = etiquetaDeteccion(r.deteccion);  // #532
  return (
    <button className={`item tarjeta-caso${elegido ? " activo" : ""}`} data-nivel={r.nivel}
      onClick={alElegir} aria-pressed={elegido}>
      {r.foto ? <FotoPrivada token={token} url={r.foto} alt={`Foto del reporte ${r.codigo}`} className="vet-mini" />
        : <span className="vet-mini vet-mini--patita"><Huella tam={24} color="#7A5AF8" />
          <span className="visualmente-oculto">Sin foto</span></span>}
      <span className="caso-t">
        <b><code>{r.codigo}</code>{que ? ` · ${que}` : ""}</b>
        <small>{zona ? `${zona} · ` : ""}{haceCuanto(r.creado_en)}
          {revisar ? ` · ${etiquetaEstado(r.estado, r.prioridad)}` : ""}
          {r.posibles_duplicados.length > 0 ? " · posible duplicado" : ""}</small>
        {detector && <span className={`vet-det vet-det--${detector.bien ? "si" : "no"}`}>{detector.texto}</span>}
      </span>
      <span className={`espera espera--${colorEspera(r.creado_en)}`} title={fechaExacta(r.creado_en)}>
        {esperaCorta(r.creado_en)}</span>
      <span className={`pri pri--${r.prioridad}`}>{NOMBRE_PRIORIDAD[r.prioridad]}</span>
    </button>
  );
}

/** #496: archivar un caso atrasado que no se pudo verificar, con motivo obligatorio (RN-16, D-07). */
function Archivar({ token, codigo, alCancelar, alTerminar }: {
  token: string; codigo: string; alCancelar: () => void; alTerminar: (texto: string) => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (faltaJustificacion("critica", "alta", motivo)) {
      setError("Escribe el motivo: 10 caracteres o más, con palabras.");
      return;
    }
    try {
      await descartar(token, codigo, "archivado", motivo.trim());
      alTerminar("Archivado: no se pudo verificar. El ciudadano lo verá cerrado.");
    } catch (err) {
      setError(textoError(err));
    }
  }
  return (
    <form className="ajuste" onSubmit={enviar} noValidate>
      <label>Motivo del archivo (obligatorio)
        <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} /></label>
      {error && <p className="ds-msg ds-msg--error" role="alert">{error}</p>}
      <div className="acciones">
        <button className="principal">Archivar</button>
        <button type="button" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

/** #496: lo que este veterinario decidió hoy (día de Colombia). */
function RevisadosHoy({ token }: { token: string }) {
  const [filas, setFilas] = useState<FilaHistorial[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    historial(token).then((h) => setFilas(h.filter((f) => esDeHoy(f.fecha))))
      .catch((e) => setError(textoError(e)));
  }, [token]);
  if (error) return <p className="ds-msg ds-msg--error" role="alert">{error}</p>;
  if (!filas) return <Cargando que="lo revisado hoy" />;
  if (filas.length === 0) return <p className="ds-vacio"><strong>Hoy aún no has revisado casos.</strong></p>;
  return (
    <ul className="lista-simple revisados-hoy">
      {filas.map((f) => (
        <li key={`${f.codigo}-${f.fecha}`}><code>{f.codigo}</code> · {NOMBRE_ACCION[f.accion]}
          {f.prioridad_final ? ` · ${NOMBRE_PRIORIDAD[f.prioridad_final]}` : ""}
          {" "}<span className="ds-suave" title={fechaExacta(f.fecha)}>{haceCuanto(f.fecha)}</span></li>))}
    </ul>
  );
}
