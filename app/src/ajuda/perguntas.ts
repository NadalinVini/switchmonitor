import { BAIXAR_ARQUIVO, BAIXAR_NA_TELA } from '../baixar';

/** Imagens em assets/ajuda, tiradas do app na demonstração por scripts/imagens-ajuda.mjs. */
export type Imagem = 'mesa' | 'excluir' | 'ordem' | 'editor' | 'som' | 'monitores' | 'tv' | 'energia' | 'montar' | 'ligar';

export type Bloco =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'passos'; passos: string[] }
  /** Caminho num menu, desenhado como etiquetas em sequência. */
  | { tipo: 'caminho'; onde: string; itens: string[] }
  | { tipo: 'imagem'; nome: Imagem; descricao: string }
  | { tipo: 'aviso'; texto: string };

export interface Pergunta {
  id: string;
  secao: string;
  pergunta: string;
  resposta: Bloco[];
  /** Outras palavras com que alguém procuraria isto. */
  palavras?: string;
  /** Nomes de opções do app que esta pergunta explica (conferidos em tests/ajuda.test.ts). */
  cobre?: string[];
}

export const SECOES = [
  { id: 'comecar', titulo: 'Começar' },
  { id: 'telas', titulo: 'Aba Telas' },
  { id: 'modos', titulo: 'Modos' },
  { id: 'monitores', titulo: 'Monitores' },
  { id: 'tv', titulo: 'TV' },
  { id: 'energia', titulo: 'Ligar e desligar o PC' },
  { id: 'conexao', titulo: 'Conexão' },
  { id: 'seguranca', titulo: 'Segurança e privacidade' },
] as const;

const texto = (t: string): Bloco => ({ tipo: 'texto', texto: t });
const passos = (...p: string[]): Bloco => ({ tipo: 'passos', passos: p });
const caminho = (onde: string, ...itens: string[]): Bloco => ({ tipo: 'caminho', onde, itens });
const imagem = (nome: Imagem, descricao: string): Bloco => ({ tipo: 'imagem', nome, descricao });
const aviso = (t: string): Bloco => ({ tipo: 'aviso', texto: t });

