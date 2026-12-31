import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { audioShort, screensSummary, shortModel, tvActions, tvSummary } from '../modes';
import { audioIcon, kindIcon, screenIcon } from '../pickers';
import { useTheme } from '../theme';
import type { Mode, Setup } from '../types';
import type { IconName } from '../ui';

interface Fact {
  icon: IconName;
  text: string;
}

const BIG_PICTURE_VERB = { open: 'Abre', close: 'Fecha' } as const;

/** O que o modo muda, um item por assunto: para onde vão os monitores, telas ligadas, som, TV, Steam, Hydra e tecla. */
export function modeFacts(mode: Mode, setup: Setup): Fact[] {
  const facts: Fact[] = [];
  const computer = (id: string) => setup.computers.find((c) => c.id === id);
  const desk = setup.monitors.filter((m) => mode.desk[m.id] !== undefined).map((m) => ({ monitor: m, to: mode.desk[m.id] }));
  // Todos para o mesmo computador: basta o nome dele. Senão, um item por monitor.
  if (desk.length > 1 && desk.every((d) => d.to === desk[0].to)) {
    facts.push({ icon: kindIcon(computer(desk[0].to)?.kind ?? 'windows'), text: `Monitores no ${computer(desk[0].to)?.name ?? '?'}` });
  } else {
    for (const d of desk) facts.push({ icon: kindIcon(computer(d.to)?.kind ?? 'windows'), text: `${shortModel(d.monitor.model)} no ${computer(d.to)?.name ?? '?'}` });
  }
  if (mode.screens && mode.screens.on.length > 0) {
    const names = mode.screens.on.map((s) => s.name);
    facts.push({ icon: names.length === 1 ? screenIcon(names[0]) : 'desktop-outline', text: screensSummary(mode.screens.on) });
  }
  if (mode.audio && mode.audio.length > 0) facts.push({ icon: audioIcon(mode.audio[0].name), text: `Som em ${audioShort(mode.audio[0].name)}` });
  const tv = tvSummary(mode);
  if (tv) facts.push({ icon: 'power', text: tv });
  if (mode.steam) facts.push({ icon: 'logo-steam', text: `${BIG_PICTURE_VERB[mode.steam]} o Steam Big Picture` });
  if (mode.hydra) facts.push({ icon: 'game-controller-outline', text: `${BIG_PICTURE_VERB[mode.hydra]} o Hydra Big Picture` });
  if (mode.hotkey) facts.push({ icon: 'keypad-outline', text: mode.hotkey });
  return facts;
}

/** Ícone do modo, pelo que ele faz: TV, jogo, monitores, som ou, sem nada disso, camadas. */
export function modeIcon(mode: Mode): IconName {
  if (mode.screens?.on.some((s) => screenIcon(s.name) === 'tv-outline') || tvActions(mode).some((t) => t.action === 'on')) return 'tv';
  if (mode.steam === 'open' || mode.hydra === 'open') return 'game-controller';
  if (mode.screens || Object.keys(mode.desk).length > 0) return 'desktop';
  if (mode.audio) return 'volume-high';
  return 'layers';
}

/** Resumo visual do modo: ícone e texto curtos, um por linha. */
export function ModeFacts({ mode, setup }: { mode: Mode; setup: Setup }) {
  const t = useTheme();
  return (
    <View style={styles.list}>
      {modeFacts(mode, setup).map((f) => (
        <View key={f.text} style={styles.fact}>
          <Ionicons name={f.icon} size={14} color={t.colors.secondary} style={styles.icon} />
          <Text numberOfLines={1} style={[t.type.caption, { color: t.colors.secondary, flexShrink: 1 }]}>
            {f.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 4, gap: 2 },
  fact: { flexDirection: 'row', alignItems: 'center' },
  icon: { width: 20 },
});
