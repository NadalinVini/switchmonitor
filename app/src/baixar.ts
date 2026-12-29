/**
 * De onde a pessoa baixa o programa do PC: a versão mais recente publicada no GitHub (gerada por scripts/gerar-programa.ps1).
 * O endereço aparece por extenso no app, porque quem lê está no celular e vai abri-lo no PC.
 */
export const BAIXAR = 'github.com/NadalinVini/switchmonitor/releases/latest';
export const BAIXAR_URL = `https://${BAIXAR}`;
/** Só para mostrar: quebra a linha depois das barras, e não no meio de uma palavra. Copiar daqui levaria os espaços invisíveis. */
export const BAIXAR_NA_TELA = BAIXAR.replace(/\//g, '/\u200B');
/** O nome do arquivo na página, como sai do script. */
export const BAIXAR_ARQUIVO = 'SwitchMonitor.exe';
