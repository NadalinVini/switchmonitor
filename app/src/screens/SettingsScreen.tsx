import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../store';
import { Button, Card, colors, Dot, Muted, SectionTitle } from '../ui';
import { ModesSection } from './ModesScreen';
import { MonitorsSection } from './MonitorsScreen';

type Section = 'monitors' | 'modes' | 'history' | 'advanced';

function formatWhen(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => n.toString().padStart(2, '0');
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return sameDay ? `Hoje, ${time}` : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}, ${time}`;
}

function HistorySection() {
  const { state, clearHistory } = useStore();
  const history = state.history ?? [];
  return (
    <View>
      {history.length === 0 && (
        <Card>
          <Muted>Nenhuma troca registrada ainda.</Muted>
        </Card>
      )}
      {history.map((h) => {
        const failed = h.outcomes.some((o) => o.status === 'fail');
        return (
          <Card key={h.at}>
            <View style={styles.row}>
              <Dot color={failed ? colors.danger : colors.ok} />
              <Text style={styles.cardTitle}>Para {h.computerName}</Text>
              <Text style={styles.when}>{formatWhen(h.at)}</Text>
            </View>
            {h.outcomes.map((o) => (
              <Text key={o.monitorId} style={[styles.outcome, o.status === 'fail' && { color: colors.danger }]}>
                {o.model}: {o.status === 'ok' ? `ok via ${o.via}` : o.message}
              </Text>
            ))}
          </Card>
        );
      })}
      {history.length > 0 && <Button title="Limpar histórico" variant="danger" onPress={clearHistory} />}
    </View>
  );
}

function AdvancedSection() {
  const { resetAll } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <View>
      <Muted>Apaga computadores, monitores e histórico deste celular. Depois é só escanear o QR code de novo.</Muted>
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
  const [section, setSection] = useState<Section>('monitors');
  const items: { key: Section; label: string }[] = [
    { key: 'monitors', label: 'Monitores' },
    { key: 'modes', label: 'Modos' },
    { key: 'history', label: 'Histórico' },
    { key: 'advanced', label: 'Avançado' },
  ];
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Configurações</Text>
      <View style={styles.segmented}>
        {items.map((i) => (
          <Pressable
            key={i.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: section === i.key }}
            onPress={() => setSection(i.key)}
            style={[styles.segment, section === i.key && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, section === i.key && styles.segmentTextActive]}>{i.label}</Text>
          </Pressable>
        ))}
      </View>
      <SectionTitle>{items.find((i) => i.key === section)?.label}</SectionTitle>
      {section === 'monitors' && <MonitorsSection />}
      {section === 'modes' && <ModesSection />}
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
  segmentText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  segmentTextActive: { color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: '600', flex: 1 },
  when: { color: colors.muted, fontSize: 12 },
  outcome: { color: colors.text, fontSize: 13, marginTop: 2 },
});
