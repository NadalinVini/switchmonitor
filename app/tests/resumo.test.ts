import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWorld } from '../src/demo/montar';
import { emptyMode, modeSummary } from '../src/modes';
import type { Mode } from '../src/types';

const { setup } = buildWorld({ computers: ['windows', 'mac'], monitors: 2, tvs: 1 });
const resumo = (nome: string) => modeSummary(setup.modes.find((m) => m.name === nome)!, setup);
const modo = (over: Partial<Mode>) => modeSummary({ ...emptyMode(setup.computers[0].id), ...over }, setup);

test('o resumo do modo é uma frase, com o mais importante primeiro', () => {
  assert.equal(resumo('Jogar na TV'), 'Monitores no Mac, Windows só em TV da sala, liga a TV, abre o Steam, som em TV da sala');
  assert.equal(resumo('Foco'), 'Monitor 1 no PC, Windows só em Monitor 1');
  assert.equal(resumo('Dividir a mesa'), 'Monitor 1 no PC, Monitor 2 no Mac');
  assert.equal(resumo('Trabalhar'), 'Monitores no Mac, desliga a TV, som em Headset');
});

test('não repete as telas quando são todos os monitores do modo', () => {
  assert.equal(resumo('Jogar na mesa'), 'Monitores no PC, desliga a TV, abre o Steam, som em Headset');
});

test('modo sem monitores começa pelo que ele muda, e modo vazio diz isso', () => {
  assert.equal(modo({ steam: 'close', hydra: 'open' }), 'Fecha o Steam, abre o Hydra');
  assert.equal(modo({}), 'Não muda nada');
});
