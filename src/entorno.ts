// Lo único que toca el mundo de verdad: el proceso, el disco, el llavero, la red y el reloj. Todo lo
// demás recibe estas piezas inyectadas y se prueba con dobles; acá sólo se enchufan.
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  accessSync, chmodSync, closeSync, constants, fchmodSync, fstatSync, linkSync, lstatSync, mkdirSync, statSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync, rmSync, writeSync,
} from "node:fs";
import { NO_LEIDO } from "./lectura.ts";
import { homedir, hostname } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  buscarProyecto, canjear, configurar, leerDiagnostico, leerPrueba, leerWidget, pedirPrueba, crearConexion, crearProyecto, elegirOrigen, esClaveDeConsultaDelProyecto, leerCatalogo, leerConfiguracion, leerGuia, leerProyecto,
  listarClaves, pedirCodigo, quienSoy, revocarPropia, subirLogo, ultimaConexion, urlDeLaApi, publicarGuia, revisarGuia, leerVersionesDeLaGuia, type Yo,
  configurarElChat, leerCuentasDeIa, ponerCuentaDeIa, quitarCuentaDeIa, validarCuentaDeIa,
  listarReportes, listarAgentesConectados, leerElRecorrido, pedirLaInvestigacion, leerElEstadoDelAgente, leerElReporteDeLaPuerta, pedirElPase, entregarElResultado, avisarElFallo,
} from "./api.ts";
import { entradaOculta } from "./clave-sin-eco.ts";
import type { DepsDeAgentes } from "./comandos/agentes.ts";
import { crearCandados, type FsDelCandado } from "./candado.ts";
import type { DepsDeClaves } from "./comandos/claves.ts";
import type { DepsDeGuia } from "./comandos/guia.ts";
import type { EntradaDeCarpeta } from "./comandos/carpeta-de-la-guia.ts";
import type { DepsDeStale } from "./comandos/guia-stale.ts";
import { esCarpetaReal, esEnlaceReal, rutaRealOEnNada, type DepsDeInstalacion } from "./comandos/instalacion.ts";
import { DESCRIPCION } from "./comandos/describir.ts";
import type { DepsDeWidget } from "./comandos/widget.ts";
import type { DepsDeCatalogo } from "./comandos/datos-y-politica.ts";
import type { DepsDeLogin } from "./comandos/login.ts";
import type { DepsDePrueba } from "./comandos/probar.ts";
import type { DepsDeProyecto } from "./comandos/proyecto.ts";
import type { DepsDePuerta } from "./comandos/puerta.ts";
import type { DepsDeConectados } from "./comandos/conectados.ts";
import type { DepsDeReportes } from "./comandos/reportes.ts";
import type { DepsDeConexion } from "./comandos/repo-conectar.ts";
import { almacenDeArchivo, type FsMinimo } from "./guardado/archivo.ts";
import { crearGuardado, type Almacen, type Guardado } from "./guardado/index.ts";
import { almacenProtegido } from "./guardado/protegido.ts";
import { almacenEnCarpetaPrivada } from "./guardado/carpeta-privada.ts";
import { candidatasFueraDelRepo, carpetaFueraDeUnRepo, usuarioParaLaCarpeta } from "./guardado/fuera-del-repo.ts";
import { revisarElLugar, type FsDelLugar } from "./guardado/lugar.ts";
import { almacenDeLlavero, type Correr } from "./guardado/llavero.ts";
import { crearGuardaDeSecretos } from "./secreto-a-archivo.ts";
import { crearRegistroDeIdempotencia, type RegistroDeIdempotencia } from "./idempotencia.ts";
import { crearRegistroDePruebas } from "./pruebas-guardadas.ts";
import type { Git } from "./repo-local.ts";
import { hostnameDeAlias, lectorReal } from "./ssh-config.ts";
import type { FsDeSecretos, LecturaSinSeguir } from "./secreto-a-archivo.ts";
import { TRAMO_MAXIMO_MS } from "./sondeo.ts";
import { abridorReal, type AbrirNavegador } from "./navegador.ts";

