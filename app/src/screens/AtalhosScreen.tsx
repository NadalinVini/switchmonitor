import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { agent } from '../api';
import { useDemo } from '../demo/demo';
import { OnlyForReal } from '../demo/DemoBanner';
import type { AjustesProps } from '../navigation';
import { shortcutInfo } from '../shortcuts';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { AgentInfo } from '../types';
import { ButtonRow, Cell, Disclosure, Field, Group, Note, Row, Screen, SecondaryButton, useAccordion } from '../ui';
import { DEFAULT_WAKE_SHORTCUT, loadWakeShortcutName, saveWakeShortcutName } from '../wakeShortcut';

/** Uma linha com o rótulo, o valor e o botão "Copiar". */
function CopyRow({
  label,
  value,
  copyKey,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copyKey: string;
  copied: string | null;
  onCopy: (key: string, value: string) => void;
}) {
  const t = useTheme();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, marginRight: 12 }}>
        <Text style={[t.type.caption, { color: t.colors.secondary }]}>{label}</Text>
        <Text selectable style={[t.type.footnote, { color: t.colors.label }]}>
          {value}
        </Text>
      </View>
      <SecondaryButton title={copied === copyKey ? 'Copiado' : 'Copiar'} onPress={() => onCopy(copyKey, value)} style={styles.copy} />
    </View>
  );
}

function AgentShortcuts({ view, showName }: { view: AgentView; showName: boolean }) {
  const t = useTheme();
  const [pcInfo, setPcInfo] = useState<AgentInfo | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const pc = view.agent;
  const { open, toggle } = useAccordion();
  const k = (name: string) => `${view.agent.id}:${name}`;

  useEffect(() => {
    let alive = true;
    agent.info(pc).then(
      (i) => alive && setPcInfo(i),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [pc]);

  // Some do estado quando o app sai da tela; o token não fica guardado em nenhum outro lugar.
  useEffect(() => () => setShowToken(false), []);

  const info = shortcutInfo(view.agent, view.setup, pcInfo);
  const copy = async (key: string, value: string) => {
    await Clipboard.setStringAsync(value);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
  };
  const row = (label: string, value: string, key: string) => (
    <Cell key={key}>
      <CopyRow label={label} value={value} copyKey={key} copied={copied} onCopy={copy} />
    </Cell>
  );

  return (
    <>
      <Group header={showName ? view.agent.name : 'PC'}>
        <Disclosure title="Endereços do PC" value={info.host} open={open === k('pc')} onToggle={() => toggle(k('pc'))}>
          {row('Endereço do PC', info.host, 'host')}
          {row('IP atual', info.ip, 'ip')}
          {row('Porta', String(info.port), 'port')}
          {info.mac ? (
            row('Endereço da placa de rede (MAC)', info.mac, 'mac')
          ) : (
            <Cell>
              <Note style={{ marginTop: 0 }}>Endereço da placa de rede indisponível: o PC não respondeu agora.</Note>
            </Cell>
          )}
        </Disclosure>
        <Disclosure title="Endereços dos modos" value={String(info.modes.length + 1)} open={open === k('modes')} onToggle={() => toggle(k('modes'))}>
          {info.modes.length === 0 && (
            <Cell>
              <Note style={{ marginTop: 0 }}>O PC ainda não tem modos cadastrados.</Note>
            </Cell>
          )}
          {info.modes.map((m) => row(`${m.name} (${m.id})`, m.url, `mode:${m.id}`))}
          {row('Desligar o PC', info.shutdownUrl, 'shutdown')}
        </Disclosure>
        <Disclosure title="Token" value={showToken ? 'Visível' : 'Oculto'} open={open === k('token')} onToggle={() => toggle(k('token'))}>
          <Cell>
            <Text selectable={showToken} style={[t.type.footnote, { color: t.colors.label }]}>
              {showToken ? view.agent.token : '••••••••••••••••'}
            </Text>
            <ButtonRow>
              {showToken ? (
                <SecondaryButton title="Ocultar" onPress={() => setShowToken(false)} style={{ flex: 1 }} />
              ) : (
                <SecondaryButton title="Mostrar o token" onPress={() => setShowToken(true)} style={{ flex: 1 }} />
              )}
              <SecondaryButton title={copied === 'token' ? 'Copiado' : 'Copiar'} onPress={() => copy('token', view.agent.token)} style={{ flex: 1 }} />
            </ButtonRow>
          </Cell>
        </Disclosure>
      </Group>
    </>
  );
}

/** Ajustes → Atalhos do iPhone: o atalho de ligar o PC e os dados para os Atalhos e a caixa da sala. */
export function AtalhosScreen({ navigation }: AjustesProps<'Atalhos'>) {
  return useDemo().open ? (
    <Screen>
      <OnlyForReal>Com o PC de verdade, aqui ficam os endereços do PC, o token e a URL pronta de cada modo, para usar o PC pela Siri, por um widget ou por um adesivo NFC.</OnlyForReal>
    </Screen>
  ) : (
    <Atalhos onHelp={(id) => navigation.navigate('Ajuda', { id })} />
  );
}

function Atalhos({ onHelp }: { onHelp: (id: string) => void }) {
  const { views } = useStore();
  const windows = views.filter((v) => !v.agent.kind || v.agent.kind === 'windows');
  const [wakeName, setWakeName] = useState(DEFAULT_WAKE_SHORTCUT);
  const { open, toggle } = useAccordion();
  useEffect(() => {
    loadWakeShortcutName().then(setWakeName);
  }, []);
  return (
    <Screen>
      <Group
        header='Botão "Ligar o PC"'
        footer="Sem a ponte no Mac, o botão da tela Telas, quando o PC não responde, abre este atalho. Fica guardado só neste celular."
      >
        <Disclosure title="Nome no app Atalhos" value={wakeName} open={open === 'wake'} onToggle={() => toggle('wake')}>
          <Cell>
            <Field
              label="Nome do atalho no app Atalhos"
              value={wakeName}
              onChangeText={setWakeName}
              onEndEditing={() => saveWakeShortcutName(wakeName)}
              onBlur={() => saveWakeShortcutName(wakeName)}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Cell>
        </Disclosure>
      </Group>
      <Note style={{ marginHorizontal: 16, marginBottom: 16, marginTop: 0 }}>
        Use estes dados no app Atalhos. O token dá acesso ao PC: não compartilhe.
      </Note>
      {windows.length === 0 && (
        <Group>
          <Cell>
            <Note style={{ marginTop: 0 }}>Pareie o PC Windows para ver os dados dos atalhos.</Note>
          </Cell>
        </Group>
      )}
      {windows.map((v) => (
        <AgentShortcuts key={v.agent.id} view={v} showName={windows.length > 1} />
      ))}
      <Group header="Passo a passo">
        <Row icon="help-circle-outline" title="Criar o atalho que liga o PC" onPress={() => onHelp('atalho-ligar')} />
        <Row icon="help-circle-outline" title="Usar a Siri, um widget ou um adesivo NFC" onPress={() => onHelp('atalhos')} />
      </Group>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  copy: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 6, minWidth: 92 },
});
