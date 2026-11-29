// Flujo «Elige a tu compañero» del adoptante (#420): a qué pantalla se va con cada toque y lo
// que se muestra de cada animal. Todo es puro (sin React ni navegador) para probarlo con vitest.
// Los datos salen del servidor tal cual: el puntaje es el de RF-09 y nada se inventa.
import type { AnimalPublicado, MiSolicitud, Perfil, Recomendado } from "./apiAdopcion";
import { PASTEL, PREGUNTAS, PrefEspecie, Respuestas, responder, respuestasDesdePerfil } from "./encuesta";

export type PantallaAdopcion = "inicio" | "encuesta" | "combinan" | "elegir" | "listo" | "solicitudes"
  | "hogar" | "acompanar"; // #516: «Adoptar es para siempre» (no aceptó el seguimiento)
export type Filtro = "todos" | "perro" | "gato";

export interface EstadoFlujo {
  pantalla: PantallaAdopcion;
  paso: number; // pregunta actual de la encuesta
  respuestas: Respuestas;
  filtro: Filtro;
  elegido: number | null; // animal_id que se mira en «Elige» y en «¡Lo elegiste!»
  desde: PantallaAdopcion; // adónde vuelve «Atrás» desde «Elige»
  guardar: boolean; // la encuesta terminó y falta guardar el perfil
  recien: boolean; // la solicitud se acaba de enviar (confeti)
}

export type Accion =
  // Arreglos, parte C: «¡Empezar!» arranca todo sin marcar; «Cambiar mis respuestas» (desde
  // «Mi hogar») precarga lo guardado.
  | { tipo: "empezar"; perfil: Perfil | null; precargar?: boolean; paso?: number } // #516: «Cambiar» abre esa pregunta
  | { tipo: "responder"; opcion: number }
  | { tipo: "guardado" }
  | { tipo: "atras" }
  | { tipo: "verTodos" }
  | { tipo: "ver"; animal: number }
  | { tipo: "filtrar"; filtro: Filtro }
  | { tipo: "mover"; ids: number[]; paso: 1 | -1 }
  | { tipo: "solicitado"; animal: number; recien: boolean }
  | { tipo: "irA"; pantalla: "inicio" | "solicitudes" | "hogar" | "combinan" | "acompanar" };

export const INICIAL: EstadoFlujo = { pantalla: "inicio", paso: 0, respuestas: {}, filtro: "todos",
  elegido: null, desde: "inicio", guardar: false, recien: false };

const filtroDe = (e?: PrefEspecie): Filtro => (e === "perro" || e === "gato" ? e : "todos");

export function flujo(s: EstadoFlujo, a: Accion): EstadoFlujo {
  switch (a.tipo) {
    case "empezar": // precargadas: las del perfil (servidor) y especie y tamaño de esta visita
      return { ...s, pantalla: "encuesta", paso: a.paso ?? 0, guardar: false,
               desde: a.precargar ? "hogar" : "inicio",  // adónde vuelve «Atrás» en la 1.ª
               respuestas: a.precargar
                 ? { especie: s.respuestas.especie, tamano: s.respuestas.tamano,
                     ...respuestasDesdePerfil(a.perfil) }
                 : {} };
    case "responder": {
      const respuestas = responder(s.respuestas, PREGUNTAS[s.paso], a.opcion);
      if (s.paso < PREGUNTAS.length - 1) return { ...s, respuestas, paso: s.paso + 1 };
      // #516: con «Ahora no» al seguimiento no hay matches: se guarda y se explica por qué.
      return { ...s, respuestas, pantalla: respuestas.acepta_seguimiento === false ? "acompanar" : "combinan",
               guardar: true, filtro: filtroDe(respuestas.especie) };
    }
    case "guardado":
      return { ...s, guardar: false };
    case "atras":
      if (s.pantalla === "encuesta" && s.paso > 0) return { ...s, paso: s.paso - 1 };
      if (s.pantalla === "elegir") return { ...s, pantalla: s.desde };
      if (s.pantalla === "encuesta" && s.desde === "hogar") return { ...s, pantalla: "hogar" };
      if (s.pantalla === "hogar") return { ...s, pantalla: "inicio" };
      return { ...s, pantalla: "inicio" };
    case "verTodos":
      return { ...s, pantalla: "elegir", filtro: "todos", desde: desdeValido(s.pantalla) };
    case "ver":
      return { ...s, pantalla: "elegir", elegido: a.animal, filtro: "todos",
               desde: desdeValido(s.pantalla) };
    case "filtrar":
      return { ...s, filtro: a.filtro };
    case "mover": {
      if (a.ids.length === 0) return s;
      const i = Math.max(0, a.ids.indexOf(actual(a.ids, s.elegido) as number));
      return { ...s, elegido: a.ids[(i + a.paso + a.ids.length) % a.ids.length] };
    }
    case "solicitado":
      return { ...s, pantalla: "listo", elegido: a.animal, recien: a.recien };
    case "irA":
      return { ...s, pantalla: a.pantalla, recien: false };
  }
}

