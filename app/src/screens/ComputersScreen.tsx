import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { RestartPc } from '../components/RestartPc';
import { useStore, type AgentView } from '../store';
import { Button, Card, colors, Dot, Muted, SectionTitle } from '../ui';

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
});
