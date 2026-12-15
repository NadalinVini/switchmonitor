import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { newId } from '../storage';
import { isModeActive, useStore } from '../store';
import type { DisplayMode } from '../types';
import { Button, Card, Chip, colors, Dot, Field, Muted } from '../ui';

/** Nome curto da saída de áudio: "LG TV SSCR2 (NVIDIA High Definition Audio)" -> "LG TV SSCR2". */
export function audioShort(name: string): string {
  return name.replace(/\s*\((NVIDIA|Realtek|Intel|AMD)[^)]*\)\s*$/i, '').trim() || name;
}

export function modeSummary(mode: DisplayMode): string {
  const screens = mode.displays.map((d) => d.name).join(' + ') || 'nenhuma tela';
  return mode.audio ? `${screens} · som: ${audioShort(mode.audio.name)}` : screens;
}

function ModeEditor({ initial, onDone }: { initial: DisplayMode; onDone: () => void }) {
  const { state, modeLive, refreshModes, saveMode } = useStore();
  const [mode, setMode] = useState(initial);
  const pcs = state.computers.filter((c) => c.kind === 'windows' && c.agentUrl.trim());
  const live = modeLive[mode.computerId];

  useEffect(() => {
    refreshModes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Telas conectadas agora + as já escolhidas que não estão conectadas (ex.: TV desligada da tomada).
  const displays = [
    ...(live?.displays ?? []).map((d) => ({ id: d.id, name: d.name, note: d.active ? null : 'desligada agora' })),
    ...mode.displays.filter((d) => !live?.displays.some((x) => x.id === d.id)).map((d) => ({ ...d, note: 'não conectada' })),
  ];
  const audios = [
    ...(live?.audio ?? []).map((a) => ({ id: a.id, name: a.name })),
    ...(mode.audio && !live?.audio.some((a) => a.id === mode.audio!.id) ? [mode.audio] : []),
  ];

  const toggleDisplay = (d: { id: string; name: string }) =>
    setMode((m) => {
      const has = m.displays.some((x) => x.id === d.id);
      const next = has ? m.displays.filter((x) => x.id !== d.id) : [...m.displays, { id: d.id, name: d.name }];
      return { ...m, displays: next, primaryId: next.some((x) => x.id === m.primaryId) ? m.primaryId : null };
    });

  const valid = mode.name.trim() && mode.displays.length > 0 && mode.computerId;

  return (
    <Card>
      <Field label="Nome do modo" value={mode.name} onChangeText={(name) => setMode({ ...mode, name })} placeholder="Ex.: Só a TV" autoCapitalize="sentences" />

      {pcs.length > 1 && (
        <>
          <Text style={styles.label}>Computador</Text>
          <View style={styles.chips}>
            {pcs.map((c) => (
              <Chip key={c.id} label={c.name} selected={mode.computerId === c.id} onPress={() => setMode({ ...mode, computerId: c.id, displays: [], primaryId: null, audio: null })} />
            ))}
          </View>
        </>
      )}

      <Text style={styles.label}>Telas ligadas neste modo (as outras desligam)</Text>
      {live === null && <Muted>Sem resposta do computador. Abra o SwitchMonitor no PC.</Muted>}
      <View style={styles.chips}>
        {displays.map((d) => (
          <Chip key={d.id} label={d.note ? `${d.name} (${d.note})` : d.name} selected={mode.displays.some((x) => x.id === d.id)} onPress={() => toggleDisplay(d)} />
        ))}
      </View>

      {mode.displays.length > 1 && (
        <>
          <Text style={styles.label}>Tela principal</Text>
          <View style={styles.chips}>
            {mode.displays.map((d) => (
              <Chip
                key={d.id}
                label={d.name}
                selected={(mode.primaryId ?? mode.displays[0]?.id) === d.id}
                onPress={() => setMode({ ...mode, primaryId: d.id })}
              />
            ))}
          </View>
        </>
      )}

      <Text style={styles.label}>Saída de áudio padrão</Text>
      <View style={styles.chips}>
        <Chip label="Não mexer" selected={!mode.audio} onPress={() => setMode({ ...mode, audio: null })} />
        {audios.map((a) => (
          <Chip key={a.id} label={audioShort(a.name)} selected={mode.audio?.id === a.id} onPress={() => setMode({ ...mode, audio: { id: a.id, name: a.name } })} />
        ))}
      </View>
      <Muted>A saída HDMI de uma tela só funciona com a tela ligada: o PC liga as telas primeiro e depois troca o som.</Muted>

      <View style={styles.actions}>
        <Button title="Cancelar" onPress={onDone} style={{ flex: 1 }} />
        <Button
          title="Salvar"
          variant="primary"
          disabled={!valid}
          onPress={() => {
            saveMode({ ...mode, name: mode.name.trim() });
            onDone();
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Card>
  );
}

/** Seção "Modos" de Configurações: conjuntos de telas + saída de áudio, aplicados pela tela principal. */
export function ModesSection() {
  const { state, modeLive, refreshModes, removeMode } = useStore();
  const [editing, setEditing] = useState<DisplayMode | null>(null);
  const modes = state.modes ?? [];
  const pcs = state.computers.filter((c) => c.kind === 'windows' && c.agentUrl.trim());

  useEffect(() => {
    refreshModes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (editing) return <ModeEditor initial={editing} onDone={() => setEditing(null)} />;

  return (
    <View>
      <Muted>
        Um modo escolhe quais telas do PC ficam ligadas e por onde sai o som. Ex.: "Só a TV" liga só a TV e manda o áudio para ela; "Normal"
        volta os monitores.
      </Muted>
      <View style={{ height: 12 }} />

      {pcs.length === 0 && (
        <Card>
          <Muted>Pareie um PC com Windows (aba Computadores) para criar modos.</Muted>
        </Card>
      )}

      {modes.map((m) => {
        const active = isModeActive(m, modeLive[m.computerId]);
        const pc = state.computers.find((c) => c.id === m.computerId);
        return (
          <Card key={m.id}>
            <View style={styles.row}>
              <Dot color={active ? colors.ok : colors.cardBorder} />
              <Text style={styles.cardTitle}>{m.name}</Text>
              {active && <Text style={styles.badge}>Ativo</Text>}
            </View>
            <Muted>{modeSummary(m)}</Muted>
            {pcs.length > 1 && <Muted>{pc?.name ?? 'Computador removido'}</Muted>}
            <View style={styles.actions}>
              <Button title="Editar" onPress={() => setEditing(m)} style={{ flex: 1 }} />
              <Button title="Remover" variant="danger" onPress={() => removeMode(m.id)} style={{ flex: 1 }} />
            </View>
          </Card>
        );
      })}

      {pcs.length > 0 && (
        <Button
          title="Novo modo"
          variant="primary"
          onPress={() => setEditing({ id: newId(), name: '', computerId: pcs[0].id, displays: [], primaryId: null, audio: null })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.muted, fontSize: 12, marginTop: 10, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600', flex: 1 },
  badge: { color: colors.ok, fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
});
