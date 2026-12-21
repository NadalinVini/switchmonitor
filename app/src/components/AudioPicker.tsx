import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../store';
import type { AgentAudioDevice } from '../types';
import { useTheme } from '../theme';
import { ButtonRow, Chip, ChipRow, Note, SecondaryButton, StatusDot } from '../ui';

/** Com a janela aberta, relê as saídas do PC a cada tanto (a saída HDMI de uma tela aparece segundos depois de ela ligar). */
const REFRESH_MS = 3000;

/**
 * Janela que abre quando um modo não conseguiu definir o áudio (a saída salva sumiu ou está desconectada):
 * lista as saídas que o PC tem agora, atualizando sozinha, e define a escolhida como padrão. Por padrão a
 * escolha também vira a primeira saída do modo no cadastro do PC, para não precisar escolher de novo.
 */
export function AudioPicker() {
  const t = useTheme();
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
        <View style={[styles.sheet, { backgroundColor: t.colors.groupedBg }]}>
          <Text style={[t.type.title, { color: t.colors.label, marginBottom: 6 }]}>Escolha a saída de áudio</Text>
          <Note>{audioPrompt.error}</Note>
          <Note>Saídas disponíveis agora em {view.agent.name}. A lista se atualiza sozinha.</Note>

          <ScrollView style={{ maxHeight: 360, marginTop: 12 }}>
            {devices === null && !loadError && <ActivityIndicator color={t.colors.secondary} style={{ marginVertical: 20 }} />}
            {devices !== null && active.length === 0 && <Note>Nenhuma saída de áudio ativa no PC agora.</Note>}
            {active.map((d) => (
              <Pressable
                key={d.id}
                accessibilityRole="button"
                accessibilityLabel={`Usar ${d.name}`}
                disabled={!!busyId}
                onPress={() => pick(d)}
                style={({ pressed }) => [styles.item, { backgroundColor: pressed ? t.colors.fill : t.colors.cellBg }]}
              >
                <StatusDot color={d.isDefault ? t.colors.green : t.colors.tertiary} />
                <View style={{ flex: 1 }}>
                  <Text style={[t.type.body, { color: t.colors.label }]}>{d.name}</Text>
                  {d.isDefault && <Text style={[t.type.caption, { color: t.colors.secondary }]}>Padrão agora</Text>}
                </View>
                {busyId === d.id && <ActivityIndicator color={t.colors.secondary} />}
              </Pressable>
            ))}
            {unplugged.map((d) => (
              <View key={d.id} style={[styles.item, { opacity: 0.45, backgroundColor: t.colors.cellBg }]}>
                <StatusDot color={t.colors.fill} />
                <View style={{ flex: 1 }}>
                  <Text style={[t.type.body, { color: t.colors.label }]}>{d.name}</Text>
                  <Text style={[t.type.caption, { color: t.colors.secondary }]}>Desconectada</Text>
                </View>
              </View>
            ))}
          </ScrollView>

          {mode && (
            <View style={{ marginTop: 8 }}>
              <ChipRow>
                <Chip label={`Usar sempre no modo "${mode.name}"`} selected={remember} onPress={() => setRemember(!remember)} />
              </ChipRow>
            </View>
          )}
          {(error || loadError) && <Note tone="red">{error ?? loadError}</Note>}

          <ButtonRow>
            <SecondaryButton title="Atualizar lista" onPress={load} loading={loading && devices !== null} style={{ flex: 1 }} />
            <SecondaryButton title="Agora não" onPress={dismissAudioPrompt} style={{ flex: 1 }} />
          </ButtonRow>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, paddingBottom: 36 },
  item: { minHeight: 44, flexDirection: 'row', alignItems: 'center', borderRadius: 12, padding: 14, marginBottom: 8 },
});
