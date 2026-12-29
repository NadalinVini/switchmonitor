import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { agent, AgentError } from '../api';
import { confirmDestructive } from '../confirm';
import { error as errorHaptic, success, tapLight } from '../feedback';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { TvAction, TvFound, TvPowerResult, TvStatus } from '../types';
import { Cell, Group, Note, PrimaryButton, Row, Screen, SecondaryButton, SegmentedControl, type Tone } from '../ui';
import { tvName, useTv } from '../useTv';

const PORTS = [1, 2, 3, 4].map((n) => ({ key: String(n), label: `HDMI ${n}` }));

type Feedback = { tone: Tone; text: string } | null;

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.');

function powerFeedback(action: TvAction, r: TvPowerResult): Feedback {
  if (r.message) return { tone: r.status === 'fail' ? 'red' : r.status === 'skip' ? 'orange' : 'secondary', text: sentence(r.message) };
  return { tone: 'green', text: action === 'on' ? 'A TV está ligada na entrada do PC.' : 'A TV foi desligada.' };
}

/**
 * Sem TV, ou com uma que não aceita mais a conexão (`again`): o que ativar nela, a busca e a escolha.
 * `onLost`: o pedido ficou sem resposta (o celular bloqueou enquanto a pessoa aceitava na TV); o PC pode ter conectado.
 */
