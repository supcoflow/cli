import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chatMarca } from "../src/comandos/configurar.ts";
import { ayuda, comandoDescribir, DESCRIPCION } from "../src/comandos/describir.ts";
import { leerArgumentos } from "../src/argumentos.ts";

describe("describe --json: la carpeta de afuera es condicional", () => {
  it("`diagnose` y `test` no prometen una alternativa: sólo «a suitable folder is available»", () => {
    for (const nombre of ["diagnose", "test"]) {
      const c = DESCRIPCION.comandos.find((x) => x.nombre === nombre)!;
      expect(c.resumen, nombre).toMatch(/a suitable folder is available/);
    }
  });
});

describe("describe --json", () => {
  it("lista los comandos, los siete códigos y las facultades que la clave no tiene", () => {
    const r = comandoDescribir();
    expect(r.codigo).toBe(0);
    expect(r.json.ok).toBe(true);
    const comandos = r.json.comandos as { nombre: string }[];
    expect(comandos.map((c) => c.nombre).slice(0, 7)).toEqual(["login", "logout", "whoami", "describe", "repo connect", "project create", "project show"]);
    expect(comandos).toHaveLength(44);
    expect(Object.keys(r.json.codigos as object)).toEqual(["0", "1", "2", "3", "4", "5", "6"]);
    const facultades = r.json.facultades as { nombre: string; con_api_key: boolean }[];
    const sin = facultades.filter((f) => !f.con_api_key).map((f) => f.nombre);
    expect(sin).toEqual(["console_only", "operator"]);
    expect(facultades.filter((f) => f.con_api_key).map((f) => f.nombre)).toEqual(["read", "configure", "test"]);
  });

  it("describe los comandos del bloque 3 con sus códigos", () => {
    const nombres = DESCRIPCION.comandos.map((c) => c.nombre);
    expect(nombres.slice(0, 7)).toEqual(["login", "logout", "whoami", "describe", "repo connect", "project create", "project show"]);
    expect(DESCRIPCION.comandos.find((c) => c.nombre === "repo connect")!.codigos).toEqual([0, 1, 2, 3, 4, 5]);
    expect(DESCRIPCION.comandos.find((c) => c.nombre === "project create")!.flags.join(" ")).toContain("--install");
  });

  it("describe los trece comandos de configurar, cada uno con flag, ejemplo y códigos", () => {
    const nuevos = [
      "catalog", "config", "chat on", "chat off", "chat brand", "chat logo", "sites add", "sites remove",
      "data set", "policy set", "keys create", "keys list", "keys revoke",
    ];
    for (const n of nuevos) {
      const c = DESCRIPCION.comandos.find((x) => x.nombre === n);
      expect(c, n).toBeDefined();
      expect(c!.flags.length, n).toBeGreaterThan(0);
      expect(c!.ejemplos.length, n).toBeGreaterThan(0);
      expect(c!.codigos.length, n).toBeGreaterThan(0);
    }
    expect(DESCRIPCION.comandos.find((c) => c.nombre === "keys create")!.codigos).toContain(4);
  });

  it("los cuatro comandos de la guía: flags, un ejemplo, y los códigos (el 5 sólo en publicar)", () => {
    const g = (n: string) => DESCRIPCION.comandos.find((x) => x.nombre === n)!;
    for (const n of ["guide check", "guide publish", "guide show", "guide use", "guide versions"]) {
      expect(g(n), n).toBeDefined();
      expect(g(n).flags.length, n).toBeGreaterThan(0);
      expect(g(n).ejemplos, n).toHaveLength(1);
      expect(g(n).codigos, n).toContain(4);
      expect(g(n).codigos.includes(5), n).toBe(n === "guide publish");
    }
    const prender = DESCRIPCION.comandos.find((c) => c.nombre === "chat on")!.resumen;
    expect(prender).toMatch(/current guide/);
    expect(prender).not.toMatch(/Sin skill aprobada/);
    expect(g("guide use").flags.join(" ")).toContain("--source");
    expect(g("guide publish").resumen).toMatch(/directly/);
    expect(g("guide publish").flags.join(" ")).toContain("--from-github");
    expect(g("guide publish").resumen).toMatch(/main branch/);
  });

  it("la guía como carpeta: check y publish dicen la regla de la carpeta, y `guide stale` es el detector sin IA", () => {
    const g = (n: string) => DESCRIPCION.comandos.find((x) => x.nombre === n)!;
    for (const n of ["guide check", "guide publish"]) {
      expect(g(n).resumen, n).toContain(".supcoflow/knowledge/");
      expect(g(n).resumen, n).toMatch(/ONE (guide|version)/);
    }
    expect(g("guide check").resumen).toMatch(/rejected by name, never skipped/);
    expect(g("guide check").resumen).toContain("nombres_repetidos");
    expect(g("guide publish").resumen).toMatch(/fingerprint of the whole set/);
    const s = g("guide stale");
    expect(s.flags.join(" ")).toContain("--base");
    expect(s.flags.join(" ")).toContain("--strict");
    expect(s.codigos).toEqual([0, 1, 3, 4]);
    expect(s.resumen).toMatch(/No AI, no engine call, no sign-in/);
    expect(s.resumen).toMatch(/fetch-depth: 0/);
    for (const tipo of ["mapa_vacio", "mapa_roto", "fuente_sin_archivos", "cambio_cosmetico", "cobertura_quitada", "no_se_pudo_comparar", "fuera_del_mapa"]) expect(s.resumen, tipo).toContain(tipo);
    expect(s.resumen).toMatch(/never says «nothing to warn» when it couldn't look/);
  });

  it("todo comando de configurar declara el 4: sin proyecto en el repo, o una clave de consulta que no escribe", () => {
    const configurar = DESCRIPCION.comandos.filter((c) => !["login", "logout", "whoami", "describe", "repo connect", "project create", "project show", "catalog", "diagnose", "test"].includes(c.nombre));
    // Los 25 de configurar y de los agentes, más los tres de `reports`, los cinco de `gate` (etapa 2c) y `connected list` (etapa 3b).
    expect(configurar).toHaveLength(34);
    for (const c of configurar) expect(c.codigos, c.nombre).toContain(4);
  });

  it("los textos de data set y config no prometen «all AI» ni «no AI» y dicen el límite (AD2: en 1A el acuerdo no cubre a la IA del chat)", () => {
    for (const n of ["data set", "config"]) {
      const c = DESCRIPCION.comandos.find((x) => x.nombre === n)!;
      const t = `${c.resumen} ${c.flags.join(" ")}`;
      expect(t, n).not.toMatch(/all (the )?AI|no AI/i);
      expect(t, n).toMatch(/doesn't cover what the chat's AI sees/);
    }
  });

  it("la facultad read no promete leer casos, issues, runs ni costos: los reportes sí se leen (sin su texto) y lo demás todavía no", () => {
    const read = DESCRIPCION.facultades.find((f) => f.nombre === "read")!;
    expect(read.incluye).not.toMatch(/\bcases, issues, runs, costs\b/);
    expect(read.incluye).toMatch(/reports list, reports show; they carry no report text/);
    expect(read.incluye).toMatch(/There is no command to read issues, runs or costs/);
  });

  it("bloque 6: `widget` e `install record`, con flags, un ejemplo y sus códigos", () => {
    const g = (n: string) => DESCRIPCION.comandos.find((x) => x.nombre === n)!;
    const w = g("widget");
    expect(w).toBeDefined();
    expect(w.ejemplos).toEqual(["supcoflow widget --json"]);
    expect(w.codigos).toEqual([0, 1, 2, 3, 4]);
    expect(w.flags.join(" ")).toContain("--repo");
    expect(`${w.resumen} ${w.flags.join(" ")}`).toMatch(/sin_proyecto/);
    expect(`${w.resumen} ${w.flags.join(" ")}`).toMatch(/respuesta_inesperada/);
    const i = g("install record");
    expect(i).toBeDefined();
    expect(i.ejemplos).toHaveLength(1);
    expect(i.ejemplos[0]).toMatch(/^supcoflow install record --skill \S+/);
    expect(i.codigos).toEqual([0, 1, 2, 3, 4]);
    const flags = i.flags.join(" ");
    for (const f of ["--skill", "--app", "--file", "--shape", "--repo", "--dry-run", "--json"]) expect(flags, f).toContain(f);
    // Todos los errores con nombre, para que el asistente sepa qué hacer con cada uno sin probarlo.
    const texto = `${i.resumen} ${flags}`;
    for (const e of [
      "falta_skill", "skill_invalida", "app_fuera_del_repo", "app_inexistente", "sin_clon",
      "cambios_sin_commit", "archivo_no_versionado", "archivo_invalido", "sin_proyecto", "acuerdo_ilegible",
      "paquete_ilegible", "configuracion_inesperada", "archivo_no_escrito", "sin_cambios", "forma_invalida", "escrito_por_una_terminal_mas_nueva",
    ]) expect(texto, e).toContain(e);
    // T8: la versión 3 del archivo, y la forma «interfaz propia» con sus archivos y su contrato.
    expect(texto).toMatch(/version 3/);
    for (const palabra of ["interfaz_propia", "archivos", "contrato"]) expect(texto, palabra).toContain(palabra);
    // Sólo `install record` nombra --skill, --app y --shape.
    for (const c of DESCRIPCION.comandos.filter((x) => x.nombre !== "install record")) {
      expect(c.flags.join(" "), c.nombre).not.toMatch(/--skill|--app|--shape/);
    }
    // `widget` cuenta el campo nuevo, y dice que no da código para pegar.
    expect(w.resumen).toContain("interfaz_propia");
    expect(w.resumen).toContain("sin_publicar");
    expect(w.resumen).toContain("contrato.version");
    expect(w.resumen).toMatch(/no code to paste/);
  });

  it("tanda 9: los cinco comandos de `agents`, con la clave siempre sin eco y nunca como argumento", () => {
    const g = (n: string) => DESCRIPCION.comandos.find((x) => x.nombre === n)!;
    for (const n of ["agents show", "agents set-key", "agents check", "agents remove", "agents configure"]) {
      const c = g(n);
      expect(c, n).toBeDefined();
      expect(c.flags.join(" "), n).toContain("--agent");
      expect(c.flags.join(" "), n).toContain("--repo");
      expect(c.ejemplos.length, n).toBeGreaterThan(0);
      expect(c.codigos, n).toContain(4);
    }
    const s = g("agents set-key");
    const t = `${s.resumen} ${s.flags.join(" ")}`;
    expect(t).toMatch(/without echo|isn't shown|not shown/i);
    expect(t).toContain("--from-env");
    expect(t).toMatch(/never (as|an) argument|never goes as an argument|never as an argument/i);
    for (const e of ["sin_terminal", "sin_eco", "clave_rechazada", "requiere_dueno", "variable_vacia"]) expect(t, e).toContain(e);
    expect(s.ejemplos.join(" ")).not.toMatch(/vck_|sk-/);
    // La clave es de sólo escritura: `show` la nombra así, y no hay flag que la reciba.
    expect(g("agents show").resumen).toMatch(/never shown|can't be shown/i);
    for (const c of DESCRIPCION.comandos) expect(c.flags.join(" "), c.nombre).not.toMatch(/--(key|api-key|token|secret|value)\b/);
    // El triage agent no se configura por la terminal: el motor no lo deja con la clave.
    expect(g("agents configure").resumen).toMatch(/triage agent/);
    expect(g("agents configure").resumen).toMatch(/Agents tab/);
    // Decisión del dueño (2026-11-01): los topes de mensajes y la aprobación del modelo del triage agent se hacen en la pestaña Agents, no desde la terminal.
    const conf = g("agents configure").resumen;
    expect(conf).toMatch(/message caps/);
    expect(conf).toMatch(/Agents tab/);
    expect(conf).not.toMatch(/yet/);
    expect(g("agents check").resumen).toMatch(/exits? 0 if the account is ready, and 4/i);
    // Sólo `agents` nombra --agent, --provider, --option y --data-retention; --from-env es también de `gate` (la clave del agente).
    for (const c of DESCRIPCION.comandos.filter((x) => !x.nombre.startsWith("agents "))) {
      expect(c.flags.join(" "), c.nombre).not.toMatch(/--(agent|provider|option|data-retention)\b/);
      if (!c.nombre.startsWith("gate ")) expect(c.flags.join(" "), c.nombre).not.toMatch(/--from-env\b/);
    }
    // El diagnóstico cuenta la cuenta del chat y muestra la del triage agent.
    const dg = g("diagnose");
    expect(`${dg.resumen} ${dg.flags.join(" ")}`).toMatch(/AI account/);
  });

  it("project create ya no pide el comando de test: el flag queda y dice que no se usa hoy", () => {
    const c = (comandoDescribir().json as { comandos: { nombre: string; flags: string[]; ejemplos: string[] }[] }).comandos.find((x) => x.nombre === "project create")!;
    expect(c.flags.find((f) => f.startsWith("--test"))).toMatch(/not used today/);
    expect(c.flags.find((f) => f.startsWith("--install"))).toBeDefined();
    expect(c.ejemplos.join(" ")).not.toContain("--test");
  });
  it("la versión es la del package.json, y es la 0.12.1", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    expect(DESCRIPCION.version).toBe(pkg.version);
    expect(pkg.version).toBe("0.12.1");
    // api.ts la manda en el user-agent: a mano, tiene que ser la misma.
    expect(readFileSync(new URL("../src/api.ts", import.meta.url), "utf8")).toContain(`const VERSION = "${pkg.version}";`);
  });

  it("R1, bloque 7: `diagnose` y `test` con sus flags, ejemplos y códigos; los de los bloques 2 a 6 siguen", () => {
    const g = (n: string) => DESCRIPCION.comandos.find((x) => x.nombre === n)!;
    const dg = g("diagnose");
    expect(dg).toBeDefined();
    expect(dg.codigos).toEqual([0, 1, 2, 3, 4]);
    expect(dg.ejemplos).toContain("supcoflow diagnose --json");
    expect(dg.resumen).toMatch(/N of 7/);
    expect(dg.resumen).toMatch(/N of 8/);
    expect(dg.resumen).toMatch(/interface/);
    expect(dg.resumen).toMatch(/doesn't stop a test/);
    expect(`${dg.resumen} ${dg.flags.join(" ")}`).toContain("aviso");
    expect(dg.resumen).toMatch(/major/);
    const pr = g("test");
    expect(pr).toBeDefined();
    const flags = pr.flags.join(" ");
    for (const f of ["--authorize-spend", "--ceiling", "--expect-policy", "--wait", "--test-id", "--message", "--dry-run", "--repo", "--full", "--json"]) expect(flags, f).toContain(f);
    expect(pr.codigos).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(pr.ejemplos).toEqual(expect.arrayContaining(["supcoflow test --json", "supcoflow test --authorize-spend --ceiling 2 --expect-policy investigate --json", "supcoflow test --wait --json"]));
    // Lo que gasta se dice: sin el flag no se manda nada, y el techo lo pone el motor.
    expect(`${pr.resumen} ${flags}`).toMatch(/spends/);
    for (const e of ["intento_pendiente", "prueba_en_curso", "tope_mensual", "falta_autorizacion", "techo_distinto", "politica_distinta"]) expect(`${pr.resumen} ${flags}`, e).toContain(e);
    for (const n of ["login", "repo connect", "project create", "chat on", "guide publish", "widget", "install record"]) expect(g(n), n).toBeDefined();
    // Sólo `test` nombra --expect-policy, --message y --test-id; --authorize-spend y --ceiling son también de `reports investigate`.
    for (const c of DESCRIPCION.comandos.filter((x) => x.nombre !== "test")) {
      expect(c.flags.join(" "), c.nombre).not.toMatch(/--expect-policy|--message|--test-id/);
      if (c.nombre !== "reports investigate") expect(c.flags.join(" "), c.nombre).not.toMatch(/--authorize-spend|--ceiling/);
    }
  });

  it("cabe en una línea de JSON", () => {
    expect(JSON.stringify(comandoDescribir().json)).not.toContain("\n");
  });
});

describe("la ayuda", () => {
  it("trae ejemplos, armados desde la descripción", () => {
    const t = ayuda(null);
    expect(t).toContain("Examples");
    expect(t).toContain("supcoflow login --start --json");
    for (const c of DESCRIPCION.comandos) expect(t).toContain(c.nombre);
  });

  it("la de un comando trae sus flags y sus ejemplos", () => {
    const t = ayuda("login");
    expect(t).toContain("--wait");
    expect(t).toContain("supcoflow login --wait --json");
  });

  it("la de `repo connect` trae sus dos pasos", () => {
    const t = ayuda("repo connect");
    expect(t).toContain("supcoflow repo connect --start --json");
    expect(t).toContain("supcoflow repo connect --wait --json");
    expect(t).not.toContain("supcoflow login --start");
  });
});

describe("T3.1: ni un nombre castellano en describe (los alias no salen)", () => {
  it("ningún comando, flag, facultad, ejemplo ni código lleva un nombre viejo", async () => {
    const { COMANDOS_VIEJOS, FLAGS_VIEJOS } = await import("../src/alias.ts");
    const todo = JSON.stringify(comandoDescribir().json);
    for (const viejo of Object.keys(COMANDOS_VIEJOS)) expect(todo, viejo).not.toContain(`"${viejo}"`);
    for (const viejo of Object.keys(FLAGS_VIEJOS)) expect(todo, `--${viejo}`).not.toMatch(new RegExp(`--${viejo}(?![a-z-])`));
    for (const c of DESCRIPCION.comandos) for (const e of c.ejemplos) for (const viejo of Object.keys(COMANDOS_VIEJOS)) expect(e, e).not.toContain(`supcoflow ${viejo}`);
    expect(todo).not.toMatch(/[¿¡ñáéíóú]/);
  });
  it("cada comando que describe se resuelve en el despacho (los nombres de describe son los que lee el parser)", async () => {
    const { leerArgumentos } = await import("../src/argumentos.ts");
    for (const c of DESCRIPCION.comandos) expect(leerArgumentos(c.nombre.split(" ")).comando, c.nombre).toBe(c.nombre);
  });
  it("describe --json se escribe en una sola línea con la versión 0.12.1", () => {
    expect(comandoDescribir().json).toMatchObject({ ok: true, version: "0.12.1" });
  });
});

// ─── Revisión 1, hallazgo 2: los ejemplos publicados se ejecutan, y sus claves son las que acepta la API ───
describe("los ejemplos publicados sirven", () => {
  // Las claves de `tema` que acepta el motor (`TemaSchema`, estricto): cualquier otra es 400 invalid_body.
  const CLAVES_DEL_TEMA = ["acento", "fondo", "texto", "textoSuave", "radio", "fuente"];
  const troceo = (e: string) => [...e.replace(/^supcoflow /, "").matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!);

  it("`chat brand`: el ejemplo de describe, de la ayuda y del README manda sólo claves de tema que la API admite", async () => {
    const ejemplo = DESCRIPCION.comandos.find((c) => c.nombre === "chat brand")!.ejemplos[0]!;
    const { comando, flags } = leerArgumentos(troceo(ejemplo));
    expect(comando).toBe("chat brand");
    let enviado: Record<string, unknown> = {};
    const d = {
      api: new URL("http://localhost:3000"),
      guardado: { leerClaveCompleta: async () => ({ valor: { clave: `scf_${"a".repeat(16)}_${"b".repeat(64)}`, fuente: "llavero" }, completa: true }) } as never,
      git: async (a: string[]) => (a[0] === "rev-parse" ? { codigo: 0, stdout: "/w/r\n" } : { codigo: 0, stdout: "git@github.com:d/r.git\n" }),
      cwd: "/w/r",
      buscarProyecto: async () => ({ id: "proj_r-1", slug: "r", repo: "d/r", rama: "main", installCommand: "x", testCommand: "y" }),
      leerConfiguracion: async () => ({ marca: null }),
      configurar: async (_a: URL, _c: string, _r: string, cuerpo: unknown) => { enviado = cuerpo as Record<string, unknown>; return { status: 200, cuerpo: { marca: cuerpo } } as never; },
      subirLogo: async () => ({}) as never, leerArchivoChico: () => ({ error: "x" }), avisar: () => {},
    };
    const r = await chatMarca(d, flags);
    expect(r.codigo).toBe(0);
    const claves = Object.keys((enviado.tema ?? {}) as object);
    expect(claves.length).toBeGreaterThan(0);
    for (const k of claves) expect(CLAVES_DEL_TEMA, `la clave de tema «${k}» del ejemplo`).toContain(k);
    // Lo mismo, textual, en el README y en el aviso de formato del comando.
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
    for (const [donde, texto] of [["README", readme], ["ayuda", ayuda("chat brand")]] as const) {
      for (const m of texto.matchAll(/--theme (?!key=)(\w+)=/g)) expect(CLAVES_DEL_TEMA, `${donde}: --theme ${m[1]}`).toContain(m[1]);
    }
    const mal = await chatMarca(d, { ...flags, theme: ["sin-igual"] });
    for (const m of mal.texto.matchAll(/\(for example (\w+)=/g)) expect(CLAVES_DEL_TEMA).toContain(m[1]);
  });

  it("revisión 1, hallazgo 3: todo comando que actúa sobre el proyecto del repo declara la salida 4 (contexto_incoherente)", () => {
    for (const n of ["project create", "project show", "config", "chat on", "chat off", "chat brand", "chat logo", "sites add", "sites remove", "data set", "policy set",
      "keys create", "keys list", "keys revoke", "guide check", "guide publish", "guide show", "guide use", "guide versions", "widget", "install record", "diagnose", "test"]) {
      expect(DESCRIPCION.comandos.find((c) => c.nombre === n)!.codigos, n).toContain(4);
    }
    expect(DESCRIPCION.comandos.find((c) => c.nombre === "project show")!.resumen).toMatch(/BEFORE `repo connect`/);
  });
});

describe("el alias de SSH en el contrato (revisión 2): se lee como texto y nunca se ejecuta", () => {
  it("project show dice que ~/.ssh/config se lee como texto, que nada se corre, que Match se ignora y la prioridad", () => {
    const t = DESCRIPCION.comandos.find((c) => c.nombre === "project show")!.resumen;
    expect(t).toContain("read as plain text");
    expect(t).toContain("`ssh` and anything else is never run");
    expect(t).toContain("`Match` blocks are ignored");
    expect(t).toContain("Origin wins over `supcoflow`");
    expect(t).not.toMatch(/ssh -G/);
  });
  it("el README dice lo mismo y no promete `ssh -G`", () => {
    const r = readFileSync(new URL("../README.md", import.meta.url), "utf8");
    expect(r).toContain("**as plain text**");
    expect(r).toContain("**never runs `ssh`**");
    expect(r).not.toMatch(/ssh -G/);
  });
});

describe("R13: `describe <comando>` describe sólo ese comando", () => {
  const json = (sobre: string) => comandoDescribir(sobre).json as { ok: boolean; version: string; comando: { nombre: string; flags: string[] }; codigos: Record<string, string>; flags_globales: string[] };

  it("un comando de una palabra y uno de dos: su bloque, sus códigos y nada de los demás", () => {
    const dg = json("diagnose");
    expect(dg).toMatchObject({ ok: true, version: DESCRIPCION.version, comando: { nombre: "diagnose" } });
    expect(Object.keys(dg.codigos)).toEqual(["0", "1", "2", "3", "4"]);
    expect(dg).not.toHaveProperty("comandos");
    expect(dg).not.toHaveProperty("facultades");
    expect(json("repo connect").comando.nombre).toBe("repo connect");
    expect(comandoDescribir("test").texto).toMatch(/^Usage: supcoflow test \[flags\]/);
  });

  it("es mucho más corto que el contrato entero", () => {
    const entero = JSON.stringify(comandoDescribir().json).length;
    for (const c of DESCRIPCION.comandos) expect(JSON.stringify(comandoDescribir(c.nombre).json).length, c.nombre).toBeLessThan(entero / 3);
  });

  it("el nombre viejo en castellano llega al mismo comando; `describe` sin argumento sigue siendo el contrato entero", () => {
    expect(json("diagnosticar").comando.nombre).toBe("diagnose");
    expect(comandoDescribir().json).toMatchObject({ ok: true, version: DESCRIPCION.version, comandos: expect.any(Array), facultades: expect.any(Array) });
  });

  it("un comando que no existe sale 3 comando_desconocido y lista los que hay", () => {
    try {
      comandoDescribir("nada");
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({ codigo: 3, error: "comando_desconocido", message: expect.stringContaining("diagnose") });
    }
  });

  it("`diagnose` documenta --full y el JSON corto", () => {
    const dg = json("diagnose").comando.flags.join(" ");
    expect(dg).toMatch(/--full/);
    expect(dg).toMatch(/faltan/);
    expect(dg).toMatch(/siguiente/);
    expect(dg).toMatch(/detalle/);
  });

  it("`describe` declara el 3 con el que sale para un comando que no existe", () => {
    expect(Object.keys(json("describe").codigos)).toEqual(["0", "3"]);
  });
});

describe("Sol R3: el error de `describe <comando>` desconocido no trae marcadores", () => {
  it("manda a `supcoflow describe --json`, sin <command>", () => {
    try {
      comandoDescribir("nada");
      expect.unreachable();
    } catch (e) {
      const m = (e as Error).message;
      expect(m).toContain("`supcoflow describe --json`");
      expect(m).not.toMatch(/<[a-z-]+>/);
    }
  });
});
