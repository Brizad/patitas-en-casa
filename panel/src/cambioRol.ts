// Cambio de rol en modo demostración (#545), como docs/prototipo/panel-personal-v2.html. El servidor
// decide todo (solo cuentas @demo.patitas.co y con el modo activo); esto solo arma el menú.
import { Cuenta, pedir } from "./api";

export interface CuentaDemo { rol: string; nombre: string; correo: string }
export interface RolesDemo { actual: string; cuentas: CuentaDemo[] }

/** Las cuentas de demo, o null si el modo está apagado o la sesión no es de demo (404). */
export async function rolesDemo(token: string): Promise<RolesDemo | null> {
  try {
    return await pedir<RolesDemo>("/demo/roles", {}, token);
  } catch {
    return null; // sin botón ni cinta: el panel sigue igual
  }
}

export async function cambiarRolDemo(token: string, rol: string): Promise<{ token: string; cuenta: Cuenta }> {
  const datos = await pedir<{ access_token: string; cuenta: Cuenta }>("/demo/cambiar-rol", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rol }),
  }, token);
  return { token: datos.access_token, cuenta: datos.cuenta };
}

/** Orden, nombre del rol y color del avatar, como el prototipo. */
const ROLES: [string, string, string][] = [
  ["veterinario", "Veterinario", "#E9E2FF"], ["rescatista", "Rescatista", "#FBD9E3"],
  ["coordinador", "Coordinador del refugio", "#D7F0DC"], ["administrador", "Administrador", "#FFF0B8"],
  ["alcaldia", "Alcaldía", "#D6E8F7"], ["adoptante", "Adoptante", "#FFE3C7"],
];

export interface FilaRol extends CuentaDemo { etiqueta: string; color: string; iniciales: string; actual: boolean }

/** «Dra. Ana Pérez (demo)» → «AP»; «Secretaría de Salud (demo)» → «SS»; «Administración (demo)» → «AD». */
export function iniciales(nombre: string): string {
  const palabras = nombre.replace(/\(.*?\)/g, "").split(/\s+/)
    .filter((p) => /^\p{Lu}/u.test(p) && !p.endsWith("."));
  if (palabras.length === 0) return "?";
  if (palabras.length === 1) return palabras[0].slice(0, 2).toUpperCase();
  return (palabras[0][0] + palabras[1][0]).toUpperCase();
}

export function filasDelMenu(datos: RolesDemo): FilaRol[] {
  const orden = (rol: string) => { const i = ROLES.findIndex(([r]) => r === rol); return i < 0 ? ROLES.length : i; };
  return [...datos.cuentas].sort((a, b) => orden(a.rol) - orden(b.rol)).map((c) => {
    const [, etiqueta, color] = ROLES.find(([r]) => r === c.rol) ?? [c.rol, c.rol, "#FFFFFF"];
    return { ...c, etiqueta, color, iniciales: iniciales(c.nombre), actual: c.rol === datos.actual };
  });
}

/** Teclado del menú: Escape cierra; flechas, Inicio y Fin mueven el foco entre `total` opciones. */
export function teclaMenu(tecla: string, foco: number, total: number): { foco: number; cerrar: boolean } | null {
  if (tecla === "Escape") return { foco, cerrar: true };
  if (total === 0) return null;
  const mover: Record<string, number> = {
    ArrowDown: (foco + 1) % total, ArrowUp: (foco - 1 + total) % total, Home: 0, End: total - 1,
  };
  return tecla in mover ? { foco: mover[tecla], cerrar: false } : null;
}
