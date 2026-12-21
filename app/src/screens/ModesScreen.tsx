import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { audioShort, emptyMode, modeProblem, modeSummary, modeWarnings } from '../modes';
import { HOTKEY_OPTIONS, nextFreeHotkey, removeMode, upsertMode } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { Mode, NamedRef, Setup } from '../types';
import {
  ButtonRow,
  Cell,
  CellTitle,
  Chip,
  ChipRow,
  DestructiveButton,
  Field,
  Group,
  Label,
  Note,
  PrimaryButton,
  Screen,
  SecondaryButton,
  StatusDot,
} from '../ui';

function ModeEditor({ view, setup, initial, onDone }: { view: AgentView; setup: Setup; initial: Mode; onDone: () => void }) {
  const t = useTheme();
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
    <>
      <Group header={initial.id ? `Editar "${initial.name}"` : 'Novo modo'}>
        <Cell>
          <Field label="Nome do modo" value={mode.name} onChangeText={(name) => setMode((m) => ({ ...m, name }))} placeholder="Ex.: Jogar na TV" autoCapitalize="sentences" />
          <Label>De qual computador é o modo</Label>
          <ChipRow>
            {setup.computers.map((c) => (
              <Chip key={c.id} label={c.name} selected={mode.computerId === c.id} onPress={() => setMode((m) => ({ ...m, computerId: c.id }))} />
            ))}
          </ChipRow>
        </Cell>
      </Group>

      <Group header="Monitores da mesa" footer="Para qual computador cada monitor vai.">
        {setup.monitors.map((mon) => {
          const options = setup.computers.filter((c) => mon.inputs[c.id] != null);
          return (
            <Cell key={mon.id}>
              <Text style={[t.type.headline, { color: t.colors.label, marginBottom: 8 }]}>{mon.model}</Text>
              <ChipRow>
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
              </ChipRow>
            </Cell>
          );
        })}
      </Group>

      <Group header="Telas do PC" footer={screens ? 'As telas escolhidas ficam ligadas no Windows; as outras desligam.' : undefined}>
        <Cell>
          <ChipRow>
            <Chip label="Não mexer" selected={!screens} onPress={() => setMode((m) => ({ ...m, screens: null }))} />
            <Chip label="Escolher telas" selected={!!screens} onPress={() => setMode((m) => ({ ...m, screens: m.screens ?? { on: [], primary: null } }))} />
          </ChipRow>
          {screens && (
            <>
              <View style={{ marginTop: 8 }}>
                <ChipRow>
                  {displayChips.map((d) => (
                    <Chip
                      key={d.id}
                      label={d.connected ? d.name : `${d.name} (não conectada)`}
                      selected={screens.on.some((s) => s.id === d.id)}
                      onPress={() => toggleScreen(d)}
                    />
                  ))}
                </ChipRow>
              </View>
              {screens.on.length >= 2 && (
                <>
                  <Label>Tela principal</Label>
                  <ChipRow>
                    {screens.on.map((s) => (
                      <Chip
                        key={s.id}
                        label={s.name}
                        selected={(screens.primary ?? screens.on[0].id) === s.id}
                        onPress={() => setMode((m) => (m.screens ? { ...m, screens: { ...m.screens, primary: s.id } } : m))}
                      />
                    ))}
                  </ChipRow>
                </>
              )}
            </>
          )}
        </Cell>
      </Group>

      <Group header="Som do PC" footer="O PC usa a primeira saída da lista que estiver disponível.">
        <Cell>
          <ChipRow>
            <Chip label="Não mexer" selected={audio.length === 0} onPress={() => setMode((m) => ({ ...m, audio: null }))} />
          </ChipRow>
          {audio.map((a, i) => (
            <View key={a.id} style={styles.audioRow}>
              <Text style={[t.type.body, { color: t.colors.label, flex: 1 }]}>{`${i + 1}. ${audioShort(a.name)}`}</Text>
              {i > 0 && <SecondaryButton title="Subir" onPress={() => moveAudioUp(i)} style={styles.small} />}
              <SecondaryButton title="Tirar" onPress={() => removeAudio(i)} style={styles.small} />
            </View>
          ))}
          <Label>Adicionar:</Label>
          <ChipRow>
            {audioChoices.map((a) => (
              <Chip key={a.id} label={a.state === 'active' ? audioShort(a.name) : `${audioShort(a.name)} (desconectada)`} onPress={() => addAudio(a)} />
            ))}
          </ChipRow>
        </Cell>
      </Group>

      <Group header="Steam Big Picture">
        <Cell>
          <ChipRow>
            <Chip label="Não mexer" selected={mode.steam === null} onPress={() => setMode((m) => ({ ...m, steam: null }))} />
            <Chip label="Abrir" selected={mode.steam === 'open'} onPress={() => setMode((m) => ({ ...m, steam: 'open' }))} />
            <Chip label="Fechar" selected={mode.steam === 'close'} onPress={() => setMode((m) => ({ ...m, steam: 'close' }))} />
          </ChipRow>
        </Cell>
      </Group>

      <Group header="Tecla de atalho" footer="Funciona com o PC ligado, também dentro de jogos. Programe o teclado de macro ou o mouse para mandar esta combinação.">
        <Cell>
          <ChipRow>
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
          </ChipRow>
          {hotkeyError && <Note tone="red">{hotkeyError}</Note>}
        </Cell>
      </Group>

      {warnings.length > 0 && (
        <Group header="Atenção">
          {warnings.map((w) => (
            <Cell key={w.monitorId}>
              <Note tone="orange" style={{ marginTop: 0 }}>{w.text}</Note>
              {w.fix && (
                <SecondaryButton
                  title={w.fix.label}
                  onPress={() => {
                    const to = w.fix!.computerId;
                    setMode((m) => ({ ...m, desk: { ...m.desk, [w.monitorId]: to } }));
                  }}
                  style={{ marginTop: 8 }}
                />
              )}
            </Cell>
          ))}
        </Group>
      )}

      {problem && <Note>{problem}</Note>}
      {saveError && <Note tone="red">{saveError}</Note>}
      <ButtonRow>
        <SecondaryButton title="Cancelar" onPress={onDone} style={{ flex: 1 }} />
        <PrimaryButton title="Salvar" disabled={!!problem} loading={saving} onPress={save} style={{ flex: 1 }} />
      </ButtonRow>
    </>
  );
}

