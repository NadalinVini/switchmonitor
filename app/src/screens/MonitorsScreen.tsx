import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { DEFAULT_INPUTS, inputLabel, inputShort } from '../inputs';
import { removeMonitor, setMonitorInput } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { SetupMonitor } from '../types';
import { ButtonRow, Cell, DestructiveButton, Disclosure, Group, Note, OptionRow, Row, Screen, SecondaryButton, useAccordion } from '../ui';

/** Um monitor recolhido numa linha ("AW2518HF — PC DP1 · Mac HDMI1"); aberto, as entradas de cada computador. */
function MonitorItem({ view, monitor, open, onToggle }: { view: AgentView; monitor: SetupMonitor; open: boolean; onToggle: () => void }) {
  const t = useTheme();
  const { editSetup } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setup = view.setup;
  if (!setup) return null;

  const live = view.status?.monitors.find((m) => m.id === monitor.id);
  const liveLine = live ? `${live.connection} · entrada atual ${inputLabel(live.currentInput)}` : 'Desligado no PC ou sem leitura agora';
  const choices = monitor.supportedInputs.length > 0 ? monitor.supportedInputs : DEFAULT_INPUTS;
  const summary = setup.computers
    .filter((c) => monitor.inputs[c.id] != null)
    .map((c) => `${c.name} ${inputShort(monitor.inputs[c.id]!)}`)
    .join(' · ');

  // Salva na hora; o que aparece vem sempre do cadastro salvo, então um erro não deixa nada pela metade.
  const run = async (change: Parameters<typeof editSetup>[1]) => {
    setError(null);
    const result = await editSetup(view.agent.id, change);
    if (!result.ok) setError(result.message ?? 'Não foi possível salvar.');
    return result.ok;
  };

  return (
    <Disclosure title={monitor.model} value={summary || 'Sem entradas'} open={open} onToggle={onToggle}>
      <Note style={styles.inset}>{liveLine}</Note>
      {setup.computers.map((c) => {
        const current = monitor.inputs[c.id] ?? null;
        return [
          <Text key={`h:${c.id}`} style={[t.type.caption, styles.subHeader, { color: t.colors.secondary }]}>
            {`ENTRADA DO ${c.name.toUpperCase()}`}
          </Text>,
          ...choices.map((code) => (
            <OptionRow
              key={`${c.id}:${code}`}
              title={inputShort(code)}
              selected={current === code}
              onPress={() => void run((s) => setMonitorInput(s, monitor.id, c.id, current === code ? null : code))}
            />
          )),
        ];
      })}
      {error && (
        <Note tone="red" style={styles.inset}>
          {error}
        </Note>
      )}
      {confirm ? (
        <Cell>
          <Note tone="label" style={{ marginTop: 0 }}>{`Esquecer ${monitor.model}? Os modos deixam de trocar a entrada dele.`}</Note>
          <ButtonRow>
            <SecondaryButton title="Cancelar" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
            <DestructiveButton
              title="Esquecer"
              onPress={async () => {
                if (await run((s) => removeMonitor(s, monitor.id))) setConfirm(false);
              }}
              style={{ flex: 1 }}
            />
          </ButtonRow>
        </Cell>
      ) : (
        <OptionRow title="Esquecer monitor" destructive onPress={() => setConfirm(true)} />
      )}
    </Disclosure>
  );
}

export function MonitorsScreen() {
  const t = useTheme();
  const { views, refresh, refreshing } = useStore();
  const { open, toggle } = useAccordion();
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {views.map((v) => (
        <Group key={v.agent.id} header={views.length > 1 ? v.agent.name : undefined}>
          {!v.setup ? (
            <Cell>
              <Note style={{ marginTop: 0 }}>{v.error ?? 'Lendo o cadastro do PC…'}</Note>
            </Cell>
          ) : v.setup.monitors.length === 0 ? (
            <Cell>
              <Note style={{ marginTop: 0 }}>Nenhum monitor no cadastro ainda.</Note>
            </Cell>
          ) : (
            v.setup.monitors.map((m) => {
              const key = `${v.agent.id}:${m.id}`;
              return <MonitorItem key={key} view={v} monitor={m} open={open === key} onToggle={() => toggle(key)} />;
            })
          )}
        </Group>
      ))}
      <Group footer="O PC descobre os monitores sozinho. Só mexa aqui se um monitor for para a entrada errada.">
        <Row
          icon="refresh"
          iconColor={t.colors.tint}
          title={refreshing ? 'Buscando…' : 'Buscar monitores de novo'}
          disabled={refreshing}
          onPress={() => void refresh()}
          accessory="none"
        />
      </Group>
    </Screen>
  );
}

const styles = StyleSheet.create({
  inset: { marginLeft: 28, marginRight: 16, marginTop: 0, marginBottom: 4 },
  subHeader: { marginLeft: 28, marginRight: 16, marginTop: 10, marginBottom: 2 },
});
