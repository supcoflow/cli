import { archivosDeMas, flagQueNoAplica } from "../src/flags-por-comando.ts";
import { describe, expect, it } from "vitest";
import { loginInteractivo, type DepsDeLogin } from "../src/comandos/login.ts";
import { comandoQuienSoy } from "../src/comandos/quien-soy.ts";
import { comandoLogout } from "../src/comandos/logout.ts";
import { crearGuardado, type Almacen, type Registro } from "../src/guardado/index.ts";
import { FalloDeLaTerminal } from "../src/contrato.ts";
import type { Canje, PedidoDeCodigo, Yo } from "../src/api.ts";

// Los mismos dobles que test/login-partido.test.ts (reloj falso, almacenes en memoria, motor falso),
// copiados en lo mínimo: los comandos se prueban contra el guardado REAL de la Tarea 3.
const A = `scf_${"a".repeat(16)}_${"b".repeat(64)}`;
const B = `scf_${"c".repeat(16)}_${"d".repeat(64)}`;
const X = `scf_${"e".repeat(16)}_${"f".repeat(64)}`;
const DEVICE = "0123456789abcdef".repeat(4);
const API = new URL("https://app.supcoflow.dev");
const ORIGEN = API.origin;
const RUTA = "/home/a/.config/supcoflow/credenciales.json";
const T0 = 1_000_000;

type Op = "leer" | "escribir" | "borrar";

function reloj() {
  let t = T0;
  return { ahora: () => t, avanzar: (ms: number) => { t += ms; }, dormir: async (ms: number) => { t += ms; } };
}
type Reloj = ReturnType<typeof reloj>;

function memoria(nombre: "llavero" | "archivo") {
  const datos = new Map<string, Registro>();
  const m = {
    nombre, datos, roto: (_op: Op, _cuenta: string) => false,
    paso(op: Op, c: string) { if (m.roto(op, c)) throw new Error(`${nombre} caído`); },
    async leer(c: string) { m.paso("leer", c); return datos.get(c) ?? null; },
    async escribir(c: string, reg: Registro) { m.paso("escribir", c); datos.set(c, reg); },
    async borrar(c: string) { m.paso("borrar", c); datos.delete(c); },
  };
  return m as typeof m & Almacen;
}

const pedido: PedidoDeCodigo = {
  deviceCode: DEVICE, userCode: "BCDF-GHJK", verificationUri: "https://app.supcoflow.dev/dispositivo",
  verificationUriComplete: "https://app.supcoflow.dev/dispositivo?code=BCDF-GHJK", expiresIn: 600, interval: 5,
};

const yo: Yo = { via: "clave", equipo: "acme", usuario: { id: "u1", login: "ana", email: null }, proyecto: null };

function armar(o: {
  canjes?: Canje[];
  revocar?: (clave: string) => "revocada" | "ya_no_valia";
  quienSoy?: (clave: string) => Yo;
  env?: Record<string, string>;
} = {}) {
  const r = reloj();
  const llavero = memoria("llavero");
  const archivo = memoria("archivo");
  const avisos: string[] = [];
  const mostrado: string[] = [];
  const llamadas: string[] = [];
  const guardado = crearGuardado({
    env: o.env ?? {}, llavero, archivo, rutaDelArchivo: RUTA,
    fs: { realpath: (p) => p, existe: () => false }, ahora: r.ahora, avisar: (s) => avisos.push(s),
  });
  const canjes = [...(o.canjes ?? [])];
  const revocarPropia = async (_api: URL, clave: string) => {
    llamadas.push(`revocarPropia ${clave}`);
    return (o.revocar ?? (() => "revocada"))(clave);
  };
  const d: DepsDeLogin = {
    api: API, guardado, maquina: "mi-mac", ahora: r.ahora, dormir: r.dormir,
    pedirCodigo: async () => { llamadas.push("pedirCodigo"); return pedido; },
    canjear: async () => { llamadas.push("canjear"); return canjes.shift() ?? { tipo: "pendiente" }; },
    revocarPropia,
    avisar: (s) => avisos.push(s),
  };
  const quienSoy = async (_api: URL, clave: string) => {
    llamadas.push("quienSoy");
    return (o.quienSoy ?? (() => yo))(clave);
  };
  const base = { api: API, guardado, ahora: r.ahora, avisar: (s: string) => avisos.push(s) };
  return { d, r, guardado, llavero, archivo, avisos, mostrado, llamadas, revocarPropia, quienSoy, base };
}

