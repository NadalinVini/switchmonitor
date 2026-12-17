import { useEffect } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, ActivityIndicator } from 'react-native';
import { inputLabel } from '../inputs';
import { isModeActive, useStore } from '../store';
import { Card, colors, Dot, Muted, SectionTitle } from '../ui';
import { RestartPc } from '../components/RestartPc';
import { AudioPicker } from '../components/AudioPicker';
import { modeSummary } from './ModesScreen';

export function SwitchScreen({ onGoToSetup }: { onGoToSetup: () => void }) {
  const {
    state, live, agentErrors, refreshing, switching, lastFailure, refreshLive, switchTo,
    modeLive, applyingMode, lastModeResult, refreshModes, applyMode,
  } = useStore();
  const { computers, monitors } = state;
  const modes = state.modes ?? [];
  const pcs = computers.filter((c) => c.kind === 'windows' && c.agentUrl.trim());

  const refreshAll = () => {
    refreshLive();
    refreshModes();
  };

  useEffect(() => {
    refreshAll();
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
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} tintColor={colors.muted} />}
    >
      <AudioPicker />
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

      {lastFailure && (
        <Card style={{ borderColor: colors.danger }}>
          <Text style={[styles.cardTitle, { color: colors.danger }]}>Não deu para trocar tudo para {lastFailure.computerName}</Text>
          {lastFailure.messages.map((msg) => (
            <Text key={msg} style={styles.rowText}>
              {msg}
            </Text>
          ))}
        </Card>
      )}

      {modes.length > 0 && <SectionTitle>Modos</SectionTitle>}
      {modes.map((m) => {
        const active = isModeActive(m, modeLive[m.computerId]);
        const busy = applyingMode === m.id;
        const failed = lastModeResult?.modeId === m.id && !lastModeResult.ok ? lastModeResult.messages : null;
        return (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            accessibilityLabel={`Ativar modo ${m.name}`}
            disabled={!!applyingMode || !!switching}
            onPress={() => applyMode(m.id)}
            style={({ pressed }) => [
              styles.modeButton,
              active && styles.bigButtonActive,
              failed && { borderColor: colors.danger },
              { opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.modeName}>{m.name}</Text>
              <Text style={styles.bigHint}>{busy ? 'Aplicando… (as telas podem piscar)' : modeSummary(m)}</Text>
              {failed?.map((msg) => (
                <Text key={msg} style={[styles.bigHint, { color: colors.danger, marginTop: 4 }]}>
                  {msg}
                </Text>
              ))}
            </View>
            {busy ? <ActivityIndicator color={colors.text} /> : <View style={[styles.led, active && { backgroundColor: colors.ok }]} />}
          </Pressable>
        );
      })}

      {/* Depois de uma falha: o caminho para sair sem o botão de energia (incidente de 2026-12-15). */}
      {(lastFailure || (lastModeResult && !lastModeResult.ok)) && pcs.length > 0 && (
        <Card>
          <Text style={styles.cardTitle}>Telas não voltam?</Text>
          <Muted>
            Se o vídeo do PC travou (telas pretas mesmo trocando de modo), tente Win+Ctrl+Shift+B no teclado do PC: isso reinicia o driver de
            vídeo. Se não resolver, reinicie o PC por aqui, sem precisar do botão de energia.
          </Muted>
          {pcs.map((c) => (
            <RestartPc key={c.id} computer={c} compact />
          ))}
        </Card>
      )}

      {computers.length === 0 && (
        <Card>
          <Text style={styles.cardTitle}>Vamos começar</Text>
          <Muted>Abra o SwitchMonitor no computador e escaneie o QR code que aparece na tela.</Muted>
          <Pressable onPress={onGoToSetup}>
            <Text style={styles.link}>Escanear QR code →</Text>
          </Pressable>
        </Card>
      )}

      {monitors.length > 0 && <SectionTitle>Monitores</SectionTitle>}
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
  modeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
  },
  modeName: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 2 },
  bigKind: { color: colors.muted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  bigName: { color: colors.text, fontSize: 26, fontWeight: '700', marginVertical: 2 },
  bigHint: { color: colors.muted, fontSize: 14 },
  led: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.cardBorder },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  rowText: { color: colors.text, fontSize: 14, flexShrink: 1 },
  link: { color: colors.accent, fontSize: 14, marginTop: 10 },
});
