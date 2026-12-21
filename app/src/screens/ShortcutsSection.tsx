import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { probeHealth } from '../api';
import { shortcutInfo } from '../shortcuts';
import { useStore, type AgentView } from '../store';
import type { AgentHealth } from '../types';
import { Button, Card, colors, Field, Muted } from '../ui';
import { DEFAULT_WAKE_SHORTCUT, loadWakeShortcutName, saveWakeShortcutName } from '../wakeShortcut';

/** Uma linha com o rótulo, o valor e o botão "Copiar". */
function CopyRow({ label, value, copyKey, copied, onCopy }: { label: string; value: string; copyKey: string; copied: string | null; onCopy: (key: string, value: string) => void }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, marginRight: 10 }}>
        <Text style={styles.label}>{label}</Text>
        <Text selectable style={styles.value}>{value}</Text>
      </View>
      <Button title={copied === copyKey ? 'Copiado' : 'Copiar'} onPress={() => onCopy(copyKey, value)} style={styles.copy} />
    </View>
  );
}

function AgentShortcuts({ view }: { view: AgentView }) {
  const [health, setHealth] = useState<AgentHealth | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const url = view.agent.agentUrl;

  useEffect(() => {
    let alive = true;
    probeHealth(url, 2500).then((h) => alive && setHealth(h));
    return () => {
      alive = false;
    };
  }, [url]);

  // Some do estado quando o app sai da tela; o token não fica guardado em nenhum outro lugar.
  useEffect(() => () => setShowToken(false), []);

  const info = shortcutInfo(view.agent, view.setup, health);
  const copy = async (key: string, value: string) => {
    await Clipboard.setStringAsync(value);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
  };
  const row = (label: string, value: string, key: string) => (
    <CopyRow label={label} value={value} copyKey={key} copied={copied} onCopy={copy} />
  );

  return (
    <View>
      <Card>
        {row('Endereço do PC', info.host, 'host')}
        {row('IP atual', info.ip, 'ip')}
        {row('Porta', String(info.port), 'port')}
        {info.mac ? row('MAC (Wake-on-LAN)', info.mac, 'mac') : <Muted>MAC indisponível: o PC não respondeu agora.</Muted>}
      </Card>

      <Card>
        <Text style={styles.title}>Modos</Text>
        {info.modes.length === 0 ? (
          <Muted>O PC ainda não tem modos cadastrados.</Muted>
        ) : (
          info.modes.map((m) => (
            <View key={m.id}>
              {row(`${m.name} (${m.id})`, m.url, `mode:${m.id}`)}
            </View>
          ))
        )}
        {row('Desligar o PC', info.shutdownUrl, 'shutdown')}
      </Card>

      <Card>
        <Text style={styles.title}>Token</Text>
        {showToken ? (
          <>
            <Text selectable style={styles.value}>{view.agent.token}</Text>
            <View style={styles.tokenButtons}>
              <Button title={copied === 'token' ? 'Copiado' : 'Copiar'} onPress={() => copy('token', view.agent.token)} style={{ flex: 1 }} />
              <Button title="Ocultar" onPress={() => setShowToken(false)} style={{ flex: 1 }} />
            </View>
          </>
        ) : (
          <>
            <Text style={styles.value}>••••••••••••••••</Text>
            <View style={styles.tokenButtons}>
              <Button title="Mostrar o token" onPress={() => setShowToken(true)} style={{ flex: 1 }} />
              <Button title={copied === 'token' ? 'Copiado' : 'Copiar'} onPress={() => copy('token', view.agent.token)} style={{ flex: 1 }} />
            </View>
          </>
        )}
      </Card>
    </View>
  );
}

export function ShortcutsSection() {
  const { views } = useStore();
  const windows = views.filter((v) => !v.agent.kind || v.agent.kind === 'windows');
  const [wakeName, setWakeName] = useState(DEFAULT_WAKE_SHORTCUT);
  useEffect(() => {
    loadWakeShortcutName().then(setWakeName);
  }, []);
  return (
    <View>
      <Card>
        <Text style={styles.title}>Botão "Ligar o PC"</Text>
        <Field
          label="Nome do atalho no app Atalhos"
          value={wakeName}
          onChangeText={setWakeName}
          onEndEditing={() => saveWakeShortcutName(wakeName)}
          onBlur={() => saveWakeShortcutName(wakeName)}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Muted>O botão da tela inicial, quando o PC não responde, abre este atalho. Fica guardado só neste celular.</Muted>
      </Card>
      <Muted>Use estes dados nos Atalhos do iPhone e na caixa da sala. O token dá acesso ao PC: não compartilhe.</Muted>
      <View style={{ height: 12 }} />
      {windows.length === 0 && <Card><Muted>Pareie o PC Windows para ver os dados dos atalhos.</Muted></Card>}
      {windows.map((v) => (
        <AgentShortcuts key={v.agent.id} view={v} />
      ))}
      <Muted>Receitas passo a passo: docs/atalhos-iphone.md, no repositório do projeto.</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  label: { color: colors.muted, fontSize: 12, marginBottom: 2 },
  value: { color: colors.text, fontSize: 13 },
  copy: { paddingHorizontal: 14, minWidth: 84 },
  tokenButtons: { flexDirection: 'row', gap: 10, marginTop: 10 },
});
