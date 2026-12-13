import { useEffect } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, ActivityIndicator } from 'react-native';
import { inputLabel } from '../inputs';
import { useStore } from '../store';
import { Card, colors, Dot, Muted, SectionTitle } from '../ui';

export function SwitchScreen({ onGoToSetup }: { onGoToSetup: () => void }) {
  const { state, live, agentErrors, refreshing, switching, lastSwitch, refreshLive, switchTo } = useStore();
  const { computers, monitors } = state;

  useEffect(() => {
    refreshLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Qual computador cada monitor está mostrando agora (pela entrada lida + cadastro). */
  const showing = (monitorId: string): { computerId?: string; input?: number | null } => {
    const m = monitors.find((x) => x.id === monitorId);
    const reading = live[monitorId]?.find((s) => s.monitor.currentInput != null)?.monitor.currentInput;
    if (!m || reading == null) return { input: reading };
    const computerId = Object.entries(m.inputs).find(([, code]) => code === reading)?.[0];
    return { computerId, input: reading };
  };

  const activeOnAll =
    monitors.length > 0 && computers.find((c) => monitors.every((m) => showing(m.id).computerId === c.id))?.id;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshLive} tintColor={colors.muted} />}
    >
      <Text style={styles.title}>SwitchMonitor</Text>
      <Muted>Toque no computador que deve aparecer nos monitores.</Muted>

      <View style={{ height: 20 }} />

      {computers.map((c) => {
        const active = activeOnAll === c.id;
        const busy = switching === c.id;
        const configured = monitors.some((m) => m.inputs[c.id] != null);
        return (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={`Trocar monitores para ${c.name}`}
            disabled={!!switching || !configured}
            onPress={() => switchTo(c.id)}
            style={({ pressed }) => [
              styles.bigButton,
              active && styles.bigButtonActive,
              { opacity: !configured ? 0.45 : pressed ? 0.8 : 1 },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.bigKind}>{c.kind === 'mac' ? 'macOS' : 'Windows'}</Text>
              <Text style={styles.bigName}>{c.name}</Text>
              <Text style={styles.bigHint}>
                {busy ? 'Trocando…' : active ? 'Na tela agora' : configured ? 'Toque para trocar' : 'Configure os monitores'}
              </Text>
            </View>
            {busy ? <ActivityIndicator color={colors.text} /> : <View style={[styles.led, active && { backgroundColor: colors.ok }]} />}
          </Pressable>
        );
      })}

      {lastSwitch && (
        <Card>
          <Text style={styles.cardTitle}>
            Última troca: {computers.find((c) => c.id === lastSwitch.computerId)?.name ?? '?'}
          </Text>
          {lastSwitch.outcomes.map((o) => (
            <View key={o.monitorId} style={styles.row}>
              <Dot color={o.status === 'ok' ? colors.ok : o.status === 'skip' ? colors.warn : colors.danger} />
              <Text style={styles.rowText}>
                {o.model}:{' '}
                {o.status === 'ok'
                  ? `ok via ${o.via}${o.verified === false ? ' (leitura não confirmou)' : ''}`
                  : o.message}
              </Text>
            </View>
          ))}
        </Card>
      )}

      <SectionTitle>Monitores</SectionTitle>
      {monitors.length === 0 && (
        <Card>
          <Muted>Nenhum monitor cadastrado ainda.</Muted>
          <Pressable onPress={onGoToSetup}>
            <Text style={styles.link}>Configurar computadores e buscar monitores →</Text>
          </Pressable>
        </Card>
      )}
      {monitors.map((m) => {
        const s = showing(m.id);
        const who = computers.find((c) => c.id === s.computerId)?.name;
        const seenBy = (live[m.id] ?? []).map((x) => computers.find((c) => c.id === x.computerId)?.name).filter(Boolean);
        return (
          <Card key={m.id}>
            <Text style={styles.cardTitle}>{m.model}</Text>
            <View style={styles.row}>
              <Dot color={who ? colors.ok : s.input != null ? colors.warn : colors.muted} />
              <Text style={styles.rowText}>
                {who
                  ? `Mostrando ${who} (${inputLabel(s.input)})`
                  : s.input != null
                    ? `Entrada ${inputLabel(s.input)} (sem computador associado)`
                    : 'Estado desconhecido'}
              </Text>
            </View>
            <Muted>{seenBy.length ? `Controlado por: ${seenBy.join(', ')}` : 'Nenhum agente enxerga este monitor agora'}</Muted>
          </Card>
        );
      })}

      {Object.entries(agentErrors)
        .filter(([, e]) => e)
        .map(([id, e]) => (
          <View key={id} style={styles.row}>
            <Dot color={colors.danger} />
            <Text style={[styles.rowText, { color: colors.danger }]}>{e}</Text>
          </View>
        ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 30, fontWeight: '800', marginBottom: 4 },
  bigButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
    marginBottom: 14,
    minHeight: 110,
  },
  bigButtonActive: { borderColor: colors.ok, backgroundColor: '#12201A' },
  bigKind: { color: colors.muted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  bigName: { color: colors.text, fontSize: 26, fontWeight: '700', marginVertical: 2 },
  bigHint: { color: colors.muted, fontSize: 14 },
  led: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.cardBorder },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  rowText: { color: colors.text, fontSize: 14, flexShrink: 1 },
  link: { color: colors.accent, fontSize: 14, marginTop: 10 },
});
