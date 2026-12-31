import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { confirmDestructive } from '../confirm';
import { contar, useExcluirModos } from '../excluirModos';
import { error as hapticError, success, tapLight, warning } from '../feedback';
import { modeSummary, shortModel, stepLine } from '../modes';
import { computadoresDaMesa, destinosParaTodos, donoDoMonitor, modosDoPainel } from '../painel';
import { kindIcon } from '../pickers';
import type { ModeToAdd } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { RADIUS, useTheme } from '../theme';
import type { Mode, ModeRunResult, Setup, SetupMonitor } from '../types';
import { DestructiveButton, Note, PrimaryButton, SecondaryButton, type IconName } from '../ui';
import { CabecaDaFolha } from './Folha';
import { modeFacts, modeIcon } from './ModeFacts';

/** O que a janela da aba Telas mostra. */
export type Janela = { tipo: 'monitor'; monitorId: string } | { tipo: 'pc' } | { tipo: 'modos' } | { tipo: 'modo'; modeId: string; daLista: boolean } | { tipo: 'falha'; falha: ModeRunResult };

export type Energia = 'desligar' | 'reiniciar';

interface Props {
  view: AgentView;
  janela: Janela;
  /** Troca o que a janela aberta mostra. */
  ir: (janela: Janela) => void;
  /** Fecha esta janela; se a pessoa já abriu outra, não mexe nela. */
  fechar: () => void;
  /** Um pedido feito aqui deu errado. false = a janela já fechou, e o aviso apareceu na tela. */
  mostraErro: (texto: string) => boolean;
  /** Abre o editor em Ajustes; null = modo novo. */
  editar: (modeId: string | null) => void;
  onExcluidos: (removidos: ModeToAdd[]) => void;
  /** O PC aceitou desligar ou reiniciar. */
  onEnergia: (qual: Energia) => void;
}

export function JanelaDasTelas(props: Props) {
  const { view, janela, fechar } = props;
  const { setup } = view;
  if (janela.tipo === 'pc') return <DoPc {...props} />;
  if (janela.tipo === 'falha') return <DaFalha {...props} falha={janela.falha} />;
  if (janela.tipo === 'monitor') {
    const monitor = setup?.monitors.find((m) => m.id === janela.monitorId);
    return setup && monitor ? <DoMonitor key={monitor.id} {...props} setup={setup} monitor={monitor} /> : <Sumiu fechar={fechar} texto="Este monitor não está mais no cadastro do PC." />;
  }
  if (janela.tipo === 'modo') {
    const modo = setup?.modes.find((m) => m.id === janela.modeId);
    return setup && modo ? <DoModo key={modo.id} {...props} setup={setup} modo={modo} daLista={janela.daLista} /> : <Sumiu fechar={fechar} texto="Este modo não está mais no cadastro do PC." />;
  }
  return setup ? <DosModos {...props} setup={setup} /> : <Sumiu fechar={fechar} texto="Ainda estou lendo os dados do PC." />;
}

/** O que a janela mostrava saiu do cadastro (outro celular, ou o próprio PC). */
function Sumiu({ texto, fechar }: { texto: string; fechar: () => void }) {
  return <CabecaDaFolha titulo="Nada para mostrar" sub={texto} onFechar={fechar} />;
}

