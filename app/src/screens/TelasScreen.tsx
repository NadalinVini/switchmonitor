import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BAIXAR_NA_TELA } from '../baixar';
import { AudioPicker } from '../components/AudioPicker';
import { BaixarPc } from '../components/BaixarPc';
import { ModeSelectionBar, SELECTION_BAR_SPACE } from '../components/ModeSelectionBar';
import { ModeTile } from '../components/ModeTile';
import { RestartPc } from '../components/RestartPc';
import { useDemo } from '../demo/demo';
import { ShutdownPc } from '../components/ShutdownPc';
import { WakePc } from '../components/WakePc';
import { error as hapticError, success, tapLight, useReduceMotion } from '../feedback';
import { ModeSelectionProvider, useModeSelection } from '../modeSelection';
import { isDeskPosition, monitorOwner, shortModel, stepLine } from '../modes';
import { useOpenScanner } from '../scanner';
import { useStore, type AgentLink, type AgentView } from '../store';
import { RADIUS, useTheme } from '../theme';
import { Alvo, useTourDasTelas } from '../tutorial/tutorial';
import type { ComputerKind, Mode, ModeRunResult, Setup, SetupComputer, SetupMonitor } from '../types';
import { animateLayout, Cell, EmptyState, Group, Note, Screen, SegmentedControl, StatusPill, type PillState } from '../ui';

const kindLabel = (kind: ComputerKind) => (kind === 'mac' ? 'macOS' : 'Windows');

const PILL: Record<AgentLink, { state: PillState; text?: string }> = {
  online: { state: 'online' },
  offline: { state: 'offline' },
  outdated: { state: 'outdated' },
  checking: { state: 'checking' },
  searching: { state: 'checking', text: 'Procurando…' },
};

/**
 * O PC não responde (desligado ou fora da rede), sem ter respondido com erro. A busca na rede ("Procurando…") também conta:
 * ela recomeça de tempos em tempos e, se escondesse o "Ligar o PC", perderia a espera em andamento.
 */
const isAsleep = (view: AgentView) => (view.link === 'offline' || view.link === 'searching') && view.errorStatus == null;

/** Nome deste PC no cadastro dele (pode ter sido renomeado lá); antes de ler o cadastro, o do pareamento. */
function agentName(view: AgentView): string {
  return view.setup?.computers.find((c) => c.id === view.agent.agentId)?.name ?? view.agent.name;
}

/** Fonte de acessibilidade grande: a grade vira uma coluna. */
function useLargeText(): boolean {
  return useWindowDimensions().fontScale >= 1.35;
}

