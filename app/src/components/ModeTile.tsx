import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { error as hapticError, success, tapLight } from '../feedback';
import { modeSummary } from '../modes';
import { abreJogo, ligaTv, miniatura } from '../painel';
import { useStore, type AgentView } from '../store';
import { RADIUS, useTheme } from '../theme';
import type { Mode, ModeRunResult, Setup } from '../types';
import { PressableScale } from '../ui';
import { modeIcon } from './ModeFacts';
import { Miniatura } from './Monitores';

/**
 * Botão de um modo: em cima, como a mesa fica; embaixo, o nome e o que ele muda. Um toque aplica: encolhe na hora, mostra o progresso
 * nele mesmo e termina com um visto ou em vermelho. Em vermelho, o toque abre o que falhou. Segurar abre os detalhes.
 */
export function ModeTile({ view, setup, mode, linhas, desligado, onDetalhes, onFalha }: { view: AgentView; setup: Setup; mode: Mode; /** Linhas de descrição; undefined (texto grande) = o nome e a descrição inteiros. */ linhas: number | undefined; desligado: boolean; onDetalhes: () => void; onFalha: (falha: ModeRunResult) => void }) {
  const t = useTheme();
  const { applying, applyMode, lastResult } = useStore();
  const busy = applying?.agentLocalId === view.agent.id && applying.modeId === mode.id;
  const active = !!view.status?.activeModes.includes(mode.id);
  const disabled = desligado || !!applying;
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
  const on = !failed && !busy && (active || justDone);
  const summary = modeSummary(mode, setup);
  const hint = busy ? 'Aplicando…' : failed ? 'Não deu tudo certo. Toque para ver.' : summary;
  const telas = miniatura(mode, setup, view.agent.agentId);
  const tv = ligaTv(mode);
  const jogo = abreJogo(mode);

  return (
    <PressableScale
      fill
      accessibilityLabel={failed ? mode.name : `Aplicar o modo ${mode.name}`}
      accessibilityHint={active && !busy && !failed ? `Em uso. ${hint}` : hint}
      accessibilityState={{ disabled, busy, selected: active }}
      accessibilityActions={[{ name: 'details', label: 'Ver, editar ou excluir' }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'details' && onDetalhes()}
      disabled={disabled}
      onLongPress={() => {
        tapLight();
        onDetalhes();
      }}
      onPress={() => {
        tapLight();
        if (failed && result) onFalha(result);
        else void applyMode(view.agent.id, mode.id);
      }}
      style={[styles.tile, { backgroundColor: t.colors.cellBg, borderColor: failed ? t.colors.red : on ? t.colors.green : 'transparent', opacity: disabled && !busy ? 0.45 : 1 }]}
    >
      <View style={styles.top}>
        <View style={styles.icons}>
          {telas && <Miniatura telas={telas} />}
          {tv && <Ionicons name="tv" size={19} color={t.colors.secondary} />}
          {jogo && (telas?.length ?? 0) < 4 && <Ionicons name="game-controller" size={19} color={t.colors.secondary} />}
          {!telas && !tv && !jogo && <Ionicons name={modeIcon(mode)} size={19} color={t.colors.secondary} />}
        </View>
        {busy ? (
          <ActivityIndicator size="small" color={t.colors.secondary} />
        ) : failed ? (
          <Ionicons name="alert-circle" size={21} color={t.colors.red} />
        ) : on ? (
          <Ionicons name="checkmark-circle" size={21} color={t.colors.green} />
        ) : null}
      </View>
      <View>
        <Text numberOfLines={linhas && 1} style={[t.type.headline, { color: t.colors.label }]}>
          {mode.name}
        </Text>
        <Text numberOfLines={linhas} style={[t.type.caption, styles.hint, { color: failed ? t.colors.redText : t.colors.secondary }]}>
          {hint}
        </Text>
      </View>
    </PressableScale>
  );
}

/** O último lugar, quando não cabem todos: abre a lista completa. Se o modo em uso está lá dentro, o botão diz qual é. */
export function MaisModos({ view, modos, linhas, desligado, onPress }: { view: AgentView; modos: Mode[]; linhas: number | undefined; desligado: boolean; onPress: () => void }) {
  const t = useTheme();
  const { applying } = useStore();
  const aplicando = modos.find((m) => applying?.agentLocalId === view.agent.id && applying.modeId === m.id);
  const emUso = modos.find((m) => view.status?.activeModes.includes(m.id));
  const hint = aplicando ? `Aplicando ${aplicando.name}…` : emUso ? `Em uso: ${emUso.name}` : modos.map((m) => m.name).join(', ');
  return (
    <PressableScale
      fill
      accessibilityLabel={`Mais ${modos.length} modos`}
      accessibilityHint={hint}
      disabled={desligado}
      onPress={() => {
        tapLight();
        onPress();
      }}
      style={[styles.tile, { backgroundColor: t.colors.fill, borderColor: emUso && !applying ? t.colors.green : 'transparent', opacity: desligado ? 0.45 : 1 }]}
    >
      <View style={styles.top}>
        <Ionicons name="ellipsis-horizontal" size={22} color={t.colors.secondary} />
        {aplicando && <ActivityIndicator size="small" color={t.colors.secondary} />}
      </View>
      <View>
        <Text numberOfLines={1} style={[t.type.headline, { color: t.colors.label }]}>{`Mais ${modos.length}`}</Text>
        <Text numberOfLines={linhas} style={[t.type.caption, styles.hint, { color: t.colors.secondary }]}>
          {hint}
        </Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  // As alturas daqui são as de alturaDoModo, em painel.ts.
  tile: { justifyContent: 'space-between', gap: 4, borderRadius: RADIUS.large, borderCurve: 'continuous', borderWidth: 2, paddingHorizontal: 12, paddingVertical: 8 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 21 },
  icons: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  hint: { lineHeight: 17, marginTop: 1 },
});