export const PERGUNTAS: Pergunta[] = [
  // ---- Começar ----
  {
    id: 'preciso',
    secao: 'comecar',
    pergunta: 'O que eu preciso para usar?',
    resposta: [
      passos(
        'Um PC com Windows 11 e o programa SwitchMonitor aberto. É ele que troca as telas. Veja "Onde baixo o programa do PC?".',
        'Monitores com DDC/CI, ligados direto no PC, sem dock nem hub.',
        'Outro computador nos mesmos monitores, em outra entrada. Ele não precisa de programa.',
        'O celular na mesma rede do PC.',
      ),
      texto('A TV é opcional. Para o PC ligar e desligar a TV, ela precisa ser LG com webOS.'),
    ],
    palavras: 'requisitos instalar windows mac',
  },
  {
    id: 'baixar',
    secao: 'comecar',
    pergunta: 'Onde baixo o programa do PC?',
    resposta: [
      passos(
        `No PC, abra ${BAIXAR_NA_TELA} e baixe o arquivo ${BAIXAR_ARQUIVO}.`,
        'Guarde-o numa pasta que você não vai apagar, como Documentos. Ele passa a abrir com o Windows a partir dali.',
        'Abra o arquivo. Se o Windows perguntar sobre a rede, permita.',
        'Aparece uma janela com o QR code. Escaneie-o pelo app.',
      ),
      texto('O Windows pode mostrar "O Windows protegeu o computador", porque o programa ainda não tem uma assinatura paga. Se você baixou desse endereço, clique em Mais informações e em Executar assim mesmo.'),
      aviso('Baixe só desse endereço. Um arquivo vindo de outro lugar pode ter sido alterado.'),
      texto('Para atualizar: clique no ícone perto do relógio, em Sair, troque o arquivo pelo novo e abra. Seus modos continuam.'),
    ],
    palavras: 'download instalar exe atualizar versao desatualizado github smartscreen protegeu',
  },
  {
    id: 'parear',
    secao: 'comecar',
    pergunta: 'Como conecto o app ao PC?',
    resposta: [
      passos(
        'Abra o SwitchMonitor no PC. Se a janela com o QR code não aparecer, clique no ícone dele, perto do relógio, e em Parear celular.',
        'No app, toque em Parear com o PC e aponte para o QR code.',
        'Se o celular perguntar sobre a rede local, permita.',
      ),
      texto('Se você ler o QR code com a câmera do celular, o app mostra o endereço do PC e pergunta antes de parear.'),
      aviso('Só confirme se você acabou de ler o QR code do seu PC. Se o pedido aparecer sozinho, cancele.'),
    ],
    palavras: 'qr code conectar camera emparelhar',
    cobre: ['Computadores'],
  },
  {
    id: 'demonstracao',
    secao: 'comecar',
    pergunta: 'O que é a demonstração?',
    resposta: [
      texto('É o app inteiro funcionando com um PC, monitores e TV de mentira. Você diz o que tem e testa tudo sem instalar nada. Nada sai do celular e nada muda no seu PC.'),
      imagem('montar', 'Tela "Monte a sua mesa", com a escolha de computadores, monitores e TV'),
      texto('Uma faixa laranja fica acima das abas enquanto ela está aberta. Depois de parear, dá para trazer os modos dela para o PC em Ajustes → Demonstração.'),
    ],
    palavras: 'testar experimentar exemplo',
    cobre: ['Demonstração'],
  },
  {
    id: 'mac',
    secao: 'comecar',
    pergunta: 'Preciso instalar algo no Mac ou no outro computador?',
    resposta: [
      texto('Para trocar as telas, não. Quem manda os monitores para o outro computador é o PC com Windows, então ele precisa estar ligado.'),
      texto('A única coisa opcional no Mac é a Ponte, que liga o PC quando ele está desligado.'),
    ],
    palavras: 'macbook notebook segundo computador',
  },
  // ---- Aba Telas ----
  {
    id: 'mesa',
    secao: 'telas',
    pergunta: 'Como passo os monitores de um computador para outro?',
    resposta: [
      texto('Na aba Telas, toque no desenho do monitor e escolha o computador. Para mudar todos de uma vez, use o botão que começa com Passar, na mesma janela.'),
      imagem('mesa', 'Janela de um monitor, com um botão para cada computador e outro que passa todos'),
    ],
    palavras: 'mesa trocar tela entrada monitor',
  },
  {
    id: 'mesa-estado',
    secao: 'telas',
    pergunta: 'Por que o desenho do monitor mostra "não sei" ou "em outra entrada"?',
    resposta: [
      passos(
        '"Não sei": o PC ainda não conseguiu ler nem mandar uma entrada. Toque no monitor e escolha um computador.',
        '"Em outra entrada": o monitor está numa entrada que não é de nenhum computador de Ajustes → Monitores.',
      ),
      texto('Alguns monitores não deixam o PC ler a entrada depois da troca. Aí o desenho mostra a última que o PC mandou, e a janela do monitor avisa.'),
    ],
    palavras: 'ultima troca leitura',
  },
  {
    id: 'excluir-modo',
    secao: 'telas',
    pergunta: 'Como edito ou excluo um modo?',
    resposta: [
      passos(
        'Na aba Telas, toque em Ver todos e no "i" ao lado do modo. Segurar o modo faz o mesmo.',
        'Toque em Editar ou em Excluir.',
        'Para excluir vários, toque em Ver todos, em Selecionar e marque cada um.',
      ),
      imagem('excluir', 'Lista de modos com dois marcados e o botão Excluir'),
      texto('Excluiu sem querer? Toque em Desfazer, que fica na tela por alguns segundos.'),
    ],
    palavras: 'apagar remover deletar segurar varios',
  },
  {
    id: 'estado-pc',
    secao: 'telas',
    pergunta: 'O que significam Conectado, Sem resposta e Desatualizado?',
    resposta: [
      passos(
        'Conectado: o PC respondeu e recebe seus pedidos. Toque nele para desligar ou reiniciar.',
        'Sem resposta: ele está desligado, suspenso ou fora da rede.',
        'Procurando…: o endereço mudou, e o app está procurando o PC na rede.',
        'Desatualizado: o programa do PC é antigo para este app. Baixe o novo (veja "Onde baixo o programa do PC?").',
      ),
    ],
    palavras: 'offline procurando status desligar reiniciar',
  },
  {
    id: 'historico',
    secao: 'telas',
    pergunta: 'Onde vejo o que cada modo fez?',
    resposta: [texto('Em Ajustes → Histórico. Aparecem as 50 últimas vezes, com cada passo e de onde veio o pedido: o app, uma tecla, os Atalhos do iPhone ou o ícone no PC, por exemplo.')],
    palavras: 'log falha erro passos',
    cobre: ['Histórico'],
  },
  // ---- Modos ----
  {
    id: 'modo',
    secao: 'modos',
    pergunta: 'O que é um modo?',
    resposta: [
      texto('Um modo prepara tudo num toque: monitores, telas ligadas no Windows, som, TV, Steam e Hydra. O que você deixar em "Não mexer" continua como estava.'),
      imagem('editor', 'Editor de um modo, com cada coisa que ele muda'),
      texto('O modo salva sozinho a cada mudança. O que está em uso fica com a borda verde.'),
    ],
    palavras: 'criar perfil cena',
    cobre: ['Modos'],
  },
  {
    id: 'modos-prontos',
    secao: 'modos',
    pergunta: 'Tem modos prontos?',
    resposta: [
      texto('Tem. Em Ajustes → Modos → Modos prontos, o app monta modos com o que o seu PC tem. Você marca os que quer e confere qual aparelho é qual.'),
      texto('Eles são só acrescentados. Nada do que você já tem muda, e nenhum modo é aplicado.'),
    ],
    palavras: 'sugestao trazer importar',
    cobre: ['Modos prontos'],
  },
  {
    id: 'ordem',
    secao: 'modos',
    pergunta: 'Como escolho quais modos vêm primeiro?',
    resposta: [
      texto('Em Ajustes → Modos → Ordem dos modos, arraste cada modo pela alça à direita. O primeiro da lista é o primeiro da aba Telas.'),
      imagem('ordem', 'Lista numerada dos modos, com uma alça para arrastar em cada um'),
      texto('Quando não cabem todos na aba Telas, os últimos ficam no botão Mais. Tocar nele abre a lista completa.'),
    ],
    palavras: 'ordenar prioridade reordenar mover posicao mais',
    cobre: ['Ordem dos modos'],
  },
  {
    id: 'aparece-em',
    secao: 'modos',
    pergunta: 'O que é "Computador do modo"?',
    resposta: [texto('É o computador que o modo prepara. Num modo do PC, os monitores marcados em Telas do Windows já passam para o PC, sem você escolher. O menu do ícone no PC também separa os modos por computador.')],
    cobre: ['Computador do modo'],
  },
  {
    id: 'modo-monitores',
    secao: 'modos',
    pergunta: 'O que é "Qual computador aparece em cada monitor"?',
    resposta: [
      texto('É para qual computador o modo vira cada monitor. Em "Não mexer", o monitor continua onde está.'),
      aviso('Se um monitor vai para o outro computador, tire-o também de Telas do Windows. Senão, o Windows continua usando uma tela que você não vê.'),
    ],
  },
  {
    id: 'modo-telas',
    secao: 'modos',
    pergunta: 'O que é "Telas do Windows"?',
    resposta: [
      texto('São as telas que ficam ligadas no Windows, e qual é a principal. As outras desligam para o PC, como no atalho Win+P. É assim que um modo deixa só a TV ligada para jogar.'),
      texto('A parte de cima do editor troca a entrada do monitor, como o botão atrás dele. "Telas do Windows" muda só o que o PC usa.'),
    ],
    palavras: 'win+p principal estender',
    cobre: ['Telas do Windows'],
  },
  {
    id: 'modo-som',
    secao: 'modos',
    pergunta: 'Como funciona o som do modo?',
    resposta: [
      texto('Toque nas saídas na ordem que prefere. O PC usa a 1 e, se ela não estiver disponível, passa para a próxima.'),
      imagem('som', 'Lista de saídas de som numeradas por preferência'),
      texto('O som da TV ou de um monitor só aparece no Windows com essa tela em uso. Aplique o modo uma vez e depois escolha a saída.'),
    ],
    palavras: 'audio fone headset caixa volume saida',
    cobre: ['Som'],
  },
  {
    id: 'modo-tv',
    secao: 'modos',
    pergunta: 'O que o modo faz com a TV?',
    resposta: [
      passos(
        'Ligar: acende a TV pela rede e a põe na entrada do PC, no começo do modo.',
        'Desligar: apaga a TV no fim. Só acontece se ela estiver mostrando o PC, para não atrapalhar quem assiste.',
        'Não mexer: a TV fica como está.',
      ),
      texto('Com mais de uma TV conectada, você escolhe para cada uma.'),
    ],
    cobre: ['TV', 'Ligar ou desligar a TV'],
  },
  {
    id: 'steam',
    secao: 'modos',
    pergunta: 'Para que servem Steam e Hydra Big Picture?',
    resposta: [texto('O modo pode abrir ou fechar a tela cheia do Steam ou do Hydra Launcher, feita para usar com controle. O programa precisa estar instalado no PC.')],
    palavras: 'jogo controle tela cheia',
    cobre: ['Steam Big Picture', 'Hydra Big Picture'],
  },
  {
    id: 'tecla',
    secao: 'modos',
    pergunta: 'O que é a tecla de atalho?',
    resposta: [
      texto('É a opção "Tecla no PC": uma combinação no teclado do PC que aplica o modo sem o celular, em qualquer programa. Escolha de Ctrl+Alt+Shift+1 a 9 ou de F13 a F24.'),
      texto('Se o app disser que outro programa já usa a tecla, escolha outra.'),
    ],
    palavras: 'teclado hotkey',
    cobre: ['Tecla no PC'],
  },
  {
    id: 'modo-falhou',
    secao: 'modos',
    pergunta: 'O modo não fez tudo. E agora?',
    resposta: [
      texto('Um passo que falha não impede os outros. O modo fica com a borda vermelha: toque nele para ver o motivo, que também fica em Ajustes → Histórico. Os mais comuns:'),
      passos(
        '"não está ligado a este PC": o cabo do monitor está solto ou o monitor está sem energia.',
        '"sem entrada definida": escolha a entrada em Ajustes → Monitores.',
        '"PC bloqueado": o Windows está na tela de entrada. Entre nele e tente de novo.',
        'Som indisponível: a tela dona daquele som está desligada no Windows.',
      ),
      texto('Telas pretas mesmo trocando de modo? No PC, aperte Win+Ctrl+Shift+B. Se não resolver, reinicie pelo app: na aba Telas, toque em PC conectado.'),
    ],
    palavras: 'erro falha tela preta travou',
  },
  // ---- Monitores ----
  {
    id: 'entradas',
    secao: 'monitores',
    pergunta: 'Como digo em qual entrada está cada computador?',
    resposta: [
      texto('Em Ajustes → Monitores, abra o monitor e escolha a entrada de cada computador. O PC já sugere.'),
      imagem('monitores', 'Um monitor aberto, com a entrada de cada computador'),
      passos('Olhe atrás do monitor em qual entrada está cada cabo: HDMI 1, HDMI 2, DP…', 'Se aparecer "Falta", nenhum modo consegue mandar o monitor para aquele computador.'),
    ],
    palavras: 'hdmi displayport dp cabo errada',
    cobre: ['Monitores'],
  },
  {
    id: 'monitor-nao-troca',
    secao: 'monitores',
    pergunta: 'O monitor não troca. O que faço?',
    resposta: [
      passos('No menu do próprio monitor, ative DDC/CI. Em alguns modelos ele vem desligado.', 'Ligue o cabo direto no PC, sem dock, hub ou adaptador.', 'Confira a entrada em Ajustes → Monitores.'),
      texto('Alguns monitores não aceitam a troca por comando, e outros vão, mas não voltam. Nesses casos, só o botão do monitor resolve.'),
    ],
    palavras: 'ddc ci compativel funciona',
  },
  {
    id: 'monitor-volta',
    secao: 'monitores',
    pergunta: 'O monitor troca e volta sozinho. Por quê?',
    resposta: [texto('O outro computador deve estar dormindo, sem mandar imagem. Acorde-o e tente de novo. Se continuar, desligue a busca automática de entrada no menu do monitor.')],
    palavras: 'auto entrada automatica source',
  },
  // ---- TV ----
  {
    id: 'tv-conectar',
    secao: 'tv',
    pergunta: 'Como conecto a TV?',
    resposta: [
      texto('Funciona com TVs LG com webOS, na mesma rede do PC. Primeiro, deixe a TV ser ligada pela rede:'),
      caminho('Na TV', 'Geral', 'Dispositivos', 'Dispositivos externos', 'Ligar TV com o celular', 'Ligar via Wi-Fi'),
      texto('Ative mesmo que a TV use cabo de rede. O nome pode mudar um pouco conforme a versão.'),
      passos('No app, abra Ajustes → TV e toque em Procurar TV.', 'Toque na sua TV e aceite o pedido com o controle remoto.', 'Confira em qual HDMI está o PC.'),
      imagem('tv', 'TV conectada, com a entrada do PC e os botões de teste'),
    ],
    palavras: 'lg webos parear wifi rede hdmi televisao',
  },
  {
    id: 'tv-nao-liga',
    secao: 'tv',
    pergunta: 'A TV não liga. O que confiro?',
    resposta: [
      passos(
        'A TV está na tomada, e não numa régua desligada.',
        '"Ligar via Wi-Fi" está ativado na TV (veja "Como conecto a TV?").',
        'A TV e o PC estão na mesma rede.',
        'Em Ajustes → TV, "Ligar agora" funciona. Se pedir, conecte a TV de novo.',
      ),
      texto('Ela pode levar até 20 segundos. Depois de uma atualização da TV, pode ser preciso conectar de novo.'),
    ],
    palavras: 'nao acende apagada wake televisao rede',
  },
  {
    id: 'tv-varias',
    secao: 'tv',
    pergunta: 'Posso usar mais de uma TV?',
    resposta: [texto('Pode. Em Ajustes → TV, toque em Conectar outra TV. Nos modos, você escolhe o que fazer com cada uma. Se o PC não souber em qual HDMI está uma delas, escolha a entrada na mesma tela.')],
    palavras: 'duas tvs segunda televisao',
  },
  {
    id: 'tv-outra-marca',
    secao: 'tv',
    pergunta: 'Minha TV não é LG. Funciona?',
    resposta: [texto('Em parte. O modo consegue usar a TV como tela do Windows e mandar o som para ela. Ligar, desligar e trocar a entrada da TV pela rede só funciona nas LG com webOS.')],
    palavras: 'samsung sony tcl philips',
  },
  // ---- Energia ----
  {
    id: 'ligar-o-pc',
    secao: 'energia',
    pergunta: 'Como ligo o PC pelo celular?',
    resposta: [
      texto('O PC desligado acorda com um sinal da rede, o Wake-on-LAN. Isso se configura uma vez, no próprio PC.'),
      texto('1. Na BIOS, que se abre apertando Del ou F2 ao ligar o PC (nas placas ASUS):'),
      caminho('Na BIOS', 'Advanced', 'APM Configuration', 'Power On By PCI-E: Enabled'),
      caminho('Na BIOS', 'Advanced', 'APM Configuration', 'ErP Ready: Disabled'),
      texto('Em outras marcas os nomes mudam. Procure por Wake on LAN ou PCI-E.'),
      texto('2. No Windows, confira se a placa de rede aceita o pacote mágico:'),
      caminho('No Windows', 'Gerenciador de Dispositivos', 'Adaptadores de rede', 'Sua placa', 'Avançado', 'Wake on Magic Packet: Enabled'),
      texto('3. Deixe o PC ligado na rede por cabo e abra o app uma vez com ele ligado, para o app guardar o endereço da placa de rede.'),
      texto('4. Escolha quem manda o sinal. Veja "O que é a Ponte no Mac?" ou, sem um Mac sempre ligado, "Como crio o atalho que liga o PC?".'),
      imagem('ligar', 'Botão "Ligar o PC" quando o PC não responde'),
    ],
    palavras: 'wake on lan wol acordar bios desligado magic packet',
  },
  {
    id: 'ponte',
    secao: 'energia',
    pergunta: 'O que é a Ponte no Mac?',
    resposta: [
      texto('É um programa pequeno num Mac que fica sempre ligado. O app pede, e ele manda o sinal que acorda o PC. Com ela configurada, o botão "Ligar o PC" funciona sem outro app.'),
      texto('O passo a passo da instalação está em Ajustes → Ponte no Mac → Como instalar a ponte.'),
      texto('O endereço e o token aparecem no Terminal do Mac no fim da instalação. Digite-os em Ajustes → Ponte no Mac e toque em Testar a ponte.'),
    ],
    palavras: 'bridge wol',
    cobre: ['Ponte no Mac'],
  },
  {
    id: 'atalho-ligar',
    secao: 'energia',
    pergunta: 'Como crio o atalho que liga o PC?',
    resposta: [
      texto('Serve para quem não tem um Mac sempre ligado. O app Atalhos não manda esse sinal sozinho: ele precisa de outro app que mande.'),
      passos(
        'Instale no iPhone um app de Wake-on-LAN que tenha uma ação para o app Atalhos.',
        'Com o PC ligado, copie o endereço da placa de rede (MAC) em Ajustes → Atalhos do iPhone → Endereços do PC.',
        'No app Atalhos, crie um atalho chamado Ligar o PC. Ponha nele só a ação de Wake-on-LAN, com o endereço copiado.',
        'Desligue o PC e toque em Ligar o PC, na aba Telas.',
      ),
      texto('Deu outro nome ao atalho? Escreva o mesmo nome em Ajustes → Atalhos do iPhone.'),
    ],
    palavras: 'wake on lan wol acordar atalho sinal',
  },
  {
    id: 'atalhos',
    secao: 'energia',
    pergunta: 'Posso usar a Siri, um widget ou um adesivo NFC?',
    resposta: [
      texto('Pode, pelo app Atalhos do iPhone. Em Ajustes → Atalhos do iPhone estão os endereços do PC, o token e a URL pronta de cada modo.'),
      passos('No app Atalhos, crie um atalho com a ação Obter Conteúdo do URL.', 'Cole a URL do modo e escolha o método POST.', 'Acrescente o cabeçalho X-Switch-Token com o token.'),
      aviso('O token dá acesso ao PC. Não compartilhe o atalho nem mande print dele.'),
    ],
    palavras: 'siri nfc widget automacao',
    cobre: ['Atalhos do iPhone'],
  },
  {
    id: 'entrar-sem-senha',
    secao: 'energia',
    pergunta: 'O PC liga, mas para na tela de senha. Como resolvo?',
    resposta: [
      texto('O SwitchMonitor só abre depois que o Windows entra na sua conta. Para isso acontecer sozinho:'),
      texto('1. Desligue "permitir apenas a entrada do Windows Hello":'),
      caminho('No Windows', 'Configurações', 'Contas', 'Opções de entrada'),
      texto('2. Ligue a entrada automática:'),
      passos(
        'Aperte Win+R, digite netplwiz e tecle Enter.',
        'Desmarque "Os usuários devem digitar um nome de usuário e uma senha para usar este computador".',
        'Digite o e-mail e a senha da conta Microsoft, não o PIN.',
      ),
      texto('Se a caixa não aparecer, use o programa Autologon, da Microsoft (Sysinternals).'),
      aviso('Quem ligar o PC entra na sua conta. Faça isso só num PC que fica em casa. Se você trocar a senha, repita o passo 2.'),
    ],
    palavras: 'login automatico pin netplwiz sem senha entrada tela de bloqueio',
  },
  {
    id: 'nao-dormir',
    secao: 'energia',
    pergunta: 'Que ajustes do Windows evitam surpresas?',
    resposta: [
      texto('Para o PC não dormir nem parar numa tela de aviso:'),
      caminho('No Windows', 'Configurações', 'Sistema', 'Energia', 'Suspender após: Nunca'),
      caminho('No Windows', 'Configurações', 'Contas', 'Opções de entrada', 'Exigir que você entre novamente: Nunca'),
      caminho('No Windows', 'Configurações', 'Sistema', 'Notificações', 'Configurações adicionais'),
      texto('No último, desmarque a experiência de boas-vindas e as sugestões para concluir a configuração. Elas aparecem depois de atualizações e pedem teclado e mouse.'),
    ],
    palavras: 'suspender hibernar atualizacao boas-vindas',
  },
  {
    id: 'ao-desligar',
    secao: 'energia',
    pergunta: 'O que é "Ao desligar o PC"?',
    resposta: [
      texto('Com a regra ligada, os monitores que estavam no Windows passam para o Mac antes de o PC desligar. Assim você não fica com telas sem imagem.'),
      imagem('energia', 'A regra "Passar os monitores para o Mac" e a tecla de desligar'),
      texto('A tecla de desligar é opcional: aperte duas vezes em 3 segundos no teclado do PC. Reiniciar não conta.'),
      aviso('Desligar pelo app fecha os programas sem salvar.'),
    ],
    cobre: ['Ao desligar o PC'],
  },
  // ---- Conexão ----
  {
    id: 'pc-nao-aparece',
    secao: 'conexao',
    pergunta: 'O app não acha o PC. O que confiro?',
    resposta: [
      passos('O PC está ligado, com o ícone do SwitchMonitor perto do relógio.', 'O celular está no Wi-Fi da mesma rede. Rede de convidados não serve.', 'No celular, o acesso à rede local está permitido para o app.'),
      caminho('No iPhone', 'Ajustes', 'Privacidade e Segurança', 'Rede Local'),
      texto('Se o Windows perguntou sobre a rede e você negou, libere o SwitchMonitor:'),
      caminho('No Windows', 'Segurança do Windows', 'Firewall e proteção de rede', 'Permitir um aplicativo pelo firewall'),
    ],
    palavras: 'sem resposta conexao firewall wifi rede local offline',
  },
  {
    id: 'token-mudou',
    secao: 'conexao',
    pergunta: 'O app diz que o PC não reconhece este celular. E agora?',
    resposta: [
      texto('O celular fala com o PC usando uma chave de acesso, o token. Ela muda quando alguém toca em Gerar novo token no PC, e aí todos os celulares precisam ler o QR code de novo.'),
      texto('Vá em Ajustes → Computadores e escaneie o QR code da janela Parear celular.'),
    ],
    palavras: 'token mudou invalido 401 qr code novo',
  },
  {
    id: 'trocar-celular',
    secao: 'conexao',
    pergunta: 'Troquei de celular. Perco meus modos?',
    resposta: [texto('Não. Os modos e monitores ficam no PC. No celular novo, leia o QR code e tudo aparece. A chave de acesso não passa de um celular para outro, por segurança.')],
    palavras: 'iphone novo backup reinstalar',
  },
  {
    id: 'fora-de-casa',
    secao: 'conexao',
    pergunta: 'Funciona fora de casa?',
    resposta: [texto('Não. O app fala direto com o PC pela sua rede, sem servidor na internet. Fora dela, só com uma VPN sua para casa.')],
    palavras: 'internet remoto 4g 5g vpn',
  },
  // ---- Segurança ----
  {
    id: 'dados',
    secao: 'seguranca',
    pergunta: 'Que dados saem do celular?',
    resposta: [
      texto('Os pedidos vão só para o seu PC, pela sua rede. O app não tem conta nem login, e os modos ficam guardados no PC.'),
      texto('Relatórios de erro só são enviados se você autorizar, em Ajustes → Privacidade. Um ticket só sai quando você toca em enviar, e você vê o texto antes.'),
    ],
    palavras: 'privacidade nuvem coleta telemetria',
    cobre: ['Privacidade'],
  },
  {
    id: 'acesso',
    secao: 'seguranca',
    pergunta: 'Alguém da minha rede consegue mexer no meu PC?',
    resposta: [
      texto('Só com a chave de acesso (o token), que está no QR code. O app confere se é mesmo o seu PC antes de cada pedido e nunca manda o token pela rede.'),
      passos('Não mostre o QR code nem o token a ninguém.', 'Para cortar o acesso de todos os celulares, toque em ↻ na janela Parear celular do PC.', 'Neste celular, os pareamentos se apagam em Ajustes → Avançado.'),
    ],
    palavras: 'seguranca token hacker invadir',
    cobre: ['Avançado'],
  },
];

