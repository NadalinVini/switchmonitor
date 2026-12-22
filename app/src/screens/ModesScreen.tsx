import { Ionicons } from '@expo/vector-icons';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { audioShort, emptyMode, isDeskPosition, modeChangesNothing, modeProblem, modeWarnings } from '../modes';
import type { AjustesProps } from '../navigation';
import { HOTKEY_OPTIONS, nextFreeHotkey, removeMode, upsertMode } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { Mode, NamedRef, Setup } from '../types';
import {
  ButtonRow,
  Cell,
  DestructiveButton,
  Disclosure,
  Group,
  IconButton,
  Note,
  OptionRow,
  Row,
  SaveStatus,
  Screen,
  SecondaryButton,
  useAccordion,
  type SaveState,
} from '../ui';

const STEAM_LABEL = { open: 'Abrir', close: 'Fechar' } as const;

/** "Novo modo", "Novo modo 2"… o primeiro nome livre. */
function newModeName(modes: Mode[]): string {
  const taken = new Set(modes.map((m) => m.name.trim().toLowerCase()));
  let name = 'Novo modo';
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `Novo modo ${n}`;
  return name;
}

/** Título pequeno dentro de uma seção aberta. */
function SubHeader({ children }: { children: string }) {
  const t = useTheme();
  return <Text style={[t.type.caption, styles.subHeader, { color: t.colors.secondary }]}>{children.toUpperCase()}</Text>;
}

/** Texto de apoio dentro de uma seção aberta. */
function SectionNote({ children, tone }: { children: string; tone?: 'secondary' | 'red' }) {
  return (
    <Note tone={tone} style={styles.sectionNote}>
      {children}
    </Note>
  );
}

/**
 * Salvamento automático do modo: cada mudança grava o modo inteiro no PC (texto espera 600 ms parado).
 * As gravações saem em fila, na ordem; se o PC recusar a última, o editor volta ao que está guardado.
 */
