import { useState } from 'react';
import { askText } from '../confirm';
import type { AjustesProps } from '../navigation';
import { kindIcon } from '../pickers';
import { useOpenScanner } from '../scanner';
import { addComputer } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { ComputerKind } from '../types';
import { Cell, Group, Note, Row, Screen } from '../ui';

/** Estado do pareamento em uma palavra. */
export function linkSummary(view: AgentView): { text: string; tone: 'green' | 'orange' | 'red' } {
  if (view.link === 'online') return { text: 'Conectado', tone: 'green' };
  if (view.link === 'checking' || view.link === 'searching') return { text: 'Procurando…', tone: 'orange' };
  return { text: view.link === 'outdated' ? 'Desatualizado' : 'Sem resposta', tone: 'red' };
}

/** Um PC pareado e os computadores para onde ele manda os monitores: cada um numa linha só, que abre a tela dele. */
function AgentComputers({ view, showName, onOpen }: { view: AgentView; showName: boolean; onOpen: (computerId: string | null) => void }) {
  const t = useTheme();
  const { editSetup } = useStore();
  const [error, setError] = useState<string | null>(null);
  const { agent, setup } = view;
  const link = linkSummary(view);
  const self = setup?.computers.find((c) => c.id === agent.agentId);
  const others = setup?.computers.filter((c) => c.id !== agent.agentId) ?? [];

  const add = async (kind: ComputerKind) => {
    const name = await askText({
      title: kind === 'mac' ? 'Adicionar Mac' : 'Adicionar Windows',
      message: 'Um computador ligado aos mesmos monitores. Que nome ele tem?',
      action: 'Adicionar',
      initial: kind === 'mac' ? 'Mac' : 'Windows',
    });
    if (name === null) return;
    setError(null);
    const result = await editSetup(agent.id, (s) => addComputer(s, kind, name));
    if (!result.ok) setError(result.message ?? 'Não foi possível salvar.');
  };

  return (
    <>
      <Group header={showName ? agent.name : undefined}>
        <Row
          icon={kindIcon(agent.kind)}
          title={self?.name ?? agent.name}
          subtitle="Troca os monitores"
          value={link.text}
          valueTone={link.tone}
          onPress={() => onOpen(null)}
        />
        {others.map((c) => (
          <Row key={c.id} icon={kindIcon(c.kind)} iconColor={t.colors.gray} title={c.name} subtitle="Recebe os monitores" onPress={() => onOpen(c.id)} />
        ))}
      </Group>
      {setup && (
        <Group header="Adicionar" footer={error ? undefined : 'Só para outro computador ligado nos mesmos monitores. Ele não precisa do SwitchMonitor.'}>
          <Row icon="add" title="Mac" onPress={() => void add('mac')} accessory="none" />
          <Row icon="add" title="Windows" onPress={() => void add('windows')} accessory="none" />
          {error && (
            <Cell>
              <Note tone="red" style={{ marginTop: 0 }}>
                {error}
              </Note>
            </Cell>
          )}
        </Group>
      )}
    </>
  );
}

/** Ajustes → Computadores. */
export function ComputersScreen({ navigation }: AjustesProps<'Computadores'>) {
  const openScanner = useOpenScanner();
  const { views } = useStore();
  return (
    <Screen>
      {views.map((v) => (
        <AgentComputers
          key={v.agent.id}
          view={v}
          showName={views.length > 1}
          onOpen={(computerId) => navigation.navigate('Computador', { agentId: v.agent.id, computerId })}
        />
      ))}
      <Group header="Pareamento" footer="No PC, clique no ícone do SwitchMonitor, perto do relógio, e escolha &quot;Parear celular&quot;.">
        <Row icon="qr-code-outline" title={views.length > 0 ? 'Escanear outro QR code' : 'Parear com o PC'} onPress={openScanner} accessory="none" />
      </Group>
    </Screen>
  );
}
