import { useEffect, useState } from "react";
import AccesoAdoptante, { VistaAcceso, vistaDesdeHash } from "./AccesoAdoptante";
import { Cuenta, MENSAJE_SESION_CERRADA, alCerrarseLaSesion, iniciarSesion, miCuenta } from "./api";
import AvisoSesion from "./AvisoSesion";
import { momentoDeVencer } from "./sesion";
import Administracion from "./Administracion";
import AdopcionesCoordinador from "./AdopcionesCoordinador";
import Adoptante from "./Adoptante";
import CambioDeRol, { CintaDemo } from "./CambioDeRol";
import { RolesDemo, rolesDemo } from "./cambioRol";
import Cola from "./Cola";
import Historial from "./Historial";
import Indicadores from "./Indicadores";
import Informes from "./Informes";
import { Icono } from "./Ilustraciones";
import { esOtroPortal, textoError } from "./mensajes";
import { NOMBRE_PANTALLA, Pantalla, pantallasDelRol } from "./navegacion";
import Refugio from "./Refugio";
import MisRescates from "./MisRescates";
import Piloto from "./Piloto";
import Rescatista from "./Rescatista";
import Despertando from "./Despertando";
import "./entradas.css";
import InstalarPanel from "./InstalarPanel";
import NavEntrada from "./NavEntrada";
import gatoAvion from "./img/personal/gato-avion.jpg";
import gatoAvionW from "./img/personal/gato-avion.webp";

/** #520: los roles que entran por aquí, con su color (solo informan: el rol lo da la cuenta). */
const ROLES_ENTRADA = [["Veterinaria", "#FBD9E3"], ["Rescate", "#FFD23F"], ["Coordinación", "#E9E2FF"],
  ["Administración", "#D7F0DC"], ["Alcaldía", "#D6E8F7"]] as const;
const ICONO_CORREO = "M5 5h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3 7l9 6 9-6";
const ICONO_CANDADO = "M7 11h10a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3zM8 11V7a4 4 0 0 1 8 0v4";
const ICONO_ESCUDO = "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4";

