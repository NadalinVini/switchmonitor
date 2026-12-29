import app from '../../app.json';

/**
 * Para onde vão os pedidos de ajuda e os relatórios de erro. Ficam em `app/.env.local`, fora do git (modelo em `app/env.exemplo`):
 * - EXPO_PUBLIC_SUPORTE_EMAIL: recebe os pedidos; vazio = a pessoa escolhe por onde mandar, na folha de compartilhar;
 * - EXPO_PUBLIC_ERROS_DSN: o endereço (DSN) do servidor de erros. O `agent/mac-erros/instalar.sh` o grava; serve também o de
 *   qualquer serviço que aceite o formato do Sentry. Vazio = nenhum relatório sai do celular.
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
const REPO = 'https://github.com/NadalinVini/switchmonitor/blob/main';
export const POLITICA_URL = `${REPO}/docs/privacidade.md`;
export const PONTE_URL = `${REPO}/agent/mac-bridge/README.md`;
