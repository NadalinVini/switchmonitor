import { modeProblem, tvActions } from '../modes';
import { sameName } from '../setupEdits';
import type { AgentHealth, AgentMonitor, AgentStatus, Mode, ModeRunResult, Setup, StepResult, TvAction, TvStatus } from '../types';
import { DEMO_INPUTS, DEMO_PC_ID, HEADSET, type DemoTv, type DemoWorld } from './montar';

export interface DemoReply {
  status: number;
  body: unknown;
}

/** Tempos de mentira, para parecer um PC de verdade. Nos testes, zero. */
interface Pace {
  lagMs: number;
  applyMs: number;
  bootMs: number;
}
const PACE: Pace = { lagMs: 150, applyMs: 1500, bootMs: 5000 };
const VERSION = { version: 'demonstração', api: 3 };
const HISTORY_MAX = 50;

const wait = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const fail = (status: number, error: string, more: object = {}): DemoReply => ({ status, body: { error, ...more } });

/**
 * O PC da demonstração: responde às rotas do agente (docs/arquitetura.md) dentro do app, com o mesmo formato e as mesmas
 * regras que aparecem na tela. Nada aqui usa a rede. As mudanças passam por `onChange`, para ficarem guardadas.
 */
export class DemoPc {
  world: DemoWorld;
  private readonly onChange: (world: DemoWorld) => void;
  private readonly pace: Pace;
  /** Um modo de cada vez, como no PC. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(world: DemoWorld, onChange: (world: DemoWorld) => void, pace: Pace = PACE) {
    this.world = world;
    this.onChange = onChange;
    this.pace = pace;
  }

  private set(change: Partial<DemoWorld>): void {
    this.world = { ...this.world, ...change };
    // Um reinício ou desligamento em andamento não pode gravar por cima da demonstração que veio depois.
    if (current === this) this.onChange(this.world);
  }

  /** null = desligado, como um PC que não responde. */
  async health(): Promise<AgentHealth | null> {
    await wait(this.pace.lagMs);
    return this.world.on ? { id: DEMO_PC_ID, os: 'windows', ...VERSION } : null;
  }

  powerOn(): void {
    setTimeout(() => this.set({ on: true }), this.pace.bootMs);
  }

  /** null = desligado. */
  async handle(method: string, target: string, body?: string): Promise<DemoReply | null> {
    await wait(this.pace.lagMs);
    if (!this.world.on) return null;
    const path = target.split('?')[0];
    const data = body ? (JSON.parse(body) as Record<string, unknown>) : {};
    const reply = await this.route(method, path, data);
    return copy(reply);
  }

  private async route(method: string, path: string, data: Record<string, unknown>): Promise<DemoReply> {
    const { world } = this;
    const ok = (value: unknown): DemoReply => ({ status: 200, body: value });
    switch (`${method} ${path}`) {
      case 'GET /info':
        return ok({ id: DEMO_PC_ID, name: 'PC', os: 'windows', hostname: 'pc-de-exemplo', address: null, mac: null, ...VERSION });
      case 'GET /setup':
        return ok({ initialized: true, setup: world.setup });
      case 'PUT /setup':
        return this.save(data as unknown as Setup);
      case 'GET /status':
        return ok(this.status());
      case 'GET /audio':
        return ok(world.audio);
      case 'GET /history':
        return ok(world.history);
      case 'POST /mode':
        return ok(this.setAudio(String(data.audioDeviceId)));
      case 'POST /power/shutdown':
        return ok(this.shutdown());
      case 'POST /power/restart':
        this.set({ on: false });
        this.powerOn();
        return ok({ ok: true, error: null });
      case 'GET /tv':
        return ok(this.tvStatus());
      case 'POST /tv/search':
        await wait(this.pace.applyMs);
        return ok(world.tvs.map((t) => ({ id: t.id, name: t.name })));
      case 'POST /tv/pair':
        await wait(this.pace.applyMs);
        return this.changeTv(String(data.id), { paired: true, on: true });
      case 'PUT /tv/input':
        return this.changeTv(world.tvs[0]?.id, { input: (data.input as number | null) ?? 1 });
      case 'DELETE /tv':
        return this.changeTv(world.tvs[0]?.id, { paired: false });
      case 'POST /tv/power': {
        await wait(this.pace.applyMs);
        const step = this.tvStep(data.action as TvAction);
        return ok({ status: step.status, message: step.message });
      }
      case 'GET /tvs':
        return ok(this.tvList());
    }
    const mode = /^\/modes\/([^/]+)\/apply$/.exec(path);
    if (method === 'POST' && mode) return this.apply(decodeURIComponent(mode[1]));
    const tv = /^\/tvs\/([^/]+)(\/input|\/power)?$/.exec(path);
    if (tv) return this.oneTv(method, decodeURIComponent(tv[1]), tv[2] ?? '', data);
    const monitor = /^\/monitors\/([^/]+)\/input$/.exec(path);
    if (method === 'POST' && monitor) return this.setInput(decodeURIComponent(monitor[1]), Number(data.input));
    return fail(404, 'Isso não existe na demonstração.');
  }

