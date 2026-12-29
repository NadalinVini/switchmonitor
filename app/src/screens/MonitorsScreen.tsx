import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { confirmDestructive } from '../confirm';
import { tapLight } from '../feedback';
import { DEFAULT_INPUTS, inputShort } from '../inputs';
import { shortModel } from '../modes';
import { ChoiceTiles, kindIcon, PickerBody } from '../pickers';
import { removeMonitor, setMonitorInput } from '../setupEdits';
import { useStore, type AgentView } from '../store';
import { useTheme } from '../theme';
import type { SetupMonitor } from '../types';
import { Cell, Disclosure, Group, Note, Row, Screen, SegmentedControl, StatusDot, useAccordion } from '../ui';

const NONE = 'none';

/** Um cartão por monitor. Fechado: em que entrada está cada computador; aberto: uma linha por computador, com a entrada dele. */
function MonitorCard({ view, monitor, open, onToggle }: { view: AgentView; monitor: SetupMonitor; open: boolean; onToggle: () => void }) {
  const t = useTheme();
  const { editSetup } = useStore();
  const [error, setError] = useState<string | null>(null);
  const setup = view.setup;
  if (!setup) return null;

  const live = view.status?.monitors.find((m) => m.id === monitor.id)?.currentInput ?? null;
  const codes = monitor.supportedInputs.length > 0 ? monitor.supportedInputs : DEFAULT_INPUTS;
  const summary = setup.computers
    .filter((c) => monitor.inputs[c.id] != null)
    .map((c) => `${c.name} em ${inputShort(monitor.inputs[c.id]!)}`)
    .join('\n');

  // Salva na hora; o que aparece vem sempre do cadastro salvo, então um erro não deixa nada pela metade.
  const run = async (change: Parameters<typeof editSetup>[1]) => {
    setError(null);
    const result = await editSetup(view.agent.id, change);
    if (!result.ok) setError(result.message ?? 'Não foi possível salvar.');
  };

  const forget = async () => {
    if (await confirmDestructive({ title: `Esquecer ${monitor.model}?`, message: 'Os modos deixam de trocar a entrada dele.', action: 'Esquecer' }))
      await run((s) => removeMonitor(s, monitor.id));
  };

  // Computador sem entrada escolhida nem sugerida: nenhum modo consegue mandar este monitor para ele.
  const missing = setup.computers.filter((c) => monitor.inputs[c.id] === undefined);

  const options = [{ key: NONE, label: 'Nenhuma' }, ...codes.map((code) => ({ key: String(code), label: inputShort(code) }))];

  return (
    <Group>
      <Disclosure
        icon="desktop-outline"
        title={shortModel(monitor.model)}
        subtitle={open ? undefined : [summary || 'Nenhuma entrada escolhida', ...missing.map((c) => `Falta escolher a entrada do ${c.name}`)].join('\n')}
        value={!open && missing.length > 0 ? 'Falta' : undefined}
        valueTone="orange"
        open={open}
        onToggle={onToggle}
      >
        <PickerBody>
          <View style={styles.live}>
            <StatusDot color={live === null ? t.colors.tertiary : t.colors.green} />
            <Text style={[t.type.footnote, { color: t.colors.secondary, flexShrink: 1 }]}>
              {live === null ? 'O PC não consegue ler a entrada agora' : `Agora em ${inputShort(live & 0xff)}`}
            </Text>
          </View>
          {setup.computers.map((c) => {
            const current = monitor.inputs[c.id] ?? null;
            const selected = current === null ? NONE : String(current);
            const choose = (key: string) => {
              if (key === selected) return;
              void run((s) => setMonitorInput(s, monitor.id, c.id, key === NONE ? null : Number(key)));
            };
            return (
              <View key={c.id} style={styles.computer}>
                <View style={styles.computerName}>
                  <Ionicons name={kindIcon(c.kind)} size={18} color={t.colors.label} style={{ marginRight: 8 }} />
                  <Text style={[t.type.headline, { color: t.colors.label, flexShrink: 1 }]}>{c.name}</Text>
                </View>
                {options.length <= 4 ? (
                  <SegmentedControl
                    compact
                    segments={options}
                    selected={selected}
                    onSelect={(key) => {
                      tapLight();
                      choose(key);
                    }}
                  />
                ) : (
                  <ChoiceTiles tiles={options} selected={[selected]} onPress={choose} />
                )}
              </View>
            );
          })}
          {error && <Note tone="red">{error}</Note>}
        </PickerBody>
      </Disclosure>
      {open && <Row title="Esquecer monitor" destructive accessory="none" onPress={() => void forget()} />}
    </Group>
  );
}

/** Ajustes → Monitores: em que entrada de cada monitor está ligado cada computador. */
export function MonitorsScreen() {
  const { views, refresh, refreshing } = useStore();
  const { open, toggle } = useAccordion();
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Note style={styles.intro}>Em que entrada de cada monitor está o cabo de cada computador. O PC descobre sozinho; mude só se um monitor for para a entrada errada.</Note>
      {views.map((v) =>
        !v.setup || v.setup.monitors.length === 0 ? (
          <Group key={v.agent.id} header={views.length > 1 ? v.agent.name : undefined}>
            <Cell>
              <Note style={{ marginTop: 0 }}>{v.setup ? 'Nenhum monitor no cadastro ainda.' : (v.error ?? 'Lendo o cadastro do PC…')}</Note>
            </Cell>
          </Group>
        ) : (
          v.setup.monitors.map((m) => {
            const key = `${v.agent.id}:${m.id}`;
            return <MonitorCard key={key} view={v} monitor={m} open={open === key} onToggle={() => toggle(key)} />;
          })
        ),
      )}
      <Group>
        <Row icon="refresh" title={refreshing ? 'Buscando…' : 'Buscar monitores de novo'} disabled={refreshing} onPress={() => void refresh()} accessory="none" />
      </Group>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { marginHorizontal: 16, marginTop: 0, marginBottom: 16 },
  live: { flexDirection: 'row', alignItems: 'center' },
  computer: { marginTop: 18 },
  computerName: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
});