function ComputerHeader({ name, kind, link, desk, alvo }: { name: string; kind: ComputerKind; link: AgentLink | null; desk?: PillState | null; alvo?: boolean }) {
  const t = useTheme();
  return (
    <View style={styles.header}>
      <Text style={[t.type.title, { color: t.colors.label, flexShrink: 1 }]}>
        {name}
        <Text style={[t.type.footnote, { color: t.colors.secondary }]}>{`  ${kindLabel(kind)}`}</Text>
      </Text>
      {link ? (
        <Alvo id={alvo ? 'estado' : undefined}>
          <StatusPill {...PILL[link]} />
        </Alvo>
      ) : desk ? (
        <StatusPill state={desk} />
      ) : null}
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
  return <Note tone={tone}>{text}</Note>;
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
function ComputerGroup({
  view,
  setup,
  computer,
  modes,
  onlyDesk,
  primeiro,
}: {
  view: AgentView;
  setup: Setup;
  computer: SetupComputer;
  modes: Mode[];
  onlyDesk: boolean;
  primeiro: boolean;
}) {
  const t = useTheme();
  const { lastResult, noAnswer } = useStore();
  const self = computer.id === view.agent.agentId;
  const isPc = self && computer.kind === 'windows';
  const asleep = isAsleep(view);
  const ids = new Set(modes.map((m) => m.id));
  const failure =
    lastResult && !lastResult.result.ok && lastResult.agentLocalId === view.agent.id && ids.has(lastResult.result.modeId) ? lastResult.result : null;
  const silent = noAnswer && noAnswer.agentLocalId === view.agent.id && ids.has(noAnswer.modeId) ? noAnswer : null;

  return (
    <View style={styles.section}>
      <ComputerHeader
        name={computer.name}
        kind={computer.kind}
        link={self ? view.link : null}
        alvo={primeiro && isPc}
        desk={self || view.link !== 'online' ? null : deskPill(view, setup, computer.id)}
      />
      {isPc && asleep ? (
        <View style={[styles.card, { backgroundColor: t.colors.cellBg }]}>
          <Alvo id={primeiro ? 'ligar' : undefined}>
            <WakePc computer={view.agent} />
          </Alvo>
          <Message text="Os modos voltam quando o PC ligar." />
        </View>
      ) : (
        <>
          {modes.length > 0 ? (
            <Alvo id={primeiro && isPc ? 'modos' : undefined}>
              <ModeGrid view={view} setup={setup} modes={modes} />
            </Alvo>
          ) : (
            !onlyDesk && <Message text="Nenhum modo ainda. Crie em Ajustes → Modos." />
          )}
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

function AgentSection({ view, primeiro }: { view: AgentView; primeiro: boolean }) {
  const t = useTheme();
  const { setup, link } = view;
  const groups = setup
    ? setup.computers
        .map((c) => {
          const all = setup.modes.filter((m) => m.computerId === c.id);
          // Modos que só posicionam a mesa ficam fora da grade: a Mesa faz o mesmo (eles seguem valendo em teclas, comando e caixa).
          const modes = all.filter((m) => !isDeskPosition(m, setup));
          return { computer: c, modes, onlyDesk: all.length > 0 && modes.length === 0 };
        })
        .filter((g) => g.modes.length > 0 || g.onlyDesk || (g.computer.id === view.agent.agentId && g.computer.kind === 'windows'))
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
        <Group header={view.errorStatus === 401 ? 'Celular não reconhecido' : `${agentName(view)} respondeu com erro`} footer="Puxe a tela para baixo para atualizar.">
          <Cell>
            {!!view.error && <Message text={view.error} tone="label" />}
          </Cell>
        </Group>
      )}

      {/* Antes do primeiro cadastro lido (ex.: app aberto com o PC já desligado): o estado da conexão e o "Ligar o PC". */}
      {!setup && link !== 'outdated' && (
        <View style={styles.section}>
          <ComputerHeader name={view.agent.name} kind={view.agent.kind} link={link} />
          {isAsleep(view) &&
            (view.agent.kind === 'windows' ? (
              <View style={[styles.card, { backgroundColor: t.colors.cellBg }]}>
                <Alvo id={primeiro ? 'ligar' : undefined}>
                  <WakePc computer={view.agent} />
                </Alvo>
                <Message text="Os modos aparecem quando o PC ligar." />
              </View>
            ) : (
              <Message text="Ele pode estar desligado ou fora da rede. Puxe a tela para baixo para atualizar." />
            ))}
        </View>
      )}

      {setup && groups.map((g) => <ComputerGroup key={g.computer.id} view={view} setup={setup} computer={g.computer} modes={g.modes} onlyDesk={g.onlyDesk} primeiro={primeiro} />)}
    </View>
  );
}

/** Computadores que aparecem na Mesa: os que têm entrada em pelo menos um monitor. */
function deskComputers(setup: Setup, monitors: SetupMonitor[] = setup.monitors): SetupComputer[] {
  return setup.computers.filter((c) => monitors.some((m) => m.inputs[c.id] != null));
}

/**
 * Computador que cada monitor mostra agora (null = sem leitura; undefined = entrada sem dono). Sem leitura DDC (o PC
 * desliga no Windows a tela que foi para o Mac), vale a última entrada que o PC mandou (`desk` do /status).
 */
function ownerInfo(monitor: SetupMonitor, view: AgentView): { owner: string | null | undefined; remembered: boolean } {
  const reading = view.status?.monitors.find((m) => m.id === monitor.id)?.currentInput ?? null;
  if (reading !== null) return { owner: monitorOwner(monitor, reading), remembered: false };
  const memory = view.status?.desk?.find((d) => d.monitorId.toLowerCase() === monitor.id.toLowerCase());
  return memory ? { owner: monitorOwner(monitor, memory.input), remembered: true } : { owner: null, remembered: false };
}

function ownerOf(monitor: SetupMonitor, view: AgentView): string | null | undefined {
  return ownerInfo(monitor, view).owner;
}

/** Monitores da mesa (com entrada para algum computador). */
function deskMonitors(setup: Setup): SetupMonitor[] {
  const computers = deskComputers(setup);
  return setup.monitors.filter((m) => computers.some((c) => m.inputs[c.id] != null));
}

/** Estado de um computador na mesa: todos os monitores com ele, alguns ou nenhum. null = sem mesa. */
function deskPill(view: AgentView, setup: Setup, computerId: string): PillState | null {
  const monitors = deskMonitors(setup).filter((m) => m.inputs[computerId] != null);
  if (monitors.length === 0) return null;
  const mine = monitors.filter((m) => ownerOf(m, view) === computerId).length;
  return mine === monitors.length ? 'desk' : mine > 0 ? 'partDesk' : 'offDesk';
}

function joinModels(monitors: SetupMonitor[]): string {
  const names = monitors.map((m) => shortModel(m.model));
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

/** Linha de um monitor dentro da Mesa aberta: o modelo e um controle só para ele. */
function MonitorSwitch({ view, setup, monitor, disabled }: { view: AgentView; setup: Setup; monitor: SetupMonitor; disabled: boolean }) {
  const t = useTheme();
  const { switchMonitor } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { owner, remembered } = ownerInfo(monitor, view);

  const choose = async (computerId: string) => {
    tapLight();
    setBusy(computerId);
    setMessage(null);
    const r = await switchMonitor(view.agent.id, monitor.id, computerId);
    setBusy(null);
    if (r.ok) success();
    else {
      hapticError();
      setMessage(r.message);
    }
  };

  return (
    <View>
      <View style={styles.monitorRow}>
        <View style={{ flexShrink: 1, minWidth: 80 }}>
          <Text numberOfLines={1} style={[t.type.body, { color: t.colors.label }]}>
            {shortModel(monitor.model)}
          </Text>
          {remembered && !busy && <Text style={[t.type.caption, { color: t.colors.secondary }]}>(última troca)</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <SegmentedControl
            compact
            segments={deskComputers(setup, [monitor]).map((c) => ({ key: c.id, label: c.name }))}
            selected={busy ?? owner ?? null}
            busy={busy}
            disabled={disabled}
            onSelect={choose}
          />
        </View>
      </View>
      {!!message && <Message text={message} tone="red" />}
    </View>
  );
}

/**
 * Card "Monitores" (a mesa, no código): marca o computador que os monitores mostram, ou nenhum se estiverem divididos ou sem
 * leitura (a linha embaixo diz o que há em cada um). O modo em uso não conta: quem o mostra é a borda verde dele. Um toque vira
 * todos os monitores (códigos explícitos por monitor).
 */
function MesaCard({ view, setup, primeiro }: { view: AgentView; setup: Setup; primeiro: boolean }) {
  const t = useTheme();
  const reduce = useReduceMotion();
  const { switchDesk } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const computers = deskComputers(setup);
  if (computers.length === 0) return null;

  const monitors = deskMonitors(setup);
  const owners = monitors.map((m) => ownerOf(m, view));
  const asleep = isAsleep(view);
  const disabled = view.link !== 'online';
  const noReading = owners.some((o) => o === null);
  const current = !noReading && owners.length > 0 && owners.every((o) => o !== undefined && o === owners[0]) ? (owners[0] as string) : null;
  const currentName = current ? setup.computers.find((c) => c.id === current)?.name : undefined;
  // Divididos: diz onde está cada um (undefined = numa entrada que não é de nenhum computador do cadastro).
  const split = monitors.map((m, i) => `${shortModel(m.model)} ${owners[i] ? `no ${setup.computers.find((c) => c.id === owners[i])?.name}` : 'em outra entrada'}`).join(', ');
  const line = currentName ? `${joinModels(monitors)} mostrando o ${currentName}` : noReading ? 'Não sei o que os monitores mostram agora' : split;

  const choose = async (computerId: string) => {
    tapLight();
    setBusy(computerId);
    setMessage(null);
    const r = await switchDesk(view.agent.id, computerId);
    setBusy(null);
    if (r.ok) success();
    else {
      hapticError();
      setMessage(r.message);
    }
  };

  const toggle = () => {
    animateLayout(reduce);
    setOpen((o) => !o);
  };

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={[t.type.title, { color: t.colors.label }]}>Monitores</Text>
      </View>
      <Alvo id={primeiro ? 'mesa' : undefined}>
        <View style={[styles.card, { backgroundColor: t.colors.cellBg }]}>
          <SegmentedControl
            segments={computers.map((c) => ({ key: c.id, label: c.name }))}
            selected={busy ?? current}
            busy={busy}
            disabled={disabled}
            onSelect={choose}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityHint="Mostra cada monitor"
            onPress={toggle}
            style={({ pressed }) => [styles.mesaLine, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[t.type.footnote, { color: t.colors.secondary, flex: 1 }]}>{line}</Text>
            <Text style={[t.type.footnote, { color: t.colors.tertiary, transform: [{ rotate: open ? '90deg' : '0deg' }] }]}>›</Text>
          </Pressable>
          {open && monitors.map((m) => <MonitorSwitch key={m.id} view={view} setup={setup} monitor={m} disabled={disabled} />)}
          {!!message && <Message text={message} tone="red" />}
          {asleep && <Message text="É o PC que troca os monitores. Ligue-o para mudar." />}
        </View>
      </Alvo>
    </View>
  );
}

/** Aba "Telas": uso diário. Estado de cada computador, modos em botões grandes, ligar e desligar o PC. */
export function TelasScreen() {
  return (
    <ModeSelectionProvider>
      <Telas />
      <ModeSelectionBar />
    </ModeSelectionProvider>
  );
}

function Telas() {
  const openScanner = useOpenScanner();
  const { build } = useDemo();
  const { selection } = useModeSelection();
  const { views, refreshing, refresh, lastResult, applying } = useStore();
  const failure = lastResult && !lastResult.result.ok ? lastResult : null;
  const failureView = failure ? views.find((v) => v.agent.id === failure.agentLocalId) : undefined;
  // Depois de um PC bloqueado ou de telas que falharam: o caminho para sair sem o botão de energia.
  const screensStuck = !!failure && (failure.result.locked || failure.result.steps.some((s) => s.kind === 'screens' && s.status === 'fail'));
  // O tutorial aponta para o primeiro PC Windows da tela.
  const primeiro = views.find((v) => v.agent.kind === 'windows')?.agent.id;
  const tour = useTourDasTelas();
  // "Desligar o PC" no fim, para cada PC Windows que responde (sem resposta, o lugar é do "Ligar o PC").
  const shutdowns = views.filter((v) => v.agent.kind === 'windows' && v.setup && !isAsleep(v));

  return (
    <Screen tour={tour} refreshing={refreshing} onRefresh={refresh}>
      {views.map((view) => view.setup && view.setup.monitors.length > 0 && <MesaCard key={`mesa:${view.agent.id}`} view={view} setup={view.setup} primeiro={view.agent.id === primeiro} />)}

      <AudioPicker />

      {views.length === 0 && (
        <EmptyState
          icon="tv-outline"
          title="Vamos começar"
          message={`O app precisa do programa SwitchMonitor aberto no seu PC com Windows. Baixe em ${BAIXAR_NA_TELA}, abra e escaneie o QR code que aparece.`}
          action={{ title: 'Parear com o PC', onPress: openScanner }}
          secondary={{ title: 'Experimentar sem o PC', onPress: build }}
        >
          <BaixarPc />
        </EmptyState>
      )}

      {views.map((view) => (
        <AgentSection key={view.agent.id} view={view} primeiro={view.agent.id === primeiro} />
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

      {shutdowns.map((v) => (
        <View key={v.agent.id} style={styles.section}>
          <Alvo id={v.agent.id === primeiro ? 'desligar' : undefined}>
            <ShutdownPc computer={v.agent} disabled={!!applying || v.link !== 'online'} />
          </Alvo>
        </View>
      ))}
      {selection && <View style={{ height: SELECTION_BAR_SPACE }} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 28 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12, paddingHorizontal: 4, flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  cell: { padding: 6 },
  card: { borderRadius: RADIUS.large, borderCurve: 'continuous', padding: 16 },
  mesaLine: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginTop: 8 },
  monitorRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
});
