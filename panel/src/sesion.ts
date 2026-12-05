// #557: cuándo vence la sesión y cuándo avisar. Funciones puras (sesion.test.ts).
//
// El token dice cuánto dura (exp - iat). Se cuenta desde que llegó a este equipo y no con la
// hora del token: así no importa si el reloj del teléfono está corrido.

/** Dos minutos antes de vencer sale «Tu sesión está por cerrarse». */
export const AVISO_ANTES_MS = 2 * 60_000;

/** Segundos que dura el token según su contenido, o null si no se puede leer. */
export function duracionDelToken(token: string): number | null {
  try {
    const parte = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const datos = JSON.parse(atob(parte.padEnd(Math.ceil(parte.length / 4) * 4, "=")));
    const segundos = Number(datos.exp) - Number(datos.iat);
    return Number.isFinite(segundos) && segundos > 0 ? segundos : null;
  } catch {
    return null;
  }
}

/** Momento (ms de este equipo) en que vence un token recibido en «recibido», o null. */
export function momentoDeVencer(token: string, recibido: number): number | null {
  const segundos = duracionDelToken(token);
  return segundos === null ? null : recibido + segundos * 1000;
}

export type EtapaSesion = "normal" | "por_cerrarse" | "vencida";

export function etapaSesion(vence: number | null, ahora: number): EtapaSesion {
  if (vence === null) return "normal"; // sin fecha legible: el servidor decide con su 401
  if (ahora >= vence) return "vencida";
  return ahora >= vence - AVISO_ANTES_MS ? "por_cerrarse" : "normal";
}