const sinSecretos = (v: unknown) => {
  const s = JSON.stringify(v);
  expect(s).not.toMatch(/[0-9a-f]{64}/);
  expect(s).not.toContain("scf_");
};

describe("loginInteractivo", () => {
  it("sin TTY: 3 hace_falta_tty y no pide código", async () => {
    const { d, mostrado, llamadas } = armar();
    const r = await loginInteractivo({ ...d, esTty: false, mostrar: (s) => mostrado.push(s) }, { json: false, dryRun: false });
    expect(r.codigo).toBe(3);
    expect(r.json).toMatchObject({ ok: false, error: "hace_falta_tty" });
    expect(r.json.message).toBe("Without an interactive terminal, use `supcoflow login --start --json` and then `supcoflow login --wait --json`.");
    expect(llamadas).not.toContain("pedirCodigo");
  });
  it("con --json aunque haya TTY: 3 igual, sin pedir código", async () => {
    const { d, mostrado, llamadas } = armar();
    const r = await loginInteractivo({ ...d, esTty: true, mostrar: (s) => mostrado.push(s) }, { json: true, dryRun: false });
    expect(r.codigo).toBe(3);
    expect(r.json.error).toBe("hace_falta_tty");
    expect(llamadas).not.toContain("pedirCodigo");
  });
  it("con TTY: pendiente, pendiente, token → 0; muestra URL y código; nada lleva la clave", async () => {
    const { d, guardado, mostrado, llamadas } = armar({
      canjes: [{ tipo: "pendiente" }, { tipo: "pendiente" }, { tipo: "token", clave: A, equipo: "acme" }],
    });
    // Tramo corto: obliga a que el comando repita `loginWait` más de una vez.
    const r = await loginInteractivo({ ...d, tramoMs: 15_000, esTty: true, mostrar: (s) => mostrado.push(s) }, { json: false, dryRun: false });
    expect(r.codigo).toBe(0);
    expect(r.json).toMatchObject({ ok: true, equipo: "acme" });
    expect(llamadas.filter((l) => l === "canjear")).toHaveLength(3);
    const todo = mostrado.join("\n");
    expect(todo).toContain(pedido.verificationUriComplete);
    expect(todo).toContain("BCDF-GHJK");
    sinSecretos(mostrado);
    sinSecretos(r);
    expect(await guardado.leerClave(ORIGEN)).toEqual({ clave: A, fuente: "llavero" });
  });
  it("entre un tramo y el siguiente duerme 1 s: un 5 sin sondeos no gira en vacío", async () => {
    const { d, mostrado } = armar({ canjes: [{ tipo: "pendiente" }, { tipo: "pendiente" }, { tipo: "token", clave: A, equipo: "acme" }] });
    const dormidos: number[] = [];
    const dormir = async (ms: number) => { dormidos.push(ms); await d.dormir(ms); };
    const r = await loginInteractivo({ ...d, dormir, tramoMs: 15_000, esTty: true, mostrar: (s) => mostrado.push(s) }, { json: false, dryRun: false });
    expect(r.codigo).toBe(0);
    expect(dormidos.filter((ms) => ms === 1_000).length).toBeGreaterThanOrEqual(1);
  });
  it("con TTY y un rechazo: devuelve el final (4)", async () => {
    const { d, mostrado } = armar({ canjes: [{ tipo: "rechazado" }] });
    const r = await loginInteractivo({ ...d, esTty: true, mostrar: (s) => mostrado.push(s) }, { json: false, dryRun: false });
    expect(r.codigo).toBe(4);
  });
});

