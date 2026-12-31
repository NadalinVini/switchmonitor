import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { isDemo } from '../demo/montar';
import { demoPc } from '../demo/pc';
import { identify } from '../identity';
import { bridgeConfigured, bridgeWake, loadBridge, loadPcMac } from '../macBridge';
import { navigationRef } from '../navigation';
import { useStore } from '../store';
import type { Computer } from '../types';
import { loadLastWakeMs, loadWakeShortcutName, saveLastWakeMs, wakeConfigured, wakeShortcutUrl } from '../wakeShortcut';
import { error as hapticError, success, tapLight } from '../feedback';
import { useTheme } from '../theme';
import { Note, PressableScale, SecondaryButton } from '../ui';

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
 * Depois o app pergunta se é o PC que responde (identity.ts) a cada 3 s e o anel em volta do botão mostra o progresso:
 * a estimativa é o último tempo medido + 20 s (ou 120 s sem medição); o limite é o maior entre 3 min e 2x a estimativa.
 */
export function WakePc({ computer, children }: { computer: Computer; /** Texto fixo embaixo, enquanto nada está em andamento. */ children?: ReactNode }) {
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
  const cor = phase === 'on' ? t.colors.green : t.colors.tint;
  const bad = phase === 'timeout' || phase === 'bridgeError' || phase === 'noshortcuts';
  const comoFazer = (configured === false && phase === 'idle') || bad;
  const texto =
    phase === 'sending' ? 'Pedindo à ponte no Mac…'
    : phase === 'waiting' ? (overdue ? 'Está demorando mais que o normal…' : `Cerca de ${remainingS} s`)
    : phase === 'on' ? `Ligou em ${Math.round(tookMs / 1000)} s`
    : phase === 'timeout' ? 'O PC não respondeu. Se ele não ligou, veja o que falta configurar.'
    : phase === 'bridgeError' ? error
    : phase === 'noshortcuts' ? 'Não consegui abrir o app Atalhos. Veja como configurar o atalho ou a ponte no Mac.'
    : configured === false ? 'Configure uma vez. Um Mac sempre ligado ou um atalho do iPhone manda o sinal.'
    : 'Se ele estiver desligado, ligue por aqui.';
  return (
    <View style={styles.tudo}>
      <PressableScale
        accessibilityLabel="Ligar o PC"
        accessibilityHint={texto}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy || phase === 'on'}
        onPress={() => {
          tapLight();
          void start();
        }}
        style={styles.botao}
      >
        <View style={styles.anel}>
          <Svg width={LADO} height={LADO} style={styles.giro}>
            <Circle cx={LADO / 2} cy={LADO / 2} r={RAIO} stroke={t.colors.fill} strokeWidth={6} fill="none" />
            {(phase === 'waiting' || phase === 'on') && (
              <Circle cx={LADO / 2} cy={LADO / 2} r={RAIO} stroke={cor} strokeWidth={6} strokeLinecap="round" fill="none" strokeDasharray={`${VOLTA} ${VOLTA}`} strokeDashoffset={VOLTA * (1 - Math.max(0.02, progress))} />
            )}
          </Svg>
          <View style={[styles.miolo, { backgroundColor: cor }]}>
            {phase === 'sending' ? <ActivityIndicator color={t.colors.onTint} /> : <Ionicons name={phase === 'on' ? 'checkmark' : 'power'} size={40} color={t.colors.onTint} />}
          </View>
        </View>
        <Text style={[t.type.title, styles.meio, { color: t.colors.label }]}>{phase === 'waiting' ? 'Ligando o PC…' : phase === 'on' ? 'O PC ligou' : 'Ligar o PC'}</Text>
      </PressableScale>
      <Text accessibilityLiveRegion="polite" style={[t.type.footnote, styles.meio, { color: bad ? t.colors.redText : t.colors.secondary }]}>
        {texto}
      </Text>
      {comoFazer && <SecondaryButton title="Ver como configurar" onPress={showHow} style={{ marginTop: 8 }} />}
      {!comoFazer && !!children && <Note style={[t.type.caption, styles.meio, { marginTop: 10 }]}>{children}</Note>}
    </View>
  );
}

const LADO = 116;
const RAIO = LADO / 2 - 5;
const VOLTA = 2 * Math.PI * RAIO;

const styles = StyleSheet.create({
  tudo: { alignItems: 'center', gap: 4, maxWidth: 300 },
  botao: { alignItems: 'center', gap: 12 },
  anel: { width: LADO, height: LADO, alignItems: 'center', justifyContent: 'center' },
  giro: { position: 'absolute', transform: [{ rotate: '-90deg' }] },
  miolo: { width: LADO - 26, height: LADO - 26, borderRadius: LADO / 2, alignItems: 'center', justifyContent: 'center' },
  meio: { textAlign: 'center' },
});
