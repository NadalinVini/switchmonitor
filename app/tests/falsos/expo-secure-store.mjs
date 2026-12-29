// O Keychain em memória. `cofre.quebrado` faz toda gravação falhar.
export const cofre = { itens: new Map(), opcoes: new Map(), quebrado: false };
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 'so-neste-aparelho';
const conferir = (k) => {
  if (!/^[\w.-]+$/.test(k)) throw new Error(`chave inválida: ${k}`);
};
export async function getItemAsync(k) {
  conferir(k);
  return cofre.itens.get(k) ?? null;
}
export async function setItemAsync(k, v, opcoes) {
  conferir(k);
  if (cofre.quebrado) throw new Error('cofre indisponível');
  cofre.itens.set(k, v);
  cofre.opcoes.set(k, opcoes);
}
export async function deleteItemAsync(k) {
  conferir(k);
  cofre.itens.delete(k);
}
