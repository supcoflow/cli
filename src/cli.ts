#!/usr/bin/env node
// El binario `supcoflow`: lee los argumentos, arma el entorno real y despacha. Todo va dentro de un
// solo try/catch: cualquier cosa que se escape (un archivo de credenciales ilegible, un llavero roto)
// sale como un 1 limpio, en una línea si se pidió --json, sin traza y con los secretos tapados.
import { revocarPropia } from "./api.ts";
import { leerArgumentos } from "./argumentos.ts";
import { pareceUnaClave } from "./clave-sin-eco.ts";
import { agentesConfigurar, agentesPonerClave, agentesQuitar, agentesValidar, agentesVer } from "./comandos/agentes.ts";
import { clavesCrear, clavesListar, clavesRevocar } from "./comandos/claves.ts";
import { chatLogo, chatMarca, chatPrenderApagar, comandoConfiguracion, sitios } from "./comandos/configurar.ts";
import { guiaPublicar, guiaRevisar, guiaUsar, guiaVer, guiaVersiones } from "./comandos/guia.ts";
import { guiaStale } from "./comandos/guia-stale.ts";
import { instalacionAnotar } from "./comandos/instalacion.ts";
import { comandoCatalogo, datosFijar, politicaFijar } from "./comandos/datos-y-politica.ts";
import { comandoEstado } from "./comandos/estado.ts";
import { ayuda, comandoDescribir, DESCRIPCION } from "./comandos/describir.ts";
import { loginInteractivo, loginStart, loginWait } from "./comandos/login.ts";
import { comandoLogout } from "./comandos/logout.ts";
import { diagnosticar, probar } from "./comandos/probar.ts";
import { proyectoCrear, proyectoVer } from "./comandos/proyecto.ts";
import { puertaEntregar, puertaEstado, puertaFallo, puertaLeer, puertaPase } from "./comandos/puerta.ts";
import { comandoQuienSoy } from "./comandos/quien-soy.ts";
import { conectadosListar } from "./comandos/conectados.ts";
import { reportesInvestigar, reportesListar, reportesVer } from "./comandos/reportes.ts";
import { repoConectarInteractivo, repoConectarStart, repoConectarWait } from "./comandos/repo-conectar.ts";
import { widget } from "./comandos/widget.ts";
import { emitir, FalloDeLaTerminal, resultadoDeFallo, SALIDA, type Resultado } from "./contrato.ts";
import { entornoReal } from "./entorno.ts";
import { archivosDeMas, flagQueNoAplica } from "./flags-por-comando.ts";

const COMANDOS = new Set(DESCRIPCION.comandos.map((c) => c.nombre));

const invalida = (error: string, message: string) => new FalloDeLaTerminal(SALIDA.entradaInvalida, error, message);
// Los nombres que la terminal tenía antes de la 0.8.0 siguen valiendo (`src/alias.ts`), pero no salen en `describe`.

