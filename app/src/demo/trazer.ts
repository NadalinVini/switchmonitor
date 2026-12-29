import { isDeskPosition, modeChangesNothing, tvActions } from '../modes';
import { addComputer, addModes } from '../setupEdits';
import type { AgentAudioDevice, AgentDisplay, Mode, NamedRef, Setup } from '../types';
import { buildWorld, HEADSET, LIMITS, type DemoWorld } from './montar';

/** O que o PC de verdade informa. */
export interface RealPc {
  /** Id deste PC no cadastro dele. */
  selfId: string;
  setup: Setup;
  displays: AgentDisplay[];
  audio: AgentAudioDevice[];
  /** TVs conectadas ao PC, quando o agente sabe lidar com mais de uma. */
  tvs?: { id: string; displayId: string | null }[];
}

/** Aparelho do exemplo -> aparelho de verdade. `null` = "Não tenho"; `undefined` = falta escolher. */
type Matches = Record<string, string | null | undefined>;

export interface Choice {
  monitors: Matches;
  /** `add` = acrescentar este computador ao cadastro do PC. */
  computers: Matches;
  /** Telas que não são monitores do cadastro: a TV. */
  screens: Matches;
  audio: Matches;
}

export interface Needs {
  monitors: string[];
  computers: string[];
  screens: string[];
  audio: string[];
}

export interface Conversion {
  setup: Setup;
  /** Nomes com que os modos ficaram no PC. */
  created: string[];
  /** Dos criados, os que tinham som no exemplo e vieram sem: falta a pessoa escolher a saída. */
  silent: string[];
  /** Dos criados, os que ligam ou desligam mais de uma TV e esperam elas serem conectadas ao PC. */
  tvPending: string[];
  dropped: { name: string; reason: string }[];
}

const demoSelf = (demo: DemoWorld) => demo.setup.computers[0].id;
const chosen = (demo: DemoWorld, modeIds: string[]) => demo.setup.modes.filter((m) => modeIds.includes(m.id));

/** Os aparelhos do exemplo que os modos marcados usam, na ordem do exemplo. */
export function needsOf(demo: DemoWorld, modeIds: string[]): Needs {
  const modes = chosen(demo, modeIds);
  const used = {
    monitors: new Set(modes.flatMap((m) => [...Object.keys(m.desk), ...(m.screens?.on.map((s) => s.id) ?? [])])),
    computers: new Set(modes.flatMap((m) => [m.computerId, ...Object.values(m.desk)])),
    audio: new Set(modes.flatMap((m) => m.audio?.map((a) => a.id) ?? [])),
  };
  const tvIds = new Set(modes.flatMap((m) => tvActions(m).map((t) => t.id ?? demo.tvs[0]?.id)));
  return {
    monitors: demo.setup.monitors.map((m) => m.id).filter((id) => used.monitors.has(id)),
    computers: demo.setup.computers.map((c) => c.id).filter((id) => id !== demoSelf(demo) && used.computers.has(id)),
    screens: demo.tvs.map((t) => t.displayId).filter((id, i) => used.monitors.has(id) || tvIds.has(demo.tvs[i].id)),
    audio: demo.audio.map((a) => a.id).filter((id) => used.audio.has(id)),
  };
}

/** Telas do PC que não são monitores do cadastro. */
export const extraScreens = (pc: RealPc): AgentDisplay[] => pc.displays.filter((d) => !pc.setup.monitors.some((m) => m.id === d.id));

/** A mesma regra do agente (TvRules.cs): LG e "TV" no nome. */
const tvScreens = (pc: RealPc) => extraScreens(pc).filter((d) => d.manufacturer === 'GSM' && /(^|[ -])TV([ -]|$)/i.test(d.name));

/**
 * A saída de som de uma tela: o Windows põe o nome da tela na frente ("ACME TV (NVIDIA High Definition Audio)"). Com a tela
 * fora de uso a saída nem aparece na lista: null, para criar o modo sem som em vez de esperar uma escolha impossível.
 * undefined = a própria tela ainda não foi escolhida.
 */