describe("comandoQuienSoy", () => {
  it("sin clave → 2 sin_sesion", async () => {
    const { base, quienSoy, llamadas } = armar();
    const r = await comandoQuienSoy({ ...base, quienSoy });
    expect(r.codigo).toBe(2);
    expect(r.json).toEqual({ ok: false, error: "sin_sesion", message: "Log in with `supcoflow login`." });
    expect(llamadas).not.toContain("quienSoy");
  });
  it("con clave → 0 con la fuente, sin la clave en la salida", async () => {
    const { base, quienSoy, guardado } = armar();
    await guardado.guardarClave(ORIGEN, A);
    const r = await comandoQuienSoy({ ...base, quienSoy });
    expect(r.codigo).toBe(0);
    expect(r.json).toEqual({ ok: true, via: "clave", equipo: "acme", usuario: yo.usuario, proyecto: null, fuente: "llavero" });
    expect(r.texto).toBe("ana in team acme (key in the system keychain)");
    sinSecretos(r);
  });
  it("401 con la clave de SUPCOFLOW_TOKEN → 2 y el mensaje lo dice", async () => {
    const { base, quienSoy } = armar({
      env: { SUPCOFLOW_TOKEN: A },
      quienSoy: () => { throw new FalloDeLaTerminal(2, "clave_invalida", "La clave ya no vale: iniciá sesión de nuevo."); },
    });
    const r = await comandoQuienSoy({ ...base, quienSoy });
    expect(r.codigo).toBe(2);
    expect(r.json.error).toBe("clave_invalida");
    expect(String(r.json.message)).toContain("SUPCOFLOW_TOKEN");
    sinSecretos(r);
  });
  it("con la lista «por revocar» no vacía: avisa y no revoca nada", async () => {
    const { base, quienSoy, guardado, avisos, llamadas } = armar();
    await guardado.guardarClave(ORIGEN, A);
    await guardado.anotarPorRevocar(ORIGEN, X);
    const r = await comandoQuienSoy({ ...base, quienSoy });
    expect(r.codigo).toBe(0);
    expect(avisos).toContain("1 previous key(s) are noted down to be revoked; I'll try again on the next login or logout.");
    expect(llamadas.some((l) => l.startsWith("revocarPropia"))).toBe(false);
    expect((await guardado.leerPorRevocar(ORIGEN)).claves).toEqual([X]);
  });
  it("con la lista «por revocar» a medio leer: avisa que no pudo leerla entera", async () => {
    const { base, quienSoy, guardado, llavero, avisos } = armar();
    await guardado.guardarClave(ORIGEN, A);
    llavero.roto = (op, c) => op === "leer" && c.endsWith("#por_revocar");
    await comandoQuienSoy({ ...base, quienSoy });
    expect(avisos).toContain("I couldn't read the whole list of keys waiting to be revoked.");
  });
});

