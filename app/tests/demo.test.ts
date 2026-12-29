import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { agent, AgentError } from '../src/api';
import { buildWorld, demoComputer, type DemoParts } from '../src/demo/montar';
import { DemoPc, setDemoPc } from '../src/demo/pc';
import { identify } from '../src/identity';
import { isDeskPosition, modeProblem } from '../src/modes';
import type { Setup } from '../src/types';

const MESA_CHEIA: DemoParts = { computers: ['windows', 'mac', 'mac'], monitors: 3, tvs: 1 };
const fetchReal = globalThis.fetch;
let pc: DemoPc;
const abrir = (parts: DemoParts) => {
  pc = new DemoPc(buildWorld(parts), () => {}, { lagMs: 0, applyMs: 0, bootMs: 0 });
  setDemoPc(pc);
  return pc;
};

// Nada da demonstração pode sair do celular.
beforeEach(() => {
  globalThis.fetch = (() => {
    throw new Error('a demonstração usou a rede');
  }) as typeof fetch;
});
afterEach(() => {
  setDemoPc(null);
  globalThis.fetch = fetchReal;
});

const nomes = (parts: DemoParts) => buildWorld(parts).setup.modes.map((m) => m.name);

test('os modos prontos dependem do que a pessoa tem', () => {
  assert.deepEqual(nomes({ computers: ['windows'], monitors: 1, tvs: 0 }), ['Jogar na mesa']);
  assert.deepEqual(nomes({ computers: ['windows', 'mac'], monitors: 2, tvs: 0 }), ['Jogar na mesa', 'Dividir a mesa', 'Foco']);
  assert.deepEqual(nomes({ computers: ['windows'], monitors: 1, tvs: 1 }), ['Jogar na mesa', 'Jogar na TV']);
  assert.deepEqual(nomes(MESA_CHEIA), ['Jogar na mesa', 'Jogar na TV', 'Trabalhar', 'Dividir a mesa', 'Foco']);
});

test('em qualquer combinação, todo modo pronto é válido e aparece na grade', () => {
  for (const extra of [[], ['mac'], ['windows'], ['mac', 'mac'], ['mac', 'windows', 'mac']] as const)
    for (const monitors of [1, 2, 3, 4])
      for (const tvs of [0, 1, 2]) {
        const { setup } = buildWorld({ computers: ['windows', ...extra], monitors, tvs });
        for (const m of setup.modes) {
          assert.equal(modeProblem(m), null, `${m.name} com ${extra.length + 1} computadores e ${monitors} monitores`);
          assert.equal(isDeskPosition(m, setup), false, m.name);
        }
        assert.equal(new Set(setup.computers.map((c) => c.name)).size, extra.length + 1);
        for (const mon of setup.monitors) assert.equal(new Set(Object.values(mon.inputs)).size, extra.length + 1, 'cada computador numa entrada');
      }
});

test('aplicar "Jogar na TV" muda telas, monitores, som e TV, e o modo fica ativo', async () => {
  abrir(MESA_CHEIA);
  const { setup } = await agent.setup(demoComputer);
  const tv = setup.modes.find((m) => m.name === 'Jogar na TV')!;
  const r = await agent.runMode(demoComputer, tv.id);
  assert.equal(r.ok, true);
  assert.deepEqual(r.steps.map((s) => s.kind), ['tv', 'screens', 'input', 'input', 'input', 'audio', 'steam']);
  const s = await agent.status(demoComputer);
  assert.deepEqual(s.activeModes, [tv.id]);
  assert.deepEqual(s.displays!.filter((d) => d.active).map((d) => d.name), ['TV da sala']);
  assert.match(s.audio!.find((d) => d.isDefault)!.name, /^TV da sala/);
  assert.equal((await agent.tv(demoComputer)).reachable, true);
  assert.equal((await agent.history(demoComputer))[0].modeName, 'Jogar na TV');
});

test('cada modo pronto aplicado fica ativo, em qualquer ordem', async () => {
  abrir(MESA_CHEIA);
  const { setup } = await agent.setup(demoComputer);
  for (const m of [...setup.modes, ...[...setup.modes].reverse()]) {
    assert.equal((await agent.runMode(demoComputer, m.id)).ok, true, m.name);
    assert.ok((await agent.status(demoComputer)).activeModes.includes(m.id), `${m.name} devia estar ativo`);
  }
});

test('trocar um monitor muda só ele', async () => {
  abrir(MESA_CHEIA);
  const { setup } = await agent.setup(demoComputer);
  const [m1, m2] = setup.monitors;
  const mac = setup.computers[1].id;
  assert.equal((await agent.monitorInput(demoComputer, m1.id, m1.inputs[mac]!, true)).ok, true);
  const { monitors } = await agent.status(demoComputer);
  assert.equal(monitors.find((m) => m.id === m1.id)!.currentInput, m1.inputs[mac]);
  assert.equal(monitors.find((m) => m.id === m2.id)!.currentInput, m2.inputs[setup.computers[0].id]);
});