function useModeAutosave(agentLocalId: string, initial: Mode, stored: Mode | undefined, modes: Mode[], onCreated: (id: string) => void) {
  const { editSetup } = useStore();
  const [mode, setMode] = useState<Mode>(initial);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const latest = useRef(initial);
  const storedRef = useRef(stored);
  storedRef.current = stored;
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Modo novo: o PC cria o id. Enquanto a criação não volta, mudanças esperam em `pending`.
  const id = useRef(initial.id);
  const known = useRef(modes.map((m) => m.id));
  const creating = useRef<'no' | 'sending' | string>('no'); // string = nome enviado, esperando o id
  const pending = useRef<Mode | null>(null);

  const persist = (next: Mode) => {
    const name = next.name.trim();
    if (!name) {
      setSave({ kind: 'error', message: 'Dê um nome ao modo.' });
      return;
    }
    // Não muda nada: o PC recusaria. Fica só no editor até escolher algo.
    if (modeChangesNothing(next)) {
      setSave({ kind: 'idle' });
      return;
    }
    if (!id.current && creating.current !== 'no') {
      pending.current = next;
      setSave({ kind: 'saving' });
      return;
    }
    const isNew = !id.current;
    if (isNew) creating.current = 'sending';
    const toSave = { ...next, id: id.current, name };
    setSave({ kind: 'saving' });
    queue.current = queue.current.then(async () => {
      const r = await editSetup(agentLocalId, (s) => upsertMode(s, toSave));
      if (isNew) {
        if (r.ok) {
          creating.current = name;
          return; // o efeito abaixo acha o id e grava o que ficou pendente
        }
        creating.current = 'no';
        const again = pending.current;
        pending.current = null;
        setSave({ kind: 'error', message: r.message ?? 'Não foi possível criar o modo.' });
        if (again && latest.current !== next) persist(latest.current);
        return;
      }
      if (latest.current !== next) return; // uma mudança mais nova já está na fila
      if (r.ok) {
        setSave({ kind: 'saved' });
      } else {
        setSave({ kind: 'error', message: r.message ?? 'Não foi possível salvar o modo.' });
        if (storedRef.current) {
          latest.current = storedRef.current;
          setMode(storedRef.current);
        }
      }
    });
  };

  // O modo novo apareceu no cadastro salvo: passa a editar ele.
  useEffect(() => {
    const name = creating.current;
    if (id.current || name === 'no' || name === 'sending') return;
    const created = modes.find((m) => !known.current.includes(m.id) && m.name === name);
    if (!created) return;
    id.current = created.id;
    creating.current = 'no';
    latest.current = { ...latest.current, id: created.id };
    setMode(latest.current);
    onCreated(created.id);
    const again = pending.current;
    pending.current = null;
    if (again) persist(latest.current);
    else setSave({ kind: 'saved' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modes]);

  const flush = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    if (latest.current) persist(latest.current);
  };

  const commit = (change: (m: Mode) => Mode, debounce = false) => {
    if (!latest.current) return;
    const next = change(latest.current);
    latest.current = next;
    setMode(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (debounce)
      timer.current = setTimeout(() => {
        timer.current = null;
        persist(next);
      }, 600);
    else persist(next);
  };

  // Saiu da tela com o nome ainda sendo digitado: grava o que ficou.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);

  return { mode, save, commit, flush };
}

function ModeEditor({
  view,
  setup,
  initial,
  stored,
  onCreated,
  onRemoved,
}: {
  view: AgentView;
  setup: Setup;
  initial: Mode;
  stored: Mode | undefined;
  onCreated: (id: string) => void;
  onRemoved: () => void;
}) {
  const t = useTheme();
  const { editSetup } = useStore();
  const { mode, save, commit, flush } = useModeAutosave(view.agent.id, initial, stored, setup.modes, onCreated);
  const { open, toggle } = useAccordion();
  const [addingAudio, setAddingAudio] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const empty = modeChangesNothing(mode);

  const status = view.status;
  const liveDisplays = status?.displays ?? [];
  const liveAudio = status?.audio ?? [];
  const selfId = view.agent.agentId ?? '';
  const computerName = (id: string) => setup.computers.find((c) => c.id === id)?.name ?? 'Computador removido';

  // Telas
  const screens = mode.screens;
  const displays: { id: string; name: string; connected: boolean }[] = [
    ...liveDisplays.map((d) => ({ id: d.id, name: d.name, connected: true })),
    ...(screens?.on ?? []).filter((s) => !liveDisplays.some((d) => d.id === s.id)).map((s) => ({ id: s.id, name: s.name, connected: false })),
  ];
  // Sem nenhuma tela marcada, o modo volta a "Não mexer" (o PC não aceita uma lista vazia).
  const toggleScreen = (d: NamedRef) =>
    commit((m) => {
      const current = m.screens?.on ?? [];
      const has = current.some((s) => s.id === d.id);
      const on = has ? current.filter((s) => s.id !== d.id) : [...current, { id: d.id, name: d.name }];
      if (on.length === 0) return { ...m, screens: null };
      const primary = m.screens && on.some((s) => s.id === m.screens!.primary) ? m.screens.primary : null;
      return { ...m, screens: { on, primary } };
    });
  const screensValue = screens
    ? `${screens.on.length} de ${Math.max(displays.length, screens.on.length)} ligada${screens.on.length === 1 ? '' : 's'}`
    : 'Não mexer';

  // Som
  const audio = mode.audio ?? [];
  const audioChoices = liveAudio.filter((a) => !audio.some((x) => x.id === a.id));
  const moveAudio = (i: number, to: number) =>
    commit((m) => {
      const list = [...(m.audio ?? [])];
      [list[to], list[i]] = [list[i], list[to]];
      return { ...m, audio: list };
    });
  const removeAudio = (i: number) =>
    commit((m) => {
      const list = (m.audio ?? []).filter((_, k) => k !== i);
      return { ...m, audio: list.length > 0 ? list : null };
    });
  const addAudio = (a: NamedRef) => commit((m) => ({ ...m, audio: [...(m.audio ?? []), { id: a.id, name: a.name }] }));
  const audioValue = audio.length === 0 ? 'Não mexer' : audio.length === 1 ? audioShort(audio[0].name) : `${audioShort(audio[0].name)} +${audio.length - 1}`;

  // Tecla
  const hotkeyState =
    mode.id && mode.hotkey ? status?.hotkeys?.find((h) => h.modeId === mode.id && h.hotkey.toLowerCase() === mode.hotkey!.toLowerCase()) : undefined;
  const hotkeyError = hotkeyState && !hotkeyState.registered ? (hotkeyState.error ?? `Não foi possível registrar ${hotkeyState.hotkey}.`) : null;

  const warnings = modeWarnings(
    mode,
    setup,
    selfId,
    liveDisplays.map((d) => d.id),
  );
  const problem = modeProblem(mode);

  const confirmRemove = async () => {
    setRemoveError(null);
    const result = await editSetup(view.agent.id, (s) => removeMode(s, mode.id));
    if (result.ok) onRemoved();
    else setRemoveError(result.message ?? 'Não foi possível remover o modo.');
  };

  return (
    <>
      {save.kind === 'error' && (
        <Group>
          <Cell>
            <Note tone="red" style={{ marginTop: 0 }}>
              {save.message}
            </Note>
          </Cell>
        </Group>
      )}
      {empty && (
        <Group>
          <Cell>
            <Note tone="label" style={{ marginTop: 0 }}>
              Escolha o que este modo muda (monitores, telas, som ou Steam). Ele é salvo sozinho a partir daí.
            </Note>
          </Cell>
        </Group>
      )}
      <Group header="Nome">
        <Cell style={styles.nameCell}>
          <TextInput
            value={mode.name}
            onChangeText={(name) => commit((m) => ({ ...m, name }), true)}
            onBlur={flush}
            onSubmitEditing={flush}
            returnKeyType="done"
            placeholder="Ex.: Jogar na TV"
            placeholderTextColor={t.colors.tertiary}
            autoCapitalize="sentences"
            accessibilityLabel="Nome do modo"
            style={[t.type.body, styles.nameInput, { color: t.colors.label }]}
          />
        </Cell>
      </Group>
      <SaveStatus state={save.kind === 'error' ? { kind: 'idle' } : save} />

      <Group header="O que o modo faz" footer={problem && !empty && mode.name.trim() ? problem : undefined}>
        <Disclosure title="Computador" value={computerName(mode.computerId)} open={open === 'computer'} onToggle={() => toggle('computer')}>
          {setup.computers.map((c) => (
            <OptionRow key={c.id} title={c.name} selected={mode.computerId === c.id} onPress={() => commit((m) => ({ ...m, computerId: c.id }))} />
          ))}
        </Disclosure>

        {setup.monitors.map((mon) => {
          const options = setup.computers.filter((c) => mon.inputs[c.id] != null);
          const to = mode.desk[mon.id];
          // Mesma regra do agente: tela da mesa ligada por um modo do PC mostra o PC, mesmo sem escolha aqui.
          const implied = mode.computerId === selfId && mon.inputs[selfId] != null && !!screens?.on.some((s) => s.id === mon.id);
          const unset = implied ? `Automático (${computerName(selfId)})` : 'Não mexer';
          return (
            <Disclosure
              key={mon.id}
              title={mon.model}
              value={to === undefined ? unset : computerName(to)}
              open={open === `desk:${mon.id}`}
              onToggle={() => toggle(`desk:${mon.id}`)}
            >
              <OptionRow
                title={unset}
                selected={to === undefined}
                onPress={() =>
                  commit((m) => {
                    const desk = { ...m.desk };
                    delete desk[mon.id];
                    return { ...m, desk };
                  })
                }
              />
              {options.map((c) => (
                <OptionRow key={c.id} title={c.name} selected={to === c.id} onPress={() => commit((m) => ({ ...m, desk: { ...m.desk, [mon.id]: c.id } }))} />
              ))}
            </Disclosure>
          );
        })}

        <Disclosure title="Telas do PC" value={screensValue} open={open === 'screens'} onToggle={() => toggle('screens')}>
          <OptionRow title="Não mexer" selected={!screens} onPress={() => commit((m) => ({ ...m, screens: null }))} />
          <SubHeader>Ficam ligadas</SubHeader>
          {displays.map((d) => (
            <OptionRow
              key={d.id}
              title={d.name}
              subtitle={d.connected ? undefined : 'Não conectada'}
              selected={!!screens?.on.some((s) => s.id === d.id)}
              onPress={() => toggleScreen(d)}
            />
          ))}
          {displays.length === 0 && <SectionNote>O PC não informou as telas agora.</SectionNote>}
          {screens && screens.on.length >= 2 && (
            <>
              <SubHeader>Tela principal</SubHeader>
              {screens.on.map((s) => (
                <OptionRow
                  key={s.id}
                  title={s.name}
                  selected={(screens.primary ?? screens.on[0].id) === s.id}
                  onPress={() => commit((m) => (m.screens ? { ...m, screens: { ...m.screens, primary: s.id } } : m))}
                />
              ))}
            </>
          )}
          <SectionNote>As telas marcadas ficam ligadas no Windows; as outras desligam.</SectionNote>
        </Disclosure>

        <Disclosure
          title="Som do PC"
          value={audioValue}
          open={open === 'audio'}
          onToggle={() => {
            setAddingAudio(false);
            toggle('audio');
          }}
        >
          <SubHeader>Saídas de som (em ordem de preferência)</SubHeader>
          {audio.length === 0 && <OptionRow title="Não mexer no som" disabled />}
          {audio.map((a, i) => (
            <OptionRow
              key={a.id}
              title={`${i + 1}. ${audioShort(a.name)}`}
              trailing={
                <View style={styles.actions}>
                  {audio.length > 1 && (
                    <>
                      <IconButton icon="chevron-up" label={`Subir ${audioShort(a.name)}`} disabled={i === 0} onPress={() => moveAudio(i, i - 1)} />
                      <IconButton
                        icon="chevron-down"
                        label={`Descer ${audioShort(a.name)}`}
                        disabled={i === audio.length - 1}
                        onPress={() => moveAudio(i, i + 1)}
                      />
                    </>
                  )}
                  <IconButton icon="remove-circle" color={t.colors.red} label={`Remover ${audioShort(a.name)}`} onPress={() => removeAudio(i)} />
                </View>
              }
            />
          ))}
          <OptionRow
            title="Adicionar saída…"
            leading={<Ionicons name="add-circle" size={22} color={t.colors.green} style={styles.leading} />}
            onPress={() => setAddingAudio((v) => !v)}
          />
          {addingAudio && (
            <>
              {audioChoices.length === 0 && <SectionNote>Nenhuma outra saída no PC agora.</SectionNote>}
              {audioChoices.map((a) => (
                <OptionRow
                  key={a.id}
                  title={audioShort(a.name)}
                  subtitle={a.state === 'active' ? undefined : 'Desconectada'}
                  onPress={() => {
                    addAudio(a);
                    setAddingAudio(false);
                  }}
                />
              ))}
            </>
          )}
          <SectionNote>O PC usa a primeira saída da lista que estiver disponível.</SectionNote>
        </Disclosure>

        <Disclosure
          title="Steam Big Picture"
          value={mode.steam ? STEAM_LABEL[mode.steam] : 'Não mexer'}
          open={open === 'steam'}
          onToggle={() => toggle('steam')}
        >
          <OptionRow title="Não mexer" selected={mode.steam === null} onPress={() => commit((m) => ({ ...m, steam: null }))} />
          <OptionRow title="Abrir" selected={mode.steam === 'open'} onPress={() => commit((m) => ({ ...m, steam: 'open' }))} />
          <OptionRow title="Fechar" selected={mode.steam === 'close'} onPress={() => commit((m) => ({ ...m, steam: 'close' }))} />
        </Disclosure>

        <Disclosure
          title="Tecla de atalho"
          value={mode.hotkey ?? 'Nenhuma'}
          valueTone={hotkeyError ? 'red' : undefined}
          open={open === 'hotkey'}
          onToggle={() => toggle('hotkey')}
        >
          {hotkeyError && <SectionNote tone="red">{hotkeyError}</SectionNote>}
          <OptionRow title="Nenhuma" selected={mode.hotkey === null} onPress={() => commit((m) => ({ ...m, hotkey: null }))} />
          {HOTKEY_OPTIONS.map((key) => {
            const owner = setup.modes.find((o) => o.id !== mode.id && o.hotkey?.toLowerCase() === key.toLowerCase());
            return (
              <OptionRow
                key={key}
                title={key}
                subtitle={owner ? `Usada por ${owner.name}` : undefined}
                selected={mode.hotkey?.toLowerCase() === key.toLowerCase()}
                disabled={!!owner}
                onPress={() => commit((m) => ({ ...m, hotkey: key }))}
              />
            );
          })}
          <SectionNote>Funciona com o PC ligado, também dentro de jogos. Programe o teclado de macro ou o mouse para mandar esta combinação.</SectionNote>
        </Disclosure>
      </Group>

      {warnings.length > 0 && (
        <Group header="Atenção">
          {warnings.map((w) => (
            <Cell key={w.monitorId}>
              <Note tone="orange" style={{ marginTop: 0 }}>
                {w.text}
              </Note>
              {w.fix && (
                <SecondaryButton
                  title={w.fix.label}
                  onPress={() => {
                    const to = w.fix!.computerId;
                    commit((m) => ({ ...m, desk: { ...m.desk, [w.monitorId]: to } }));
                  }}
                  style={{ marginTop: 8 }}
                />
              )}
            </Cell>
          ))}
        </Group>
      )}

      {stored && (
        <Group footer={removeError ?? undefined}>
          {removing ? (
            <Cell>
              <Note
                tone="label"
                style={{ marginTop: 0 }}
              >{`Remover o modo "${stored.name}"? Atalhos e botões que usam o id "${stored.id}" param de funcionar.`}</Note>
              <ButtonRow>
                <SecondaryButton title="Cancelar" onPress={() => setRemoving(false)} style={{ flex: 1 }} />
                <DestructiveButton title="Remover" onPress={confirmRemove} style={{ flex: 1 }} />
              </ButtonRow>
            </Cell>
          ) : (
            <Row title="Remover modo" destructive onPress={() => setRemoving(true)} accessory="none" />
          )}
        </Group>
      )}
    </>
  );
}

/** Ajustes → Modos → um modo: cada mudança salva sozinha no PC. Modo novo é rascunho até mudar algo. */
export function ModeEditorScreen({ route, navigation }: AjustesProps<'Modo'>) {
  const { views } = useStore();
  const { agentId, modeId } = route.params;
  const view = views.find((v) => v.agent.id === agentId);
  const setup = view?.setup;
  const stored = modeId ? setup?.modes.find((m) => m.id === modeId) : undefined;
  const removed = useRef(false);
  const [initial, setInitial] = useState<Mode | null>(null);
  const start =
    initial ??
    (modeId
      ? (stored ?? null)
      : setup
        ? { ...emptyMode(view?.agent.agentId ?? ''), name: newModeName(setup.modes), hotkey: nextFreeHotkey(setup.modes) }
        : null);
  useEffect(() => {
    if (!initial && start) setInitial(start);
  }, [initial, start]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: stored?.name || (modeId ? 'Modo' : 'Novo modo') });
  }, [navigation, stored, modeId]);

  const showEditor = view && setup && start && (!modeId || stored);
  return (
    <Screen>
      {showEditor ? (
        <ModeEditor
          view={view}
          setup={setup}
          initial={start}
          stored={stored}
          onCreated={(id) => navigation.setParams({ modeId: id })}
          onRemoved={() => {
            removed.current = true;
            navigation.goBack();
          }}
        />
      ) : (
        <Group>
          <Cell>
            <Note style={{ marginTop: 0 }}>{removed.current ? 'Modo removido.' : (view?.error ?? 'Este modo não está mais no cadastro do PC.')}</Note>
          </Cell>
        </Group>
      )}
    </Screen>
  );
}