export function soundOf(pc: RealPc, screenId: string | null | undefined): string | null | undefined {
  if (screenId === undefined) return undefined;
  const name = pc.displays.find((d) => d.id === screenId)?.name.toLowerCase();
  return (name && pc.audio.find((a) => a.name.toLowerCase().startsWith(name))?.id) || null;
}

/** Preenche o que dá para saber sem perguntar. Onde não há certeza, fica `undefined`. */
export function guessChoice(demo: DemoWorld, pc: RealPc): Choice {
  const monitors: Matches = Object.fromEntries(demo.setup.monitors.map((m, i) => [m.id, pc.setup.monitors[i]?.id ?? null]));

  const free = pc.setup.computers.filter((c) => c.id !== pc.selfId);
  const computers: Matches = {};
  for (const c of demo.setup.computers.slice(1)) {
    const i = free.findIndex((f) => f.kind === c.kind);
    computers[c.id] = i < 0 ? 'add' : free.splice(i, 1)[0].id;
  }

  // Uma de cada lado: é ela. Com mais, só a pessoa sabe qual é qual.
  const candidates = tvScreens(pc);
  const only = demo.tvs.length === 1 && candidates.length === 1 ? candidates[0].id : undefined;
  const screens: Matches = Object.fromEntries(demo.tvs.map((t) => [t.displayId, only]));

  // O som que está tocando agora, se não for o de uma tela.
  const fromScreen = new Set(pc.displays.map((d) => soundOf(pc, d.id)));
  const current = pc.audio.find((a) => a.isDefault && !fromScreen.has(a.id));
  const audio: Matches = { [HEADSET.id]: current?.id };
  for (const s of demo.displays) {
    const real = s.id in monitors ? monitors[s.id] : screens[s.id];
    const device = demo.audio.find((a) => a.id.endsWith(s.id));
    if (device) audio[device.id] = soundOf(pc, real);
  }
  return { monitors, computers, screens, audio };
}

const unique = <T>(items: T[]): T[] => [...new Set(items)];

/**
 * Os modos do exemplo com os aparelhos de verdade, acrescentados ao cadastro do PC. Nada do que já existe muda. Um aparelho
 * ainda por escolher conta como "Não tenho": quem chama decide se já pode gravar.
 */