function Connect({ agentId, again, onPaired, onLost }: { agentId: string; again: boolean; onPaired: () => void; onLost: () => Promise<void> }) {
  const t = useTheme();
  const { callTv } = useStore();
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<TvFound[] | null>(null);
  const [pairing, setPairing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    setError(null);
    setFound(null);
    setSearching(true);
    try {
      setFound(await callTv(agentId, agent.tvSearch));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const pair = async (tv: TvFound) => {
    tapLight();
    setError(null);
    setPairing(tv.id);
    try {
      await callTv(agentId, (c) => agent.tvPair(c, tv.id));
      success();
      setPairing(null);
      onPaired();
    } catch (e) {
      errorHaptic();
      setError((e as Error).message);
      setPairing(null);
      if (e instanceof AgentError && e.status === null) await onLost();
    }
  };

  return (
    <>
      <Group footer="Funciona com TVs LG com webOS, na mesma rede do PC.">
        {again && (
          <Cell>
            <Note tone="orange" style={{ marginTop: 0 }}>A TV não aceita mais a conexão com o PC. Conecte de novo; a entrada escolhida continua.</Note>
          </Cell>
        )}
        <Cell>
          <Text style={[t.type.body, { color: t.colors.label }]}>Antes, deixe a TV ligar pela rede</Text>
          <Note>
            Na TV, abra Geral → Dispositivos → Dispositivos externos → Ligar TV com o celular e ative "Ligar via Wi-Fi", mesmo que ela use cabo. O nome pode variar.
          </Note>
        </Cell>
        <Cell>
          <PrimaryButton title={found ? 'Procurar de novo' : 'Procurar TV'} icon="search" loading={searching} disabled={pairing !== null} onPress={() => void search()} />
          {error && <Note tone="red" style={styles.note}>{error}</Note>}
          {found?.length === 0 && <Note style={styles.note}>Nenhuma TV respondeu. Ligue a TV com o controle e confira se ela está na mesma rede do PC.</Note>}
        </Cell>
      </Group>
      {!!found?.length && (
        <Group header="TVs encontradas" footer={pairing ? undefined : 'Toque na sua TV. Ela vai mostrar um pedido de conexão.'}>
          {found.map((tv) => (
            <Row key={tv.id} icon="tv" title={tvName(tv)} disabled={pairing !== null && pairing !== tv.id} onPress={pairing ? undefined : () => void pair(tv)} />
          ))}
          {pairing && (
            <View style={styles.waiting} accessibilityLiveRegion="polite">
              <ActivityIndicator color={t.colors.secondary} />
              <Text style={[t.type.callout, { color: t.colors.label, flex: 1 }]}>Aceite o pedido na TV com o controle remoto.</Text>
            </View>
          )}
        </Group>
      )}
    </>
  );
}

/** Com a TV conectada: em que entrada o PC está, o teste e o esquecer. `several`: o agente recebe o id da TV em cada pedido. */
function Connected({ agentId, tv, several, onChange, onForgotten }: { agentId: string; tv: TvStatus; several: boolean; onChange: (tv: TvStatus) => void; onForgotten: () => Promise<void> }) {
  const id = several ? tv.id : null;
  const { callTv } = useStore();
  const [busy, setBusy] = useState<TvAction | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const chooseInput = async (key: string) => {
    if (Number(key) === tv.input) return;
    tapLight();
    setInputError(null);
    setSaving(key);
    try {
      // A detectada não fica fixa: se o cabo mudar de entrada, o PC percebe.
      const saved = await callTv(agentId, (c) => agent.tvInput(c, Number(key) === tv.detectedInput ? null : Number(key), id));
      onChange({ ...saved, reachable: tv.reachable });
    } catch (e) {
      setInputError((e as Error).message);
    } finally {
      setSaving(null);
    }
  };

  const power = async (action: TvAction) => {
    tapLight();
    setFeedback(null);
    setBusy(action);
    try {
      const r = await callTv(agentId, (c) => agent.tvPower(c, action, id));
      if (r.status === 'fail') errorHaptic();
      else success();
      setFeedback(powerFeedback(action, r));
      if (r.status === 'ok') onChange({ ...tv, reachable: action === 'on' });
    } catch (e) {
      errorHaptic();
      setFeedback({ tone: 'red', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const forget = async () => {
    const yes = await confirmDestructive({
      title: `Esquecer ${tvName(tv)}?`,
      message: 'Os modos que ligam ou desligam a TV vão mostrar uma falha nessa parte. O resto deles continua funcionando.',
      action: 'Esquecer',
    });
    if (!yes) return;
    try {
      await callTv(agentId, (c) => agent.tvForget(c, id));
      await onForgotten();
    } catch (e) {
      setFeedback({ tone: 'red', text: (e as Error).message });
    }
  };

  const inputFooter =
    tv.detectedInput === null
      ? 'A TV não informou em qual entrada o PC está. Escolha a do cabo do PC.'
      : tv.input === tv.detectedInput
        ? 'Detectada pela TV. Mude só se estiver errada.'
        : `A TV informa HDMI ${tv.detectedInput}, mas vale a que você escolheu.`;

  return (
    <>
      <Group>
        <Row icon="tv" title={tvName(tv)} value={tv.reachable ? 'Ligada' : 'Desligada'} />
      </Group>
      <Group header="Entrada do PC" footer={inputFooter}>
        <Cell>
          <SegmentedControl compact segments={PORTS} selected={tv.input === null ? null : String(tv.input)} busy={saving} onSelect={(k) => void chooseInput(k)} />
          {inputError && <Note tone="red" style={styles.note}>{inputError}</Note>}
        </Cell>
      </Group>
      <Group header="Testar" footer="A TV só desliga se estiver mostrando o PC. Para usar num modo, abra Ajustes → Modos.">
        <Cell>
          <View style={styles.buttons}>
            <View style={styles.button}>
              <SecondaryButton title="Ligar agora" loading={busy === 'on'} disabled={busy === 'off'} onPress={() => void power('on')} />
            </View>
            <View style={styles.button}>
              <SecondaryButton title="Desligar agora" loading={busy === 'off'} disabled={busy === 'on'} onPress={() => void power('off')} />
            </View>
          </View>
          {busy === 'on' && <Note style={styles.note}>Pode levar até 20 segundos.</Note>}
          {feedback && <Note tone={feedback.tone} style={styles.note}>{feedback.text}</Note>}
        </Cell>
      </Group>
      <Group>
        <Row title="Esquecer a TV" destructive accessory="none" disabled={busy !== null} onPress={() => void forget()} />
      </Group>
    </>
  );
}

/** TV que não aceita mais a chave: dá para conectar de novo (logo abaixo) ou esquecer. */
function Refused({ agentId, tv, several, onForgotten }: { agentId: string; tv: TvStatus; several: boolean; onForgotten: () => Promise<void> }) {
  const { callTv } = useStore();
  const [error, setError] = useState<string | null>(null);
  const forget = async () => {
    if (!(await confirmDestructive({ title: `Esquecer ${tvName(tv)}?`, message: 'Os modos que ligam ou desligam esta TV vão mostrar uma falha nessa parte.', action: 'Esquecer' }))) return;
    try {
      await callTv(agentId, (c) => agent.tvForget(c, several ? tv.id : null));
      await onForgotten();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Group footer={error ?? undefined}>
      <Row icon="tv" title={tvName(tv)} value="Conectar de novo" valueTone="orange" />
      <Row title="Esquecer a TV" destructive accessory="none" onPress={() => void forget()} />
    </Group>
  );
}

function AgentTv({ view, showName }: { view: AgentView; showName: boolean }) {
  const { state, set, reload } = useTv(view.agent.id);
  const header = showName ? view.agent.name : undefined;
  const [adding, setAdding] = useState(false);
  if (state.kind === 'ready') {
    const { tvs, several } = state;
    const refused = tvs.some((tv) => tv.needsPairing);
    const paired = () => {
      setAdding(false);
      void reload();
    };
    return (
      <>
        {tvs.map((tv) =>
          tv.needsPairing ? (
            <Refused key={tv.id ?? 'tv'} agentId={view.agent.id} tv={tv} several={several} onForgotten={reload} />
          ) : (
            <Connected key={tv.id ?? 'tv'} agentId={view.agent.id} tv={tv} several={several} onChange={set} onForgotten={reload} />
          ),
        )}
        {tvs.length === 0 || refused || adding ? (
          <Connect agentId={view.agent.id} again={refused} onPaired={paired} onLost={reload} />
        ) : (
          several && (
            <Group>
              <Row icon="add" title="Conectar outra TV" accessory="none" onPress={() => setAdding(true)} />
            </Group>
          )
        )}
      </>
    );
  }
  return (
    <Group header={header}>
      <Cell>
        {state.kind === 'loading' ? (
          <ActivityIndicator accessibilityLabel="Lendo a TV" />
        ) : (
          <Note tone={state.kind === 'error' ? 'red' : 'secondary'} style={{ marginTop: 0 }}>
            {state.kind === 'error' ? state.message : 'Atualize o SwitchMonitor do PC para usar a TV.'}
          </Note>
        )}
      </Cell>
    </Group>
  );
}

/** Ajustes → TV: conecta a TV LG ao PC, para os modos a ligarem e desligarem. */
export function TvScreen() {
  const { views } = useStore();
  const windows = views.filter((v) => !v.agent.kind || v.agent.kind === 'windows');
  return (
    <Screen>
      {windows.length === 0 && (
        <Group>
          <Cell>
            <Note style={{ marginTop: 0 }}>Pareie o PC Windows para conectar a TV.</Note>
          </Cell>
        </Group>
      )}
      {windows.map((v) => (
        <AgentTv key={v.agent.id} view={v} showName={windows.length > 1} />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { marginTop: 10 },
  buttons: { flexDirection: 'row', gap: 12 },
  button: { flex: 1 },
  waiting: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
});
