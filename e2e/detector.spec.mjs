// #532: detector de perro o gato en el teléfono (COCO-SSD + TensorFlow.js locales). Foto con su
// recuadro y su veredicto, video en vivo con el medidor de calidad, el resultado en el reporte y,
// si el modelo no carga, «sin_analizar» sin bloquear nada.
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const PERRO = fileURLToPath(new URL("../app/inicio/img/animales/max.jpg", import.meta.url));
const HOJAS = fileURLToPath(new URL("../panel/src/img/entrada/hojas-izq.png", import.meta.url));
test.setTimeout(120_000);

async function alPaso3(page) {
  await page.goto("/app/#reportar");
  await page.locator("#descripcion").fill("Perrito herido en la pata, cojea mucho y no se deja tocar");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("combobox").fill("caobos");
  await page.getByRole("option", { name: "Los Caobos · Cúcuta" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
}

const pintado = (page, id) => page.evaluate((i) => {
  const c = document.getElementById(i);
  return c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, k) => k % 4 === 3 && v > 0);
}, id);

test("foto: recuadro y «Vemos un perro»; sin animal, «Tomar otra» o «Enviar así»; va en el reporte", async ({ page }) => {
  await alPaso3(page);
  await page.locator("#foto").setInputFiles(PERRO);
  await expect(page.locator("#foto-resultado")).toHaveText("✓ Vemos un perro", { timeout: 60_000 });
  expect(await pintado(page, "foto-lienzo")).toBe(true);
  const { animal, confianza, cajas } = await page.evaluate(() => window.PatitasDetector.resultado());
  expect(animal).toBe("perro");
  expect(confianza).toBeGreaterThanOrEqual(0.5);
  expect(cajas[0]).toMatchObject({ clase: "perro" });
  expect(cajas[0].w).toBeGreaterThan(0.3); // el perro ocupa buena parte de la foto

  await page.locator("#foto").setInputFiles(HOJAS);
  await expect(page.locator("#foto-resultado")).toHaveText("No vemos un perro o gato en la foto. ¿Quieres tomar otra?",
    { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Tomar otra" })).toBeVisible();
  await page.getByRole("button", { name: "Enviar así" }).click();
  await expect(page.getByRole("button", { name: "Tomar otra" })).toBeHidden();
  await page.getByRole("button", { name: "Siguiente" }).click();
  const envio = page.waitForRequest((r) => r.url().endsWith("/reportes") && r.method() === "POST");
  await page.getByRole("button", { name: "Enviar reporte" }).click();
  expect((await envio).postDataJSON().deteccion).toMatchObject({ animal: "ninguno", cajas: [] });
});

test("video: el recuadro sigue al animal y el medidor dice si sirve", async ({ page }) => {
  await alPaso3(page);
  await page.evaluate(async () => { // un video de 4 s hecho aquí con la foto del perro
    const img = new Image(); img.src = "/inicio/img/animales/max.jpg"; await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: 480, height: 360 });
    const ctx = c.getContext("2d");
    const grabador = new MediaRecorder(c.captureStream(15), { mimeType: "video/webm" });
    const trozos = [];
    grabador.ondataavailable = (e) => trozos.push(e.data);
    let t = 0;
    const id = setInterval(() => { ctx.fillStyle = "#888"; ctx.fillRect(0, 0, 480, 360); ctx.drawImage(img, 40 + (t++ % 20), 20, 300, 320); }, 66);
    grabador.start(); await new Promise((r) => setTimeout(r, 4000)); grabador.stop(); clearInterval(id);
    await new Promise((r) => (grabador.onstop = r));
    const datos = new DataTransfer(); datos.items.add(new File(trozos, "perro.webm", { type: "video/webm" }));
    const campo = document.getElementById("video"); campo.files = datos.files; campo.dispatchEvent(new Event("change"));
  });
  await expect(page.locator("#video-veredicto")).toHaveText(/Este video sirve|Igual puedes enviarlo así/, { timeout: 60_000 });
  for (const nombre of ["Animal visible", "Luz", "Nitidez", "Duración"]) {
    await expect(page.getByRole("meter", { name: nombre })).toBeVisible();
  }
  await expect.poll(() => page.evaluate(() => window.PatitasDetector.resultado().video_visible), { timeout: 30_000 })
    .toBeGreaterThan(0.4);
  const r = await page.evaluate(() => window.PatitasDetector.resultado());
  expect(r.animal).toBe("perro");
  for (const nota of ["video_luz", "video_nitidez", "video_duracion"]) expect(r[nota]).toBeGreaterThanOrEqual(0);
});

test("si el modelo no carga queda «sin_analizar» y se puede seguir", async ({ page }) => {
  await page.route("**/vendor/coco-ssd/**", (r) => r.abort());
  await alPaso3(page);
  await expect(page.locator("#detector-estado")).toHaveText("No pudimos preparar el detector; igual puedes enviar el reporte.",
    { timeout: 30_000 });
  await page.locator("#foto").setInputFiles(PERRO);
  await expect(page.locator("#foto-resultado")).toHaveText("No pudimos analizar la foto, pero sí se enviará.");
  expect((await page.evaluate(() => window.PatitasDetector.resultado())).animal).toBe("sin_analizar");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("heading", { name: "¿Te avisamos cuando lo revisen?" })).toBeVisible();
});
