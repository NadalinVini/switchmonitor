import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { ModeFacts, modeIcon } from '../components/ModeFacts';
import { confirmDestructive } from '../confirm';
import { isDemo } from '../demo/montar';
import { error as hapticError, success, tapLight } from '../feedback';
import { audioShort, emptyMode, isDeskPosition, modeChangesNothing, modeProblem, modeWarnings, shortModel, tvActionOf, tvActions, tvSummary, withTvAction } from '../modes';
import type { AjustesProps } from '../navigation';
import { modosDoPainel } from '../painel';
import { audioIcon, ChoiceTiles, kindIcon, KeyPicker, PickerBody, PickerLabel, RankBadge, screenIcon, UseNow } from '../pickers';
import { nextFreeHotkey, removeMode, upsertMode } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { AgentAudioDevice, Mode, NamedRef, Setup, TvAction } from '../types';
import {
  Cell,
  Disclosure,
  Group,
  Note,
  OptionRow,
  Row,
  SaveStatus,
  Screen,
  SecondaryButton,
  SegmentedControl,
  useAccordion,
  type SaveState,
} from '../ui';
import { tvName, useTv } from '../useTv';

const BIG_PICTURE_LABEL = { open: 'Abrir', close: 'Fechar' } as const;
/** Chave do bloco "Não mexer". */
const KEEP = 'keep';
const TV_LABEL = { on: 'Ligar', off: 'Desligar' } as const;
const TV_TILES = [
  { key: KEEP, label: 'Não mexer', icon: 'remove-outline' as const },
  { key: 'on', label: TV_LABEL.on, detail: 'e mostrar o PC', icon: 'tv-outline' as const },
  { key: 'off', label: TV_LABEL.off, icon: 'power-outline' as const },
];
const BIG_PICTURE_TILES = [
  { key: KEEP, label: 'Não mexer', icon: 'remove-outline' as const },
  { key: 'open', label: BIG_PICTURE_LABEL.open, icon: 'game-controller-outline' as const },
  { key: 'close', label: BIG_PICTURE_LABEL.close, icon: 'close-outline' as const },
];

/** Com a lista de som aberta, relê as saídas a cada tanto (a saída HDMI de uma tela aparece segundos depois de ela ligar). */
const AUDIO_REFRESH_MS = 3000;

