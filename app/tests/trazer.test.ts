import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWorld, HEADSET, type DemoWorld } from '../src/demo/montar';
import { convertModes, guessChoice, needsOf, suggestionFor, type Choice, type RealPc } from '../src/demo/trazer';
import type { Mode, Setup } from '../src/types';

const PC = 'a1b2c3d4e5f6';
/** O PC de verdade: dois monitores, o "Mac" que ele cria sozinho, uma TV LG e um modo que já existia. */
function real(over: { setup?: Partial<Setup>; tvLigada?: boolean; monitores?: number } = {}): RealPc {
  const monitors = Array.from({ length: over.monitores ?? 2 }, (_, i) => ({ id: `SERIE-MONITOR-${i + 1}`, model: `ACME Monitor${i + 1}`, supportedInputs: [15, 17], inputs: { [PC]: 15, mac: 17 } }));
  const existente: Mode = { id: 'tudo-no-mac', name: 'Tudo no Mac', computerId: 'mac', desk: Object.fromEntries(monitors.map((m) => [m.id, 'mac'])), screens: null, audio: null, steam: null, hotkey: 'F13' };
  const tv = over.tvLigada === false ? [] : [{ id: 'GSM-0001-UID4352', name: 'LG TV SSCR2', manufacturer: 'GSM', connection: 'HDMI', active: false, primary: false }];
  return {
    selfId: PC,
    setup: {
      version: 1,
      revision: 3,
      computers: [{ id: PC, name: 'PC', kind: 'windows' }, { id: 'mac', name: 'Mac', kind: 'mac' }],
      monitors,
      modes: [existente],
      power: { deskToMacOnShutdown: true, shutdownHotkey: null },
      ...over.setup,
    },
    displays: [...monitors.map((m, i) => ({ id: m.id, name: m.model, manufacturer: 'ACM', connection: 'DisplayPort', active: true, primary: i === 0 })), ...tv],
    audio: [
      { id: 'som-fone', name: 'Speakers (Headset)', state: 'active', isDefault: true },
      { id: 'som-tv', name: 'LG TV SSCR2 (NVIDIA High Definition Audio)', state: 'unplugged', isDefault: false },
    ],
  };
}
const demo = (computers: ('windows' | 'mac')[] = ['windows', 'mac'], monitors = 2, tvs = 1) => buildWorld({ computers, monitors, tvs });
const todos = (w: DemoWorld) => w.setup.modes.map((m) => m.id);
const completa = (w: DemoWorld, pc: RealPc): Choice => guessChoice(w, pc);
const achar = (s: Setup, name: string) => s.modes.find((m) => m.name === name)!;

test('o palpite preenche tudo quando o PC tem o mesmo que a demonstração', () => {
  const c = completa(demo(), real());
  assert.deepEqual(c.monitors, { 'DEMO-MONITOR-1': 'SERIE-MONITOR-1', 'DEMO-MONITOR-2': 'SERIE-MONITOR-2' });
  assert.deepEqual(c.computers, { 'demo-computador-2': 'mac' });
  assert.deepEqual(c.screens, { 'DEMO-TV-1': 'GSM-0001-UID4352' });
  assert.equal(c.audio[HEADSET.id], 'som-fone');
  assert.equal(c.audio['demo-som-DEMO-TV-1'], 'som-tv');
});

test('"Jogar na TV" chega com os aparelhos de verdade', () => {
  const w = demo();
  const r = convertModes(w, ['jogar-na-tv'], completa(w, real()), real());
  assert.deepEqual(r.created, ['Jogar na TV']);
  assert.deepEqual(achar(r.setup, 'Jogar na TV'), {
    id: '', name: 'Jogar na TV', computerId: PC,
    desk: { 'SERIE-MONITOR-1': 'mac', 'SERIE-MONITOR-2': 'mac' },
    screens: { on: [{ id: 'GSM-0001-UID4352', name: 'LG TV SSCR2' }], primary: 'GSM-0001-UID4352' },
    audio: [{ id: 'som-tv', name: 'LG TV SSCR2 (NVIDIA High Definition Audio)' }],
    steam: 'open', hydra: null, tv: 'on', hotkey: null,
  });
});

test('só acrescenta: o que já existia no PC continua igual', () => {
  const w = demo();
  const pc = real();
  const { setup } = convertModes(w, todos(w), completa(w, pc), pc);
  assert.deepEqual(setup.modes.slice(0, 1), pc.setup.modes);
  assert.deepEqual(setup.computers, pc.setup.computers);
  assert.deepEqual(setup.monitors, pc.setup.monitors);
  assert.equal(setup.revision, pc.setup.revision);
});