export function convertModes(demo: DemoWorld, modeIds: string[], choice: Choice, pc: RealPc): Conversion {
  let setup = pc.setup;
  const dropped: Conversion['dropped'] = [];
  const converted: { mode: Mode; silent: boolean; tvPending: boolean }[] = [];
  /** Computadores acrescentados agora: id no exemplo -> id novo no cadastro. */
  const added: Record<string, string> = {};
  const demoMonitors = demo.setup.monitors.map((m) => m.id);
  // Monitores do PC que não têm par no exemplo: entram nos modos que usavam "todos os monitores".
  const matched = Object.values(choice.monitors);
  const spare = pc.setup.monitors.filter((m) => !matched.includes(m.id) && pc.displays.some((d) => d.id === m.id));

  const nameOf = (id: string): NamedRef => ({ id, name: pc.displays.find((d) => d.id === id)?.name ?? pc.setup.monitors.find((m) => m.id === id)?.model ?? id });

  for (const mode of chosen(demo, modeIds)) {
    let next = setup;
    const fresh: Record<string, string> = {};
    const computer = (id: string): string | null => {
      if (id === demoSelf(demo)) return pc.selfId;
      const to = choice.computers[id];
      if (to !== 'add') return to ?? null;
      if (added[id] ?? fresh[id]) return added[id] ?? fresh[id];
      const like = demo.setup.computers.find((c) => c.id === id)!;
      next = addComputer(next, like.kind, like.name);
      return (fresh[id] = next.computers.at(-1)!.id);
    };

    const owner = computer(mode.computerId);
    if (!owner) {
      dropped.push({ name: mode.name, reason: 'é de um computador que você não tem' });
      continue;
    }

    const desk: Record<string, string> = {};
    for (const [monitorId, to] of Object.entries(mode.desk)) {
      const real = choice.monitors[monitorId];
      const target = real ? computer(to) : null;
      if (real && target && !(real in desk)) desk[real] = target;
    }
    const targets = unique(Object.values(mode.desk));
    if (targets.length === 1 && demoMonitors.every((id) => id in mode.desk)) {
      const target = computer(targets[0]);
      if (target) for (const m of spare) desk[m.id] = target;
    }

    let screens: Mode['screens'] = null;
    if (mode.screens) {
      const real = (id: string) => (id in choice.monitors ? choice.monitors[id] : choice.screens[id]);
      const on = mode.screens.on.map((s) => real(s.id)).filter((id): id is string => !!id);
      const all = demoMonitors.every((id) => mode.screens!.on.some((s) => s.id === id));
      const ids = unique([...on, ...(all ? spare.map((m) => m.id) : [])]);
      if (on.length === 0) {
        dropped.push({ name: mode.name, reason: 'deixaria o PC sem nenhuma tela ligada' });
        continue;
      }
      const primary = mode.screens.primary ? real(mode.screens.primary) : null;
      screens = { on: ids.map(nameOf), primary: primary && ids.includes(primary) ? primary : ids[0] };
    }

    const audio = unique((mode.audio ?? []).map((a) => choice.audio[a.id]).filter((id): id is string => !!id)).flatMap((id) => {
      const device = pc.audio.find((a) => a.id === id);
      return device ? [{ id, name: device.name }] : [];
    });
    const tvs = tvActions(mode).flatMap(({ id, action }) => {
      const displayId = choice.screens[demo.tvs.find((t) => t.id === (id ?? demo.tvs[0].id))!.displayId];
      return displayId ? [{ action, id: pc.tvs?.find((t) => t.displayId === displayId)?.id }] : [];
    });
    // Com uma TV só, o campo de sempre, que qualquer agente entende. Com mais, cada uma pelo id que tem no PC.
    const several = tvs.length > 1 || (pc.tvs?.length ?? 0) > 1;
    const tvPending = several && tvs.some((t) => !t.id);
    const result: Mode = {
      ...mode,
      id: '',
      computerId: owner,
      desk,
      screens,
      audio: audio.length > 0 ? audio : null,
      tv: tvs.length === 1 && !several ? tvs[0].action : null,
    };
    if (several && !tvPending && tvs.length > 0) result.tvs = Object.fromEntries(tvs.map((t) => [t.id!, t.action]));
    else delete result.tvs;

    if (modeChangesNothing(result)) {
      dropped.push({ name: mode.name, reason: 'não mudaria nada' });
      continue;
    }
    if (isDeskPosition(result, next)) {
      dropped.push({ name: mode.name, reason: 'faria o mesmo que os botões de Monitores, na aba Telas' });
      continue;
    }
    converted.push({ mode: result, silent: !!mode.audio?.length && !result.audio, tvPending });
    setup = next;
    Object.assign(added, fresh);
  }

  const before = setup.modes.length;
  setup = addModes(setup, converted);
  const created = setup.modes.slice(before).map((m) => m.name);
  return { setup, created, silent: created.filter((_, i) => converted[i].silent), tvPending: created.filter((_, i) => converted[i].tvPending), dropped };
}

/** Um exemplo montado com o que o PC tem, para sugerir modos prontos a quem não fez a demonstração. */
export function suggestionFor(pc: RealPc): DemoWorld | null {
  if (pc.setup.monitors.length === 0) return null;
  const others = pc.setup.computers.filter((c) => c.id !== pc.selfId).map((c) => c.kind);
  return buildWorld({
    computers: ['windows', ...others.slice(0, LIMITS.computers - 1)],
    monitors: Math.min(pc.setup.monitors.length, LIMITS.monitors),
    tvs: Math.min(tvScreens(pc).length, LIMITS.tvs),
  });
}