  private status(): AgentStatus {
    const { setup, displays, audio, inputs } = this.world;
    const on = new Set(displays.filter((d) => d.active).map((d) => d.id));
    // Como no PC: uma tela desligada no Windows não responde ao DDC, e vale a última entrada mandada (`desk`).
    const monitors: AgentMonitor[] = setup.monitors
      .filter((m) => on.has(m.id))
      .map((m) => ({ id: m.id, manufacturer: 'ACM', model: m.model, serial: m.id, connection: 'DisplayPort', ddc: true, currentInput: inputs[m.id], supportedInputs: m.supportedInputs }));
    return {
      locked: false,
      activeModes: setup.modes.filter((m) => this.isActive(m)).map((m) => m.id),
      displays,
      displaysError: null,
      audio,
      monitors,
      hotkeys: setup.modes.flatMap((m) => (m.hotkey ? [{ modeId: m.id, hotkey: m.hotkey, registered: true, error: null }] : [])),
      desk: setup.monitors.map((m) => ({ monitorId: m.id, input: inputs[m.id], at: new Date().toISOString() })),
    };
  }

  /** A mesma comparação do agente (LiveRules.cs): telas, som e monitores; TV, Steam e Hydra não contam. */
  private isActive(mode: Mode): boolean {
    const { setup, displays, audio, inputs } = this.world;
    let checks = 0;
    if (mode.screens) {
      for (const s of mode.screens.on) {
        const monitor = setup.monitors.find((m) => m.id === s.id);
        if (monitor && inputs[monitor.id] !== monitor.inputs[mode.computerId]) return false;
      }
      const wanted = mode.screens.on.filter((s) => displays.some((d) => d.id === s.id)).map((s) => s.id);
      const active = displays.filter((d) => d.active).map((d) => d.id);
      if (wanted.length === 0 || wanted.length !== active.length || !wanted.every((id) => active.includes(id))) return false;
      const { primary } = mode.screens;
      if (primary && wanted.includes(primary) && !displays.some((d) => d.id === primary && d.primary)) return false;
      checks++;
    }
    if (mode.audio) {
      const current = audio.find((d) => d.isDefault);
      if (!mode.audio.some((a) => a.id === current?.id)) return false;
      checks++;
    }
    for (const [monitorId, computerId] of Object.entries(mode.desk)) {
      const want = setup.monitors.find((m) => m.id === monitorId)?.inputs[computerId];
      if (want == null) continue;
      if (want !== inputs[monitorId]) return false;
      checks++;
    }
    return checks > 0;
  }

  private apply(id: string): Promise<DemoReply> {
    const run = this.queue.then(async (): Promise<DemoReply> => {
      const mode = this.world.setup.modes.find((m) => m.id === id);
      if (!mode) return fail(404, `Modo "${id}" não existe.`);
      await wait(this.pace.applyMs);
      const result = this.run(mode);
      this.set({ history: [result, ...this.world.history].slice(0, HISTORY_MAX) });
      return { status: 200, body: result };
    });
    this.queue = run.catch(() => {});
    return run;
  }