/** Íconos del menú (trazos de 24×24, como los del prototipo). */
const ICONO_PANTALLA: Record<Pantalla, string> = {
  cola: "M4 6h16M4 12h16M4 18h10",
  historial: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z",
  rescates: "M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zM12 7a2 2 0 1 0 0 4a2 2 0 1 0 0-4z",
  mis_rescates: "M5 12l5 5 9-10",
  refugio: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  adopcion: "M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z",
  adopciones: "M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z",
  indicadores: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  piloto: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3",
  informes: "M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 1 0 0-8a4 4 0 0 0 0 8z",
  administracion: "M8 15a4 4 0 1 0 0-8a4 4 0 1 0 0 8zM12 11h9M18 11v3M21 11v3",
};

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  const [pantalla, setPantalla] = useState<Pantalla | null>(null);
  const [porRevisar, setPorRevisar] = useState(0); // #522: contador del menú (lo cuenta la cola)
  const [demo, setDemo] = useState<RolesDemo | null>(null); // #545: null = sin modo demostración
  const [vence, setVence] = useState<number | null>(null); // #557: cuándo vence el token (este equipo)
  const [avisoEntrada, setAvisoEntrada] = useState(""); // #557: por qué se volvió a la entrada
  const ponerToken = (t: string) => { setToken(t); setVence(momentoDeVencer(t, Date.now())); };
  useEffect(() => {
    if (token) rolesDemo(token).then(setDemo);
  }, [token]);
  // #557: un 401 con la sesión abierta (o la hora de vencer) borra la sesión y vuelve a la entrada
  // de su puerta con el mensaje claro, nunca con «Correo o contraseña incorrectos.».
  useEffect(() => {
    if (!cuenta) return;
    return alCerrarseLaSesion(() => {
      window.location.hash = cuenta.rol === "adoptante" ? "#adoptar/entrar" : "#personal";
      setToken(null); setCuenta(null); setDemo(null); setVence(null);
      setAvisoEntrada(MENSAJE_SESION_CERRADA);
    });
  }, [cuenta]);
  // #545: entrar y cambiar de rol en modo demostración hacen lo mismo: sesión nueva y su pantalla inicial.
  const entrar = (t: string, c: Cuenta) => {
    ponerToken(t); setCuenta(c); setAvisoEntrada(""); setPorRevisar(0);
    setPantalla(pantallasDelRol(c.rol)[0] ?? null);
  };
  if (!token || !cuenta) return <InicioSesion alEntrar={entrar} aviso={avisoEntrada} />;
  const salir = () => { setToken(null); setCuenta(null); setDemo(null); setVence(null); };
  const avisoSesion = <AvisoSesion token={token} vence={vence} alRenovar={ponerToken} />;
  const cambioDeRol = (hacia: "lado" | "abajo") =>
    demo && <CambioDeRol token={token} roles={demo} alCambiar={entrar} hacia={hacia} />;
  // #420: el adoptante tiene su propia vista («Elige a tu compañero»), sin la barra del personal.
  if (cuenta.rol === "adoptante") {
    return (<>{demo && <CintaDemo />}{avisoSesion}
      <Adoptante token={token} nombre={cuenta.nombre} alSalir={salir} extra={cambioDeRol("abajo")} /></>);
  }
  const pantallas = pantallasDelRol(cuenta.rol);
  const esVet = cuenta.rol === "veterinario"; // #522: su panel renovado (los demás roles no cambian)
  // #432: como el prototipo del personal, menú lateral oscuro en el computador y compacto en el
  // celular. Mismas pantallas, mismos permisos: solo cambia la forma.
  return (<>
    {demo && <CintaDemo />}{avisoSesion}
    <main className={`panel personal${esVet ? " personal--vet" : ""}`}>
      {/* D-08: el primer Tab ofrece ir directo a la cola sin recorrer la barra. */}
      {pantalla === "cola" && <a className="ds-saltar" href="#cola">Saltar a la cola</a>}
      <Despertando />
      <aside className="lateral">
        <p className="lateral-marca"><img src="/app/icono.svg" alt="" width="28" height="28" />
          <span>Patitas en Casa</span></p>
        {pantallas.length > 1 && (
          <nav className="ds-pestanas" aria-label="Secciones">
            {pantallas.map((p) => (
              <button key={p} aria-current={p === pantalla ? "page" : undefined}
                onClick={() => setPantalla(p)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONO_PANTALLA[p]} /></svg>
                {NOMBRE_PANTALLA[p]}
                {esVet && p === "cola" && porRevisar > 0 && (
                  <span className="lateral-n" aria-label={`${porRevisar} por revisar`}>{porRevisar}</span>)}</button>))}
          </nav>)}
        <div className="lateral-cuenta">
          <img className="icono-rol" src={`/diseno/roles/${cuenta.rol}.svg`} alt="" width="36" height="36" />
          <span className="quien"><strong>{cuenta.nombre}</strong><span className="rol">{cuenta.rol}</span></span>
          {esVet && <span className="lateral-turno"><i aria-hidden="true" />En turno</span>}
          {cambioDeRol("lado")}
          <button onClick={salir}>Salir</button>
        </div>
      </aside>
      <div className="contenido">
        {/* #522: la cola trae su propio saludo con la fecha, el buscador y «Actualizar». */}
        {pantalla !== "cola" && (
          <header className="encabezado">
            <p className="saludo">Buen turno</p>  {/* fijo: la captura e2e no cambia con la hora */}
            <h1>{pantalla ? NOMBRE_PANTALLA[pantalla] : "Panel"}</h1>
          </header>)}
      {pantalla === "cola" && <Cola token={token} cuenta={cuenta} alContar={setPorRevisar} />}
      {pantalla === "historial" && <Historial token={token} />}
      {pantalla === "rescates" && <Rescatista token={token} correo={cuenta.correo} />}
      {pantalla === "mis_rescates" && <MisRescates token={token} />}
      {pantalla === "refugio" && <Refugio token={token} rol={cuenta.rol} />}
      {pantalla === "adopciones" && <AdopcionesCoordinador token={token} />}
      {pantalla === "indicadores" && <Indicadores token={token} rol={cuenta.rol} />}
      {pantalla === "piloto" && <Piloto token={token} />}
      {pantalla === "informes" && <Informes token={token} />}
      {pantalla === "administracion" && <Administracion token={token} yo={cuenta.correo} />}
      {pantalla === null && <p className="ds-vacio">Tu rol no tiene pantallas en el panel.</p>}
      </div>
    </main></>
  );
}

