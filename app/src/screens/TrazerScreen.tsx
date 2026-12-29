import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useDemo } from '../demo/demo';
import type { DemoWorld } from '../demo/montar';
import { convertModes, extraScreens, guessChoice, needsOf, soundOf, suggestionFor, type Choice, type RealPc } from '../demo/trazer';
import { error as hapticError, success } from '../feedback';
import { audioShort, shortModel, tvActions } from '../modes';
import type { AjustesProps } from '../navigation';
import { audioIcon, kindIcon } from '../pickers';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import { Cell, Disclosure, Group, Note, OptionRow, PrimaryButton, Row, Screen, useAccordion } from '../ui';
import { useTv } from '../useTv';

/** Com uma tela por escolher (a TV desligada pode não aparecer no Windows), relê o PC a cada tanto. */
const REREAD_MS = 5000;
const NOT_MINE = 'nao-tenho';

const count = (n: number) => (n === 1 ? '1 modo' : `${n} modos`);

export function realPcOf(view: AgentView): RealPc | null {
  if (!view.setup || !view.status || !view.agent.agentId) return null;
  return { selfId: view.agent.agentId, setup: view.setup, displays: view.status.displays ?? [], audio: view.status.audio ?? [] };
}

/** Junta o que a pessoa escolheu com os palpites para o resto. O som de uma tela acompanha a tela escolhida. */
function mergeChoice(source: DemoWorld, pc: RealPc, touched: Partial<Choice>): Choice {
  const guess = guessChoice(source, pc);
  const screens = { ...guess.screens, ...touched.screens };
  const monitors = { ...guess.monitors, ...touched.monitors };
  const audio = { ...guess.audio };
  for (const [demoId, realId] of Object.entries({ ...monitors, ...screens })) {
    const device = source.audio.find((a) => a.id.endsWith(demoId));
    if (device) audio[device.id] = soundOf(pc, realId);
  }
  return { monitors, computers: { ...guess.computers, ...touched.computers }, screens, audio: { ...audio, ...touched.audio } };
}

