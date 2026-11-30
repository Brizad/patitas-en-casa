// #496: bandejas del personal con el orden único (nivel y luego el más antiguo) y la consulta del
// ciudadano con su posición en la cola. Archivar y los atrasados (más de 72 h) los cubre pytest:
// aquí no se puede envejecer un reporte.
import { expect, test } from "@playwright/test";
import { reporteApi } from "./rescate-comun.mjs";

const CLAVE = process.env.PATITAS_DEMO_CONTRASENA;
const NIVELES = ["urgente", "alta", "normal"];

test.beforeAll(() => {
  if (!CLAVE) throw new Error("Falta PATITAS_DEMO_CONTRASENA (ver docs/aprende/e2e.md).");
});

async function entrar(page, usuario) {
  await page.goto("about:blank");
  await page.goto("/panel/");
  await page.getByLabel("Correo").fill(`${usuario}@demo.patitas.co`);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Salir" })).toBeVisible();
}

for (const [ancho, alto] of [[1440, 900], [390, 844]]) {
  test(`${ancho} px: la cola va por nivel, con resumen, pestañas y espera`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await entrar(page, "veterinaria");
    // #522: las 4 tarjetas de resumen con números reales (o «—» si no llegó el dato).
    const kpis = page.locator(".vet-kpi");
    await expect(kpis).toHaveCount(4);
    for (const [i, nombre] of ["Por revisar", "Críticos", "Atrasados (+72 h)", "Revisados hoy"].entries()) {
      await expect(kpis.nth(i)).toContainText(nombre);
      await expect(kpis.nth(i).locator("b")).toHaveText(/^(\d+|—)$/);
    }
    const porRevisar = Number(await kpis.nth(0).locator("b").innerText());
    await expect(page.locator(".tarjeta-caso")).toHaveCount(porRevisar); // el número es la lista
    await expect(page.locator(".lateral-n")).toHaveText(String(porRevisar)); // y el contador del menú
    for (const nombre of [/Por revisar/, /Atrasados/, /Revisados hoy/]) {
      await expect(page.getByRole("tab", { name: nombre })).toBeVisible();
    }
    const niveles = await page.locator(".tarjeta-caso").evaluateAll((casos) => casos.map((c) => c.dataset.nivel));
    expect(niveles.length).toBeGreaterThan(0);
    const rangos = niveles.map((n) => NIVELES.indexOf(n));
    expect(rangos).toEqual([...rangos].sort((a, b) => a - b)); // Urgente > Alta > Normal
    const espera = page.locator(".tarjeta-caso .espera").first();
    await expect(espera).toHaveText(/^\d+ (min|h|d)$/);
    await expect(espera).toHaveAttribute("title", /\d{4}/); // fecha exacta al pasar el mouse
    // #522: el buscador filtra por código en el cliente (sin pedir nada al servidor).
    const primero = (await page.locator(".tarjeta-caso code").first().innerText()).trim();
    await page.getByPlaceholder("Buscar por código o barrio…").fill(primero.toLowerCase());
    await expect(page.locator(".tarjeta-caso")).toHaveCount(1);
    await page.getByPlaceholder("Buscar por código o barrio…").fill("");
    // #522: en el celular, el detalle ocupa la pantalla y «Volver a la cola» regresa.
    if (ancho < 900) {
      await page.locator(".tarjeta-caso").first().click();
      await expect(page.locator(".vet-detalle")).toHaveCSS("position", "fixed");
      await page.getByRole("button", { name: "Volver a la cola" }).click();
      await expect(page.locator(".vet-detalle--vacio")).toBeHidden();
    }
    await page.getByRole("tab", { name: /Revisados hoy/ }).click();
    await expect(page.locator(".pestanas-bandeja [aria-selected='true']")).toHaveText("Revisados hoy");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test(`${ancho} px: el rescatista ve tiempo y «—» de distancia sin ubicación`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await entrar(page, "rescatista");
    await page.getByRole("button", { name: "Ahora no" }).click(); // no comparte su ubicación
    const oferta = page.locator("li.oferta").first();
    await expect(oferta).toBeVisible();
    await expect(oferta.locator(".distancia")).toHaveText("Distancia: —");
    await expect(oferta).toContainText(/Reportado hace /);
    await expect(oferta.getByRole("button", { name: "Aceptar rescate" })).toBeVisible();
    await oferta.getByRole("button", { name: "Ver detalle" }).click();
    await expect(oferta.locator(".oferta-detalle")).toBeVisible();
    if (ancho >= 1100) {
      await expect(page.locator(".mapa-casos")).toBeVisible();
    } else {
      await expect(page.locator(".mapa-casos")).toBeHidden();
      await page.getByRole("button", { name: "Ver en mapa" }).click();
      await expect(page.locator(".mapa-casos")).toBeVisible();
    }
    for (const nombre of [/Disponibles/, /Mis rescates/, /Atrasados/]) {
      await expect(page.getByRole("tab", { name: nombre })).toBeVisible();
    }
  });
}

test("el ciudadano ve su lugar en la cola y la hora de cada paso", async ({ page, request }) => {
  const r = await request.post("/reportes", reporteApi({
    descripcion: "Gato con una pata lastimada en el parque, cojea pero come bien",
    direccion: "Parque Santander, Cúcuta" }));
  const { codigo } = await r.json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/app/#estado/${codigo}`);
  await expect(page.locator("#res-cola")).toHaveText(
    /^(Eres el siguiente en la cola\.|Tu reporte está en la cola del veterinario\. Hay \d+ casos? antes que el tuyo\.)$/);
  await expect(page.locator("#res-nivel")).toBeHidden(); // la prioridad, solo después del triaje
  await expect(page.locator("#res-pasos li.hecho .detalle").first()).toHaveText(/\d{1,2}:\d{2}/);
});

// #532: lo que vio el detector del teléfono llega al veterinario: la etiqueta en la cola y, en el
// detalle, las barras de calidad del video.
test("el veterinario ve lo que vio el detector del teléfono", async ({ page, request }) => {
  const deteccion = { animal: "perro", confianza: 0.87, cajas: [], video_visible: 0.7, video_luz: 0.8,
    video_nitidez: 0.6, video_duracion: 0.4 };
  const r = await request.post("/reportes", reporteApi({
    descripcion: "Perro con una pata lastimada junto a la tienda, no apoya la pata", deteccion }));
  const { codigo } = await r.json();
  await entrar(page, "veterinaria");
  const tarjeta = page.locator("button.item", { hasText: codigo });
  await expect(tarjeta.locator(".vet-det")).toHaveText("✓ Perro detectado (87 %)");
  await tarjeta.click();
  await expect(page.getByText("Lo que vio el detector del teléfono")).toBeVisible();
  await expect(page.getByRole("meter", { name: "Animal visible" })).toHaveAttribute("aria-valuenow", "70");
});
