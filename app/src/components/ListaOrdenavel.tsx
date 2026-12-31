import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { tapLight, tick, useReduceMotion } from '../feedback';
import { moverPara } from '../painel';
import { RADIUS, useTheme } from '../theme';

const ALTURA = 60;

export interface ItemOrdenavel {
  id: string;
  /** Lido pelo VoiceOver na alça. */
  nome: string;
}

/**
 * Lista que se ordena arrastando pela alça à direita. A linha acompanha o dedo, e as outras abrem espaço. `onOrdem` recebe os ids na ordem
 * nova quando o dedo solta. `onArrastando` serve para a tela parar de rolar enquanto isso.
 */
export function ListaOrdenavel<T extends ItemOrdenavel>({ itens, linha, onOrdem, onArrastando }: { itens: T[]; linha: (item: T, posicao: number) => ReactNode; onOrdem: (ids: string[]) => void; onArrastando: (sim: boolean) => void }) {
  const t = useTheme();
  const reduce = useReduceMotion();
  const vindos = itens.map((i) => i.id);
  const [ordem, setOrdem] = useState(vindos);
  const [ativo, setAtivo] = useState<string | null>(null);
  const ordemAtual = useRef(ordem);
  const arrastando = useRef<string | null>(null);
  /** A ordem de quando o dedo pegou. A do cadastro pode estar atrasada: uma gravação ainda a caminho. */
  const antes = useRef(ordem);
  const tops = useRef(new Map<string, Animated.Value>()).current;

  const mudarOrdem = (ids: string[]) => {
    ordemAtual.current = ids;
    setOrdem(ids);
  };

  // O cadastro mudou (gravou, falhou e voltou, ou outro celular mexeu): vale ele, menos no meio de um arrasto.
  const chave = vindos.join('\n');
  useEffect(() => {
    if (arrastando.current === null) mudarOrdem(chave.split('\n'));
  }, [chave]);

  const topo = (id: string, i: number) => {
    let v = tops.get(id);
    if (!v) tops.set(id, (v = new Animated.Value(i * ALTURA)));
    return v;
  };
  const assentar = (v: Animated.Value, para: number) => {
    if (reduce) v.setValue(para);
    else Animated.spring(v, { toValue: para, damping: 28, stiffness: 320, mass: 1, useNativeDriver: false }).start();
  };
  useEffect(() => {
    ordem.forEach((id, i) => {
      if (id !== ativo) assentar(topo(id, i), i * ALTURA);
    });
    // `assentar` e `topo` só dependem de refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordem, ativo, reduce]);

  const acoes = {
    pegar: (id: string) => {
      arrastando.current = id;
      antes.current = ordemAtual.current;
      setAtivo(id);
      onArrastando(true);
      tapLight();
    },
    mover: (id: string, y: number) => {
      tops.get(id)?.setValue(y);
      const para = Math.max(0, Math.min(ordemAtual.current.length - 1, Math.round(y / ALTURA)));
      if (ordemAtual.current.indexOf(id) === para) return;
      tick();
      mudarOrdem(moverPara(ordemAtual.current, id, para));
    },
    soltar: () => {
      arrastando.current = null;
      setAtivo(null);
      onArrastando(false);
      if (ordemAtual.current.join('\n') !== antes.current.join('\n')) onOrdem(ordemAtual.current);
    },
    passo: (id: string, quanto: number) => {
      const nova = moverPara(ordemAtual.current, id, ordemAtual.current.indexOf(id) + quanto);
      if (nova.join('\n') === ordemAtual.current.join('\n')) return;
      mudarOrdem(nova);
      onOrdem(nova);
    },
  };
  const acoesRef = useRef(acoes);
  acoesRef.current = acoes;

  const porId = new Map(itens.map((i) => [i.id, i]));
  return (
    <View style={[styles.lista, { height: ordem.length * ALTURA, backgroundColor: t.colors.cellBg }]}>
      {/* Na ordem do cadastro, e não na nova: mudar um filho de lugar no meio do arrasto cancelaria o toque. */}
      {itens.map((item) => {
        const i = ordem.indexOf(item.id);
        if (i < 0 || !porId.has(item.id)) return null;
        const pego = ativo === item.id;
        return (
          <Animated.View
            key={item.id}
            style={[
              styles.linha,
              { top: topo(item.id, i), backgroundColor: t.colors.cellBg },
              i === 0 && styles.primeira,
              i === ordem.length - 1 && styles.ultima,
              pego ? [styles.pega, { backgroundColor: t.dark ? '#2C2C2E' : t.colors.cellBg }] : i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.colors.separator },
            ]}
          >
            <View style={{ flex: 1 }}>{linha(item, i)}</View>
            <Alca nome={item.nome} posicao={i} total={ordem.length} id={item.id} acoes={acoesRef} />
          </Animated.View>
        );
      })}
    </View>
  );
}

interface Acoes {
  pegar: (id: string) => void;
  mover: (id: string, y: number) => void;
  soltar: () => void;
  passo: (id: string, quanto: number) => void;
}

function Alca({ id, nome, posicao, total, acoes }: { id: string; nome: string; posicao: number; total: number; acoes: { current: Acoes } }) {
  const t = useTheme();
  const inicio = useRef(0);
  const lugar = useRef(posicao);
  lugar.current = posicao;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // A rolagem da tela não toma o dedo no meio do arrasto.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          inicio.current = lugar.current * ALTURA;
          acoes.current.pegar(id);
        },
        onPanResponderMove: (_e, g) => acoes.current.mover(id, inicio.current + g.dy),
        onPanResponderRelease: () => acoes.current.soltar(),
        onPanResponderTerminate: () => acoes.current.soltar(),
      }),
    [id, acoes],
  );
  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`Posição de ${nome}`}
      accessibilityValue={{ text: `${posicao + 1} de ${total}` }}
      accessibilityActions={[{ name: 'increment', label: 'Mover para cima' }, { name: 'decrement', label: 'Mover para baixo' }]}
      onAccessibilityAction={(e) => acoes.current.passo(id, e.nativeEvent.actionName === 'increment' ? -1 : 1)}
      style={styles.alca}
    >
      <Ionicons name="reorder-three" size={28} color={t.colors.tertiary} />
    </View>
  );
}

const styles = StyleSheet.create({
  lista: { borderRadius: RADIUS.large, borderCurve: 'continuous' },
  linha: { position: 'absolute', left: 0, right: 0, height: ALTURA, flexDirection: 'row', alignItems: 'center', borderCurve: 'continuous' },
  primeira: { borderTopLeftRadius: RADIUS.large, borderTopRightRadius: RADIUS.large },
  ultima: { borderBottomLeftRadius: RADIUS.large, borderBottomRightRadius: RADIUS.large },
  pega: { zIndex: 1, borderRadius: RADIUS.large, shadowColor: 'black', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  alca: { width: 60, height: ALTURA, alignItems: 'center', justifyContent: 'center' },
});
