import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { RestartPc } from '../components/RestartPc';
import { confirmDestructive } from '../confirm';
import { isDemo } from '../demo/montar';
import { inputShort } from '../inputs';
import { shortModel } from '../modes';
import type { AjustesProps } from '../navigation';
import { kindIcon, kindLabel } from '../pickers';
import { removeComputer, renameComputer } from '../setupEdits';
import { useStore } from '../store';
import { RADIUS, useTheme } from '../theme';
import { Group, Note, Row, Screen } from '../ui';
import { linkSummary } from './ComputersScreen';

/**
 * Ajustes → Computadores → um computador. `computerId` null = o próprio PC pareado (esquecer o pareamento, reiniciar);
 * senão, um destino do cadastro (remover). O nome salva sozinho ao terminar de digitar.
 */
export function ComputerScreen({ route, navigation }: AjustesProps<'Computador'>) {
  const t = useTheme();
  const { views, editSetup, forgetAgent } = useStore();
  const view = views.find((v) => v.agent.id === route.params.agentId);
  const isAgent = route.params.computerId === null;
  const id = isAgent ? view?.agent.agentId : route.params.computerId;
  const saved = view?.setup?.computers.find((c) => c.id === id);
  const savedName = saved?.name ?? (isAgent ? view?.agent.name : undefined) ?? '';
  const kind = saved?.kind ?? view?.agent.kind ?? 'windows';
  const [name, setName] = useState(savedName);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setName(savedName), [savedName]);

  if (!view || (!isAgent && !saved)) {
    return (
      <Screen>
        <Note style={{ textAlign: 'center' }}>Este computador não está mais no cadastro.</Note>
      </Screen>
    );
  }

  const run = async (change: Parameters<typeof editSetup>[1]) => {
    setError(null);
    const result = await editSetup(view.agent.id, change);
    if (!result.ok) setError(result.message ?? 'Não foi possível salvar.');
    return result.ok;
  };
  const saveName = async () => {
    const next = name.trim();
    if (!saved || !next || next === saved.name) return setName(savedName);
    if (!(await run((s) => renameComputer(s, saved.id, next)))) setName(savedName);
  };
  const forget = async () => {
    const yes = await confirmDestructive({
      title: `Esquecer ${savedName}?`,
      message: 'Este celular deixa de controlar o computador até você escanear o QR code de novo. Os modos continuam no PC.',
      action: 'Esquecer',
    });
    if (!yes) return;
    navigation.goBack();
    forgetAgent(view.agent.id);
  };
  const remove = async () => {
    if (!saved) return;
    if (!(await confirmDestructive({ title: `Remover ${saved.name}?`, message: 'Os modos dele também saem.', action: 'Remover' }))) return;
    if (await run((s) => removeComputer(s, saved.id))) navigation.goBack();
  };

  const link = linkSummary(view);
  const linkColor = { green: t.colors.greenText, orange: t.colors.orangeText, red: t.colors.redText }[link.tone];
  const monitors = view.setup?.monitors ?? [];

  return (
    <Screen>
      <View style={styles.hero}>
        <View style={[styles.icon, { backgroundColor: isAgent ? t.colors.tint : t.colors.gray }]}>
          <Ionicons name={kindIcon(kind)} size={40} color={t.colors.onTint} />
        </View>
        <Text accessibilityRole="header" style={[t.type.title, { color: t.colors.label, marginTop: 12, textAlign: 'center' }]}>
          {savedName}
        </Text>
        <Text style={[t.type.footnote, { color: isAgent ? linkColor : t.colors.secondary, marginTop: 2 }]}>
          {isAgent ? link.text : `${kindLabel(kind)} · recebe os monitores`}
        </Text>
        {isAgent && view.link !== 'online' && !!view.error && <Note style={{ textAlign: 'center' }}>{view.error}</Note>}
      </View>

      <Group footer={error ?? undefined}>
        <View style={styles.field}>
          <Text style={[t.type.body, { color: t.colors.label }]}>Nome</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            onBlur={() => void saveName()}
            editable={!!saved}
            returnKeyType="done"
            clearButtonMode="while-editing"
            accessibilityLabel="Nome do computador"
            style={[t.type.body, styles.input, { color: t.colors.secondary }]}
          />
        </View>
        {isAgent && <Row title="Endereço" value={view.agent.agentUrl.replace(/^https?:\/\//, '')} />}
      </Group>

      {monitors.length > 0 && (
        <Group header="Entrada em cada monitor">
          {monitors.map((m) => {
            const code = id ? m.inputs[id] : null;
            return <Row key={m.id} title={shortModel(m.model)} value={code != null ? inputShort(code) : 'Nenhuma'} onPress={() => navigation.navigate('Monitores')} />;
          })}
        </Group>
      )}

      {isAgent && kind === 'windows' && (
        <Group>
          <RestartPc computer={view.agent} row />
        </Group>
      )}
      {/* O PC da demonstração não tem pareamento para esquecer: ela sai pela faixa ou em Ajustes → Demonstração. */}
      {!isDemo(view.agent) || !isAgent ? (
        <Group footer={isAgent ? 'Apaga só o pareamento deste celular.' : undefined}>
          {isAgent ? (
            <Row title="Esquecer este PC" destructive accessory="none" onPress={() => void forget()} />
          ) : (
            <Row title={`Remover ${savedName}`} destructive accessory="none" onPress={() => void remove()} />
          )}
        </Group>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: 8, paddingBottom: 24, paddingHorizontal: 16 },
  icon: { width: 76, height: 76, borderRadius: RADIUS.large, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  field: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  input: { flex: 1, minHeight: 44, textAlign: 'right', marginLeft: 16, paddingVertical: 0 },
});
