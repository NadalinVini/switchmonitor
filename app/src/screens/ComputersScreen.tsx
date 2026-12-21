import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { RestartPc } from '../components/RestartPc';
import { useOpenScanner } from '../scanner';
import { addComputer, removeComputer, renameComputer } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { useTheme, type ThemeColors } from '../theme';
import type { SetupComputer } from '../types';
import { ButtonRow, Cell, Chip, ChipRow, DestructiveButton, Group, Note, PrimaryButton, Screen, SecondaryButton, StatusDot } from '../ui';

/** Estado do pareamento, pelo `link` e pelo `error` do agente. */
function linkStatus({ agent: computer, link, error }: AgentView, c: ThemeColors): { color: string; text: string } {
  switch (link) {
    case 'online':
      return { color: c.green, text: `Conectado · ${computer.agentUrl.replace(/^https?:\/\//, '')}` };
    case 'checking':
      return { color: c.orange, text: 'Verificando…' };
    case 'searching':
      return { color: c.orange, text: 'Sem resposta no endereço salvo. Procurando na rede…' };
    default: {
      // Os erros de conexão começam com o nome do computador, que já está no título.
      const prefix = `${computer.name}: `;
      const message = error ?? '';
      return { color: c.red, text: message.startsWith(prefix) ? message.slice(prefix.length) : message };
    }
  }
}

function Kind({ children }: { children: string }) {
  const t = useTheme();
  return <Text style={[t.type.caption, { color: t.colors.secondary, fontWeight: '600' }]}>{children.toUpperCase()}</Text>;
}

function AgentCell({ view }: { view: AgentView }) {
  const t = useTheme();
  const { forgetAgent } = useStore();
  const computer = view.agent;
  const status = linkStatus(view, t.colors);
  return (
    <Cell>
      <Kind>{computer.kind === 'mac' ? 'macOS' : 'Windows'}</Kind>
      <Text style={[t.type.title, { color: t.colors.label, marginTop: 2 }]}>{computer.name}</Text>
      <View style={styles.statusRow}>
        <StatusDot color={status.color} />
        <Text style={[t.type.footnote, { color: status.color, flexShrink: 1 }]}>{status.text}</Text>
      </View>
      <DestructiveButton title="Esquecer" onPress={() => forgetAgent(computer.id)} />
      {computer.kind === 'windows' && <RestartPc computer={computer} />}
    </Cell>
  );
}

function RegistryComputerCell({ view, computer }: { view: AgentView; computer: SetupComputer }) {
  const t = useTheme();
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
    <Cell>
      <View style={styles.kindRow}>
        <View style={{ flex: 1 }}>
          <Kind>{computer.kind === 'mac' ? 'macOS' : 'Windows'}</Kind>
        </View>
        {isSelf && <Text style={[t.type.caption, { color: t.colors.green, fontWeight: '600' }]}>Este PC</Text>}
      </View>
      {renaming ? (
        <TextInput
          value={name}
          onChangeText={setName}
          autoFocus
          onSubmitEditing={saveName}
          onBlur={saveName}
          returnKeyType="done"
          accessibilityLabel="Nome do computador"
          style={[t.type.title, styles.nameInput, { color: t.colors.label, borderBottomColor: t.colors.tint }]}
        />
      ) : (
        <Text style={[t.type.title, { color: t.colors.label, marginTop: 2 }]}>{computer.name}</Text>
      )}
      {error && <Note tone="red">{error}</Note>}
      {confirm ? (
        <>
          <Note tone="label" style={{ marginTop: 8 }}>{`Remover ${computer.name}? Os modos dele também saem.`}</Note>
          <ButtonRow>
            <SecondaryButton title="Cancelar" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
            <DestructiveButton
              title="Remover"
              onPress={async () => {
                if (await run((s) => removeComputer(s, computer.id))) setConfirm(false);
              }}
              style={{ flex: 1 }}
            />
          </ButtonRow>
        </>
      ) : (
        <ButtonRow>
          <SecondaryButton
            title="Renomear"
            onPress={() => {
              setName(computer.name);
              setRenaming(true);
            }}
            style={{ flex: 1 }}
          />
          {!isSelf && <DestructiveButton title="Remover" onPress={() => setConfirm(true)} style={{ flex: 1 }} />}
        </ButtonRow>
      )}
    </Cell>
  );
}

function RegistryComputers({ view, header }: { view: AgentView; header: string }) {
  const { editSetup } = useStore();
  const [error, setError] = useState<string | null>(null);
  const setup = view.setup;
  if (!setup) {
    return (
      <Group header={header}>
        <Cell>
          <Note style={{ marginTop: 0 }}>{view.error ?? 'Lendo o cadastro do PC…'}</Note>
        </Cell>
      </Group>
    );
  }
  const add = async (kind: 'mac' | 'windows') => {
    setError(null);
    const result = await editSetup(view.agent.id, (s) => addComputer(s, kind));
    if (!result.ok) setError(result.message ?? 'Não foi possível salvar.');
  };
  return (
    <Group header={header} footer="Para onde os monitores da mesa podem ir. O Mac não precisa de launcher.">
      {setup.computers.map((c) => (
        <RegistryComputerCell key={c.id} view={view} computer={c} />
      ))}
      <Cell>
        <ChipRow>
          <Chip label="+ Mac" onPress={() => void add('mac')} />
          <Chip label="+ Windows" onPress={() => void add('windows')} />
        </ChipRow>
        {error && <Note tone="red">{error}</Note>}
      </Cell>
    </Group>
  );
}

/** Ajustes → Computadores e pareamento. */
export function ComputersScreen() {
  const openScanner = useOpenScanner();
  const { views } = useStore();

  return (
    <Screen>
      <Group footer="Para parear, abra o SwitchMonitor no computador e escaneie o QR code. Não precisa digitar nada.">
        <Cell>
          <PrimaryButton title="Parear com o PC" icon="qr-code-outline" onPress={openScanner} />
        </Cell>
      </Group>

      <Group header="Pareados">
        {views.length === 0 && (
          <Cell>
            <Note style={{ marginTop: 0 }}>Nenhum computador pareado ainda.</Note>
          </Cell>
        )}
        {views.map((v) => (
          <AgentCell key={v.agent.id} view={v} />
        ))}
      </Group>

      {views.map((v) => (
        <RegistryComputers key={v.agent.id} view={v} header={views.length > 1 ? `Cadastro de ${v.agent.name}` : 'Computadores do cadastro'} />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  statusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6, marginBottom: 12 },
  kindRow: { flexDirection: 'row', alignItems: 'center' },
  nameInput: { marginTop: 2, borderBottomWidth: 1, paddingVertical: 2, minHeight: 44 },
});
