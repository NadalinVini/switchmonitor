import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareLink, parsePairingLink } from '../src/pairing';
import type { Computer } from '../src/types';

const link = (url: string, extra = '') => `switchmonitor://pair?v=1&id=a1b2c3d4e5f6&name=PC&os=windows&url=${encodeURIComponent(url)}&token=abc&host=meu-pc${extra}`;
const salvo: Computer = { id: 'x', name: 'PC', kind: 'windows', agentUrl: 'http://192.168.1.10:7480', token: 'abc', agentId: 'a1b2c3d4e5f6' };

test('aceita endereços da rede local', () => {
  for (const url of ['http://192.168.1.10:7480', 'http://10.0.0.5:7480', 'http://172.16.0.1:7480', 'http://172.31.9.9:7480', 'http://169.254.1.1:7480', 'http://meu-pc.local:7480', 'http://localhost:7480', 'http://127.0.0.1:7480'])
    assert.equal(parsePairingLink(link(url))?.agentUrl, url);
});

test('recusa endereços de fora da rede local', () => {
  for (const url of ['http://site.example', 'https://203.0.113.9:7480', 'http://172.32.0.1:7480', 'http://192.168.1.10.site.example', 'http://192.168.1.10@site.example', 'http://site.example/192.168.1.10', 'http://meu-pc.local.site.example', 'http://999.168.1.1:7480', 'http://site.example\\@192.168.1.10'])
    assert.equal(parsePairingLink(link(url)), null, url);
});

test('compara o link com o que já está pareado', () => {
  const info = (over: object) => ({ ...parsePairingLink(link('http://192.168.1.10:7480'))!, ...over });
  assert.equal(compareLink(info({}), [salvo]), 'same');
  assert.equal(compareLink(info({ agentUrl: 'http://192.168.1.77:7480' }), [salvo]), 'moved');
  assert.equal(compareLink(info({ token: 'outro' }), [salvo]), 'replaces');
  assert.equal(compareLink(info({ agentId: 'outro', token: 'outro' }), [salvo]), 'replaces', 'mesmo endereço, outro PC');
  assert.equal(compareLink(info({ agentId: 'outro', agentUrl: 'http://192.168.1.77:7480' }), [salvo]), 'new');
  assert.equal(compareLink(info({}), []), 'new');
});

test('pareamento antigo, sem id, com o mesmo endereço e token é o mesmo PC', () => {
  assert.equal(compareLink(parsePairingLink(link('http://192.168.1.10:7480'))!, [{ ...salvo, agentId: undefined }]), 'same');
});

test('o nome que vem no link não toma conta do aviso', () => {
  const nome = encodeURIComponent('x'.repeat(500));
  assert.ok(parsePairingLink(link('http://192.168.1.10:7480').replace('name=PC', `name=${nome}`))!.name.length <= 40);
});