describe("comandoLogout", () => {
  it("revocada → 0, lo guardado borrado", async () => {
    const { base, revocarPropia, guardado, llamadas } = armar();
    await guardado.guardarClave(ORIGEN, A);
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
    expect(r.codigo).toBe(0);
    expect(r.json).toMatchObject({ ok: true, revocada: true, quedan_por_revocar: 0 });
    expect(llamadas).toEqual([`revocarPropia ${A}`]);
    expect(await guardado.leerClaveGuardada(ORIGEN)).toBeNull();
    sinSecretos(r);
  });
  it("ya_no_valia → 0 y borrada igual", async () => {
    const { base, revocarPropia, guardado } = armar({ revocar: () => "ya_no_valia" });
    await guardado.guardarClave(ORIGEN, A);
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
    expect(r.codigo).toBe(0);
    expect(r.json).toMatchObject({ ok: true, revocada: false });
    expect(await guardado.leerClaveGuardada(ORIGEN)).toBeNull();
  });
  it("red caída → 1 motor_inalcanzable y la clave SIGUE guardada", async () => {
    const { base, revocarPropia, guardado } = armar({
      revocar: () => { throw new FalloDeLaTerminal(1, "motor_inalcanzable", "No pude comunicarme con el motor (red caída o demora)."); },
    });
    await guardado.guardarClave(ORIGEN, A);
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
    expect(r.codigo).toBe(1);
    expect(r.json.error).toBe("motor_inalcanzable");
    expect(String(r.json.message)).toContain("I didn't log out");
    expect(await guardado.leerClaveGuardada(ORIGEN)).toEqual({ clave: A, fuente: "llavero" });
    sinSecretos(r);
  });
  it("--dry-run → 0 sin revocar ni borrar nada", async () => {
    const { base, revocarPropia, guardado, llamadas } = armar();
    await guardado.guardarClave(ORIGEN, A);
    await guardado.anotarPorRevocar(ORIGEN, X);
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: true });
    expect(r.codigo).toBe(0);
    expect(r.json).toEqual({ ok: true, dry_run: true, haria: `revoke the key in the system keychain at ${ORIGEN} and delete it` });
    expect(llamadas).toEqual([]);
    expect(await guardado.leerClaveGuardada(ORIGEN)).toEqual({ clave: A, fuente: "llavero" });
    expect((await guardado.leerPorRevocar(ORIGEN)).claves).toEqual([X]);
  });
  it("sin clave → 0 habia_sesion: false, y borra un pendiente si quedó", async () => {
    const { base, revocarPropia, guardado, llamadas } = armar();
    await guardado.guardarPendiente(ORIGEN, {
      deviceCode: DEVICE, userCode: "BCDF-GHJK", verificationUriComplete: pedido.verificationUriComplete,
      venceEn: T0 + 600_000, intervaloS: 5, ultimoSondeoEn: null,
    });
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
    expect(r.codigo).toBe(0);
    expect(r.json).toMatchObject({ ok: true, habia_sesion: false });
    expect(llamadas).toEqual([]);
    expect(await guardado.leerPendiente(ORIGEN)).toBeNull();
  });
  it("revocada y el borrado local lanza → 1 no_se_pudo_borrar", async () => {
    const { base, revocarPropia, guardado, llavero, llamadas } = armar();
    await guardado.guardarClave(ORIGEN, A);
    llavero.roto = (op, c) => op === "borrar" && c === ORIGEN;
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
    expect(r.codigo).toBe(1);
    expect(r.json.error).toBe("no_se_pudo_borrar");
    expect(llamadas).toEqual([`revocarPropia ${A}`]);
    sinSecretos(r);
  });

  describe("las claves anotadas «por revocar» (Review Focus 14 y 15)", () => {
    it("una que el motor revoca sale de la lista: quedan_por_revocar 0", async () => {
      const { base, revocarPropia, guardado, llamadas } = armar();
      await guardado.guardarClave(ORIGEN, A);
      await guardado.anotarPorRevocar(ORIGEN, X);
      const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
      expect(r.codigo).toBe(0);
      expect(r.json.quedan_por_revocar).toBe(0);
      expect(llamadas).toEqual([`revocarPropia ${X}`, `revocarPropia ${A}`]);
      expect((await guardado.leerPorRevocar(ORIGEN)).claves).toEqual([]);
    });
    it("una que falla queda: quedan_por_revocar 1 y lo avisa", async () => {
      const { base, revocarPropia, guardado, avisos } = armar({
        revocar: (c) => { if (c === X) throw new Error("red"); return "revocada"; },
      });
      await guardado.guardarClave(ORIGEN, A);
      await guardado.anotarPorRevocar(ORIGEN, X);
      const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
      expect(r.codigo).toBe(0);
      expect(r.json.quedan_por_revocar).toBe(1);
      expect(avisos.join("\n")).toContain("are noted down");
      expect((await guardado.leerPorRevocar(ORIGEN)).claves).toEqual([X]);
    });
    it("con el llavero sin responder: quedan_por_revocar null (nunca 0) y aviso", async () => {
      const { base, revocarPropia, guardado, llavero, avisos } = armar();
      await guardado.guardarClave(ORIGEN, A);
      await guardado.anotarPorRevocar(ORIGEN, X);
      llavero.roto = (op, c) => op === "leer" && c.endsWith("#por_revocar");
      const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
      expect(r.json.quedan_por_revocar).toBeNull();
      expect(avisos.join("\n")).toContain("I couldn't check how many keys are left to revoke");
    });
  });

  it("SUPCOFLOW_TOKEN=A y B guardada: revoca A una vez, B sigue, y avisa las dos cosas (Review Focus 9)", async () => {
    const { base, revocarPropia, guardado, llamadas, avisos } = armar({ env: { SUPCOFLOW_TOKEN: A } });
    await guardado.guardarClave(ORIGEN, B);
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
    expect(r.codigo).toBe(0);
    expect(llamadas).toEqual([`revocarPropia ${A}`]);
    expect(await guardado.leerClaveGuardada(ORIGEN)).toEqual({ clave: B, fuente: "llavero" });
    expect(r.json).toMatchObject({ ok: true, revocada: true, queda_clave_guardada: true });
    expect(avisos).toContain("I revoked the key in SUPCOFLOW_TOKEN; remove it from your environment.");
    expect(avisos).toContain("Another key is still saved in the system keychain; to log it out, run `supcoflow logout` without SUPCOFLOW_TOKEN.");
    sinSecretos(r);
  });
  it("SUPCOFLOW_TOKEN y --dry-run: haria sin «y borrarla»", async () => {
    const { base, revocarPropia } = armar({ env: { SUPCOFLOW_TOKEN: A } });
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: true });
    expect(r.json).toEqual({ ok: true, dry_run: true, haria: `revoke the key in SUPCOFLOW_TOKEN at ${ORIGEN}` });
  });
});

