import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { error as hapticError, success, tapLight } from '../feedback';
import { useModeSelection } from '../modeSelection';
import { modeSummary } from '../modes';
import { useStore, type AgentView } from '../store';
import { RADIUS, useTheme } from '../theme';
import type { Mode, Setup } from '../types';
import { PressableScale } from '../ui';

/**
 * Botão grande de um modo. Encolhe na hora ao tocar, mostra o progresso nele mesmo e termina com um visto
 * (vibração de sucesso) ou um x (vibração de erro); o detalhe da falha aparece logo abaixo da grade.
 * Segurar começa a seleção para editar ou excluir (ModeSelectionBar); com ela aberta, o toque só marca.
 */
export function ModeTile({ view, setup, mode, large }: { view: AgentView; setup: Setup; mode: Mode; large?: boolean }) {
  const t = useTheme();
  const { applying, applyMode, lastResult } = useStore();
  const { selection, start, toggle } = useModeSelection();
  const busy = applying?.agentLocalId === view.agent.id && applying.modeId === mode.id;
  const active = !!view.status?.activeModes.includes(mode.id);
  const selecting = selection !== null;
  const selected = selection?.agentId === view.agent.id && selection.ids.includes(mode.id);
  const disabled = !!applying || view.link !== 'online' || (selecting && selection.agentId !== view.agent.id);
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
  const border = selecting ? (selected ? t.colors.tint : 'transparent') : failed ? t.colors.red : active || justDone ? t.colors.green : 'transparent';
  const hold = () => {
    tapLight();
    start(view.agent.id, mode.id);
  };

  return (
    <PressableScale
      accessibilityLabel={selecting ? mode.name : `Aplicar o modo ${mode.name}`}
      accessibilityHint={active && !busy && !failed ? `Ativo agora. ${hint}` : hint}
      // O papel não muda na seleção: ela começa no meio de um toque, e na web trocar o papel recria o elemento.
      accessibilityState={{ disabled, busy, selected: selecting ? selected : active }}
      accessibilityActions={selecting ? undefined : [{ name: 'select', label: 'Editar ou excluir' }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'select' && hold()}
      disabled={disabled}
      // Sempre definido: o React Native só cancela o toque de quem segurou se ainda houver um onLongPress ao soltar. Sem isto, soltar
      // o dedo contaria como um toque e desmarcaria o modo.
      onLongPress={() => {
        if (!selecting) hold();
      }}
      onPress={() => {
        tapLight();
        if (selecting) toggle(mode.id);
        else applyMode(view.agent.id, mode.id);
      }}
      style={[styles.tile, { backgroundColor: t.colors.cellBg, borderColor: border, opacity: disabled && !busy ? 0.45 : 1 }]}
    >
      <View style={styles.top}>
        <Text style={[t.type.headline, styles.name, { color: t.colors.label }]}>{mode.name}</Text>
        {selecting ? (
          <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={selected ? t.colors.tint : t.colors.tertiary} />
        ) : busy ? (
          <ActivityIndicator size="small" color={t.colors.secondary} />
        ) : failed ? (
          <Ionicons name="close-circle" size={22} color={t.colors.red} />
        ) : justDone ? (
          <Ionicons name="checkmark-circle" size={22} color={t.colors.green} />
        ) : (
          <View style={[styles.led, { backgroundColor: active ? t.colors.green : t.colors.fill }]} />
        )}
      </View>
      {/* Altura fixa de 3 linhas: os botões da mesma fileira ficam iguais. */}
      <Text style={[t.type.caption, { color: failed ? t.colors.redText : t.colors.secondary }, !large && styles.hint]} numberOfLines={large ? undefined : 3}>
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
  hint: { minHeight: 54 },
  led: { width: 12, height: 12, borderRadius: 6, marginTop: 5 },
});
