import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { probeHealth } from '../api';
import { bridgeConfigured, bridgeWake, loadBridge, loadPcMac } from '../macBridge';
import { useStore } from '../store';
import type { Computer } from '../types';
import { loadWakeShortcutName, wakeShortcutUrl } from '../wakeShortcut';
import { Button, colors, Muted } from '../ui';

const POLL_MS = 3000;
const TIMEOUT_MS = 3 * 60 * 1000;

type Phase = 'idle' | 'sending' | 'waiting' | 'on' | 'timeout' | 'noshortcuts' | 'bridgeError';

/**
 * "Ligar o PC": o Expo Go não manda Wake-on-LAN. Com a ponte no Mac configurada, o app pede a ela (POST /wol)
 * com o último MAC do PC que viu; sem a ponte, abre um Atalho do iPhone (por nome) que manda o pacote.
 * Depois o app pergunta ao agente (GET /health, sem token) a cada 3 s, por até 3 min.
 */
export function WakePc({ computer }: { computer: Computer }) {
  const { refresh } = useStore();
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const run = useRef(0); // invalida a espera anterior ao desmontar ou apertar de novo

  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );

  const start = async () => {
    const id = ++run.current;
    const bridge = await loadBridge();
    if (bridgeConfigured(bridge)) {
      setPhase('sending');
      const mac = await loadPcMac(computer.id);
      const res = await bridgeWake(bridge, mac);
      if (run.current !== id) return;
      if (!res.ok) {
        setError(res.error ?? 'A ponte no Mac falhou.');
        setPhase('bridgeError');
        return;
      }
    } else {
      const name = await loadWakeShortcutName();
      try {
        await Linking.openURL(wakeShortcutUrl(name));
      } catch {
        if (run.current === id) setPhase('noshortcuts');
        return;
      }
    }
    if (run.current !== id) return;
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

  const busy = phase === 'sending' || phase === 'waiting';
  return (
    <View style={{ marginTop: 6 }}>
      <Button title="Ligar o PC" disabled={busy} onPress={start} />
      {phase === 'sending' && <Muted>Pedindo à ponte no Mac para ligar o PC…</Muted>}
      {phase === 'waiting' && <Muted>Ligando o PC… o app espera ele responder.</Muted>}
      {phase === 'on' && <Text style={[styles.result, { color: colors.ok }]}>O PC ligou.</Text>}
      {phase === 'timeout' && <Text style={[styles.result, { color: colors.danger }]}>O PC não respondeu em 3 min.</Text>}
      {phase === 'bridgeError' && <Text style={[styles.result, { color: colors.danger }]}>{error}</Text>}
      {phase === 'noshortcuts' && (
        <Text style={[styles.result, { color: colors.danger }]}>
          Não consegui abrir o app Atalhos. Configure a ponte no Mac (Configurações &gt; Atalhos) ou crie o atalho "Ligar o PC" (veja docs/atalhos-iphone.md).
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  result: { fontSize: 13, marginTop: 10 },
});
