import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { AudioPicker } from '../components/AudioPicker';
import { ModeTile } from '../components/ModeTile';
import { RestartPc } from '../components/RestartPc';
import { ShutdownPc } from '../components/ShutdownPc';
import { WakePc } from '../components/WakePc';
import { inputLabel } from '../inputs';
import { stepLine } from '../modes';
import { useOpenScanner } from '../scanner';
import { useStore, type AgentLink, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { ComputerKind, Mode, ModeRunResult, Setup, SetupComputer, SetupMonitor } from '../types';
import { Cell, Disclosure, EmptyState, Group, Screen, StatusDot, StatusPill, useAccordion, type PillState } from '../ui';

const kindLabel = (kind: ComputerKind) => (kind === 'mac' ? 'macOS' : 'Windows');

const PILL: Record<AgentLink, { state: PillState; text?: string }> = {
  online: { state: 'online' },
  offline: { state: 'offline' },
  outdated: { state: 'outdated' },
  checking: { state: 'checking' },
  searching: { state: 'checking', text: 'Procurando…' },
};

/** Nome deste PC no cadastro dele (pode ter sido renomeado lá); antes de ler o cadastro, o do pareamento. */
function agentName(view: AgentView): string {
  return view.setup?.computers.find((c) => c.id === view.agent.agentId)?.name ?? view.agent.name;
}

/** Fonte de acessibilidade grande: a grade vira uma coluna. */
function useLargeText(): boolean {
  return useWindowDimensions().fontScale >= 1.35;
}

function ComputerHeader({ name, kind, link }: { name: string; kind: ComputerKind; link: AgentLink | null }) {
  const t = useTheme();
  return (
    <View style={styles.header}>
      <Text style={[t.type.title, { color: t.colors.label, flexShrink: 1 }]}>
        {name}
        <Text style={[t.type.footnote, { color: t.colors.secondary }]}>{`  ${kindLabel(kind)}`}</Text>
      </Text>
      {link && <StatusPill {...PILL[link]} />}
    </View>
  );
}

function ModeGrid({ view, setup, modes }: { view: AgentView; setup: Setup; modes: Mode[] }) {
  const large = useLargeText();
  return (
    <View style={styles.grid}>
      {modes.map((m) => (
        <View key={m.id} style={[styles.cell, { width: large ? '100%' : '50%' }]}>
          <ModeTile view={view} setup={setup} mode={m} large={large} />
        </View>
      ))}
    </View>
  );
}

function Message({ text, tone }: { text: string; tone?: 'red' | 'secondary' | 'label' }) {
  const t = useTheme();
  return <Text style={[t.type.footnote, { color: t.colors[tone ?? 'secondary'], marginTop: 4 }]}>{text}</Text>;
}

function FailureGroup({ result }: { result: ModeRunResult }) {
  if (result.locked) {
    return (
      <Group header="PC bloqueado">
        <Cell>{!!result.error && <Message text={result.error} tone="label" />}</Cell>
      </Group>
    );
  }
  const problems = result.steps.filter((s) => s.status === 'fail' || s.status === 'skip');
  return (
    <Group header={`Não deu tudo certo em "${result.modeName}"`}>
      <Cell>
        {!!result.error && <Message text={result.error} tone="label" />}
        {problems.map((s, i) => (
          <Message key={`${s.kind}-${i}`} text={stepLine(s)} tone={s.status === 'fail' ? 'red' : 'secondary'} />
        ))}
      </Cell>
    </Group>
  );
}

/** Um computador do cadastro deste PC: modos, ou "Ligar o PC" no lugar dos modos do PC quando ele não responde. */
function ComputerGroup({ view, setup, computer, modes }: { view: AgentView; setup: Setup; computer: SetupComputer; modes: Mode[] }) {
  const t = useTheme();
  const { lastResult, noAnswer } = useStore();
  const self = computer.id === view.agent.agentId;
  const isPc = self && computer.kind === 'windows';
  const asleep = view.link === 'offline' && view.errorStatus == null;
  const ids = new Set(modes.map((m) => m.id));
  const failure =
    lastResult && !lastResult.result.ok && lastResult.agentLocalId === view.agent.id && ids.has(lastResult.result.modeId) ? lastResult.result : null;
  const silent = noAnswer && noAnswer.agentLocalId === view.agent.id && ids.has(noAnswer.modeId) ? noAnswer : null;

  return (
    <View style={styles.section}>
      <ComputerHeader name={computer.name} kind={computer.kind} link={self ? view.link : null} />
      {isPc && asleep ? (
        <View style={[styles.card, { backgroundColor: t.colors.cellBg }]}>
          <WakePc computer={view.agent} />
          <Message text="Os modos voltam quando o PC ligar." />
        </View>
      ) : (
        <>
          {modes.length > 0 ? <ModeGrid view={view} setup={setup} modes={modes} /> : <Message text="Nenhum modo ainda. Crie em Ajustes → Modos." />}
          {!self && asleep && <Message text="Os modos deste computador também precisam do PC ligado." />}
        </>
      )}
      {failure && (
        <View style={{ marginTop: 12 }}>
          <FailureGroup result={failure} />
        </View>
      )}
      {silent && (
        <View style={{ marginTop: 12 }}>
          <Group
            header={`Sem resposta do PC ao aplicar "${silent.modeName}"`}
            footer="Se o pedido chegou, o PC termina o modo sozinho. O modo aceso e Ajustes → Histórico mostram o resultado."
          />
        </View>
      )}
    </View>
  );
}

function AgentSection({ view }: { view: AgentView }) {
  const { setup, link } = view;
  const groups = setup
    ? setup.computers
        .map((c) => ({ computer: c, modes: setup.modes.filter((m) => m.computerId === c.id) }))
        .filter((g) => g.modes.length > 0 || (g.computer.id === view.agent.agentId && g.computer.kind === 'windows'))
    : [];

  return (
    <View>
      {link === 'outdated' && !!view.error && (
        <Group header={agentName(view)}>
          <Cell>
            <Message text={view.error} tone="red" />
          </Cell>
        </Group>
      )}

      {/* O PC respondeu, mas com erro (401 depois de "Gerar novo token", 500…): ele não está desligado. */}
      {link === 'offline' && view.errorStatus != null && (
        <Group header={`${agentName(view)} respondeu com erro`} footer="Puxe a tela para baixo para atualizar.">
          <Cell>
            {!!view.error && <Message text={view.error} tone="label" />}
            {view.errorStatus === 401 && <Message text="O token mudou. Escaneie o QR code de novo em Ajustes → Computadores e pareamento." />}
          </Cell>
        </Group>
      )}

      {/* Antes do primeiro cadastro lido: só o nome e o estado da conexão. */}
      {!setup && link !== 'outdated' && (
        <View style={styles.section}>
          <ComputerHeader name={view.agent.name} kind={view.agent.kind} link={link} />
          {link === 'offline' && view.errorStatus == null && (
            <Message text="Ele pode estar desligado ou fora da rede. Puxe a tela para baixo para atualizar." />
          )}
        </View>
      )}

      {setup && groups.map((g) => <ComputerGroup key={g.computer.id} view={view} setup={setup} computer={g.computer} modes={g.modes} />)}
    </View>
  );
}

/** A entrada lida agora pelo PC e o computador do cadastro que usa essa entrada. */
function monitorReading(monitor: SetupMonitor, view: AgentView, setup: Setup) {
  const reading = view.status?.monitors.find((m) => m.id === monitor.id)?.currentInput ?? null;
  const owner = reading === null ? undefined : setup.computers.find((c) => monitor.inputs[c.id] === reading);
  return { reading, owner };
}

/** Resumo da linha recolhida: "2 mostrando o PC", "1 mostrando o PC · 1 mostrando o Mac". */
function monitorsSummary(list: { monitor: SetupMonitor; view: AgentView; setup: Setup }[]): string {
  const counts = new Map<string, number>();
  for (const { monitor, view, setup } of list) {
    const { reading, owner } = monitorReading(monitor, view, setup);
    const key = reading === null ? 'sem leitura' : owner ? `mostrando o ${owner.name}` : 'em outra entrada';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => `${n} ${k}`).join(' · ');
}

/** Uma linha por monitor do cadastro, com a entrada lida agora pelo PC. */
function MonitorLine({ monitor, view, setup }: { monitor: SetupMonitor; view: AgentView; setup: Setup }) {
  const t = useTheme();
  const { reading, owner } = monitorReading(monitor, view, setup);
  const line =
    reading === null
      ? { color: t.colors.tertiary, text: 'Desligado no PC ou sem leitura agora' }
      : owner
        ? { color: t.colors.green, text: `Mostrando ${owner.name} (${inputLabel(reading)})` }
        : { color: t.colors.orange, text: `Entrada ${inputLabel(reading)} (sem computador associado)` };
  return (
    <Cell style={styles.monitorRow}>
      <StatusDot color={line.color} />
      <View style={{ flex: 1 }}>
        <Text style={[t.type.body, { color: t.colors.label }]}>{monitor.model}</Text>
        <Text style={[t.type.caption, { color: t.colors.secondary }]}>{line.text}</Text>
      </View>
    </Cell>
  );
}

/** Aba "Telas": uso diário. Estado de cada computador, modos em botões grandes, ligar e desligar o PC. */
export function TelasScreen() {
  const openScanner = useOpenScanner();
  const { views, refreshing, refresh, lastResult, applying } = useStore();
  const { open, toggle } = useAccordion();
  const failure = lastResult && !lastResult.result.ok ? lastResult : null;
  const failureView = failure ? views.find((v) => v.agent.id === failure.agentLocalId) : undefined;
  // Depois de um PC bloqueado ou de telas que falharam: o caminho para sair sem o botão de energia (incidente de 2026-12-15).
  const screensStuck = !!failure && (failure.result.locked || failure.result.steps.some((s) => s.kind === 'screens' && s.status === 'fail'));
  const monitors = views.flatMap((view) => (view.setup ? view.setup.monitors.map((monitor) => ({ view, setup: view.setup!, monitor })) : []));
  // "Desligar o PC" no fim, para cada PC Windows que responde (sem resposta, o lugar é do "Ligar o PC").
  const shutdowns = views.filter((v) => v.agent.kind === 'windows' && v.setup && !(v.link === 'offline' && v.errorStatus == null));

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <AudioPicker />

      {views.length === 0 && (
        <EmptyState
          icon="tv-outline"
          title="Vamos começar"
          message="Abra o SwitchMonitor no computador e escaneie o QR code que aparece na tela."
          action={{ title: 'Parear com o PC', onPress: openScanner }}
        />
      )}

      {views.map((view) => (
        <AgentSection key={view.agent.id} view={view} />
      ))}

      {screensStuck && failureView && failureView.agent.kind === 'windows' && (
        <Group
          header="Telas não voltam?"
          footer="Se o vídeo do PC travou (telas pretas mesmo trocando de modo), tente Win+Ctrl+Shift+B no teclado do PC: isso reinicia o driver de vídeo. Se não resolver, reinicie o PC por aqui, sem precisar do botão de energia."
        >
          <Cell>
            <RestartPc computer={failureView.agent} compact />
          </Cell>
        </Group>
      )}

      {monitors.length > 0 && (
        <Group>
          <Disclosure title="Monitores" value={monitorsSummary(monitors)} open={open === 'monitors'} onToggle={() => toggle('monitors')}>
            {monitors.map(({ view, setup, monitor }) => (
              <MonitorLine key={`${view.agent.id}:${monitor.id}`} monitor={monitor} view={view} setup={setup} />
            ))}
          </Disclosure>
        </Group>
      )}

      {shutdowns.map((v) => (
        <View key={v.agent.id} style={styles.section}>
          <ShutdownPc computer={v.agent} disabled={!!applying || v.link !== 'online'} />
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 28 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12, paddingHorizontal: 4, flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  cell: { padding: 6 },
  card: { borderRadius: 16, padding: 16 },
  monitorRow: { flexDirection: 'row', alignItems: 'center' },
});