/** "Novo modo", "Novo modo 2"… o primeiro nome livre. */
function newModeName(modes: Mode[]): string {
  const taken = new Set(modes.map((m) => m.name.trim().toLowerCase()));
  let name = 'Novo modo';
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `Novo modo ${n}`;
  return name;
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

/**
 * Saídas de som do PC enquanto `active` (a lista aberta e o PC no ar), mais frescas que o /status. null = use o /status.
 * Uma leitura que falha mantém a lista anterior; uma que ficou para trás de outra mais nova é descartada.
 */
function useLiveAudio(agentLocalId: string, active: boolean) {
  const { listAudio } = useStore();
  const [devices, setDevices] = useState<AgentAudioDevice[] | null>(null);
  const ticket = useRef(0);
  const load = useCallback(async () => {
    const mine = ++ticket.current;
    const list = await listAudio(agentLocalId).catch(() => null);
    if (list && mine === ticket.current) setDevices(list);
  }, [listAudio, agentLocalId]);

  useEffect(() => {
    if (!active) return;
    void load();
    const timer = setInterval(load, AUDIO_REFRESH_MS);
    return () => {
      clearInterval(timer);
      ticket.current++;
      setDevices(null);
    };
  }, [active, load]);

  return { devices, reload: load };
}

function ModeEditor({
  view,
  setup,
  initial,
  stored,
  onCreated,
  onRemoved,
  onOpenTv,
}: {
  view: AgentView;
  setup: Setup;
  initial: Mode;
  stored: Mode | undefined;
  onCreated: (id: string) => void;
  onRemoved: () => void;
  onOpenTv: () => void;
}) {
  const t = useTheme();
  const { editSetup, chooseAudio, applying } = useStore();
  const { mode, save, commit, flush } = useModeAutosave(view.agent.id, initial, stored, setup.modes, onCreated);
  const { open, toggle } = useAccordion();
  const [removeError, setRemoveError] = useState<string | null>(null);
  const empty = modeChangesNothing(mode);

  const status = view.status;
  const liveDisplays = status?.displays ?? [];
  const online = view.link === 'online';
  const { devices: freshAudio, reload: reloadAudio } = useLiveAudio(view.agent.id, open === 'audio' && online);
  const liveAudio = freshAudio ?? status?.audio ?? [];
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
    ? screens.on.length === 1
      ? `Só ${shortModel(screens.on[0].name)}`
      : `${screens.on.length} ligadas`
    : 'Não mexer';

  // Som: tocar numa saída põe no fim da ordem; tocar de novo tira. Sem nenhuma, o modo não mexe no som.
  const audio = mode.audio ?? [];
  const outputs: { id: string; name: string; connected: boolean }[] = [
    ...audio.map((a) => ({ id: a.id, name: a.name, connected: liveAudio.some((x) => x.id === a.id && x.state === 'active') })),
    ...liveAudio.filter((a) => !audio.some((x) => x.id === a.id)).map((a) => ({ id: a.id, name: a.name, connected: a.state === 'active' })),
  ];
  const toggleAudio = (a: NamedRef) => {
    tapLight();
    commit((m) => {
      const list = m.audio ?? [];
      const next = list.some((x) => x.id === a.id) ? list.filter((x) => x.id !== a.id) : [...list, { id: a.id, name: a.name }];
      return { ...m, audio: next.length > 0 ? next : null };
    });
  };
  // "Usar agora": troca a saída do PC na hora. É avulso: não grava nada no modo.
  const [usingId, setUsingId] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const applyNow = async (a: NamedRef) => {
    tapLight();
    setUsingId(a.id);
    setAudioError(null);
    const r = await chooseAudio(view.agent.id, { id: a.id, name: a.name }, null);
    if (r.ok) {
      success();
      await reloadAudio();
    } else {
      hapticError();
      setAudioError(r.message);
    }
    setUsingId(null);
  };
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
  // Um agente anterior à 0.9.0 devolve os modos sem o campo `hydra` e o descarta ao salvar.
  const hydraSupported = setup.modes.every((m) => m.hydra !== undefined);
  // O mesmo com a TV, antes da 0.10.0. Sem resposta sobre a TV, as opções continuam: quem decide é o PC.
  const { state: tv } = useTv(view.agent.id);
  const tvSupported = tv.kind !== 'unsupported' && setup.modes.every((m) => m.tv !== undefined);
  const tvs = tv.kind === 'ready' ? tv.tvs : [];
  const tvRefused = tvs.some((x) => x.needsPairing);
  const tvMissing = tv.kind === 'ready' && (tvs.length === 0 || tvRefused);
  // Com mais de uma TV, uma escolha para cada. O campo de uma TV só vale para a primeira da lista.
  const manyTvs = tv.kind === 'ready' && tv.several && tvs.length > 1;
  const tvIds = tvs.map((x) => x.id ?? '');
  const onlyTv = tvIds[0] ?? '';
  const tvAction = (id: string) => tvActionOf(mode, id, tvIds);
  const chooseTv = (id: string, key: string) => commit((m) => withTvAction(m, id, key === KEEP ? null : (key as TvAction), tvIds));
  // Sem nenhuma TV conectada, qualquer ação que sobrou no modo aparece, para a pessoa poder tirá-la.
  const oneAction = tvIds.length === 0 ? (tvActions(mode)[0]?.action ?? null) : tvAction(onlyTv);
  const tvValue = manyTvs && tvActions(mode).length > 1 ? tvSummary(mode)! : manyTvs ? (tvActions(mode)[0] ? TV_LABEL[tvActions(mode)[0].action] : 'Não mexer') : oneAction ? TV_LABEL[oneAction] : 'Não mexer';

  const confirmRemove = async () => {
    if (!stored) return;
    const yes = await confirmDestructive({
      title: `Excluir o modo "${stored.name}"?`,
      message: 'A tecla, os Atalhos do iPhone e os botões que usam este modo deixam de funcionar. Aqui não dá para desfazer.',
      action: 'Excluir',
    });
    if (!yes) return;
    setRemoveError(null);
    const result = await editSetup(view.agent.id, (s) => removeMode(s, mode.id));
    if (result.ok) onRemoved();
    else setRemoveError(result.message ?? 'Não foi possível excluir o modo.');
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
      {empty && <Note style={styles.intro}>Escolha pelo menos uma coisa para o modo mudar. Ele é salvo sozinho a partir daí.</Note>}
      <Group>
        <Cell style={styles.nameCell}>
          <TextInput
            value={mode.name}
            onChangeText={(name) => commit((m) => ({ ...m, name }), true)}
            onBlur={flush}
            onSubmitEditing={flush}
            returnKeyType="done"
            clearButtonMode="while-editing"
            placeholder="Nome do modo"
            placeholderTextColor={t.colors.tertiary}
            autoCapitalize="sentences"
            accessibilityLabel="Nome do modo"
            style={[t.type.title, styles.nameInput, { color: t.colors.label }]}
          />
        </Cell>
        <Disclosure title="Computador do modo" value={computerName(mode.computerId)} open={open === 'computer'} onToggle={() => toggle('computer')}>
          <PickerBody>
            <ChoiceTiles
              tiles={setup.computers.map((c) => ({ key: c.id, label: c.name, icon: kindIcon(c.kind) }))}
              selected={[mode.computerId]}
              onPress={(id) => commit((m) => ({ ...m, computerId: id }))}
            />
          </PickerBody>
        </Disclosure>
      </Group>
      <SaveStatus state={save.kind === 'error' ? { kind: 'idle' } : save} />

      <Group header="Qual computador aparece em cada monitor">
        {setup.monitors.map((mon) => {
          const to = mode.desk[mon.id];
          // Mesma regra do agente: tela da mesa ligada por um modo do PC mostra o PC, mesmo sem escolha aqui.
          const implied = mode.computerId === selfId && mon.inputs[selfId] != null && !!screens?.on.some((s) => s.id === mon.id);
          const unset = implied ? `${computerName(selfId)} (automático)` : 'Não mexer';
          return (
            <Disclosure
              key={mon.id}
              icon="desktop-outline"
              title={shortModel(mon.model)}
              value={to === undefined ? unset : computerName(to)}
              open={open === `desk:${mon.id}`}
              onToggle={() => toggle(`desk:${mon.id}`)}
            >
              <PickerBody>
                <ChoiceTiles
                  tiles={[
                    implied
                      ? { key: KEEP, label: 'Automático', detail: computerName(selfId), icon: 'flash-outline' as const }
                      : { key: KEEP, label: 'Não mexer', icon: 'remove-outline' as const },
                    ...setup.computers.filter((c) => mon.inputs[c.id] != null).map((c) => ({ key: c.id, label: c.name, icon: kindIcon(c.kind) })),
                  ]}
                  selected={[to ?? KEEP]}
                  onPress={(key) =>
                    commit((m) => {
                      const desk = { ...m.desk };
                      if (key === KEEP) delete desk[mon.id];
                      else desk[mon.id] = key;
                      return { ...m, desk };
                    })
                  }
                />
              </PickerBody>
            </Disclosure>
          );
        })}
      </Group>

      <Group header="No PC" footer={problem && !empty && mode.name.trim() ? problem : undefined}>
        <Disclosure icon="logo-windows" title="Telas do Windows" value={screensValue} open={open === 'screens'} onToggle={() => toggle('screens')}>
          <PickerBody>
            {displays.length === 0 ? (
              <Note style={{ marginTop: 0 }}>O PC não informou as telas agora.</Note>
            ) : (
              <ChoiceTiles
                multiple
                tiles={displays.map((d) => ({
                  key: d.id,
                  label: shortModel(d.name),
                  icon: screenIcon(d.name),
                  detail: !d.connected ? 'Não conectada' : !screens ? undefined : screens.on.some((s) => s.id === d.id) ? 'Liga' : 'Desliga',
                }))}
                selected={(screens?.on ?? []).map((s) => s.id)}
                onPress={(id) => toggleScreen(displays.find((d) => d.id === id)!)}
              />
            )}
            {!screens && displays.length > 0 && <Note style={styles.hint}>Toque nas telas que devem ficar ligadas. Sem escolha, o modo não mexe nelas.</Note>}
            {screens && screens.on.length >= 2 && (
              <>
                <PickerLabel>Tela principal</PickerLabel>
                <SegmentedControl
                  compact
                  segments={screens.on.map((s) => ({ key: s.id, label: shortModel(s.name) }))}
                  selected={screens.primary ?? screens.on[0].id}
                  onSelect={(id) => {
                    tapLight();
                    commit((m) => (m.screens ? { ...m, screens: { ...m.screens, primary: id } } : m));
                  }}
                />
              </>
            )}
          </PickerBody>
        </Disclosure>

        <Disclosure icon="volume-high" iconColor={t.colors.orange} title="Som" value={audioValue} open={open === 'audio'} onToggle={() => toggle('audio')}>
          {outputs.map((a) => {
            const rank = audio.findIndex((x) => x.id === a.id);
            return (
              <View key={a.id} style={styles.audioRow}>
                <View style={styles.audioOption}>
                  <OptionRow
                    title={audioShort(a.name)}
                    subtitle={[rank === 0 ? 'Preferida' : rank > 0 ? 'Reserva' : null, a.connected ? null : 'desconectada agora'].filter(Boolean).join(' · ') || undefined}
                    selected={rank >= 0}
                    leading={<Ionicons name={audioIcon(a.name)} size={22} color={rank >= 0 ? t.colors.tint : t.colors.secondary} style={styles.leading} />}
                    trailing={<RankBadge rank={rank >= 0 ? rank + 1 : null} />}
                    hideCheck
                    onPress={() => toggleAudio(a)}
                  />
                </View>
                {online && (
                  <UseNow
                    name={audioShort(a.name)}
                    inUse={liveAudio.some((x) => x.id === a.id && x.isDefault)}
                    available={a.connected}
                    busy={usingId === a.id}
                    disabled={usingId !== null || !!applying}
                    onPress={() => void applyNow(a)}
                  />
                )}
              </View>
            );
          })}
          {!!audioError && (
            <Note tone="red" style={styles.audioNote}>
              {audioError}
            </Note>
          )}
          <Note style={styles.audioNote}>
            {outputs.length === 0
              ? 'O PC não informou as saídas de som agora.'
              : audio.length === 0
                ? 'Toque nas saídas na ordem que prefere. Sem escolha, o modo não mexe no som.'
                : 'O PC usa a 1 e, se ela não estiver disponível, a próxima. Toque de novo para tirar.'}
            {online && outputs.length > 0 && ' "Usar agora" troca o som na hora, sem mudar o modo.'}
            {online && outputs.some((a) => !a.connected) && ' A saída de uma TV ou monitor só funciona com a tela ligada no Windows.'}
          </Note>
        </Disclosure>

        <Disclosure icon="power" iconColor={t.colors.green} title="Ligar ou desligar a TV" value={tvValue} open={open === 'tv'} onToggle={() => toggle('tv')}>
          <PickerBody>
            {!tvSupported ? (
              <Note style={{ marginTop: 0 }}>Atualize o SwitchMonitor do PC para usar a TV nos modos.</Note>
            ) : (
              <>
                {manyTvs &&
                  tvs.map((x) => (
                    <View key={x.id} style={{ marginBottom: 16 }}>
                      <PickerLabel>{tvName(x)}</PickerLabel>
                      <ChoiceTiles tiles={TV_TILES} selected={[tvAction(x.id!) ?? KEEP]} onPress={(key) => chooseTv(x.id!, key)} />
                    </View>
                  ))}
                {!manyTvs && (!tvMissing || oneAction) && (
                  <ChoiceTiles
                    tiles={TV_TILES}
                    selected={[oneAction ?? KEEP]}
                    onPress={(key) => chooseTv(onlyTv, key)}
                  />
                )}
                {tvMissing ? (
                  <>
                    <Note tone={oneAction ? 'orange' : 'secondary'} style={oneAction ? styles.hint : { marginTop: 0 }}>
                      {tvRefused ? 'A TV não aceita mais a conexão com o PC. Conecte de novo.' : 'Nenhuma TV conectada. Conecte uma TV LG para o modo ligá-la ou desligá-la.'}
                    </Note>
                    <SecondaryButton title="Conectar a TV" onPress={onOpenTv} style={{ marginTop: 10 }} />
                  </>
                ) : (
                  <Note style={styles.hint}>
                    {manyTvs
                      ? 'As TVs que ligam são o primeiro passo do modo, e as que desligam, o último. Uma TV só desliga se estiver mostrando o PC.'
                      : oneAction === 'on'
                      ? 'É o primeiro passo do modo: liga a TV pela rede e a põe na entrada do PC.'
                      : oneAction === 'off'
                        ? 'É o último passo do modo. A TV só desliga se estiver mostrando o PC.'
                        : 'Liga ou desliga a TV em si. Para usá-la como tela do PC, marque-a em Telas do Windows.'}
                  </Note>
                )}
              </>
            )}
          </PickerBody>
        </Disclosure>

        <Disclosure
          icon="logo-steam"
          iconColor={t.colors.gray}
          title="Steam Big Picture"
          value={mode.steam ? BIG_PICTURE_LABEL[mode.steam] : 'Não mexer'}
          open={open === 'steam'}
          onToggle={() => toggle('steam')}
        >
          <PickerBody>
            <ChoiceTiles
              tiles={BIG_PICTURE_TILES}
              selected={[mode.steam ?? KEEP]}
              onPress={(key) => commit((m) => ({ ...m, steam: key === KEEP ? null : (key as Mode['steam']) }))}
            />
          </PickerBody>
        </Disclosure>

        <Disclosure
          icon="game-controller"
          iconColor={t.colors.gray}
          title="Hydra Big Picture"
          value={mode.hydra ? BIG_PICTURE_LABEL[mode.hydra] : 'Não mexer'}
          open={open === 'hydra'}
          onToggle={() => toggle('hydra')}
        >
          <PickerBody>
            {hydraSupported ? (
              <ChoiceTiles
                tiles={BIG_PICTURE_TILES}
                selected={[mode.hydra ?? KEEP]}
                onPress={(key) => commit((m) => ({ ...m, hydra: key === KEEP ? null : (key as Mode['hydra']) }))}
              />
            ) : (
              <Note style={{ marginTop: 0 }}>Atualize o SwitchMonitor do PC para usar o Hydra nos modos.</Note>
            )}
          </PickerBody>
        </Disclosure>
      </Group>

      <Group>
        <Disclosure
          icon="keypad"
          iconColor={t.colors.gray}
          title="Tecla no PC"
          value={mode.hotkey ?? 'Nenhuma'}
          valueTone={hotkeyError ? 'red' : undefined}
          open={open === 'hotkey'}
          onToggle={() => toggle('hotkey')}
        >
          {hotkeyError && (
            <Note tone="red" style={styles.audioNote}>
              {hotkeyError}
            </Note>
          )}
          <KeyPicker
            value={mode.hotkey}
            ownerOf={(key) =>
              setup.modes.find((o) => o.id !== mode.id && o.hotkey?.toLowerCase() === key.toLowerCase())?.name ??
              (setup.power?.shutdownHotkey?.toLowerCase() === key.toLowerCase() ? 'Desligar o PC' : null)
            }
            onChange={(key) => commit((m) => ({ ...m, hotkey: key }))}
          />
          <Note style={styles.audioNote}>Funciona com o PC ligado, também dentro de jogos.</Note>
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
          <Row title="Excluir modo" destructive onPress={() => void confirmRemove()} accessory="none" />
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
          onOpenTv={() => navigation.navigate('Tv')}
          onRemoved={() => {
            removed.current = true;
            navigation.goBack();
          }}
        />
      ) : (
        <Group>
          <Cell>
            <Note style={{ marginTop: 0 }}>{removed.current ? 'Modo excluído.' : (view?.error ?? 'Este modo não está mais no cadastro do PC.')}</Note>
          </Cell>
        </Group>
      )}
    </Screen>
  );
}