// El `.tmp` se crea en exclusiva (`wx`: falla si quedó algo, enlace incluido, en vez de escribir a
// través de él) y el `fchmod` va aparte porque el modo de `open` pasa por la umask del proceso.
// `rmSync` sobre un enlace borra el enlace, nunca su destino.
export const fsReal: FsMinimo = {
  leer(p) {
    try {
      return readFileSync(p, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  },
  crearDir: (p, modo) => void mkdirSync(p, { recursive: true, mode: modo }),
  chmod: (p, modo) => chmodSync(p, modo),
  borrarSiExiste: (p) => rmSync(p, { force: true }),
  escribirExclusivo(p, s, modo) {
    const fd = openSync(p, "wx", modo);
    try {
      fchmodSync(fd, modo);
      writeSync(fd, s);
    } finally {
      closeSync(fd);
    }
  },
  renombrar: (a, b) => renameSync(a, b),
  // Un enlace roto que no se puede resolver es un FALLO: el control del repo no puede saber adónde
  // apunta, y escribir sin saberlo es justo lo que el control existe para impedir.
  realpath(p) {
    try {
      return realpathSync(p);
    } catch {
      throw new Error(`I can't resolve the real path of ${p} (a broken symlink?); I'm not saving anything there.`);
    }
  },
  // `lstat` y no `existsSync`: éste sigue el enlace y ante uno roto dice «no existe», y el control
  // del repo pasaba de largo, resolvía al padre y daba una ruta «real» que no era por donde se iba a
  // escribir (Review Focus 6). Con `lstat` el enlace existe, `realpath` no lo resuelve y falla cerrado.
  existe(p) {
    try {
      lstatSync(p);
      return true;
    } catch {
      return false;
    }
  },
};

// Lo que el prechequeo de la máquina (src/guardado/lugar.ts) ve del disco, sin escribir. `estado` sigue los enlaces (`stat`): un
// enlace roto es «no existe» para él, y `existe` (que es `lstat`) lo distingue.
export const fsDelLugarReal: FsDelLugar = {
  ...fsReal,
  ficha(p, seguirEnlaces) {
    try {
      const st = seguirEnlaces ? statSync(p) : lstatSync(p);
      return {
        existe: true,
        tipo: st.isSymbolicLink() ? "enlace" : st.isDirectory() ? "carpeta" : st.isFile() ? "archivo" : "otro",
        uid: typeof process.getuid === "function" ? st.uid : null,
        modo: st.mode & 0o7777,
      };
    } catch {
      return { existe: false };
    }
  },
  miUid: () => (typeof process.getuid === "function" ? process.getuid() : null),
  estado(p) {
    try {
      const st = statSync(p);
      return { existe: true, tipo: st.isDirectory() ? "carpeta" : st.isFile() ? "archivo" : "otro", propio: typeof process.getuid !== "function" || st.uid === process.getuid() };
    } catch {
      return { existe: false };
    }
  },
  puede(p, que) {
    try {
      accessSync(p, que === "leer" ? constants.R_OK : constants.W_OK | constants.X_OK);
      return true;
    } catch {
      return false;
    }
  },
};

// El candado de `claves crear` (src/candado.ts). `wx` es la exclusión: SÓLO `EEXIST` es «ya hay uno»;
// cualquier otro error (permisos, disco) se relanza y sale `no_disponible`, nunca «ocupado». La lectura no
// sigue enlaces: un `.lock` que alguien cambió por un enlace no se lee como si fuera el nuestro.
export const fsDelCandadoReal: FsDelCandado = {
  // Se escribe completo en un temporal de la misma carpeta y se PUBLICA con `link`, que falla con EEXIST si
  // ya hay uno: con `wx` directo, otro proceso podía leer el `.lock` recién creado y todavía vacío, y
  // informar `candado_abandonado` de un candado vivo. Así el `.lock` nunca se ve sin contenido.
  crearExclusivo(p, contenido, modo) {
    const tmp = `${p}.${randomUUID()}.tmp`;
    try {
      const fd = openSync(tmp, "wx", modo);
      try {
        fchmodSync(fd, modo);
        writeSync(fd, contenido);
      } finally {
        closeSync(fd);
      }
      linkSync(tmp, p);
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw e;
    } finally {
      rmSync(tmp, { force: true });
    }
  },
  leer(p) {
    try {
      const fd = openSync(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        return readFileSync(fd, "utf8");
      } finally {
        closeSync(fd);
      }
    } catch {
      return null;
    }
  },
  borrar: (p) => rmSync(p, { force: true }),
  crearDir: (p, modo) => void mkdirSync(p, { recursive: true, mode: modo }),
};

// ¿Sigue vivo el dueño de un candado? `kill(pid, 0)` no manda nada: sólo pregunta. `EPERM` es «existe pero
// es de otro usuario»: vivo. Sólo `ESRCH` (no existe) lo da por muerto.
export function procesoVivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

// El destino del secreto de `claves crear` (src/secreto-a-archivo.ts): el `fsReal` de siempre más una
// lectura que no sigue un enlace en el último tramo (`O_NOFOLLOW` → `ELOOP`), no se cuelga en un FIFO y
// tiene tope. Sólo archivos comunes.
function leerSinSeguir(p: string, tope: number): LecturaSinSeguir {
  let fd: number;
  try {
    fd = openSync(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return { tipo: "ausente" };
    // macOS y Linux dan `ELOOP` al abrir un enlace con O_NOFOLLOW; algunos BSD, `EMLINK`.
    return code === "ELOOP" || code === "EMLINK" ? { tipo: "enlace" } : { tipo: "ilegible" };
  }
  try {
    if (!fstatSync(fd).isFile()) return { tipo: "ilegible" };
    const buf = Buffer.alloc(tope + 1);
    let n = 0;
    for (;;) {
      const leidos = readSync(fd, buf, n, buf.length - n, null);
      if (leidos === 0) break;
      n += leidos;
      if (n > tope) return { tipo: "ilegible" };
    }
    return { tipo: "contenido", texto: buf.subarray(0, n).toString("utf8") };
  } catch {
    return { tipo: "ilegible" };
  } finally {
    closeSync(fd);
  }
}
// `link` es el idioma del candado (arriba): crea el nombre sólo si no existe y falla con EEXIST si sí, sin
// ventana entre mirar y escribir. El temporal queda con dos nombres hasta que `guardar` lo borra.
// Un disco sin enlaces duros (FAT, exFAT, SMB) no da EEXIST sino EPERM, ENOTSUP/EOPNOTSUPP o ENOSYS según
// el sistema: se informa aparte para no decirle a la persona «¿tenés permiso?» cuando el problema es el disco.
const SIN_ENLACES = new Set(["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EXDEV"]);
function publicarSinPisar(tmp: string, destino: string): "publicado" | "existe" | "sin_enlaces" {
  try {
    linkSync(tmp, destino);
    return "publicado";
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? "";
    if (code === "EEXIST") return "existe";
    if (SIN_ENLACES.has(code)) return "sin_enlaces";
    throw e;
  }
}
export const fsDeSecretosReal: FsDeSecretos = { ...fsReal, leerSinSeguir, publicarSinPisar };

// Para hablar con `security`/`secret-tool`. stderr se captura sólo como señal (¿dijo algo?: es lo
// que separa «no encontrado» de «sin D-Bus» en `secret-tool`), recortado, y nunca se muestra ni se
// registra: podría traer algo del secreto. Al techo el hijo se mata con SIGKILL (un llavero bloqueado no atiende un SIGTERM) y se
// resuelve sin esperar a que muera: un `close` que no llega no puede colgar el comando (Review Focus 2).
// Un entorno mínimo para el hijo: con `process.env` entero, SUPCOFLOW_TOKEN (y cualquier otro
// secreto del shell) llegaría a `security`/`secret-tool`, que no lo necesitan. Las variables de D-Bus
// y XDG sí: sin ellas `secret-tool` no encuentra el bus del Secret Service.
const VARIABLES_DEL_HIJO = ["PATH", "HOME", "USER", "LANG", "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR", "DISPLAY", "XDG_CONFIG_HOME"];
function entornoDelHijo(): Record<string, string> {
  const r: Record<string, string> = {};
  for (const k of VARIABLES_DEL_HIJO) {
    const v = process.env[k];
    if (v !== undefined) r[k] = v;
  }
  return r;
}

const MAXIMO_DE_STDERR = 2_048;

export const correrReal: Correr = (bin, args, stdin, techoMs) =>
  new Promise((resolve) => {
    let listo = false;
    let stdout = "";
    let stderr = "";
    const terminar = (r: { codigo: number | null; vencido: boolean; ausente?: boolean }) => {
      if (listo) return;
      listo = true;
      clearTimeout(reloj);
      resolve({ ...r, stdout, stderr });
    };
    const hijo = spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"], env: entornoDelHijo() });
    const reloj = setTimeout(() => {
      hijo.kill("SIGKILL");
      terminar({ codigo: null, vencido: true });
    }, techoMs);
    hijo.on("error", (e: NodeJS.ErrnoException) => {
      terminar({ codigo: null, vencido: false, ausente: e.code === "ENOENT" ? true : undefined });
    });
    hijo.stdout.on("data", (b: Buffer) => (stdout += b.toString("utf8")));
    // Se lee siempre (un pipe lleno que nadie vacía colgaría al hijo) pero se guarda poco.
    hijo.stderr.on("data", (b: Buffer) => {
      if (stderr.length < MAXIMO_DE_STDERR) stderr = (stderr + b.toString("utf8")).slice(0, MAXIMO_DE_STDERR);
    });
    hijo.on("close", (codigo) => terminar({ codigo, vencido: false }));
    // Un hijo que muere antes de leer deja un EPIPE en stdin; sin este handler tumbaría el proceso.
    hijo.stdin.on("error", () => {});
    hijo.stdin.end(stdin ?? undefined);
  });

// `git` con entorno mínimo (sólo PATH): ni GIT_DIR ni GIT_CONFIG del shell desvían la lectura, y
// SUPCOFLOW_TOKEN no le llega. Un git ausente (ENOENT) es «sin git», no un fallo. El plazo es parámetro para no
// duplicar la función: lo que git imprima nunca sale a la terminal, sólo el código y el stdout.
const gitConPlazo = (plazoMs: number, maxBuffer?: number): Git => (args, cwd) =>
  new Promise((resolve) => {
    execFile("git", args, { cwd, timeout: plazoMs, ...(maxBuffer !== undefined ? { maxBuffer } : {}), env: { PATH: process.env.PATH ?? "" } }, (e, stdout) => {
      if (!e) return resolve({ codigo: 0, stdout: String(stdout) });
      const codigo = (e as NodeJS.ErrnoException).code;
      resolve({ codigo: typeof codigo === "number" ? codigo : null, stdout: "" });
    });
  });

// El git real sabe resolver un `origin` con alias de SSH (`git@github-gf0:o/r`) leyendo `~/.ssh/config` como TEXTO (nunca
// corre `ssh` ni nada); el resto de los `Git` (el de la guía, los de los tests) no.
export const gitReal: Git = Object.assign(gitConPlazo(5_000), {
  resolverAlias: async (alias: string) => hostnameDeAlias(alias, lectorReal, homedir()),
});

// El commit y la rama que la terminal DECLARA al subir la guía: 3 segundos (no 5) porque esto es un extra que nunca
// debe hacer esperar a nadie.
export const gitRapido: Git = gitConPlazo(3_000);

// El git de `guide stale`: lista los archivos de todo el repo y el diff de un cambio grande, así que tiene más plazo y
// más lugar para la salida (el tope por defecto, 1 MB, cortaría en silencio un repo grande). Sólo lee.
export const gitDeLecturas: Git = gitConPlazo(30_000, 256 * 1024 * 1024);

// Las entradas directas de una carpeta, sin seguir enlaces (ni el de la carpeta misma): lo que hay adentro de un clon
// ajeno no puede llevar a leer otra cosa. Una entrada que no es archivo común ni enlace (una subcarpeta, un FIFO) es «otro».
export function listarCarpetaReal(p: string): { entradas: EntradaDeCarpeta[] } | { error: string } {
  try {
    // Ni la carpeta ni la que la contiene (`.supcoflow`) se siguen si son enlaces: un clon ajeno no puede llevar la lectura a otro lado.
    if (lstatSync(dirname(p), { throwIfNoEntry: false })?.isSymbolicLink()) return { error: NO_LEIDO.esUnEnlace };
    const st = lstatSync(p);
    if (st.isSymbolicLink()) return { error: NO_LEIDO.esUnEnlace };
    if (!st.isDirectory()) return { error: NO_LEIDO.noExiste };
    return {
      entradas: readdirSync(p, { withFileTypes: true }).map((e) => ({ nombre: e.name, tipo: e.isSymbolicLink() ? "enlace" : e.isFile() ? "archivo" : "otro" })),
    };
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return { error: code === "ENOENT" || code === "ENOTDIR" ? NO_LEIDO.noExiste : NO_LEIDO.noSePudoLeer };
  }
}

// `.supcoflow/proyecto.json` vive DENTRO del repo, y el repo puede ser un clon ajeno: su contenido lo
// decide quien lo escribió. Por eso ni la carpeta ni el archivo se siguen si son enlaces (uno hacia
// `~/.ssh/…` haría que la terminal leyera, o escribiera, lo que el repo quiera), y se lee con tope.
export const TOPE_DEL_ARCHIVO_DEL_REPO = 64 * 1024;
// Lo que devuelve `leer` cuando hay ALGO ahí que no se lee (un enlace, una carpeta, algo enorme, sin
// permiso). No es JSON a propósito: `proyecto crear` lo trata como un archivo distinto (sale 4, «no lo
// toqué») sin que nada de lo que hay ahí llegue a la salida.
export const ARCHIVO_QUE_NO_SE_LEE = "\u0000(unreadable)";

// Un archivo que la persona nombra (el logo) con las mismas defensas que los del repo: sin seguir
// enlaces, sin FIFOs que cuelguen, sólo archivos comunes y con tope (se lee tope + 1 por si crece).
export function leerArchivoChico(p: string, tope: number): { bytes: Uint8Array } | { error: string } {
  let fd: number;
  try {
    fd = openSync(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return { error: code === "ENOENT" ? NO_LEIDO.noExiste : code === "ELOOP" ? NO_LEIDO.esUnEnlace : NO_LEIDO.noSePudoAbrir };
  }
  try {
    if (!fstatSync(fd).isFile()) return { error: NO_LEIDO.noEsComun };
    const buf = Buffer.alloc(tope + 1);
    let n = 0;
    for (;;) {
      const leidos = readSync(fd, buf, n, buf.length - n, null);
      if (leidos === 0) break;
      n += leidos;
      if (n > tope) return { error: NO_LEIDO.demasiadoGrande };
    }
    return { bytes: new Uint8Array(buf.subarray(0, n)) };
  } catch {
    return { error: NO_LEIDO.noSePudoLeer };
  } finally {
    closeSync(fd);
  }
}

export function archivosDelRepo(avisar: (s: string) => void): DepsDeProyecto["archivos"] {
  // La carpeta: tiene que ser una carpeta de verdad. Un enlace o un archivo con ese nombre se rechaza;
  // `null` sólo si no existe.
  const carpetaPropia = (dir: string): "propia" | "ausente" | "ajena" => {
    try {
      const st = lstatSync(dir);
      return st.isDirectory() && !st.isSymbolicLink() ? "propia" : "ajena";
    } catch (e) {
      return (e as NodeJS.ErrnoException).code === "ENOENT" ? "ausente" : "ajena";
    }
  };
  const noSeLee = (p: string, porque: string) => {
    avisar(`I can't read ${p}: ${porque}.`);
    return ARCHIVO_QUE_NO_SE_LEE;
  };

  return {
    leer(p) {
      const carpeta = carpetaPropia(dirname(p));
      if (carpeta === "ausente") return null;
      if (carpeta === "ajena") return noSeLee(p, `${basename(dirname(p))} isn't a regular folder (a symlink?)`);
      let fd: number;
      try {
        // O_NOFOLLOW: un enlace en el último tramo falla (ELOOP) en vez de abrir su destino.
        // O_NONBLOCK: abrir un FIFO no se cuelga esperando a quien escriba.
        fd = openSync(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code === "ENOENT") return null;
        return noSeLee(p, code === "ELOOP" ? NO_LEIDO.esUnEnlace : NO_LEIDO.noSePudoAbrir);
      }
      try {
        const st = fstatSync(fd);
        if (!st.isFile()) return noSeLee(p, NO_LEIDO.noEsComun);
        if (st.size > TOPE_DEL_ARCHIVO_DEL_REPO) return noSeLee(p, NO_LEIDO.demasiadoGrande);
        // Se lee hasta el tope + 1 y no `st.size`: el archivo puede crecer entre el fstat y la lectura.
        const buf = Buffer.alloc(TOPE_DEL_ARCHIVO_DEL_REPO + 1);
        let n = 0;
        for (;;) {
          const leidos = readSync(fd, buf, n, buf.length - n, null);
          if (leidos === 0) break;
          n += leidos;
          if (n > TOPE_DEL_ARCHIVO_DEL_REPO) return noSeLee(p, NO_LEIDO.demasiadoGrande);
        }
        return buf.subarray(0, n).toString("utf8");
      } catch {
        return noSeLee(p, NO_LEIDO.noSePudoLeer);
      } finally {
        closeSync(fd);
      }
    },
    // Sólo se llama cuando `leer` dijo que no hay nada. El `.tmp` lleva un nombre al azar y se crea en
    // exclusiva (`wx` no atraviesa un enlace que alguien dejara con ese nombre), y la carpeta se vuelve
    // a mirar DESPUÉS del mkdir: `mkdir -p` sobre un enlace a una carpeta no falla, y escribir ahí
    // sería escribir donde el repo quiera.
    escribir(p, s) {
      const dir = dirname(p);
      mkdirSync(dir, { recursive: true });
      if (carpetaPropia(dir) !== "propia") throw new Error(`${dir} isn't a regular folder`);
      const tmp = join(dir, `.${basename(p)}.${randomUUID()}.tmp`);
      try {
        const fd = openSync(tmp, "wx", 0o644);
        try {
          writeSync(fd, s);
        } finally {
          closeSync(fd);
        }
        renameSync(tmp, p);
      } catch (e) {
        rmSync(tmp, { force: true });
        throw e;
      }
    },
  };
}

const LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Pregunta la clave de IA SIN ECO. Es lo único que lee el teclado: modo «raw» (el terminal no devuelve lo que se tipea) y cada tecla pasa por
// `entradaOculta` (src/clave-sin-eco.ts), que no escribe nada. Lanza si no puede ponerlo en ese modo: quien llama NO cae a preguntar con eco.
// El texto de la pregunta va a stderr (stdout queda para el resultado). Se restaura el terminal pase lo que pase, también si el proceso se corta.
export function leerClaveSinEco(pregunta: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const entrada = process.stdin;
    if (entrada.isTTY !== true || typeof entrada.setRawMode !== "function") {
      reject(new Error("stdin is not a terminal that can hide input"));
      return;
    }
    try {
      entrada.setRawMode(true);
    } catch {
      reject(new Error("raw mode is not available"));
      return;
    }
    let estado = entradaOculta.nueva();
    const restaurar = () => {
      try {
        entrada.setRawMode(false);
      } catch {
        // ya cerrado
      }
    };
    const alSalir = () => restaurar();
    process.once("exit", alSalir);
    const terminar = (valor: string | null) => {
      entrada.off("data", alLlegar);
      entrada.off("end", alCerrar);
      process.off("exit", alSalir);
      restaurar();
      entrada.pause();
      process.stderr.write("\n");
      resolve(valor);
    };
    const alLlegar = (trozo: string) => {
      estado = entradaOculta.procesar(estado, String(trozo));
      if (estado.fin === "listo") terminar(estado.texto);
      else if (estado.fin === "cancelado") terminar(null);
    };
    const alCerrar = () => terminar(null);
    entrada.setEncoding("utf8");
    entrada.on("data", alLlegar);
    entrada.once("end", alCerrar);
    process.stderr.write(pregunta);
    entrada.resume();
  });
}

export type Entorno = {
  env: Record<string, string | undefined>;
  api: URL;
  esTty: boolean;
  abrirNavegador: AbrirNavegador;
  mostrar: (s: string) => void;
  avisar: (s: string) => void;
  rutaDelArchivo: string;
  llavero: Almacen | null;
  guardado: Guardado;
  login: DepsDeLogin;
  quienSoy: (api: URL, clave: string) => Promise<Yo>;
  git: Git;
  cwd: string;
  idempotencia: RegistroDeIdempotencia;
  conexion: DepsDeConexion;
  proyecto: DepsDeProyecto;
  configurar: DepsDeCatalogo;
  guia: DepsDeGuia;
  stale: DepsDeStale;
  claves: DepsDeClaves;
  agentes: DepsDeAgentes;
  reportes: DepsDeReportes;
  conectados: DepsDeConectados;
  puerta: DepsDePuerta;
  widget: DepsDeWidget;
  instalacion: DepsDeInstalacion;
  prueba: DepsDePrueba;
};

export function entornoReal(env: Record<string, string | undefined> = process.env): Entorno {
  const api = urlDeLaApi(env);
  // Perillas de PRUEBA, no del producto: sólo valen contra un motor en la propia máquina. Contra
  // producción se ignoran, así una variable olvidada en el shell no saca la clave del llavero ni
  // acorta los tramos de nadie.
  const local = LOCALES.has(api.hostname);
  const sinLlavero = local && env.SUPCOFLOW_SIN_LLAVERO === "1";
  const tramo = Number(env.SUPCOFLOW_TRAMO_MS);
  const tramoMs = local && Number.isInteger(tramo) && tramo > 0 && tramo <= TRAMO_MAXIMO_MS ? tramo : undefined;

  const avisar = (s: string) => void process.stderr.write(s + "\n");
  // `||` y no `??`: un XDG_CONFIG_HOME vacío daría una ruta RELATIVA, que cae donde esté parado el
  // comando; la especificación de XDG lo trata como no definido.
  const rutaDelArchivo = join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "supcoflow", "credenciales.json");
  // Si la carpeta cuelga de una compartida (XDG_CONFIG_HOME=/Users/Shared/supcoflow-501), antes de CADA lectura y escritura
  // se comprueba que siga siendo sólo de la persona: sin enlaces ni nombres ocupados por otro. Fuera de eso no cambia nada.
  const enCarpetaPrivada = (base: Almacen, ruta: string) => almacenEnCarpetaPrivada(base, { ruta, fs: fsDelLugarReal });
  const llavero = sinLlavero ? null : almacenDeLlavero(process.platform, correrReal);
  const guardado = crearGuardado({
    env, llavero, archivo: enCarpetaPrivada(almacenDeArchivo(rutaDelArchivo, fsReal), rutaDelArchivo), rutaDelArchivo, fs: fsReal, ahora: Date.now, avisar,
  });

  // Al lado de las credenciales y con el mismo almacén (carpeta 0700, archivo 0600, `.tmp` en
  // exclusiva): nunca dentro del repo donde se corre el comando, que la publicaría con un `git add -A`.
  const rutaDeIdempotencia = join(dirname(rutaDelArchivo), "idempotencia.json");
  // Estos dos registros (y sólo estos) pueden vivir bajo una carpeta personal que es un repo de git: el almacén
  // protegido comprueba con git, antes de cada escritura y cada borrado, que los deja afuera del repo.
  // `fuera`: si git no deja guardar ahí, el aviso propone una carpeta que no esté en ningún repo (XDG_CONFIG_HOME bajo la
  // carpeta personal no sirve: cae en el mismo repo).
  const fuera = () => carpetaFueraDeUnRepo({ fs: fsDelLugarReal, candidatos: candidatasFueraDelRepo(), usuario: usuarioParaLaCarpeta() });
  const protegido = (ruta: string) => enCarpetaPrivada(almacenProtegido(almacenDeArchivo(ruta, fsReal), { ruta, fs: fsReal, git: gitReal, fuera }), ruta);
  const idempotencia = crearRegistroDeIdempotencia({
    origen: api.origin,
    almacen: protegido(rutaDeIdempotencia),
    rutaDelArchivo: rutaDeIdempotencia,
    generar: randomUUID,
    ahora: Date.now,
    avisar,
  });
  // El pedido de `probar` (intento + última prueba), con el mismo almacén protegido.
  const rutaDePruebas = join(dirname(rutaDelArchivo), "pruebas.json");
  const pruebas = crearRegistroDePruebas({
    origen: api.origin, almacen: protegido(rutaDePruebas), rutaDelArchivo: rutaDePruebas, ahora: Date.now, avisar,
    revisarElLugar: () => revisarElLugar({ ruta: rutaDePruebas, fs: fsDelLugarReal, git: gitReal, fuera }),
  });
  const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const cwd = process.cwd();
  // Los candados de `claves crear` viven al lado de las credenciales, nunca en un repo.
  const candados = crearCandados(fsDelCandadoReal, join(dirname(rutaDelArchivo), "candados"), process.pid, procesoVivo);
  const secretos = crearGuardaDeSecretos(fsDeSecretosReal);
  // `archivos`: `proyectoDelRepo` lee `.supcoflow/proyecto.json` del clon con él (fricción 6).
  const configurarEnElMotor = {
    api, guardado, git: gitReal, cwd, avisar, archivos: archivosDelRepo(avisar),
    buscarProyecto: (a: URL, clave: string, repo: string) => buscarProyecto(a, clave, repo, fetch),
    leerConfiguracion: (a: URL, clave: string, id: string) => leerConfiguracion(a, clave, id, fetch),
    configurar: (a: URL, clave: string, ruta: string, cuerpo: unknown, extra?: { idempotencyKey?: string }) => configurar(a, clave, ruta, cuerpo, fetch, extra),
  };

  return {
    env,
    api,
    esTty: process.stdin.isTTY === true && process.stdout.isTTY === true,
    abrirNavegador: abridorReal(env),
    mostrar: avisar,
    avisar,
    rutaDelArchivo,
    llavero,
    guardado,
    login: {
      api,
      guardado,
      maquina: hostname(),
      ahora: Date.now,
      dormir,
      pedirCodigo: (a, maquina) => pedirCodigo(a, maquina, fetch),
      canjear: (a, deviceCode, plazoMs) => canjear(a, deviceCode, fetch, plazoMs),
      revocarPropia: (a, clave, plazoMs) => revocarPropia(a, clave, fetch, plazoMs),
      avisar,
      tramoMs,
    },
    quienSoy: (a, clave) => quienSoy(a, clave, fetch),
    git: gitReal,
    cwd,
    idempotencia,
    conexion: {
      api, guardado, git: gitReal, cwd, ahora: Date.now, dormir, avisar, tramoMs,
      crearConexion: (a, clave, repo) => crearConexion(a, clave, repo, fetch),
      ultimaConexion: (a, clave, repo, plazoMs) => ultimaConexion(a, clave, repo, fetch, plazoMs),
    },
    proyecto: {
      api, guardado, git: gitReal, cwd, idempotencia, archivos: archivosDelRepo(avisar), avisar,
      buscarProyecto: (a, clave, repo) => buscarProyecto(a, clave, repo, fetch),
      quienSoy: (a, clave) => quienSoy(a, clave, fetch),
      ultimaConexion: (a, clave, repo, plazoMs) => ultimaConexion(a, clave, repo, fetch, plazoMs),
      crearProyecto: (a, clave, conexionId, cuerpo, key) => crearProyecto(a, clave, conexionId, cuerpo, key, fetch),
      leerProyecto: (a, clave, id) => leerProyecto(a, clave, id, fetch),
    },
    configurar: {
      ...configurarEnElMotor,
      subirLogo: (a, clave, id, archivo) => subirLogo(a, clave, id, archivo, fetch),
      leerArchivoChico,
      leerCatalogo: (a, clave) => leerCatalogo(a, clave, fetch),
    },
    guia: {
      ...configurarEnElMotor,
      leerArchivoChico, listarCarpeta: listarCarpetaReal, fetch, gitDeclarado: gitRapido,
      revisar: revisarGuia, publicar: publicarGuia, ver: leerGuia, elegir: elegirOrigen, versiones: leerVersionesDeLaGuia,
    },
    // `guide stale` no llama al motor ni necesita sesión: sólo git y el disco del clon.
    stale: { git: gitDeLecturas, cwd, leerArchivoChico, listarCarpeta: listarCarpetaReal },
    claves: {
      ...configurarEnElMotor,
      listarClaves: (a, clave, id) => listarClaves(a, clave, id, fetch),
      esClaveDeConsultaDelProyecto: (a, clave, id) => esClaveDeConsultaDelProyecto(a, clave, id, fetch),
      idempotencia, candados, secretos,
    },
    // La clave de IA: del entorno que el proceso heredó o de una pregunta sin eco, y sólo si stdin, stdout y stderr son la terminal (si no, no se ve la pregunta).
    agentes: {
      ...configurarEnElMotor,
      env,
      esTty: process.stdin.isTTY === true && process.stdout.isTTY === true && process.stderr.isTTY === true,
      leerClaveOculta: leerClaveSinEco,
      leerCuentas: (a, clave, id) => leerCuentasDeIa(a, clave, id, fetch),
      ponerCuenta: (a, clave, id, agente, cuerpo) => ponerCuentaDeIa(a, clave, id, agente, cuerpo, fetch),
      validarCuenta: (a, clave, id, agente) => validarCuentaDeIa(a, clave, id, agente, fetch),
      quitarCuenta: (a, clave, id, agente) => quitarCuentaDeIa(a, clave, id, agente, fetch),
      configurarChat: (a, clave, id, cuerpo) => configurarElChat(a, clave, id, cuerpo, fetch),
    },
    // Etapa 2c. `reportes`: la bandeja vista por una persona, con la clave de `login`. `puerta`: lo que hace un agente con la SUYA, que viene del entorno o sin eco y no pasa por el guardado.
    reportes: {
      ...configurarEnElMotor,
      listar: (a, clave, id, consulta) => listarReportes(a, clave, id, consulta, fetch),
      recorrido: (a, clave, id, reporteId) => leerElRecorrido(a, clave, id, reporteId, fetch),
      investigar: (a, clave, id, reporteId) => pedirLaInvestigacion(a, clave, id, reporteId, fetch),
      leerDiagnostico: (a, clave, id) => leerDiagnostico(a, clave, id, fetch),
    },
    // Etapa 3b. `conectados`: los agentes conectados del proyecto, vistos por una persona (sólo lista; crear y revocar son de la consola).
    conectados: {
      ...configurarEnElMotor,
      listar: (a, clave, id) => listarAgentesConectados(a, clave, id, fetch),
    },
    puerta: {
      api, env, avisar,
      esTty: process.stdin.isTTY === true && process.stdout.isTTY === true && process.stderr.isTTY === true,
      leerClaveOculta: leerClaveSinEco,
      leerArchivoChico,
      estado: (a, clave) => leerElEstadoDelAgente(a, clave, fetch),
      leer: (a, clave, id) => leerElReporteDeLaPuerta(a, clave, id, fetch),
      pase: (a, clave, id) => pedirElPase(a, clave, id, fetch),
      entregar: (a, clave, id, entrega, cuerpo) => entregarElResultado(a, clave, id, entrega, cuerpo, fetch),
      avisarFallo: (a, clave, id, entrega, cuerpo) => avisarElFallo(a, clave, id, entrega, cuerpo, fetch),
    },
    widget: {
      api, guardado, git: gitReal, cwd, archivos: archivosDelRepo(avisar),
      buscarProyecto: configurarEnElMotor.buscarProyecto,
      leerWidget: (a, clave, id) => leerWidget(a, clave, id, fetch, avisar),
    },
    // La versión que se anota es la de `describir` (pinzada contra package.json por test): una sola fuente
    // para lo que la terminal dice de sí misma.
    instalacion: {
      ...configurarEnElMotor,
      leerArchivoChico, rutaReal: rutaRealOEnNada, esCarpeta: esCarpetaReal, esEnlace: esEnlaceReal,
      escribir: archivosDelRepo(avisar).escribir,
      terminal: DESCRIPCION.version,
    },
    prueba: {
      api, guardado, git: gitReal, cwd, avisar, archivos: archivosDelRepo(avisar), pruebas, generar: randomUUID, ahora: Date.now, dormir, tramoMs,
      buscarProyecto: configurarEnElMotor.buscarProyecto,
      leerDiagnostico: (a, clave, id) => leerDiagnostico(a, clave, id, fetch),
      leerWidget: (a, clave, id) => leerWidget(a, clave, id, fetch, avisar),
      existe: (p) => { try { lstatSync(p); return true; } catch { return false; } },
      pedirPrueba: (a, clave, id, intento) => pedirPrueba(a, clave, id, intento, fetch),
      leerPrueba: (a, clave, id, pruebaId, plazoMs) => leerPrueba(a, clave, id, pruebaId, fetch, plazoMs),
    },
  };
}
