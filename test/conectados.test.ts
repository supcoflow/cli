// `supcoflow connected list` (etapa 3b): lo fino del comando con el motor inyectado. El camino de punta a punta (el binario contra un servidor HTTP) está en `conectados-real.test.ts`.
import { describe, expect, it } from "vitest";
import type { Respuesta } from "../src/api.ts";
import { FalloDeLaTerminal } from "../src/contrato.ts";
import { conectadosListar, type DepsDeConectados } from "../src/comandos/conectados.ts";
import { SALIDA } from "../src/contrato.ts";
import { AGENTES_CONECTADOS, CLAVE_DE_PERSONA } from "./puerta-fixtures.ts";

const PROY = { id: "proj_ejemplo", slug: "ejemplo", repo: "d/r", rama: "main", installCommand: "npm ci", testCommand: "npm test" };
const ok = (cuerpo: Record<string, unknown>, status = 200): Respuesta => ({ status, cuerpo });

function armar(o: { lista?: Respuesta; sinProyecto?: boolean; busquedaRechazada?: FalloDeLaTerminal } = {}) {
  const llamadas: { clave: string; proyecto: string }[] = [];
  const d: DepsDeConectados = {
    api: new URL("http://localhost:3000"),
    guardado: { leerClaveCompleta: async () => ({ valor: { clave: CLAVE_DE_PERSONA, fuente: "env" }, completa: true }) } as never,
    git: async (args) => (args[0] === "rev-parse" ? { codigo: 0, stdout: "/w/r\n" } : { codigo: 0, stdout: "git@github.com:d/r.git\n" }),
    cwd: "/w/r",
    buscarProyecto: async () => { if (o.busquedaRechazada) throw o.busquedaRechazada; return o.sinProyecto ? null : PROY; },
    listar: async (_a, clave, proyecto) => { llamadas.push({ clave, proyecto }); return o.lista ?? ok(AGENTES_CONECTADOS); },
  };
  return { d, llamadas };
}