function InicioSesion({ alEntrar, aviso }: { alEntrar: (token: string, cuenta: Cuenta) => void; aviso: string }) {
  // Arreglos, parte B: /panel/#adoptar es la entrada del adoptante (su propio estilo); /panel/ y
  // /panel/#personal, la del personal del refugio. #registro (enlaces de antes) abre «crear cuenta».
  const [acceso, setAcceso] = useState<VistaAcceso | null>(() => vistaDesdeHash(window.location.hash));
  useEffect(() => {
    const alCambiarHash = () => setAcceso(vistaDesdeHash(window.location.hash));
    window.addEventListener("hashchange", alCambiarHash);
    return () => window.removeEventListener("hashchange", alCambiarHash);
  }, []);
  const ir = (v: VistaAcceso | "personal") => {
    window.location.hash = v === "personal" ? "#personal" : v === "inicio" ? "#adoptar" : `#adoptar/${v}`;
  };
  if (acceso) return <AccesoAdoptante vista={acceso} alCambiar={ir} alEntrar={alEntrar} aviso={aviso} />;
  return <EntrarPersonal alEntrar={alEntrar} alAdoptar={() => ir("inicio")} aviso={aviso} />;
}

function EntrarPersonal({ alEntrar, alAdoptar, aviso }: {
  alEntrar: (token: string, cuenta: Cuenta) => void; alAdoptar: () => void; aviso: string;
}) {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const [otroPortal, setOtroPortal] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function entrar(evento: React.FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setError("");
    setOtroPortal(false);
    try {
      const token = await iniciarSesion(correo.trim(), clave, "personal");
      alEntrar(token, await miCuenta(token));
    } catch (e) {
      setOtroPortal(esOtroPortal(e));
      setError(esOtroPortal(e) ? e.detalle : textoError(e));
    } finally {
      setEnviando(false);
    }
  }

  // #520: como la entrada del adoptante (crema con manchas y el nav en pastillas), en dos columnas
  // en el computador; en el celular, la imagen arriba. Mismo inicio de sesión y misma puerta (#486).
  return (
    <main className="acceso entrada-personal">
      <Despertando />
      <span className="ep-mancha ep-mancha--lila" aria-hidden="true" />
      <span className="ep-mancha ep-mancha--menta" aria-hidden="true" />
      <NavEntrada hacia="adoptar" />
      <div className="ep-cuerpo">
        <section>
          <span className="ep-pastilla">Equipo del refugio</span>
          <h1>¡Hola de nuevo! Sigamos cuidándolos</h1>
          <p className="ep-sub">Entra con tu cuenta del refugio para ver tus casos de hoy.</p>
          <ul className="ep-roles" aria-label="Entran por aquí">
            {ROLES_ENTRADA.map(([rol, color]) => (
              <li key={rol}><i style={{ background: color }} aria-hidden="true" />{rol}</li>))}
          </ul>
          <form className="ep-form" onSubmit={entrar}>
            {aviso && !error && <p className="ds-msg ds-msg--aviso" role="status">{aviso}</p>}
            <label htmlFor="ep-correo">Correo</label>
            <div className="ep-campo"><Icono d={ICONO_CORREO} grosor={2.2} />
              <input id="ep-correo" type="email" value={correo} required autoComplete="username"
                placeholder="tu.correo@refugio.co" onChange={(e) => setCorreo(e.target.value)} /></div>
            <label htmlFor="ep-clave">Contraseña</label>
            <div className="ep-campo"><Icono d={ICONO_CANDADO} grosor={2.2} />
              <input id="ep-clave" type="password" value={clave} required autoComplete="current-password"
                onChange={(e) => setClave(e.target.value)} /></div>
            {error && <p className="ds-msg ds-msg--error" role="alert">{error}
              {otroPortal && <> <button type="button" className="enlace" onClick={alAdoptar}>
                Ir a «Adoptar»</button></>}</p>}
            <button className="ep-entrar" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}
              <i aria-hidden="true">→</i></button>
            <p className="ep-seg"><Icono d={ICONO_ESCUDO} tam={16} grosor={2.2} />
              Solo para personal autorizado del refugio.</p>
          </form>
          <InstalarPanel />
        </section>
        <figure className="ep-arte">
          <picture><source srcSet={gatoAvionW} type="image/webp" />
            <img src={gatoAvion} alt="" width={736} height={414} decoding="async" /></picture>
          <figcaption>Cada caso cuenta<small>Gracias por estar aquí por ellos.</small></figcaption>
        </figure>
      </div>
    </main>
  );
}