  /** Na ordem do agente: TV que liga, telas, entradas, som, Steam e Hydra, TV que desliga. */
  private run(mode: Mode): ModeRunResult {
    const { setup } = this.world;
    const steps: StepResult[] = [];
    const tvs = tvActions(mode).map((t) => ({ ...t, tv: t.id === null ? this.world.tvs[0] : this.world.tvs.find((x) => x.id === t.id) }));
    const label = (tv: DemoTv | undefined) => (tvs.length > 1 && tv ? tv.name : 'TV');
    for (const t of tvs.filter((x) => x.action === 'on')) steps.push({ ...this.tvStep('on', t.tv), label: label(t.tv) });

    const wanted = mode.screens?.on.filter((s) => this.world.displays.some((d) => d.id === s.id)).map((s) => s.id) ?? null;
    const switched: { id: string; toSelf: boolean }[] = [];
    const inputSteps: StepResult[] = [];
    for (const monitor of setup.monitors) {
      const implied = mode.computerId === DEMO_PC_ID && wanted?.includes(monitor.id) ? DEMO_PC_ID : undefined;
      const to = mode.desk[monitor.id] ?? implied;
      if (!to) continue;
      const name = setup.computers.find((c) => c.id === to)?.name ?? to;
      const code = monitor.inputs[to];
      const label = `${monitor.model} → ${name}`;
      if (code == null) {
        inputSteps.push({ kind: 'input', label, status: 'skip', message: `sem entrada definida para ${name}`, reason: null });
        continue;
      }
      this.set({ inputs: { ...this.world.inputs, [monitor.id]: code } });
      switched.push({ id: monitor.id, toSelf: to === DEMO_PC_ID });
      inputSteps.push({ kind: 'input', label, status: 'ok', message: null, reason: null });
    }

    const before = this.world.displays.filter((d) => d.active).map((d) => d.id);
    const target = wanted ?? [...new Set([...before, ...switched.filter((s) => s.toSelf).map((s) => s.id)])];
    const changed = target.length !== before.length || target.some((id) => !before.includes(id));
    if (wanted?.length === 0) steps.push({ kind: 'screens', label: 'Telas', status: 'fail', message: 'Nenhuma tela deste modo está ligada a este PC.', reason: null });
    else {
      if (wanted || changed) steps.push({ kind: 'screens', label: 'Telas', status: 'ok', message: null, reason: null });
      this.setScreens(target, mode.screens?.primary ?? null);
    }
    steps.push(...inputSteps);

    if (mode.audio && mode.audio.length > 0) {
      const pick = mode.audio.map((a) => this.world.audio.find((d) => d.id === a.id && d.state === 'active')).find((d) => d !== undefined);
      if (pick) this.setAudio(pick.id);
      steps.push(
        pick
          ? { kind: 'audio', label: 'Som', status: 'ok', message: pick.name, reason: null }
          : { kind: 'audio', label: 'Som', status: 'fail', message: `Nenhuma saída de som deste modo está disponível; o som continua em ${this.world.audio.find((d) => d.isDefault)?.name}.`, reason: 'unavailable' },
      );
    }
    if (mode.steam) steps.push({ kind: 'steam', label: 'Steam Big Picture', status: 'ok', message: mode.steam === 'open' ? 'abrindo' : 'fechado', reason: null });
    if (mode.hydra) steps.push({ kind: 'hydra', label: 'Hydra Big Picture', status: 'ok', message: mode.hydra === 'open' ? 'abrindo' : 'fechado', reason: null });
    for (const t of tvs.filter((x) => x.action === 'off')) steps.push({ ...this.tvStep('off', t.tv), label: label(t.tv) });

    return { at: new Date().toISOString(), origin: 'app', modeId: mode.id, modeName: mode.name, ok: steps.every((s) => s.status !== 'fail'), locked: false, error: null, steps };
  }

