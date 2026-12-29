import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyMode, tvActionOf, withTvAction } from '../src/modes';
import type { Mode } from '../src/types';

const modo = (over: Partial<Mode>): Mode => ({ ...emptyMode('pc'), id: 'm', name: 'M', tvs: null, ...over });

test('com uma TV, a ação fica no campo de sempre', () => {
  assert.deepEqual(withTvAction(modo({}), 'a', 'on', ['a']), modo({ tv: 'on' }));
  assert.equal(tvActionOf(modo({ tv: 'off' }), 'a', ['a']), 'off');
});

test('modo feito para duas TVs continua editável quando sobra uma', () => {
  const m = modo({ tvs: { a: 'on', b: 'off' } });
  assert.equal(tvActionOf(m, 'a', ['a']), 'on', 'mostra o que o modo faz de verdade');
  assert.deepEqual(withTvAction(m, 'a', 'off', ['a']), modo({ tv: 'off' }));
  assert.deepEqual(withTvAction(m, 'a', null, ['a']), modo({}));
});

test('com duas, muda só a escolhida e esquece TVs que não existem mais', () => {
  assert.deepEqual(withTvAction(modo({ tvs: { a: 'on', velha: 'off' } }), 'b', 'off', ['a', 'b']).tvs, { a: 'on', b: 'off' });
  assert.deepEqual(withTvAction(modo({ tv: 'on' }), 'b', 'off', ['a', 'b']), modo({ tvs: { a: 'on', b: 'off' } }));
  assert.equal(withTvAction(modo({ tvs: { a: 'on' } }), 'a', null, ['a', 'b']).tvs, null);
});

test('um agente que não conhece o campo tvs não o recebe', () => {
  const { tvs: _, ...antigo } = modo({});
  assert.equal('tvs' in withTvAction(antigo as Mode, 'tv', 'on', []), false);
});