function AgentModes({ view, showName, onEdit }: { view: AgentView; showName: boolean; onEdit: (mode: Mode) => void }) {
  const t = useTheme();
  const { editSetup } = useStore();
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setup = view.setup;
  const header = showName ? view.agent.name : undefined;

  if (!setup) {
    return (
      <Group header={header}>
        <Cell>
          <Note>{view.error ?? 'Sem resposta do computador. Abra o SwitchMonitor no PC.'}</Note>
        </Cell>
      </Group>
    );
  }

  const active = view.status?.activeModes ?? [];
  const confirmRemove = async (mode: Mode) => {
    setError(null);
    const result = await editSetup(view.agent.id, (s) => removeMode(s, mode.id));
    setRemoving(null);
    if (!result.ok) setError(result.message ?? 'Não foi possível remover o modo.');
  };

  return (
    <>
      {error && <Note tone="red">{error}</Note>}
      <Group header={header}>
        {setup.modes.map((m) => {
          const isActive = active.includes(m.id);
          const computer = setup.computers.find((c) => c.id === m.computerId);
          return (
            <Cell key={m.id}>
              <View style={styles.titleRow}>
                <StatusDot color={isActive ? t.colors.green : t.colors.fill} />
                <View style={{ flex: 1 }}>
                  <CellTitle>{m.name}</CellTitle>
                </View>
                {isActive && <Text style={[t.type.caption, { color: t.colors.green, fontWeight: '600' }]}>Ativo</Text>}
              </View>
              <Note>{modeSummary(m, setup)}</Note>
              {m.hotkey && <Note>{`Tecla: ${m.hotkey}`}</Note>}
              <Note>{computer?.name ?? 'Computador removido'}</Note>
              {removing === m.id ? (
                <>
                  <Note tone="label" style={{ marginTop: 12 }}>{`Remover o modo "${m.name}"? Atalhos e botões que usam o id "${m.id}" param de funcionar.`}</Note>
                  <ButtonRow>
                    <SecondaryButton title="Cancelar" onPress={() => setRemoving(null)} style={{ flex: 1 }} />
                    <DestructiveButton title="Remover" onPress={() => confirmRemove(m)} style={{ flex: 1 }} />
                  </ButtonRow>
                </>
              ) : (
                <ButtonRow>
                  <SecondaryButton title="Editar" onPress={() => onEdit(m)} style={{ flex: 1 }} />
                  <DestructiveButton title="Remover" onPress={() => setRemoving(m.id)} style={{ flex: 1 }} />
                </ButtonRow>
              )}
            </Cell>
          );
        })}
      </Group>
      <PrimaryButton
        title="Novo modo"
        icon="add"
        onPress={() => onEdit({ ...emptyMode(view.agent.agentId ?? ''), hotkey: nextFreeHotkey(setup.modes) })}
        style={{ marginBottom: 28 }}
      />
    </>
  );
}

/** Ajustes → Modos: um bloco por agente pareado; o editor abre no lugar da lista. */
export function ModesScreen() {
  const { views } = useStore();
  const [editing, setEditing] = useState<{ agentId: string; mode: Mode } | null>(null);
  const editingView = editing ? views.find((v) => v.agent.id === editing.agentId) : undefined;

  if (editing && editingView?.setup) {
    return (
      <Screen>
        <ModeEditor
          key={`${editing.agentId}:${editing.mode.id}`}
          view={editingView}
          setup={editingView.setup}
          initial={editing.mode}
          onDone={() => setEditing(null)}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Note style={{ marginHorizontal: 16, marginBottom: 16, marginTop: 0 }}>
        Um modo deixa tudo pronto num toque: para onde vão os monitores da mesa, quais telas do PC ficam ligadas, por onde sai o som e se o Steam abre.
      </Note>
      {views.map((v) => (
        <AgentModes key={v.agent.id} view={v} showName={views.length > 1} onEdit={(mode) => setEditing({ agentId: v.agent.id, mode })} />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  small: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 6 },
});
