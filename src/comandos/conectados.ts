// `supcoflow connected list` — los agentes conectados del proyecto del repo, vistos por una PERSONA (etapa 3b de la reestructura, D17). El nombre no choca con `agents`
// (los perfiles de la «cuenta de IA») ni con `gate` (lo que hace un agente con su propia clave).
//
// Sólo LISTA. Las claves de un agente se crean, se ven una sola vez y se revocan desde la consola (D17: una terminal con una clave robada no se fabrica otra puerta). Hoy el comando
// sólo lista; rotar el secreto de firma y retirar un agente se hacen también en la consola, y acá no hay nada de eso (no es una regla permanente). Habla con
// `GET /api/proyectos/{id}/agentes-conectados` con la clave personal que dejó `login` (o la de consulta, que alcanza para leer); la clave de un agente es 403 `clave_de_agente`.
//
// Lo que el motor nunca manda, y por lo tanto nunca sale: una clave, un secreto de firma, ni sus últimos cuatro, ni una dirección entera (de la dirección, sólo el host).
// Aun así del cuerpo pasan sólo campos de una lista blanca, y lo que viene en prosa libre (el nombre que puso una persona) pasa por `limpio`.
import type { Respuesta } from "../api.ts";
import type { Flags } from "../argumentos.ts";
import { SALIDA, type Resultado } from "../contrato.ts";
import { limpio } from "../limpio.ts";
import { fallo } from "./configurar.ts";
import { alMotor, errorDelMotor, fechaSegura, idDelMotor, idSeguro, numeroEntero, objeto, type Traducciones } from "./del-motor.ts";
import { proyectoDelRepo, type DepsDelProyectoDelRepo } from "./proyecto-del-repo.ts";

export type DepsDeConectados = DepsDelProyectoDelRepo & {
  listar(api: URL, clave: string, proyectoId: string): Promise<Respuesta>;
};

type FlagsDeConectados = Pick<Flags, "repo">;

const TABLA: Traducciones = new Map(Object.entries({
  clave_de_agente: { codigo: SALIDA.haceFaltaUnaPersona, message: "That is an agent's key, and an agent's key can't list the connected agents. Log in with your own key (`supcoflow login`): an agent's key only does its own work, with `supcoflow gate`." },
  proyecto_inexistente: { codigo: SALIDA.entradaInvalida, message: "The engine doesn't know that project for your team." },
}));

const TIPO_EN_TEXTO: Readonly<Record<string, string>> = { chat: "chat", investigacion: "investigator" };
const ESTADO_EN_TEXTO: Readonly<Record<string, string>> = { activo: "active" };

type Agente = {
  id: string; nombre: string; tipo: string; estado: string; conectado_por: string | null; conectado_en: string | null; retirado_en: string | null;
  claves_activas: number | null; destino: string | null; rotacion_en_curso: boolean; ultimo_uso_en: string | null; ultimo_aviso_en: string | null;
};

// Quién lo conectó: el motor manda el login de GitHub, o —sin él— el correo o el id de la persona. Un correo o un id no se repiten: sólo lo que tiene forma de login.
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const quien = (v: unknown): string | null => (typeof v === "string" && LOGIN.test(v) && !UUID.test(v) ? v : null);
// Sólo el host (con puerto si lo tiene): nunca un camino, una query ni credenciales.
const host = (v: unknown): string | null => (typeof v === "string" && /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?(?::[0-9]{1,5})?$/.test(v) ? v : null);

function aAgente(v: unknown): Agente | null {
  const o = objeto(v);
  const id = idDelMotor(o?.id);
  const tipo = idSeguro(o?.tipo, 24);
  const estado = idSeguro(o?.estado, 24);
  if (o === null || id === null || tipo === null || estado === null || typeof o.nombre !== "string") return null;
  return {
    id, nombre: limpio(o.nombre).slice(0, 120), tipo, estado, conectado_por: quien(o.conectado_por), conectado_en: fechaSegura(o.conectado_en), retirado_en: fechaSegura(o.retirado_en),
    claves_activas: numeroEntero(o.claves_activas), destino: host(o.destino), rotacion_en_curso: o.rotacion_en_curso === true,
    ultimo_uso_en: fechaSegura(o.ultimo_uso_en), ultimo_aviso_en: fechaSegura(o.ultimo_aviso_en),
  };
}

const dia = (f: string | null, sinDato = "—"): string => (f === null ? sinDato : f.slice(0, 10));

function lineas(a: Agente): string[] {
  const tipo = TIPO_EN_TEXTO[a.tipo] ?? a.tipo;
  const estado = a.estado === "retirado" ? `retired ${dia(a.retirado_en)}` : (ESTADO_EN_TEXTO[a.estado] ?? a.estado);
  const claves = a.claves_activas === null ? "" : `, ${a.claves_activas} active ${a.claves_activas === 1 ? "key" : "keys"}`;
  const cabecera = `  ${a.id}  "${a.nombre}"  (${tipo}, ${estado}${claves})`;
  const por = a.conectado_por === null ? "someone from the team" : a.conectado_por;
  const detalle = [
    `connected ${dia(a.conectado_en)} by ${por}`,
    `last key use: ${dia(a.ultimo_uso_en, "none recorded")}`,
    ...(a.tipo === "investigacion" ? [`last notice: ${dia(a.ultimo_aviso_en, "none recorded")}`] : []),
    ...(a.destino === null ? [] : [`${a.tipo === "investigacion" ? "notices go to" : "store at"} ${a.destino}`]),
    ...(a.rotacion_en_curso ? ["signing-secret rotation in progress (the notice carries both signatures)"] : []),
  ];
  return [cabecera, `      ${detalle.join("; ")}`];
}

export async function conectadosListar(d: DepsDeConectados, flags: FlagsDeConectados): Promise<Resultado> {
  const p = await proyectoDelRepo(d, flags);
  if (!p.ok) {
    // Con la clave de un agente el motor ya rechaza la BÚSQUEDA del proyecto (es una ruta de personas): se dice con la misma frase fija, no con la del motor.
    return p.resultado.json.error === "clave_de_agente" ? errorDelMotor({ status: 403, cuerpo: { error: "clave_de_agente" } }, TABLA, "persona") : p.resultado;
  }
  const pedido = await alMotor(() => d.listar(d.api, p.clave, p.proyecto.id));
  if (!pedido.ok) return pedido.resultado;
  const r = pedido.r;
  if (r.status !== 200) return errorDelMotor(r, TABLA, "persona");
  const filas = r.cuerpo.agentes;
  if (!Array.isArray(filas)) return fallo(SALIDA.inesperado, "respuesta_inesperada", "The engine answered the list of connected agents without what I expected; try again in a while.");
  const agentes = filas.map(aAgente);
  if (agentes.some((a) => a === null)) return fallo(SALIDA.inesperado, "respuesta_inesperada", "The engine answered an agent without what I expected; try again in a while.");
  const lista = agentes as Agente[];
  const activos = lista.filter((a) => a.estado === "activo").length;
  const texto = [
    `Connected agents of ${p.proyecto.repo}: ${lista.length} in total, ${activos} active.`,
    ...(lista.length === 0 ? ["  (none)"] : lista.flatMap(lineas)),
    "Keys are created, shown once and revoked in the console (Connected agents); this command only lists. It never shows a key, a secret or a full address.",
  ].join("\n");
  return { codigo: SALIDA.ok, json: { ok: true, proyecto: p.proyecto.id, repo: p.proyecto.repo, total: lista.length, activos, agentes: lista }, texto };
}