const desdeValido = (p: PantallaAdopcion): PantallaAdopcion =>
  (p === "combinan" || p === "solicitudes" ? p : "inicio");

/** El animal que se muestra: el elegido si sigue en la lista; si no, el primero. */
export function actual(ids: number[], elegido: number | null): number | null {
  return elegido !== null && ids.includes(elegido) ? elegido : (ids[0] ?? null);
}

// ---------- lo que se muestra de cada animal ----------

export function filtrar<T extends AnimalPublicado>(animales: T[], f: Filtro): T[] {
  return f === "todos" ? animales : animales.filter((a) => a.especie === f);
}

export function contar(animales: AnimalPublicado[]): Record<Filtro, number> {
  return { todos: animales.length, perro: filtrar(animales, "perro").length,
           gato: filtrar(animales, "gato").length };
}

/** Los 3 que más combinan (ya vienen ordenados por el puntaje del servidor), filtrados por
 *  especie y tamaño. Si el filtro deja la lista vacía se afloja y se avisa con «ajustado». */
export function mejores(recomendados: Recomendado[], r: Respuestas):
  { lista: Recomendado[]; ajustado: boolean } {
  const especie = (a: Recomendado) => !r.especie || r.especie === "igual" || a.especie === r.especie;
  const tamano = (a: Recomendado) => !r.tamano || r.tamano === "igual" || a.tamano === r.tamano;
  for (const prueba of [(a: Recomendado) => especie(a) && tamano(a), especie]) {
    const lista = recomendados.filter(prueba);
    if (lista.length) return { lista: lista.slice(0, 3), ajustado: prueba === especie };
  }
  return { lista: recomendados.slice(0, 3), ajustado: recomendados.length > 0 };
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** La razón más fuerte del puntaje, para la tarjeta. */
export const razonCorta = (r: Recomendado) => (r.razones[0] ? mayuscula(r.razones[0]) + "." : "");

export const TAMANO: Record<string, string> = { pequeno: "pequeño", mediano: "mediano", grande: "grande" };
export const fondoDe = (animalId: number) => PASTEL[Math.abs(animalId) % PASTEL.length];
export const especieTexto = (especie: string) => (especie === "gato" ? "Gatito" : "Perrito");

export function edadTexto(meses: number): string {
  if (meses < 12) return `${meses} ${meses === 1 ? "mes" : "meses"}`;
  const anos = Math.floor(meses / 12);
  return `${anos} ${anos === 1 ? "año" : "años"}`;
}

/** «3,5 kg»: coma decimal, sin ceros de más. */
export const kg = (v: number) => `${String(Math.round(v * 10) / 10).replace(".", ",")} kg`;

/** Franja «Hoy → De adulto» con la edad, el tamaño y los pesos que registró el refugio (los
 *  pesos solo si los hay: #422). */
export function hoyYAdulto(a: AnimalPublicado): { hoy: string; adulto: string } {
  const tamano = TAMANO[a.tamano] ?? a.tamano;
  const hoy = edadTexto(a.edad_meses) + (a.peso_kg ? ` · ${kg(a.peso_kg)}` : "");
  const estimado = a.peso_adulto_kg ? ` · ~${kg(a.peso_adulto_kg)}` : "";
  return a.edad_meses < 12
    ? { hoy, adulto: `${mayuscula(tamano)}${estimado}` }
    : { hoy, adulto: `Ya es adulto${estimado || ` · tamaño ${tamano}`}` };
}

export interface Estadistica { etiqueta: string; valor: number; texto: string; color?: string }

/** #422: las 4 barras del prototipo, con sus colores; solo las que el refugio llenó. */
export function ficha(a: AnimalPublicado): Estadistica[] {
  const barras: [string, number | null | undefined, string][] = [
    ["Cariño", a.carino, "#E8508A"], ["Energía", a.energia_nivel, "#F2A93B"],
    ["Juego", a.juego, "#7A5AF8"], ["Calma", a.calma, "#3FA66B"]];
  return barras.filter(([, v]) => typeof v === "number")
    .map(([etiqueta, v, color]) => ({ etiqueta, valor: v as number, texto: String(v), color }));
}

/** Con quién convive y qué necesita (siempre, aunque no haya ficha: RN-05 depende de esto). */
export function convivencia(a: AnimalPublicado): string[] {
  return [a.apto_ninos ? "Convive con niños" : "Mejor sin niños",
          a.apto_otros_animales ? "Convive con otros animales" : "Mejor sin otros animales",
          a.necesita_patio ? "Necesita patio" : "Sin patio está bien"];
}

/** #477: la convivencia como íconos pequeños (sí, no u «ojo»: necesita patio), con su texto. */
export interface IconoConvivencia { clave: "ninos" | "animales" | "patio"; marca: "si" | "no" | "ojo"; texto: string }
export function convivenciaIconos(a: AnimalPublicado): IconoConvivencia[] {
  const [ninos, animales, patio] = convivencia(a);
  return [{ clave: "ninos", marca: a.apto_ninos ? "si" : "no", texto: ninos },
          { clave: "animales", marca: a.apto_otros_animales ? "si" : "no", texto: animales },
          { clave: "patio", marca: a.necesita_patio ? "ojo" : "si", texto: patio }];
}

/** #477: índice de la última tarjeta de la fila donde está `i`; el detalle se abre después de ella. */
export function finDeFila(i: number, columnas: number, total: number): number {
  const c = Math.max(1, columnas);
  return Math.min(total - 1, Math.floor(i / c) * c + c - 1);
}

/** Barras del recuadro: la ficha del refugio (si la hay) y el puntaje del servidor (si lo hay).
 *  Nada se inventa: sin datos, no hay barra. */
export function estadisticas(a: AnimalPublicado | Recomendado): Estadistica[] {
  const filas = ficha(a);
  if ("puntaje" in a) {
    filas.push({ etiqueta: "Compatibilidad", valor: a.puntaje, texto: `${a.puntaje} %`, color: "#3B82C4" });
  }
  return filas;
}

/** Una línea para la tarjeta: «Gatito · 2 años · tamaño pequeño». */
export const resumenCorto = (a: AnimalPublicado) =>
  `${especieTexto(a.especie)} · ${edadTexto(a.edad_meses)} · tamaño ${TAMANO[a.tamano] ?? a.tamano}`;

/** Insignias: las etiquetas del refugio (#422); sin ellas, lo que dice la publicación. */
export function insignias(a: AnimalPublicado): string[] {
  if (a.etiquetas?.length) return a.etiquetas.slice(0, 3);
  return [`Energía ${a.energia}`, a.apto_ninos ? "Convive con niños" : "",
          a.apto_otros_animales ? "Convive con otros animales" : "",
          a.necesita_patio ? "Necesita patio" : "Sin patio está bien"].filter(Boolean);
}

// ---------- solicitudes ----------

const ABIERTAS = ["pendiente", "visita"];
export const ESTADO_SOLICITUD: Record<string, string> = { pendiente: "Pendiente",
  visita: "Visita pedida", aprobada: "Aprobada", rechazada: "No aprobada", devuelta: "Devuelta",
  cancelada: "Cancelada por ti" };

/** La solicitud más reciente de este animal (la abierta primero), si hay. */
export function solicitudDe(mias: MiSolicitud[], animalId: number | null): MiSolicitud | undefined {
  const suyas = mias.filter((s) => s.animal_id === animalId)
    .sort((x, y) => y.creada_en.localeCompare(x.creada_en));
  return suyas.find((s) => ABIERTAS.includes(s.estado)) ?? suyas[0];
}
export const abierta = (s?: MiSolicitud) => !!s && ABIERTAS.includes(s.estado);

/** #520: la etiqueta de la tarjeta. A quien ya lo pidió, «Ya lo solicitaste»; si alguien más lo
 *  pidió (solicitud abierta), «En proceso de adopción»; si no, nada. */
export function etiquetaProceso(a: AnimalPublicado, mias: MiSolicitud[] = []): string | null {
  if (abierta(solicitudDe(mias, a.animal_id))) return "Ya lo solicitaste";
  return a.en_proceso ? "En proceso de adopción" : null;
}

export type EstadoPaso = "hecho" | "ahora" | "luego" | "no";
export interface Paso { titulo: string; detalle: string; estado: EstadoPaso }

/** Pasos siguientes según el estado real de la solicitud (nunca se promete lo que no pasó). */
export function pasosSolicitud(estado: string, otroHogar = false): Paso[] {
  const enviada: Paso = { titulo: "Solicitud enviada", detalle: "El refugio ya la tiene", estado: "hecho" };
  const casa = (e: EstadoPaso, detalle: string): Paso => ({ titulo: "¡A casa!", detalle, estado: e });
  switch (estado) {
    case "pendiente": return [enviada,
      { titulo: "El refugio la revisa", detalle: "Puede pedirte una visita o una charla", estado: "ahora" },
      casa("luego", "Si la aprueban, firmas el compromiso en el refugio")];
    case "visita": return [enviada,
      { titulo: "Visita y charla con el refugio", detalle: "Te contactarán para agendarla", estado: "ahora" },
      casa("luego", "Si la aprueban, firmas el compromiso en el refugio")];
    case "aprobada": return [enviada,
      { titulo: "¡El refugio la aprobó!", detalle: "Ya revisaron tu hogar", estado: "hecho" },
      casa("ahora", "Descarga el compromiso, imprímelo y fírmalo en el refugio")];
    case "rechazada": if (otroHogar) return [enviada,
      { titulo: "Encontró hogar con otra familia", detalle: "Gracias por querer adoptar: hay más compañeros esperándote", estado: "no" }];
      return [enviada,
      { titulo: "El refugio no la aprobó", detalle: "Puedes elegir a otro compañero", estado: "no" }];
    case "cancelada": return [enviada,
      { titulo: "Cancelaste la solicitud", detalle: "Si cambias de idea, puedes volver a solicitarlo", estado: "no" }];
    default: return [enviada,
      { titulo: ESTADO_SOLICITUD[estado] ?? mayuscula(estado), detalle: "Pregunta en el refugio por los detalles", estado: "no" }];
  }
}