const simples = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const textoDe = (b: Bloco): string => (b.tipo === 'passos' ? b.passos.join(' ') : b.tipo === 'caminho' ? [b.onde, ...b.itens].join(' ') : b.tipo === 'imagem' ? b.descricao : b.texto);

/** Perguntas com todas as palavras procuradas; as que as têm no título vêm antes. Sem busca, todas, na ordem das seções. */
export function buscar(procura: string): Pergunta[] {
  const palavras = simples(procura).split(/\s+/).filter(Boolean);
  if (palavras.length === 0) return PERGUNTAS;
  const tem = (t: string) => palavras.every((p) => simples(t).includes(p));
  const noTitulo = PERGUNTAS.filter((p) => tem(p.pergunta));
  const noResto = PERGUNTAS.filter((p) => !noTitulo.includes(p) && tem([p.pergunta, p.palavras ?? '', ...(p.cobre ?? []), ...p.resposta.map(textoDe)].join(' ')));
  return [...noTitulo, ...noResto];
}

const VAZIAS = new Set(['para', 'quando', 'esta', 'pela', 'pelo', 'como', 'meus', 'minha', 'mais', 'isso', 'esse', 'essa', 'fica', 'nada', 'todo', 'toda', 'aqui', 'depois']);

/** Até três perguntas que podem responder a um texto livre, para mostrar antes do ticket. */
export function parecidas(texto: string): Pergunta[] {
  // O começo da palavra basta: "ligando", "liga" e "ligar" são a mesma coisa aqui.
  const raizes = [...new Set(simples(texto).split(/[^a-z0-9]+/).filter((p) => p.length >= 4 && !VAZIAS.has(p)).map((p) => p.slice(0, 5)))];
  const pontos = (p: Pergunta) => {
    const forte = simples([p.pergunta, p.palavras ?? '', ...(p.cobre ?? [])].join(' '));
    const fraco = simples(p.resposta.map(textoDe).join(' '));
    return raizes.reduce((n, r) => n + (forte.includes(r) || forte.includes(r.slice(0, 4)) ? 2 : fraco.includes(r) ? 1 : 0), 0);
  };
  return PERGUNTAS.map((p) => ({ p, n: pontos(p) }))
    .filter((x) => x.n >= 2)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map((x) => x.p);
}
