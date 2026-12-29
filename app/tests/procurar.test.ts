import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { afterEach, test } from 'node:test';
import { scanNetwork } from '../src/demo/procurar';

const abertos: Server[] = [];
afterEach(() => abertos.splice(0).forEach((s) => (s.closeAllConnections(), s.close())));
const subir = (host: string, port: number, body: string, status = 200) =>
  new Promise<number>((ok) => {
    const s = createServer((_, res) => res.writeHead(status).end(body)).listen(port, host, () => ok((s.address() as { port: number }).port));
    abertos.push(s);
  });

test('acha PCs com o SwitchMonitor e TVs LG, e ignora o resto', async () => {
  const pc = await subir('127.0.0.5', 0, JSON.stringify({ id: 'a1b2c3d4e5f6', os: 'windows', version: '0.12.0', api: 3 }));
  await subir('127.0.0.6', pc, JSON.stringify({ name: 'ponte-mac', version: '0.1.0' }));
  await subir('127.0.0.7', pc, 'uma página qualquer');
  const tv = await subir('127.0.0.8', 0, 'Hello world\n');
  await subir('127.0.0.9', tv, '<html>Hello world do vizinho</html>');
  const passos: number[] = [];
  const r = await scanNetwork('127.0.0.1', { pcPort: pc, tvPort: tv, onProgress: (p) => passos.push(p) });
  assert.deepEqual(r, { pcs: 1, tvs: 1 });
  assert.equal(passos.at(-1), 1);
});

test('parar a busca devolve logo o que já achou', async () => {
  const stop = new AbortController();
  stop.abort();
  assert.deepEqual(await scanNetwork('127.0.0.1', { signal: stop.signal }), { pcs: 0, tvs: 0 });
});

test('sem um IP de rede local não procura nada', async () => {
  assert.equal(await scanNetwork('203.0.113.9', {}), null);
  assert.equal(await scanNetwork('0.0.0.0', {}), null);
});

test('sem nada na primeira volta, tenta mais uma: o iPhone pode estar perguntando sobre a rede local', async () => {
  let pedidos = 0;
  const fetchReal = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    pedidos++;
    if (pedidos > 2 * 254 && url === 'http://127.0.0.9:3000/') return new Response('Hello world');
    throw new Error('bloqueado');
  }) as typeof fetch;
  try {
    assert.deepEqual(await scanNetwork('127.0.0.1', {}), { pcs: 0, tvs: 1 });
  } finally {
    globalThis.fetch = fetchReal;
  }
});
