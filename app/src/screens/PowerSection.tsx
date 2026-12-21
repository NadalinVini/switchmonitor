import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { HOTKEY_OPTIONS, powerOf, setPower } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import { Cell, Disclosure, Group, Note, OptionRow, SaveStatus, Screen, useAccordion } from '../ui';

function AgentPower({ view, showName }: { view: AgentView; showName: boolean }) {
  const t = useTheme();
  const { editSetup } = useStore();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { open, toggle } = useAccordion();
  const setup = view.setup;
  const header = showName ? view.agent.name : undefined;

  if (!setup) {
    return (
      <Group header={header}>
        <Cell>
          <Note>{view.error ?? 'Sem resposta do computador. Abra o SwitchMonitor no PC.'}</Note>
        </Cell>
      </Group>
    );
  }

  const power = powerOf(setup);
  const save = async (change: Parameters<typeof setPower>[1]) => {
    setError(null);
    setSaving(true);
    const result = await editSetup(view.agent.id, (s) => setPower(s, change));
    setSaving(false);
    if (!result.ok) setError(result.message ?? 'Não foi possível salvar.');
  };

  return (
    <>
      <Group
        header={header}
        footer="Antes de desligar, os monitores que estão no Windows passam para o Mac. Vale para desligar pelo app, pela tecla, pela bandeja e pelo menu Iniciar; reiniciar não conta."
      >
        <View style={styles.switchRow}>
          <Text style={[t.type.body, { color: t.colors.label, flex: 1, marginRight: 12 }]}>Passar a mesa para o Mac</Text>
          <Switch
            accessibilityLabel="Passar a mesa para o Mac"
            value={power.deskToMacOnShutdown}
            disabled={saving}
            trackColor={{ true: t.colors.green }}
            onValueChange={(v) => save({ deskToMacOnShutdown: v })}
          />
        </View>
      </Group>
      <Group footer={'Aperte duas vezes em até 3 s: o primeiro toque só mostra um aviso no PC.'}>
        <Disclosure title="Tecla de desligar" value={power.shutdownHotkey ?? 'Nenhuma'} open={open === 'hotkey'} onToggle={() => toggle('hotkey')}>
          <OptionRow title="Nenhuma" selected={power.shutdownHotkey === null} disabled={saving} onPress={() => save({ shutdownHotkey: null })} />
          {HOTKEY_OPTIONS.map((key) => {
            const owner = setup.modes.find((m) => m.hotkey?.toLowerCase() === key.toLowerCase());
            return (
              <OptionRow
                key={key}
                title={key}
                subtitle={owner ? `Usada por ${owner.name}` : undefined}
                selected={power.shutdownHotkey?.toLowerCase() === key.toLowerCase()}
                disabled={!!owner || saving}
                onPress={() => save({ shutdownHotkey: key })}
              />
            );
          })}
        </Disclosure>
      </Group>
      {error && <SaveStatus state={{ kind: 'error', message: error }} />}
    </>
  );
}

/** Ajustes → Ao desligar o PC. */
export function EnergiaScreen() {
  const { views } = useStore();
  const windows = views.filter((v) => !v.agent.kind || v.agent.kind === 'windows');
  return (
    <Screen>
      {windows.length === 0 && (
        <Group>
          <Cell>
            <Note>Pareie o PC Windows para ajustar o que acontece ao desligar.</Note>
          </Cell>
        </Group>
      )}
      {windows.map((v) => (
        <AgentPower key={v.agent.id} view={v} showName={windows.length > 1} />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  switchRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
});
