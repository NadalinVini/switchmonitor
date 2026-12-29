import { getIpAddressAsync } from 'expo-network';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tapLight } from '../feedback';
import { kindIcon, kindLabel } from '../pickers';
import { useTheme } from '../theme';
import type { ComputerKind } from '../types';
import { Cell, Group, Note, PrimaryButton, ProgressBar, Row, SecondaryButton, SegmentedControl } from '../ui';
import { useDemo } from './demo';
import { DEFAULT_PARTS, LIMITS, type DemoParts } from './montar';
import { scanNetwork, type NetworkFound } from './procurar';

const upTo = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

function foundText({ pcs, tvs }: NetworkFound): string {
  const tv = tvs === 0 ? 'Nenhuma TV LG respondeu: se você tem uma, ligue-a e procure de novo.' : tvs === 1 ? 'Achei uma TV LG e já marquei abaixo.' : `Achei ${tvs} TVs LG e já marquei abaixo.`;
  const pc = pcs === 0 ? '' : ` ${pcs === 1 ? 'Um PC da rede já tem' : `${pcs} PCs da rede já têm`} o SwitchMonitor: você pode parear em vez de usar a demonstração.`;
  return tv + pc;
}

/** Procura só quando a pessoa pede. Na versão web não há: lá o Expo pergunta o IP a um site de fora. */
function Search({ onFound }: { onFound: (found: NetworkFound) => void }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  if (Platform.OS === 'web') return null;

  const search = async () => {
    tapLight();
    const controller = new AbortController();
    stop.current = controller;
    setResult(null);
    setProgress(0);
    const ip = await getIpAddressAsync().catch(() => '');
    const found = await scanNetwork(ip, { signal: controller.signal, onProgress: (p) => !controller.signal.aborted && setProgress(p) });
    if (controller.signal.aborted) return;
    setProgress(null);
    setResult(found ? foundText(found) : 'Conecte o iPhone ao Wi-Fi de casa para procurar.');
    if (found) onFound(found);
  };

  return (
    <Group footer="Acha TVs LG e PCs que já têm o SwitchMonitor. Monitores e outros computadores não se identificam na rede: conte-os você.">
      <Row icon="search" title={progress === null ? 'Procurar na minha rede' : 'Procurando…'} disabled={progress !== null} accessory="none" onPress={() => void search()} />
      {progress !== null && (
        <Cell>
          <ProgressBar value={progress} />
        </Cell>
      )}
      {result && (
        <Cell>
          <Note tone="label" style={{ marginTop: 0 }}>
            {result}
          </Note>
        </Cell>
      )}
    </Group>
  );
}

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
        <Search onFound={({ tvs }) => tvs > 0 && setParts((p) => ({ ...p, tvs: Math.min(tvs, LIMITS.tvs) }))} />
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
