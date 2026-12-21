import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { HOTKEY_OPTIONS, powerOf, setPower } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { Card, Chip, colors, Muted } from '../ui';

function AgentPower({ view }: { view: AgentView }) {
  const { editSetup } = useStore();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const setup = view.setup;

  if (!setup) {
    return (
      <Card>
        <Muted>{view.error ?? 'Sem resposta do computador. Abra o SwitchMonitor no PC.'}</Muted>
      </Card>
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
    <Card>
      <Text style={styles.title}>Ao desligar o PC</Text>
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Passar a mesa para o Mac</Text>
        <Switch
          accessibilityLabel="Passar a mesa para o Mac"
          value={power.deskToMacOnShutdown}
          disabled={saving}
          onValueChange={(v) => save({ deskToMacOnShutdown: v })}
        />
      </View>
      <Muted>
        Antes de desligar, os monitores que estão no Windows passam para o Mac. Vale para desligar pelo app, pela tecla, pela bandeja e pelo menu
        Iniciar; reiniciar não conta.
      </Muted>

      <Text style={styles.label}>Tecla de desligar</Text>
      <View style={styles.chips}>
        <Chip label="Nenhuma" selected={power.shutdownHotkey === null} disabled={saving} onPress={() => save({ shutdownHotkey: null })} />
        {HOTKEY_OPTIONS.map((key) => {
          const owner = setup.modes.find((m) => m.hotkey?.toLowerCase() === key.toLowerCase());
          return (
            <Chip
              key={key}
              label={owner ? `${key} (${owner.name})` : key}
              selected={power.shutdownHotkey?.toLowerCase() === key.toLowerCase()}
              disabled={!!owner || saving}
              onPress={() => save({ shutdownHotkey: key })}
            />
          );
        })}
      </View>
      <Muted>Aperte duas vezes em até 3 s: o primeiro toque só mostra um aviso no PC.</Muted>
      {error && <Text style={styles.error}>{error}</Text>}
    </Card>
  );
}

export function PowerSection() {
  const { views } = useStore();
  const windows = views.filter((v) => !v.agent.kind || v.agent.kind === 'windows');
  return (
    <View>
      {windows.map((v) => (
        <AgentPower key={v.agent.id} view={v} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  switchLabel: { color: colors.text, fontSize: 15, flex: 1, marginRight: 10 },
  label: { color: colors.muted, fontSize: 12, marginTop: 14, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  error: { color: colors.danger, fontSize: 13, marginTop: 12 },
});
