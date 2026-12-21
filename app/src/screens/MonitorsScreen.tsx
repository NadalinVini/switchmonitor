import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { DEFAULT_INPUTS, inputLabel, inputShort } from '../inputs';
import { removeMonitor, setMonitorInput } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import type { SetupMonitor } from '../types';
import { Button, Card, Chip, colors, Muted, SectionTitle } from '../ui';

function MonitorCard({ view, monitor }: { view: AgentView; monitor: SetupMonitor }) {
  const { editSetup } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setup = view.setup;
  if (!setup) return null;

  const live = view.status?.monitors.find((m) => m.id === monitor.id);
  const liveLine = live ? `${live.connection} · entrada atual ${inputLabel(live.currentInput)}` : 'Desligado no PC ou sem leitura agora';
  const choices = monitor.supportedInputs.length > 0 ? monitor.supportedInputs : DEFAULT_INPUTS;

  const run = async (change: Parameters<typeof editSetup>[1]) => {
    setError(null);
    const result = await editSetup(view.agent.id, change);
    if (!result.ok) setError(result.message ?? 'Não foi possível salvar.');
    return result.ok;
  };

  return (
    <Card>
      <Text style={styles.model}>{monitor.model}</Text>
      <Muted>{liveLine}</Muted>
      {setup.computers.map((c) => {
        const current = monitor.inputs[c.id] ?? null;
        return (
          <View key={c.id}>
            <Text style={styles.label}>{`Entrada do ${c.name}`}</Text>
            <View style={styles.chips}>
              {choices.map((code) => (
                <Chip
                  key={code}
                  label={inputShort(code)}
                  selected={current === code}
                  onPress={() => void run((s) => setMonitorInput(s, monitor.id, c.id, current === code ? null : code))}
                />
              ))}
            </View>
          </View>
        );
      })}
      {error && <Text style={styles.error}>{error}</Text>}
      {confirm ? (
        <>
          <Text style={styles.confirmText}>{`Esquecer ${monitor.model}? Os modos deixam de trocar a entrada dele.`}</Text>
          <View style={styles.actions}>
            <Button title="Cancelar" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
            <Button
              title="Esquecer"
              variant="danger"
              onPress={async () => {
                if (await run((s) => removeMonitor(s, monitor.id))) setConfirm(false);
              }}
              style={{ flex: 1 }}
            />
          </View>
        </>
      ) : (
        <View style={styles.actions}>
          <Button title="Esquecer monitor" variant="danger" onPress={() => setConfirm(true)} style={{ flex: 1 }} />
        </View>
      )}
    </Card>
  );
}

export function MonitorsSection() {
  const { views, refresh, refreshing } = useStore();
  return (
    <View>
      <Muted>O PC descobre os monitores sozinho. Só mexa aqui se um monitor for para a entrada errada.</Muted>
      <View style={{ height: 12 }} />
      <Button title="Buscar monitores de novo" onPress={() => void refresh()} loading={refreshing} />
      <View style={{ height: 12 }} />
      {views.map((v) => (
        <View key={v.agent.id}>
          {views.length > 1 && <SectionTitle>{v.agent.name}</SectionTitle>}
          {!v.setup ? (
            <Card>
              <Muted>{v.error ?? 'Lendo o cadastro do PC…'}</Muted>
            </Card>
          ) : v.setup.monitors.length === 0 ? (
            <Card>
              <Muted>Nenhum monitor no cadastro ainda.</Muted>
            </Card>
          ) : (
            v.setup.monitors.map((m) => <MonitorCard key={m.id} view={v} monitor={m} />)
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  model: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 4 },
  label: { color: colors.muted, fontSize: 12, marginTop: 12, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  error: { color: colors.danger, fontSize: 13, marginTop: 12 },
  confirmText: { color: colors.text, fontSize: 13, marginTop: 12 },
});
