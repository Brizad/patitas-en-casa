import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorApi, MENSAJE_SESION_CERRADA, alCerrarseLaSesion, iniciarSesion, pedir } from "./api";
import { textoError } from "./mensajes";
import { AVISO_ANTES_MS, duracionDelToken, etapaSesion, momentoDeVencer } from "./sesion";

/** Un token con exp - iat = «segundos» (la firma no importa: el panel no la revisa). */
function token(segundos: number, iat = 1_700_000_000): string {
  const carga = btoa(JSON.stringify({ sub: "vet@refugio.co", iat, exp: iat + segundos }))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `eyJhbGciOiJIUzI1NiJ9.${carga}.firma`;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("los dos 401 (#557)", () => {
  const responde401 = () => vi.stubGlobal("fetch", vi.fn(async () =>
    new Response(JSON.stringify({ detail: "x" }), { status: 401 })));

  it("al iniciar sesión (sin token) sigue siendo «Correo o contraseña incorrectos.»", async () => {
    responde401();
    const cerrada = vi.fn();
    const dejar = alCerrarseLaSesion(cerrada);
    const error = await iniciarSesion("a@b.co", "x", "personal").catch((e) => e);
    dejar();
    expect(textoError(error)).toBe("Correo o contraseña incorrectos.");
    expect(cerrada).not.toHaveBeenCalled();
  });

  it("con la sesión abierta cierra la sesión y dice por qué", async () => {
    responde401();
    const cerrada = vi.fn();
    const dejar = alCerrarseLaSesion(cerrada);
    const error = await pedir("/cola", {}, token(1800)).catch((e) => e);
    dejar();
    expect(error).toBeInstanceOf(ErrorApi);
    expect(textoError(error)).toBe(MENSAJE_SESION_CERRADA);
    expect(cerrada).toHaveBeenCalledOnce();
  });
});

describe("cuándo vence la sesión", () => {
  it("lee la duración del token (exp - iat)", () => {
    expect(duracionDelToken(token(1800))).toBe(1800);
    expect(duracionDelToken("no-es-un-token")).toBeNull();
  });

  it("cuenta desde que llegó a este equipo, no con la hora del token", () => {
    expect(momentoDeVencer(token(1800, 1), 50_000)).toBe(50_000 + 1_800_000);
  });

  it("avisa dos minutos antes y luego la da por vencida", () => {
    const vence = 1_000_000;
    expect(etapaSesion(vence, vence - AVISO_ANTES_MS - 1)).toBe("normal");
    expect(etapaSesion(vence, vence - AVISO_ANTES_MS)).toBe("por_cerrarse");
    expect(etapaSesion(vence, vence)).toBe("vencida");
    expect(etapaSesion(null, vence)).toBe("normal"); // sin fecha: decide el 401 del servidor
  });
});