function Trazer({ view, pc: read, source, fromDemo, navigation }: { view: AgentView; pc: RealPc; source: DemoWorld; fromDemo: boolean; navigation: AjustesProps<'Trazer'>['navigation'] }) {
  const t = useTheme();
  const { editSetup, refresh, views } = useStore();
  const { open, toggle } = useAccordion();
  const { state: tv } = useTv(view.agent.id);
  // As TVs que o PC controla: com mais de uma, os modos guardam o id de cada.
  const pc = useMemo<RealPc>(() => (tv.kind === 'ready' && tv.several ? { ...read, tvs: tv.tvs.map((x) => ({ id: x.id ?? '', displayId: x.displayId ?? null })) } : read), [read, tv]);
  const [wanted, setWanted] = useState<string[]>(() => source.setup.modes.map((m) => m.id));
  const [touched, setTouched] = useState<Partial<Choice>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ names: string[]; silent: string[]; tvPending: string[]; needsTv: boolean } | null>(null);

  const choice = useMemo(() => mergeChoice(source, pc, touched), [source, pc, touched]);
  const needs = useMemo(() => needsOf(source, wanted), [source, wanted]);
  const preview = useMemo(() => convertModes(source, wanted, choice, pc), [source, wanted, choice, pc]);

  const nameOf = (id: string) =>
    source.setup.monitors.find((m) => m.id === id)?.model ?? source.setup.computers.find((c) => c.id === id)?.name ?? source.tvs.find((x) => x.displayId === id)?.name ?? id;
  const soundName = (id: string) => {
    const short = audioShort(source.audio.find((a) => a.id === id)?.name ?? id);
    return source.displays.some((d) => id.endsWith(d.id)) ? `Som: ${short}` : short;
  };
  const rows: { part: keyof Choice; id: string; title: string; icon: Parameters<typeof Row>[0]['icon']; options: { key: string; label: string; detail?: string }[] }[] = [
    ...needs.monitors
      .filter((id) => id in choice.monitors)
      .map((id) => ({ part: 'monitors' as const, id, title: nameOf(id), icon: 'desktop-outline' as const, options: pc.setup.monitors.map((m) => ({ key: m.id, label: shortModel(m.model) })) })),
    ...needs.computers.map((id) => ({
      part: 'computers' as const,
      id,
      title: nameOf(id),
      icon: kindIcon(source.setup.computers.find((c) => c.id === id)?.kind ?? 'windows'),
      options: [...pc.setup.computers.filter((c) => c.id !== pc.selfId).map((c) => ({ key: c.id, label: c.name })), { key: 'add', label: `Acrescentar ${nameOf(id)}`, detail: 'Ainda não está no cadastro do PC' }],
    })),
    ...needs.screens.map((id) => ({ part: 'screens' as const, id, title: nameOf(id), icon: 'tv-outline' as const, options: extraScreens(pc).map((d) => ({ key: d.id, label: d.name })) })),
    ...needs.audio.map((id) => ({
      part: 'audio' as const,
      id,
      title: soundName(id),
      icon: audioIcon(soundName(id)),
      options: pc.audio.map((a) => ({ key: a.id, label: audioShort(a.name), detail: a.state === 'active' ? undefined : 'Desconectada agora' })),
    })),
  ];
  const missing = rows.filter((r) => choice[r.part][r.id] === undefined);
  const waitingTv = missing.some((r) => r.part === 'screens');

  useFocusEffect(
    useCallback(() => {
      if (!waitingTv || created) return;
      const timer = setInterval(() => void refresh(), REREAD_MS);
      return () => clearInterval(timer);
    }, [waitingTv, created, refresh]),
  );

  const save = async () => {
    setBusy(true);
    setError(null);
    let names: string[] = [];
    let silent: string[] = [];
    let tvPending: string[] = [];
    // Sobre o cadastro que o PC tem na hora de gravar: se ele mudou, a conta é refeita.
    const r = await editSetup(view.agent.id, (setup) => {
      const result = convertModes(source, wanted, choice, { ...pc, setup });
      names = result.created;
      silent = result.silent;
      tvPending = result.tvPending;
      return result.setup;
    });
    setBusy(false);
    if (!r.ok) {
      hapticError();
      setError(r.message ?? 'Não foi possível gravar no PC.');
      return;
    }
    success();
    setCreated({ names, silent, tvPending, needsTv: source.setup.modes.some((m) => wanted.includes(m.id) && tvActions(m).length > 0) && needs.screens.some((id) => !!choice.screens[id]) });
  };

  if (created) {
    const others = views.filter((v) => v.agent.id !== view.agent.id && v.agent.kind === 'windows');
    const tvMissing = created.needsTv && tv.kind === 'ready' && (tv.tvs.length === 0 || tv.tvs.some((x) => x.needsPairing));
    return (
      <>
        <Group header={`${count(created.names.length)} no ${view.agent.name}`} footer="Nada foi aplicado ainda. Os modos já estão na aba Telas.">
          {created.names.map((n) => (
            <Row key={n} icon="checkmark" iconColor={t.colors.green} title={n} />
          ))}
        </Group>
        <Group header="Antes de usar" footer="Uma entrada errada deixa o monitor sem imagem.">
          <Row icon="desktop-outline" title="Conferir as entradas dos monitores" onPress={() => navigation.navigate('Monitores')} />
          {created.tvPending.length > 0 ? (
            <Row icon="tv-outline" title="Conectar as TVs" subtitle={`Depois, escolha o que ${created.tvPending.length === 1 ? `"${created.tvPending[0]}" faz` : 'esses modos fazem'} com cada uma, em Modos`} onPress={() => navigation.navigate('Tv')} />
          ) : (
            tvMissing && <Row icon="tv-outline" title="Conectar a TV" subtitle="Para o PC ligar e desligar a TV pela rede" onPress={() => navigation.navigate('Tv')} />
          )}
          {created.silent.length > 0 && (
            <Row
              icon="volume-high-outline"
              title={`Escolher o som de ${created.silent.join(' e ')}`}
              subtitle="O som da TV só aparece com ela em uso: aplique o modo uma vez e escolha a saída nele"
              onPress={() => navigation.navigate('Modos')}
            />
          )}
        </Group>
        <Group>
          <Row title="Ver os modos" accessory="none" onPress={() => navigation.getParent()?.navigate('TelasTab')} />
          {others.map((v) => (
            <Row key={v.agent.id} title={`Trazer também para ${v.agent.name}`} accessory="none" onPress={() => navigation.setParams({ agentId: v.agent.id, source: fromDemo ? 'demo' : 'pronto' })} />
          ))}
        </Group>
      </>
    );
  }

  return (
    <>
      <Note style={{ marginHorizontal: 16, marginTop: 0, marginBottom: 16 }}>
        {fromDemo ? `Os modos da demonstração viram modos do ${view.agent.name}. O que já existe nele não muda.` : `Modos montados com o que o ${view.agent.name} tem. O que já existe nele não muda.`}
      </Note>
      <Group header="Modos">
        {source.setup.modes.map((m) => {
          const why = preview.dropped.find((d) => d.name === m.name);
          const on = wanted.includes(m.id);
          return (
            <OptionRow
              key={m.id}
              title={m.name}
              subtitle={on && why ? `Não vai ser criado: ${why.reason}` : undefined}
              selected={on}
              onPress={() => setWanted((w) => (on ? w.filter((id) => id !== m.id) : [...w, m.id]))}
            />
          );
        })}
      </Group>
      {rows.length > 0 && (
        <Group header="O que é cada coisa no seu PC" footer={waitingTv ? 'A TV não aparece? Ligue-a na entrada do PC e espere uns segundos: a lista se atualiza sozinha.' : undefined}>
          {rows.map((r) => {
            const now = choice[r.part][r.id];
            // Som de uma tela que a pessoa tem, mas que o Windows só mostra com ela em uso.
            const later = r.part === 'audio' && now === null && [...Object.entries(choice.monitors), ...Object.entries(choice.screens)].some(([demoId, real]) => !!real && r.id.endsWith(demoId));
            const label = now === undefined ? 'Escolher' : now === null ? (later ? 'Escolher depois' : 'Não tenho') : (r.options.find((o) => o.key === now)?.label ?? 'Escolher');
            const key = `${r.part}:${r.id}`;
            const pick = (value: string | null) => {
              setTouched((c) => ({ ...c, [r.part]: { ...c[r.part], [r.id]: value } }));
              toggle(key);
            };
            return (
              <Disclosure key={key} icon={r.icon} title={r.title} value={label} valueTone={now === undefined ? 'orange' : 'secondary'} open={open === key} onToggle={() => toggle(key)}>
                {r.options.map((o) => (
                  <OptionRow key={o.key} title={o.label} subtitle={o.detail} selected={now === o.key} onPress={() => pick(o.key)} />
                ))}
                <OptionRow key={NOT_MINE} title={later ? 'Escolher depois' : 'Não tenho'} selected={now === null} onPress={() => pick(null)} />
              </Disclosure>
            );
          })}
        </Group>
      )}
      {!!error && <Note tone="red">{error}</Note>}
      <PrimaryButton
        title={missing.length > 0 ? `Falta escolher: ${missing[0].title}` : preview.created.length === 0 ? 'Nenhum modo para criar' : `Criar ${count(preview.created.length)}`}
        disabled={missing.length > 0 || preview.created.length === 0 || view.link !== 'online'}
        loading={busy}
        onPress={() => void save()}
      />
    </>
  );
}

