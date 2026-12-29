import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useContext, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { confirmDestructive } from '../confirm';
import { error as hapticError, success, tapLight, warning } from '../feedback';
import { useModeSelection } from '../modeSelection';
import { navigationRef } from '../navigation';
import { addModes, removeModes, takeModes, type ModeToAdd } from '../setupEdits';
import { useStore } from '../store';
import { RADIUS, useTheme } from '../theme';
import type { Mode } from '../types';
import { DestructiveButton, ExtraBottomContext, SecondaryButton } from '../ui';

const UNDO_MS = 8000;
/** Espaço que a barra da seleção cobre: a tela rola até o último modo aparecer acima dela. */
export const SELECTION_BAR_SPACE = 130;

const count = (n: number) => (n === 1 ? '1 modo' : `${n} modos`);
const quoted = (modes: Mode[]) => {
  const names = modes.map((m) => `"${m.name}"`);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
};

/** Confirma e exclui modos numa gravação só. Devolve o que foi tirado, para desfazer; null = cancelou ou falhou. */
function useDeleteModes() {
  const { editSetup } = useStore();
  return async (agentId: string, modes: Mode[]): Promise<{ removed: ModeToAdd[] | null; error: string | null }> => {
    const yes = await confirmDestructive({
      title: modes.length === 1 ? `Excluir o modo ${quoted(modes)}?` : `Excluir ${count(modes.length)}?`,
      message: `${modes.length === 1 ? '' : `${quoted(modes)}. `}Teclas de atalho, Atalhos do iPhone e botões da caixa que usam ${modes.length === 1 ? 'esse modo' : 'esses modos'} deixam de funcionar.`,
      action: 'Excluir',
    });
    if (!yes) return { removed: null, error: null };
    const ids = modes.map((m) => m.id);
    let removed: ModeToAdd[] = [];
    const r = await editSetup(agentId, (s) => {
      removed = takeModes(s, ids);
      return removeModes(s, ids);
    });
    return r.ok ? { removed, error: null } : { removed: null, error: r.message ?? 'Não foi possível excluir.' };
  };
}

/** Embaixo da aba Telas: as ações da seleção e, depois de excluir, o "Desfazer". */
export function ModeSelectionBar() {
  const t = useTheme();
  const { views, editSetup } = useStore();
  const { selection, clear } = useModeSelection();
  const remove = useDeleteModes();
  const tabBar = useContext(BottomTabBarHeightContext) ?? 0;
  const extra = useContext(ExtraBottomContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ agentId: string; removed: ModeToAdd[] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setup = views.find((v) => v.agent.id === selection?.agentId)?.setup;
  // Um modo pode sumir do PC durante a seleção (outro celular, ou o próprio PC).
  const modes = setup?.modes.filter((m) => selection?.ids.includes(m.id)) ?? [];

  const stopTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stopTimer, []);
  useEffect(() => {
    if (!selection) return;
    setError(null);
    stopTimer();
    setUndo(null);
  }, [selection]);
  useEffect(() => {
    if (selection && modes.length === 0) clear();
  }, [selection, modes.length, clear]);

  const onDelete = async () => {
    if (!selection || modes.length === 0) return;
    const { agentId } = selection;
    setBusy(true);
    const r = await remove(agentId, modes);
    setBusy(false);
    if (r.error) {
      hapticError();
      setError(r.error);
    }
    if (!r.removed) return;
    warning();
    clear();
    setUndo({ agentId, removed: r.removed });
    stopTimer();
    timer.current = setTimeout(() => setUndo(null), UNDO_MS);
  };

  const onUndo = async () => {
    if (!undo) return;
    stopTimer();
    tapLight();
    setBusy(true);
    const r = await editSetup(undo.agentId, (s) => addModes(s, undo.removed));
    setBusy(false);
    if (r.ok) {
      success();
      setUndo(null);
    } else {
      hapticError();
      setError(r.message ?? 'Não foi possível desfazer.');
    }
  };

  const onEdit = () => {
    if (!selection || modes.length !== 1) return;
    const params = { agentId: selection.agentId, modeId: modes[0].id };
    clear();
    navigationRef.navigate('AjustesTab', { screen: 'Modo', params, initial: false });
  };

  if (!selection && !undo) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: (Platform.OS === 'ios' ? tabBar : 0) + extra + 8 }]}>
      <View style={[styles.bar, { backgroundColor: t.colors.cellBg, borderColor: t.colors.separator }]}>
        {!!error && <Text style={[t.type.footnote, { color: t.colors.redText, marginBottom: 8 }]}>{error}</Text>}
        {selection ? (
          <>
            <View style={styles.row}>
              <Text accessibilityLiveRegion="polite" style={[t.type.headline, { color: t.colors.label, flex: 1 }]}>
                {modes.length === 1 ? '1 selecionado' : `${modes.length} selecionados`}
              </Text>
              <TextButton title="Cancelar" onPress={clear} disabled={busy} />
            </View>
            <View style={[styles.row, { marginTop: 8 }]}>
              {modes.length === 1 && (
                <View style={{ flex: 1 }}>
                  <SecondaryButton title="Editar" onPress={onEdit} disabled={busy} />
                </View>
              )}
              <View style={{ flex: 2 }}>
                <DestructiveButton title={`Excluir ${count(modes.length)}`} onPress={() => void onDelete()} loading={busy} />
              </View>
            </View>
          </>
        ) : (
          <View style={styles.row}>
            <Text accessibilityLiveRegion="polite" style={[t.type.callout, { color: t.colors.label, flex: 1 }]}>
              {undo!.removed.length === 1 ? 'Modo excluído' : `${count(undo!.removed.length)} excluídos`}
            </Text>
            <TextButton title="Desfazer" onPress={() => void onUndo()} disabled={busy} />
          </View>
        )}
      </View>
    </View>
  );
}

function TextButton({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} hitSlop={8} style={({ pressed }) => [styles.text, { opacity: pressed || disabled ? 0.5 : 1 }]}>
      <Text style={[t.type.body, { color: t.colors.tint }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  bar: {
    width: '100%',
    maxWidth: 560,
    borderRadius: RADIUS.large,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    shadowColor: 'black',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  text: { minHeight: 32, justifyContent: 'center' },
});