describe("connected list", () => {
  it("la clave de la persona viaja, el proyecto sale del repo y es UN pedido", async () => {
    const m = armar();
    const r = await conectadosListar(m.d, { repo: null });
    expect(r.codigo).toBe(SALIDA.ok);
    expect(m.llamadas).toEqual([{ clave: CLAVE_DE_PERSONA, proyecto: "proj_ejemplo" }]);
  });

  it("el texto dice cada agente en inglés fijo: tipo, estado, claves, quién lo conectó, el host y la rotación", async () => {
    const r = await conectadosListar(armar().d, { repo: null });
    expect(r.texto).toContain("Connected agents of d/r: 3 in total, 2 active.");
    expect(r.texto).toContain('agc_inv_ejemplo  "Investigador del equipo"  (investigator, active, 2 active keys)');
    expect(r.texto).toContain("connected 2026-11-28 by usr_0123456789abcdef; last key use: 2026-12-02; last notice: 2026-12-01; notices go to agente.ejemplo.dev; signing-secret rotation in progress");
    expect(r.texto).toContain('agc_chat_ejemplo  "Chat de soporte"  (chat, active, 1 active key)');
    expect(r.texto).toContain("last key use: none recorded; store at almacen.ejemplo.dev");
    expect(r.texto).toContain("(investigator, retired 2026-11-28, 0 active keys)");
    expect(r.texto).toMatch(/created, shown once and revoked in the console/);
  });

  it("el JSON trae sólo la lista blanca; `conectado_por` es el id `usr_…` que manda el motor", async () => {
    const r = await conectadosListar(armar().d, { repo: null });
    expect(r.json).toMatchObject({ ok: true, proyecto: "proj_ejemplo", repo: "d/r", total: 3, activos: 2 });
    const agentes = r.json.agentes as Record<string, unknown>[];
    expect(agentes[0]).toEqual({ ...AGENTES_CONECTADOS.agentes[0] });
    expect(agentes.map((a) => a.conectado_por)).toEqual(["usr_0123456789abcdef", "usr_fedcba9876543210", "usr_0123456789abcdef"]);
    expect(r.texto).toContain("connected 2026-11-01 by usr_0123456789abcdef");
  });

  it("un `conectado_por` nulo o que no es un id `usr_` de 16 hex (un correo, un login) no se repite: «someone from the team»", async () => {
    for (const raro of [null, "ana@ejemplo.dev", "octocat", "usr_0123", "usr_0123456789ABCDEF"]) {
      const a = { ...AGENTES_CONECTADOS.agentes[0]!, conectado_por: raro };
      const r = await conectadosListar(armar({ lista: ok({ agentes: [a] }) }).d, { repo: null });
      expect((r.json.agentes as { conectado_por: unknown }[])[0]!.conectado_por).toBeNull();
      expect(r.texto).toContain("by someone from the team");
      if (raro !== null) expect(`${r.texto}${JSON.stringify(r.json)}`).not.toContain(raro);
    }
  });

  it("sin agentes lo dice, y una dirección entera (con camino o secreto) no pasa: sólo el host", async () => {
    const vacio = await conectadosListar(armar({ lista: ok({ agentes: [] }) }).d, { repo: null });
    expect(vacio.codigo).toBe(SALIDA.ok);
    expect(vacio.texto).toContain("(none)");
    const a = { ...AGENTES_CONECTADOS.agentes[0]!, destino: "https://agente.ejemplo.dev/aviso?token=zzz" };
    const r = await conectadosListar(armar({ lista: ok({ agentes: [a] }) }).d, { repo: null });
    expect((r.json.agentes as { destino: unknown }[])[0]!.destino).toBeNull();
    expect(`${r.texto}${JSON.stringify(r.json)}`).not.toContain("token=zzz");
  });

  it("el nombre (texto de una persona) sale sin controles ni secretos; y un campo que el motor agregue (una clave) no sale", async () => {
    const a = { ...AGENTES_CONECTADOS.agentes[1]!, nombre: `Chat\u001b[31m\u0007 vck_9f8e7d6c5b4a39281706f5e4d3c2b1a0 ${"x".repeat(300)}`, clave: "scf_ag_secreta", firma_ultimos4: "abcd" };
    const r = await conectadosListar(armar({ lista: ok({ agentes: [a] }) }).d, { repo: null });
    const t = `${r.texto}${JSON.stringify(r.json)}`;
    expect(t).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f]/);
    expect(t).not.toContain("vck_9f8e7d6c5b4a39281706f5e4d3c2b1a0");
    expect(t).not.toMatch(/scf_ag_secreta|abcd/);
    expect((r.json.agentes as { nombre: string }[])[0]!.nombre.length).toBeLessThanOrEqual(120);
  });

  it("un estado o un tipo que esta terminal no conoce se dice por su id", async () => {
    const a = { ...AGENTES_CONECTADOS.agentes[1]!, tipo: "otro_tipo", estado: "pausado" };
    const r = await conectadosListar(armar({ lista: ok({ agentes: [a] }) }).d, { repo: null });
    expect(r.texto).toContain("(otro_tipo, pausado, 1 active key)");
  });

  it("una respuesta sin la lista, o una fila sin id, es respuesta_inesperada", async () => {
    expect((await conectadosListar(armar({ lista: ok({}) }).d, { repo: null })).json.error).toBe("respuesta_inesperada");
    expect((await conectadosListar(armar({ lista: ok({ agentes: [{ nombre: "x" }] }) }).d, { repo: null })).json.error).toBe("respuesta_inesperada");
  });

  it("un repo sin proyecto: 4 sin_proyecto, sin pedir la lista", async () => {
    const m = armar({ sinProyecto: true });
    const r = await conectadosListar(m.d, { repo: null });
    expect(r.codigo).toBe(SALIDA.haceFaltaUnaPersona);
    expect(r.json.error).toBe("sin_proyecto");
    expect(m.llamadas).toEqual([]);
  });

  it("con la clave de un agente el motor ya rechaza la BÚSQUEDA del proyecto: sale la misma frase fija (4 clave_de_agente), no la del motor, y no se pide la lista", async () => {
    const m = armar({ busquedaRechazada: new FalloDeLaTerminal(SALIDA.entradaInvalida, "clave_de_agente", "Una clave de agente no sirve para esta ruta.") });
    const r = await conectadosListar(m.d, { repo: null });
    expect(r.codigo).toBe(SALIDA.haceFaltaUnaPersona);
    expect(r.json.error).toBe("clave_de_agente");
    expect(String(r.json.message)).toMatch(/agent's key can't list.*supcoflow login.*supcoflow gate/);
    expect(String(r.json.message)).not.toContain("Una clave de agente");
    expect(m.llamadas).toEqual([]);
  });

  it.each([
    [401, { error: "clave_invalida", message: "La clave ya no vale." }, SALIDA.faltaLogin, "clave_invalida", /log in again/],
    [403, { error: "clave_de_agente", message: "Una clave de agente no sirve para esta ruta." }, SALIDA.haceFaltaUnaPersona, "clave_de_agente", /agent's key can't list.*supcoflow login.*supcoflow gate/],
    [404, { error: "proyecto_inexistente", message: "No existe ese proyecto." }, SALIDA.entradaInvalida, "proyecto_inexistente", /doesn't know that project/],
    [500, { error: "boom" }, SALIDA.inesperado, "error_interno", /try again in a few minutes/],
  ])("%s del motor: la frase es de la terminal y UN solo pedido", async (status, cuerpo, codigo, error, frase) => {
    const m = armar({ lista: ok(cuerpo, status) });
    const r = await conectadosListar(m.d, { repo: null });
    expect(r.codigo).toBe(codigo);
    expect(r.json.error).toBe(error);
    expect(String(r.json.message)).toMatch(frase);
    expect(String(r.json.message)).not.toMatch(/La clave|Una clave|No existe/);
    expect(m.llamadas).toHaveLength(1);
  });
});
