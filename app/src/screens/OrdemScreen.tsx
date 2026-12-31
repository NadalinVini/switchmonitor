import { Ionicons } from '@expo/vector-icons';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useContext, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ListaOrdenavel } from '../components/ListaOrdenavel';
import { modeIcon } from '../components/ModeFacts';
import { error as hapticError } from '../feedback';
import type { AjustesProps } from '../navigation';
import { modosDoPainel } from '../painel';
import { orderModes } from '../setupEdits';
import { useStore } from '../store';
import { useTheme } from '../theme';
import { Cell, ExtraBottomContext, Group, Note, SaveStatus, Screen, type SaveState } from '../ui';

/** Ajustes → Modos → Ordem: o que vem primeiro na aba Telas. Cada mudança salva sozinha no PC. */
export function OrdemScreen({ route }: AjustesProps<'Ordem'>) {
  const t = useTheme();
  const { views, editSetup } = useStore();
  const view = views.find((v) => v.agent.id === route.params.agentId);
  const setup = view?.setup;
  const [arrastando, setArrastando] = useState(false);
  const [estado, setEstado] = useState<SaveState>({ kind: 'idle' });
  /** Muda quando o PC recusa: a lista é montada de novo com a ordem que está guardada. */
  const [recusas, setRecusas] = useState(0);
  const coberto = (Platform.OS === 'ios' ? (useContext(BottomTabBarHeightContext) ?? 0) : 0) + useContext(ExtraBottomContext);
  const fila = useRef(Promise.resolve());
  const pedido = useRef(0);

  // Uma gravação de cada vez, na ordem em que a pessoa mexeu; só a última diz como ficou.
  const salvar = (ids: string[]) => {
    const n = ++pedido.current;
    setEstado({ kind: 'saving' });
    fila.current = fila.current.then(async () => {
      if (n !== pedido.current) return; // já há uma ordem mais nova
      const r = await editSetup(route.params.agentId, (s) => orderModes(s, ids));
      if (n !== pedido.current) return;
      if (r.ok) setEstado({ kind: 'saved' });
      else {
        hapticError();
        setEstado({ kind: 'error', message: r.message ?? 'Não foi possível salvar a ordem.' });
        setArrastando(false); // a lista nova não sabe de um dedo que estava na antiga
        setRecusas((x) => x + 1);
      }
    });
  };

  if (!setup) {
    return (
      <Screen>
        <Group>
          <Cell>
            <Note style={{ marginTop: 0 }}>{view?.error ?? 'Sem resposta do computador. Abra o SwitchMonitor no PC.'}</Note>
          </Cell>
        </Group>
      </Screen>
    );
  }

  const modos = modosDoPainel(setup).map((m) => ({ id: m.id, nome: m.name, modo: m }));
  return (
    // Fora do `Screen`: aqui a rolagem desliga durante o arrasto, e no iPhone isso poderia mexer no recuo automático debaixo do título.
    // Por isso o título desta tela não é translúcido (navigation.tsx).
    <ScrollView scrollEnabled={!arrastando} contentInsetAdjustmentBehavior="never" style={{ flex: 1, backgroundColor: t.colors.groupedBg }} contentContainerStyle={[styles.conteudo, { paddingBottom: coberto + 24 }]}>
      <Text style={[t.type.footnote, styles.texto, { color: t.colors.secondary, marginBottom: 12 }]}>Arraste pela alça. O primeiro da lista é o primeiro da aba Telas.</Text>
      <ListaOrdenavel
        key={recusas}
        itens={modos}
        onOrdem={salvar}
        onArrastando={setArrastando}
        linha={({ modo }, posicao) => (
          <View style={styles.linha}>
            <Text style={[t.type.body, styles.numero, { color: t.colors.secondary }]}>{posicao + 1}</Text>
            <Ionicons name={modeIcon(modo)} size={22} color={t.colors.tint} />
            <Text numberOfLines={1} style={[t.type.body, { color: t.colors.label, flex: 1 }]}>
              {modo.name}
            </Text>
          </View>
        )}
      />
      <Text style={[t.type.caption, styles.texto, { color: t.colors.secondary, marginTop: 8, marginBottom: 28 }]}>Se não couberem todos na aba Telas, os últimos ficam no botão Mais.</Text>
      <SaveStatus state={estado} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  conteudo: { paddingHorizontal: 16, paddingTop: 8 },
  texto: { marginHorizontal: 16 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16 },
  numero: { minWidth: 20, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
