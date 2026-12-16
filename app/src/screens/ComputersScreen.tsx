import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { RestartPc } from '../components/RestartPc';
import { useStore } from '../store';
import type { Computer } from '../types';
import { Button, Card, Chip, colors, Dot, Muted, SectionTitle } from '../ui';

function ComputerCard({ computer }: { computer: Computer }) {
  const { agentErrors, locating, renameComputer, removeComputer } = useStore();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(computer.name);
  const hasAgent = !!computer.agentUrl.trim();
  const error = agentErrors[computer.id];

  const status = !hasAgent
    ? { color: colors.muted, text: 'Destino da troca (sem launcher). Outro computador pareado faz a troca.' }
    : locating[computer.id]
      ? { color: colors.warn, text: 'Sem resposta no endereço salvo. Procurando na rede…' }
      : error === undefined
        ? { color: colors.warn, text: 'Verificando…' }
        : error
          ? { color: colors.danger, text: error.replace(/^[^:]+: /, '') }
          : { color: colors.ok, text: `Conectado · ${computer.agentUrl.replace(/^https?:\/\//, '')}` };

  return (
    <Card>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kind}>{computer.kind === 'mac' ? 'macOS' : 'Windows'}</Text>
          {renaming ? (
            <TextInput
              value={name}
              onChangeText={setName}
              autoFocus
              onSubmitEditing={() => {
                renameComputer(computer.id, name);
                setRenaming(false);
              }}
              onBlur={() => {
                renameComputer(computer.id, name);
                setRenaming(false);
              }}
              style={styles.nameInput}
              returnKeyType="done"
            />
          ) : (
            <Text style={styles.name} onPress={() => setRenaming(true)}>
              {computer.name}
            </Text>
          )}
        </View>
      </View>
      <View style={styles.row}>
        <Dot color={status.color} />
        <Text style={[styles.status, { color: hasAgent ? status.color : colors.muted }]}>{status.text}</Text>
      </View>
      <View style={styles.actions}>
        <Button title="Renomear" onPress={() => setRenaming(true)} style={{ flex: 1 }} />
        <Button title="Remover" variant="danger" onPress={() => removeComputer(computer.id)} style={{ flex: 1 }} />
      </View>
      {hasAgent && computer.kind === 'windows' && <RestartPc computer={computer} />}
    </Card>
  );
}

export function ComputersScreen({ onScan }: { onScan: () => void }) {
  const { state, addDestination, refreshLive } = useStore();
  const paired = state.computers.filter((c) => c.agentUrl.trim());
  const destinations = state.computers.filter((c) => !c.agentUrl.trim());

  useEffect(() => {
    if (paired.length) refreshLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Computadores</Text>
      <Muted>Para parear, abra o SwitchMonitor no computador e escaneie o QR code. Não precisa digitar nada.</Muted>
      <View style={{ height: 16 }} />
      <Button title="Escanear QR code do computador" variant="primary" onPress={onScan} />

      <SectionTitle>Pareados</SectionTitle>
      {paired.length === 0 && (
        <Card>
          <Muted>Nenhum computador pareado ainda.</Muted>
        </Card>
      )}
      {paired.map((c) => (
        <ComputerCard key={c.id} computer={c} />
      ))}

      <SectionTitle>Destinos sem launcher</SectionTitle>
      <Muted>Computadores que só recebem a imagem, como um Mac sem o launcher instalado.</Muted>
      <View style={{ height: 10 }} />
      {destinations.map((c) => (
        <ComputerCard key={c.id} computer={c} />
      ))}
      <View style={styles.chips}>
        <Chip label="+ Mac" onPress={() => addDestination('mac')} />
        <Chip label="+ Windows" onPress={() => addDestination('windows')} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800', marginBottom: 4 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  kind: { color: colors.muted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  name: { color: colors.text, fontSize: 20, fontWeight: '700', marginTop: 2 },
  nameInput: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
    marginTop: 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.accent,
    paddingVertical: 2,
  },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  status: { fontSize: 13, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
});
