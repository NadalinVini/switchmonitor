import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RADIUS, useTheme } from '../theme';

/** Aviso que flutua no fim da tela, por cima dela: aparecer e sumir não empurra nada. */
export function Barra({ texto, erro, acao, desligada, fundo }: { texto: string; erro?: string | null; acao: { titulo: string; onPress: () => void }; desligada?: boolean; /** Distância do fim da tela. */ fundo: number }) {
  const t = useTheme();
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: fundo }]}>
      <View style={[styles.barra, { backgroundColor: t.dark ? '#2C2C2E' : t.colors.cellBg, borderColor: t.colors.separator }]}>
        <View accessibilityLiveRegion="polite" style={{ flex: 1 }}>
          <Text style={[t.type.footnote, { color: t.colors.label }]}>{texto}</Text>
          {!!erro && <Text style={[t.type.caption, { color: t.colors.redText, marginTop: 2 }]}>{erro}</Text>}
        </View>
        <Pressable accessibilityRole="button" onPress={acao.onPress} disabled={desligada} style={({ pressed }) => [styles.acao, { opacity: pressed || desligada ? 0.5 : 1 }]}>
          <Text style={[t.type.body, { color: t.colors.tint }]}>{acao.titulo}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  barra: {
    width: '100%',
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: RADIUS.large,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 8,
    shadowColor: 'black',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  acao: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
});
