// Panel del veterinario (#522): llamadas de solo lectura y funciones puras (probadas con vitest).
// Todo sale del sistema: si no hay dato, «—» o no se muestra. El orden de la cola lo decide el
// servidor; aquí solo se cuenta, se filtra y se da formato.
import { Deteccion, Prioridad, ReporteEnCola, pedir } from "./api";
import { SIN_DATO, ZONA_HORARIA, esDeHoy, textoEspecie } from "./bandejas";

export interface Semana {
  dias: { fecha: string; revisados: number }[]; hoy: string; total: number; revisados_hoy: number;
  tiempo_medio_minutos: number | null;
}
export type TipoEvento = "nuevo" | "triaje" | "en_camino" | "en_sitio" | "atendido" | "informe";
export interface Evento {
  tipo: TipoEvento; codigo: string; fecha: string; detalle: string | null; fotos: number | null;
}

export const miSemana = (t: string) => pedir<Semana>("/veterinario/semana", {}, t);
export const actividadReciente = (t: string) => pedir<Evento[]>("/veterinario/actividad", {}, t);

/** «Domingo 29 de noviembre», en la hora de Colombia. */
export function fechaDeHoy(ahora: number = Date.now()): string {
  const texto = new Date(ahora).toLocaleDateString("es-CO", {
    weekday: "long", day: "numeric", month: "long", timeZone: ZONA_HORARIA }).replace(",", "");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** El nombre para el saludo: el primero («Ana»), con su título si lo trae («Dra. Ana»). */
export function nombreCorto(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "";
  return partes[0].endsWith(".") && partes[1] ? `${partes[0]} ${partes[1]}` : partes[0];
}

/** Barrio o zona del reporte, si la tiene (#528: el barrio; los viejos, la comuna). */
export function zonaDe(u: ReporteEnCola["ubicacion"]): string | null {
  if (u.barrio) return u.barrio;
  return u.comuna ? `Comuna ${u.comuna}` : null;
}

/** «Perro · herido» o lo que se sepa del reporte; si no se sabe nada, nada. */
export function queEs(r: ReporteEnCola): string | null {
  if (r.especie) return `${textoEspecie(r.especie)}${r.estado_animal ? ` ${r.estado_animal}` : ""}`;
  return r.estado_animal ? textoEspecie(r.estado_animal) : null;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Busca por código o barrio (sin importar tildes ni mayúsculas); vacío = todos. */
export function filtrarCola(casos: ReporteEnCola[], texto: string): ReporteEnCola[] {
  const buscado = sinTildes(texto);
  if (!buscado) return casos;
  return casos.filter((r) => [r.codigo, zonaDe(r.ubicacion) ?? "", r.ubicacion.direccion ?? ""]
    .some((campo) => sinTildes(campo).includes(buscado)));
}

export interface Resumen { porRevisar: number; nuevosHoy: number; criticos: number; atrasados: number }

/** Las tarjetas de arriba, con la cola real: crítica = nivel urgente (#496). */
export function resumenCola(casos: ReporteEnCola[], ahora: number = Date.now()): Resumen {
  const porRevisar = casos.filter((r) => !r.atrasado);
  return {
    porRevisar: porRevisar.length,
    nuevosHoy: porRevisar.filter((r) => esDeHoy(r.creado_en, ahora)).length,
    criticos: porRevisar.filter((r) => r.nivel === "urgente").length,
    atrasados: casos.length - porRevisar.length,
  };
}

/** «hoy · 9:41 a. m.» o «27 nov · 9:41 a. m.», en la hora de Colombia. */
export function momentoCorto(iso: string, ahora: number = Date.now()): string {
  const fecha = new Date(iso);
  const hora = fecha.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", timeZone: ZONA_HORARIA });
  const dia = esDeHoy(iso, ahora) ? "hoy"
    : fecha.toLocaleDateString("es-CO", { day: "numeric", month: "short", timeZone: ZONA_HORARIA })
      .replace(" de ", " ").replace(".", "");
  return `${dia} · ${hora}`;
}

/** «12 min», «2 h», «3 d»: la espera corta de la tarjeta. */
export function esperaCorta(desdeIso: string, ahora: number = Date.now()): string {
  const minutos = Math.max(0, Math.floor((ahora - Date.parse(desdeIso)) / 60000));
  if (minutos < 60) return `${minutos} min`;
  if (minutos < 1440) return `${Math.floor(minutos / 60)} h`;
  return `${Math.floor(minutos / 1440)} d`;
}

/** «18 min» o «1 h 20 min»; sin dato, «—». */
export function textoMinutos(minutos: number | null): string {
  if (minutos === null) return SIN_DATO;
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  return minutos % 60 ? `${horas} h ${minutos % 60} min` : `${horas} h`;
}

/** #546: cómo se ve una tarjeta de arriba. «alerta» (amarilla, con «Revisar →») solo si hay algo que
 *  atender; en 0 o sin dato, «calma» (tenue): #557, nunca resaltada por no tener el dato. */
export function estadoTarjeta(valor: number | null, atender: boolean): "alerta" | "calma" | "normal" {
  if (valor === null || valor === 0) return "calma";
  return atender ? "alerta" : "normal";
}

/** #546: sin revisiones esta semana, «Aún no revisas casos esta semana» en vez de barras en cero. */
export const semanaVacia = (s: Semana) => s.total === 0;

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** Barras de lunes a domingo: alto proporcional al día con más (mínimo 6 %), los días que aún
 *  no llegan sin número. */
export function barrasSemana(s: Semana) {
  const maximo = Math.max(1, ...s.dias.map((d) => d.revisados));
  return s.dias.map((d, i) => ({
    dia: DIAS[i], fecha: d.fecha, hoy: d.fecha === s.hoy, futuro: d.fecha > s.hoy,
    valor: d.revisados, alto: Math.max(6, Math.round((d.revisados / maximo) * 92)),
  }));
}

/** Cómo se ve cada evento de «Actividad reciente». */
export const EVENTO: Record<TipoEvento, { titulo: string; estado: string; color: string }> = {
  nuevo: { titulo: "Nuevo reporte", estado: "Nuevo", color: "lila" },
  triaje: { titulo: "Triaje hecho", estado: "Revisado", color: "menta" }, // #546: cada tipo, su color
  en_camino: { titulo: "Rescatista en camino", estado: "En ruta", color: "rosa" },
  en_sitio: { titulo: "Rescatista en el sitio", estado: "En el sitio", color: "amarillo" },
  atendido: { titulo: "Rescate atendido", estado: "Listo", color: "menta" },
  informe: { titulo: "Informe de rescate", estado: "Revisar", color: "amarillo" },
};

export function tituloEvento(e: Evento): string {
  if (e.tipo === "informe" && e.fotos) return `Informe con ${e.fotos} ${e.fotos === 1 ? "foto" : "fotos"}`;
  return EVENTO[e.tipo].titulo;
}

/** #532: la etiqueta de la cola: «✓ Perro detectado (87 %)» o «⚠ Sin animal detectado». Sin
 *  resultado (reportes de antes o el detector no cargó en el teléfono), nada. */
export function etiquetaDeteccion(d: Deteccion | null | undefined): { texto: string; bien: boolean } | null {
  if (!d || d.animal === "sin_analizar") return null;
  if (d.animal === "ninguno") return { texto: "⚠ Sin animal detectado", bien: false };
  const pct = d.confianza === null ? "" : ` (${Math.round(d.confianza * 100)} %)`;
  return { texto: `✓ ${d.animal === "perro" ? "Perro" : "Gato"} detectado${pct}`, bien: true };
}

/** #532: las barras de calidad del video (0 a 100), solo las que trae. */
export function barrasCalidad(d: Deteccion | null | undefined): { nombre: string; valor: number }[] {
  if (!d?.video) return [];
  const v = d.video;
  return ([["Animal visible", v.visible], ["Luz", v.luz], ["Nitidez", v.nitidez], ["Duración", v.duracion]] as const)
    .filter(([, n]) => n !== null).map(([nombre, n]) => ({ nombre, valor: Math.round((n as number) * 100) }));
}

/** #546: «Mapa del turno»: crítica rojo, alta naranja, media amarillo, baja verde. */
export const COLOR_PIN: Record<Prioridad, string> = {
  critica: "#D93B3B", alta: "#F08A24", media: "#FFD23F", baja: "#5BBF7A",
};

export interface PinTurno { codigo: string; prioridad: Prioridad; color: string; latitud: number; longitud: number }

/** Un pin por caso abierto que tiene punto (los reportes viejos sin GPS no van al mapa). */
export function pinesDelTurno(casos: ReporteEnCola[]): PinTurno[] {
  return casos.flatMap((r) => r.ubicacion.latitud === null || r.ubicacion.longitud === null ? [] : [{
    codigo: r.codigo, prioridad: r.prioridad, color: COLOR_PIN[r.prioridad],
    latitud: r.ubicacion.latitud, longitud: r.ubicacion.longitud,
  }]);
}

export const casosAbiertos = (n: number) =>
  n === 0 ? "No hay casos abiertos" : n === 1 ? "1 caso abierto" : `${n} casos abiertos`;

