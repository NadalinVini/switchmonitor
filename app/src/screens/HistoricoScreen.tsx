import { useEffect, useState } from 'react';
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

function AgentHistory({ view, showName }: { view: AgentView; showName: boolean }) {
  const t = useTheme();
  const { loadHistory } = useStore();
  const [entries, setEntries] = useState<ModeRunResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const agentId = view.agent.id;

  useEffect(() => {
    let alive = true;
    loadHistory(agentId).then(
      (list) => alive && setEntries(list),
      (e) => alive && setError(e instanceof Error ? e.message : 'Não foi possível ler o histórico.'),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId]);

  const header = showName ? view.agent.name : undefined;
  const message = error ?? (!entries ? 'Carregando…' : entries.length === 0 ? 'Nenhum modo aplicado ainda.' : null);
  if (message) {
    return (
      <Group header={header}>
        <Cell>
          <Note style={{ marginTop: 0 }}>{message}</Note>
        </Cell>
      </Group>
    );
  }
  return (
    <Group header={header}>
      {entries!.map((e, i) => {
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
  const { views } = useStore();
  return (
    <Screen>
      {views.length === 0 && (
        <Group>
          <Cell>
            <Note style={{ marginTop: 0 }}>Nenhum computador pareado.</Note>
          </Cell>
        </Group>
      )}
      {views.map((v) => (
        <AgentHistory key={v.agent.id} view={v} showName={views.length > 1} />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center' },
});
