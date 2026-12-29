import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tapLight } from '../feedback';
import { useTheme } from '../theme';
import { Cell, Group, Note } from '../ui';
import { useDemo } from './demo';

export const BANNER_HEIGHT = 44;

/** Faixa fixa acima das abas enquanto a demonstração está aberta. */
export function DemoBanner() {
  const t = useTheme();
  const { exit } = useDemo();
  return (
    <View style={[styles.banner, { backgroundColor: t.colors.orange }]}>
      <Ionicons name="flask" size={16} color="black" />
      <Text numberOfLines={1} adjustsFontSizeToFit style={[t.type.footnote, styles.text]}>
        Demonstração · nada muda de verdade
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sair da demonstração"
        hitSlop={8}
        onPress={() => {
          tapLight();
          exit();
        }}
        style={({ pressed }) => [styles.exit, { opacity: pressed ? 0.5 : 1 }]}
      >
        <Text style={[t.type.footnote, styles.text, { fontWeight: '700' }]}>Sair</Text>
      </Pressable>
    </View>
  );
}

/** No lugar do que só existe com o PC de verdade. */
export function OnlyForReal({ children }: { children: string }) {
  return (
    <Group header="Na demonstração">
      <Cell>
        <Note tone="label" style={{ marginTop: 0 }}>
          {children}
        </Note>
      </Cell>
    </Group>
  );
}

const styles = StyleSheet.create({
  banner: { height: BANNER_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  text: { color: 'black', flexShrink: 1 },
  exit: { marginLeft: 'auto', minHeight: BANNER_HEIGHT, justifyContent: 'center', paddingLeft: 12 },
});
