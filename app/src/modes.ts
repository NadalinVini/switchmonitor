import type { AgentStatus, Mode, ModeRunResult, NamedRef, Setup, SetupMonitor, StepResult, TvAction } from './types';

/**
 * Nome curto da saída de áudio: "ACME TV (NVIDIA High Definition Audio)" -> "ACME TV" e
 * "Speakers (Headset)" -> "Headset" (o Windows põe o aparelho entre parênteses).
 */
export function audioShort(name: string): string {
  const device = /^(?:speakers?|headphones?|headset|alto-falantes?|fones? de ouvido)\s*\((.+)\)\s*$/i.exec(name)?.[1];
  if (device && !/^(NVIDIA|Realtek|Intel|AMD)\b/i.test(device)) return device.trim();
  return name.replace(/\s*\((NVIDIA|Realtek|Intel|AMD)[^)]*\)\s*$/i, '').trim() || name;
}

/** O que o modo faz com as TVs. `id` null = a primeira (o campo `tv`, de quem tem uma TV só). */
export function tvActions(mode: Mode): { id: string | null; action: TvAction }[] {
  const several = Object.entries(mode.tvs ?? {});
  if (several.length > 0) return several.map(([id, action]) => ({ id, action }));
  return mode.tv ? [{ id: null, action: mode.tv }] : [];
}

/** O que o modo faz com a TV `id`. `connected`: ids das TVs do PC, na ordem; o campo `tv` vale para a primeira. */
export function tvActionOf(mode: Mode, id: string, connected: string[]): TvAction | null {
  if (Object.keys(mode.tvs ?? {}).length > 0) return mode.tvs![id] ?? null;
  return connected.length === 0 || connected[0] === id ? (mode.tv ?? null) : null;
}

/** Muda a ação de uma TV. Com uma TV só, usa o campo `tv`; com mais, `tvs`, sem as TVs que não existem mais. */
export function withTvAction(mode: Mode, id: string, action: TvAction | null, connected: string[]): Mode {
  // Um agente anterior à 0.12.0 não manda o campo `tvs`, e não o recebe.
  const none = mode.tvs === undefined ? {} : { tvs: null };
  if (connected.length <= 1) return { ...mode, ...none, tv: action };
  const next = Object.fromEntries(connected.map((c) => [c, c === id ? action : tvActionOf(mode, c, connected)] as const).filter((e): e is [string, TvAction] => e[1] !== null));
  return { ...mode, tv: null, tvs: Object.keys(next).length > 0 ? next : null };
}

/** "Liga a TV", "Liga uma TV e desliga a outra"… o cadastro não guarda o nome das TVs. */
export function tvSummary(mode: Mode): string | null {
  const actions = tvActions(mode);
  const n = (a: TvAction) => actions.filter((x) => x.action === a).length;
  if (actions.length === 0) return null;
  if (actions.length === 1) return n('on') ? 'Liga a TV pela rede' : 'Desliga a TV';
  if (n('off') === 0) return `Liga ${n('on')} TVs pela rede`;
  if (n('on') === 0) return `Desliga ${n('off')} TVs`;
  return n('off') === 1 && n('on') === 1 ? 'Liga uma TV e desliga a outra' : `Liga ${n('on')} e desliga ${n('off')} TVs`;
}

export function emptyMode(computerId: string): Mode {
  return { id: '', name: '', computerId, desk: {}, screens: null, audio: null, steam: null, hydra: null, tv: null, hotkey: null };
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

  if (mode.hydra === 'open') parts.push('Hydra: abrir');
  else if (mode.hydra === 'close') parts.push('Hydra: fechar');

  const tvs = tvActions(mode);
  if (tvs.length === 1) parts.push(tvs[0].action === 'on' ? 'TV: ligar' : 'TV: desligar');
  else if (tvs.length > 1) parts.push(tvSummary(mode)!.toLowerCase().replace(/tvs?/g, (m) => m.replace('tv', 'TV')));

  return parts.length > 0 ? parts.join(' · ') : 'não muda nada';
}

/**
 * Milissegundos de um `at` do agente (ISO 8601 com fuso). O .NET grava até 7 casas na fração de segundo
 * (`2026-12-21T01:56:50.9470627-03:00`) e o Hermes do iPhone pode devolver NaN para mais de 3: a fração passa a
 * ter exatamente 3 casas antes do Date.parse. NaN se mesmo assim não der para ler.
 */
