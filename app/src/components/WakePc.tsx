import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { probeHealth } from '../api';
import { useStore } from '../store';
import type { Computer } from '../types';
import { loadWakeShortcutName, wakeShortcutUrl } from '../wakeShortcut';
import { Button, colors, Muted } from '../ui';

const POLL_MS = 3000;
const TIMEOUT_MS = 3 * 60 * 1000;

type Phase = 'idle' | 'waiting' | 'on' | 'timeout' | 'noshortcuts';

/**
 * "Ligar o PC": o Expo Go não manda Wake-on-LAN, então o botão abre um Atalho do iPhone (por nome) que manda o pacote.
 * Depois o app pergunta ao agente (GET /health, sem token) a cada 3 s, por até 3 min.
 */
export function WakePc({ computer }: { computer: Computer }) {
  const { refresh } = useStore();
  const [phase, setPhase] = useState<Phase>('idle');
  const run = useRef(0); // invalida a espera anterior ao desmontar ou apertar de novo

  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );

  const start = async () => {
    const id = ++run.current;
    const name = await loadWakeShortcutName();
    try {
      await Linking.openURL(wakeShortcutUrl(name));
    } catch {
      if (run.current === id) setPhase('noshortcuts');
      return;
    }
    setPhase('waiting');
    const deadline = Date.now() + TIMEOUT_MS;
    while (run.current === id && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (run.current !== id) return;
      const health = await probeHealth(computer.agentUrl, 2500);
      if (run.current !== id) return;
      if (health) {
        setPhase('on');
        refresh();
        return;
      }
    }
    if (run.current === id) setPhase('timeout');
  };

  return (
    <View style={{ marginTop: 6 }}>
      <Button title="Ligar o PC" disabled={phase === 'waiting'} onPress={start} />
      {phase === 'waiting' && <Muted>Ligando o PC… o app espera ele responder.</Muted>}
      {phase === 'on' && <Text style={[styles.result, { color: colors.ok }]}>O PC ligou.</Text>}
      {phase === 'timeout' && <Text style={[styles.result, { color: colors.danger }]}>O PC não respondeu em 3 min.</Text>}
      {phase === 'noshortcuts' && (
        <Text style={[styles.result, { color: colors.danger }]}>
          Não consegui abrir o app Atalhos. Crie o atalho "Ligar o PC" (veja docs/atalhos-iphone.md).
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  result: { fontSize: 13, marginTop: 10 },
});
