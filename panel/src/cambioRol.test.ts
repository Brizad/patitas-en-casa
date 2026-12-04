import { describe, expect, it } from "vitest";
import { filasDelMenu, iniciales, teclaMenu } from "./cambioRol";

const DATOS = {
  actual: "veterinario",
  cuentas: [
    { rol: "administrador", nombre: "Administración (demo)", correo: "admin@demo.patitas.co" },
    { rol: "adoptante", nombre: "Laura Duarte (demo)", correo: "adoptante@demo.patitas.co" },
    { rol: "veterinario", nombre: "Dra. Ana Pérez (demo)", correo: "veterinaria@demo.patitas.co" },
    { rol: "alcaldia", nombre: "Secretaría de Salud (demo)", correo: "alcaldia@demo.patitas.co" },
    { rol: "rescatista", nombre: "Rita Gómez (demo)", correo: "rescatista@demo.patitas.co" },
  ],
};

describe("menú «Cambiar de rol» (#545)", () => {
  it("las iniciales salen del nombre, sin «Dra.» ni «(demo)»", () => {
    expect(iniciales("Dra. Ana Pérez (demo)")).toBe("AP");
    expect(iniciales("Secretaría de Salud (demo)")).toBe("SS");
    expect(iniciales("Administración (demo)")).toBe("AD");
    expect(iniciales("")).toBe("?");
  });

  it("un renglón por cuenta, en el orden del prototipo, con la actual marcada", () => {
    const filas = filasDelMenu(DATOS);
    expect(filas.map((f) => f.rol)).toEqual(["veterinario", "rescatista", "administrador", "alcaldia", "adoptante"]);
    expect(filas.filter((f) => f.actual).map((f) => f.rol)).toEqual(["veterinario"]);
    expect(filas[0]).toMatchObject({ etiqueta: "Veterinario", iniciales: "AP", nombre: "Dra. Ana Pérez (demo)" });
    expect(filas[1].color).toBe("#FBD9E3");
  });

  it("sin cuentas no hay renglones (el coordinador suspendido no aparece)", () => {
    expect(filasDelMenu({ actual: "veterinario", cuentas: [] })).toEqual([]);
  });

  it("Escape cierra; las flechas, Inicio y Fin mueven el foco dando la vuelta", () => {
    expect(teclaMenu("Escape", 2, 6)).toEqual({ foco: 2, cerrar: true });
    expect(teclaMenu("ArrowDown", 5, 6)).toEqual({ foco: 0, cerrar: false });
    expect(teclaMenu("ArrowUp", 0, 6)).toEqual({ foco: 5, cerrar: false });
    expect(teclaMenu("Home", 3, 6)).toEqual({ foco: 0, cerrar: false });
    expect(teclaMenu("End", 0, 6)).toEqual({ foco: 5, cerrar: false });
    expect(teclaMenu("a", 0, 6)).toBeNull();
  });
});
