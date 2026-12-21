import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { originLabel, parseAt, stepLine } from '../modes';
import { useStore, type AgentView } from '../store';
import type { ModeRunResult } from '../types';
import { Button, Card, colors, Dot, Muted, SectionTitle } from '../ui';
import { ModesSection } from './ModesScreen';
import { MonitorsSection } from './MonitorsScreen';
import { PowerSection } from './PowerSection';
import { ShortcutsSection } from './ShortcutsSection';

type Section = 'monitors' | 'modes' | 'power' | 'shortcuts' | 'history' | 'advanced';

const ITEMS: { key: Section; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'monitors', label: 'Monitores', icon: 'desktop-outline' },
  { key: 'modes', label: 'Modos', icon: 'layers-outline' },
  { key: 'power', label: 'Energia', icon: 'power-outline' },
  { key: 'shortcuts', label: 'Atalhos', icon: 'flash-outline' },
  { key: 'history', label: 'Histórico', icon: 'time-outline' },
  { key: 'advanced', label: 'Avançado', icon: 'settings-outline' },
];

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

function AgentHistory({ view }: { view: AgentView }) {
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

  if (error) return <Card><Muted>{error}</Muted></Card>;
  if (!entries) return <Card><Muted>Carregando…</Muted></Card>;
  if (entries.length === 0) return <Card><Muted>Nenhum modo aplicado ainda.</Muted></Card>;
  return (
    <>
      {entries.map((e, i) => {
        const problems = e.steps.filter((s) => s.status === 'fail' || s.status === 'skip');
        return (
          <Card key={`${e.at}-${i}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Dot color={e.ok ? colors.ok : colors.danger} />
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600', flex: 1 }}>{`${e.modeName} · ${originLabel(e.origin)}`}</Text>
            </View>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4, marginBottom: 6 }}>{formatWhen(parseAt(e.at))}</Text>
            {problems.length === 0 ? (
              <Muted>Tudo certo.</Muted>
            ) : (
              problems.map((s, k) => (
                <Text key={k} style={{ color: s.status === 'fail' ? colors.danger : colors.muted, fontSize: 13 }}>
                  {stepLine(s)}
                </Text>
              ))
            )}
          </Card>
        );
      })}
    </>
  );
}

export function HistorySection() {
  const { views } = useStore();
  return (
    <View>
      {views.map((v) => (
        <View key={v.agent.id}>
          {views.length > 1 && <SectionTitle>{v.agent.name}</SectionTitle>}
          <AgentHistory view={v} />
        </View>
      ))}
    </View>
  );
}

export function AdvancedSection() {
  const { resetAll } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <View>
      <Muted>Apaga os pareamentos deste celular. Os modos e monitores continuam guardados no PC.</Muted>
      <View style={{ height: 12 }} />
      {confirm ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Cancelar" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
          <Button
            title="Apagar tudo"
            variant="danger"
            onPress={() => {
              resetAll();
              setConfirm(false);
            }}
            style={{ flex: 1 }}
          />
        </View>
      ) : (
        <Button title="Restaurar app" variant="danger" onPress={() => setConfirm(true)} />
      )}
    </View>
  );
}

export function SettingsScreen() {
  const [section, setSection] = useState<Section>('modes');
  const items = ITEMS;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Configurações</Text>
      <View style={styles.segmented}>
        {items.map((i) => (
          <Pressable
            key={i.key}
            accessibilityRole="tab"
            accessibilityLabel={i.label}
            accessibilityState={{ selected: section === i.key }}
            onPress={() => setSection(i.key)}
            style={[styles.segment, section === i.key && styles.segmentActive]}
          >
            <Ionicons name={i.icon} size={22} color={section === i.key ? colors.text : colors.muted} />
          </Pressable>
        ))}
      </View>
      <SectionTitle>{items.find((i) => i.key === section)?.label}</SectionTitle>
      {section === 'monitors' && <MonitorsSection />}
      {section === 'modes' && <ModesSection />}
      {section === 'power' && <PowerSection />}
      {section === 'shortcuts' && <ShortcutsSection />}
      {section === 'history' && <HistorySection />}
      {section === 'advanced' && <AdvancedSection />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800', marginBottom: 14 },
  segmented: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: colors.cardBorder },
  segment: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.chip },
});
