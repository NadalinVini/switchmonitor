import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buscar, PERGUNTAS, SECOES } from '../src/ajuda/perguntas';

const fonte = (nome: string) => readFileSync(new URL(`../src/screens/${nome}.tsx`, import.meta.url), 'utf8');
/** Os nomes das opções, lidos do código das telas: uma opção nova sem pergunta quebra o teste. */
const titulos = (nome: string, tag: string) => [...fonte(nome).matchAll(new RegExp(`<${tag}\\b[^>]*?\\btitle="([^"]+)"`, 'gs'))].map((m) => m[1]);
const cobertas = new Set(PERGUNTAS.flatMap((p) => p.cobre ?? []));

test('toda linha de Ajustes tem pergunta', () => {
  const faltam = titulos('AjustesScreen', 'Row').filter((t) => !['Como usar o app', 'Perguntas frequentes', 'Falar com o suporte'].includes(t) && !cobertas.has(t));
  assert.deepEqual(faltam, []);
});

test('toda opção do editor de modo tem pergunta', () => {
  const opcoes = titulos('ModesScreen', 'Disclosure');
  assert.ok(opcoes.length >= 6, `só achei ${opcoes.length} opções no editor`);
  assert.deepEqual(opcoes.filter((t) => !cobertas.has(t)), []);
});

test('o que foi preciso configurar para ligar a TV, o PC e entrar sem senha está explicado', () => {
  const tudo = JSON.stringify(PERGUNTAS);
  for (const termo of ['Ligar via Wi-Fi', 'Power On By PCI-E', 'ErP Ready', 'netplwiz', 'Windows Hello', 'senha da conta Microsoft', 'pacote mágico', 'DDC/CI', 'Suspender após']) assert.ok(tudo.includes(termo), termo);
});

test('cada pergunta tem id único, seção conhecida e resposta', () => {
  assert.equal(new Set(PERGUNTAS.map((p) => p.id)).size, PERGUNTAS.length);
  for (const p of PERGUNTAS) {
    assert.ok(SECOES.some((s) => s.id === p.secao), p.id);
    assert.ok(p.pergunta.length > 0 && p.resposta.length > 0, p.id);
  }
  for (const s of SECOES) assert.ok(PERGUNTAS.some((p) => p.secao === s.id), `seção vazia: ${s.id}`);
});

test('toda imagem citada existe', () => {
  for (const p of PERGUNTAS) for (const b of p.resposta) if (b.tipo === 'imagem') assert.ok(existsSync(new URL(`../assets/ajuda/${b.nome}.jpg`, import.meta.url)), b.nome);
});

test('a busca ignora acentos e maiúsculas e põe o título primeiro', () => {
  const ids = (q: string) => buscar(q).map((p) => p.id);
  assert.deepEqual(ids('conexao'), ids('CONEXÃO'));
  assert.equal(ids('tecla de atalho')[0], 'tecla');
  assert.ok(ids('senha').includes('entrar-sem-senha'));
  assert.ok(ids('wake on lan').includes('ligar-o-pc'));
  assert.deepEqual(ids('xyzxyz'), []);
  assert.equal(ids('   ').length, PERGUNTAS.length);
});
