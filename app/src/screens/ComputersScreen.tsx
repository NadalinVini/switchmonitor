import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { RestartPc } from '../components/RestartPc';
import { useStore, type AgentView } from '../store';
import { addComputer, removeComputer, renameComputer } from '../setupEdits';
import type { SetupComputer } from '../types';
import { Button, Card, Chip, colors, Dot, Muted, SectionTitle } from '../ui';

/** Estado do pareamento, pelo `link` e pelo `error` do agente. */
function linkStatus({ agent: computer, link, error }: AgentView): { color: string; text: string } {
  switch (link) {
    case 'online':
      return { color: colors.ok, text: `Conectado · ${computer.agentUrl.replace(/^https?:\/\//, '')}` };
    case 'checking':
      return { color: colors.warn, text: 'Verificando…' };
    case 'searching':
      return { color: colors.warn, text: 'Sem resposta no endereço salvo. Procurando na rede…' };
    default: {
      // Os erros de conexão começam com o nome do computador, que já está no título do cartão.
      const prefix = `${computer.name}: `;
      const message = error ?? '';
      return { color: colors.danger, text: message.startsWith(prefix) ? message.slice(prefix.length) : message };
    }
  }
}

function AgentCard({ view }: { view: AgentView }) {
  const { forgetAgent } = useStore();
  const computer = view.agent;
  const status = linkStatus(view);
  return (
    <Card>
      <Text style={styles.kind}>{computer.kind === 'mac' ? 'macOS' : 'Windows'}</Text>
      <Text style={styles.name}>{computer.name}</Text>
      <View style={styles.row}>
        <Dot color={status.color} />
        <Text style={[styles.status, { color: status.color }]}>{status.text}</Text>
      </View>
      <Button title="Esquecer" variant="danger" onPress={() => forgetAgent(computer.id)} />
      {computer.kind === 'windows' && <RestartPc computer={computer} />}
    </Card>
  );
}

function RegistryComputerCard({ view, computer }: { view: AgentView; computer: SetupComputer }) {
  const { editSetup } = useStore();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(computer.name);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSelf = computer.id === view.agent.agentId;

  const run = async (change: Parameters<typeof editSetup>[1]) => {
    setError(null);
    const result = await editSetup(view.agent.id, change);
    if (!result.ok) setError(result.message ?? 'Não foi possível salvar.');
    return result.ok;
  };
  const saveName = () => {
    if (!renaming) return;
    setRenaming(false);
    if (name.trim() && name.trim() !== computer.name) void run((s) => renameComputer(s, computer.id, name));
    else setName(computer.name);
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={[styles.kind, { flex: 1 }]}>{computer.kind === 'mac' ? 'macOS' : 'Windows'}</Text>
        {isSelf && <Text style={styles.badge}>Este PC</Text>}
      </View>
      {renaming ? (
        <TextInput value={name} onChangeText={setName} autoFocus onSubmitEditing={saveName} onBlur={saveName} style={styles.nameInput} returnKeyType="done" />
      ) : (
        <Text style={styles.name}>{computer.name}</Text>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      {confirm ? (
        <>
          <Text style={styles.confirmText}>{`Remover ${computer.name}? Os modos dele também saem.`}</Text>
          <View style={styles.actions}>
            <Button title="Cancelar" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
            <Button
              title="Remover"
              variant="danger"
              onPress={async () => {
                if (await run((s) => removeComputer(s, computer.id))) setConfirm(false);
              }}
              style={{ flex: 1 }}
            />
          </View>
        </>
      ) : (
        <View style={styles.actions}>
          <Button
            title="Renomear"
            onPress={() => {
              setName(computer.name);
              setRenaming(true);
            }}
            style={{ flex: 1 }}
          />
          {!isSelf && <Button title="Remover" variant="danger" onPress={() => setConfirm(true)} style={{ flex: 1 }} />}
        </View>
      )}
    </Card>
  );
}

function RegistryComputers({ view }: { view: AgentView }) {
  const { editSetup } = useStore();
  const [error, setError] = useState<string | null>(null);
  const setup = view.setup;
  if (!setup) {
    return (
      <Card>
        <Muted>{view.error ?? 'Lendo o cadastro do PC…'}</Muted>
      </Card>
    );
  }
  const add = async (kind: 'mac' | 'windows') => {
    setError(null);
    const result = await editSetup(view.agent.id, (s) => addComputer(s, kind));
    if (!result.ok) setError(result.message ?? 'Não foi possível salvar.');
  };
  return (
    <>
      {setup.computers.map((c) => (
        <RegistryComputerCard key={c.id} view={view} computer={c} />
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Chip label="+ Mac" onPress={() => void add('mac')} />
        <Chip label="+ Windows" onPress={() => void add('windows')} />
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
    </>
  );
}

export function ComputersScreen({ onScan }: { onScan: () => void }) {
  const { views } = useStore();

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Computadores</Text>
      <Muted>Para parear, abra o SwitchMonitor no computador e escaneie o QR code. Não precisa digitar nada.</Muted>
      <View style={{ height: 16 }} />
      <Button title="Escanear QR code do computador" variant="primary" onPress={onScan} />

      <SectionTitle>Pareados</SectionTitle>
      {views.length === 0 && (
        <Card>
          <Muted>Nenhum computador pareado ainda.</Muted>
        </Card>
      )}
      {views.map((v) => (
        <AgentCard key={v.agent.id} view={v} />
      ))}

      {views.length > 0 && (
        <>
          <SectionTitle>Computadores do cadastro</SectionTitle>
          <Muted>Para onde os monitores da mesa podem ir. O Mac não precisa de launcher.</Muted>
          <View style={{ height: 12 }} />
        </>
      )}
      {views.map((v) => (
        <View key={v.agent.id}>
          {views.length > 1 && <SectionTitle>{v.agent.name}</SectionTitle>}
          <RegistryComputers view={v} />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800', marginBottom: 4 },
  kind: { color: colors.muted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  name: { color: colors.text, fontSize: 20, fontWeight: '700', marginTop: 2, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  status: { fontSize: 13, flexShrink: 1 },
  badge: { color: colors.ok, fontSize: 12, fontWeight: '600' },
  nameInput: { color: colors.text, fontSize: 20, fontWeight: '700', marginTop: 2, marginBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.accent, paddingVertical: 2 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  error: { color: colors.danger, fontSize: 13, marginTop: 8 },
  confirmText: { color: colors.text, fontSize: 13, marginTop: 6 },
});
