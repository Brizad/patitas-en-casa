// #555: el panel del personal se instala como app aparte, «Patitas Personal»: su propio manifiesto
// (alcance /panel/) y un service worker que solo guarda los archivos estáticos del panel, nunca la API,
// y no toca la caché de la PWA ciudadana (/app/). Aquí el service worker sí se permite.
import { expect, test } from "@playwright/test";

const CLAVE = process.env.PATITAS_DEMO_CONTRASENA;

/** { caché: [rutas guardadas] } de todo el sitio. */
const cachesDelSitio = (page) => page.evaluate(async () => {
  const todo = {};
  for (const nombre of await caches.keys()) {
    todo[nombre] = (await (await caches.open(nombre)).keys()).map((r) => new URL(r.url).pathname);
  }
  return todo;
});

test.describe("app aparte", () => {
  test.use({ serviceWorkers: "allow" });

  test("manifiesto propio, distinto del de la PWA ciudadana", async ({ page, request }) => {
    await page.goto("/panel/");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/panel/manifest.webmanifest");
    const panel = await (await request.get("/panel/manifest.webmanifest")).json();
    expect(panel).toMatchObject({ id: "/panel/", name: "Patitas Personal", start_url: "/panel/",
      scope: "/panel/", display: "standalone" });
    const icono = await request.get(`/panel/${panel.icons[0].src}`);
    expect(icono.ok()).toBe(true);
    expect(icono.headers()["content-type"]).toContain("image/svg+xml");
    const pwa = await (await request.get("/app/manifest.webmanifest")).json();
    expect(pwa.scope).toBe("/app/");
    expect(pwa.name).not.toBe(panel.name);
  });

  test("el service worker guarda solo archivos del panel y no se mezcla con la PWA", async ({ page }) => {
    const controlada = () => page.waitForFunction(() => navigator.serviceWorker.controller !== null, null,
      { timeout: 30_000 });
    await page.goto("/panel/");
    await controlada();
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).scope))
      .toMatch(/\/panel\/$/);
    // La PWA ciudadana se activa después: antes borraba toda caché que no fuera la suya.
    await page.goto("/app/#reportar");
    await controlada();
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).scope))
      .toMatch(/\/app\/$/);
    await page.goto("/panel/");
    await controlada();
    if (CLAVE) { // con sesión: las respuestas de la API tampoco se guardan
      await page.getByLabel("Correo").fill("veterinaria@demo.patitas.co");
      await page.getByLabel("Contraseña").fill(CLAVE);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page.getByRole("heading", { name: /Buen turno/ })).toBeVisible();
    }

    const guardado = await cachesDelSitio(page);
    const delPanel = Object.keys(guardado).filter((n) => n.startsWith("patitas-panel-"));
    expect(delPanel).toHaveLength(1);
    const rutas = guardado[delPanel[0]];
    expect(rutas).toContain("/panel/");
    expect(rutas.filter((r) => !r.startsWith("/panel/") && !r.startsWith("/diseno/"))).toEqual([]);
    expect(Object.keys(guardado).some((n) => n.startsWith("patitas-pwa-"))).toBe(true); // las dos conviven
  });
});

test.describe("Instálala en tu celular", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("sin aviso del navegador explica el menú; con aviso ofrece «Instalar»", async ({ page }) => {
    await page.goto("/panel/");
    const ayuda = page.getByRole("region", { name: "Instálala en tu celular" });
    await expect(ayuda).toBeVisible();
    await expect(ayuda).toContainText("«Instalar app»");

    await page.evaluate(() => {
      const e = new Event("beforeinstallprompt", { cancelable: true });
      e.prompt = () => { window.pedidoInstalar = true; };
      e.userChoice = Promise.resolve({ outcome: "accepted" });
      window.dispatchEvent(e);
    });
    await ayuda.getByRole("button", { name: "Instalar" }).click();
    expect(await page.evaluate(() => window.pedidoInstalar)).toBe(true);
    await expect(ayuda).toContainText("¡Listo! Encontrarás «Patitas Personal»");
    await expect(ayuda.getByRole("button", { name: "Instalar" })).toHaveCount(0);
  });
});
