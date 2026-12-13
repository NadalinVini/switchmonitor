import { StyleSheet, Text, View } from 'react-native';
import { DEFAULT_INPUTS, inputLabel, inputShort } from '../inputs';
import { useStore } from '../store';
import { Button, Card, Chip, colors, Muted } from '../ui';

/** Seção "Monitores" de Configurações: qual entrada de cada monitor leva a cada computador. */
export function MonitorsSection() {
  const { state, live, refreshing, refreshLive, setMonitorInput, removeMonitor } = useStore();
  const { computers, monitors } = state;

  return (
    <View>
      <Muted>
        O app descobre os monitores sozinho ao parear. Só mexa aqui se um monitor trocar para a entrada errada.
      </Muted>
      <View style={{ height: 12 }} />
      <Button title="Buscar monitores de novo" loading={refreshing} onPress={refreshLive} />
      <View style={{ height: 12 }} />

      {monitors.length === 0 && (
        <Card>
          <Muted>Nenhum monitor ainda. Pareie um computador na aba Computadores.</Muted>
        </Card>
      )}

      {monitors.map((m) => {
        const sightings = live[m.id] ?? [];
        const options = Array.from(new Set(m.supportedInputs.length ? m.supportedInputs : DEFAULT_INPUTS)).sort((a, b) => a - b);
        return (
          <Card key={m.id}>
            <Text style={styles.cardTitle}>{m.model}</Text>
            {sightings.length ? (
              sightings.map((s) => (
                <Muted key={s.computerId}>
                  {computers.find((c) => c.id === s.computerId)?.name ?? '?'} controla via {s.monitor.connection} · entrada atual{' '}
                  {inputLabel(s.monitor.currentInput)}
                </Muted>
              ))
            ) : (
              <Muted>Nenhum computador pareado enxerga este monitor agora.</Muted>
            )}

            {computers.map((c) => (
              <View key={c.id} style={{ marginTop: 14 }}>
                <Text style={styles.label}>Entrada do {c.name}</Text>
                <View style={styles.chips}>
                  {options.map((code) => (
                    <Chip
                      key={code}
                      label={inputShort(code)}
                      selected={m.inputs[c.id] === code}
                      onPress={() => setMonitorInput(m.id, c.id, m.inputs[c.id] === code ? null : code)}
                    />
                  ))}
                </View>
              </View>
            ))}
            <Button title="Esquecer monitor" variant="danger" onPress={() => removeMonitor(m.id)} style={{ marginTop: 6 }} />
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 4 },
  label: { color: colors.muted, fontSize: 12, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
});
