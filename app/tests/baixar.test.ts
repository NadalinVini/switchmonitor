import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PERGUNTAS } from '../src/ajuda/perguntas';
import { BAIXAR, BAIXAR_ARQUIVO, BAIXAR_NA_TELA, BAIXAR_URL } from '../src/baixar';
import { APRESENTACAO } from '../src/tutorial/textos';

test('quem chega sem o programa do PC fica sabendo onde baixar, na apresentação e na ajuda', () => {
  assert.ok(APRESENTACAO.parear.passos[0].includes(BAIXAR_NA_TELA));
  assert.ok(JSON.stringify(PERGUNTAS.find((p) => p.id === 'baixar')).includes(BAIXAR_NA_TELA));
  assert.equal(BAIXAR_NA_TELA.replaceAll('\u200B', ''), BAIXAR);
  assert.equal(BAIXAR_URL, `https://${BAIXAR}`);
});

test('o nome do arquivo na ajuda é o que o script gera', () => {
  assert.ok(readFileSync(new URL('../../scripts/gerar-programa.ps1', import.meta.url), 'utf8').includes(`'${BAIXAR_ARQUIVO}'`));
});
