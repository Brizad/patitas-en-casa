// «Instálala en tu celular» en la entrada del personal (#555), como «Instalar la app» de la PWA (#464).
// Chrome, Edge y Android avisan con «beforeinstallprompt» que se puede instalar: se guarda y se ofrece
// el botón. En iPhone (Safari no lo tiene) se dicen los pasos; en lo demás, el menú del navegador.
export type EstadoInstalar = "instalada" | "boton" | "iphone" | "menu" | "aceptada" | "rechazada";

export function estadoInstalar(aparte: boolean, hayPedido: boolean, agente: string): EstadoInstalar {
  if (aparte) return "instalada";
  if (hayPedido) return "boton";
  return /iPhone|iPad|iPod/.test(agente) ? "iphone" : "menu";
}

export const TEXTO_INSTALAR: Record<Exclude<EstadoInstalar, "instalada">, string> = {
  boton: "Ábrela como una app aparte, «Patitas Personal», sin buscarla en el navegador.",
  iphone: "En Safari toca Compartir y luego «Agregar a pantalla de inicio».",
  menu: "Abre el menú del navegador y elige «Instalar app» o «Agregar a pantalla de inicio».",
  aceptada: "¡Listo! Encontrarás «Patitas Personal» con las demás apps.",
  rechazada: "Puedes instalarla cuando quieras desde el menú del navegador.",
};

type PedidoInstalar = Event & { prompt: () => void; userChoice: Promise<{ outcome: string }> };
let pedido: PedidoInstalar | null = null;
const avisos = new Set<() => void>();

// Se escucha desde que carga el código: el aviso puede llegar antes de que se pinte la entrada.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (evento) => {
    evento.preventDefault();
    pedido = evento as PedidoInstalar;
    avisos.forEach((avisar) => avisar());
  });
}

export const hayPedidoInstalar = () => pedido !== null;

export function alCambiarPedido(avisar: () => void): () => void {
  avisos.add(avisar);
  return () => { avisos.delete(avisar); };
}

/** Abre la ventana de instalar del navegador; true si la persona aceptó. */
export async function pedirInstalar(): Promise<boolean> {
  if (!pedido) return false;
  const actual = pedido;
  pedido = null;
  actual.prompt();
  return (await actual.userChoice).outcome === "accepted";
}

/** El service worker del panel (#555): solo en la versión compilada (no en «npm run dev»). */
export function registrarServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/panel/sw.js", { scope: "/panel/", updateViaCache: "none" })
      .catch(() => { /* el panel funciona igual */ });
  });
}
