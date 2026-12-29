import { Ionicons } from '@expo/vector-icons';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BaixarPc } from '../components/BaixarPc';
import { tapLight, useReduceMotion } from '../feedback';
import { navigationRef } from '../navigation';
import { useStore } from '../store';
import { RADIUS, useTheme } from '../theme';
import { PrimaryButton, SecondaryButton, SegmentedControl } from '../ui';
import { APRESENTACAO, EXEMPLO_MODO } from './textos';
import { useTutorial } from './tutorial';

/** Dois monitores de mentira: o seletor é o mesmo da Mesa, mas só muda este desenho. */
function DemoMesa() {
  const t = useTheme();
  const [dono, setDono] = useState('pc');
  return (
    <View style={[styles.cartao, { backgroundColor: t.colors.cellBg }]}>
      <View style={styles.monitores} accessible accessibilityLabel={`Exemplo: dois monitores mostrando o ${dono === 'pc' ? 'PC' : 'Mac'}`}>
        {[0, 1].map((i) => (
          <View key={i} style={styles.monitor}>
            <View style={[styles.tela, { backgroundColor: t.colors.tintFill, borderColor: t.colors.label }]}>
              <Ionicons name={dono === 'pc' ? 'logo-windows' : 'logo-apple'} size={34} color={t.colors.tint} />
            </View>
            <View style={[styles.pe, { backgroundColor: t.colors.label }]} />
          </View>
        ))}
      </View>
      <SegmentedControl
        segments={[
          { key: 'pc', label: 'PC' },
          { key: 'mac', label: 'Mac' },
        ]}
        selected={dono}
        onSelect={(k) => {
          tapLight();
          setDono(k);
        }}
      />
    </View>
  );
}

function ExemploModo() {
  const t = useTheme();
  return (
    <View style={[styles.cartao, { backgroundColor: t.colors.cellBg }]}>
      <Text style={[t.type.headline, { color: t.colors.label, marginBottom: 8 }]}>{EXEMPLO_MODO.nome}</Text>
      {EXEMPLO_MODO.fatos.map((f) => (
        <View key={f.texto} style={styles.fato}>
          <Ionicons name={f.icone} size={20} color={t.colors.tint} style={{ width: 32 }} />
          <Text style={[t.type.callout, { color: t.colors.label, flex: 1 }]}>{f.texto}</Text>
        </View>
      ))}
    </View>
  );
}

function Pagina({ largura, titulo, texto, children }: { largura: number; titulo: string; texto?: string; children?: ReactNode }) {
  const t = useTheme();
  return (
    <ScrollView style={{ width: largura }} contentContainerStyle={styles.pagina} showsVerticalScrollIndicator={false}>
      <Text accessibilityRole="header" style={[t.type.largeTitle, { color: t.colors.label }]}>
        {titulo}
      </Text>
      {!!texto && <Text style={[t.type.body, { color: t.colors.secondary, marginTop: 12 }]}>{texto}</Text>}
      {children}
    </ScrollView>
  );
}

/**
 * Primeira abertura (e Ajustes → Como usar o app): três páginas que passam com o dedo ou com o botão.
 * É uma camada por cima do app, não um Modal: o leitor de QR code, que é um Modal, abre logo depois.
 */
