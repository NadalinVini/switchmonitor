import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { getRandomBytes } from 'expo-crypto';

/**
 * Autenticação sem mandar o token pela rede (contrato em docs/arquitetura.md, "Autenticação"; os valores de teste, que o
 * agente também usa, ficam em agent/tests/autenticacao.json). O PC prova que conhece o token, e o app assina os pedidos.
 */
const mac = (token: string, ...parts: string[]) => bytesToHex(hmac(sha256, utf8ToBytes(token), utf8ToBytes(parts.join('\n'))));

/** Desafio novo a cada pergunta: uma prova gravada na rede não serve de novo. */
export const newChallenge = () => bytesToHex(getRandomBytes(16));

/** O que o PC de verdade responde ao desafio. */
export const prove = (token: string, agentId: string, challenge: string, nonce: string) => mac(token, 'switchmonitor/pc/1', agentId, challenge, nonce);

/** Assinatura de um pedido: vale só para este método, caminho, corpo e nonce. */
export const sign = (token: string, method: string, target: string, nonce: string, body: string) =>
  mac(token, 'switchmonitor/pedido/1', method, target, nonce, bytesToHex(sha256(utf8ToBytes(body))));