export function parseAt(at: string): number {
  return Date.parse(at.replace(/(:\d{2})\.(\d+)/, (_m, sec: string, frac: string) => `${sec}.${frac.slice(0, 3).padEnd(3, '0')}`));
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

/** O modo não muda nada (mesma regra do agente): sem monitores, telas, som, TV, Steam nem Hydra. */
export function modeChangesNothing(mode: Mode): boolean {
  return (
    Object.keys(mode.desk).length === 0 &&
    mode.screens === null &&
    (mode.audio === null || mode.audio.length === 0) &&
    mode.steam === null &&
    !mode.hydra &&
    tvActions(mode).length === 0
  );
}

/** Primeiro motivo pelo qual o modo não pode ser salvo, ou null. */
export function modeProblem(mode: Mode): string | null {
  if (!mode.name.trim()) return 'Dê um nome ao modo.';
  if (mode.screens && mode.screens.on.length === 0) return 'Escolha pelo menos uma tela, ou "Não mexer".';
  if (modeChangesNothing(mode)) return 'Escolha pelo menos uma coisa para o modo mudar.';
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

/**
 * O modo é só uma posição da mesa: sem telas, som, TV, Steam nem Hydra, e manda todos os monitores que cita para o mesmo
 * computador, citando todos os que têm entrada para ele. Esses modos saem da grade de Telas (a Mesa faz o mesmo).
 */
export function isDeskPosition(mode: Mode, setup: Setup): boolean {
  if (mode.screens !== null || (mode.audio !== null && mode.audio.length > 0) || mode.steam !== null || mode.hydra || tvActions(mode).length > 0) return false;
  const targets = Object.values(mode.desk);
  if (targets.length === 0 || targets.some((to) => to !== targets[0])) return false;
  const to = targets[0];
  return setup.monitors.filter((m) => m.inputs[to] != null).every((m) => mode.desk[m.id] === to);
}

/**
 * Computador dono ("Aparece em") do modo ativo: é ele que a Mesa marca, mesmo que o modo mande os monitores para outro
 * (ex.: "Jogar na TV", do PC, com os monitores no Mac). Só contam modos da grade que mexem em telas ou monitores: um modo
 * só de som não diz quem está em uso. null = nenhum modo ativo, ou ativos de computadores diferentes.
 */
export function activeModeOwner(setup: Setup, activeModes: string[]): string | null {
  const owners = new Set(
    setup.modes
      .filter((m) => activeModes.includes(m.id) && !isDeskPosition(m, setup) && (m.screens !== null || Object.keys(m.desk).length > 0))
      .map((m) => m.computerId),
  );
  return owners.size === 1 ? [...owners][0] : null;
}

/** Os dois modos mexem no mesmo assunto (telas ou monitores, ou som): aplicar um tira o outro do ar. */
function sameSubject(a: Mode, b: Mode): boolean {
  const screens = (m: Mode) => m.screens !== null || Object.keys(m.desk).length > 0;
  const audio = (m: Mode) => m.audio !== null && m.audio.length > 0;
  return (screens(a) && screens(b)) || (audio(a) && audio(b));
}

/**
 * Estado do PC logo depois de um modo dar certo, sem esperar o /status (a leitura DDC leva uns 2 s, e até lá o modo
 * anterior continuaria aceso ao lado do novo). Vale até a próxima leitura, que traz o estado de verdade.
 */
export function statusAfterMode(status: AgentStatus, setup: Setup, result: ModeRunResult, selfId: string | undefined): AgentStatus {
  const mode = setup.modes.find((m) => m.id === result.modeId);
  if (!mode || !result.ok) return status;

  const kept = status.activeModes.filter((id) => {
    const other = setup.modes.find((m) => m.id === id);
    return id !== mode.id && !!other && !sameSubject(mode, other);
  });
  const next = { ...status, activeModes: [...kept, mode.id] };
  // Monitor pulado (sem cabo no PC): não dá para saber daqui qual trocou.
  if (result.steps.some((s) => s.kind === 'input' && s.status !== 'ok')) return next;

  const sent = new Map<string, number>();
  for (const monitor of setup.monitors) {
    // Mesma regra do agente: tela da mesa ligada por um modo do PC mostra o PC, mesmo sem escolha no modo.
    const implied = mode.computerId === selfId && mode.screens?.on.some((s) => s.id === monitor.id) ? selfId : undefined;
    const to = mode.desk[monitor.id] ?? implied;
    const input = to === undefined ? null : monitor.inputs[to];
    if (input != null) sent.set(monitor.id, input);
  }
  return {
    ...next,
    monitors: status.monitors.map((m) => (sent.has(m.id) ? { ...m, currentInput: sent.get(m.id)! } : m)),
    desk: [...(status.desk ?? []).filter((d) => !sent.has(d.monitorId)), ...[...sent].map(([monitorId, input]) => ({ monitorId, input, at: result.at }))],
  };
}

/** Computador que o monitor mostra agora, pela entrada lida no PC (byte baixo). null = sem leitura; undefined = entrada sem dono. */
export function monitorOwner(monitor: SetupMonitor, currentInput: number | null): string | null | undefined {
  if (currentInput === null) return null;
  const low = currentInput & 0xff;
  return Object.keys(monitor.inputs).find((id) => monitor.inputs[id] === low);
}

/** Nome curto do modelo: "ACME Monitor1" -> "Monitor1". */
export function shortModel(model: string): string {
  const parts = model.trim().split(/\s+/);
  return parts.length > 1 && /^(dell|lg|samsung|asus|aoc|benq|acer|hp|msi|lenovo|philips|viewsonic|gigabyte)$/i.test(parts[0])
    ? parts.slice(1).join(' ')
    : model.trim();
}
