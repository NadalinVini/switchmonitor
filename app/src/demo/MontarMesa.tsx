import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tapLight } from '../feedback';
import { kindIcon, kindLabel } from '../pickers';
import { useTheme } from '../theme';
import type { ComputerKind } from '../types';
import { Cell, Group, PrimaryButton, Row, SecondaryButton, SegmentedControl } from '../ui';
import { useDemo } from './demo';
import { DEFAULT_PARTS, LIMITS, type DemoParts } from './montar';

const upTo = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

/** "Monte a sua mesa": o que a pessoa tem. Camada por cima do app, como a apresentação. */
export function MontarMesa() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { saved, start, resume, closeBuild } = useDemo();
  const [parts, setParts] = useState<DemoParts>(DEFAULT_PARTS);
  const others = parts.computers.slice(1);

  const setOthers = (next: ComputerKind[]) => setParts((p) => ({ ...p, computers: ['windows', ...next] }));
  const full = parts.computers.length >= LIMITS.computers;

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: t.colors.groupedBg, paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" onPress={closeBuild} style={({ pressed }) => [styles.cancel, { opacity: pressed ? 0.5 : 1 }]}>
          <Text style={[t.type.body, { color: t.colors.tint }]}>Cancelar</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text accessibilityRole="header" style={[t.type.largeTitle, { color: t.colors.label }]}>
          Monte a sua mesa
        </Text>
        <Text style={[t.type.body, styles.intro, { color: t.colors.secondary }]}>
          Diga o que você tem. O app abre com tudo pronto para testar, sem instalar nada no PC.
        </Text>
        {saved && (
          <Group footer="Os modos que você mudou continuam lá. Começar de novo apaga essas mudanças.">
            <Row icon="play" title="Continuar a demonstração" onPress={resume} />
          </Group>
        )}
        <Group header="Computadores" footer="O PC com Windows é quem troca as telas, por isso está sempre na mesa.">
          <Row icon={kindIcon('windows')} title="Windows" value="Troca as telas" />
          {others.map((kind, i) => (
            <Row
              key={`${kind}-${i}`}
              icon={kindIcon(kind)}
              iconColor={t.colors.gray}
              title={kindLabel(kind) === 'macOS' ? 'Mac' : 'Outro Windows'}
              value="Tirar"
              valueTone="red"
              accessory="none"
              onPress={() => setOthers(others.filter((_, n) => n !== i))}
            />
          ))}
          {!full && (
            <Cell>
              <View style={styles.add}>
                <View style={{ flex: 1 }}>
                  <SecondaryButton title="+ Mac" onPress={() => setOthers([...others, 'mac'])} />
                </View>
                <View style={{ flex: 1 }}>
                  <SecondaryButton title="+ Windows" onPress={() => setOthers([...others, 'windows'])} />
                </View>
              </View>
            </Cell>
          )}
        </Group>
        <Group header="Monitores">
          <Cell>
            <SegmentedControl
              segments={upTo(1, LIMITS.monitors).map((n) => ({ key: n, label: n }))}
              selected={String(parts.monitors)}
              onSelect={(n) => {
                tapLight();
                setParts((p) => ({ ...p, monitors: Number(n) }));
              }}
            />
          </Cell>
        </Group>
        <Group header="TV">
          <Cell>
            <SegmentedControl
              segments={upTo(0, LIMITS.tvs).map((n) => ({ key: n, label: n === '0' ? 'Não tenho' : n === '1' ? 'Tenho uma' : 'Tenho duas' }))}
              selected={String(parts.tvs)}
              onSelect={(n) => {
                tapLight();
                setParts((p) => ({ ...p, tvs: Number(n) }));
              }}
            />
          </Cell>
        </Group>
      </ScrollView>
      <PrimaryButton title={saved ? 'Começar de novo' : 'Começar'} onPress={() => start(parts)} style={styles.go} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 60, elevation: 60 },
  top: { flexDirection: 'row', paddingHorizontal: 20 },
  cancel: { minHeight: 44, justifyContent: 'center' },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24, width: '100%', maxWidth: 560, alignSelf: 'center' },
  intro: { marginTop: 8, marginBottom: 24 },
  add: { flexDirection: 'row', gap: 10 },
  go: { marginHorizontal: 20, marginTop: 8 },
});
