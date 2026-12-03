// `supcoflow connected list` (etapa 3b), de punta a punta: el binario COMPILADO (a un directorio propio) contra un servidor HTTP falso que contesta con la forma de
// `GET /api/proyectos/{id}/agentes-conectados` (supcoflow/supcoflow#221). Sin terminal, sin llavero, sin producción. Lo que se clava: el pedido que sale (método, ruta,
// cabecera, sin cuerpo), que sólo se LISTA (ningún pedido que escriba), que un 403 de clave de agente y un proyecto inexistente se dicen claro con UN solo pedido, y que nada
// de lo que el motor no debería mandar (una clave, un secreto) sale por stdout ni por stderr aunque lo mande.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AGENTES_CONECTADOS, CLAVE_DE_AGENTE, CLAVE_DE_PERSONA, PEDAZOS_DE_LA_CLAVE, PROYECTO } from "./puerta-fixtures.ts";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const CLAVE_DE_CONSULTA = `scf_${"c".repeat(16)}_${"d".repeat(64)}`;
const SECRETO_DE_FIRMA = "whsec_ejemplo-que-el-motor-jamas-manda-0123456789";

type Visto = { metodo: string; ruta: string; consulta: string; cabeceras: Record<string, string | string[] | undefined>; cuerpo: string };
type Corrida = { codigo: number | null; stdout: string; stderr: string };

let servidor: Server;
let api: string;
let tmp: string;
let cli: string;
let repo: string;
let vistos: Visto[] = [];
// Lo que el motor falso devuelve para la lista (un test lo cambia para probar que un campo de más no sale).
let lista: unknown = AGENTES_CONECTADOS;

const json = (res: import("node:http").ServerResponse, status: number, cuerpo: unknown) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(cuerpo));
};

beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), "supcoflow-conectados-"));
  cli = join(tmp, "dist", "cli.js");
  execFileSync("npx", ["tsc", "-p", "tsconfig.json", "--outDir", join(tmp, "dist")], { cwd: RAIZ, stdio: "ignore" });
  repo = join(tmp, "repo");
  mkdirSync(repo);
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/d/r.git"], { cwd: repo });

  servidor = createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (c) => (cuerpo += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://x");
      const metodo = req.method ?? "GET";
      vistos.push({ metodo, ruta: url.pathname, consulta: url.search, cabeceras: req.headers, cuerpo });
      const bearer = (req.headers.authorization ?? "").replace(/^Bearer /, "");
      if (bearer !== CLAVE_DE_PERSONA && bearer !== CLAVE_DE_CONSULTA && bearer !== CLAVE_DE_AGENTE) return json(res, 401, { error: "clave_invalida", message: "La clave ya no vale." });
      if (bearer === CLAVE_DE_AGENTE) return json(res, 403, { error: "clave_de_agente", message: "Una clave de agente no sirve para esta ruta." });
      if (url.pathname === "/api/proyectos" && url.searchParams.get("repo") === "d/r") return json(res, 200, { proyecto: PROYECTO });
      // Un proyecto que la búsqueda conoce pero cuya lista el motor ya no encuentra (se borró en el medio).
      if (url.pathname === "/api/proyectos" && url.searchParams.get("repo") === "d/gone") return json(res, 200, { proyecto: { ...PROYECTO, id: "proj_borrado", repo: "d/gone" } });
      // Un repo sin proyecto: el motor contesta 200 con `proyecto: null`.
      if (url.pathname === "/api/proyectos") return json(res, 200, { proyecto: null });
      if (metodo === "GET" && url.pathname === "/api/proyectos/proj_ejemplo/agentes-conectados") return json(res, 200, lista);
      if (url.pathname.endsWith("/agentes-conectados")) return json(res, 404, { error: "proyecto_inexistente", message: "No existe ese proyecto." });
      return json(res, 404, { error: "no_existe" });
    });
  });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  api = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
}, 180_000);