// Ausente no es fallido (Review Focus 12): un llavero que no contesta no es «no hay sesión».
describe("con el llavero sin responder al leer la clave", () => {
  const ilegible = (llavero: ReturnType<typeof memoria>) => {
    llavero.roto = (op, c) => op === "leer" && c === ORIGEN;
  };
  it("quien-soy: sin nada legible → 1 llavero_no_responde (no 2 sin_sesion)", async () => {
    const { base, quienSoy, guardado, llavero, llamadas } = armar();
    await guardado.guardarClave(ORIGEN, A);
    ilegible(llavero);
    const r = await comandoQuienSoy({ ...base, quienSoy });
    expect(r.codigo).toBe(1);
    expect(r.json).toMatchObject({ ok: false, error: "llavero_no_responde" });
    expect(llamadas).toEqual([]);
    sinSecretos(r);
  });
  it("quien-soy: con una copia en el archivo → contesta, pero avisa", async () => {
    const { base, quienSoy, archivo, llavero, avisos } = armar();
    archivo.datos.set(ORIGEN, { valor: B, escritoEn: 1 });
    ilegible(llavero);
    const r = await comandoQuienSoy({ ...base, quienSoy });
    expect(r.codigo).toBe(0);
    expect(r.json).toMatchObject({ ok: true, fuente: "archivo" });
    expect(avisos.join("\n")).toContain("keychain");
  });
  it("logout: sin nada legible → 1 no_pude_leer_la_clave, no revoca ni borra nada", async () => {
    const { base, revocarPropia, guardado, llavero, llamadas } = armar();
    await guardado.guardarClave(ORIGEN, A);
    await guardado.guardarPendiente(ORIGEN, {
      deviceCode: DEVICE, userCode: "BCDF-GHJK", verificationUriComplete: pedido.verificationUriComplete,
      venceEn: T0 + 600_000, intervaloS: 5, ultimoSondeoEn: null,
    });
    ilegible(llavero);
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
    expect(r.codigo).toBe(1);
    expect(r.json).toMatchObject({ ok: false, error: "no_pude_leer_la_clave" });
    expect(r.json.habia_sesion).toBeUndefined();
    expect(llamadas).toEqual([]);
    expect(llavero.datos.get(ORIGEN)?.valor).toBe(A);
    sinSecretos(r);
  });
  it("logout --dry-run: tampoco dice «no hay sesión»", async () => {
    const { base, revocarPropia, guardado, llavero } = armar();
    await guardado.guardarClave(ORIGEN, A);
    ilegible(llavero);
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: true });
    expect(r.codigo).toBe(1);
    expect(r.json.error).toBe("no_pude_leer_la_clave");
  });
  it("logout: B legible en el archivo y el llavero mudo → revoca y borra B, deja el llavero sin tocar, avisa y lectura_completa false", async () => {
    const { base, revocarPropia, archivo, llavero, llamadas, avisos } = armar();
    llavero.datos.set(ORIGEN, { valor: A, escritoEn: 1 });
    archivo.datos.set(ORIGEN, { valor: B, escritoEn: 2 });
    ilegible(llavero);
    const r = await comandoLogout({ ...base, revocarPropia }, { dryRun: false });
    expect(r.codigo).toBe(0);
    expect(r.json).toMatchObject({ ok: true, revocada: true, lectura_completa: false });
    expect(llamadas).toEqual([`revocarPropia ${B}`]);
    expect(archivo.datos.has(ORIGEN)).toBe(false);
    // A no se pudo ver, así que no se revocó: borrarla la dejaría viva y olvidada.
    expect(llavero.datos.get(ORIGEN)?.valor).toBe(A);
    expect(avisos.join("\n")).toContain("another copy");
    sinSecretos(r);
  });
});

