import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyMode } from '../src/modes';
import { addModes, removeModes, takeModes } from '../src/setupEdits';
import type { Mode, Setup } from '../src/types';

const modo = (id: string, name = id, over: Partial<Mode> = {}): Mode => ({ ...emptyMode('pc'), id, name, steam: 'open', ...over });
const cadastro = (...modes: Mode[]): Setup => ({ version: 1, revision: 1, computers: [{ id: 'pc', name: 'PC', kind: 'windows' }], monitors: [], modes });
const nomes = (s: Setup) => s.modes.map((m) => m.name);

test('exclui vários modos de uma vez', () => {
  assert.deepEqual(nomes(removeModes(cadastro(modo('a'), modo('b'), modo('c')), ['a', 'c'])), ['b']);
});

test('desfazer devolve os modos iguais e no mesmo lugar', () => {
  const s = cadastro(modo('a'), modo('b', 'B', { hotkey: 'F13' }), modo('c'), modo('d'));
  const ids = ['b', 'd'];
  assert.deepEqual(addModes(removeModes(s, ids), takeModes(s, ids)), s);
});

test('desfazer não perde o que mudou depois da exclusão', () => {
  const s = cadastro(modo('a'), modo('b'), modo('c'));
  const depois = { ...removeModes(s, ['b']), modes: [modo('c'), modo('novo')] };
  assert.deepEqual(nomes(addModes(depois, takeModes(s, ['b']))), ['c', 'b', 'novo']);
});

test('desfazer duas vezes não duplica', () => {
  const s = cadastro(modo('a'), modo('b'));
  assert.deepEqual(addModes(s, takeModes(s, ['b'])), s);
});

test('nome já usado ganha um número, com a mesma regra do PC (acentos e maiúsculas não contam)', () => {
  const s = cadastro(modo('x', 'Reunião'), modo('y', 'reuniao 2'));
  assert.deepEqual(nomes(addModes(s, [{ mode: modo('', '  REUNIÃO ') }])), ['Reunião', 'reuniao 2', 'REUNIÃO 3']);
});

test('tecla já usada por outro modo ou pelo desligar fica de fora', () => {
  const s: Setup = { ...cadastro(modo('a', 'a', { hotkey: 'F13' })), power: { deskToMacOnShutdown: true, shutdownHotkey: 'F14' } };
  const r = addModes(s, [{ mode: modo('b', 'b', { hotkey: 'f13' }) }, { mode: modo('c', 'c', { hotkey: 'F14' }) }, { mode: modo('d', 'd', { hotkey: 'F15' }) }]);
  assert.deepEqual(r.modes.map((m) => m.hotkey), ['F13', null, null, 'F15']);
});