test('gravar o cadastro segue as regras do PC', async () => {
  abrir(MESA_CHEIA);
  const { setup } = await agent.setup(demoComputer);
  const semUm: Setup = { ...setup, modes: setup.modes.slice(1) };
  const salvo = (await agent.putSetup(demoComputer, semUm)).setup;
  assert.equal(salvo.modes.length, setup.modes.length - 1);
  assert.equal(salvo.revision, setup.revision + 1);
  await assert.rejects(agent.putSetup(demoComputer, semUm), (e: AgentError) => e.status === 409);
  const novo = { ...setup.modes[0], id: '', name: 'Reunião às 9' };
  assert.equal((await agent.putSetup(demoComputer, { ...salvo, modes: [...salvo.modes, novo] })).setup.modes.at(-1)!.id, 'reuniao-as-9');
  const repetido = (await agent.setup(demoComputer)).setup;
  await assert.rejects(agent.putSetup(demoComputer, { ...repetido, modes: [...repetido.modes, novo] }), (e: AgentError) => e.status === 400);
});

test('computador novo ganha uma entrada livre em cada monitor', async () => {
  abrir({ computers: ['windows', 'mac'], monitors: 1, tvs: 0 });
  const { setup } = await agent.setup(demoComputer);
  const r = await agent.putSetup(demoComputer, { ...setup, computers: [...setup.computers, { id: 'novo', name: 'Novo', kind: 'mac' }] });
  const inputs = Object.values(r.setup.monitors[0].inputs);
  assert.equal(inputs.length, 3);
  assert.equal(new Set(inputs).size, 3);
});

test('desligar passa a mesa para o Mac, some da rede e volta ao ligar', async () => {
  const p = abrir(MESA_CHEIA);
  const r = await agent.shutdown(demoComputer);
  assert.equal(r.modeId, 'desligar');
  assert.equal(r.steps.length, 3);
  await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(await identify(demoComputer, 100), null);
  await assert.rejects(agent.status(demoComputer), AgentError);
  p.powerOn();
  await new Promise((ok) => setTimeout(ok, 5));
  assert.equal((await identify(demoComputer, 100))?.kind, 'ok');
});

test('todas as rotas que o app usa respondem', async () => {
  abrir(MESA_CHEIA);
  assert.equal((await agent.info(demoComputer)).name, 'PC');
  assert.ok((await agent.audio(demoComputer)).length >= 3);
  const headset = (await agent.audio(demoComputer)).find((d) => /Headset/.test(d.name))!;
  assert.equal((await agent.setAudio(demoComputer, headset)).audio?.ok, true);
  assert.equal((await agent.tvPower(demoComputer, 'on')).status, 'ok');
  await agent.tvForget(demoComputer);
  assert.equal((await agent.tv(demoComputer)).paired, false);
  const [achada] = await agent.tvSearch(demoComputer);
  assert.equal((await agent.tvPair(demoComputer, achada.id)).paired, true);
  assert.equal((await agent.tvInput(demoComputer, 3)).input, 3);
  assert.equal((await agent.restart(demoComputer)).ok, true);
});

test('rota desconhecida dá 404, como no PC', async () => {
  abrir(MESA_CHEIA);
  await assert.rejects(agent.runMode(demoComputer, 'nao-existe'), (e: AgentError) => e.status === 404);
});

test('com duas TVs, cada modo liga uma e desliga a outra', async () => {
  abrir({ computers: ['windows', 'mac'], monitors: 1, tvs: 2 });
  const { setup } = await agent.setup(demoComputer);
  assert.deepEqual(setup.modes.map((m) => m.name), ['Jogar na mesa', 'Jogar na TV da sala', 'Jogar na TV do quarto', 'Trabalhar']);
  const ligadas = async () => (await agent.tvs(demoComputer)).map((t) => t.reachable);
  await agent.runMode(demoComputer, 'jogar-na-tv-da-sala');
  assert.deepEqual(await ligadas(), [true, false]);
  const r = await agent.runMode(demoComputer, 'jogar-na-tv-do-quarto');
  assert.deepEqual(r.steps.filter((s) => s.kind === 'tv').map((s) => s.label), ['TV do quarto', 'TV da sala']);
  assert.deepEqual(await ligadas(), [false, true]);
  await agent.runMode(demoComputer, 'trabalhar');
  assert.deepEqual(await ligadas(), [false, false]);
  const [sala, quarto] = await agent.tvs(demoComputer);
  await agent.tvInput(demoComputer, 4, quarto.id);
  assert.deepEqual((await agent.tvs(demoComputer)).map((t) => t.input), [1, 4]);
  await agent.tvForget(demoComputer, sala.id);
  assert.deepEqual((await agent.tvs(demoComputer)).map((t) => t.name), ['TV do quarto']);
});

test('um PC de mentira trocado por outro não grava mais nada', async () => {
  let gravou = 0;
  const velho = new DemoPc(buildWorld(MESA_CHEIA), () => gravou++, { lagMs: 0, applyMs: 0, bootMs: 0 });
  setDemoPc(velho);
  await agent.restart(demoComputer);
  const antes = gravou;
  abrir(MESA_CHEIA);
  await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(gravou, antes);
});
