// `supcoflow` sin comando: el estado de la cuenta y el próximo paso. Sin sesión o sin red no falla (sale 0).
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Proyecto, Yo } from "../src/api.ts";
import { comandoEstado, type DepsDeEstado } from "../src/comandos/estado.ts";
import { FalloDeLaTerminal, SALIDA } from "../src/contrato.ts";

const CLAVE = `scf_${"a".repeat(16)}_${"b".repeat(64)}`;
const PROY: Proyecto = { id: "proj_a", slug: "a", repo: "Dueno/App", rama: "main", installCommand: "npm ci", testCommand: "npm test" };
const YO: Yo = { via: "api_key", equipo: "tnt_x", usuario: { id: "usr_1", login: "dueno", email: null }, proyecto: null };
const CONFIG = { chat: { habilitado: true }, sitios: ["https://a.example"] };

function deps(o: Partial<DepsDeEstado> & { sinClave?: boolean; llamadas?: string[] } = {}): DepsDeEstado {
  const llamadas = o.llamadas ?? [];
  return {
    api: new URL("http://localhost:3000"),
    guardado: { leerClaveCompleta: async () => (o.sinClave ? { valor: null, completa: true } : { valor: { clave: CLAVE, fuente: "llavero" }, completa: true }) } as never,
    git: async (args: string[]) => (args[0] === "rev-parse" ? { codigo: 0, stdout: "/w/app\n" } : { codigo: 0, stdout: "git@github.com:Dueno/App.git\n" }),
    cwd: "/w/app",
    archivos: { leer: () => null },
    version: "9.9.9",
    quienSoy: async () => { llamadas.push("yo"); return YO; },
    buscarProyecto: async () => { llamadas.push("buscar"); return PROY; },
    leerConfiguracion: async () => { llamadas.push("config"); return CONFIG; },
    ...o,
  } as DepsDeEstado;
}
const SIN_FLAGS = { repo: null };

