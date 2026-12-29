// Deixa o Node rodar os testes sobre o código do app: resolve "./api" para "./api.ts" (o Metro faz isso no app) e troca
// os módulos nativos por versões em memória.
import { registerHooks } from 'node:module';

const FALSOS = {
  'expo-crypto': './falsos/expo-crypto.mjs',
  'expo-secure-store': './falsos/expo-secure-store.mjs',
  'react-native': './falsos/react-native.mjs',
  '@react-native-async-storage/async-storage': './falsos/async-storage.mjs',
};

registerHooks({
  resolve(specifier, context, next) {
    if (FALSOS[specifier]) return next(new URL(FALSOS[specifier], import.meta.url).href, context);
    if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) return next(specifier + '.ts', context);
    return next(specifier, context);
  },
});