  /** Liga só `ids`. A saída de som de uma tela some quando ela apaga; se era a que tocava, o som volta ao headset. */
  private setScreens(ids: string[], primary: string | null): void {
    const main = primary && ids.includes(primary) ? primary : (this.world.displays.find((d) => d.primary && ids.includes(d.id))?.id ?? ids[0]);
    const displays = this.world.displays.map((d) => ({ ...d, active: ids.includes(d.id), primary: d.id === main }));
    let audio = this.world.audio.map((a) => {
      const screen = displays.find((d) => a.id.endsWith(d.id));
      const on = !screen || screen.active;
      return { ...a, state: on ? ('active' as const) : ('unplugged' as const), isDefault: a.isDefault && on };
    });
    if (!audio.some((a) => a.isDefault)) audio = audio.map((a) => ({ ...a, isDefault: a.id === HEADSET.id }));
    this.set({ displays, audio });
  }

  private setAudio(id: string): { ok: boolean; displays: null; audio: { ok: boolean; error: string | null; deviceId: string; name: string | null; reason: string | null } } {
    const device = this.world.audio.find((a) => a.id === id && a.state === 'active');
    if (!device) return { ok: false, displays: null, audio: { ok: false, error: 'Essa saída está desconectada.', deviceId: id, name: null, reason: 'unavailable' } };
    this.set({ audio: this.world.audio.map((a) => ({ ...a, isDefault: a.id === id })) });
    return { ok: true, displays: null, audio: { ok: true, error: null, deviceId: id, name: device.name, reason: null } };
  }

  private async setInput(monitorId: string, input: number): Promise<DemoReply> {
    const monitor = this.world.setup.monitors.find((m) => m.id === monitorId);
    if (!monitor) return fail(404, `Monitor '${monitorId}' não está conectado a este PC.`);
    await wait(this.pace.applyMs / 3);
    this.set({ inputs: { ...this.world.inputs, [monitorId]: input } });
    return { status: 200, body: { monitorId, input, ok: true, attempts: 1, verified: true, error: null } };
  }

  private shutdown(): ModeRunResult {
    const { setup, displays } = this.world;
    const mac = setup.computers.find((c) => c.kind === 'mac');
    const steps: StepResult[] = [];
    if (mac && (setup.power?.deskToMacOnShutdown ?? true)) {
      for (const m of setup.monitors) {
        const code = m.inputs[mac.id];
        if (code == null || !displays.some((d) => d.id === m.id && d.active)) continue;
        this.set({ inputs: { ...this.world.inputs, [m.id]: code } });
        steps.push({ kind: 'input', label: `${m.model} → ${mac.name}`, status: 'ok', message: null, reason: null });
      }
    }
    const result: ModeRunResult = { at: new Date().toISOString(), origin: 'app', modeId: 'desligar', modeName: 'Desligar o PC', ok: true, locked: false, error: null, steps };
    this.set({ history: [result, ...this.world.history].slice(0, HISTORY_MAX) });
    setTimeout(() => this.set({ on: false }), this.pace.applyMs);
    return result;
  }

  // ---- TV ----

  private tvStatus(tv: DemoTv | undefined = this.world.tvs[0]): TvStatus {
    if (!tv?.paired) return { paired: false, name: null, input: null, detectedInput: null, reachable: null, needsPairing: false };
    return { paired: true, name: tv.name, input: tv.input, detectedInput: 1, reachable: tv.on, needsPairing: false, id: tv.id, displayId: tv.displayId };
  }

  private tvList(): TvStatus[] {
    return this.world.tvs.filter((t) => t.paired).map((t) => this.tvStatus(t));
  }

