import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { audioShort, emptyMode, modeProblem, modeSummary, modeWarnings } from '../modes';
import { HOTKEY_OPTIONS, nextFreeHotkey, removeMode, upsertMode } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import type { Mode, NamedRef, Setup } from '../types';
import { Button, Card, Chip, colors, Dot, Field, Muted, SectionTitle } from '../ui';

function ModeEditor({ view, setup, initial, onDone }: { view: AgentView; setup: Setup; initial: Mode; onDone: () => void }) {
  const { editSetup } = useStore();
  const [mode, setMode] = useState<Mode>(initial);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const status = view.status;
  const liveDisplays = status?.displays ?? [];
  const liveAudio = status?.audio ?? [];
  const selfId = view.agent.agentId ?? '';
  const problem = modeProblem(mode);

  const screens = mode.screens;
  const displayChips: { id: string; name: string; connected: boolean }[] = [
    ...liveDisplays.map((d) => ({ id: d.id, name: d.name, connected: true })),
    ...(screens?.on ?? []).filter((s) => !liveDisplays.some((d) => d.id === s.id)).map((s) => ({ id: s.id, name: s.name, connected: false })),
  ];

  const toggleScreen = (d: NamedRef) =>
    setMode((m) => {
      if (!m.screens) return m;
      const has = m.screens.on.some((s) => s.id === d.id);
      const on = has ? m.screens.on.filter((s) => s.id !== d.id) : [...m.screens.on, { id: d.id, name: d.name }];
      const primary = on.some((s) => s.id === m.screens!.primary) ? m.screens.primary : null;
      return { ...m, screens: { on, primary } };
    });

  const audio = mode.audio ?? [];
  const audioChoices = liveAudio.filter((a) => !audio.some((x) => x.id === a.id));
  const moveAudioUp = (i: number) =>
    setMode((m) => {
      const list = [...(m.audio ?? [])];
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
      return { ...m, audio: list };
    });
  const removeAudio = (i: number) =>
    setMode((m) => {
      const list = (m.audio ?? []).filter((_, k) => k !== i);
      return { ...m, audio: list.length > 0 ? list : null };
    });
  const addAudio = (a: NamedRef) => setMode((m) => ({ ...m, audio: [...(m.audio ?? []), { id: a.id, name: a.name }] }));

  const hotkeyState = mode.id && mode.hotkey ? status?.hotkeys?.find((h) => h.modeId === mode.id && h.hotkey.toLowerCase() === mode.hotkey!.toLowerCase()) : undefined;
  const hotkeyError = hotkeyState && !hotkeyState.registered ? (hotkeyState.error ?? `Não foi possível registrar ${hotkeyState.hotkey}.`) : null;

  const warnings = modeWarnings(
    mode,
    setup,
    selfId,
    liveDisplays.map((d) => d.id),
  );

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    const result = await editSetup(view.agent.id, (s) => upsertMode(s, { ...mode, name: mode.name.trim() }));
    setSaving(false);
    if (result.ok) onDone();
    else setSaveError(result.message ?? 'Não foi possível salvar o modo.');
  };

  return (
    <Card>
      <Field label="Nome do modo" value={mode.name} onChangeText={(name) => setMode((m) => ({ ...m, name }))} placeholder="Ex.: Jogar na TV" autoCapitalize="sentences" />

      <Text style={styles.label}>De qual computador é o modo</Text>
      <View style={styles.chips}>
        {setup.computers.map((c) => (
          <Chip key={c.id} label={c.name} selected={mode.computerId === c.id} onPress={() => setMode((m) => ({ ...m, computerId: c.id }))} />
        ))}
      </View>

      <Text style={styles.label}>Monitores da mesa</Text>
      <Muted>Para qual computador cada monitor vai.</Muted>
      {setup.monitors.map((mon) => {
        const options = setup.computers.filter((c) => mon.inputs[c.id] != null);
        return (
          <View key={mon.id} style={{ marginTop: 8 }}>
            <Text style={styles.monitorName}>{mon.model}</Text>
            <View style={styles.chips}>
              <Chip
                label="Não mexer"
                selected={mode.desk[mon.id] === undefined}
                onPress={() =>
                  setMode((m) => {
                    const desk = { ...m.desk };
                    delete desk[mon.id];
                    return { ...m, desk };
                  })
                }
              />
              {options.map((c) => (
                <Chip key={c.id} label={c.name} selected={mode.desk[mon.id] === c.id} onPress={() => setMode((m) => ({ ...m, desk: { ...m.desk, [mon.id]: c.id } }))} />
              ))}
            </View>
          </View>
        );
      })}

      <Text style={styles.label}>Telas do PC</Text>
      <View style={styles.chips}>
        <Chip label="Não mexer" selected={!screens} onPress={() => setMode((m) => ({ ...m, screens: null }))} />
        <Chip label="Escolher telas" selected={!!screens} onPress={() => setMode((m) => ({ ...m, screens: m.screens ?? { on: [], primary: null } }))} />
      </View>
      {screens && (
        <>
          <View style={[styles.chips, { marginTop: 8 }]}>
            {displayChips.map((d) => (
              <Chip
                key={d.id}
                label={d.connected ? d.name : `${d.name} (não conectada)`}
                selected={screens.on.some((s) => s.id === d.id)}
                onPress={() => toggleScreen(d)}
              />
            ))}
          </View>
          {screens.on.length >= 2 && (
            <>
              <Text style={styles.label}>Tela principal</Text>
              <View style={styles.chips}>
                {screens.on.map((s) => (
                  <Chip
                    key={s.id}
                    label={s.name}
                    selected={(screens.primary ?? screens.on[0].id) === s.id}
                    onPress={() => setMode((m) => (m.screens ? { ...m, screens: { ...m.screens, primary: s.id } } : m))}
                  />
                ))}
              </View>
            </>
          )}
          <Muted>As telas escolhidas ficam ligadas no Windows; as outras desligam.</Muted>
        </>
      )}

      <Text style={styles.label}>Som do PC</Text>
      <View style={styles.chips}>
        <Chip label="Não mexer" selected={audio.length === 0} onPress={() => setMode((m) => ({ ...m, audio: null }))} />
      </View>
      {audio.map((a, i) => (
        <View key={a.id} style={styles.audioRow}>
          <Text style={styles.audioName}>{`${i + 1}. ${audioShort(a.name)}`}</Text>
          {i > 0 && <Button title="Subir" onPress={() => moveAudioUp(i)} style={styles.small} />}
          <Button title="Tirar" onPress={() => removeAudio(i)} style={styles.small} />
        </View>
      ))}
      <Text style={styles.label}>Adicionar:</Text>
      <View style={styles.chips}>
        {audioChoices.map((a) => (
          <Chip key={a.id} label={a.state === 'active' ? audioShort(a.name) : `${audioShort(a.name)} (desconectada)`} onPress={() => addAudio(a)} />
        ))}
      </View>
      <Muted>O PC usa a primeira saída da lista que estiver disponível.</Muted>

      <Text style={styles.label}>Steam Big Picture</Text>
      <View style={styles.chips}>
        <Chip label="Não mexer" selected={mode.steam === null} onPress={() => setMode((m) => ({ ...m, steam: null }))} />
        <Chip label="Abrir" selected={mode.steam === 'open'} onPress={() => setMode((m) => ({ ...m, steam: 'open' }))} />
        <Chip label="Fechar" selected={mode.steam === 'close'} onPress={() => setMode((m) => ({ ...m, steam: 'close' }))} />
      </View>

      <Text style={styles.label}>Tecla de atalho</Text>
      <View style={styles.chips}>
        <Chip label="Nenhuma" selected={mode.hotkey === null} onPress={() => setMode((m) => ({ ...m, hotkey: null }))} />
        {HOTKEY_OPTIONS.map((key) => {
          const owner = setup.modes.find((o) => o.id !== mode.id && o.hotkey?.toLowerCase() === key.toLowerCase());
          return (
            <Chip
              key={key}
              label={owner ? `${key} (${owner.name})` : key}
              selected={mode.hotkey?.toLowerCase() === key.toLowerCase()}
              disabled={!!owner}
              onPress={() => setMode((m) => ({ ...m, hotkey: key }))}
            />
          );
        })}
      </View>
      <Muted>Funciona com o PC ligado, também dentro de jogos. Programe o teclado de macro ou o mouse para mandar esta combinação.</Muted>
      {hotkeyError && <Text style={styles.error}>{hotkeyError}</Text>}

      {warnings.map((w) => (
        <View key={w.monitorId} style={styles.warning}>
          <Text style={styles.warningText}>{w.text}</Text>
          {w.fix && (
            <Button
              title={w.fix.label}
              onPress={() => {
                const to = w.fix!.computerId;
                setMode((m) => ({ ...m, desk: { ...m.desk, [w.monitorId]: to } }));
              }}
              style={{ marginTop: 8 }}
            />
          )}
        </View>
      ))}

      {problem && <Text style={styles.problem}>{problem}</Text>}
      {saveError && <Text style={styles.error}>{saveError}</Text>}
      <View style={styles.actions}>
        <Button title="Cancelar" onPress={onDone} style={{ flex: 1 }} />
        <Button title="Salvar" variant="primary" disabled={!!problem} loading={saving} onPress={save} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

function AgentModes({ view }: { view: AgentView }) {
  const { editSetup } = useStore();
  const [editing, setEditing] = useState<Mode | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setup = view.setup;

  if (!setup) {
    return (
      <Card>
        <Muted>{view.error ?? 'Sem resposta do computador. Abra o SwitchMonitor no PC.'}</Muted>
      </Card>
    );
  }

  if (editing) return <ModeEditor view={view} setup={setup} initial={editing} onDone={() => setEditing(null)} />;

  const active = view.status?.activeModes ?? [];
  const confirmRemove = async (mode: Mode) => {
    setError(null);
    const result = await editSetup(view.agent.id, (s) => removeMode(s, mode.id));
    setRemoving(null);
    if (!result.ok) setError(result.message ?? 'Não foi possível remover o modo.');
  };

  return (
    <View>
      {error && <Text style={styles.error}>{error}</Text>}
      {setup.modes.map((m) => {
        const isActive = active.includes(m.id);
        const computer = setup.computers.find((c) => c.id === m.computerId);
        return (
          <Card key={m.id}>
            <View style={styles.row}>
              <Dot color={isActive ? colors.ok : colors.cardBorder} />
              <Text style={styles.cardTitle}>{m.name}</Text>
              {isActive && <Text style={styles.badge}>Ativo</Text>}
            </View>
            <Muted>{modeSummary(m, setup)}</Muted>
            {m.hotkey && <Muted>{`Tecla: ${m.hotkey}`}</Muted>}
            <Muted>{computer?.name ?? 'Computador removido'}</Muted>
            {removing === m.id ? (
              <>
                <Text style={styles.confirmText}>{`Remover o modo "${m.name}"? Atalhos e botões que usam o id "${m.id}" param de funcionar.`}</Text>
                <View style={styles.actions}>
                  <Button title="Cancelar" onPress={() => setRemoving(null)} style={{ flex: 1 }} />
                  <Button title="Remover" variant="danger" onPress={() => confirmRemove(m)} style={{ flex: 1 }} />
                </View>
              </>
            ) : (
              <View style={styles.actions}>
                <Button title="Editar" onPress={() => setEditing(m)} style={{ flex: 1 }} />
                <Button title="Remover" variant="danger" onPress={() => setRemoving(m.id)} style={{ flex: 1 }} />
              </View>
            )}
          </Card>
        );
      })}
      <Button title="Novo modo" variant="primary" onPress={() => setEditing({ ...emptyMode(view.agent.agentId ?? ''), hotkey: nextFreeHotkey(setup.modes) })} />
    </View>
  );
}

/** Seção "Modos" de Configurações: um bloco por agente pareado. */
export function ModesSection() {
  const { views } = useStore();
  return (
    <View>
      <Muted>Um modo deixa tudo pronto num toque: para onde vão os monitores da mesa, quais telas do PC ficam ligadas, por onde sai o som e se o Steam abre.</Muted>
      <View style={{ height: 12 }} />
      {views.map((v) => (
        <View key={v.agent.id}>
          {views.length > 1 && <SectionTitle>{v.agent.name}</SectionTitle>}
          <AgentModes view={v} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.muted, fontSize: 12, marginTop: 12, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600', flex: 1 },
  badge: { color: colors.ok, fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  monitorName: { color: colors.text, fontSize: 14, fontWeight: '600', marginBottom: 6 },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  audioName: { color: colors.text, fontSize: 14, flex: 1 },
  small: { paddingHorizontal: 12, paddingVertical: 6 },
  warning: { backgroundColor: 'rgba(245,184,61,0.12)', borderColor: colors.warn, borderWidth: 1, borderRadius: 10, padding: 10, marginTop: 12 },
  warningText: { color: colors.warn, fontSize: 13 },
  problem: { color: colors.muted, fontSize: 13, marginTop: 12 },
  error: { color: colors.danger, fontSize: 13, marginTop: 12 },
  confirmText: { color: colors.text, fontSize: 13, marginTop: 12 },
});
