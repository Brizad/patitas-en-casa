// #520: cancelar una solicitud con el diálogo propio (sin confirm del navegador), la etiqueta
// «En proceso de adopción» y el aviso amable cuando otra familia fue aprobada. Las respuestas del
// servidor se simulan con page.route (mismas formas que la API).
import { expect, test } from "@playwright/test";

const SIN = { energia: null, carino: null, juego: null, paciencia: null };
const animal = (id, nombre, extra = {}) => ({
  animal_id: id, nombre, especie: "perro", descripcion: "Una descripción de prueba suficiente", tamano: "mediano",
  energia: "media", edad_meses: 24, apto_ninos: true, apto_otros_animales: true, necesita_patio: false, foto: null,
  estadisticas: SIN, tipo: null, habilidades: [], salud: { vacunas: null, esterilizado: null, desparasitado: null },
  en_proceso: false, ...extra });
const CATALOGO = [animal(1, "Toby", { en_proceso: true }), animal(2, "Lupe", { en_proceso: true }), animal(3, "Nube")];
const solicitud = (id, animal_id, nombre, estado, extra = {}) => ({
  id, animal_id, nombre, especie: "perro", estado, creada_en: `2026-11-2${id}T10:00:00+00:00`, motivo: null,
  otro_hogar: false, ...extra });

async function entrar(page) {
  let mias = [solicitud(5, 2, "Lupe", "pendiente"), solicitud(4, 9, "Bruno", "rechazada", { otro_hogar: true })];
  const cancelaciones = [];
  await page.route("**/auth/token", (r) => r.fulfill({ json: { access_token: "x", token_type: "bearer" } }));
  // #557: el token «x» es falso; sin esto, el 401 real de /demo/roles cerraría la sesión.
  await page.route("**/demo/roles", (r) => r.fulfill({ status: 404, json: { detail: "No encontrado" } }));
  await page.route("**/auth/yo", (r) => r.fulfill({ json: { correo: "a@correo.co", nombre: "Ana", rol: "adoptante" } }));
  await page.route("**/adoptantes/yo/perfil", (r) => r.fulfill({ json: { vivienda: "casa", tiene_patio: true,
    hay_ninos: false, otros_animales: false, horas_solo_al_dia: 4, experiencia: true, acepta_seguimiento: true } }));
  await page.route("**/adopciones/solicitudes/mias", (r) => r.fulfill({ json: mias }));
  await page.route("**/adopciones/solicitudes/5/cancelacion", (r) => {
    cancelaciones.push(r.request().postDataJSON());
    mias = [{ ...mias[0], estado: "cancelada", motivo: cancelaciones.at(-1).motivo }, mias[1]];
    r.fulfill({ json: { id: 5, estado: "cancelada", motivo: cancelaciones.at(-1).motivo } });
  });
  await page.route("**/adopciones/animales", (r) => r.fulfill({ json: CATALOGO }));
  await page.route("**/adopciones/recomendaciones", (r) => r.fulfill({
    json: CATALOGO.map((a, i) => ({ ...a, puntaje: 90 - i, razones: ["encaja"], alertas: [], restricciones: [] })) }));
  await page.route("**/adopciones/coleccion", (r) => r.fulfill({ json: { esperando: 3, adoptados_total: 0, adoptados: [] } }));
  await page.goto("/panel/");
  await page.getByLabel("Correo").fill("a@correo.co");
  await page.getByLabel("Contraseña").fill("una-clave-cualquiera");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  return cancelaciones;
}

for (const ancho of [1440, 390]) {
  test.describe(`${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 900 } });

    test("etiquetas: «Ya lo solicitaste» en la suya y «En proceso de adopción» en la de otro", async ({ page }) => {
      await entrar(page);
      const coleccion = page.locator(".album");
      await expect(coleccion.getByRole("article", { name: "Lupe" }).locator(".etiqueta-proceso")).toHaveText("Ya lo solicitaste");
      await expect(coleccion.getByRole("article", { name: "Toby" }).locator(".etiqueta-proceso")).toHaveText("En proceso de adopción");
      await expect(coleccion.getByRole("article", { name: "Nube" }).locator(".etiqueta-proceso")).toHaveCount(0);
    });

    test("cancelar: diálogo amable, Esc no cancela y al confirmar queda «Cancelada por ti»", async ({ page }) => {
      const cancelaciones = await entrar(page);
      page.on("dialog", () => { throw new Error("No debe abrir un diálogo del navegador"); });
      await page.getByRole("button", { name: /^Mis solicitudes/ }).first().click();
      const lupe = page.locator(".solicitud").filter({ hasText: "Lupe" });
      await lupe.getByRole("button", { name: "Cancelar solicitud" }).click();
      const dialogo = page.getByRole("alertdialog", { name: "¿Seguro?" });
      await expect(dialogo).toContainText("Lupe seguirá esperando un hogar");
      await expect(dialogo.getByRole("button", { name: "No, seguir con la solicitud" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialogo).toHaveCount(0);
      expect(cancelaciones).toHaveLength(0);

      await lupe.getByRole("button", { name: "Cancelar solicitud" }).click();
      await dialogo.getByLabel("¿Nos cuentas por qué? (opcional)").fill("Nos mudamos de ciudad");
      await dialogo.getByRole("button", { name: "Sí, cancelar" }).click();
      await expect(lupe.locator(".estado")).toHaveText("Cancelada por ti");
      await expect(lupe).toContainText("Tu motivo: «Nos mudamos de ciudad»");
      await expect(lupe.getByRole("button", { name: "Cancelar solicitud" })).toHaveCount(0);
      expect(cancelaciones).toEqual([{ motivo: "Nos mudamos de ciudad" }]);
    });

    test("otra familia fue aprobada: mensaje amable y «Ver otros compañeros»", async ({ page }) => {
      await entrar(page);
      await page.getByRole("button", { name: /^Mis solicitudes/ }).first().click();
      const bruno = page.locator(".solicitud").filter({ hasText: "Bruno" });
      await expect(bruno).toContainText("Bruno ya encontró hogar con otra familia");
      await expect(bruno.getByRole("button", { name: "Cancelar solicitud" })).toHaveCount(0);
      await bruno.getByRole("button", { name: "Ver otros compañeros" }).click();
      await expect(page.getByRole("heading", { name: "¡Ellos combinan contigo!" })).toBeVisible();
    });
  });
}
