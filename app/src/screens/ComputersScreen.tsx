import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { agent } from '../api';
import { useStore } from '../store';
import type { Computer } from '../types';
import { Button, Card, Chip, colors, Field, Muted, SectionTitle } from '../ui';

function ComputerCard({ computer }: { computer: Computer }) {
  const { upsertComputer, removeComputer } = useStore();
  const [draft, setDraft] = useState(computer);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(computer);

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const h = await agent.health(draft);
      const monitors = await agent.monitors(draft);
      const ddc = monitors.filter((m) => m.ddc);
      setResult({
        ok: true,
        text: `Conectado a ${h.hostname} (${h.os}, agente ${h.version}). ${ddc.length} monitor(es) com DDC: ${ddc.map((m) => m.model).join(', ') || 'nenhum'}.`,
      });
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card>
      <Field label="Nome" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} autoCapitalize="words" />
      <Text style={styles.label}>Sistema</Text>
      <View style={styles.chips}>
        <Chip label="Windows" selected={draft.kind === 'windows'} onPress={() => setDraft({ ...draft, kind: 'windows' })} />
        <Chip label="macOS" selected={draft.kind === 'mac'} onPress={() => setDraft({ ...draft, kind: 'mac' })} />
      </View>
      <Field
        label="Endereço do agente (vazio = sem agente)"
        value={draft.agentUrl}
        onChangeText={(agentUrl) => setDraft({ ...draft, agentUrl })}
        placeholder="http://192.168.1.27:7480"
        keyboardType="url"
      />
      <Field
        label="Token (aparece no console do agente)"
        value={draft.token}
        onChangeText={(token) => setDraft({ ...draft, token: token.toUpperCase() })}
        placeholder="ABCD2345EFGH"
        secureTextEntry={false}
      />

      {result && <Text style={[styles.result, { color: result.ok ? colors.ok : colors.danger }]}>{result.text}</Text>}

      <View style={styles.actions}>
        <Button title="Salvar" variant="primary" disabled={!dirty} onPress={() => upsertComputer(draft)} style={{ flex: 1 }} />
        <Button title="Testar conexão" onPress={test} loading={testing} disabled={!draft.agentUrl.trim()} style={{ flex: 1 }} />
      </View>
      <Button title="Remover computador" variant="danger" onPress={() => removeComputer(computer.id)} style={{ marginTop: 10 }} />
    </Card>
  );
}

export function ComputersScreen() {
  const { state, addComputer } = useStore();
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Computadores</Text>
      <Muted>
        Cada computador com agente instalado pode trocar a entrada dos monitores. Hoje só o PC tem agente; o Mac é o destino da troca.
      </Muted>
      <View style={{ height: 16 }} />
      {state.computers.map((c) => (
        <ComputerCard key={c.id + c.name + c.agentUrl + c.token + c.kind} computer={c} />
      ))}
      <SectionTitle>Adicionar</SectionTitle>
      <View style={styles.actions}>
        <Button title="+ Windows" onPress={() => addComputer('windows')} style={{ flex: 1 }} />
        <Button title="+ Mac" onPress={() => addComputer('mac')} style={{ flex: 1 }} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800', marginBottom: 4 },
  label: { color: colors.muted, fontSize: 12, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 },
  actions: { flexDirection: 'row', gap: 10 },
  result: { fontSize: 13, marginBottom: 12 },
});
