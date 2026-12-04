// «Instálala en tu celular» (#555): debajo del formulario de la entrada del personal. Si el panel ya
// está abierto como app aparte («Patitas Personal»), no aparece.
import { useEffect, useState } from "react";
import { alCambiarPedido, estadoInstalar, hayPedidoInstalar, pedirInstalar, TEXTO_INSTALAR,
  type EstadoInstalar } from "./instalar";

const aparte = () => window.matchMedia?.("(display-mode: standalone)").matches ?? false;

export default function InstalarPanel() {
  const calcular = () => estadoInstalar(aparte(), hayPedidoInstalar(), navigator.userAgent);
  const [estado, setEstado] = useState<EstadoInstalar>(calcular);
  useEffect(() => alCambiarPedido(() => setEstado(calcular())), []);
  if (estado === "instalada") return null;

  async function instalar() {
    setEstado((await pedirInstalar()) ? "aceptada" : "rechazada");
  }

  return (
    <section className="ep-instalar" aria-labelledby="ep-instalar-titulo">
      <img src="/panel/icono-personal.svg" alt="" width={40} height={40} />
      <div>
        <h2 id="ep-instalar-titulo">Instálala en tu celular</h2>
        <p role="status">{TEXTO_INSTALAR[estado]}</p>
      </div>
      {estado === "boton" && <button type="button" onClick={instalar}>Instalar</button>}
    </section>
  );
}
