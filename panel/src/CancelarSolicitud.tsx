// «Cancelar solicitud» (#520): botón secundario y un diálogo propio, amable, en vez del confirm()
// del navegador. El motivo es opcional (máx. 300, como el servidor). Esc o «No, seguir» lo cierran
// sin hacer nada y el foco vuelve al botón.
import { useEffect, useId, useRef, useState } from "react";

export const MAX_MOTIVO = 300;

export default function CancelarSolicitud({ nombre, chico = false, alConfirmar }: {
  nombre: string; chico?: boolean; alConfirmar: (motivo: string) => Promise<void>;
}) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const id = useId();
  const abridor = useRef<HTMLButtonElement>(null);
  const seguir = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (abierto) seguir.current?.focus(); }, [abierto]);

  const cerrar = () => { setAbierto(false); setMotivo(""); abridor.current?.focus(); };
  async function confirmar() {
    setEnviando(true);
    try {
      await alConfirmar(motivo.trim());
    } finally {
      setEnviando(false);
      setAbierto(false);
      setMotivo("");
    }
  }
  return (
    <>
      <button ref={abridor} type="button" onClick={() => setAbierto(true)}
        className={`adop-boton adop-boton--claro adop-boton--cancelar${chico ? " adop-boton--chico" : ""}`}>
        Cancelar solicitud</button>
      {abierto && (
        <div className="dialogo-fondo" onKeyDown={(e) => { if (e.key === "Escape") cerrar(); }}
          onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
          <div className="dialogo" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`}
            aria-describedby={`${id}-d`}>
            <h2 id={`${id}-t`} className="h dialogo-titulo">¿Seguro?</h2>
            <p id={`${id}-d`} className="dialogo-texto">{nombre} seguirá esperando un hogar. Si cambias de
              idea, puedes volver a solicitarlo.</p>
            <label className="dialogo-campo">¿Nos cuentas por qué? (opcional)
              <textarea rows={3} maxLength={MAX_MOTIVO} value={motivo}
                onChange={(e) => setMotivo(e.target.value)} /></label>
            <span className="dialogo-cuenta" aria-hidden="true">{motivo.length}/{MAX_MOTIVO}</span>
            <div className="dialogo-acciones">
              <button ref={seguir} type="button" className="adop-boton" onClick={cerrar}>
                <span className="h">No, seguir con la solicitud</span></button>
              <button type="button" className="adop-boton adop-boton--claro" disabled={enviando}
                onClick={() => void confirmar()}>{enviando ? "Cancelando…" : "Sí, cancelar"}</button>
            </div>
          </div>
        </div>)}
    </>
  );
}
