import { emptyMode } from '../modes';
import type { AgentAudioDevice, AgentDisplay, Computer, ComputerKind, Mode, ModeRunResult, NamedRef, Setup } from '../types';

/** O que a pessoa diz que tem. O primeiro computador é sempre um Windows: é ele que troca as telas. */
export interface DemoParts {
  computers: ComputerKind[];
  monitors: number;
  tvs: number;
}

export interface DemoTv {
  /** Id no agente (o mesmo de GET /tv/search). */
  id: string;
  name: string;
  displayId: string;
  input: number;
  /** Esquecida: continua na mesa, mas o PC não a controla. */
  paired: boolean;
  on: boolean;
}

/** O PC de mentira inteiro: o cadastro e o que ele "enxerga" agora. É o que fica guardado no celular. */
export interface DemoWorld {
  parts: DemoParts;
  setup: Setup;
  displays: AgentDisplay[];
  audio: AgentAudioDevice[];
  /** Entrada que cada monitor mostra agora. */
  inputs: Record<string, number>;
  tvs: DemoTv[];
  on: boolean;
  history: ModeRunResult[];
}

export const LIMITS = { computers: 4, monitors: 4, tvs: 2 } as const;
export const DEFAULT_PARTS: DemoParts = { computers: ['windows', 'mac'], monitors: 2, tvs: 0 };

const DEMO_URL = 'demo:pc';
export const DEMO_PC_ID = 'demo-pc';
/** O pareamento da demonstração: api.ts e identity.ts reconhecem o endereço e nunca usam a rede. */
export const demoComputer: Computer = { id: 'demo', name: 'PC', kind: 'windows', agentUrl: DEMO_URL, token: '', agentId: DEMO_PC_ID, hostname: 'pc-de-exemplo' };
export const isDemo = (c: Pick<Computer, 'agentUrl'>): boolean => c.agentUrl === DEMO_URL;

/** DP1 para o PC; HDMI 1, HDMI 2 e DP2 para os outros. */
export const DEMO_INPUTS = [0x0f, 0x11, 0x12, 0x10];
export const HEADSET: NamedRef = { id: 'demo-som-headset', name: 'Speakers (Headset)' };
const hdmiSound = (display: NamedRef): NamedRef => ({ id: `demo-som-${display.id}`, name: `${display.name} (NVIDIA High Definition Audio)` });

function computerNames(kinds: ComputerKind[]): string[] {
  const used: Record<string, number> = {};
  return kinds.map((kind, i) => {
    const base = i === 0 ? 'PC' : kind === 'mac' ? 'Mac' : 'Outro PC';
    used[base] = (used[base] ?? 0) + 1;
    return used[base] === 1 ? base : `${base} ${used[base]}`;
  });
}

export function buildWorld(parts: DemoParts): DemoWorld {
  const names = computerNames(parts.computers);
  const computers = parts.computers.map((kind, i) => ({ id: i === 0 ? DEMO_PC_ID : `demo-computador-${i + 1}`, name: names[i], kind }));
  const monitors = Array.from({ length: parts.monitors }, (_, i) => ({
    id: `DEMO-MONITOR-${i + 1}`,
    model: `Monitor ${i + 1}`,
    supportedInputs: [...DEMO_INPUTS],
    inputs: Object.fromEntries(computers.map((c, n) => [c.id, DEMO_INPUTS[n]])),
  }));
  const tvs: DemoTv[] = Array.from({ length: parts.tvs }, (_, i) => ({
    id: `demo-tv-${i + 1}`,
    name: i === 0 ? 'TV da sala' : 'TV do quarto',
    displayId: `DEMO-TV-${i + 1}`,
    input: 1,
    paired: true,
    on: false,
  }));
  const screens: NamedRef[] = [...monitors.map((m) => ({ id: m.id, name: m.model })), ...tvs.map((t) => ({ id: t.displayId, name: t.name }))];

  return {
    parts,
    setup: { version: 1, revision: 1, computers, monitors, modes: readyModes(computers.map((c) => c.id), screens.slice(0, monitors.length), tvs), power: { deskToMacOnShutdown: true, shutdownHotkey: null } },
    displays: screens.map((s, i) => ({
      ...s,
      manufacturer: i < monitors.length ? 'ACM' : 'GSM',
      connection: i < monitors.length ? 'DisplayPort' : 'HDMI',
      active: i < monitors.length,
      primary: i === 0,
    })),
    audio: [
      { ...HEADSET, state: 'active', isDefault: true },
      ...screens.map((s, i): AgentAudioDevice => ({ ...hdmiSound(s), state: i < monitors.length ? 'active' : 'unplugged', isDefault: false })),
    ],
    inputs: Object.fromEntries(monitors.map((m) => [m.id, DEMO_INPUTS[0]])),
    tvs,
    on: true,
    history: [],
  };
}

/** Só os modos que fazem sentido com o que a pessoa tem. Nenhum repete o que o botão da Mesa já faz. */
function readyModes(computers: string[], monitors: NamedRef[], tvs: DemoTv[]): Mode[] {
  const [pc, other] = computers;
  const [tv] = tvs;
  /** Com uma TV, o campo de sempre; com mais, a ação de cada uma. `on` null = todas desligam. */
  const tvField = (on: DemoTv | null): Partial<Mode> => {
    if (tvs.length === 0) return {};
    if (tvs.length === 1) return { tv: on ? 'on' : 'off' };
    const order = [...tvs].sort((a, b) => Number(b === on) - Number(a === on));
    return { tvs: Object.fromEntries(order.map((t) => [t.id, t === on ? 'on' : 'off'])) };
  };
  const desk = (to: (i: number) => string) => Object.fromEntries(monitors.map((m, i) => [m.id, to(i)]));
  const mode = (id: string, name: string, computerId: string, over: Partial<Mode>): Mode => ({ ...emptyMode(computerId), id, name, ...over });
  const modes: Mode[] = [
    mode('jogar-na-mesa', 'Jogar na mesa', pc, {
      desk: desk(() => pc),
      screens: { on: monitors, primary: monitors[0].id },
      audio: [HEADSET],
      steam: 'open',
      ...tvField(null),
    }),
  ];
  if (tv) {
    for (const one of tvs) {
      const screen = { id: one.displayId, name: one.name };
      const [id, name] = tvs.length === 1 ? ['jogar-na-tv', 'Jogar na TV'] : [`jogar-na-${one.name.toLowerCase().replace(/ /g, '-')}`, `Jogar na ${one.name}`];
      modes.push(
        mode(id, name, pc, {
          desk: other ? desk(() => other) : {},
          screens: { on: [screen], primary: screen.id },
          audio: [hdmiSound(screen)],
          steam: 'open',
          ...tvField(one),
        }),
      );
    }
    if (other) modes.push(mode('trabalhar', 'Trabalhar', other, { desk: desk(() => other), audio: [HEADSET], ...tvField(null) }));
  }
  if (monitors.length >= 2) {
    if (other) modes.push(mode('dividir-a-mesa', 'Dividir a mesa', pc, { desk: desk((i) => computers[i % computers.length]) }));
    modes.push(mode('foco', 'Foco', pc, { desk: { [monitors[0].id]: pc }, screens: { on: [monitors[0]], primary: monitors[0].id } }));
  }
  return modes;
}
