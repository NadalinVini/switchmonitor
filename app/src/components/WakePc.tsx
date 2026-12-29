import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { isDemo } from '../demo/montar';
import { demoPc } from '../demo/pc';
import { identify } from '../identity';
import { bridgeConfigured, bridgeWake, loadBridge, loadPcMac } from '../macBridge';
import { navigationRef } from '../navigation';
import { useStore } from '../store';
import type { Computer } from '../types';
import { loadLastWakeMs, loadWakeShortcutName, saveLastWakeMs, wakeConfigured, wakeShortcutUrl } from '../wakeShortcut';
import { error as hapticError, success } from '../feedback';
import { useTheme } from '../theme';
import { PrimaryButton, ProgressBar, SecondaryButton } from '../ui';

const POLL_MS = 3000;
const TICK_MS = 500;
/** Folga, depois do boot medido, para o SwitchMonitor subir. */
const MARGIN_MS = 20 * 1000;
/** Estimativa quando ainda não há medição. */
const DEFAULT_ESTIMATE_MS = 120 * 1000;
const MIN_TIMEOUT_MS = 180 * 1000;
/** Na demonstração o PC de mentira liga em poucos segundos. */
const DEMO_ESTIMATE_MS = 7 * 1000;

type Phase = 'idle' | 'sending' | 'waiting' | 'on' | 'timeout' | 'noshortcuts' | 'bridgeError';

/**
 * "Ligar o PC": o Expo Go não manda Wake-on-LAN. Com a ponte no Mac configurada, o app pede a ela (POST /wol)
 * com o último MAC do PC que viu; sem a ponte, abre um Atalho do iPhone (por nome) que manda o pacote.
 * Depois o app pergunta se é o PC que responde (identity.ts) a cada 3 s e mostra uma barra de progresso:
 * a estimativa é o último tempo medido + 20 s (ou 120 s sem medição); o limite é o maior entre 3 min e 2x a estimativa.
 */
export function WakePc({ computer }: { computer: Computer }) {
  const t = useTheme();
  const { refresh } = useStore();
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [estimateMs, setEstimateMs] = useState(DEFAULT_ESTIMATE_MS);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [tookMs, setTookMs] = useState(0);
  // Sem sinal de que foi configurado, a tela explica como. null = ainda lendo.
  const [configured, setConfigured] = useState<boolean | null>(null);
  const run = useRef(0); // invalida a espera anterior ao desmontar ou apertar de novo

  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );

  // Relê ao voltar de Ajustes, onde se configuram a ponte e o atalho.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      if (isDemo(computer)) setConfigured(true);
      else void wakeConfigured().then((ok) => alive && setConfigured(ok));
      return () => {
        alive = false;
      };
    }, [computer]),
  );
  const showHow = () => navigationRef.navigate('AjustesTab', { screen: 'Ajuda', params: { id: 'ligar-o-pc' }, initial: false });

  const start = async () => {
    const id = ++run.current;
    const t0 = Date.now();
    const demo = isDemo(computer);
    const last = demo ? null : await loadLastWakeMs();
    const estimate = demo ? DEMO_ESTIMATE_MS : last ? last + MARGIN_MS : DEFAULT_ESTIMATE_MS;
    setEstimateMs(estimate);
    setElapsedMs(0);
    const bridge = demo ? null : await loadBridge();
    if (demo) {
      demoPc()?.powerOn();
    } else if (bridge && bridgeConfigured(bridge)) {
      setPhase('sending');
      const mac = await loadPcMac(computer.id);
      const res = await bridgeWake(bridge, mac);
      if (run.current !== id) return;
      if (!res.ok) {
        setError(res.error ?? 'A ponte no Mac falhou.');
        setPhase('bridgeError');
        hapticError();
        return;
      }
    } else {
      const name = await loadWakeShortcutName();
      try {
        await Linking.openURL(wakeShortcutUrl(name));
      } catch {
        if (run.current === id) {
          setPhase('noshortcuts');
          hapticError();
        }
        return;
      }
    }
    if (run.current !== id) return;
    setPhase('waiting');
    const timeoutMs = Math.max(MIN_TIMEOUT_MS, 2 * estimate);
    const deadline = t0 + timeoutMs;
    const ticker = setInterval(() => {
      if (run.current === id) setElapsedMs(Date.now() - t0);
    }, TICK_MS);
    try {
      while (run.current === id && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        if (run.current !== id) return;
        const who = await identify(computer, 2500);
        if (run.current !== id) return;
        if (who?.kind === 'ok' || who?.kind === 'outdated') {
          const took = Date.now() - t0;
          setTookMs(took);
          setPhase('on');
          success();
          if (!demo) void saveLastWakeMs(took);
          setConfigured(true);
          refresh();
          return;
        }
      }
      if (run.current === id) {
        setPhase('timeout');
        hapticError();
      }
    } finally {
      clearInterval(ticker);
    }
  };

  const busy = phase === 'sending' || phase === 'waiting';
  const overdue = elapsedMs > estimateMs;
  const progress = phase === 'on' ? 1 : Math.min(0.95, elapsedMs / estimateMs);
  const remainingS = Math.max(1, Math.ceil((estimateMs - elapsedMs) / 1000));
  const note = [t.type.footnote, styles.result, { color: t.colors.secondary }];
  const bad = [t.type.footnote, styles.result, { color: t.colors.redText }];
  return (
    <View>
      <PrimaryButton title="Ligar o PC" icon="power" loading={phase === 'sending'} disabled={busy} onPress={start} />
      {phase === 'sending' && <Text style={note}>Pedindo à ponte no Mac para ligar o PC…</Text>}
      {(phase === 'waiting' || phase === 'on') && <ProgressBar value={progress} tone={phase === 'on' ? 'green' : 'tint'} />}
      {phase === 'waiting' && <Text style={note}>{overdue ? 'Está demorando mais que o normal…' : `Ligando o PC… cerca de ${remainingS} s`}</Text>}
      {phase === 'on' && <Text style={[t.type.footnote, styles.result, { color: t.colors.greenText }]}>{`O PC ligou em ${Math.round(tookMs / 1000)} s.`}</Text>}
      {phase === 'timeout' && <Text style={bad}>O PC não respondeu. Se ele não ligou, veja o que falta configurar.</Text>}
      {phase === 'bridgeError' && <Text style={bad}>{error}</Text>}
      {phase === 'noshortcuts' && (
        <Text style={bad}>
          Não consegui abrir o app Atalhos. Veja como configurar o atalho ou a ponte no Mac.
        </Text>
      )}
      {configured === false && phase === 'idle' && <Text style={note}>Para ligar o PC daqui, configure uma vez. Um Mac sempre ligado ou um atalho do iPhone manda o sinal.</Text>}
      {((configured === false && phase !== 'on') || phase === 'timeout' || phase === 'noshortcuts' || phase === 'bridgeError') && (
        <SecondaryButton title="Ver como configurar" onPress={showHow} style={{ marginTop: 10 }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  result: { marginTop: 8 },
});
