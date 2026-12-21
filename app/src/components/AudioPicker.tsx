import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../store';
import type { AgentAudioDevice } from '../types';
import { Button, Chip, colors, Dot, Muted } from '../ui';

/** Com a janela aberta, relê as saídas do PC a cada tanto (a saída HDMI de uma tela aparece segundos depois de ela ligar). */
const REFRESH_MS = 3000;

/**
 * Janela que abre quando um modo não conseguiu definir o áudio (a saída salva sumiu ou está desconectada):
 * lista as saídas que o PC tem agora, atualizando sozinha, e define a escolhida como padrão. Por padrão a
 * escolha também vira a primeira saída do modo no cadastro do PC, para não precisar escolher de novo.
 */
export function AudioPicker() {
  const { audioPrompt, dismissAudioPrompt, chooseAudio, listAudio, views } = useStore();
  const view = views.find((v) => v.agent.id === audioPrompt?.agentLocalId);
  const agentLocalId = view?.agent.id ?? null;
  const mode = view?.setup?.modes.find((m) => m.id === audioPrompt?.modeId);
  const [devices, setDevices] = useState<AgentAudioDevice[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = !!audioPrompt && !!view;

  const load = useCallback(async () => {
    if (!agentLocalId) return;
    setLoading(true);
    try {
      setDevices(await listAudio(agentLocalId));
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [listAudio, agentLocalId]);

  useEffect(() => {
    if (!open) return;
    setDevices(null);
    setError(null);
    setRemember(true);
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
    // Recomeça só quando a janela abre para outro pedido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, audioPrompt?.agentLocalId, audioPrompt?.modeId]);

  if (!open || !audioPrompt || !view) return null;

  const active = (devices ?? []).filter((d) => d.state === 'active');
  const unplugged = (devices ?? []).filter((d) => d.state !== 'active');

  const pick = async (d: AgentAudioDevice) => {
    setBusyId(d.id);
    setError(null);
    const r = await chooseAudio(view.agent.id, { id: d.id, name: d.name }, remember ? audioPrompt.modeId : null);
    setBusyId(null);
    if (!r.ok) setError(r.message);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={dismissAudioPrompt}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Escolha a saída de áudio</Text>
          <Muted>{audioPrompt.error}</Muted>
          <Muted>Saídas disponíveis agora em {view.agent.name}. A lista se atualiza sozinha.</Muted>

          <ScrollView style={{ maxHeight: 360, marginTop: 12 }}>
            {devices === null && !loadError && <ActivityIndicator color={colors.muted} style={{ marginVertical: 20 }} />}
            {devices !== null && active.length === 0 && <Muted>Nenhuma saída de áudio ativa no PC agora.</Muted>}
            {active.map((d) => (
              <Pressable
                key={d.id}
                accessibilityRole="button"
                accessibilityLabel={`Usar ${d.name}`}
                disabled={!!busyId}
                onPress={() => pick(d)}
                style={({ pressed }) => [styles.item, { opacity: pressed ? 0.75 : 1 }]}
              >
                <Dot color={d.isDefault ? colors.ok : colors.muted} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>{d.name}</Text>
                  {d.isDefault && <Text style={styles.itemHint}>Padrão agora</Text>}
                </View>
                {busyId === d.id && <ActivityIndicator color={colors.text} />}
              </Pressable>
            ))}
            {unplugged.map((d) => (
              <View key={d.id} style={[styles.item, { opacity: 0.45 }]}>
                <Dot color={colors.cardBorder} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>{d.name}</Text>
                  <Text style={styles.itemHint}>Desconectada</Text>
                </View>
              </View>
            ))}
          </ScrollView>

          {mode && (
            <View style={styles.row}>
              <Chip label={`Usar sempre no modo "${mode.name}"`} selected={remember} onPress={() => setRemember(!remember)} />
            </View>
          )}
          {(error || loadError) && <Text style={styles.error}>{error ?? loadError}</Text>}

          <View style={styles.actions}>
            <Button title="Atualizar lista" onPress={load} loading={loading && devices !== null} style={{ flex: 1 }} />
            <Button title="Agora não" onPress={dismissAudioPrompt} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderColor: colors.cardBorder,
    borderWidth: 1,
    padding: 20,
    paddingBottom: 36,
  },
  title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 6 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    borderColor: colors.cardBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
  },
  itemName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  itemHint: { color: colors.muted, fontSize: 12, marginTop: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  error: { color: colors.danger, fontSize: 13, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
});
