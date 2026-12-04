import { describe, expect, it } from "vitest";
import { archivosDelServiceWorker, codigoServiceWorker, guardaElServiceWorker, versionDe } from "./swArchivos";

describe("service worker del panel (#555)", () => {
  it("guarda el código, los estilos y las fuentes latinas del panel compilado", () => {
    expect(guardaElServiceWorker("assets/index-B129wj01.js")).toBe(true);
    expect(guardaElServiceWorker("assets/index-BqvY0uxC.css")).toBe(true);
    expect(guardaElServiceWorker("assets/nunito-latin-wght-normal-BzFMHfZw.woff2")).toBe(true);
  });

  it("no guarda fotos, otros alfabetos ni nada fuera de assets/", () => {
    expect(guardaElServiceWorker("assets/gato-avion-BW-rBbjR.jpg")).toBe(false);
    expect(guardaElServiceWorker("assets/nunito-latin-ext-wght-normal-x.woff2")).toBe(false);
    expect(guardaElServiceWorker("assets/fredoka-hebrew-wght-normal-x.woff2")).toBe(false);
    expect(guardaElServiceWorker("index.html")).toBe(false);
  });

  it("la lista solo tiene rutas del panel y de la hoja compartida, nunca de la API", () => {
    const lista = archivosDelServiceWorker(["assets/a.js", "assets/b.jpg", "index.html"]);
    expect(lista).toContain("/panel/");
    expect(lista).toContain("/panel/assets/a.js");
    expect(lista).not.toContain("/panel/assets/b.jpg");
    expect(lista.every((url) => url.startsWith("/panel/") || url.startsWith("/diseno/"))).toBe(true);
  });
});

describe("código del service worker del panel (#555)", () => {
  const archivos = archivosDelServiceWorker(["assets/a-1.js", "assets/b-2.css"]);
  const codigo = codigoServiceWorker(archivos);

  it("nunca guarda respuestas en tiempo de uso: solo la lista, al instalarse", () => {
    expect(codigo).not.toContain("cache.put");
    expect(codigo).toContain(JSON.stringify(archivos));
  });

  it("su caché es «patitas-panel-…» y no borra la de la PWA ciudadana", () => {
    expect(codigo).toMatch(/const VERSION = 'patitas-panel-[0-9a-z]+'/);
    expect(codigo).toContain("nombre.startsWith('patitas-panel-')");
  });

  it("la versión cambia cuando cambia un archivo", () => {
    expect(versionDe(archivos)).toBe(versionDe([...archivos]));
    expect(versionDe(archivos)).not.toBe(versionDe(archivosDelServiceWorker(["assets/a-3.js", "assets/b-2.css"])));
  });
});
