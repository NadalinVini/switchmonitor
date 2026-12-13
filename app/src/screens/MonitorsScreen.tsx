import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { DEFAULT_INPUTS, inputLabel, inputShort } from '../inputs';
import { useStore } from '../store';
import { Button, Card, Chip, colors, Muted, SectionTitle } from '../ui';

export function MonitorsScreen() {
  const { state, live, agentErrors, refreshing, refreshLive, setMonitorInput, removeMonitor, resetAll } = useStore();
  const { computers, monitors } = state;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Monitores</Text>
      <Muted>
        Para cada monitor, escolha em qual entrada está ligado cada computador. O agente sugere pela entrada atual; confira antes de
        trocar.
      </Muted>
      <View style={{ height: 16 }} />
      <Button title="Buscar monitores nos agentes" variant="primary" loading={refreshing} onPress={refreshLive} />
      {Object.entries(agentErrors)
        .filter(([, e]) => e)
        .map(([id, e]) => (
          <Text key={id} style={styles.error}>
            {e}
          </Text>
        ))}

      <View style={{ height: 16 }} />
      {monitors.length === 0 && (
        <Card>
          <Muted>Nenhum monitor ainda. Configure o endereço e o token do agente na aba Computadores e toque em buscar.</Muted>
        </Card>
      )}

      {monitors.map((m) => {
        const sightings = live[m.id] ?? [];
        const options = Array.from(new Set([...(m.supportedInputs.length ? m.supportedInputs : DEFAULT_INPUTS)])).sort((a, b) => a - b);
        return (
          <Card key={m.id}>
            <Text style={styles.cardTitle}>{m.model}</Text>
            <Muted>Série {m.id}</Muted>
            {sightings.length ? (
              sightings.map((s) => (
                <Muted key={s.computerId}>
                  {computers.find((c) => c.id === s.computerId)?.name ?? '?'} enxerga via {s.monitor.connection} · entrada atual{' '}
                  {inputLabel(s.monitor.currentInput)}
                </Muted>
              ))
            ) : (
              <Muted>Nenhum agente enxerga este monitor agora.</Muted>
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
                      onPress={() => setMonitorInput(m.id, c.id, m.inputs[c.id] === code ? undefined : code)}
                    />
                  ))}
                </View>
              </View>
            ))}
            <Button title="Esquecer monitor" variant="danger" onPress={() => removeMonitor(m.id)} style={{ marginTop: 6 }} />
          </Card>
        );
      })}

      <SectionTitle>Avançado</SectionTitle>
      <Button title="Restaurar cadastro padrão" variant="danger" onPress={resetAll} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800', marginBottom: 4 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 4 },
  label: { color: colors.muted, fontSize: 12, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  error: { color: colors.danger, fontSize: 13, marginTop: 10 },
});
