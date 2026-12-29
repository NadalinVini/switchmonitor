import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import AsyncStorage, { disco } from './falsos/async-storage.mjs';
import { cofre } from './falsos/expo-secure-store.mjs';
import { loadBridge, saveBridge } from '../src/macBridge';
import { loadState, saveState, type PersistedState } from '../src/storage';

const KEY = 'switchmonitor/state/v1';
const pc = (id: string, token: string) => ({ id, name: 'PC', kind: 'windows' as const, agentUrl: 'http://192.168.1.10:7480', token });
const state = (...agents: ReturnType<typeof pc>[]): PersistedState => ({ version: 2, agents, legacy: null });
const noDisco = () => [...disco.values()].join('\n');

beforeEach(() => {
  disco.clear();
  cofre.itens.clear();
  cofre.quebrado = false;
});

test('o token vai para o Keychain, só deste aparelho, e não para o armazenamento comum', async () => {
  await saveState(state(pc('a', 'segredo-a')));
  assert.ok(!noDisco().includes('segredo-a'));
  assert.ok([...cofre.itens.values()].includes('segredo-a'));
  assert.deepEqual([...cofre.opcoes.values()].at(-1), { keychainAccessible: 'so-neste-aparelho' });
  assert.equal((await loadState()).agents[0].token, 'segredo-a');
});

test('quem já usava o app continua pareado, e o token antigo sai do armazenamento comum', async () => {
  await AsyncStorage.setItem(KEY, JSON.stringify(state(pc('a', 'segredo-antigo'))));
  assert.equal((await loadState()).agents[0].token, 'segredo-antigo');
  assert.ok(!noDisco().includes('segredo-antigo'));
  assert.equal((await loadState()).agents[0].token, 'segredo-antigo');
});

test('se o Keychain falha na migração, ninguém perde o pareamento', async () => {
  await AsyncStorage.setItem(KEY, JSON.stringify(state(pc('a', 'segredo-antigo'))));
  cofre.quebrado = true;
  assert.equal((await loadState()).agents[0].token, 'segredo-antigo');
  cofre.quebrado = false;
  assert.equal((await loadState()).agents[0].token, 'segredo-antigo');
  assert.ok(!noDisco().includes('segredo-antigo'));
});

test('se o Keychain falha ao parear, o token não vai para o armazenamento comum', async () => {
  cofre.quebrado = true;
  await saveState(state(pc('a', 'segredo-a'))).catch(() => {});
  assert.ok(!noDisco().includes('segredo-a'));
});

test('esquecer um PC apaga o token dele', async () => {
  await saveState(state(pc('a', 'segredo-a'), pc('b', 'segredo-b')));
  await saveState(state(pc('b', 'segredo-b')));
  assert.deepEqual([...cofre.itens.values()], ['segredo-b']);
});

test('gravações seguidas terminam no último estado', async () => {
  await Promise.all([saveState(state(pc('a', '1'))), saveState(state(pc('a', '2'))), saveState(state())]);
  assert.deepEqual((await loadState()).agents, []);
  assert.equal(cofre.itens.size, 0);
});

test('o token da ponte no Mac também fica no Keychain', async () => {
  await AsyncStorage.setItem('switchmonitor/macBridge', JSON.stringify({ address: 'mac-mini.local:7482', token: 'segredo-ponte' }));
  assert.deepEqual(await loadBridge(), { address: 'mac-mini.local:7482', token: 'segredo-ponte' });
  assert.ok(!noDisco().includes('segredo-ponte'));
  await saveBridge({ address: 'mac-mini.local:7482', token: 'outro-segredo' });
  assert.ok(!noDisco().includes('outro-segredo'));
  assert.equal((await loadBridge()).token, 'outro-segredo');
  await saveBridge({ address: '', token: '' });
  assert.equal(cofre.itens.size, 0);
});