test('sem a TV na hora, a linha fica por escolher, sem palpite', () => {
  const c = completa(demo(), real({ tvLigada: false }));
  assert.equal(c.screens['DEMO-TV-1'], undefined);
  assert.equal('DEMO-TV-1' in c.screens, true);
});

test('uma tela que não parece TV não vira palpite de TV', () => {
  const pc = real({ tvLigada: false });
  pc.displays.push({ id: 'NOTE-1', name: 'Built-in Display', manufacturer: 'BOE', connection: 'Internal', active: true, primary: false });
  assert.equal(completa(demo(), pc).screens['DEMO-TV-1'], undefined);
});

test('"Não tenho" TV: não cria um modo que deixaria o PC sem tela', () => {
  const w = demo();
  const c = { ...completa(w, real()), screens: { 'DEMO-TV-1': null } };
  const r = convertModes(w, ['jogar-na-tv', 'jogar-na-mesa'], c, real());
  assert.deepEqual(r.created, ['Jogar na mesa']);
  assert.equal(achar(r.setup, 'Jogar na mesa').tv, null);
  assert.match(r.dropped[0].reason, /sem nenhuma tela/);
});

test('modo que vira só uma posição da mesa não é criado', () => {
  const w = demo();
  const c = { ...completa(w, real()), screens: { 'DEMO-TV-1': null } };
  c.audio = { ...c.audio, [HEADSET.id]: null };
  const r = convertModes(w, ['trabalhar'], c, real());
  assert.deepEqual(r.created, []);
  assert.match(r.dropped[0].reason, /Monitores/);
});

test('"Não tenho" o computador: os modos dele não vêm', () => {
  const w = demo();
  const c = { ...completa(w, real()), computers: { 'demo-computador-2': null } };
  const r = convertModes(w, ['trabalhar', 'jogar-na-tv'], c, real());
  assert.deepEqual(r.created, ['Jogar na TV']);
  assert.deepEqual(achar(r.setup, 'Jogar na TV').desk, {});
  assert.match(r.dropped[0].reason, /computador/);
});

test('sem o som, o modo vem sem mexer no som', () => {
  const w = demo();
  const c = completa(w, real());
  c.audio['demo-som-DEMO-TV-1'] = null;
  assert.equal(achar(convertModes(w, ['jogar-na-tv'], c, real()).setup, 'Jogar na TV').audio, null);
});

test('computador que falta no PC é acrescentado, só se algum modo usa', () => {
  const w = demo(['windows', 'mac', 'windows'], 3, 0);
  const c = completa(w, real({ monitores: 3 }));
  assert.deepEqual(c.computers, { 'demo-computador-2': 'mac', 'demo-computador-3': 'add' });
  const usa = convertModes(w, ['dividir-a-mesa'], c, real({ monitores: 3 })).setup;
  assert.deepEqual(usa.computers.map((x) => x.name), ['PC', 'Mac', 'Outro PC']);
  assert.equal(achar(usa, 'Dividir a mesa').desk['SERIE-MONITOR-3'], usa.computers[2].id);
  assert.equal(convertModes(w, ['foco'], c, real({ monitores: 3 })).setup.computers.length, 2);
});

test('um modo que usava todos os monitores passa a usar todos os do PC', () => {
  const w = demo(['windows', 'mac'], 2, 1);
  const pc = real({ monitores: 3 });
  const { setup } = convertModes(w, ['jogar-na-mesa', 'jogar-na-tv', 'foco', 'dividir-a-mesa'], completa(w, pc), pc);
  assert.equal(achar(setup, 'Jogar na mesa').screens!.on.length, 3);
  assert.equal(Object.keys(achar(setup, 'Jogar na mesa').desk).length, 3);
  assert.equal(Object.keys(achar(setup, 'Jogar na TV').desk).length, 3);
  assert.equal(achar(setup, 'Foco').screens!.on.length, 1);
  assert.equal(Object.keys(achar(setup, 'Dividir a mesa').desk).length, 2);
});

test('monitor a menos no PC: "Não tenho" tira só ele', () => {
  const w = demo(['windows', 'mac'], 3, 0);
  const pc = real();
  const c = completa(w, pc);
  assert.equal(c.monitors['DEMO-MONITOR-3'], null);
  assert.equal(achar(convertModes(w, ['jogar-na-mesa'], c, pc).setup, 'Jogar na mesa').screens!.on.length, 2);
});

test('nome repetido ganha número e tecla ocupada fica de fora', () => {
  const w = demo();
  const pc = real();
  const foco = w.setup.modes.find((m) => m.id === 'foco')!;
  foco.hotkey = 'F13';
  foco.name = 'tudo no mac';
  const r = convertModes(w, ['foco'], completa(w, pc), pc);
  assert.deepEqual(r.created, ['tudo no mac 2']);
  assert.equal(r.setup.modes.at(-1)!.hotkey, null);
});