describe("flags que no aplican (despacho)", () => {
  const sin = (c: string, ...f: string[]) => flagQueNoAplica(c, f);
  it("un flag de configurar en un comando que no lo acepta no aplica", () => {
    expect(sin("whoami", "site")).not.toBeNull();
    expect(sin("chat on", "theme")).not.toBeNull();
    expect(sin("chat brand", "file")).not.toBeNull();
    expect(sin("keys list", "saveTo")).not.toBeNull();
    expect(sin("keys create", "id")).not.toBeNull();
    expect(sin("catalog", "repo")).not.toBeNull();
    expect(sin("login", "repo")).not.toBeNull();
    expect(sin("guide show", "source")).not.toBeNull();
    expect(sin("guide publish", "source")).not.toBeNull();
    expect(sin("keys list", "source")).not.toBeNull();
    expect(sin("guide check", "fromGithub")).not.toBeNull();
    expect(sin("guide show", "fromGithub")).not.toBeNull();
    expect(sin("guide versions", "fromGithub")).not.toBeNull();
    expect(sin("guide check", "base")).not.toBeNull();
    expect(sin("guide publish", "strict")).not.toBeNull();
    expect(sin("whoami", "base", "strict")).not.toBeNull();
    expect(sin("guide stale", "repo")).not.toBeNull();
    expect(sin("guide stale", "fromGithub")).not.toBeNull();
  });
  it("los flags de cada comando de configurar sí aplican", () => {
    expect(sin("sites add", "site", "repo")).toBeNull();
    expect(sin("chat brand", "title", "greeting", "theme", "repo")).toBeNull();
    expect(sin("chat logo", "file")).toBeNull();
    expect(sin("data set", "allow")).toBeNull();
    expect(sin("policy set", "mode")).toBeNull();
    expect(sin("keys create", "name", "saveTo")).toBeNull();
    expect(sin("keys revoke", "id")).toBeNull();
    expect(sin("config", "repo")).toBeNull();
    expect(sin("guide use", "source", "repo")).toBeNull();
    expect(sin("guide check", "repo")).toBeNull();
    expect(sin("guide publish", "fromGithub", "repo")).toBeNull();
    expect(sin("guide versions", "repo")).toBeNull();
    expect(sin("guide stale", "base", "strict")).toBeNull();
    expect(sin("project show", "repo")).toBeNull();
  });
  it("bloque 6: --skill y --app sólo en `install record`; --file también en `chat logo`; `widget` toma --repo", () => {
    expect(sin("install record", "skill", "app", "repo", "file")).toBeNull();
    expect(sin("widget", "repo")).toBeNull();
    for (const c of ["widget", "guide publish", "project create", "config", "whoami"]) {
      expect(sin(c, "skill"), c).toMatch(/install record/);
      expect(sin(c, "app"), c).toMatch(/install record/);
      expect(sin(c, "file"), c).toMatch(/install record/);
    }
    expect(sin("install record", "site")).not.toBeNull();
  });
  it("T8: --shape sólo en `install record`; --file repetido sólo en `install record`", () => {
    expect(sin("install record", "shape", "file", "skill")).toBeNull();
    for (const c of ["widget", "diagnose", "chat logo", "config"]) expect(sin(c, "shape"), c).toMatch(/install record/);
    expect(archivosDeMas("install record", 3)).toBeNull();
    expect(archivosDeMas("chat logo", 1)).toBeNull();
    expect(archivosDeMas("chat logo", 0)).toBeNull();
    expect(archivosDeMas("chat logo", 2)).toMatch(/--file goes once/);
  });
  it("R13: --full sólo en `diagnose`, `test`, `reports list|show` y `gate read`", () => {
    for (const c of ["diagnose", "test", "reports list", "reports show", "gate read"]) expect(sin(c, "full"), c).toBeNull();
    for (const c of ["whoami", "login", "describe", "guide check", "widget", "reports investigate", "gate status"]) expect(sin(c, "full"), c).toMatch(/--full belongs to `supcoflow diagnose`, `supcoflow test`, `supcoflow reports list\|show` and `supcoflow gate read`/);
  });
  it("bloque 7: --authorize-spend, --ceiling, --expect-policy, --message y --test-id sólo en `test`; --wait también en `test`; --repo en los dos", () => {
    expect(sin("test", "authorizeSpend", "ceiling", "expectPolicy", "message", "repo")).toBeNull();
    expect(sin("test", "wait", "testId")).toBeNull();
    expect(sin("diagnose", "repo")).toBeNull();
    for (const c of ["diagnose", "widget", "whoami", "login"]) {
      for (const f of ["authorizeSpend", "ceiling", "expectPolicy", "message", "testId"]) expect(sin(c, f), `${c} ${f}`).toMatch(/supcoflow test/);
    }
    expect(sin("diagnose", "wait")).not.toBeNull();
    expect(sin("test", "start")).not.toBeNull();
    expect(sin("login", "wait")).toBeNull();
  });
});

