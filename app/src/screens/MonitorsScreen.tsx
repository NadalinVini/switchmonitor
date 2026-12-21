import { useState } from 'react';
import { View } from 'react-native';
import { DEFAULT_INPUTS, inputLabel, inputShort } from '../inputs';
import { removeMonitor, setMonitorInput } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import type { SetupMonitor } from '../types';
import { ButtonRow, Cell, CellTitle, Chip, ChipRow, DestructiveButton, Group, Label, Note, Screen, SecondaryButton } from '../ui';

function MonitorCell({ view, monitor }: { view: AgentView; monitor: SetupMonitor }) {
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
    <Cell>
      <CellTitle>{monitor.model}</CellTitle>
      <Note>{liveLine}</Note>
      {setup.computers.map((c) => {
        const current = monitor.inputs[c.id] ?? null;
        return (
          <View key={c.id}>
            <Label>{`Entrada do ${c.name}`}</Label>
            <ChipRow>
              {choices.map((code) => (
                <Chip
                  key={code}
                  label={inputShort(code)}
                  selected={current === code}
                  onPress={() => void run((s) => setMonitorInput(s, monitor.id, c.id, current === code ? null : code))}
                />
              ))}
            </ChipRow>
          </View>
        );
      })}
      {error && <Note tone="red">{error}</Note>}
      {confirm ? (
        <>
          <Note tone="label" style={{ marginTop: 12 }}>{`Esquecer ${monitor.model}? Os modos deixam de trocar a entrada dele.`}</Note>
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
        </>
      ) : (
        <ButtonRow>
          <DestructiveButton title="Esquecer monitor" onPress={() => setConfirm(true)} style={{ flex: 1 }} />
        </ButtonRow>
      )}
    </Cell>
  );
}

export function MonitorsScreen() {
  const { views, refresh, refreshing } = useStore();
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Group footer="O PC descobre os monitores sozinho. Só mexa aqui se um monitor for para a entrada errada.">
        <Cell>
          <SecondaryButton title="Buscar monitores de novo" icon="refresh" onPress={() => void refresh()} loading={refreshing} />
        </Cell>
      </Group>
      {views.map((v) => (
        <Group key={v.agent.id} header={views.length > 1 ? v.agent.name : undefined}>
          {!v.setup ? (
            <Cell>
              <Note>{v.error ?? 'Lendo o cadastro do PC…'}</Note>
            </Cell>
          ) : v.setup.monitors.length === 0 ? (
            <Cell>
              <Note>Nenhum monitor no cadastro ainda.</Note>
            </Cell>
          ) : (
            v.setup.monitors.map((m) => <MonitorCell key={m.id} view={v} monitor={m} />)
          )}
        </Group>
      ))}
    </Screen>
  );
}
