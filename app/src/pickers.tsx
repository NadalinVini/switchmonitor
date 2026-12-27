import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { tapLight } from './feedback';
import { HOTKEY_OPTIONS } from './setupEdits';
import { RADIUS, useTheme } from './theme';
import type { ComputerKind } from './types';
import { Note, type IconName } from './ui';

/** O logotipo do sistema: diferencia PC e Mac sem precisar ler. */
export const kindIcon = (kind: ComputerKind): IconName => (kind === 'mac' ? 'logo-apple' : 'logo-windows');
export const kindLabel = (kind: ComputerKind): string => (kind === 'mac' ? 'macOS' : 'Windows');
export const screenIcon = (name: string): IconName => (/\btv\b/i.test(name) ? 'tv-outline' : 'desktop-outline');
export const audioIcon = (name: string): IconName =>
  /headset|headphone|fone/i.test(name) ? 'headset-outline' : /\btv\b/i.test(name) ? 'tv-outline' : 'volume-high-outline';

export interface Tile {
  key: string;
  label: string;
  icon?: IconName;
  detail?: string;
}

/**
 * Blocos de escolha lado a lado, com ícone: o escolhido fica com borda e fundo na cor de destaque. Com `multiple`,
 * cada bloco liga e desliga sozinho.
 */
