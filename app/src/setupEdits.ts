import { newId } from './storage';
import type { ComputerKind, Mode, NamedRef, PowerSettings, Setup } from './types';

/** Teclas que o editor oferece: Ctrl+Alt+Shift+1 a 9 e F13 a F24. */
export const HOTKEY_OPTIONS: string[] = [
  ...Array.from({ length: 9 }, (_, i) => `Ctrl+Alt+Shift+${i + 1}`),
  ...Array.from({ length: 12 }, (_, i) => `F${13 + i}`),
];

/** A primeira tecla de Ctrl+Alt+Shift+1 a 9 que nenhum modo usa; null se acabaram. */
export function nextFreeHotkey(modes: Mode[]): string | null {
  const used = new Set(modes.map((m) => m.hotkey?.toLowerCase()).filter(Boolean));
  for (let n = 1; n <= 9; n++) {
    const key = `Ctrl+Alt+Shift+${n}`;
    if (!used.has(key.toLowerCase())) return key;
  }
  return null;
}

/** Regras de energia com os padrões de um agente antigo (true, sem tecla). */
export function powerOf(s: Setup): PowerSettings {
  return { deskToMacOnShutdown: s.power?.deskToMacOnShutdown ?? true, shutdownHotkey: s.power?.shutdownHotkey ?? null };
}

export function setPower(s: Setup, change: Partial<PowerSettings>): Setup {
  return { ...s, power: { ...powerOf(s), ...change } };
}

/** Modo novo (id vazio) vai para o fim; senão troca o de mesmo id. */
export function upsertMode(s: Setup, mode: Mode): Setup {
  if (!mode.id) return { ...s, modes: [...s.modes, mode] };
  return { ...s, modes: s.modes.map((m) => (m.id === mode.id ? mode : m)) };
}

export function removeMode(s: Setup, modeId: string): Setup {
  return { ...s, modes: s.modes.filter((m) => m.id !== modeId) };
}

export function removeModes(s: Setup, ids: string[]): Setup {
  return { ...s, modes: s.modes.filter((m) => !ids.includes(m.id)) };
}

/**
 * Põe os modos de `ids` nesta ordem, nos lugares que eles já ocupavam. Um modo fora de `ids` (os que só trocam os monitores, ou um criado
 * em outro celular no meio tempo) fica onde está.
 */
export function orderModes(s: Setup, ids: string[]): Setup {
  const wanted = [...new Set(ids)].flatMap((id) => s.modes.find((m) => m.id === id) ?? []);
  const moving = new Set(wanted.map((m) => m.id));
  return { ...s, modes: s.modes.map((m) => (moving.has(m.id) ? wanted.shift()! : m)) };
}

/** Um modo a pôr no cadastro. `index`: o lugar que ele tinha (desfazer uma exclusão); sem ele, vai para o fim. */
export interface ModeToAdd {
  mode: Mode;
  index?: number;
}

/** Os modos de `ids` com o lugar de cada um, para desfazer a exclusão com addModes. */
export function takeModes(s: Setup, ids: string[]): ModeToAdd[] {
  return s.modes.flatMap((mode, index) => (ids.includes(mode.id) ? [{ mode, index }] : []));
}

/** Compara nomes de modo como o PC (ModeKeys.Normalize): sem acentos, maiúsculas nem espaços repetidos. */
export const sameName = (a: string, b: string) => {
  const plain = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
  return plain(a) === plain(b);
};

/**
 * Acrescenta modos sem mexer nos que já existem: um id que já está no cadastro é pulado, um nome usado ganha um número e uma
 * tecla usada fica de fora.
 */
export function addModes(s: Setup, added: ModeToAdd[]): Setup {
  const modes = [...s.modes];
  for (const { mode, index } of added) {
    if (mode.id && modes.some((m) => m.id === mode.id)) continue;
    const base = mode.name.trim();
    let name = base;
    for (let n = 2; modes.some((m) => sameName(m.name, name)); n++) name = `${base} ${n}`;
    const key = mode.hotkey?.toLowerCase();
    const taken = !!key && (modes.some((m) => m.hotkey?.toLowerCase() === key) || s.power?.shutdownHotkey?.toLowerCase() === key);
    modes.splice(index ?? modes.length, 0, { ...mode, name, hotkey: taken ? null : mode.hotkey });
  }
  return { ...s, modes };
}

export function setMonitorInput(s: Setup, monitorId: string, computerId: string, code: number | null): Setup {
  return {
    ...s,
    monitors: s.monitors.map((m) => (m.id === monitorId ? { ...m, inputs: { ...m.inputs, [computerId]: code } } : m)),
  };
}

/** Tira o monitor do cadastro e do `desk` dos modos. */
export function removeMonitor(s: Setup, monitorId: string): Setup {
  return {
    ...s,
    monitors: s.monitors.filter((m) => m.id !== monitorId),
    modes: s.modes.map((mode) => {
      const desk = { ...mode.desk };
      delete desk[monitorId];
      return { ...mode, desk };
    }),
  };
}

/** Nome vazio vira "Mac" ou "Windows"; nome repetido ganha um número. */
export function addComputer(s: Setup, kind: ComputerKind, wanted = ''): Setup {
  const base = wanted.trim() || (kind === 'mac' ? 'Mac' : 'Windows');
  const taken = new Set(s.computers.map((c) => c.name));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return { ...s, computers: [...s.computers, { id: newId(), name, kind }] };
}

/** Nome vazio mantém o antigo. */
export function renameComputer(s: Setup, id: string, name: string): Setup {
  const trimmed = name.trim();
  if (!trimmed) return { ...s, computers: s.computers.map((c) => ({ ...c })) };
  return { ...s, computers: s.computers.map((c) => (c.id === id ? { ...c, name: trimmed } : { ...c })) };
}

/** Tira o computador, os modos dele, os códigos dele nos monitores e as entradas de `desk` que apontam para ele. */
export function removeComputer(s: Setup, id: string): Setup {
  return {
    ...s,
    computers: s.computers.filter((c) => c.id !== id),
    monitors: s.monitors.map((m) => {
      const inputs = { ...m.inputs };
      delete inputs[id];
      return { ...m, inputs };
    }),
    modes: s.modes
      .filter((mode) => mode.computerId !== id)
      .map((mode) => ({
        ...mode,
        desk: Object.fromEntries(Object.entries(mode.desk).filter(([, to]) => to !== id)),
      })),
  };
}

/** A saída escolhida vira a 1ª da lista do modo, sem repetir id nem nome. */
export function putAudioFirst(s: Setup, modeId: string, device: NamedRef): Setup {
  return {
    ...s,
    modes: s.modes.map((mode) => {
      if (mode.id !== modeId) return mode;
      const rest = (mode.audio ?? []).filter((a) => a.id !== device.id && a.name !== device.name);
      return { ...mode, audio: [{ id: device.id, name: device.name }, ...rest] };
    }),
  };
}