afterAll(async () => {
  await new Promise<void>((r) => servidor.close(() => r()));
  rmSync(tmp, { recursive: true, force: true });
});

beforeEach(() => {
  vistos = [];
  lista = AGENTES_CONECTADOS;
});

function correr(args: string[], env: Record<string, string> = {}): Promise<Corrida> {
  return new Promise((resolve) => {
    const hijo = spawn(process.execPath, [cli, ...args], {
      cwd: repo, stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: tmp, XDG_CONFIG_HOME: join(tmp, "config"), SUPCOFLOW_API_URL: api, SUPCOFLOW_SIN_LLAVERO: "1", SUPCOFLOW_NO_BROWSER: "1", ...env },
    });
    let stdout = "";
    let stderr = "";
    hijo.stdout.on("data", (b) => (stdout += b));
    hijo.stderr.on("data", (b) => (stderr += b));
    const t = setTimeout(() => hijo.kill("SIGKILL"), 30_000);
    hijo.on("close", (codigo) => { clearTimeout(t); resolve({ codigo, stdout, stderr }); });
  });
}

const con = (clave: string, args: string[]) => correr(args, { SUPCOFLOW_TOKEN: clave });
const ultima = (c: Corrida) => JSON.parse(c.stdout.trim().split("\n").at(-1)!) as Record<string, unknown>;
const rutas = () => vistos.map((v) => `${v.metodo} ${v.ruta}`);

