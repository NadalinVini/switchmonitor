import { Ionicons } from '@expo/vector-icons';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { useTourGuide } from '@wrack/react-native-tour-guide';
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BAIXAR_NA_TELA } from '../baixar';
import { AudioPicker } from '../components/AudioPicker';
import { BaixarPc } from '../components/BaixarPc';
import { Barra } from '../components/Barra';
import { Folha } from '../components/Folha';
import { JanelaDasTelas, type Energia, type Janela } from '../components/JanelaDasTelas';
import { MaisModos, ModeTile } from '../components/ModeTile';
import { Monitores } from '../components/Monitores';
import { WakePc } from '../components/WakePc';
import { useDemo } from '../demo/demo';
import { contar } from '../excluirModos';
import { error as hapticError, success, tapLight } from '../feedback';
import { navigationRef } from '../navigation';
import { alturaDoModo, alturaMaxima, encaixe, MEDIDAS, modosDoPainel, monitoresDaMesa, partirModos } from '../painel';
import { useOpenScanner } from '../scanner';
import { addModes, type ModeToAdd } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { RADIUS, useTheme } from '../theme';
import { Alvo, useTourDasTelas } from '../tutorial/tutorial';
import type { Setup } from '../types';
import { EmptyState, ExtraBottomContext, PrimaryButton, SegmentedControl, type IconName } from '../ui';

const DESFAZER_MS = 8000;
/** O PC leva uns 5 s para sumir da rede depois de aceitar; passado isto, o app para de dizer "Desligando…". */
const ENERGIA_MS = 90_000;

/**
 * O PC não responde (desligado ou fora da rede), sem ter respondido com erro. A busca na rede ("Procurando…") também conta:
 * ela recomeça de tempos em tempos e, se escondesse o "Ligar o PC", perderia a espera em andamento.
 */
const dormindo = (view: AgentView) => (view.link === 'offline' || view.link === 'searching') && view.errorStatus == null;

/** Aba "Telas": uso diário, numa tela só. O que é detalhe abre numa janela que sobe de baixo. */
export function TelasScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { views, audioPrompt } = useStore();
  const { isActive: noTour } = useTourGuide();
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [energia, setEnergia] = useState<{ agentId: string; qual: Energia } | null>(null);
  const [janela, setJanela] = useState<Janela | null>(null);
  const view = views.find((v) => v.agent.id === escolhido) ?? views.find((v) => v.agent.kind === 'windows') ?? views[0];

  // Um Modal por vez: aberta por baixo de outro, a janela ficaria invisível no iPhone, e a tela, sem responder.
  const livre = !audioPrompt && !noTour;
  const abrir = useCallback((j: Janela) => livre && setJanela(j), [livre]);
  /** Fecha `qual`, se ainda for ela que está aberta; sem `qual`, a que estiver. */
  const fechar = useCallback((qual?: Janela) => setJanela((j) => (qual && j !== qual ? j : null)), []);

  // "Desligando…" vale até o PC sumir da rede.
  const link = view?.link;
  useEffect(() => {
    if (!energia) return;
    if (link !== 'online') {
      setEnergia(null);
      return;
    }
    const timer = setTimeout(() => setEnergia(null), ENERGIA_MS);
    return () => clearTimeout(timer);
  }, [energia, link]);
  const saindo = energia && energia.agentId === view?.agent.id ? energia.qual : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.groupedBg }}>
      <View style={[styles.topo, { paddingTop: insets.top }]}>
        <Text accessibilityRole="header" style={[t.type.largeTitle, styles.titulo, { color: t.colors.label }]}>
          Telas
        </Text>
        {view && (
          <Alvo id="estado">
            <Estado view={view} saindo={saindo} onPress={() => abrir({ tipo: 'pc' })} />
          </Alvo>
        )}
      </View>
      {views.length > 1 && (
        <View style={styles.pcs}>
          <SegmentedControl
            segments={views.map((v) => ({ key: v.agent.id, label: v.agent.name }))}
            selected={view.agent.id}
            onSelect={(id) => {
              tapLight();
              setEscolhido(id);
            }}
          />
        </View>
      )}
      {view ? (
        <Painel key={view.agent.id} view={view} saindo={saindo !== null} janela={janela} abrir={abrir} fechar={fechar} onEnergia={(qual) => setEnergia({ agentId: view.agent.id, qual })} />
      ) : (
        <SemPc />
      )}
    </View>
  );
}