function AgentModes({ view, showName, onOpen, onNew }: { view: AgentView; showName: boolean; onOpen: (modeId: string) => void; onNew: () => void }) {
  const t = useTheme();
  const setup = view.setup;
  const header = showName ? view.agent.name : undefined;

  if (!setup) {
    return (
      <Group header={header}>
        <Cell>
          <Note tone={view.error ? 'red' : undefined} style={{ marginTop: 0 }}>
            {view.error ?? 'Sem resposta do computador. Abra o SwitchMonitor no PC.'}
          </Note>
        </Cell>
      </Group>
    );
  }

  const active = view.status?.activeModes ?? [];
  return (
    <Group header={header}>
      {setup.modes.map((m) => (
        <Row
          key={m.id}
          title={m.name}
          subtitle={isDeskPosition(m, setup) ? 'Posição da Mesa' : undefined}
          value={active.includes(m.id) ? 'Ativo' : (m.hotkey ?? undefined)}
          onPress={() => onOpen(m.id)}
        />
      ))}
      <Row icon="add" iconColor={t.colors.tint} title="Novo modo" onPress={onNew} accessory="none" />
    </Group>
  );
}

/** Ajustes → Modos: a lista de cada agente pareado; tocar abre o modo, "Novo modo" abre um rascunho (salvo quando mudar algo). */
export function ModesScreen({ navigation }: AjustesProps<'Modos'>) {
  const { views } = useStore();

  return (
    <Screen>
      {views.map((v) => (
        <AgentModes
          key={v.agent.id}
          view={v}
          showName={views.length > 1}
          onOpen={(modeId) => navigation.navigate('Modo', { agentId: v.agent.id, modeId })}
          onNew={() => navigation.navigate('Modo', { agentId: v.agent.id, modeId: null })}
        />
      ))}
      <Note style={{ marginHorizontal: 16, marginTop: -16 }}>Um modo deixa tudo pronto num toque: monitores da mesa, telas do PC, som e Steam.</Note>
    </Screen>
  );
}

const styles = StyleSheet.create({
  nameCell: { paddingVertical: 0 },
  nameInput: { minHeight: 44, paddingVertical: 10 },
  subHeader: { marginLeft: 28, marginRight: 16, marginTop: 10, marginBottom: 2 },
  sectionNote: { marginLeft: 28, marginRight: 16, marginBottom: 6 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  leading: { marginRight: 10 },
});
