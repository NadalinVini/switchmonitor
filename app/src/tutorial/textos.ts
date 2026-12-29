import type { IconName } from '../ui';

/** Onde o tour pode apontar: cada id é um <Alvo> na aba Telas (ou na barra de abas). */
export type AlvoId = 'mesa' | 'estado' | 'modos' | 'desligar' | 'ajustes' | 'ligar';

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
    id: 'mesa',
    titulo: 'Troque os monitores aqui',
    texto: 'Um toque no nome do computador passa todos os monitores para ele. Para trocar um só, toque na linha embaixo dos botões.',
  },
  {
    id: 'estado',
    titulo: 'Veja se o PC está pronto',
    texto: '“Ligado” quer dizer que ele recebe seus pedidos. É o PC que troca as telas, então ele precisa estar ligado até para passar tudo para o Mac.',
  },
  {
    id: 'modos',
    titulo: 'Prepare tudo com um modo',
    texto: 'Monitores, telas, som, TV, Steam e Hydra mudam juntos. Um toque já aplica, sem confirmar. O modo em uso fica com a borda verde. Segure um modo para editar ou excluir.',
  },
  {
    id: 'desligar',
    titulo: 'Desligue o PC daqui',
    texto: 'O app pede confirmação antes. Salve o que estiver aberto: os programas fecham sem salvar.',
  },
  {
    id: 'ajustes',
    titulo: 'O resto fica em Ajustes',
    texto: 'Crie e mude modos, confira as entradas dos monitores e veja o histórico. Para rever este tutorial, toque em Como usar o app.',
    fixo: true,
  },
];

/** Dica única, na primeira vez que o PC não responde. */
export const DICA_LIGAR: Passo = {
  id: 'ligar',
  titulo: 'O PC está desligado?',
  texto: 'Toque aqui para ligá-lo e deixe o app aberto até a barra terminar. Isso usa a ponte no Mac ou um atalho do iPhone, configurados em Ajustes.',
};

export const EXEMPLO_MODO: { nome: string; fatos: { icone: IconName; texto: string }[] } = {
  nome: 'Jogar na TV',
  fatos: [
    { icone: 'logo-apple', texto: 'Monitores no Mac' },
    { icone: 'tv-outline', texto: 'Liga a TV pela rede' },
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
    texto: 'Monitores, telas ligadas, som, TV, Steam e Hydra mudam juntos. Um exemplo:',
  },
  parear: {
    titulo: 'Agora, conecte o PC',
    passos: [
      'No PC, clique no ícone do SwitchMonitor, perto do relógio, e em Parear celular.',
      'Toque em Parear com o PC, aqui embaixo, e permita a câmera.',
      'Aponte para o QR code. Se o iPhone perguntar sobre a rede local, permita.',
    ],
    nota: 'O iPhone e o PC precisam estar na mesma rede.',
  },
  pronto: {
    titulo: 'Tudo pronto',
    texto: (pc: string) => `Este iPhone já está pareado com ${pc}. Veja agora onde fica cada coisa. Durante a explicação, tocar nas telas não troca nada.`,
  },
};
