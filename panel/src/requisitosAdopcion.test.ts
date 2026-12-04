// RN-09 (#558): el motivo visible junto a «Publicar» y lo que se envía de la salud.
import { describe, expect, it } from "vitest";
import { RequisitosAdopcion, cuerpoSalud, motivoSinPublicar } from "./apiRefugio";

const requisitos = (faltan: Record<string, string>): RequisitosAdopcion => ({
  animal_id: 4, puede_publicar: Object.keys(faltan).length === 0,
  requisitos: ["ficha", "vacunas", "esterilizacion", "concepto"].map((clave) => ({
    clave, nombre: clave, cumple: !(clave in faltan), falta: faltan[clave] ?? null })),
});

describe("motivoSinPublicar", () => {
  it("dice exactamente qué falta", () => {
    expect(motivoSinPublicar(requisitos({ concepto: "falta el concepto “apto” del veterinario" })))
      .toBe("No se puede publicar todavía: falta el concepto “apto” del veterinario.");
  });
  it("con varios, los junta en orden", () => {
    expect(motivoSinPublicar(requisitos({ vacunas: "falta la vacunación al día", concepto: "falta el concepto" })))
      .toBe("No se puede publicar todavía: falta la vacunación al día; falta el concepto.");
  });
  it("con todo cumplido no hay motivo", () => {
    expect(motivoSinPublicar(requisitos({}))).toBe("");
  });
});

describe("cuerpoSalud", () => {
  it("ya esterilizado, no envía la fecha programada", () => {
    expect(cuerpoSalud({ vacunado: true, esterilizado: true, esterilizacion_programada: "2027-01-15", concepto: "apto" })
      .esterilizacion_programada).toBeNull();
  });
  it("sin esterilizar, la fecha vacía se envía como null", () => {
    expect(cuerpoSalud({ vacunado: true, esterilizado: false, esterilizacion_programada: "", concepto: null })
      .esterilizacion_programada).toBeNull();
    expect(cuerpoSalud({ vacunado: true, esterilizado: false, esterilizacion_programada: "2027-01-15", concepto: null })
      .esterilizacion_programada).toBe("2027-01-15");
  });
});
