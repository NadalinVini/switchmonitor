import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../store';
import { Button, colors, Muted, SectionTitle } from '../ui';
import { ModesSection } from './ModesScreen';

type Section = 'modes' | 'advanced';

function AdvancedSection() {
  const { resetAll } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <View>
      <Muted>Apaga os pareamentos deste celular. Os modos e monitores continuam guardados no PC.</Muted>
      <View style={{ height: 12 }} />
      {confirm ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Cancelar" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
          <Button
            title="Apagar tudo"
            variant="danger"
            onPress={() => {
              resetAll();
              setConfirm(false);
            }}
            style={{ flex: 1 }}
          />
        </View>
      ) : (
        <Button title="Restaurar app" variant="danger" onPress={() => setConfirm(true)} />
      )}
    </View>
  );
}

export function SettingsScreen() {
  const [section, setSection] = useState<Section>('modes');
  const items: { key: Section; label: string }[] = [
    { key: 'modes', label: 'Modos' },
    { key: 'advanced', label: 'Avançado' },
  ];
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Configurações</Text>
      <View style={styles.segmented}>
        {items.map((i) => (
          <Pressable
            key={i.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: section === i.key }}
            onPress={() => setSection(i.key)}
            style={[styles.segment, section === i.key && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, section === i.key && styles.segmentTextActive]}>{i.label}</Text>
          </Pressable>
        ))}
      </View>
      <SectionTitle>{items.find((i) => i.key === section)?.label}</SectionTitle>
      {section === 'modes' && <ModesSection />}
      {section === 'advanced' && <AdvancedSection />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800', marginBottom: 14 },
  segmented: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: colors.cardBorder },
  segment: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.chip },
  segmentText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  segmentTextActive: { color: colors.text },
});