export function ChoiceTiles({ tiles, selected, multiple, onPress }: { tiles: Tile[]; selected: string[]; multiple?: boolean; onPress: (key: string) => void }) {
  const t = useTheme();
  // Três por linha; quatro ficam melhor em 2 x 2.
  const basis = tiles.length === 4 || tiles.length <= 2 ? '45%' : '30%';
  return (
    <View style={styles.tiles}>
      {tiles.map((o) => {
        const on = selected.includes(o.key);
        return (
          <Pressable
            key={o.key}
            accessibilityRole={multiple ? 'checkbox' : 'radio'}
            accessibilityLabel={o.detail ? `${o.label}, ${o.detail}` : o.label}
            accessibilityState={{ checked: on }}
            onPress={() => {
              if (on && !multiple) return;
              tapLight();
              onPress(o.key);
            }}
            style={({ pressed }) => [
              styles.tile,
              { flexBasis: basis, backgroundColor: on ? t.colors.tintFill : t.colors.fill, borderColor: on ? t.colors.tint : 'transparent', opacity: pressed ? 0.6 : 1 },
            ]}
          >
            {o.icon && <Ionicons name={o.icon} size={24} color={on ? t.colors.tint : t.colors.secondary} />}
            <Text numberOfLines={2} style={[t.type.caption, styles.tileLabel, { color: t.colors.label, fontWeight: on ? '600' : '400' }]}>
              {o.label}
            </Text>
            {!!o.detail && <Text style={[t.type.caption, styles.tileLabel, { color: t.colors.secondary }]}>{o.detail}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Número da posição num círculo cheio, ou um círculo vazio: como a seleção de fotos do iPhone. */
export function RankBadge({ rank }: { rank: number | null }) {
  const t = useTheme();
  return (
    <View style={[styles.badge, rank ? { backgroundColor: t.colors.tint, borderColor: t.colors.tint } : { borderColor: t.colors.tertiary }]}>
      {rank !== null && <Text style={[t.type.caption, { color: t.colors.onTint, fontWeight: '600' }]}>{rank}</Text>}
    </View>
  );
}

/**
 * Coluna à direita de uma saída de som: "Em uso" (a saída padrão do PC agora), o botão "Usar agora" ou nada (desconectada).
 * Fica ao lado da linha, e não dentro dela, para o VoiceOver achar o botão. A largura fixa alinha os números de preferência.
 */
export function UseNow({ name, inUse, available, busy, disabled, onPress }: { name: string; inUse: boolean; available: boolean; busy: boolean; disabled: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <View style={styles.useNow}>
      {busy ? (
        <ActivityIndicator color={t.colors.secondary} />
      ) : inUse ? (
        <Text style={[t.type.caption, { color: t.colors.greenText, fontWeight: '600' }]}>Em uso</Text>
      ) : available ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Usar ${name} agora`}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onPress}
          style={({ pressed }) => [styles.useNowTouch, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}
        >
          <View style={[styles.useNowPill, { backgroundColor: t.colors.tintFill }]}>
            <Text style={[t.type.caption, { color: t.colors.tint, fontWeight: '600' }]}>Usar agora</Text>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const COMBO = 'Ctrl+Alt+Shift+';

/** Escolha de tecla: "teclas" que se tocam, em dois grupos, em vez de uma lista de 21 linhas. `ownerOf` = quem já usa. */
export function KeyPicker({ value, disabled, ownerOf, onChange }: { value: string | null; disabled?: boolean; ownerOf: (key: string) => string | null; onChange: (key: string | null) => void }) {
  const t = useTheme();
  const cap = (key: string | null, label: string) => {
    const on = (value ?? '').toLowerCase() === (key ?? '').toLowerCase();
    const owner = key ? ownerOf(key) : null;
    const off = !!disabled || (!!owner && !on);
    return (
      <Pressable
        key={label}
        accessibilityRole="radio"
        accessibilityLabel={`${key ?? 'Nenhuma tecla'}${owner ? `, usada por ${owner}` : ''}`}
        accessibilityState={{ checked: on, disabled: off }}
        disabled={off}
        onPress={() => {
          if (on) return;
          tapLight();
          onChange(key);
        }}
        style={({ pressed }) => [
          styles.cap,
          { backgroundColor: on ? t.colors.tintFill : t.colors.fill, borderColor: on ? t.colors.tint : 'transparent', opacity: off ? 0.35 : pressed ? 0.6 : 1 },
        ]}
      >
        <Text style={[t.type.footnote, { color: t.colors.label, fontWeight: on ? '600' : '400' }]}>{label}</Text>
      </Pressable>
    );
  };
  const combos = HOTKEY_OPTIONS.filter((k) => k.startsWith(COMBO));
  const others = HOTKEY_OPTIONS.filter((k) => !k.startsWith(COMBO));
  const used = HOTKEY_OPTIONS.flatMap((k) => (ownerOf(k) ? [`${k.replace(COMBO, '')} é de ${ownerOf(k)}`] : []));
  return (
    <PickerBody>
      <View style={styles.caps}>{cap(null, 'Nenhuma')}</View>
      <PickerLabel>Ctrl + Alt + Shift +</PickerLabel>
      <View style={styles.caps}>{combos.map((k) => cap(k, k.slice(COMBO.length)))}</View>
      <PickerLabel>Teclas de macro</PickerLabel>
      <View style={styles.caps}>{others.map((k) => cap(k, k))}</View>
      {used.length > 0 && <Note style={{ marginTop: 10 }}>{`Em uso: ${used.join(', ')}.`}</Note>}
    </PickerBody>
  );
}

/** Conteúdo de uma seção aberta, com a margem das células. */
export function PickerBody({ children }: { children: ReactNode }) {
  return <View style={styles.body}>{children}</View>;
}

export function PickerLabel({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={[t.type.caption, { color: t.colors.secondary, marginTop: 14, marginBottom: 8 }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 14 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    flexGrow: 1,
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderRadius: RADIUS.medium,
    borderCurve: 'continuous',
    borderWidth: 2,
  },
  tileLabel: { textAlign: 'center', marginTop: 4 },
  badge: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  useNow: { minWidth: 92, minHeight: 44, marginRight: 16, alignItems: 'center', justifyContent: 'center' },
  useNowTouch: { minHeight: 44, justifyContent: 'center' },
  useNowPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADIUS.medium, borderCurve: 'continuous' },
  caps: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cap: { minWidth: 48, height: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.small, borderCurve: 'continuous', borderWidth: 2 },
});
