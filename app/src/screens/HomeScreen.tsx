import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AudioPicker } from '../components/AudioPicker';
import { RestartPc } from '../components/RestartPc';
import { ShutdownPc } from '../components/ShutdownPc';
import { WakePc } from '../components/WakePc';
import { inputLabel } from '../inputs';
import { modeSummary, stepLine } from '../modes';
import { useStore, type AgentLink, type AgentView } from '../store';
import type { ComputerKind, Mode, ModeRunResult, Setup, SetupMonitor } from '../types';
import { Card, colors, Dot, Muted, SectionTitle } from '../ui';

/** Estado do PC ao lado do nome dele. Desatualizado: o cartão vermelho já explica. */
const LINK_STATE: Record<AgentLink, { color: string; text: string } | null> = {
  online: { color: colors.ok, text: 'ligado' },
  searching: { color: colors.warn, text: 'procurando…' },
  offline: { color: colors.danger, text: 'sem resposta' },
  checking: { color: colors.muted, text: 'conectando…' },
  outdated: null,
};

const kindLabel = (kind: ComputerKind) => (kind === 'mac' ? 'macOS' : 'Windows');

/** Nome deste PC no cadastro dele (pode ter sido renomeado lá); antes de ler o cadastro, o do pareamento. */
function agentName(view: AgentView): string {
  return view.setup?.computers.find((c) => c.id === view.agent.agentId)?.name ?? view.agent.name;
}

function GroupHeader({ name, kind, link }: { name: string; kind: ComputerKind; link: AgentLink | null }) {
  const state = link ? LINK_STATE[link] : null;
  return (
    <View style={styles.groupHeader}>
      <Text style={styles.groupName} numberOfLines={1}>
        {name}
        <Text style={styles.groupKind}>{` · ${kindLabel(kind)}`}</Text>
      </Text>
      {state && (
        <View style={styles.state}>
          <Dot color={state.color} />
          <Text style={styles.stateText}>{state.text}</Text>
        </View>
      )}
    </View>
  );
}

