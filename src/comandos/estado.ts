// `supcoflow` sin comando: el estado de la cuenta y el próximo paso, en pocas líneas (la ayuda entera sigue en `--help`).
// No agrega ningún pedido nuevo al motor: junta lo que ya leen `whoami`, `project show` y `config`, y cada tramo que
// falla (sin red, sin proyecto, sesión vencida) se dice y se sigue con lo que se sepa en local. Nunca sale con error.
import type { Proyecto, Yo } from "../api.ts";
import { FalloDeLaTerminal, SALIDA, type Resultado } from "../contrato.ts";
import { NOMBRE_DE_LA_FUENTE, type Guardado } from "../guardado/index.ts";
import { repoPedido, type Git } from "../repo-local.ts";
import { claveVigente } from "./clave-vigente.ts";
import { coherenciaDelClon, leerElArchivoDelClon } from "./contexto.ts";

export type DepsDeEstado = {
  api: URL;
  guardado: Guardado;
  git: Git;
  cwd: string;
  archivos: { leer(p: string): string | null };
  version: string;
  quienSoy(api: URL, clave: string): Promise<Yo>;
  buscarProyecto(api: URL, clave: string, repo: string): Promise<Proyecto | null>;
  leerConfiguracion(api: URL, clave: string, proyectoId: string): Promise<Record<string, unknown>>;
};

type Sesion =
  | { estado: "sin_sesion" }
  | { estado: "no_se_pudo_leer" }
  | { estado: "vencida"; fuente: string }
  | { estado: "sin_red"; fuente: string }
  | { estado: "activa"; fuente: string; equipo: string; usuario: string; via: string };

export async function comandoEstado(d: DepsDeEstado, flags: { repo: string | null }): Promise<Resultado> {
  const lineas: string[] = [`supcoflow ${d.version}`];
  const json: Record<string, unknown> = { version: d.version };

  // El repo se sabe sin sesión y sin red: sólo mira git.
  let repo: string | null = null;
  let raiz: string | null = null;
  let sinRepo: { error: string; message: string } | null = null;
  try {
    ({ repo, raiz } = await repoPedido({ flagRepo: flags.repo, git: d.git, cwd: d.cwd }));
  } catch (e) {
    // «no hay repo acá» no es un error del estado: se dice por qué y se sigue.
    sinRepo = e instanceof FalloDeLaTerminal ? { error: e.error, message: e.message } : { error: "sin_repo", message: "I couldn't read this folder's git repo. Pass --repo owner/repo." };
  }

  let sesion: Sesion;
  let clave: string | null = null;
  let yo: Yo | null = null;
  const leida = await claveVigente(d.guardado, d.api.origin);
  if (!leida.ok) {
    sesion = leida.resultado.json.error === "sin_sesion" ? { estado: "sin_sesion" } : { estado: "no_se_pudo_leer" };
  } else {
    clave = leida.vigente.clave;
    const fuente = NOMBRE_DE_LA_FUENTE[leida.vigente.fuente];
    try {
      yo = await d.quienSoy(d.api, clave);
      sesion = { estado: "activa", fuente, equipo: yo.equipo, usuario: yo.usuario?.login ? `@${yo.usuario.login}` : yo.usuario?.email ?? yo.via, via: yo.via };
    } catch (e) {
      sesion = e instanceof FalloDeLaTerminal && e.codigo === SALIDA.faltaLogin ? { estado: "vencida", fuente } : { estado: "sin_red", fuente };
    }
  }

  switch (sesion.estado) {
    case "sin_sesion": lineas.push("Session: not signed in."); break;
    case "no_se_pudo_leer": lineas.push("Session: I couldn't read the saved key (the keychain didn't respond)."); break;
    case "vencida": lineas.push(`Session: the key in ${sesion.fuente} is no longer valid.`); break;
    case "sin_red": lineas.push(`Session: a key is saved in ${sesion.fuente}, but I couldn't reach the engine to check it.`); break;
    case "activa": lineas.push(`Session: ${sesion.usuario} in team ${sesion.equipo} (key in ${sesion.fuente}).`); break;
  }
  json.sesion = sesion;
  lineas.push(sinRepo === null ? `Repo: ${repo}.` : `Repo: none. ${sinRepo.message}`);
  json.repo = repo;
  if (sinRepo !== null) json.repo_error = sinRepo.error;

  let proyecto: Proyecto | null = null;
  let proyectoConsultado = false;
  let configuracion: { chat: boolean; sitios: number } | null = null;
  let incoherente: string | null = null;
  if (sesion.estado === "activa" && clave !== null && repo !== null) {
    try {
      proyecto = await d.buscarProyecto(d.api, clave, repo);
      proyectoConsultado = true;
      const choque = coherenciaDelClon(leerElArchivoDelClon(d.archivos, raiz), proyecto, repo);
      if (choque !== null) incoherente = choque.texto;
      else if (proyecto !== null) {
        try {
          const c = await d.leerConfiguracion(d.api, clave, proyecto.id);
          configuracion = { chat: (c.chat as { habilitado?: boolean } | undefined)?.habilitado === true, sitios: Array.isArray(c.sitios) ? c.sitios.length : 0 };
        } catch {
          // sin la configuración se muestra el proyecto y se pide mirarla con `config`
        }
      }
    } catch {
      lineas.push("Project: I couldn't read it from the engine (no connection?).");
    }
  }
  if (proyectoConsultado) {
    lineas.push(proyecto === null ? "Project: none yet for this repo." : `Project: ${proyecto.id} (branch ${proyecto.rama}).`);
    if (configuracion !== null) lineas.push(`Setup: chat ${configuracion.chat ? "on" : "off"}, ${configuracion.sitios} site(s).`);
  }
  json.proyecto = proyecto?.id ?? null;
  json.configuracion = configuracion;

  // El próximo paso: el primero que falta, en el orden del recorrido (login, repo, proyecto, sitios, chat on, diagnose).
  // Con --repo, cada paso sobre el proyecto lo repite: sigue hablando del mismo repo.
  const r = flags.repo === null ? "" : ` --repo ${flags.repo}`;
  let siguiente: string;
  if (sesion.estado === "sin_sesion" || sesion.estado === "vencida") siguiente = "supcoflow login";
  else if (sesion.estado === "no_se_pudo_leer") siguiente = "unlock the keychain and run `supcoflow` again";
  else if (sesion.estado === "sin_red") siguiente = "check your connection and run `supcoflow` again";
  else if (repo === null) siguiente = flags.repo === null ? "run it inside a clone of your repo, or pass `--repo owner/repo`" : "pass `--repo` as owner/repo";
  else if (incoherente !== null) siguiente = incoherente;
  else if (!proyectoConsultado) siguiente = "run `supcoflow` again once the engine answers";
  else if (proyecto === null) siguiente = `supcoflow repo connect${r}, then supcoflow project create${r}`;
  else if (configuracion === null) siguiente = `supcoflow config${r}`;
  else if (configuracion.sitios === 0) siguiente = `supcoflow sites add --site https://your-app.example${r}`;
  else if (!configuracion.chat) siguiente = `supcoflow chat on${r}`;
  else siguiente = `supcoflow diagnose${r}`;
  json.siguiente_paso = siguiente;
  lineas.push(`Next: ${siguiente}`, "More: `supcoflow --help` shows every command.");
  return { codigo: SALIDA.ok, json: { ok: true, estado: json }, texto: lineas.join("\n") };
}
