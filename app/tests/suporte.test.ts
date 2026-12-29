import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { parecidas } from '../src/ajuda/perguntas';
import { apagarErros, consentir, lerConsentimento, listarErros, registrar, sentryUrl } from '../src/suporte/erros';
import { limpar, segredosDe } from '../src/suporte/limpar';
import { diagnostico, montarTicket } from '../src/suporte/ticket';
import type { AgentView } from '../src/store';
import { disco } from './falsos/async-storage.mjs';

const TOKEN = 'TokenDeTeste23456789Abcd';
const view = {
  agent: { id: 'x', name: 'PC DO FULANO', kind: 'windows', agentUrl: 'http://192.168.1.10:7480', token: TOKEN, agentId: 'a1b2c3d4e5f6', hostname: 'DESKTOP-FULANO' },
  link: 'online',
  error: 'PC DO FULANO: sem resposta em http://192.168.1.10:7480',
  errorStatus: null,
  setup: {
    version: 1, revision: 1,
    computers: [{ id: 'a1b2c3d4e5f6', name: 'PC DO FULANO', kind: 'windows' }, { id: 'mac', name: 'Mac da Ciclana', kind: 'mac' }],
    monitors: [{ id: 'SERIE-MONITOR-1', model: 'ACME Monitor1', supportedInputs: [15], inputs: {} }],
    modes: [{ id: 'trabalho-secreto', name: 'Trabalho secreto', computerId: 'mac', desk: {}, screens: null, audio: null, steam: 'open', hotkey: null }],
  },
  status: null,
} as unknown as AgentView;
const PESSOAIS = [TOKEN, 'a1b2c3d4e5f6', 'FULANO', 'Ciclana', '192.168.1.10', 'SERIE-MONITOR-1', 'ACME', 'Trabalho secreto', 'trabalho-secreto', 'AA:BB:CC:DD:EE:FF', 'pessoa@exemplo.com'];
const semDados = (texto: string) => {
  for (const p of PESSOAIS) assert.ok(!texto.includes(p), `vazou: ${p}`);
};

test('a limpeza tira tudo o que identifica a pessoa ou a rede', () => {
  const sujo = `PC DO FULANO ${TOKEN} em http://192.168.1.10:7480/setup (DESKTOP-FULANO.local) AA:BB:CC:DD:EE:FF aa-bb-cc-dd-ee-ff SERIE-MONITOR-1 ACME Monitor1 C:\\Users\\Fulano Beltrano\\x.ts /Users/fulano/y pessoa@exemplo.com uuid:1234-5678 fe80::1ff:fe23:4567:890a`;
  const limpo = limpar(sujo, segredosDe([view]));
  semDados(limpo);
  assert.doesNotMatch(limpo, /fulano|beltrano|uuid:1234|fe80/i);
  assert.match(limpo, /setup/, 'o que ajuda a achar o erro continua');
});

test('a limpeza não estraga uma mensagem comum', () => {
  const m = 'Nenhuma saída de som deste modo está disponível (código 5, HDMI 1, v0.17.0, 12:30:45).';
  assert.equal(limpar(m, []), m);
});

test('o ticket tem o que a pessoa escreveu e o diagnóstico sem dados dela', () => {
  const t = montarTicket({ tipo: 'problema', assunto: 'Modo falha', descricao: 'A TV não liga.' }, diagnostico([view], { app: '0.17.0', sistema: 'iOS 27.1' }, []));
  assert.equal(t.assunto, '[Problema] Modo falha');
  for (const parte of ['A TV não liga.', '0.17.0', 'iOS 27.1', '1 monitor', '2 computadores', '1 modo', 'online']) assert.ok(t.corpo.includes(parte), parte);
  semDados(t.corpo);
});

test('sem o diagnóstico, só vai o texto da pessoa', () => {
  assert.equal(montarTicket({ tipo: 'melhoria', assunto: 'Ideia', descricao: 'Quero um widget.' }, null).corpo, 'Quero um widget.');
});

test('o token não vai nem se a pessoa colar', () => {
  const t = montarTicket({ tipo: 'duvida', assunto: `Token ${TOKEN}`, descricao: `Meu token é ${TOKEN}` }, null, [TOKEN]);
  assert.ok(!`${t.assunto} ${t.corpo}`.includes(TOKEN));
});

test('antes do ticket, sugere perguntas parecidas', () => {
  assert.ok(parecidas('a televisão não está ligando pela rede').some((p) => p.secao === 'tv'));
  assert.ok(parecidas('o pc para na tela de senha quando liga').map((p) => p.id).includes('entrar-sem-senha'));
  assert.deepEqual(parecidas('oi'), []);
  assert.ok(parecidas('monitor monitor monitor').length <= 3);
});