export function Apresentacao({ onParear, onExperimentar }: { onParear: () => void; onExperimentar: () => void }) {
  const t = useTheme();
  const reduce = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { views } = useStore();
  const { fecharApresentacao } = useTutorial();
  const rolagem = useRef<ScrollViewInstance>(null);
  const [pagina, setPagina] = useState(0);
  const pc = views[0]?.agent.name;
  const ultima = pagina === 2;

  const avancar = () => {
    tapLight();
    if (!ultima) {
      rolagem.current?.scrollTo({ x: (pagina + 1) * width, animated: !reduce });
      return;
    }
    fecharApresentacao(!!pc);
    if (!pc) onParear();
    else if (navigationRef.isReady()) navigationRef.navigate('TelasTab');
  };

  return (
    <View
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, styles.raiz, { backgroundColor: t.colors.groupedBg, paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}
    >
      <View style={styles.topo}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Pular a apresentação"
          onPress={() => fecharApresentacao(false)}
          style={({ pressed }) => [styles.pular, { opacity: pressed ? 0.5 : 1 }]}
        >
          <Text style={[t.type.body, { color: t.colors.tint }]}>Pular</Text>
        </Pressable>
      </View>
      <ScrollView
        ref={rolagem}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => setPagina(Math.max(0, Math.min(2, Math.round(e.nativeEvent.contentOffset.x / width))))}
        style={{ flex: 1 }}
      >
        <Pagina largura={width} titulo={APRESENTACAO.trocar.titulo} texto={APRESENTACAO.trocar.texto}>
          <DemoMesa />
          <Text style={[t.type.footnote, styles.dica, { color: t.colors.secondary }]}>{APRESENTACAO.trocar.dica}</Text>
        </Pagina>
        <Pagina largura={width} titulo={APRESENTACAO.modos.titulo} texto={APRESENTACAO.modos.texto}>
          <ExemploModo />
        </Pagina>
        {pc ? (
          <Pagina largura={width} titulo={APRESENTACAO.pronto.titulo} texto={APRESENTACAO.pronto.texto(pc)} />
        ) : (
          <Pagina largura={width} titulo={APRESENTACAO.parear.titulo}>
            <View style={{ marginTop: 20, gap: 18 }}>
              {APRESENTACAO.parear.passos.map((p, i) => (
                <View key={p} style={styles.passo}>
                  <View style={[styles.numero, { backgroundColor: t.colors.tint }]}>
                    <Text style={[t.type.footnote, { color: t.colors.onTint, fontWeight: '600' }]}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[t.type.body, { color: t.colors.label }]}>{p}</Text>
                    {i === 0 && <BaixarPc />}
                  </View>
                </View>
              ))}
            </View>
            <Text style={[t.type.footnote, { color: t.colors.secondary, marginTop: 20 }]}>{APRESENTACAO.parear.nota}</Text>
          </Pagina>
        )}
      </ScrollView>
      <View style={styles.pontos} accessible accessibilityLabel={`Página ${pagina + 1} de 3`}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={[styles.ponto, { backgroundColor: i === pagina ? t.colors.label : t.colors.tertiary }]} />
        ))}
      </View>
      <PrimaryButton title={!ultima ? 'Continuar' : pc ? 'Ver as telas' : 'Parear com o PC'} onPress={avancar} style={{ marginHorizontal: 20 }} />
      {ultima && !pc && (
        <SecondaryButton
          title="Experimentar sem o PC"
          onPress={() => {
            fecharApresentacao(false);
            onExperimentar();
          }}
          style={{ marginHorizontal: 20, marginTop: 12 }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: { zIndex: 50, elevation: 50 },
  topo: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20 },
  pular: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  pagina: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, width: '100%', maxWidth: 560, alignSelf: 'center' },
  cartao: { borderRadius: RADIUS.large, borderCurve: 'continuous', padding: 16, marginTop: 24 },
  monitores: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 8, marginBottom: 20 },
  monitor: { alignItems: 'center', flex: 1, maxWidth: 150 },
  tela: { width: '100%', aspectRatio: 16 / 10, borderRadius: RADIUS.small, borderCurve: 'continuous', borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  pe: { width: 44, height: 6, marginTop: 6, borderRadius: 3 },
  dica: { marginTop: 12, textAlign: 'center' },
  fato: { flexDirection: 'row', alignItems: 'center', minHeight: 34 },
  passo: { flexDirection: 'row', gap: 12 },
  numero: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  pontos: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingVertical: 16 },
  ponto: { width: 8, height: 8, borderRadius: 4 },
});
