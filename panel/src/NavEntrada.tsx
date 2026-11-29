// Nav de las entradas (#520), como docs/prototipo/entradas-renovadas.html: el logo y el enlace a la
// otra puerta en pastillas sólidas (borde y sombra dura) para que no se pierdan sobre las hojas ni
// las manchas. En el celular, el enlace queda solo con su icono (el nombre va en aria-label).
import "./entradas.css";
import { Huella, Icono } from "./Ilustraciones";

const DESTINOS = {
  personal: { href: "#personal", arriba: "¿Trabajas en el refugio?", abajo: "Entrar como personal", color: "lila",
    icono: "M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM3 20v-1a6 6 0 0 1 12 0v1M16 4.5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v1" },
  adoptar: { href: "#adoptar", arriba: "¿Quieres adoptar?", abajo: "Ir a la zona de adopción", color: "rosa",
    icono: "M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" },
} as const;

export default function NavEntrada({ hacia }: { hacia: keyof typeof DESTINOS }) {
  const d = DESTINOS[hacia];
  return (
    <header className="nav-entrada">
      <a className="nav-marca" href="/">
        <span className="nav-marca-huella"><Huella tam={17} color="#C2336D" /></span>Patitas en Casa</a>
      <a className="nav-ir" href={d.href} aria-label={`${d.arriba} ${d.abajo}`}>
        <span className="nav-ir-texto"><small>{d.arriba}</small>{d.abajo}</span>
        <span className={`nav-ir-icono nav-ir-icono--${d.color}`}><Icono d={d.icono} tam={18} grosor={2.2} /></span>
      </a>
    </header>
  );
}
