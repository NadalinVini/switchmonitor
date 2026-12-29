import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { newChallenge, prove, sign } from '../src/auth';

const v = JSON.parse(readFileSync(new URL('../../agent/tests/autenticacao.json', import.meta.url), 'utf8'));

test('a prova do PC e as assinaturas batem com o contrato', () => {
  assert.equal(prove(v.token, v.proof.id, v.proof.challenge, v.proof.nonce), v.proof.mac);
  for (const r of v.requests) assert.equal(sign(v.token, r.method, r.target, r.nonce, r.body), r.mac);
});

test('cada desafio é novo e tem o formato que o PC aceita', () => {
  const a = newChallenge();
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, newChallenge());
});
