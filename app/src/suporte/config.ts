import app from '../../app.json';

/**
 * Para onde vão os pedidos de ajuda e os relatórios de erro. Preencha em app.json, em `extra.suporte`:
 * - `email`: endereço que recebe os tickets; vazio = a pessoa escolhe por onde mandar, na folha de compartilhar;
 * - `erros`: o DSN de um projeto no Sentry; vazio = nenhum relatório sai do celular.
 * Os dois ficam públicos no app. O DSN só serve para enviar, não para ler.
 */
export const SUPORTE: { email: string; erros: string } = app.expo.extra.suporte;
export const VERSAO: string = app.expo.version;
export const POLITICA_URL = 'https://github.com/NadalinVini/switchmonitor/blob/main/docs/privacidade.md';