function DoMonitor({ view, setup, monitor, fechar, mostraErro }: Props & { setup: Setup; monitor: SetupMonitor }) {
  const t = useTheme();
  const { switchDesk, switchMonitor, applying } = useStore();
  /** 'um:<computador>' ou 'todos:<computador>' */
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const { dono, lembrado } = donoDoMonitor(monitor, view.status);
  const parado = !!applying || view.link !== 'online';
  const todos = destinosParaTodos(setup, view.status);

  const trocar = async (qual: string, computerId: string, todosJuntos: boolean) => {
    if (ocupado || parado) return;
    tapLight();
    setOcupado(qual);
    setErro(null);
    const r = todosJuntos ? await switchDesk(view.agent.id, computerId) : await switchMonitor(view.agent.id, monitor.id, computerId);
    setOcupado(null);
    if (r.ok) {
      success();
      fechar();
    } else {
      hapticError();
      const texto = r.message ?? 'Não deu certo.';
      if (mostraErro(texto)) setErro(texto);
    }
  };

  return (
    <>
      <CabecaDaFolha titulo={shortModel(monitor.model)} sub="Qual computador aparece nele?" onFechar={fechar} />
      <View style={styles.blocos}>
        {computadoresDaMesa(setup, [monitor]).map((c) => {
          const girando = ocupado === `um:${c.id}`;
          const marcado = ocupado?.startsWith('um:') ? girando : dono === c.id;
          return (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityLabel={c.name}
              accessibilityState={{ selected: marcado, busy: girando, disabled: parado }}
              disabled={parado || !!ocupado}
              onPress={() => void trocar(`um:${c.id}`, c.id, false)}
              style={({ pressed }) => [styles.bloco, { backgroundColor: marcado ? t.colors.tintFill : t.colors.fill, borderColor: marcado ? t.colors.tint : 'transparent', opacity: pressed ? 0.6 : parado ? 0.45 : 1 }]}
            >
              <View style={styles.blocoIcone}>
                {girando ? <ActivityIndicator color={t.colors.secondary} /> : <Ionicons name={kindIcon(c.kind)} size={34} color={marcado ? t.colors.tint : t.colors.secondary} />}
              </View>
              <Text numberOfLines={1} style={[t.type.headline, { color: t.colors.label }]}>
                {c.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {lembrado && !ocupado && <Note style={styles.nota}>O PC não conseguiu ler este monitor agora. Vale a última troca que ele mandou.</Note>}
      {!!erro && (
        <Note tone="red" style={styles.nota}>
          {erro}
        </Note>
      )}
      {todos.map((c) => (
        <SecondaryButton
          key={c.id}
          title={`Passar ${setup.monitors.filter((m) => m.inputs[c.id] != null).length === 2 ? 'os dois' : 'todos'} para o ${c.name}`}
          loading={ocupado === `todos:${c.id}`}
          disabled={parado || (!!ocupado && ocupado !== `todos:${c.id}`)}
          onPress={() => void trocar(`todos:${c.id}`, c.id, true)}
        />
      ))}
    </>
  );
}

/** Desligar e reiniciar. A própria janela é a confirmação: ela só abre por um toque e diz o que se perde. */
function DoPc({ view, fechar, mostraErro, onEnergia }: Props) {
  const { shutdownComputer, restartComputer, applying } = useStore();
  const [ocupado, setOcupado] = useState<Energia | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const parado = !!applying || view.link !== 'online';
  const nome = view.setup?.computers.find((c) => c.id === view.agent.agentId)?.name ?? view.agent.name;

  const pedir = async (qual: Energia) => {
    warning();
    setOcupado(qual);
    setErro(null);
    const r = await (qual === 'desligar' ? shutdownComputer : restartComputer)(view.agent.id);
    setOcupado(null);
    if (r.ok) {
      success();
      onEnergia(qual);
      fechar();
    } else {
      hapticError();
      const texto = r.message ?? 'Não deu certo.';
      if (mostraErro(texto)) setErro(texto);
    }
  };

  return (
    <>
      <CabecaDaFolha titulo={nome} sub="Os programas fecham sem salvar. Salve antes o que estiver aberto." onFechar={fechar} />
      <DestructiveButton title="Desligar o PC" icon="power" loading={ocupado === 'desligar'} disabled={parado || ocupado === 'reiniciar'} onPress={() => void pedir('desligar')} />
      <DestructiveButton title="Reiniciar o PC" icon="refresh" loading={ocupado === 'reiniciar'} disabled={parado || ocupado === 'desligar'} onPress={() => void pedir('reiniciar')} />
      {!!applying && <Note style={styles.nota}>Espere o modo terminar.</Note>}
      {!!erro && (
        <Note tone="red" style={styles.nota}>
          {erro}
        </Note>
      )}
    </>
  );
}

function Lista({ itens }: { itens: { chave: string; icone: IconName; cor?: string; texto: string }[] }) {
  const t = useTheme();
  return (
    <ScrollView style={[styles.lista, { backgroundColor: t.colors.cellBg }]} bounces={false}>
      {itens.map((i, n) => (
        <View key={i.chave} style={[styles.fato, n > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.colors.separator }]}>
          <Ionicons name={i.icone} size={21} color={i.cor ?? t.colors.secondary} />
          <Text style={[t.type.body, { color: t.colors.label, flex: 1 }]}>{i.texto}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function DoModo({ view, setup, modo, daLista, ir, fechar, editar, onExcluidos }: Props & { setup: Setup; modo: Mode; daLista: boolean }) {
  const { applyMode, applying } = useStore();
  const excluir = useExcluirModos();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const onExcluir = async () => {
    setOcupado(true);
    const r = await excluir(view.agent.id, [modo]);
    setOcupado(false);
    if (r.erro) {
      hapticError();
      setErro(r.erro);
    }
    if (!r.removidos) return;
    warning();
    fechar();
    onExcluidos(r.removidos);
  };

  return (
    <>
      <CabecaDaFolha titulo={modo.name} sub="O que muda" onFechar={fechar} voltar={daLista ? { titulo: 'Modos', onPress: () => ir({ tipo: 'modos' }) } : undefined} />
      <Lista itens={modeFacts(modo, setup).map((f) => ({ chave: f.text, icone: f.icon, texto: f.text }))} />
      {!!erro && (
        <Note tone="red" style={styles.nota}>
          {erro}
        </Note>
      )}
      <PrimaryButton
        title="Aplicar agora"
        disabled={!!applying || ocupado || view.link !== 'online'}
        onPress={() => {
          tapLight();
          fechar();
          void applyMode(view.agent.id, modo.id);
        }}
      />
      {/* Sem excluir com um modo sendo aplicado: se o som dele falhar, esta janela fecha, e o iPhone trava se a confirmação estiver por cima. */}
      <View style={styles.par}>
        <View style={{ flex: 1 }}>
          <SecondaryButton title="Editar" icon="create-outline" disabled={ocupado} onPress={() => editar(modo.id)} />
        </View>
        <View style={{ flex: 1 }}>
          <DestructiveButton title="Excluir" icon="trash-outline" loading={ocupado} disabled={!!applying} onPress={() => void onExcluir()} />
        </View>
      </View>
    </>
  );
}

/** Todos os modos: um toque aplica, o "i" abre os detalhes, e "Selecionar" marca vários para excluir. */
function DosModos({ view, setup, ir, fechar, editar, onExcluidos }: Props & { setup: Setup }) {
  const t = useTheme();
  const { applyMode, applying } = useStore();
  const excluir = useExcluirModos();
  const [marcados, setMarcados] = useState<string[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const modos = modosDoPainel(setup);
  const parado = !!applying || view.link !== 'online';
  // Um modo pode sumir do PC durante a seleção.
  const escolhidos = modos.filter((m) => marcados?.includes(m.id));

  const onExcluir = async () => {
    setOcupado(true);
    setErro(null);
    const r = await excluir(view.agent.id, escolhidos);
    setOcupado(false);
    if (r.erro) {
      hapticError();
      setErro(r.erro);
    }
    if (!r.removidos) return;
    warning();
    fechar();
    onExcluidos(r.removidos);
  };

  return (
    <>
      <CabecaDaFolha
        titulo="Modos"
        sub={marcados ? 'Marque os que quer excluir.' : 'Um toque aplica.'}
        onFechar={fechar}
        acao={modos.length > 0 ? { titulo: marcados ? 'Cancelar' : 'Selecionar', onPress: () => setMarcados(marcados ? null : []) } : undefined}
      />
      <ScrollView style={[styles.lista, styles.semMargem, { backgroundColor: t.colors.cellBg }]} bounces={false}>
        {modos.map((m, n) => {
          const sim = !!marcados?.includes(m.id);
          const emUso = !marcados && !!view.status?.activeModes.includes(m.id);
          const resumo = modeSummary(m, setup);
          return (
            <View key={m.id} style={[styles.linha, n > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.colors.separator }]}>
              <Pressable
                accessibilityRole={marcados ? 'checkbox' : 'button'}
                accessibilityLabel={marcados ? m.name : `Aplicar o modo ${m.name}`}
                accessibilityHint={emUso ? `Em uso. ${resumo}` : resumo}
                accessibilityState={marcados ? { checked: sim } : { disabled: parado, selected: emUso }}
                disabled={!marcados && parado}
                onPress={() => {
                  tapLight();
                  if (marcados) setMarcados(sim ? marcados.filter((id) => id !== m.id) : [...marcados, m.id]);
                  else {
                    fechar();
                    void applyMode(view.agent.id, m.id);
                  }
                }}
                style={({ pressed }) => [styles.linhaBotao, { opacity: pressed ? 0.5 : !marcados && parado ? 0.45 : 1 }]}
              >
                {marcados && <Ionicons name={sim ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={sim ? t.colors.tint : t.colors.tertiary} />}
                <Ionicons name={modeIcon(m)} size={22} color={t.colors.tint} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[t.type.body, { color: t.colors.label }]}>
                    {m.name}
                  </Text>
                  <Text numberOfLines={1} style={[t.type.caption, { color: t.colors.secondary }]}>
                    {resumo}
                  </Text>
                </View>
                {emUso && <Ionicons name="checkmark-circle" size={21} color={t.colors.green} />}
              </Pressable>
              {!marcados && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Ver, editar ou excluir ${m.name}`} onPress={() => ir({ tipo: 'modo', modeId: m.id, daLista: true })} style={({ pressed }) => [styles.info, { opacity: pressed ? 0.5 : 1 }]}>
                  <Ionicons name="information-circle-outline" size={24} color={t.colors.tint} />
                </Pressable>
              )}
            </View>
          );
        })}
      </ScrollView>
      {!!erro && (
        <Note tone="red" style={styles.nota}>
          {erro}
        </Note>
      )}
      {marcados ? (
        <DestructiveButton title={escolhidos.length > 0 ? `Excluir ${contar(escolhidos.length)}` : 'Excluir'} icon="trash-outline" loading={ocupado} disabled={escolhidos.length === 0 || !!applying} onPress={() => void onExcluir()} />
      ) : (
        <SecondaryButton title="Novo modo" onPress={() => editar(null)} />
      )}
    </>
  );
}

const PASSO: Record<'ok' | 'fail' | 'skip', { icone: IconName; cor: 'green' | 'red' | 'orange' }> = {
  ok: { icone: 'checkmark-circle', cor: 'green' },
  fail: { icone: 'alert-circle', cor: 'red' },
  skip: { icone: 'remove-circle', cor: 'orange' },
};

/** O que aconteceu em cada passo do modo que falhou, e como sair dali. */
function DaFalha({ view, falha, fechar }: Props & { falha: ModeRunResult }) {
  const t = useTheme();
  const { applyMode, applying, restartComputer } = useStore();
  const [reinicio, setReinicio] = useState<{ ok: boolean; message: string } | 'pedindo' | null>(null);
  // Depois de um PC bloqueado ou de telas que falharam: o caminho para sair sem o botão de energia.
  const travou = view.agent.kind === 'windows' && (falha.locked || falha.steps.some((s) => s.kind === 'screens' && s.status === 'fail'));

  const reiniciar = async () => {
    warning();
    const sim = await confirmDestructive({
      title: 'Reiniciar o PC agora?',
      message: 'Programas abertos, inclusive jogos, são fechados sem salvar. Use quando as telas não voltam.',
      action: 'Reiniciar',
    });
    if (!sim) return;
    setReinicio('pedindo');
    const r = await restartComputer(view.agent.id);
    if (r.ok) success();
    else hapticError();
    setReinicio(r);
  };

  return (
    <>
      <CabecaDaFolha titulo={falha.locked ? 'PC bloqueado' : 'Não deu tudo certo'} sub={falha.modeName} onFechar={fechar} />
      {!!falha.error && <Note tone="label" style={styles.nota}>{falha.error}</Note>}
      {falha.steps.length > 0 && !falha.locked && (
        <Lista itens={falha.steps.map((s, i) => ({ chave: `${s.kind}-${i}`, icone: PASSO[s.status].icone, cor: t.colors[PASSO[s.status].cor], texto: s.status === 'ok' ? s.label : stepLine(s) }))} />
      )}
      <PrimaryButton
        title="Tentar de novo"
        disabled={!!applying || view.link !== 'online'}
        onPress={() => {
          tapLight();
          fechar();
          void applyMode(view.agent.id, falha.modeId);
        }}
      />
      {travou && (
        <>
          <Note style={styles.nota}>Telas pretas mesmo trocando de modo? No teclado do PC, aperte Win+Ctrl+Shift+B. Se não resolver, reinicie por aqui.</Note>
          {reinicio !== null && reinicio !== 'pedindo' && (
            <Note tone={reinicio.ok ? 'green' : 'red'} style={styles.nota}>
              {reinicio.message}
            </Note>
          )}
          <DestructiveButton title="Reiniciar o PC" icon="refresh" loading={reinicio === 'pedindo'} disabled={!!applying || (reinicio !== null && reinicio !== 'pedindo' && reinicio.ok)} onPress={() => void reiniciar()} />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  blocos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  bloco: { flexGrow: 1, flexBasis: '45%', height: 116, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 8, borderRadius: RADIUS.large, borderCurve: 'continuous', borderWidth: 2 },
  blocoIcone: { height: 38, justifyContent: 'center' },
  nota: { marginTop: 0, marginHorizontal: 4 },
  lista: { flexGrow: 0, flexShrink: 1, borderRadius: RADIUS.large, borderCurve: 'continuous', paddingHorizontal: 16 },
  semMargem: { paddingRight: 0 },
  fato: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingVertical: 8 },
  linha: { flexDirection: 'row', alignItems: 'center' },
  linhaBotao: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6, paddingRight: 12 },
  info: { width: 52, height: 56, alignItems: 'center', justifyContent: 'center', marginLeft: -12 },
  par: { flexDirection: 'row', gap: 10 },
});