async function correr(argv: string[]): Promise<{ r: Resultado; json: boolean }> {
  // Si los argumentos no se pueden leer no se sabe qué flags hay: se mira `--json` a mano para que
  // el error salga en el formato que pidió quien llama.
  let json = argv.includes("--json");
  try {
    const { comando, flags, viejos } = leerArgumentos(argv);
    json = flags.json;

    if (comando !== null && !COMANDOS.has(comando)) {
      // Alguien pudo escribir la clave en lugar del comando: lo que parece una clave no se repite.
      throw invalida("comando_desconocido", pareceUnaClave(comando) ? "Unknown command. Try `supcoflow --help`." : `Unknown command «${comando}». Try \`supcoflow --help\`.`);
    }
    const ayudaCompleta = (): { r: Resultado; json: boolean } => {
      const texto = ayuda(comando);
      return { r: { codigo: SALIDA.ok, json: { ok: true, ayuda: texto }, texto }, json };
    };
    if (flags.help) return ayudaCompleta();
    const presentes: Record<string, boolean> = {
      start: flags.start, wait: flags.wait, noBrowser: flags.noBrowser, full: flags.full, repo: flags.repo !== null, install: flags.install !== null, test: flags.test !== null,
      site: flags.site !== null, title: flags.title !== null, greeting: flags.greeting !== null, theme: flags.theme.length > 0,
      file: flags.file !== null, allow: flags.allow !== null, mode: flags.mode !== null,
      name: flags.name !== null, saveTo: flags.saveTo !== null, id: flags.id !== null, source: flags.source !== null, fromGithub: flags.fromGithub, base: flags.base !== null, strict: flags.strict,
      skill: flags.skill !== null, app: flags.app !== null, shape: flags.shape !== null,
      authorizeSpend: flags.authorizeSpend, message: flags.message !== null, testId: flags.testId !== null,
      ceiling: flags.ceiling !== null, expectPolicy: flags.expectPolicy !== null,
      agent: flags.agent !== null, fromEnv: flags.fromEnv !== null, provider: flags.provider !== null, option: flags.option !== null,
      dataRetention: flags.dataRetention !== null,
      filter: flags.filter !== null, page: flags.page !== null, perPage: flags.perPage !== null,
    };
    // `supcoflow` solo: el estado de la cuenta y el próximo paso. Con cualquier otro flag que `--json` o `--repo`, sigue la ayuda de siempre.
    if (comando === null) {
      const otros = Object.keys(presentes).some((k) => k !== "repo" && presentes[k]) || flags.dryRun || flags.sobre !== null || flags.files.length > 0;
      if (otros) return ayudaCompleta();
      const e = entornoReal();
      return { r: await comandoEstado({ ...e.proyecto, version: DESCRIPCION.version, leerConfiguracion: e.configurar.leerConfiguracion }, flags), json };
    }
    const noAplica = flagQueNoAplica(comando, Object.keys(presentes).filter((k) => presentes[k]));
    if (noAplica !== null) throw invalida("flag_no_aplica", noAplica);
    const deMas = archivosDeMas(comando, flags.files.length);
    if (deMas !== null) throw invalida("argumentos_invalidos", deMas);
    if (flags.start && flags.wait) {
      throw invalida("flags_incompatibles", "--start and --wait go separately: first one and then the other.");
    }
    if (comando === "describe") return { r: comandoDescribir(flags.sobre), json };

    if (comando === "login") {
      // ANTES de armar el entorno: no hay cómo simular un canje sin consumirlo, y este error no
      // puede depender de leer nada guardado ni de llamar al motor.
      if (flags.wait && flags.dryRun) {
        throw invalida("dry_run_no_soportado", "`login --wait` has no --dry-run: polling consumes the code. Try `supcoflow login --start --dry-run`.");
      }
    }

    const e = entornoReal();
    // `--no-browser` (y SUPCOFLOW_NO_BROWSER=1, que lee el abridor): la URL y el código se muestran como siempre.
    const abrirNavegador = flags.noBrowser ? undefined : e.abrirNavegador;
    switch (comando) {
      case "login":
        if (flags.start) return { r: await loginStart({ ...e.login, abrirNavegador }, flags), json };
        if (flags.wait) return { r: await loginWait(e.login), json };
        // Sin TTY, `login --dry-run` igual tiene algo que decir: lo que haría el primer paso.
        if (flags.dryRun) return { r: await loginStart(e.login, { dryRun: true }), json };
        return { r: await loginInteractivo({ ...e.login, abrirNavegador, esTty: e.esTty, mostrar: e.mostrar }, flags), json };
      case "logout":
        return {
          r: await comandoLogout({
            api: e.api, guardado: e.guardado, ahora: e.login.ahora, avisar: e.avisar,
            revocarPropia: (a, clave, plazoMs) => revocarPropia(a, clave, fetch, plazoMs),
          }, flags),
          json,
        };
      case "whoami":
        return { r: await comandoQuienSoy({ api: e.api, guardado: e.guardado, quienSoy: e.quienSoy, avisar: e.avisar }), json };
      case "repo connect":
        if (flags.start) return { r: await repoConectarStart({ ...e.conexion, abrirNavegador }, flags), json };
        // `--wait` sólo lee (un GET por tramo): con --dry-run haría lo mismo, así que no se rechaza.
        if (flags.wait) return { r: await repoConectarWait(e.conexion, flags), json };
        // Como `login`: sin TTY, --dry-run igual dice lo que haría el primer paso, sin tocar el motor.
        if (flags.dryRun) return { r: await repoConectarStart(e.conexion, { repo: flags.repo, dryRun: true }), json };
        return { r: await repoConectarInteractivo({ ...e.conexion, abrirNavegador, esTty: e.esTty, mostrar: e.mostrar }, flags), json };
      case "project create":
        return { r: await proyectoCrear(e.proyecto, flags), json };
      case "project show":
        return { r: await proyectoVer(e.proyecto, flags), json };
      case "catalog":
        return { r: await comandoCatalogo(e.configurar), json };
      case "config":
        return { r: await comandoConfiguracion(e.configurar, flags), json };
      case "chat on":
        return { r: await chatPrenderApagar(e.configurar, flags, true), json };
      case "chat off":
        return { r: await chatPrenderApagar(e.configurar, flags, false), json };
      case "chat brand":
        return { r: await chatMarca(e.configurar, flags), json };
      case "chat logo":
        return { r: await chatLogo(e.configurar, flags), json };
      case "sites add":
        return { r: await sitios(e.configurar, flags, "agregar"), json };
      case "sites remove":
        return { r: await sitios(e.configurar, flags, "quitar"), json };
      case "data set":
        return { r: await datosFijar(e.configurar, flags), json };
      case "policy set":
        return { r: await politicaFijar(e.configurar, flags), json };
      case "keys create":
        return { r: await clavesCrear(e.claves, flags), json };
      case "keys list":
        return { r: await clavesListar(e.claves, flags), json };
      case "keys revoke":
        return { r: await clavesRevocar(e.claves, flags), json };
      case "guide check":
        return { r: await guiaRevisar(e.guia, flags), json };
      case "guide publish":
        return { r: await guiaPublicar(e.guia, flags), json };
      case "guide show":
        return { r: await guiaVer(e.guia, flags), json };
      case "guide use":
        return { r: await guiaUsar(e.guia, flags), json };
      case "guide versions":
        return { r: await guiaVersiones(e.guia, flags), json };
      case "guide stale":
        return { r: await guiaStale(e.stale, flags), json };
      case "agents show":
        return { r: await agentesVer(e.agentes, flags), json };
      case "agents set-key":
        return { r: await agentesPonerClave(e.agentes, flags), json };
      case "agents check":
        return { r: await agentesValidar(e.agentes, flags), json };
      case "agents remove":
        return { r: await agentesQuitar(e.agentes, flags), json };
      case "agents configure":
        return { r: await agentesConfigurar(e.agentes, flags), json };
      case "reports list":
        return { r: await reportesListar(e.reportes, flags), json };
      case "reports show":
        return { r: await reportesVer(e.reportes, flags), json };
      case "reports investigate":
        return { r: await reportesInvestigar(e.reportes, flags), json };
      case "connected list":
        return { r: await conectadosListar(e.conectados, flags), json };
      case "gate status":
        return { r: await puertaEstado(e.puerta, flags), json };
      case "gate read":
        return { r: await puertaLeer(e.puerta, flags), json };
      case "gate pass":
        return { r: await puertaPase(e.puerta, flags), json };
      case "gate deliver":
        return { r: await puertaEntregar(e.puerta, flags), json };
      case "gate fail":
        return { r: await puertaFallo(e.puerta, flags), json };
      case "widget":
        return { r: await widget(e.widget, flags), json };
      case "install record":
        return { r: await instalacionAnotar(e.instalacion, flags), json };
      case "diagnose":
        return { r: await diagnosticar(e.prueba, flags), json };
      case "test":
        // El alias viejo (`probar`, o `--autorizo-gasto` con cualquier nombre) no puede ampliar lo autorizado: lo marca.
        return { r: await probar(e.prueba, { ...flags, viejo: viejos.includes("probar") || viejos.includes("--autorizo-gasto") }), json };
    }
    throw new Error(`command without dispatch: ${comando}`);
  } catch (e) {
    return { r: resultadoDeFallo(e), json };
  }
}

// `process.exitCode` y nunca `process.exit()`: éste corta el proceso con stdout a medio escribir
// cuando la salida va a un pipe, y quien llama leería una línea de JSON partida.
const { r, json } = await correr(process.argv.slice(2));
emitir(r, json, (s) => void process.stdout.write(s));
process.exitCode = r.codigo;
