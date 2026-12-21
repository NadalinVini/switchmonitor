import type { Mode, NamedRef, Setup, StepResult } from './types';

/** Nome curto da saída de áudio: "LG TV SSCR2 (NVIDIA High Definition Audio)" -> "LG TV SSCR2". */
export function audioShort(name: string): string {
  return name.replace(/\s*\((NVIDIA|Realtek|Intel|AMD)[^)]*\)\s*$/i, '').trim() || name;
}

export function emptyMode(computerId: string): Mode {
  return { id: '', name: '', computerId, desk: {}, screens: null, audio: null, steam: null };
}

/** Resumo de uma linha do que o modo muda. */
export function modeSummary(mode: Mode, setup: Setup): string {
  const parts: string[] = [];

  const computerName = (id: string) => setup.computers.find((c) => c.id === id)?.name ?? id;
  const desk = setup.monitors.filter((m) => mode.desk[m.id] !== undefined).map((m) => ({ model: m.model, to: mode.desk[m.id] }));
  if (desk.length > 0) {
    if (desk.every((d) => d.to === desk[0].to)) {
      parts.push(`mesa → ${computerName(desk[0].to)}`);
    } else {
      parts.push(desk.map((d) => `${d.model} → ${computerName(d.to)}`).join(', '));
    }
  }

  if (mode.screens) parts.push(`telas: ${mode.screens.on.map((s) => s.name).join(' + ')}`);

  if (mode.audio && mode.audio.length > 0) {
    const extra = mode.audio.length - 1;
    parts.push(`som: ${audioShort(mode.audio[0].name)}${extra > 0 ? ` (+${extra})` : ''}`);
  }

  if (mode.steam === 'open') parts.push('Steam: abrir');
  else if (mode.steam === 'close') parts.push('Steam: fechar');

  return parts.length > 0 ? parts.join(' · ') : 'não muda nada';
}

export function stepLine(step: StepResult): string {
  const fallback = step.status === 'ok' ? 'ok' : step.status === 'skip' ? 'pulado' : 'falhou';
  return `${step.label}: ${step.message ?? fallback}`;
}

export function originLabel(origin: string): string {
  switch (origin) {
    case 'app':
      return 'app';
    case 'hotkey':
      return 'tecla';
    case 'cli':
      return 'comando';
    case 'box':
      return 'caixa';
    case 'iphone':
      return 'iPhone';
    case 'tray':
      return 'bandeja';
    default:
      return 'outro';
  }
}

/** Primeiro motivo pelo qual o modo não pode ser salvo, ou null. */
export function modeProblem(mode: Mode): string | null {
  if (!mode.name.trim()) return 'Dê um nome ao modo.';
  if (mode.screens && mode.screens.on.length === 0) return 'Escolha pelo menos uma tela, ou "Não mexer".';
  const changesSomething =
    Object.keys(mode.desk).length > 0 || mode.screens !== null || (mode.audio !== null && mode.audio.length > 0) || mode.steam !== null;
  if (!changesSomething) return 'Escolha pelo menos uma coisa para o modo mudar.';
  return null;
}

export interface ModeWarning {
  monitorId: string;
  text: string;
  fix: { computerId: string; label: string } | null;
}

/**
 * Avisos de monitores conectados ao PC que o modo deixa de fora das telas ligadas.
 * `connected`: ids dos monitores do cadastro que o PC enxerga agora.
 */
export function modeWarnings(mode: Mode, setup: Setup, selfId: string, connected: string[]): ModeWarning[] {
  const screens = mode.screens;
  if (!screens) return [];
  const warnings: ModeWarning[] = [];
  for (const monitor of setup.monitors) {
    if (!connected.includes(monitor.id)) continue;
    if (screens.on.some((s: NamedRef) => s.id === monitor.id)) continue;
    const target = mode.desk[monitor.id];
    if (target === undefined) {
      const other = setup.computers.find((c) => c.id !== selfId && monitor.inputs[c.id] != null);
      warnings.push({
        monitorId: monitor.id,
        text: `${monitor.model} fica desligado no PC e continua na entrada atual.`,
        fix: other ? { computerId: other.id, label: `Mandar para o ${other.name}` } : null,
      });
    } else if (target === selfId) {
      warnings.push({
        monitorId: monitor.id,
        text: `${monitor.model} vai mostrar o PC, mas a tela dele fica desligada neste modo.`,
        fix: null,
      });
    }
  }
  return warnings;
}
