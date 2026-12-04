// #557: dos minutos antes de que venza la sesión, «Tu sesión está por cerrarse» con «Seguir
// conectado» (POST /auth/renovar). Al vencer, la sesión se cierra sola con el mensaje claro, sin
// esperar a que una llamada responda 401. Se revisa cada 5 s y al volver a la pestaña: un teléfono
// dormido no corre los temporizadores.
import { useEffect, useState } from "react";
import { renovarSesion, sesionCerrada } from "./api";
import { textoError } from "./mensajes";
import { EtapaSesion, etapaSesion } from "./sesion";

export default function AvisoSesion({ token, vence, alRenovar }: {
  token: string; vence: number | null; alRenovar: (token: string) => void;
}) {
  const [etapa, setEtapa] = useState<EtapaSesion>("normal");
  const [error, setError] = useState("");
  const [renovando, setRenovando] = useState(false);

  useEffect(() => {
    const revisar = () => setEtapa(etapaSesion(vence, Date.now()));
    revisar();
    const id = window.setInterval(revisar, 5000);
    document.addEventListener("visibilitychange", revisar);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", revisar); };
  }, [vence]);

  useEffect(() => { if (etapa === "vencida") sesionCerrada(); }, [etapa]);

  if (etapa !== "por_cerrarse") return null;
  async function seguir() {
    setRenovando(true);
    setError("");
    try {
      alRenovar(await renovarSesion(token));
    } catch (e) {
      setError(textoError(e));
    } finally {
      setRenovando(false);
    }
  }
  return (
    <div className="aviso-sesion" role="status">
      <p>Tu sesión está por cerrarse.{error && <> {error}</>}</p>
      <button type="button" onClick={() => void seguir()} disabled={renovando}>
        {renovando ? "Un momento…" : "Seguir conectado"}</button>
    </div>
  );
}