/** Ajustes → Demonstração → Trazer, o convite depois de parear e "Modos prontos": cria no PC modos com os aparelhos dele. */
export function TrazerScreen({ route, navigation }: AjustesProps<'Trazer'>) {
  const { views } = useStore();
  const demo = useDemo();
  const { agentId, source: from } = route.params;
  const view = views.find((v) => v.agent.id === agentId);
  const read = useMemo(() => (view ? realPcOf(view) : null), [view]);
  // Uma leitura que falhou não pode desmontar a tela: as escolhas se perderiam, e o resultado de "Criar" também.
  const last = useRef<{ agentId: string; pc: RealPc } | null>(null);
  if (read) last.current = { agentId, pc: read };
  const pc = read ?? (last.current?.agentId === agentId ? last.current.pc : null);
  const ready = pc !== null;
  // Fixo enquanto a tela está aberta: o PC é relido várias vezes, e as escolhas não podem se perder.
  const source = useMemo(() => (!ready ? null : from === 'demo' ? demo.world() : suggestionFor(pc!)), [from, ready, agentId]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen>
      {view && pc && source ? (
        <Trazer key={`${agentId}:${from}`} view={view} pc={pc} source={source} fromDemo={from === 'demo'} navigation={navigation} />
      ) : (
        <Group>
          <Cell>
            <Note style={{ marginTop: 0 }}>{pc ? 'O PC ainda não tem monitores no cadastro.' : (view?.error ?? 'Lendo o PC…')}</Note>
          </Cell>
        </Group>
      )}
    </Screen>
  );
}
