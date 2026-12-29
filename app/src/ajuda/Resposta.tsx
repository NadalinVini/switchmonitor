import { Ionicons } from '@expo/vector-icons';
import { Image, StyleSheet, Text, View } from 'react-native';
import { RADIUS, useTheme } from '../theme';
import { IMAGENS } from './imagens';
import type { Bloco } from './perguntas';

const MAX_WIDTH = 300;

/** O tamanho real da imagem, para reservar o espaço dela antes de carregar. */
function ratioOf(name: keyof typeof IMAGENS): number {
  const s = Image.resolveAssetSource?.(IMAGENS[name]);
  return s?.width && s.height ? s.width / s.height : 390 / 640;
}

function Path({ onde, itens }: { onde: string; itens: string[] }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${onde}: ${itens.join(', depois ')}`} style={[styles.path, { backgroundColor: t.colors.fill }]}>
      <Text style={[t.type.caption, { color: t.colors.secondary, marginBottom: 6 }]}>{onde}</Text>
      <View style={styles.chips}>
        {itens.map((item, i) => (
          <View key={item} style={styles.step}>
            {i > 0 && <Ionicons name="chevron-forward" size={14} color={t.colors.tertiary} />}
            <View style={[styles.chip, { backgroundColor: i === itens.length - 1 ? t.colors.tintFill : t.colors.cellBg }]}>
              <Text style={[t.type.footnote, { color: t.colors.label, fontWeight: i === itens.length - 1 ? '600' : '400' }]}>{item}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function BlockView({ block }: { block: Bloco }) {
  const t = useTheme();
  switch (block.tipo) {
    case 'texto':
      return <Text style={[t.type.callout, { color: t.colors.label }]}>{block.texto}</Text>;
    case 'passos':
      return (
        <View style={{ gap: 8 }}>
          {block.passos.map((p, i) => (
            <View key={p} style={styles.item}>
              <Text style={[t.type.callout, styles.number, { color: t.colors.tint }]}>{i + 1}</Text>
              <Text style={[t.type.callout, { color: t.colors.label, flex: 1 }]}>{p}</Text>
            </View>
          ))}
        </View>
      );
    case 'caminho':
      return <Path onde={block.onde} itens={block.itens} />;
    case 'aviso':
      return (
        <View style={styles.item}>
          <Ionicons name="warning" size={18} color={t.colors.orange} style={{ marginTop: 1 }} />
          <Text style={[t.type.callout, { color: t.colors.orangeText, flex: 1 }]}>{block.texto}</Text>
        </View>
      );
    case 'imagem':
      return (
        <Image
          source={IMAGENS[block.nome]}
          accessibilityLabel={block.descricao}
          style={[styles.image, { aspectRatio: ratioOf(block.nome), borderColor: t.colors.separator }]}
        />
      );
  }
}

/** A resposta de uma pergunta: textos, passos numerados, caminhos de menu, avisos e imagens do app. */
export function Resposta({ blocos }: { blocos: Bloco[] }) {
  return (
    <View style={styles.answer}>
      {blocos.map((b, i) => (
        <BlockView key={i} block={b} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  answer: { gap: 12, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16 },
  item: { flexDirection: 'row', gap: 10 },
  number: { width: 16, fontWeight: '700', textAlign: 'right' },
  path: { borderRadius: RADIUS.small, borderCurve: 'continuous', padding: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  step: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%' },
  chip: { borderRadius: 8, borderCurve: 'continuous', paddingHorizontal: 9, paddingVertical: 5, marginHorizontal: 3, flexShrink: 1 },
  image: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', borderRadius: RADIUS.small, borderWidth: StyleSheet.hairlineWidth },
});
