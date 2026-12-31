import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWorld } from '../src/demo/montar';
import { emptyMode } from '../src/modes';
import { destinosParaTodos, donoDoMonitor, encaixe, miniatura, modosDoPainel, moverPara, partirModos } from '../src/painel';
import type { AgentStatus, Mode, Setup } from '../src/types';

const { setup } = buildWorld({ computers: ['windows', 'mac'], monitors: 2, tvs: 1 });
const [pc, mac] = setup.computers.map((c) => c.id);
const [m1, m2] = setup.monitors;
const modo = (nome: string) => setup.modes.find((m) => m.name === nome)!;
const estado = (inputs: (number | null)[], desk: [number, number][] = []) =>
  ({ monitors: setup.monitors.map((m, i) => ({ id: m.id, currentInput: inputs[i] })), desk: desk.map(([i, input]) => ({ monitorId: setup.monitors[i].id.toLowerCase(), input, at: '' })) }) as unknown as AgentStatus;

/** iPhone de 390 x 844 e de 375 x 667, já sem o título da tela. `altura` = da lista até a barra de abas. */
const NORMAL = { altura: 662, largura: 390, monitores: 2, escala: 1 };
const PEQUENO = { altura: 546, largura: 375, monitores: 2, escala: 1 };

test('até 8 modos cabem num iPhone comum e até 6 num pequeno, sem rolar', () => {
  assert.ok(encaixe({ ...NORMAL, modos: 6 }).cabem >= 6);
  assert.ok(encaixe({ ...NORMAL, modos: 8 }).cabem >= 8);
  assert.equal(encaixe({ ...PEQUENO, modos: 6 }).cabem, 6);
  assert.equal(encaixe({ ...NORMAL, modos: 8 }).linhas, 2);
  assert.equal(encaixe({ ...PEQUENO, modos: 6 }).linhas, 2);
});

test('com menos modos, os monitores ficam maiores e a descrição ganha linhas', () => {
  assert.ok(encaixe({ ...NORMAL, modos: 6 }).linhas >= 3);
  assert.equal(encaixe({ ...NORMAL, modos: 2 }).linhas, 4);
  assert.ok(encaixe({ ...NORMAL, modos: 6 }).larguraMonitor > encaixe({ ...NORMAL, modos: 8 }).larguraMonitor);
});

test('quatro monitores cabem lado a lado', () => {
  const e = encaixe({ ...PEQUENO, monitores: 4, modos: 4 });
  assert.ok(4 * e.larguraMonitor + 3 * e.vaoMonitores <= 375 - 64, JSON.stringify(e));
});

test('com a faixa da demonstração, o iPhone pequeno ainda mostra 6, com uma linha de descrição', () => {
  const e = encaixe({ ...PEQUENO, altura: 546 - 44, modos: 6 });
  assert.equal(e.cabem, 6);
  assert.equal(e.linhas, 1);
});

test('sem altura nenhuma, ainda mostra duas fileiras (a tela rola)', () => {
  assert.equal(encaixe({ ...PEQUENO, altura: 200, modos: 9 }).cabem, 4);
});

test('o que não cabe vai para "Mais", que ocupa o último lugar', () => {
  const dez = Array.from({ length: 10 }, (_, i) => ({ ...emptyMode(pc), id: String(i), name: `M${i}` }));
  assert.deepEqual(partirModos(dez, 8).visiveis.map((m) => m.id), ['0', '1', '2', '3', '4', '5', '6']);
  assert.deepEqual(partirModos(dez, 8).resto.map((m) => m.id), ['7', '8', '9']);
  assert.equal(partirModos(dez.slice(0, 8), 8).resto.length, 0);
});

test('modos que só trocam os monitores ficam fora do painel, e a ordem do cadastro vale', () => {
  const tudoNoMac: Mode = { ...emptyMode(mac), id: 'tudo', name: 'Tudo no Mac', desk: { [m1.id]: mac, [m2.id]: mac } };
  const s: Setup = { ...setup, modes: [modo('Foco'), tudoNoMac, modo('Jogar na TV')] };
  assert.deepEqual(modosDoPainel(s).map((m) => m.name), ['Foco', 'Jogar na TV']);
});

test('a miniatura mostra para onde vai cada monitor', () => {
  const mini = (nome: string) => miniatura(modo(nome), setup, pc);
  assert.deepEqual(mini('Jogar na mesa'), ['proprio', 'proprio']);
  assert.deepEqual(mini('Jogar na TV'), ['outro', 'outro']);
  assert.deepEqual(mini('Dividir a mesa'), ['proprio', 'outro']);
  assert.deepEqual(mini('Foco'), ['proprio', 'apagado']);
  // Tela ligada por um modo do PC mostra o PC, mesmo sem escolha no modo.
  assert.deepEqual(miniatura({ ...emptyMode(pc), screens: { on: [{ id: m2.id, name: m2.model }], primary: null } }, setup, pc), ['apagado', 'proprio']);
  assert.deepEqual(miniatura({ ...emptyMode(pc), desk: { [m1.id]: mac } }, setup, pc), ['outro', 'igual']);
  // Não mexe em monitor nenhum: sem miniatura.
  assert.equal(miniatura({ ...emptyMode(pc), steam: 'open' }, setup, pc), null);
});

test('dono do monitor: leitura, depois a última troca, depois não sei', () => {
  const v = (s: AgentStatus | null) => donoDoMonitor(m1, s);
  assert.deepEqual(v(estado([m1.inputs[mac], null])), { dono: mac, lembrado: false });
  assert.deepEqual(v(estado([null, null], [[0, m1.inputs[pc]!]])), { dono: pc, lembrado: true });
  assert.deepEqual(v(estado([null, null])), { dono: null, lembrado: false });
  assert.deepEqual(v(null), { dono: null, lembrado: false });
  assert.deepEqual(v(estado([0x7f, null])), { dono: undefined, lembrado: false });
});

test('"Passar todos" só oferece o que muda alguma coisa', () => {
  const ids = (s: AgentStatus) => destinosParaTodos(setup, s).map((c) => c.id);
  assert.deepEqual(ids(estado([m1.inputs[pc], m2.inputs[pc]])), [mac]);
  assert.deepEqual(ids(estado([m1.inputs[pc], m2.inputs[mac]])), [pc, mac]);
  assert.deepEqual(ids(estado([null, null])), [pc, mac]);
});

test('com um monitor só não existe "passar todos"', () => {
  assert.deepEqual(destinosParaTodos({ ...setup, monitors: [m1] }, estado([m1.inputs[pc]])), []);
});

test('mover um item empurra os outros', () => {
  assert.deepEqual(moverPara(['a', 'b', 'c', 'd'], 'a', 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moverPara(['a', 'b', 'c', 'd'], 'd', 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moverPara(['a', 'b'], 'a', 9), ['b', 'a']);
  assert.deepEqual(moverPara(['a', 'b'], 'x', 0), ['a', 'b']);
});
