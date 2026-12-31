import { BAIXAR_NA_TELA } from '../baixar';
import type { IconName } from '../ui';

/** Onde o tour pode apontar: cada id é um <Alvo> na aba Telas (ou na barra de abas). */
export type AlvoId = 'mesa' | 'estado' | 'modos' | 'ajustes' | 'ligar';

export interface Passo {
  id: AlvoId;
  titulo: string;
  texto: string;
  /** Fica na barra de abas, fora da rolagem da tela. */
  fixo?: boolean;
}

/** Tour da aba Telas, na ordem em que a pessoa vai usar. Passo sem o alvo na tela é pulado. */
export const PASSOS: Passo[] = [
  {
    id: 'modos',
    titulo: 'Prepare tudo com um modo',
    texto: 'Monitores, telas, som, TV e Steam mudam juntos. Um toque já aplica, sem confirmar. O modo em uso fica com a borda verde. Em Ver todos, dá para editar e excluir.',
  },
  {
    id: 'mesa',
    titulo: 'Veja e troque os monitores',
    texto: 'O desenho mostra qual computador está em cada monitor. Toque num deles para trocar só ele, ou para passar todos de uma vez.',
  },
  {
    id: 'estado',
    titulo: 'Desligue o PC daqui',
    texto: '“PC conectado” quer dizer que ele recebe seus pedidos. Toque para desligar ou reiniciar. É o PC que troca as telas, então ele precisa estar ligado até para passar tudo para o Mac.',
  },
  {
    id: 'ajustes',
    titulo: 'O resto fica em Ajustes',
    texto: 'Crie modos, escolha quais vêm primeiro, confira as entradas dos monitores e veja o histórico. Para rever este tutorial, toque em Como usar o app.',
    fixo: true,
  },
];

/** Dica única, na primeira vez que o PC não responde. */
export const DICA_LIGAR: Passo = {
  id: 'ligar',
  titulo: 'O PC está desligado?',
  texto: 'Toque aqui para ligá-lo e deixe o app aberto até o anel fechar. Isso usa a ponte no Mac ou um atalho do iPhone, configurados em Ajustes.',
};

export const EXEMPLO_MODO: { nome: string; fatos: { icone: IconName; texto: string }[] } = {
  nome: 'Jogar na TV',
  fatos: [
    { icone: 'logo-apple', texto: 'Monitores no Mac' },
    { icone: 'tv-outline', texto: 'Liga a TV' },
    { icone: 'volume-high-outline', texto: 'Som na TV' },
    { icone: 'logo-steam', texto: 'Abre o Steam em tela cheia' },
  ],
};

export const APRESENTACAO = {
  trocar: {
    titulo: 'Troque as telas com um toque',
    texto: 'Os mesmos monitores servem ao PC e ao Mac. O SwitchMonitor passa todos de um para o outro, sem mexer em cabos nem nos botões do monitor.',
    dica: 'Experimente. Aqui nada muda de verdade.',
  },
  modos: {
    titulo: 'Um modo prepara tudo',
    texto: 'Monitores, telas ligadas, som, TV e Steam mudam juntos. Um exemplo:',
  },
  parear: {
    titulo: 'Agora, conecte o PC',
    passos: [
      `No PC com Windows, baixe o programa em ${BAIXAR_NA_TELA}`,
      'Abra o programa. Aparece uma janela com um QR code.',
      'Toque em Parear com o PC, aqui embaixo, e aponte para o QR code.',
    ],
    nota: 'O iPhone e o PC precisam estar na mesma rede. Se o iPhone pedir a câmera ou a rede local, permita.\n\nJá tem o programa? No PC, clique no ícone dele, perto do relógio, e em Parear celular.',
  },
  pronto: {
    titulo: 'Tudo pronto',
    texto: (pc: string) => `Este iPhone já está pareado com ${pc}. Veja agora onde fica cada coisa. Durante a explicação, tocar nas telas não troca nada.`,
  },
};