describe("connected list: de punta a punta", () => {
  it("GET /api/proyectos/{id}/agentes-conectados con la clave de la persona, sin cuerpo; JSON con la lista blanca", async () => {
    const c = await con(CLAVE_DE_PERSONA, ["connected", "list", "--json"]);
    expect(c.codigo).toBe(0);
    expect(rutas()).toEqual(["GET /api/proyectos", "GET /api/proyectos/proj_ejemplo/agentes-conectados"]);
    expect(vistos[1]!.cabeceras.authorization).toBe(`Bearer ${CLAVE_DE_PERSONA}`);
    expect(vistos[1]!.consulta).toBe("");
    expect(vistos[1]!.cuerpo).toBe("");
    const j = ultima(c);
    expect(j).toMatchObject({ ok: true, proyecto: "proj_ejemplo", repo: "d/r", total: 3, activos: 2 });
    const agentes = j.agentes as Record<string, unknown>[];
    expect(agentes.map((a) => a.id)).toEqual(["agc_inv_ejemplo", "agc_chat_ejemplo", "agc_inv_viejo"]);
    expect(agentes[0]).toEqual(AGENTES_CONECTADOS.agentes[0]);
    expect(agentes[2]).toMatchObject({ estado: "retirado", conectado_por: "usr_0123456789abcdef", claves_activas: 0 });
  });

  it("el texto sale en inglés y dice que crear y revocar son de la consola", async () => {
    const c = await con(CLAVE_DE_PERSONA, ["connected", "list"]);
    expect(c.codigo).toBe(0);
    expect(c.stdout).toContain("Connected agents of d/r: 3 in total, 2 active.");
    expect(c.stdout).toContain("notices go to agente.ejemplo.dev");
    expect(c.stdout).toMatch(/created, shown once and revoked in the console/);
  });

  it("una clave de consulta (sólo lectura) también lista", async () => {
    const c = await con(CLAVE_DE_CONSULTA, ["connected", "list", "--json"]);
    expect(c.codigo).toBe(0);
    expect(vistos[1]!.cabeceras.authorization).toBe(`Bearer ${CLAVE_DE_CONSULTA}`);
  });

  it("sólo lista: ningún pedido que escriba, y no hay subcomandos de crear, revocar ni rotar", async () => {
    await con(CLAVE_DE_PERSONA, ["connected", "list"]);
    expect(vistos.every((v) => v.metodo === "GET")).toBe(true);
    vistos = [];
    for (const sub of ["create", "revoke", "rotate"]) {
      const c = await con(CLAVE_DE_PERSONA, ["connected", sub, "--json"]);
      expect(c.codigo, sub).toBe(3);
    }
    expect(vistos).toEqual([]);
  });

  it("la clave de UN AGENTE no lista: 403 clave_de_agente → exit 4 con la frase de la terminal, UN solo pedido, sin probar otra credencial y sin repetir la clave", async () => {
    const c = await con(CLAVE_DE_AGENTE, ["connected", "list", "--json"]);
    expect(c.codigo).toBe(4);
    expect(ultima(c)).toMatchObject({ ok: false, error: "clave_de_agente" });
    expect(String(ultima(c).message)).toMatch(/agent's key can't list.*supcoflow login.*supcoflow gate/);
    expect(String(ultima(c).message)).not.toContain("Una clave de agente no sirve");
    expect(rutas()).toEqual(["GET /api/proyectos"]);
    const todo = `${c.stdout}\n${c.stderr}`;
    for (const trozo of PEDAZOS_DE_LA_CLAVE) expect(todo).not.toContain(trozo);
  });

  it("una clave que ya no vale: 401 → exit 2 y dice que se vuelva a entrar", async () => {
    const c = await con(`scf_${"e".repeat(16)}_${"f".repeat(64)}`, ["connected", "list", "--json"]);
    expect(c.codigo).toBe(2);
    expect(ultima(c).error).toBe("clave_invalida");
  });

  it("un proyecto que el motor no conoce (la lista da 404): exit 3 proyecto_inexistente con frase de la terminal; un repo sin proyecto: 4 sin_proyecto y no pide la lista", async () => {
    const c = await con(CLAVE_DE_PERSONA, ["connected", "list", "--repo", "d/gone", "--json"]);
    expect(c.codigo).toBe(3);
    expect(ultima(c).error).toBe("proyecto_inexistente");
    expect(String(ultima(c).message)).toMatch(/doesn't know that project/);
    expect(String(ultima(c).message)).not.toContain("No existe ese proyecto");
    vistos = [];
    const sin = await con(CLAVE_DE_PERSONA, ["connected", "list", "--repo", "x/y", "--json"]);
    expect(sin.codigo).toBe(4);
    expect(ultima(sin).error).toBe("sin_proyecto");
    expect(vistos.some((v) => v.ruta.endsWith("/agentes-conectados"))).toBe(false);
  });

  it("si el motor mandara un secreto o una clave de más, no sale por stdout ni por stderr", async () => {
    lista = { agentes: [{ ...AGENTES_CONECTADOS.agentes[0]!, clave: CLAVE_DE_AGENTE, secreto_de_firma: SECRETO_DE_FIRMA, aviso_url: "https://agente.ejemplo.dev/aviso?token=zzz" }] };
    for (const args of [["connected", "list", "--json"], ["connected", "list"]]) {
      const c = await con(CLAVE_DE_PERSONA, args);
      expect(c.codigo).toBe(0);
      const todo = `${c.stdout}\n${c.stderr}`;
      for (const trozo of [...PEDAZOS_DE_LA_CLAVE, SECRETO_DE_FIRMA, "token=zzz", "/aviso"]) expect(todo, trozo).not.toContain(trozo);
    }
  });

  it("describe --json lista `connected list` y `agents` sigue siendo la cuenta de IA", async () => {
    const d = ultima(await correr(["describe", "--json"]));
    const comando = (d.comandos as { nombre: string; codigos: number[]; flags: string[] }[]).find((c) => c.nombre === "connected list")!;
    expect(comando.codigos).toContain(4);
    expect(comando.flags.join(" ")).toContain("--repo");
    const un = ultima(await correr(["describe", "connected", "list", "--json"]));
    expect((un.comando as { nombre: string }).nombre).toBe("connected list");
    const c = await correr(["agents", "show", "--agent", "bot", "--json"], { SUPCOFLOW_TOKEN: CLAVE_DE_PERSONA });
    expect(ultima(c).error).toBe("agente_invalido");
  });
});
