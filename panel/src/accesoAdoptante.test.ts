import { describe, expect, it } from "vitest";
import { vistaDesdeHash } from "./AccesoAdoptante";
import { ErrorApi } from "./api";
import { esOtroPortal, textoError } from "./mensajes";

const pantallas = import.meta.glob("./*.tsx", { query: "?raw", import: "default", eager: true });

describe("entrada del adoptante (arreglos, parte B)", () => {
  it("#adoptar abre la pantalla amable con sus 3 caminos; los enlaces de antes siguen sirviendo", () => {
    expect(vistaDesdeHash("#adoptar")).toBe("inicio");
    expect(vistaDesdeHash("#adoptar/entrar")).toBe("entrar");
    expect(vistaDesdeHash("#adoptar/crear")).toBe("crear");
    expect(vistaDesdeHash("#adoptar/animales")).toBe("animales");
    expect(vistaDesdeHash("#registro")).toBe("crear");
  });

  it("el personal entra por su propia pantalla (sin hash o #personal)", () => {
    expect(vistaDesdeHash("")).toBeNull();
    expect(vistaDesdeHash("#personal")).toBeNull();
  });

  it("la entrada del adoptante nunca se llama «personal» y la del personal se nombra como tal", () => {
    const acceso = pantallas["./AccesoAdoptante.tsx"] as string;
    expect(acceso).toContain("Entrar como adoptante");
    expect(acceso).toContain("Ya tengo cuenta");
    expect(acceso).toContain("Soy nuevo");
    expect(acceso).toContain("Ver los animales sin cuenta");
    expect(acceso).not.toMatch(/Panel del personal|Entrar como personal/);
    // #520 (decisión del autor): el nav en pastillas dice «Entrar como personal» solo como enlace a esa puerta.
    expect(acceso).toContain('<NavEntrada hacia="personal" />');
    expect(pantallas["./NavEntrada.tsx"]).toContain('"¿Trabajas en el refugio?", abajo: "Entrar como personal"');
    expect(pantallas["./App.tsx"]).toContain("¡Hola de nuevo! Sigamos cuidándolos");
    expect(pantallas["./App.tsx"]).toContain('<NavEntrada hacia="adoptar" />');
  });

  it("al crear la cuenta entra directo (inicia sesión con lo que escribió)", () => {
    const acceso = pantallas["./AccesoAdoptante.tsx"] as string;
    const crear = acceso.slice(acceso.indexOf("function Crear("));
    expect(crear.indexOf("registrarAdoptante(")).toBeLessThan(crear.indexOf("iniciarSesion("));
    expect(crear).toContain("alEntrar(token, await miCuenta(token))");
  });
});

describe("cada puerta deja entrar solo a su rol (#486)", () => {
  it("la entrada del adoptante pide portal adoptante y la del personal, portal personal", () => {
    const acceso = pantallas["./AccesoAdoptante.tsx"] as string;
    const app = pantallas["./App.tsx"] as string;
    expect(acceso.match(/iniciarSesion\(correo\.trim\(\), clave[^)]*\)/g)).toEqual([
      'iniciarSesion(correo.trim(), clave, "adoptante")', 'iniciarSesion(correo.trim(), clave, "adoptante")']);
    expect(app).toContain('iniciarSesion(correo.trim(), clave, "personal")');
  });

  it("con la cuenta en la puerta equivocada, enlaza a la correcta", () => {
    expect(pantallas["./AccesoAdoptante.tsx"]).toContain("Ir a «¿Trabajas en el refugio?»");
    expect(pantallas["./App.tsx"]).toContain("Ir a «Adoptar»");
  });

  it("solo el 403 del inicio de sesión es «otra puerta»; el 401 sigue siendo el genérico", () => {
    expect(esOtroPortal(new ErrorApi(403, "Esta cuenta es de adoptante."))).toBe(true);
    expect(esOtroPortal(new ErrorApi(401, "x"))).toBe(false);
    expect(esOtroPortal(new Error("sin red"))).toBe(false);
    expect(textoError(new ErrorApi(401, "x"))).toBe("Correo o contraseña incorrectos.");
  });
});

describe("encuesta y Mi hogar (arreglos, parte C)", () => {
  const vista = pantallas["./AdoptantePantallas.tsx"] as string;
  it("la burbuja usa solo animales con foto y no hay etiqueta «Tu respuesta»", () => {
    expect(vista).toContain("catalogo.filter((a) => a.foto)");
    expect(vista).not.toContain("Tu respuesta");
  });
  it("«Mi hogar» (#516) muestra lo guardado con «Cambiar» en cada respuesta; la bienvenida, ver los compañeros", () => {
    const hogar = pantallas["./MiHogar.tsx"] as string;
    expect(hogar).toContain("resumenHogar(perfil)");  // las respuestas reales guardadas
    expect(hogar).toContain("onClick={() => alCambiar(r.paso)}");  // abre la encuesta en esa pregunta
    expect(hogar).toContain("Te falta un paso para poder adoptar");
    expect(vista).toContain("Ver mis compañeros con mis respuestas guardadas");
    expect(pantallas["./Adoptante.tsx"]).toContain('["hogar", "Mi hogar", miHogar]');
  });
});

describe("«Mi hogar» en el teléfono", () => {
  it("la bienvenida tiene su enlace (el menú superior es solo de computador)", () => {
    const vista = pantallas["./AdoptantePantallas.tsx"] as string;
    expect(vista).toMatch(/solo-movil" onClick=\{alMiHogar\}>Mi hogar/);
    expect(pantallas["./Adoptante.tsx"]).toContain("alMiHogar={miHogar}");
  });
});

describe("bienvenida (#508)", () => {
  it("«La colección», «Cuidados» y «Así funciona tu adopción» con sus 5 pasos reemplazan el bloque de antes", () => {
    const vista = pantallas["./AdoptantePantallas.tsx"] as string;
    expect(vista).not.toContain("Te están esperando");
    expect(vista).not.toContain("MasBienvenida");
    expect(pantallas["./Adoptante.tsx"]).toContain("abribles={fuente}");  // solo los que «Elige» puede abrir
    const secciones = pantallas["./CuidadosYPasos.tsx"] as string;
    expect(secciones).toContain("Cuidados por nuestro equipo veterinario");
    for (const paso of ["Encuesta", "Conócelo", "Visita", "Chequeo veterinario", "¡A casa!"]) {
      expect(secciones).toContain(`"${paso}"`);
    }
  });
});