function SemPc() {
  const openScanner = useOpenScanner();
  const { build } = useDemo();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
      <EmptyState
        icon="tv-outline"
        title="Vamos começar"
        message={`O app precisa do programa SwitchMonitor aberto no seu PC com Windows. Baixe em ${BAIXAR_NA_TELA}, abra e escaneie o QR code que aparece.`}
        action={{ title: 'Parear com o PC', onPress: openScanner }}
        secondary={{ title: 'Experimentar sem o PC', onPress: build }}
      >
        <BaixarPc />
      </EmptyState>
    </ScrollView>
  );
}

/** Estado do PC, no alto. Com ele respondendo, também é o botão de desligar e reiniciar. */
function Estado({ view, saindo, onPress }: { view: AgentView; saindo: Energia | null; onPress: () => void }) {
  const t = useTheme();
  const { link, agent } = view;
  const nome = agent.kind === 'mac' ? 'Mac' : 'PC';
  const online = link === 'online';
  const texto = saindo
    ? saindo === 'desligar' ? 'Desligando…' : 'Reiniciando…'
    : { online: `${nome} conectado`, offline: view.errorStatus != null ? `${nome} com erro` : `${nome} sem resposta`, outdated: `${nome} desatualizado`, checking: 'Conectando…', searching: 'Procurando…' }[link];
  const cor = online ? t.colors.green : link === 'outdated' || view.errorStatus != null ? t.colors.orange : t.colors.tertiary;
  const botao = online && !saindo && agent.kind === 'windows';
  return (
    <Pressable
      accessibilityRole={botao ? 'button' : 'text'}
      accessibilityLabel={texto}
      accessibilityHint={botao ? 'Abre desligar e reiniciar' : undefined}
      disabled={!botao}
      onPress={() => {
        tapLight();
        onPress();
      }}
      style={({ pressed }) => [styles.estado, { backgroundColor: t.colors.cellBg, opacity: pressed ? 0.6 : 1 }]}
    >
      {saindo || link === 'checking' || link === 'searching' ? <ActivityIndicator size="small" color={t.colors.secondary} /> : <View style={[styles.ponto, { backgroundColor: cor }]} />}
      <Text style={[t.type.footnote, { color: t.colors.label, fontWeight: '500' }]}>{texto}</Text>
      {botao && <Ionicons name="power" size={18} color={t.colors.redText} />}
    </Pressable>
  );
}