// ---- erros ----

const DSN = 'https://chavepublica@o1.ingest.exemplo.com/42';
const fetchReal = globalThis.fetch;
let enviados: { url: string; body: string }[] = [];
beforeEach(() => {
  disco.clear();
  enviados = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    enviados.push({ url, body: String(init.body) });
    return new Response('{}');
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = fetchReal;
});
const erro = () => new Error(`Falhou em ${view.agent.agentUrl} com ${TOKEN}`);

test('sem autorização, o erro fica só no celular', async () => {
  await registrar(erro(), { segredos: segredosDe([view]), destino: DSN });
  await consentir(false);
  await registrar(erro(), { segredos: segredosDe([view]), destino: DSN });
  assert.deepEqual(enviados, []);
  assert.equal((await listarErros()).length, 2);
  semDados([...disco.values()].join('\n'));
});

test('com autorização, envia o erro limpo, no formato do Sentry', async () => {
  await consentir(true);
  await registrar(erro(), { segredos: segredosDe([view]), destino: DSN, app: '0.17.0', etiquetas: { tela: 'Telas' } });
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].url, 'https://o1.ingest.exemplo.com/api/42/envelope/?sentry_key=chavepublica&sentry_version=7');
  const [cabeca, item, evento] = enviados[0].body.split('\n').map((l) => JSON.parse(l));
  assert.match(cabeca.event_id, /^[0-9a-f]{32}$/);
  assert.equal(item.type, 'event');
  assert.equal(evento.release, 'switchmonitor@0.17.0');
  assert.equal(evento.tags.tela, 'Telas');
  assert.equal(evento.user, undefined);
  semDados(enviados[0].body);
});

test('sem destino configurado, nada é enviado nem com autorização', async () => {
  await consentir(true);
  await registrar(erro(), { segredos: [], destino: '' });
  assert.deepEqual(enviados, []);
});

test('retirar a autorização vale na hora', async () => {
  await consentir(true);
  await consentir(false);
  assert.equal(await lerConsentimento(), false);
  await registrar(erro(), { segredos: [], destino: DSN });
  assert.deepEqual(enviados, []);
});

test('nunca perguntado é diferente de não', async () => assert.equal(await lerConsentimento(), null));

test('guarda os 20 mais recentes e apaga quando a pessoa pede', async () => {
  for (let i = 0; i < 25; i++) await registrar(new Error(`erro ${i}`), { segredos: [], destino: '' });
  const lista = await listarErros();
  assert.equal(lista.length, 20);
  assert.equal(lista[0].mensagem, 'erro 24');
  await apagarErros();
  assert.deepEqual(await listarErros(), []);
});

test('uma falha ao enviar não derruba o app', async () => {
  globalThis.fetch = (async () => {
    throw new Error('sem internet');
  }) as typeof fetch;
  await consentir(true);
  await registrar(erro(), { segredos: [], destino: DSN });
});

test('endereço do Sentry malformado não envia', () => {
  for (const d of ['', 'lixo', 'https://sem-chave.exemplo.com/1', 'http://k@inseguro.exemplo.com/1']) assert.equal(sentryUrl(d), null, d);
});

test('uma mensagem gigante não trava o app', async () => {
  const antes = Date.now();
  await registrar(new Error('a1'.repeat(100_000)), { segredos: [], destino: '' });
  assert.ok(Date.now() - antes < 500, `levou ${Date.now() - antes} ms`);
});

test('o id de um modo também é nome: sai junto', () => {
  assert.ok(!limpar('Modo "trabalho-secreto" não existe.', segredosDe([view])).includes('trabalho-secreto'));
});

test('sem HTTPS, só um servidor da rede de casa pode receber os erros', () => {
  const envio = '/api/1/envelope/?sentry_key=k&sentry_version=7';
  for (const casa of ['meu-mac.local:8000', '192.168.1.10:8000', '10.0.0.5', '172.16.0.9:8000', '172.31.255.1'])
    assert.equal(sentryUrl(`http://k@${casa}/1`), `http://${casa}${envio}`, casa);
  // Nomes e endereços que só parecem ser de casa.
  for (const fora of ['exemplo.com', '192.168.1.10.exemplo.com', 'meu-mac.local.exemplo.com', '172.32.0.1', '11.0.0.5', '8.8.8.8:8000', '.local', 'localxlocal'])
    assert.equal(sentryUrl(`http://k@${fora}/1`), null, fora);
});
