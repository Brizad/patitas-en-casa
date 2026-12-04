import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { Cuenta } from "./api";
import { RolesDemo, cambiarRolDemo, filasDelMenu, teclaMenu } from "./cambioRol";
import { textoError } from "./mensajes";
import "./cambio-rol.css";

/** #545: cinta amarilla arriba mientras la sesión es de una cuenta de demostración. */
export function CintaDemo() {
  return (
    <aside className="demo-cinta" aria-label="Modo demostración"><span>MODO DEMOSTRACIÓN</span>
      Datos de prueba · cambia de rol con el botón amarillo «Cambiar de rol»</aside>);
}

/** #545: «Cambiar de rol» y su menú «Ver el sistema como…» (docs/prototipo/panel-personal-v2.html).
 *  Cada opción pide al servidor la sesión normal de la cuenta de demo de ese rol. */
export default function CambioDeRol({ token, roles, alCambiar, hacia = "lado" }: {
  token: string; roles: RolesDemo; alCambiar: (token: string, cuenta: Cuenta) => void;
  hacia?: "lado" | "abajo";
}) {
  const [abierto, setAbierto] = useState(false);
  const [foco, setFoco] = useState(0);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const [error, setError] = useState("");
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const opciones = useRef<(HTMLElement | null)[]>([]);
  const filas = filasDelMenu(roles);
  const total = filas.length + 1; // + «Ciudadano»

  useEffect(() => { if (abierto) opciones.current[foco]?.focus(); }, [abierto, foco]);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);

  const cerrar = () => { setAbierto(false); boton.current?.focus(); };
  const abrir = () => { setError(""); setFoco(Math.max(0, filas.findIndex((f) => f.actual))); setAbierto(true); };

  function alTeclear(e: KeyboardEvent) {
    if (e.key === "Tab") { setAbierto(false); return; }
    const r = teclaMenu(e.key, foco, total);
    if (!r) return;
    e.preventDefault();
    if (r.cerrar) cerrar(); else setFoco(r.foco);
  }

  async function elegir(rol: string, actual: boolean) {
    if (actual) { cerrar(); return; }
    setCambiando(rol);
    setError("");
    try {
      const nueva = await cambiarRolDemo(token, rol);
      setAbierto(false);
      alCambiar(nueva.token, nueva.cuenta);
    } catch (e) {
      setError(textoError(e));
    } finally {
      setCambiando(null);
    }
  }

  return (
    <div className={`rol-demo rol-demo--${hacia}`} ref={raiz}>
      <button ref={boton} type="button" className="rol-demo-boton" aria-haspopup="menu" aria-expanded={abierto}
        aria-controls="menu-rol-demo" aria-label="Cambiar de rol" onClick={() => (abierto ? cerrar() : abrir())}>
        <span><span className="rol-demo-largo">Cambiar de </span>rol</span> <span aria-hidden="true">{hacia === "abajo" ? "▾" : "▴"}</span></button>
      {abierto && (
        <div className="rol-demo-menu" id="menu-rol-demo">
          <h3 id="titulo-rol-demo">Ver el sistema como…</h3>
          <p>Entras directo a la cuenta de demostración de ese rol, sin escribir contraseña.</p>
          <div role="menu" aria-labelledby="titulo-rol-demo" onKeyDown={alTeclear}>
          {filas.map((f, i) => (
            <button key={f.rol} type="button" role="menuitem" tabIndex={i === foco ? 0 : -1}
              ref={(el) => { opciones.current[i] = el; }} aria-current={f.actual ? "true" : undefined}
              className={`rol-demo-opcion${f.actual ? " rol-demo-opcion--actual" : ""}`}
              disabled={cambiando !== null} onClick={() => elegir(f.rol, f.actual)}>
              <i className="rol-demo-av" style={{ background: f.color }} aria-hidden="true">{f.iniciales}</i>
              <span><b>{f.etiqueta}</b><small>{f.nombre}</small></span>
              {f.actual && <em>Estás aquí</em>}
              {cambiando === f.rol && <em>Entrando…</em>}
            </button>))}
          <hr />
          <a role="menuitem" href="/app/" target="_blank" rel="noopener" tabIndex={foco === filas.length ? 0 : -1}
            ref={(el) => { opciones.current[filas.length] = el; }} className="rol-demo-opcion"
            onClick={() => setAbierto(false)}>
            <i className="rol-demo-av" style={{ background: "#D6E8F7" }} aria-hidden="true">CI</i>
            <span><b>Ciudadano</b><small>Abre «Reportar» en otra pestaña ↗</small></span>
          </a>
          </div>
          {error && <p className="rol-demo-error" role="alert">{error}</p>}
          <p className="rol-demo-nota">Solo aparece con cuentas <b>@demo.patitas.co</b> y si el modo demostración
            está activo. Las cuentas reales nunca lo ven.</p>
        </div>)}
    </div>
  );
}
