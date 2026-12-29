import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Tokens no Keychain do iPhone (ou no equivalente do Android), só neste aparelho: não vão para outro celular num backup.
 * A versão web, usada em testes, não tem cofre e guarda no armazenamento do navegador.
 */
const web = Platform.OS === 'web';
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const keyOf = (name: string) => `switchmonitor.token.${name}`;

export const readSecret = (name: string): Promise<string | null> => (web ? AsyncStorage.getItem(keyOf(name)) : SecureStore.getItemAsync(keyOf(name)));

/** Falha se o cofre recusar: quem chama não pode guardar o segredo em outro lugar. */
export const writeSecret = (name: string, value: string): Promise<void> =>
  web ? AsyncStorage.setItem(keyOf(name), value) : SecureStore.setItemAsync(keyOf(name), value, OPTIONS);

export const deleteSecret = (name: string): Promise<void> => (web ? AsyncStorage.removeItem(keyOf(name)) : SecureStore.deleteItemAsync(keyOf(name)));

/**
 * O token de um registro que veio do armazenamento comum. Até a v0.15 o token ficava ali (`plain`): ele vai para o cofre,
 * e `moved` diz que já pode sair de lá. Se o cofre falhar, o token continua onde estava, para ninguém perder o pareamento.
 */
export async function adoptSecret(name: string, plain: string | undefined): Promise<{ token: string; moved: boolean }> {
  if (!plain) return { token: (await readSecret(name).catch(() => null)) ?? '', moved: false };
  try {
    await writeSecret(name, plain);
    return { token: plain, moved: true };
  } catch {
    return { token: plain, moved: false };
  }
}
