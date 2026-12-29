import app from '../../app.json';

/**
 * Para onde vão os pedidos de ajuda e os relatórios de erro. Ficam em `app/.env.local`, fora do git (modelo em `app/env.exemplo`):
 * - EXPO_PUBLIC_SUPORTE_EMAIL: recebe os pedidos; vazio = a pessoa escolhe por onde mandar, na folha de compartilhar;
 * - EXPO_PUBLIC_ERROS_DSN: o DSN de um projeto no Sentry, ou em outro serviço que aceite o mesmo formato, como o GlitchTip;
 *   vazio = nenhum relatório sai do celular.
 * Quem tem o app consegue ver os dois: não ponha segredos aqui. O DSN só serve para enviar, não para ler.
 *
 * O Expo troca `process.env.EXPO_PUBLIC_X` pelo valor ao gerar o app, e só reconhece esta forma escrita por extenso.
 */
export const SUPORTE = {
  email: process.env.EXPO_PUBLIC_SUPORTE_EMAIL ?? '',
  erros: process.env.EXPO_PUBLIC_ERROS_DSN ?? '',
};
export const VERSAO: string = app.expo.version;
// TODO(publicar): preencher o responsável e o contato na política antes de enviar à App Store (docs/antes-de-publicar.md).
export const POLITICA_URL = 'https://github.com/NadalinVini/switchmonitor/blob/main/docs/privacidade.md';
