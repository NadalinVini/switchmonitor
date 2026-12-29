import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { buscar, SECOES } from '../ajuda/perguntas';
import { Resposta } from '../ajuda/Resposta';
import type { AjustesProps } from '../navigation';
import { useTheme } from '../theme';
import { Cell, Disclosure, Group, Note, Row, Screen, useAccordion } from '../ui';

/** Ajustes → Perguntas frequentes. `route.params.id` abre uma pergunta direto, no alto da lista. */
export function AjudaScreen({ route, navigation }: AjustesProps<'Ajuda'>) {
  const t = useTheme();
  const wanted = route.params?.id;
  const [text, setText] = useState('');
  const { open, toggle } = useAccordion();
  const [first, setFirst] = useState(wanted ?? null);
  const current = open ?? first;
  const found = buscar(text);
  const asked = found.find((p) => p.id === wanted);
  const searching = text.trim().length > 0;

  const question = (p: (typeof found)[number]) => (
    <Disclosure
      key={p.id}
      title={p.pergunta}
      open={current === p.id}
      onToggle={() => {
        // A pergunta que veio aberta não está no acordeão: fecha por aqui.
        if (first) setFirst(null);
        if (first !== p.id) toggle(p.id);
      }}
    >
      <Resposta blocos={p.resposta} />
    </Disclosure>
  );

  return (
    <Screen>
      <View style={[styles.search, { backgroundColor: t.colors.fill }]}>
        <Ionicons name="search" size={18} color={t.colors.secondary} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Buscar: senha, TV, HDMI…"
          placeholderTextColor={t.colors.secondary}
          accessibilityLabel="Buscar nas perguntas"
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
          style={[t.type.body, styles.input, { color: t.colors.label }]}
        />
      </View>
      {searching ? (
        found.length > 0 ? (
          <Group>{found.map(question)}</Group>
        ) : (
          <Group>
            <Cell>
              <Note style={{ marginTop: 0 }}>Nada com essas palavras. Tente uma só, como “som” ou “senha”.</Note>
            </Cell>
          </Group>
        )
      ) : (
        <>
          {asked && <Group>{question(asked)}</Group>}
          {SECOES.map((s) => (
            <Group key={s.id} header={s.titulo}>
              {found.filter((p) => p.secao === s.id && p !== asked).map(question)}
            </Group>
          ))}
        </>
      )}
      <Group footer="Conte o que aconteceu ou o que falta no app.">
        <Row icon="chatbubble-ellipses-outline" iconColor={t.colors.green} title="Não achei o que preciso" onPress={() => navigation.navigate('Ticket', searching ? { assunto: text.trim() } : undefined)} />
      </Group>
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderCurve: 'continuous', paddingHorizontal: 12, minHeight: 44, marginBottom: 20 },
  input: { flex: 1, minHeight: 44, paddingVertical: 8 },
});