function Painel({ view, saindo, janela, abrir, fechar, onEnergia }: { view: AgentView; saindo: boolean; janela: Janela | null; abrir: (j: Janela) => void; fechar: (qual?: Janela) => void; onEnergia: (qual: Energia) => void }) {
  const t = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const { refreshing, refresh, lastResult, noAnswer, audioPrompt, editSetup, applying } = useStore();
  const focused = useIsFocused();
  const tabBar = useContext(BottomTabBarHeightContext) ?? 0;
  const extra = useContext(ExtraBottomContext);
  // No iPhone a barra de abas (e a faixa da demonstração) fica por cima da tela.
  const coberto = (Platform.OS === 'ios' ? tabBar : 0) + extra;
  const [altura, setAltura] = useState(0);
  const [puxou, setPuxou] = useState(false);
  /** A janela ainda está na tela (inclusive saindo): outro Modal espera. */
  const [janelaNaTela, setJanelaNaTela] = useState(false);
  const [desfazer, setDesfazer] = useState<{ removidos: ModeToAdd[]; erro: string | null; ocupado: boolean } | null>(null);
  const [avisoVisto, setAvisoVisto] = useState<unknown>(null);
  const tour = useTourDasTelas(janelaNaTela);
  const { setup, agent } = view;

  const [aviso, setAviso] = useState<string | null>(null);
  const janelaAgora = useRef(janela);
  janelaAgora.current = janela;
  useEffect(() => {
    if (janela) setJanelaNaTela(true);
  }, [janela]);

  useEffect(() => {
    if (!refreshing) setPuxou(false);
  }, [refreshing]);

  // Trocar de aba, ou a escolha de outra saída de som, fecha a janela.
  useEffect(() => {
    if (!focused || audioPrompt) fechar();
  }, [focused, audioPrompt, fechar]);

  // Um modo falhou agora: abre o que aconteceu. Se foi o som, a escolha de outra saída já abre no lugar.
  const vista = useRef(lastResult?.result.at);
  useEffect(() => {
    const at = lastResult?.result.at;
    if (at === vista.current) return;
    vista.current = at;
    if (lastResult && !lastResult.result.ok && lastResult.agentLocalId === agent.id && focused) abrir({ tipo: 'falha', falha: lastResult.result });
  }, [lastResult, focused, agent.id, abrir]);

  const removidos = desfazer?.removidos;
  useEffect(() => {
    if (!removidos) return;
    const timer = setTimeout(() => setDesfazer(null), DESFAZER_MS);
    return () => clearTimeout(timer);
  }, [removidos]);
  const onDesfazer = async () => {
    if (!desfazer) return;
    tapLight();
    setDesfazer({ ...desfazer, ocupado: true });
    const r = await editSetup(agent.id, (s) => addModes(s, desfazer.removidos));
    if (r.ok) success();
    else hapticError();
    setDesfazer(r.ok ? null : { removidos: [...desfazer.removidos], ocupado: false, erro: r.message ?? 'Não foi possível desfazer.' });
  };

  const editar = (modeId: string | null) => {
    fechar();
    navigationRef.navigate('AjustesTab', { screen: 'Modo', params: { agentId: agent.id, modeId }, initial: false });
  };

  const monitores = setup ? monitoresDaMesa(setup) : [];
  const modos = setup ? modosDoPainel(setup) : [];
  // Texto muito grande: uma coluna, com todos os modos, e a tela volta a rolar.
  const grande = fontScale >= 1.35;
  const medidas = encaixe({ altura: altura - coberto, largura: width, modos: modos.length, monitores: monitores.length, escala: fontScale });
  const parado = view.link !== 'online' || saindo;
  const semResposta = noAnswer?.agentLocalId === agent.id && noAnswer !== avisoVisto ? noAnswer : null;

  return (
    <>
      <ScrollView
        ref={tour.rolagem}
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        scrollIndicatorInsets={{ bottom: coberto }}
        onLayout={(e) => setAltura(e.nativeEvent.layout.height)}
        contentContainerStyle={[styles.conteudo, { paddingBottom: MEDIDAS.fundo + coberto }]}
        refreshControl={
          <RefreshControl
            refreshing={puxou && refreshing}
            onRefresh={() => {
              setPuxou(true);
              void refresh();
            }}
            tintColor={t.colors.secondary}
          />
        }
      >
        <View ref={tour.inicio} collapsable={false} />
        {setup && monitores.length > 0 && altura > 0 && (
          <Alvo id="mesa">
            <Monitores view={view} setup={setup} medidas={medidas} desligado={parado || !!applying} onAbrir={(monitorId) => abrir({ tipo: 'monitor', monitorId })} />
          </Alvo>
        )}
        {altura > 0 && (
          <Meio view={view} vazio={modos.length === 0} onNovo={() => editar(null)}>
            {setup && <Modos view={view} setup={setup} cabem={grande ? Infinity : medidas.cabem} linhas={grande ? undefined : medidas.linhas} parado={parado} abrir={abrir} />}
          </Meio>
        )}
        <View ref={tour.fim} collapsable={false} />
      </ScrollView>

      {desfazer ? (
        <Barra
          fundo={coberto + 8}
          texto={desfazer.removidos.length === 1 ? 'Modo excluído' : `${contar(desfazer.removidos.length)} excluídos`}
          erro={desfazer.erro}
          desligada={desfazer.ocupado}
          acao={{ titulo: 'Desfazer', onPress: () => void onDesfazer() }}
        />
      ) : aviso ? (
        <Barra fundo={coberto + 8} texto={aviso} acao={{ titulo: 'Entendi', onPress: () => setAviso(null) }} />
      ) : semResposta ? (
        <Barra
          fundo={coberto + 8}
          texto={`Sem resposta do PC ao aplicar "${semResposta.modeName}". Se o pedido chegou, ele termina sozinho.`}
          acao={{ titulo: 'Entendi', onPress: () => setAvisoVisto(semResposta) }}
        />
      ) : null}

      <Folha aberta={janela !== null} onFechar={() => fechar()} onSumiu={() => setJanelaNaTela(false)}>
        {janela && (
          <JanelaDasTelas
            view={view}
            janela={janela}
            ir={abrir}
            fechar={() => fechar(janela)}
            mostraErro={(texto) => {
              const aberta = janelaAgora.current === janela;
              if (!aberta) setAviso(texto);
              return aberta;
            }}
            editar={editar}
            onExcluidos={(r) => setDesfazer({ removidos: r, erro: null, ocupado: false })}
            onEnergia={onEnergia}
          />
        )}
      </Folha>
      {!janelaNaTela && <AudioPicker />}
    </>
  );
}

