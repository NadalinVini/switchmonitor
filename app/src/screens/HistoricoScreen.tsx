import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { originLabel, parseAt, stepLine } from '../modes';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { ModeRunResult } from '../types';
import { Cell, Group, Note, Screen, StatusDot } from '../ui';

/** Data curta de um `at` já lido por parseAt; vazio se não deu para ler. */
function formatWhen(at: number): string {
  if (Number.isNaN(at)) return '';
  const d = new Date(at);
  const pad = (n: number) => n.toString().padStart(2, '0');
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return sameDay ? `Hoje, ${time}` : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}, ${time}`;
}

type Loaded = { entries: ModeRunResult[] | null; error: string | null };

function AgentHistory({ view, data, showName }: { view: AgentView; data: Loaded | undefined; showName: boolean }) {
  const t = useTheme();
  const entries = data?.entries ?? null;
  const error = data?.error ?? null;
  const header = showName ? view.agent.name : undefined;
  if (!entries || entries.length === 0) {
    return (
      <Group header={header}>
        <Cell>
          <Note tone={error ? 'red' : undefined} style={{ marginTop: 0 }}>
            {error ?? (entries ? 'Nenhum modo aplicado ainda.' : 'Carregando…')}
          </Note>
        </Cell>
      </Group>
    );
  }
  return (
    <Group header={header} footer={error ? `Não deu para atualizar. ${error}` : undefined}>
      {entries.map((e, i) => {
        const problems = e.steps.filter((s) => s.status === 'fail' || s.status === 'skip');
        return (
          <Cell key={`${e.at}-${i}`}>
            <View style={styles.titleRow}>
              <StatusDot color={e.ok ? t.colors.green : t.colors.red} />
              <Text style={[t.type.headline, { color: t.colors.label, flex: 1 }]}>{`${e.modeName} · ${originLabel(e.origin)}`}</Text>
            </View>
            <Text style={[t.type.caption, { color: t.colors.secondary, marginTop: 2 }]}>{formatWhen(parseAt(e.at))}</Text>
            {problems.length === 0 ? (
              <Note>Tudo certo.</Note>
            ) : (
              problems.map((s, k) => (
                <Note key={k} tone={s.status === 'fail' ? 'red' : 'secondary'}>
                  {stepLine(s)}
                </Note>
              ))
            )}
          </Cell>
        );
      })}
    </Group>
  );
}

/** Ajustes → Histórico: as aplicações de modo mais recentes de cada PC. */
export function HistoricoScreen() {
  const { views, loadHistory } = useStore();
  const [data, setData] = useState<Record<string, Loaded>>({});
  const [refreshing, setRefreshing] = useState(false);
  const ids = views.map((v) => v.agent.id).join('|');

  // Uma falha mantém na tela o que já tinha sido lido.
  const load = useCallback(async () => {
    setRefreshing(true);
    await Promise.all(
      ids.split('|').filter(Boolean).map(async (id) => {
        try {
          const entries = await loadHistory(id);
          setData((d) => ({ ...d, [id]: { entries, error: null } }));
        } catch (e) {
          const error = e instanceof Error ? e.message : 'Não foi possível ler o histórico.';
          setData((d) => ({ ...d, [id]: { entries: d[id]?.entries ?? null, error } }));
        }
      }),
    );
    setRefreshing(false);
  }, [ids, loadHistory]);

  // loadHistory pode mudar a cada leitura do estado; a lista só é lida ao abrir e ao puxar.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    void loadRef.current();
  }, [ids]);

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load()}>
      {views.length === 0 && (
        <Group>
          <Cell>
            <Note style={{ marginTop: 0 }}>Nenhum computador pareado.</Note>
          </Cell>
        </Group>
      )}
      {views.map((v) => (
        <AgentHistory key={v.agent.id} view={v} data={data[v.agent.id]} showName={views.length > 1} />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center' },
});