function ModeButton({ view, setup, mode }: { view: AgentView; setup: Setup; mode: Mode }) {
  const { applying, applyMode } = useStore();
  const busy = applying?.agentLocalId === view.agent.id && applying.modeId === mode.id;
  const active = !!view.status?.activeModes.includes(mode.id);
  const disabled = !!applying || view.link !== 'online';
  return (
    <View style={styles.cell}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Aplicar o modo ${mode.name}`}
        accessibilityState={{ disabled, busy, selected: active }}
        disabled={disabled}
        onPress={() => applyMode(view.agent.id, mode.id)}
        style={({ pressed }) => [
          styles.modeButton,
          active && styles.modeButtonActive,
          { opacity: disabled && !busy ? 0.45 : pressed ? 0.8 : 1 },
        ]}
      >
        <View style={styles.modeTop}>
          <Text style={styles.modeName} numberOfLines={2}>
            {mode.name}
          </Text>
          {busy ? <ActivityIndicator size="small" color={colors.text} /> : <View style={[styles.led, active && { backgroundColor: colors.ok }]} />}
        </View>
        <Text style={styles.modeHint} numberOfLines={3}>
          {busy ? 'Aplicando…' : active ? 'Ativo agora' : modeSummary(mode, setup)}
        </Text>
      </Pressable>
    </View>
  );
}

/** Avisos e grupos de modos de um PC pareado: um grupo por computador do cadastro que tem modos. */
function AgentSection({ view }: { view: AgentView }) {
  const { applying } = useStore();
  const { setup, link } = view;
  const groups = setup
    ? setup.computers.map((c) => ({ computer: c, modes: setup.modes.filter((m) => m.computerId === c.id) })).filter((g) => g.modes.length > 0 || (g.computer.id === view.agent.agentId && g.computer.kind === 'windows'))
    : [];
  // "Ligar o PC" aparece no grupo do computador Windows deste agente quando ele não responde.
  const canWake = groups.some((g) => g.computer.id === view.agent.agentId && g.computer.kind === 'windows');

  return (
    <View>
      {link === 'outdated' && !!view.error && (
        <Card style={{ borderColor: colors.danger }}>
          <Text style={[styles.rowText, { color: colors.danger }]}>{view.error}</Text>
        </Card>
      )}

      {link === 'offline' && view.errorStatus == null && (
        <Card>
          <Text style={styles.cardTitle}>{`Sem resposta de ${agentName(view)}`}</Text>
          <Muted>
            {canWake
              ? 'Ele pode estar desligado ou fora da rede. Use "Ligar o PC" abaixo, ou puxe a tela para baixo para atualizar. Os modos, inclusive os do Mac, precisam do PC ligado.'
              : 'Ele pode estar desligado ou fora da rede. Puxe a tela para baixo para atualizar. Os modos, inclusive os do Mac, precisam do PC ligado.'}
          </Muted>
        </Card>
      )}

      {/* O PC respondeu, mas com erro (401 depois de "Gerar novo token", 500…): ele não está desligado. */}
      {link === 'offline' && view.errorStatus != null && (
        <Card>
          <Text style={styles.cardTitle}>{`${agentName(view)} respondeu com erro`}</Text>
          {!!view.error && <Text style={styles.rowText}>{view.error}</Text>}
          {view.errorStatus === 401 && (
            <View style={{ marginTop: 6 }}>
              <Muted>O token mudou. Escaneie o QR code de novo em Computadores.</Muted>
            </View>
          )}
          <View style={{ marginTop: 6 }}>
            <Muted>Puxe a tela para baixo para atualizar.</Muted>
          </View>
        </Card>
      )}

      {/* Antes do primeiro cadastro lido: só o nome e o estado da conexão. */}
      {!setup && (link === 'checking' || link === 'searching') && <GroupHeader name={view.agent.name} kind={view.agent.kind} link={link} />}

      {setup &&
        groups.map(({ computer, modes }) => (
          <View key={computer.id} style={styles.group}>
            <GroupHeader name={computer.name} kind={computer.kind} link={computer.id === view.agent.agentId ? link : null} />
            <View style={styles.grid}>
              {modes.map((m) => (
                <ModeButton key={m.id} view={view} setup={setup} mode={m} />
              ))}
            </View>
            {computer.id === view.agent.agentId && computer.kind === 'windows' && (
              link === 'offline' && view.errorStatus == null ? (
                <WakePc computer={view.agent} />
              ) : (
                <ShutdownPc computer={view.agent} disabled={!!applying || link !== 'online'} />
              )
            )}
          </View>
        ))}

      {setup && setup.modes.length === 0 && (
        <Card>
          <Muted>Nenhum modo ainda. Crie em Configurações → Modos.</Muted>
        </Card>
      )}
    </View>
  );
}

function FailureCard({ result }: { result: ModeRunResult }) {
  if (result.locked) {
    return (
      <Card style={{ borderColor: colors.danger }}>
        <Text style={[styles.cardTitle, { color: colors.danger }]}>PC bloqueado</Text>
        {!!result.error && <Text style={styles.rowText}>{result.error}</Text>}
      </Card>
    );
  }
  const problems = result.steps.filter((s) => s.status === 'fail' || s.status === 'skip');
  return (
    <Card style={{ borderColor: colors.danger }}>
      <Text style={[styles.cardTitle, { color: colors.danger }]}>{`Não deu tudo certo em "${result.modeName}"`}</Text>
      {!!result.error && <Text style={styles.rowText}>{result.error}</Text>}
      {problems.map((s, i) => (
        <Text key={`${s.kind}-${i}`} style={[styles.rowText, { color: s.status === 'fail' ? colors.danger : colors.muted }]}>
          {stepLine(s)}
        </Text>
      ))}
    </Card>
  );
}

/** O PC não respondeu ao pedido e o histórico dele ainda não tem o modo: não dá para dizer que falhou. */
function NoAnswerCard({ modeName }: { modeName: string }) {
  return (
    <Card>
      <Text style={styles.cardTitle}>{`Sem resposta do PC ao aplicar "${modeName}"`}</Text>
      <Muted>Se o pedido chegou, o PC termina o modo sozinho. O modo aceso e Configurações → Histórico mostram o resultado.</Muted>
    </Card>
  );
}

/** Uma linha por monitor do cadastro, com a entrada lida agora pelo PC. */
function MonitorLine({ monitor, view, setup }: { monitor: SetupMonitor; view: AgentView; setup: Setup }) {
  const reading = view.status?.monitors.find((m) => m.id === monitor.id)?.currentInput ?? null;
  const owner = reading === null ? undefined : setup.computers.find((c) => monitor.inputs[c.id] === reading);
  const line =
    reading === null
      ? { color: colors.muted, text: 'Desligado no PC ou sem leitura agora' }
      : owner
        ? { color: colors.ok, text: `Mostrando ${owner.name} (${inputLabel(reading)})` }
        : { color: colors.warn, text: `Entrada ${inputLabel(reading)} (sem computador associado)` };
  return (
    <View style={styles.monitorRow}>
      <Dot color={line.color} />
      <View style={{ flex: 1 }}>
        <Text style={styles.monitorModel}>{monitor.model}</Text>
        <Text style={styles.monitorText}>{line.text}</Text>
      </View>
    </View>
  );
}

export function HomeScreen({ onGoToSetup }: { onGoToSetup: () => void }) {
  const { views, refreshing, refresh, lastResult, noAnswer } = useStore();
  const failure = lastResult && !lastResult.result.ok ? lastResult : null;
  const failureView = failure ? views.find((v) => v.agent.id === failure.agentLocalId) : undefined;
  // Depois de um PC bloqueado ou de telas que falharam: o caminho para sair sem o botão de energia (incidente de 2026-12-15).
  const screensStuck =
    !!failure && (failure.result.locked || failure.result.steps.some((s) => s.kind === 'screens' && s.status === 'fail'));
  const monitors = views.flatMap((view) => {
    const setup = view.setup;
    return setup ? setup.monitors.map((monitor) => ({ view, setup, monitor })) : [];
  });

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.muted} />}
    >
      <AudioPicker />
      <Text style={styles.title}>SwitchMonitor</Text>
      <Muted>Escolha como usar as telas agora.</Muted>

      <View style={{ height: 20 }} />

      {views.length === 0 && (
        <Card>
          <Text style={styles.cardTitle}>Vamos começar</Text>
          <Muted>Abra o SwitchMonitor no computador e escaneie o QR code que aparece na tela.</Muted>
          <Pressable onPress={onGoToSetup}>
            <Text style={styles.link}>Escanear QR code →</Text>
          </Pressable>
        </Card>
      )}

      {views.map((view) => (
        <AgentSection key={view.agent.id} view={view} />
      ))}

      {failure && <FailureCard result={failure.result} />}
      {noAnswer && <NoAnswerCard modeName={noAnswer.modeName} />}

      {screensStuck && failureView && failureView.agent.kind === 'windows' && (
        <Card>
          <Text style={styles.cardTitle}>Telas não voltam?</Text>
          <Muted>
            Se o vídeo do PC travou (telas pretas mesmo trocando de modo), tente Win+Ctrl+Shift+B no teclado do PC: isso reinicia o driver de
            vídeo. Se não resolver, reinicie o PC por aqui, sem precisar do botão de energia.
          </Muted>
          <RestartPc computer={failureView.agent} compact />
        </Card>
      )}

      {monitors.length > 0 && <SectionTitle>Monitores</SectionTitle>}
      {monitors.length > 0 && (
        <Card>
          {monitors.map(({ view, setup, monitor }) => (
            <MonitorLine key={`${view.agent.id}:${monitor.id}`} monitor={monitor} view={view} setup={setup} />
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 30, fontWeight: '800', marginBottom: 4 },
  group: { marginBottom: 14 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  groupName: { color: colors.text, fontSize: 17, fontWeight: '700', flex: 1 },
  groupKind: { color: colors.muted, fontSize: 14, fontWeight: '500' },
  state: { flexDirection: 'row', alignItems: 'center', marginLeft: 10 },
  stateText: { color: colors.muted, fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 },
  cell: { width: '50%', padding: 5 },
  modeButton: {
    flex: 1,
    minHeight: 96,
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  modeButtonActive: { borderColor: colors.ok, backgroundColor: '#12201A' },
  modeTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 6 },
  modeName: { color: colors.text, fontSize: 17, fontWeight: '700', flex: 1, marginRight: 8 },
  modeHint: { color: colors.muted, fontSize: 13 },
  led: { width: 12, height: 12, borderRadius: 6, marginTop: 4, backgroundColor: colors.cardBorder },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  rowText: { color: colors.text, fontSize: 14, marginTop: 2 },
  link: { color: colors.accent, fontSize: 14, marginTop: 10 },
  monitorRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  monitorModel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  monitorText: { color: colors.muted, fontSize: 13, marginTop: 2 },
});