function AgentModes({ view, showName, onOpen, onNew, onOrder, onReady }: { view: AgentView; showName: boolean; onOpen: (modeId: string) => void; onNew: () => void; onOrder: () => void; /** Ausente na demonstração, que já vem com eles. */ onReady?: () => void }) {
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
  const own = modosDoPainel(setup);
  const positions = setup.modes.filter((m) => isDeskPosition(m, setup));
  // Ativo: ícone verde e a palavra "Ativo".
  const state = (m: Mode, color: string) =>
    active.includes(m.id) ? { iconColor: t.colors.green, value: 'Ativo', valueTone: 'green' as const } : { iconColor: color };
  return (
    <>
      {own.length > 1 && (
        <Group header={header}>
          <Row icon="swap-vertical" title="Ordem dos modos" subtitle="O que vem primeiro na aba Telas" onPress={onOrder} />
        </Group>
      )}
      {own.length > 0 && (
        <Group header={own.length > 1 ? undefined : header}>
          {own.map((m) => (
            <Row key={m.id} icon={modeIcon(m)} title={m.name} detail={<ModeFacts mode={m} setup={setup} />} onPress={() => onOpen(m.id)} {...state(m, t.colors.tint)} />
          ))}
        </Group>
      )}
      <Group footer="Um modo deixa tudo pronto num toque: monitores, telas, som, TV, Steam e Hydra.">
        <Row icon="add" title="Novo modo" onPress={onNew} accessory="none" />
        {onReady && setup.monitors.length > 0 && <Row icon="sparkles-outline" title="Modos prontos" subtitle="Montados com o que o seu PC tem" onPress={onReady} />}
      </Group>
      {positions.length > 0 && (
        <Group header="Troca dos monitores" footer="Fazem o mesmo que tocar num monitor na aba Telas. Ficam aqui para você dar uma tecla a eles ou usá-los nos Atalhos.">
          {positions.map((m) => {
            const to = setup.computers.find((c) => c.id === Object.values(m.desk)[0]);
            return (
              <Row
                key={m.id}
                icon={kindIcon(to?.kind ?? 'windows')}
                title={m.name}
                subtitle={m.hotkey ?? undefined}
                onPress={() => onOpen(m.id)}
                {...state(m, t.colors.gray)}
              />
            );
          })}
        </Group>
      )}
    </>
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
          onOrder={() => navigation.navigate('Ordem', { agentId: v.agent.id })}
          onReady={isDemo(v.agent) ? undefined : () => navigation.navigate('Trazer', { agentId: v.agent.id, source: 'pronto' })}
        />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  nameCell: { paddingVertical: 0 },
  nameInput: { minHeight: 52, paddingVertical: 10 },
  intro: { marginHorizontal: 16, marginTop: 0, marginBottom: 16 },
  hint: { marginTop: 10 },
  audioNote: { marginHorizontal: 16, marginTop: 6, marginBottom: 8 },
  audioRow: { flexDirection: 'row', alignItems: 'center' },
  audioOption: { flex: 1 },
  leading: { width: 24, marginRight: 12 },
});