  private async oneTv(method: string, id: string, action: string, data: Record<string, unknown>): Promise<DemoReply> {
    const tv = this.world.tvs.find((t) => t.id === id && t.paired);
    if (!tv) return fail(404, 'Essa TV não está conectada.');
    if (method === 'PUT' && action === '/input') return this.changeTv(id, { input: (data.input as number | null) ?? 1 });
    if (method === 'POST' && action === '/power') {
      await wait(this.pace.applyMs);
      const step = this.tvStep(data.action as TvAction, tv);
      return { status: 200, body: { status: step.status, message: step.message } };
    }
    if (method === 'DELETE' && !action) {
      this.changeTv(id, { paired: false });
      return { status: 200, body: this.tvList() };
    }
    return fail(404, 'Isso não existe na demonstração.');
  }

  private changeTv(id: string | undefined, change: Partial<DemoTv>): DemoReply {
    if (!this.world.tvs.some((t) => t.id === id)) return fail(404, 'Nenhuma TV conectada.');
    this.set({ tvs: this.world.tvs.map((t) => (t.id === id ? { ...t, ...change } : t)) });
    return { status: 200, body: this.tvStatus(this.world.tvs.find((t) => t.id === id)) };
  }

  private tvStep(action: TvAction, tv: DemoTv | undefined = this.world.tvs[0]): StepResult {
    const step = (status: StepResult['status'], message: string | null): StepResult => ({ kind: 'tv', label: 'TV', status, message, reason: null });
    if (!tv?.paired) return step('skip', 'nenhuma TV conectada: conecte em Ajustes → TV');
    if (action === 'off' && !tv.on) return step('ok', 'já estava desligada');
    this.changeTv(tv.id, { on: action === 'on' });
    return step('ok', null);
  }

  // ---- Cadastro ----

  /** As regras do PUT /setup que a pessoa consegue encontrar pelo app (SetupRules.cs). */
  private save(incoming: Setup): DemoReply {
    const current = this.world.setup;
    if (incoming.revision !== current.revision) return fail(409, 'O cadastro mudou no PC. Recarregue e tente de novo.', { setup: current });
    const computers = incoming.computers.map((c) => ({ ...c, name: c.name.trim() }));
    const known = new Set(computers.map((c) => c.id));
    const monitors = incoming.monitors.map((m) => {
      const inputs = Object.fromEntries(Object.entries(m.inputs).filter(([id]) => known.has(id)));
      for (const c of computers) {
        if (c.id in inputs) continue;
        const free = DEMO_INPUTS.find((code) => !Object.values(inputs).includes(code));
        if (free !== undefined) inputs[c.id] = free;
      }
      return { ...m, inputs };
    });
    const monitorIds = new Set(monitors.map((m) => m.id));
    const modes: Mode[] = [];
    for (const m of incoming.modes) {
      const name = m.name.trim();
      const same = modes.find((x) => sameName(x.name, name));
      if (same) return fail(400, `Já existe um modo chamado "${same.name}".`);
      const desk = Object.fromEntries(Object.entries(m.desk).filter(([mon, to]) => monitorIds.has(mon) && known.has(to)));
      const mode = { ...m, name, desk, audio: m.audio?.length ? m.audio : null };
      const problem = known.has(m.computerId) ? modeProblem(mode) : 'O modo é de um computador que não está no cadastro.';
      if (problem) return fail(400, `O modo "${name}": ${problem}`);
      modes.push({ ...mode, id: m.id || newModeId(name, modes) });
    }
    const setup: Setup = { version: 1, revision: current.revision + 1, computers, monitors, modes, power: incoming.power ?? current.power };
    this.set({ setup });
    return { status: 200, body: { initialized: true, setup } };
  }
}

/** Como o PC cria o id de um modo novo: "Jogar na TV" vira "jogar-na-tv". */
function newModeId(name: string, modes: Mode[]): string {
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'modo';
  let id = slug;
  for (let n = 2; id === 'desligar' || modes.some((m) => m.id === id); n++) id = `${slug}-${n}`;
  return id;
}

let current: DemoPc | null = null;

/** O PC que atende o endereço da demonstração. null = fora da demonstração: ninguém responde. */
export function setDemoPc(pc: DemoPc | null): void {
  current = pc;
}

export const demoPc = (): DemoPc | null => current;
