import { describe, expect, it } from "vitest";
import { estadoInstalar, TEXTO_INSTALAR } from "./instalar";

const ANDROID = "Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1";

describe("Instálala en tu celular (#555)", () => {
  it("ya abierta como app aparte, no se ofrece", () => {
    expect(estadoInstalar(true, true, ANDROID)).toBe("instalada");
  });

  it("con el aviso del navegador, botón; en iPhone, los pasos; si no, el menú", () => {
    expect(estadoInstalar(false, true, ANDROID)).toBe("boton");
    expect(estadoInstalar(false, false, IPHONE)).toBe("iphone");
    expect(estadoInstalar(false, false, ANDROID)).toBe("menu");
  });

  it("los textos nombran la app del personal", () => {
    expect(TEXTO_INSTALAR.boton).toContain("Patitas Personal");
    expect(TEXTO_INSTALAR.iphone).toContain("Agregar a pantalla de inicio");
    expect(TEXTO_INSTALAR.aceptada).toContain("Patitas Personal");
  });
});
