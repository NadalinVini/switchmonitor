import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useStore } from '../store';
import type { AgentAudioDevice } from '../types';
import { useTheme } from '../theme';
import { Cell, Group, Note, OptionRow, StatusDot } from '../ui';

/** Com a janela aberta, relê as saídas do PC a cada tanto (a saída HDMI de uma tela aparece segundos depois de ela ligar). */
const REFRESH_MS = 3000;

/**
 * Folha do iPhone (fecha arrastando para baixo ou em "Fechar") que abre quando um modo não conseguiu definir o áudio (a saída salva sumiu ou está desconectada):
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
  const [remember, setRemember] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = !!audioPrompt && !!view;

  const load = useCallback(async () => {
    if (!agentLocalId) return;
    try {
      setDevices(await listAudio(agentLocalId));
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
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
    <Modal visible animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={dismissAudioPrompt}>
      <View style={[styles.sheet, { backgroundColor: t.colors.groupedBg }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[t.type.title, { color: t.colors.label, flex: 1 }]}>
            Saída de som
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={dismissAudioPrompt}
            style={({ pressed }) => [styles.close, { opacity: pressed ? 0.5 : 1 }]}
          >
            <Text style={[t.type.headline, { color: t.colors.tint }]}>Fechar</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Note style={styles.reason}>{audioPrompt.error}</Note>
          {(error || loadError) && (
            <Note tone="red" style={styles.reason}>
              {error ?? loadError}
            </Note>
          )}

          <Group header="Escolha outra saída" footer={`Saídas de ${view.agent.name} agora. A lista se atualiza sozinha.`}>
            {devices === null && !loadError && (
              <Cell>
                <ActivityIndicator color={t.colors.secondary} />
              </Cell>
            )}
            {devices !== null && devices.length === 0 && (
              <Cell>
                <Note style={{ marginTop: 0 }}>O PC não tem nenhuma saída de som agora.</Note>
              </Cell>
            )}
            {[...active, ...unplugged].map((d) => {
              const on = d.state === 'active';
              return (
                <OptionRow
                  key={d.id}
                  title={d.name}
                  subtitle={!on ? 'Desconectada' : d.isDefault ? 'Em uso agora' : undefined}
                  disabled={!on || (!!busyId && busyId !== d.id)}
                  leading={<StatusDot color={!on ? t.colors.fill : d.isDefault ? t.colors.green : t.colors.tertiary} />}
                  trailing={busyId === d.id ? <ActivityIndicator color={t.colors.secondary} /> : undefined}
                  onPress={() => !busyId && void pick(d)}
                />
              );
            })}
          </Group>

          {mode && (
            <Group footer="A saída escolhida vira a primeira opção deste modo.">
              <View style={styles.switchRow}>
                <Text style={[t.type.body, { color: t.colors.label, flex: 1, marginRight: 12 }]}>{`Usar sempre em "${mode.name}"`}</Text>
                <Switch
                  accessibilityLabel={`Usar sempre no modo ${mode.name}`}
                  value={remember}
                  trackColor={{ true: t.colors.green }}
                  onValueChange={setRemember}
                />
              </View>
            </Group>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingTop: 16 },
  close: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 12 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 },
  reason: { marginHorizontal: 16, marginTop: 0, marginBottom: 16 },
  switchRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
});