test('só pergunta pelos aparelhos que os modos marcados usam', () => {
  const w = demo();
  assert.deepEqual(needsOf(w, ['foco']), { monitors: ['DEMO-MONITOR-1'], computers: [], screens: [], audio: [] });
  assert.deepEqual(needsOf(w, ['trabalhar']).screens, ['DEMO-TV-1'], 'desligar a TV também precisa dela');
});

test('dois aparelhos do exemplo no mesmo aparelho de verdade: o segundo não duplica', () => {
  const w = demo();
  const c = completa(w, real());
  c.monitors['DEMO-MONITOR-2'] = 'SERIE-MONITOR-1';
  const m = achar(convertModes(w, ['jogar-na-mesa'], c, real()).setup, 'Jogar na mesa');
  assert.equal(new Set(m.screens!.on.map((s) => s.id)).size, m.screens!.on.length);
});

test('sugestões para quem pulou a demonstração usam o que o PC tem', () => {
  const pc = real();
  const w = suggestionFor(pc)!;
  assert.deepEqual(w.setup.modes.map((m) => m.name), ['Jogar na mesa', 'Jogar na TV', 'Trabalhar', 'Dividir a mesa', 'Foco']);
  assert.equal(convertModes(w, todos(w), guessChoice(w, pc), pc).created.length, 5);
  assert.equal(suggestionFor(real({ monitores: 0 })), null);
});

test('o som da TV some do Windows com ela fora de uso: o modo vem sem som, e a tela avisa', () => {
  const w = demo();
  const pc = real();
  pc.audio = pc.audio.filter((a) => a.id !== 'som-tv');
  const c = completa(w, pc);
  assert.equal(c.audio['demo-som-DEMO-TV-1'], null, 'não trava a tela esperando uma escolha impossível');
  const r = convertModes(w, ['jogar-na-tv', 'jogar-na-mesa'], c, pc);
  assert.deepEqual(r.created, ['Jogar na mesa', 'Jogar na TV']);
  assert.deepEqual(r.silent, ['Jogar na TV']);
});

const comDuasTvs = (): RealPc => {
  const pc = real();
  pc.displays.push({ id: 'GSM-0002-UID4353', name: 'LG TV SSCR3', manufacturer: 'GSM', connection: 'HDMI', active: false, primary: false });
  return pc;
};

test('duas TVs: não adivinha qual é qual', () => {
  const c = completa(demo(['windows', 'mac'], 1, 2), comDuasTvs());
  assert.deepEqual(c.screens, { 'DEMO-TV-1': undefined, 'DEMO-TV-2': undefined });
});

test('duas TVs conectadas ao PC: cada ação vai para a TV certa', () => {
  const w = demo(['windows', 'mac'], 1, 2);
  const pc = comDuasTvs();
  pc.tvs = [{ id: 'uuid:sala', displayId: 'GSM-0001-UID4352' }, { id: 'uuid:quarto', displayId: 'GSM-0002-UID4353' }];
  const c = { ...completa(w, pc), screens: { 'DEMO-TV-1': 'GSM-0002-UID4353', 'DEMO-TV-2': 'GSM-0001-UID4352' } };
  const m = achar(convertModes(w, ['jogar-na-tv-da-sala'], c, pc).setup, 'Jogar na TV da sala');
  assert.deepEqual(m.tvs, { 'uuid:quarto': 'on', 'uuid:sala': 'off' });
  assert.equal(m.tv, null);
});

test('duas TVs ainda não conectadas: o modo vem, e a tela avisa que falta conectar', () => {
  const w = demo(['windows', 'mac'], 1, 2);
  const pc = comDuasTvs();
  const c = { ...completa(w, pc), screens: { 'DEMO-TV-1': 'GSM-0001-UID4352', 'DEMO-TV-2': 'GSM-0002-UID4353' } };
  const r = convertModes(w, ['jogar-na-tv-da-sala'], c, pc);
  assert.deepEqual([r.created, r.tvPending], [['Jogar na TV da sala'], ['Jogar na TV da sala']]);
});

test('duas TVs no exemplo e uma no PC: vale a ação da que ficou', () => {
  const w = demo(['windows', 'mac'], 1, 2);
  const c = { ...completa(w, real()), screens: { 'DEMO-TV-1': 'GSM-0001-UID4352', 'DEMO-TV-2': null } };
  const m = achar(convertModes(w, ['jogar-na-tv-da-sala'], c, real()).setup, 'Jogar na TV da sala');
  assert.deepEqual([m.tv, m.tvs ?? null], ['on', null]);
});