/** O espaço embaixo dos monitores: os modos ou, no lugar deles, o que falta para eles funcionarem. */
function Meio({ view, vazio, onNovo, children }: { view: AgentView; vazio: boolean; onNovo: () => void; children: ReactNode }) {
  const t = useTheme();
  const openScanner = useOpenScanner();
  const { refresh, refreshing } = useStore();
  const { agent, setup, link, error, errorStatus } = view;

  if (link === 'outdated') return <Aviso icone="cloud-download-outline" titulo="Atualize o programa do PC" texto={error ?? ''} />;
  if (dormindo(view)) {
    if (agent.kind !== 'windows') return <Aviso icone="help-circle-outline" titulo={`${agent.name} não responde`} texto="Ele pode estar desligado ou fora da rede." acao={{ titulo: 'Tentar de novo', girando: refreshing, onPress: () => void refresh() }} />;
    return (
      <View style={[styles.cartao, { backgroundColor: t.colors.cellBg }]}>
        <Alvo id="ligar">
          <WakePc computer={agent}>{setup ? 'É o PC que troca os monitores. Os modos voltam quando ele ligar.' : 'Os modos aparecem quando o PC ligar.'}</WakePc>
        </Alvo>
      </View>
    );
  }
  // O PC respondeu, mas com erro (401 depois de "Gerar novo token", 500…): ele não está desligado.
  if (link === 'offline') {
    return errorStatus === 401 ? (
      <Aviso icone="qr-code-outline" titulo="Celular não reconhecido" texto={error ?? ''} acao={{ titulo: 'Escanear o QR code', onPress: openScanner }} />
    ) : (
      <Aviso icone="alert-circle-outline" titulo={`${agent.name} respondeu com erro`} texto={error ?? ''} acao={{ titulo: 'Tentar de novo', girando: refreshing, onPress: () => void refresh() }} />
    );
  }
  if (!setup) {
    return (
      <View style={styles.espera}>
        <ActivityIndicator color={t.colors.secondary} />
      </View>
    );
  }
  if (vazio) return <Aviso icone="layers-outline" titulo="Nenhum modo ainda" texto="Um modo deixa tudo pronto num toque: monitores, telas, som, TV e Steam." acao={{ titulo: 'Criar um modo', onPress: onNovo }} />;
  return <>{children}</>;
}

function Aviso({ icone, titulo, texto, acao }: { icone: IconName; titulo: string; texto: string; acao?: { titulo: string; girando?: boolean; onPress: () => void } }) {
  const t = useTheme();
  return (
    <View style={[styles.cartao, { backgroundColor: t.colors.cellBg }]}>
      <Ionicons name={icone} size={48} color={t.colors.tertiary} />
      <Text style={[t.type.title, styles.meio, { color: t.colors.label, marginTop: 8 }]}>{titulo}</Text>
      {!!texto && <Text style={[t.type.footnote, styles.meio, { color: t.colors.secondary, marginTop: 4 }]}>{texto}</Text>}
      {acao && <PrimaryButton title={acao.titulo} loading={acao.girando} onPress={acao.onPress} style={{ marginTop: 16 }} />}
    </View>
  );
}

