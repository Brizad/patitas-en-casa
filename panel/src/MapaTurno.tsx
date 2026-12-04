// «Mapa del turno» (#546), como docs/prototipo/panel-personal-v2.html: en el recuadro central, mientras
// no hay un reporte elegido, los casos abiertos de la cola con un pin del color de su prioridad. Tocar
// (o Enter sobre) un pin abre ese caso. Mismo Leaflet y teselas que MapaCasos y MiniMapa (#442). Sin
// internet, el mapa avisa y la lista de la izquierda sigue funcionando.
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { ReporteEnCola } from "./api";
import { NOMBRE_PRIORIDAD } from "./mensajes";
import { COLOR_PIN, casosAbiertos, pinesDelTurno } from "./panelVet";

const TESELAS = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATRIBUCION = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const CUCUTA: [number, number] = [7.8939, -72.5078];

export default function MapaTurno({ casos, alElegir }: {
  casos: ReporteEnCola[]; alElegir: (codigo: string) => void;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const capa = useRef<L.LayerGroup | null>(null);
  const elegir = useRef(alElegir);
  elegir.current = alElegir;
  const [sinMapa, setSinMapa] = useState(false);
  const pines = pinesDelTurno(casos);

  useEffect(() => {
    if (!caja.current) return;
    const m = L.map(caja.current, { center: CUCUTA, zoom: 13, scrollWheelZoom: false });
    m.attributionControl.setPrefix(false);
    let cargadas = 0;
    let fallas = 0;
    L.tileLayer(TESELAS, { maxZoom: 19, attribution: ATRIBUCION, referrerPolicy: "strict-origin-when-cross-origin" })
      .on("tileload", () => { cargadas += 1; setSinMapa(false); })
      .on("tileerror", () => { fallas += 1; if (cargadas === 0 && fallas >= 2) setSinMapa(true); })
      .addTo(m);
    if (!navigator.onLine) setSinMapa(true);
    mapa.current = m;
    capa.current = L.layerGroup().addTo(m);
    return () => { m.remove(); mapa.current = null; };
  }, []);

  const clave = pines.map((p) => `${p.codigo}:${p.prioridad}`).join(",");
  useEffect(() => {
    const m = mapa.current;
    const grupo = capa.current;
    if (!m || !grupo) return;
    grupo.clearLayers();
    for (const p of pines) {
      const nombre = `${p.codigo} · ${NOMBRE_PRIORIDAD[p.prioridad]}`;
      L.marker([p.latitud, p.longitud], {
        title: nombre, keyboard: true, riseOnHover: true, // el título es su nombre (botón con teclado)
        // Clase por prioridad (la CSP no deja estilos en el HTML) y un HTML fijo, sin datos.
        icon: L.divIcon({ className: `pin-turno pin-turno--${p.prioridad}`, iconSize: [26, 26],
          iconAnchor: [13, 31], html: "<span></span>" }),
      }).on("click", () => elegir.current(p.codigo))
        // Con teclado: Leaflet solo abre con Enter si el pin tiene «popup»; aquí Enter o Espacio abren el caso.
        .on("keypress", (e: L.LeafletKeyboardEvent) => {
          if (e.originalEvent.key === "Enter" || e.originalEvent.key === " ") elegir.current(p.codigo);
        }).addTo(grupo);
    }
    if (pines.length > 1) m.fitBounds(L.latLngBounds(pines.map((p) => [p.latitud, p.longitud])), { padding: [30, 30], maxZoom: 15 });
    else if (pines.length === 1) m.setView([pines[0].latitud, pines[0].longitud], 15);
    m.invalidateSize();
  }, [clave]); // los pines cambian solo si cambian los casos o su prioridad

  return (
    <div className="vet-card vet-detalle vet-turno">
      <h2>Mapa del turno</h2>
      <p className="vet-turno-sub">Los casos abiertos en Cúcuta. Toca un pin o un caso de la lista para ver el detalle.</p>
      <div className="vet-turno-mapa">
        <div ref={caja} className="mapa-turno" role="region"
          aria-label="Mapa de los casos abiertos: un pin por caso, del color de su prioridad" />
        {sinMapa && (
          <p className="vet-turno-aviso" role="status">No se pudo cargar el mapa (¿sin conexión?). La lista de la
            izquierda sigue funcionando.</p>)}
      </div>
      <ul className="vet-leyenda" aria-label="Colores de prioridad">
        {(["critica", "alta", "media", "baja"] as const).map((p) => (
          <li key={p}><i style={{ background: COLOR_PIN[p] }} aria-hidden="true" />{NOMBRE_PRIORIDAD[p]}</li>))}
        <li className="vet-leyenda-n">{casosAbiertos(casos.length)}
          {pines.length < casos.length && ` · ${casos.length - pines.length} sin punto en el mapa`}</li>
      </ul>
    </div>
  );
}
