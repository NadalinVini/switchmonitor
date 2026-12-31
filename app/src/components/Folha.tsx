import { Ionicons } from '@expo/vector-icons';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View, type GestureResponderHandlers } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReduceMotion } from '../feedback';
import { useTheme } from '../theme';

/** Arrastou isto para baixo (ou soltou com esta velocidade, em px/ms): fecha. */
const DISTANCIA = 90;
const VELOCIDADE = 0.6;

/** O arrasto que fecha a janela. Vale só no puxador e no título: no corpo, o dedo rola a lista. */
const Arrasto = createContext<GestureResponderHandlers>({});

/**
 * Janela que sobe de baixo, da altura do conteúdo. Fecha no X, tocando fora ou arrastando para baixo. O conteúdo pode mudar com ela aberta
 * (de uma lista para os detalhes de um item): há sempre uma janela só, porque o iPhone não abre um Modal enquanto outro fecha.
 * `onSumiu`: saiu mesmo da tela, e outro Modal já pode abrir.
 */
export function Folha({ aberta, onFechar, onSumiu, children }: { aberta: boolean; onFechar: () => void; onSumiu?: () => void; children: ReactNode }) {
  const t = useTheme();
  const reduce = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { height: janela } = useWindowDimensions();
  const [montada, setMontada] = useState(aberta);
  const y = useRef(new Animated.Value(janela)).current; // 0 = aberta; altura = escondida embaixo
  const veu = useRef(new Animated.Value(0)).current;
  const altura = useRef(0);
  const entrou = useRef(false);
  // Durante a saída, continua mostrando o que estava aberto.
  const ultimo = useRef<ReactNode>(children);
  if (aberta) ultimo.current = children;

  /** Fechando, o dedo não pega mais a janela: mexer em `y` interromperia a saída, e ela ficaria na tela sem fechar. */
  const abertaAgora = useRef(aberta);
  abertaAgora.current = aberta;

  const acoes = useRef({ onFechar, onSumiu });
  acoes.current = { onFechar, onSumiu };

  const abrir = useCallback(
    (velocidade = 0) => {
      Animated.timing(veu, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      if (reduce) y.setValue(0);
      else Animated.spring(y, { toValue: 0, velocity: velocidade, damping: 30, stiffness: 320, mass: 1, useNativeDriver: true }).start();
    },
    [reduce, veu, y],
  );

  useEffect(() => {
    if (aberta) {
      setMontada(true);
      if (entrou.current) abrir(); // reaberta no meio da saída
      return;
    }
    if (!entrou.current) {
      setMontada(false);
      return;
    }
    const some = Animated.parallel([
      Animated.timing(veu, { toValue: 0, duration: 180, useNativeDriver: true }),
      ...(reduce ? [] : [Animated.timing(y, { toValue: altura.current || janela, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true })]),
    ]);
    const sair = () => {
      entrou.current = false;
      y.setValue(janela); // a próxima pode ser mais alta: começa toda escondida
      setMontada(false);
    };
    some.start(({ finished }) => finished && sair());
    // Se algo interromper a animação, a janela sai do mesmo jeito: presa na tela, ela bloquearia o app inteiro.
    const garantia = setTimeout(sair, 500);
    return () => {
      clearTimeout(garantia);
      some.stop();
    };
  }, [aberta, abrir, janela, reduce, veu, y]);

  const antes = useRef(montada);
  useEffect(() => {
    if (antes.current && !montada) {
      const timer = setTimeout(() => acoes.current.onSumiu?.(), 60);
      antes.current = montada;
      return () => clearTimeout(timer);
    }
    antes.current = montada;
  }, [montada]);

  const arrasto = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => abertaAgora.current && g.dy > 6 && g.dy > Math.abs(g.dx),
        onPanResponderMove: (_e, g) => {
          if (abertaAgora.current) y.setValue(g.dy > 0 ? g.dy : g.dy / 6);
        },
        onPanResponderRelease: (_e, g) => {
          if (!abertaAgora.current) return;
          if (g.dy > DISTANCIA || g.vy > VELOCIDADE) acoes.current.onFechar();
          else abrir(g.vy);
        },
        onPanResponderTerminate: () => {
          if (abertaAgora.current) abrir();
        },
      }),
    [abrir, y],
  );

  if (!montada) return null;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onFechar}>
      <View style={styles.tela}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.42)', opacity: veu }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar a janela" onPress={onFechar} style={StyleSheet.absoluteFill} />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          onLayout={(e) => {
            altura.current = e.nativeEvent.layout.height;
            if (entrou.current || !aberta) return;
            entrou.current = true;
            y.setValue(reduce ? 0 : altura.current);
            abrir();
          }}
          style={[
            styles.painel,
            { backgroundColor: t.colors.groupedBg, maxHeight: janela - insets.top - 12, paddingBottom: Math.max(insets.bottom, 12) + 8, transform: [{ translateY: y }] },
            reduce && { opacity: veu },
          ]}
        >
          <View {...arrasto.panHandlers} style={styles.pega}>
            <View style={[styles.puxador, { backgroundColor: t.colors.tertiary }]} />
          </View>
          <Arrasto.Provider value={arrasto.panHandlers}>
            <View style={styles.corpo}>{ultimo.current}</View>
          </Arrasto.Provider>
          {/* Sobra embaixo, para o fundo não aparecer quando a mola ou o dedo puxam a janela para cima. */}
          <View pointerEvents="none" style={[styles.sobra, { backgroundColor: t.colors.groupedBg }]} />
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Título da janela, com o X. `voltar`: a janela veio de outra (os detalhes, da lista). `acao`: um botão de texto ao lado do X. */
export function CabecaDaFolha({ titulo, sub, onFechar, voltar, acao }: { titulo: string; sub?: string; onFechar: () => void; voltar?: { titulo: string; onPress: () => void }; acao?: { titulo: string; onPress: () => void } }) {
  const t = useTheme();
  const arrasto = useContext(Arrasto);
  return (
    <View {...arrasto} style={styles.cabeca}>
      <View style={{ flex: 1 }}>
        {voltar && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Voltar para ${voltar.titulo}`} onPress={voltar.onPress} hitSlop={8} style={({ pressed }) => [styles.voltar, { opacity: pressed ? 0.5 : 1 }]}>
            <Ionicons name="chevron-back" size={20} color={t.colors.tint} />
            <Text style={[t.type.body, { color: t.colors.tint }]}>{voltar.titulo}</Text>
          </Pressable>
        )}
        <Text accessibilityRole="header" style={[t.type.title, { color: t.colors.label }]}>
          {titulo}
        </Text>
        {!!sub && <Text style={[t.type.footnote, { color: t.colors.secondary, marginTop: 2 }]}>{sub}</Text>}
      </View>
      {acao && (
        <Pressable accessibilityRole="button" onPress={acao.onPress} style={({ pressed }) => [styles.acao, { opacity: pressed ? 0.5 : 1 }]}>
          <Text style={[t.type.body, { color: t.colors.tint }]}>{acao.titulo}</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={onFechar} style={({ pressed }) => [styles.xis, { opacity: pressed ? 0.5 : 1 }]}>
        <View style={[styles.bola, { backgroundColor: t.colors.fill }]}>
          <Ionicons name="close" size={18} color={t.colors.secondary} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  painel: { width: '100%', maxWidth: 560, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderCurve: 'continuous', paddingHorizontal: 16 },
  pega: { height: 25, paddingTop: 8, alignItems: 'center' },
  puxador: { width: 36, height: 5, borderRadius: 3 },
  corpo: { flexShrink: 1, gap: 12 },
  sobra: { position: 'absolute', left: 0, right: 0, top: '100%', height: 200 },
  cabeca: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 4 },
  voltar: { flexDirection: 'row', alignItems: 'center', marginLeft: -6, minHeight: 32, marginBottom: 2 },
  acao: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, marginTop: -8 },
  xis: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -8, marginRight: -4 },
  bola: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