function Modos({ view, setup, cabem, linhas, parado, abrir }: { view: AgentView; setup: Setup; cabem: number; /** undefined: texto grande, uma coluna. */ linhas: number | undefined; parado: boolean; abrir: (j: Janela) => void }) {
  const t = useTheme();
  const { fontScale } = useWindowDimensions();
  const { visiveis, resto } = partirModos(modosDoPainel(setup), cabem);
  const botoes = visiveis.map((m) => (
    <ModeTile
      key={m.id}
      view={view}
      setup={setup}
      mode={m}
      linhas={linhas}
      desligado={parado}
      onDetalhes={() => abrir({ tipo: 'modo', modeId: m.id, daLista: false })}
      onFalha={(falha) => abrir({ tipo: 'falha', falha })}
    />
  ));
  if (resto.length > 0) botoes.push(<MaisModos key="mais" view={view} modos={resto} linhas={linhas} desligado={parado} onPress={() => abrir({ tipo: 'modos' })} />);
  const porFileira = linhas ? 2 : 1;
  const fileiras = Array.from({ length: Math.ceil(botoes.length / porFileira) }, (_, i) => botoes.slice(i * porFileira, (i + 1) * porFileira));
  return (
    <View style={styles.modos}>
      <View style={styles.cabecaModos}>
        <Text accessibilityRole="header" style={[t.type.title, { color: t.colors.label }]}>
          Modos
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Ver todos os modos" accessibilityHint="Para aplicar, editar ou excluir" onPress={() => abrir({ tipo: 'modos' })} hitSlop={8} style={({ pressed }) => [styles.verTodos, { opacity: pressed ? 0.5 : 1 }]}>
          <Text style={[t.type.footnote, { color: t.colors.tint }]}>Ver todos</Text>
        </Pressable>
      </View>
      <View style={styles.grade}>
        {fileiras.map((f, i) => {
          const estilo = linhas ? [styles.fileira, { minHeight: alturaDoModo(Math.min(linhas, 2), fontScale), maxHeight: alturaMaxima(fontScale) }] : styles.solta;
          const conteudo = (
            <>
              {f}
              {f.length < porFileira && <View style={{ flex: 1 }} />}
            </>
          );
          // O tutorial aponta só a primeira fileira: com todas acesas, não sobra lugar para o cartão dele.
          return i === 0 ? (
            <Alvo key={i} id="modos" style={estilo}>
              {conteudo}
            </Alvo>
          ) : (
            <View key={i} style={estilo}>
              {conteudo}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingLeft: 20, paddingRight: 16, minHeight: 52 },
  titulo: { fontSize: 30, lineHeight: 52 },
  estado: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: RADIUS.pill },
  ponto: { width: 8, height: 8, borderRadius: 4 },
  pcs: { paddingHorizontal: 16, paddingTop: 8 },
  // As medidas daqui são as de MEDIDAS, em painel.ts.
  conteudo: { flexGrow: 1, paddingHorizontal: MEDIDAS.margem, paddingTop: MEDIDAS.topo },
  cartao: { flexGrow: 1, marginTop: MEDIDAS.entre, borderRadius: RADIUS.large, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', padding: 20 },
  meio: { textAlign: 'center', maxWidth: 300 },
  espera: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  modos: { flexGrow: 1, marginTop: MEDIDAS.entre },
  cabecaModos: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: MEDIDAS.tituloModos, paddingBottom: 6, paddingHorizontal: 4 },
  verTodos: { minHeight: 32, justifyContent: 'center', paddingLeft: 20 },
  grade: { flexGrow: 1, gap: MEDIDAS.vao },
  fileira: { flex: 1, flexDirection: 'row', gap: MEDIDAS.vao },
  solta: { flexDirection: 'row' },
});
