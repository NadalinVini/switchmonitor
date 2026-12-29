import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { agent, AgentError } from '../src/api';
import { findAgent } from '../src/discovery';
import * as identity from '../src/identity';
import type { Computer, Setup } from '../src/types';
import { agenteFalso, type AgenteFalso } from './agenteFalso';

const ID = 'a1b2c3d4e5f6';
const TOKEN = 'TokenDeTeste23456789Abcd';
const abertos: AgenteFalso[] = [];
const subir = async (o: Parameters<typeof agenteFalso>[0]) => {
  const a = await agenteFalso(o);
  abertos.push(a);
  return a;
};
afterEach(() => abertos.splice(0).forEach((a) => a.fechar()));

const pc = (agentUrl: string, extra: Partial<Computer> = {}): Computer => ({ id: 'local', name: 'PC', kind: 'windows', agentUrl, token: TOKEN, agentId: ID, ...extra });

/** Nada do que o aparelho recebeu, em nenhum pedido, pode ter o token. */
const semToken = (a: AgenteFalso) => assert.ok(!JSON.stringify(a.recebidos).includes(TOKEN), 'o token saiu do celular');

test('fala com o PC sem mandar o token, com o corpo assinado', async () => {
  const bom = await subir({ id: ID, token: TOKEN, rotas: { '/setup': { initialized: true } } });
  await agent.status(pc(bom.url));
  await agent.putSetup(pc(bom.url), { modes: [{ name: 'Reunião' }] } as unknown as Setup);
  const pedidos = bom.recebidos.filter((r) => !r.url.startsWith('/health'));
  assert.deepEqual(pedidos.map((r) => [r.method, r.url, r.assinado]), [['GET', '/status', true], ['PUT', '/setup', true]]);
  semToken(bom);
});

test('um aparelho com o id copiado não recebe nem token nem pedido', async () => {
  const falso = await subir({ id: ID, token: 'chute' });
  await assert.rejects(agent.shutdown(pc(falso.url)), (e: AgentError) => e instanceof AgentError && e.status === 401);
  assert.deepEqual(falso.recebidos.map((r) => r.url.split('?')[0]), ['/health']);
  semToken(falso);
});

test('PC sem prova de identidade é tratado como desatualizado, sem mandar o token', async () => {
  const antigo = await subir({ id: ID, token: TOKEN, antigo: true });
  await assert.rejects(agent.status(pc(antigo.url)), (e: AgentError) => e.outdated && /desatualizado/.test(e.message));
  semToken(antigo);
});

test('outro PC no endereço salvo não recebe pedido', async () => {
  const outro = await subir({ id: 'ffffffffffff', token: TOKEN });
  await assert.rejects(agent.status(pc(outro.url)), AgentError);
  assert.deepEqual(outro.recebidos.map((r) => r.url.split('?')[0]), ['/health']);
});

test('pareamento antigo, sem id, confia na prova do token', async () => {
  const bom = await subir({ id: ID, token: TOKEN });
  await agent.status(pc(bom.url, { agentId: undefined }));
  assert.equal(bom.recebidos.at(-1)?.assinado, true);
});

test('a busca na rede pula o impostor e acha o PC de verdade', async () => {
  const bom = await subir({ id: ID, token: TOKEN, host: '127.0.0.3' });
  const falso = await subir({ id: ID, token: 'chute', host: '127.0.0.2', port: bom.port });
  const achado = await findAgent(pc(`http://127.0.0.1:${bom.port}`));
  assert.equal(achado?.url, bom.url);
  semToken(falso);
});

test('só com o impostor na rede, a busca não acha nada', async () => {
  const falso = await subir({ id: ID, token: 'chute', host: '127.0.0.2' });
  assert.equal(await findAgent(pc(`http://127.0.0.1:${falso.port}`)), null);
  semToken(falso);
});

test('pedidos ao mesmo tempo não disputam o mesmo nonce', async () => {
  const bom = await subir({ id: ID, token: TOKEN });
  await Promise.all(Array.from({ length: 12 }, () => agent.status(pc(bom.url))));
  const nonces = bom.recebidos.filter((r) => r.url === '/status').map((r) => String(r.headers['x-switch-auth']).split(' ')[0]);
  assert.equal(new Set(nonces).size, 12);
});

test('a conferência feita antes serve ao pedido seguinte, uma vez', async () => {
  const bom = await subir({ id: ID, token: TOKEN });
  const alvo = pc(bom.url);
  const quem = await identity.identify(alvo, 2000);
  assert.equal(quem?.kind, 'ok');
  identity.keepNonce(alvo, quem);
  await agent.status(alvo);
  await agent.status(alvo);
  assert.deepEqual(bom.recebidos.map((r) => r.url.split('?')[0]), ['/health', '/status', '/health', '/status']);
});
