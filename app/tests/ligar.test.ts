import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PERGUNTAS } from '../src/ajuda/perguntas';
import { saveBridge } from '../src/macBridge';
import { DEFAULT_WAKE_SHORTCUT, saveLastWakeMs, saveWakeShortcutName, wakeConfigured } from '../src/wakeShortcut';

beforeEach(async () => {
  await saveBridge({ address: '', token: '' });
  await saveWakeShortcutName(DEFAULT_WAKE_SHORTCUT);
  await AsyncStorage.removeItem('switchmonitor/lastWakeMs');
});

test('sem ponte, sem atalho próprio e sem ter ligado antes: a tela explica como configurar', async () => {
  assert.equal(await wakeConfigured(), false);
});

test('a ponte preenchida, outro nome de atalho ou uma vez que deu certo bastam', async () => {
  await saveBridge({ address: 'mac-exemplo.local:7482', token: 'token-de-exemplo' });
  assert.equal(await wakeConfigured(), true);
  await saveBridge({ address: '', token: '' });
  await saveWakeShortcutName('Acordar o PC');
  assert.equal(await wakeConfigured(), true);
  await saveWakeShortcutName(DEFAULT_WAKE_SHORTCUT);
  await saveLastWakeMs(42000);
  assert.equal(await wakeConfigured(), true);
});

test('as perguntas que os botões abrem existem', () => {
  for (const id of ['ligar-o-pc', 'atalho-ligar', 'atalhos']) assert.ok(PERGUNTAS.some((p) => p.id === id), id);
});
