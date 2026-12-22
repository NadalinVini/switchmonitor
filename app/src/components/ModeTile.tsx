import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { error as hapticError, success, tapLight } from '../feedback';
import { modeSummary } from '../modes';
import { useStore, type AgentView } from '../store';
import { RADIUS, useTheme } from '../theme';
import type { Mode, Setup } from '../types';
import { PressableScale } from '../ui';

/**
 * Botão grande de um modo. Encolhe na hora ao tocar, mostra o progresso nele mesmo e termina com um visto
 * (vibração de sucesso) ou um x (vibração de erro); o detalhe da falha aparece logo abaixo da grade.
 */
export function ModeTile({ view, setup, mode, large }: { view: AgentView; setup: Setup; mode: Mode; large?: boolean }) {
  const t = useTheme();
  const { applying, applyMode, lastResult } = useStore();
  const busy = applying?.agentLocalId === view.agent.id && applying.modeId === mode.id;
  const active = !!view.status?.activeModes.includes(mode.id);
  const disabled = !!applying || view.link !== 'online';
  const result = lastResult?.agentLocalId === view.agent.id && lastResult.result.modeId === mode.id ? lastResult.result : null;
  const [justDone, setJustDone] = useState(false);
  const wasBusy = useRef(false);

  useEffect(() => {
    if (busy) {
      wasBusy.current = true;
      setJustDone(false);
      return;
    }
    if (!wasBusy.current) return;
    wasBusy.current = false;
    if (!result) return; // sem resposta: aviso neutro, sem vibração
    if (result.ok) {
      success();
      setJustDone(true);
      const timer = setTimeout(() => setJustDone(false), 2500);
      return () => clearTimeout(timer);
    }
    hapticError();
  }, [busy, result]);

  const failed = !!result && !result.ok && !busy;
  // "Ativo" é a borda e o ponto verdes; o texto continua dizendo o que o modo faz.
  const hint = busy ? 'Aplicando…' : failed ? 'Não deu tudo certo' : modeSummary(mode, setup);
  const border = failed ? t.colors.red : active || justDone ? t.colors.green : 'transparent';

  return (
    <PressableScale
      accessibilityLabel={`Aplicar o modo ${mode.name}`}
      accessibilityHint={active && !busy && !failed ? `Ativo agora. ${hint}` : hint}
      accessibilityState={{ disabled, busy, selected: active }}
      disabled={disabled}
      onPress={() => {
        tapLight();
        applyMode(view.agent.id, mode.id);
      }}
      style={[styles.tile, { backgroundColor: t.colors.cellBg, borderColor: border, opacity: disabled && !busy ? 0.45 : 1 }]}
    >
      <View style={styles.top}>
        <Text style={[t.type.headline, styles.name, { color: t.colors.label }]}>{mode.name}</Text>
        {busy ? (
          <ActivityIndicator size="small" color={t.colors.secondary} />
        ) : failed ? (
          <Ionicons name="close-circle" size={22} color={t.colors.red} />
        ) : justDone ? (
          <Ionicons name="checkmark-circle" size={22} color={t.colors.green} />
        ) : (
          <View style={[styles.led, { backgroundColor: active ? t.colors.green : t.colors.fill }]} />
        )}
      </View>
      <Text style={[t.type.caption, { color: failed ? t.colors.redText : t.colors.secondary }]} numberOfLines={large ? undefined : 2}>
        {hint}
      </Text>
      {!!mode.hotkey && (
        <Text style={[t.type.caption, { color: t.colors.secondary, marginTop: 4 }]} numberOfLines={large ? undefined : 1}>
          {mode.hotkey}
        </Text>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, minHeight: 96, borderRadius: RADIUS.large, borderCurve: 'continuous', borderWidth: 2, padding: 14 },
  top: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 6 },
  name: { flex: 1, marginRight: 8 },
  led: { width: 12, height: 12, borderRadius: 6, marginTop: 5 },
});
