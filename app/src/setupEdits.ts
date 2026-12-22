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