describe("tanda 9: flags de `agents`", () => {
  const sin = (c: string, ...f: string[]) => flagQueNoAplica(c, f);
  const AGENTES = ["agents show", "agents set-key", "agents check", "agents remove", "agents configure"];
  it("--agent y --repo valen en los cinco comandos de `agents`, y en ningún otro", () => {
    for (const c of AGENTES) {
      expect(sin(c, "agent", "repo"), c).toBeNull();
    }
    for (const c of ["whoami", "config", "chat on", "diagnose", "test", "keys list", "login"]) expect(sin(c, "agent"), c).toMatch(/supcoflow agents/);
  });
  it("--from-env y --provider sólo en `agents set-key`", () => {
    expect(sin("agents set-key", "fromEnv", "provider", "agent")).toBeNull();
    for (const c of AGENTES.filter((x) => x !== "agents set-key").concat(["whoami", "keys create"])) {
      expect(sin(c, "fromEnv"), `${c} --from-env`).toMatch(/agents set-key/);
      expect(sin(c, "provider"), `${c} --provider`).toMatch(/agents set-key/);
    }
  });
  it("--option y --data-retention sólo en `agents configure`", () => {
    expect(sin("agents configure", "option", "dataRetention", "agent")).toBeNull();
    for (const c of AGENTES.filter((x) => x !== "agents configure").concat(["chat brand", "config"])) {
      expect(sin(c, "option"), `${c} --option`).toMatch(/agents configure/);
      expect(sin(c, "dataRetention"), `${c} --data-retention`).toMatch(/agents configure/);
    }
  });
  it("el texto de un flag que no aplica no repite el valor (no recibe ninguno)", () => {
    expect(sin("whoami", "fromEnv")).not.toMatch(/vck_/);
  });
});

describe("loginInteractivo abre el navegador (R-B)", () => {
  it("lo abre una sola vez (no en cada tramo de espera) y se lo dice a la persona", async () => {
    const { d, mostrado } = armar({ canjes: [{ tipo: "pendiente" }, { tipo: "token", clave: A, equipo: "acme" }] });
    const abiertas: string[] = [];
    const r = await loginInteractivo(
      { ...d, tramoMs: 15_000, abrirNavegador: async (u) => { abiertas.push(u); return true; }, esTty: true, mostrar: (s) => mostrado.push(s) },
      { json: false, dryRun: false },
    );
    expect(r.codigo).toBe(0);
    expect(abiertas).toEqual([pedido.verificationUriComplete]);
    expect(mostrado.join("\n")).toContain("I opened");
    expect(mostrado.join("\n")).toContain("BCDF-GHJK");
  });
  it("sin poder abrirlo: muestra la URL y el código como siempre", async () => {
    const { d, mostrado } = armar({ canjes: [{ tipo: "token", clave: A, equipo: "acme" }] });
    await loginInteractivo({ ...d, abrirNavegador: async () => false, esTty: true, mostrar: (s) => mostrado.push(s) }, { json: false, dryRun: false });
    expect(mostrado.join("\n")).toContain(`Open ${pedido.verificationUriComplete} and confirm the code BCDF-GHJK`);
  });
});