describe("estado", () => {
  it("con sesión y proyecto: quién sos, repo, proyecto, qué falta y el próximo paso", async () => {
    const r = await comandoEstado(deps(), SIN_FLAGS);
    expect(r.codigo).toBe(SALIDA.ok);
    expect(r.texto).toContain("Session: @dueno in team tnt_x (key in the system keychain).");
    expect(r.texto).toContain("Repo: Dueno/App.");
    expect(r.texto).toContain("Project: proj_a (branch main).");
    expect(r.texto).toContain("Setup: chat on, 1 site(s).");
    expect(r.texto).toContain("Next: supcoflow diagnose");
    expect(r.texto).toContain("`supcoflow --help`");
    expect(r.texto.split("\n").length).toBeLessThanOrEqual(8);
    expect(r.json).toMatchObject({ ok: true, estado: { sesion: { estado: "activa" }, repo: "Dueno/App", proyecto: "proj_a", siguiente_paso: "supcoflow diagnose" } });
  });

  it("sin sesión: lo que se sabe en local y `supcoflow login`, sin llamar al motor", async () => {
    const llamadas: string[] = [];
    const r = await comandoEstado(deps({ sinClave: true, llamadas }), SIN_FLAGS);
    expect(r.codigo).toBe(SALIDA.ok);
    expect(r.texto).toContain("Session: not signed in.");
    expect(r.texto).toContain("Repo: Dueno/App.");
    expect(r.texto).toContain("Next: supcoflow login");
    expect(llamadas).toEqual([]);
  });

  it("sin red: dice que no pudo verificar, sale 0 y pide reintentar", async () => {
    const r = await comandoEstado(deps({ quienSoy: async () => { throw new FalloDeLaTerminal(SALIDA.inesperado, "sin_servicio", "x"); } }), SIN_FLAGS);
    expect(r.codigo).toBe(SALIDA.ok);
    expect(r.texto).toContain("couldn't reach the engine");
    expect(r.texto).toContain("Next: check your connection");
  });

  it("clave vencida: próximo paso login", async () => {
    const r = await comandoEstado(deps({ quienSoy: async () => { throw new FalloDeLaTerminal(SALIDA.faltaLogin, "clave_invalida", "x"); } }), SIN_FLAGS);
    expect(r.codigo).toBe(SALIDA.ok);
    expect(r.texto).toContain("no longer valid");
    expect(r.texto).toContain("Next: supcoflow login");
  });

  it("sin repo en la carpeta: lo dice y pide --repo", async () => {
    const r = await comandoEstado(deps({ git: async () => ({ codigo: 128, stdout: "" }) }), SIN_FLAGS);
    expect(r.codigo).toBe(SALIDA.ok);
    expect(r.texto).toContain("Repo: none. I couldn't find a GitHub repo here");
    expect(r.texto).toContain("--repo owner/repo");
    expect(r.json).toMatchObject({ estado: { repo: null, repo_error: "sin_repo" } });
  });

  it("--repo mal escrito: dice que el valor está mal, no que falta --repo", async () => {
    const r = await comandoEstado(deps(), { repo: "https://github.com/o/r" });
    expect(r.codigo).toBe(SALIDA.ok);
    expect(r.texto).toContain("Repo: none. The value of --repo must be owner/repo");
    expect(r.texto).not.toContain("run it inside a clone");
    expect(r.json).toMatchObject({ estado: { repo: null, repo_error: "repo_invalido" } });
  });

  it("origin con un alias SSH que no se resuelve: deja la guía para atar el clon", async () => {
    const git = async (args: string[]) => (args[0] === "rev-parse" ? { codigo: 0, stdout: "/w/app\n" } : { codigo: 0, stdout: "git@mi-alias:Dueno/App.git\n" });
    const r = await comandoEstado(deps({ git }), SIN_FLAGS);
    expect(r.codigo).toBe(SALIDA.ok);
    expect(r.texto).toContain("mi-alias");
    expect(r.texto).toContain("supcoflow https://github.com/Dueno/App.git`");
  });

  it("sitios cargados y chat apagado: chat on", async () => {
    const r = await comandoEstado(deps({ leerConfiguracion: async () => ({ chat: { habilitado: false }, sitios: ["https://a.example"] }) }), SIN_FLAGS);
    expect(r.texto).toContain("Setup: chat off, 1 site(s).");
    expect(r.texto).toContain("Next: supcoflow chat on\n");
  });

  it("con --repo, el próximo paso repite --repo", async () => {
    const apagado = await comandoEstado(deps({ leerConfiguracion: async () => ({ chat: { habilitado: false }, sitios: ["https://a.example"] }) }), { repo: "Dueno/App" });
    expect(apagado.texto).toContain("Next: supcoflow chat on --repo Dueno/App");
    const prendido = await comandoEstado(deps(), { repo: "Dueno/App" });
    expect(prendido.texto).toContain("Next: supcoflow diagnose --repo Dueno/App");
  });

  it("sin proyecto: repo connect y project create", async () => {
    const r = await comandoEstado(deps({ buscarProyecto: async () => null }), SIN_FLAGS);
    expect(r.texto).toContain("Project: none yet");
    expect(r.texto).toContain("Next: supcoflow repo connect, then supcoflow project create");
  });

  it("proyecto sin sitios: sites add", async () => {
    const r = await comandoEstado(deps({ leerConfiguracion: async () => ({ chat: { habilitado: false }, sitios: [] }) }), SIN_FLAGS);
    expect(r.texto).toContain("Setup: chat off, 0 site(s).");
    expect(r.texto).toContain("Next: supcoflow sites add --site");
  });

  it("el proyecto no se pudo leer: lo dice y no inventa un próximo paso de proyecto", async () => {
    const r = await comandoEstado(deps({ buscarProyecto: async () => { throw new Error("red"); } }), SIN_FLAGS);
    expect(r.codigo).toBe(SALIDA.ok);
    expect(r.texto).toContain("Project: I couldn't read it");
    expect(r.texto).toContain("Next: run `supcoflow` again");
  });

  it("el archivo del clon anota otro proyecto: lo dice como próximo paso", async () => {
    const r = await comandoEstado(deps({ archivos: { leer: () => '{"id":"proj_otro"}' } }), SIN_FLAGS);
    expect(r.texto).toContain("proj_otro");
    expect(r.texto).toContain("Next: The project noted in this clone");
  });

  it("nunca imprime la clave", async () => {
    const r = await comandoEstado(deps(), SIN_FLAGS);
    expect(JSON.stringify(r)).not.toContain(CLAVE);
  });
});

describe("el binario sin comando", () => {
  const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
  const correr = (args: string[]) => {
    const casa = mkdtempSync(join(tmpdir(), "scf-estado-"));
    return execFileSync("node", ["--experimental-transform-types", "--no-warnings", CLI, ...args], {
      encoding: "utf8", cwd: casa, stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: casa, XDG_CONFIG_HOME: join(casa, "cfg"), SUPCOFLOW_SIN_LLAVERO: "1", SUPCOFLOW_API_URL: "http://localhost:9" },
    });
  };
  it("sin sesión: estado corto, no la ayuda entera, y sale 0", () => {
    const salida = correr([]);
    expect(salida).toContain("Session: not signed in.");
    expect(salida).toContain("Next: supcoflow login");
    expect(salida).not.toContain("Exit codes:");
    expect(salida.length).toBeLessThan(800);
  });
  it("--json: una línea con el estado", () => {
    const l = JSON.parse(correr(["--json"]));
    expect(l).toMatchObject({ ok: true, estado: { sesion: { estado: "sin_sesion" }, siguiente_paso: "supcoflow login" } });
  });
  it("--help y help siguen mostrando la ayuda completa", () => {
    expect(correr(["--help"])).toContain("Exit codes:");
    expect(correr(["--dry-run"])).toContain("Exit codes:");
  });
});