describe("etapa 2c: flags de `reports` y de `gate`", () => {
  const sin = (c: string, ...f: string[]) => flagQueNoAplica(c, f);
  const REPORTS = ["reports list", "reports show", "reports investigate"];
  const GATE = ["gate status", "gate read", "gate pass", "gate deliver", "gate fail"];

  it("--repo es de `reports` (el proyecto sale del repo) y NO de `gate` (el proyecto sale de la clave del agente)", () => {
    for (const c of REPORTS) expect(sin(c, "repo"), c).toBeNull();
    for (const c of GATE) expect(sin(c, "repo"), c).toMatch(/not to `gate`: an agent's key already says its project/);
  });

  it("--from-env es de `gate` y de `agents set-key`; ningún otro comando lo acepta", () => {
    for (const c of [...GATE, "agents set-key"]) expect(sin(c, "fromEnv"), c).toBeNull();
    for (const c of [...REPORTS, "agents show", "whoami", "diagnose"]) expect(sin(c, "fromEnv"), c).toMatch(/--from-env belongs to `supcoflow agents set-key` and `supcoflow gate`/);
    // --provider siguió siendo sólo de `set-key`.
    for (const c of GATE) expect(sin(c, "provider"), c).toMatch(/--provider belongs to `supcoflow agents set-key`/);
  });

  it("--authorize-spend y --ceiling son de `test` y de `reports investigate`, y de nadie más (ni de `gate`)", () => {
    for (const c of ["test", "reports investigate"]) expect(sin(c, "authorizeSpend", "ceiling"), c).toBeNull();
    for (const c of ["reports list", "reports show", ...GATE, "diagnose"]) {
      for (const f of ["authorizeSpend", "ceiling"]) expect(sin(c, f), `${c} ${f}`).toMatch(/--authorize-spend and --ceiling belong to `supcoflow test` and `supcoflow reports investigate`/);
    }
    // El resto de la prueba sigue siendo sólo de `test`.
    for (const f of ["expectPolicy", "message", "testId"]) expect(sin("reports investigate", f), f).toMatch(/belong to `supcoflow test`/);
  });

  it("--filter, --page y --per-page son de `reports list`; --id y --file donde corresponde", () => {
    for (const f of ["filter", "page", "perPage"]) {
      expect(sin("reports list", f), f).toBeNull();
      for (const c of ["reports show", "reports investigate", "gate read", "agents show", "keys list"]) expect(sin(c, f), `${c} ${f}`).toMatch(/belong to `supcoflow reports list`/);
    }
    for (const c of ["reports show", "reports investigate", "gate read", "gate pass", "gate deliver", "gate fail", "keys revoke"]) expect(sin(c, "id"), c).toBeNull();
    for (const c of ["reports list", "gate status", "keys list"]) expect(sin(c, "id"), c).toMatch(/--id belongs to/);
    for (const c of ["gate deliver", "gate fail", "chat logo", "install record"]) expect(sin(c, "file"), c).toBeNull();
    for (const c of ["gate read", "gate pass", "reports show"]) expect(sin(c, "file"), c).toMatch(/--file belongs to/);
  });

  it("--full es de `reports list|show` y `gate read`, y no de `gate pass|deliver|fail` ni de `reports investigate`", () => {
    for (const c of ["reports list", "reports show", "gate read"]) expect(sin(c, "full"), c).toBeNull();
    for (const c of ["gate pass", "gate deliver", "gate fail", "gate status", "reports investigate"]) expect(sin(c, "full"), c).not.toBeNull();
  });
});

describe("etapa 3b: flags de `connected list`", () => {
  const sin = (c: string, ...f: string[]) => flagQueNoAplica(c, f);

  it("--repo es de `connected list` (el proyecto sale del repo); no tiene flag de clave, ni --id ni --full ni --dry-run de más", () => {
    expect(sin("connected list", "repo")).toBeNull();
    for (const f of ["id", "full", "filter", "page", "perPage", "fromEnv", "agent", "authorizeSpend"]) expect(sin("connected list", f), f).not.toBeNull();
  });
});
