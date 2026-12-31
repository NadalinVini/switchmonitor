import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { shortModel } from '../modes';
import { donoDoMonitor, monitoresDaMesa, type Encaixe, type Telinha } from '../painel';
import { kindIcon } from '../pickers';
import type { AgentView } from '../store';
import { RADIUS, useTheme, type ThemeColors } from '../theme';
import type { Setup } from '../types';
import { PressableScale } from '../ui';

/** Os monitores desenhados, cada um com o logotipo do computador que mostra. Tocar num deles abre a janela de troca. */
export function Monitores({ view, setup, medidas, desligado, onAbrir }: { view: AgentView; setup: Setup; medidas: Encaixe; desligado: boolean; onAbrir: (monitorId: string) => void }) {
  const t = useTheme();
  const monitores = monitoresDaMesa(setup);
  const online = view.link === 'online';
  const { larguraMonitor: largura, vaoMonitores } = medidas;
  const muitos = monitores.length > 2;
  return (
    <View style={[styles.cartao, { backgroundColor: t.colors.cellBg, columnGap: vaoMonitores, opacity: online ? 1 : 0.45 }]}>
      {monitores.map((m) => {
        const { dono, lembrado } = donoDoMonitor(m, view.status);
        const computador = setup.computers.find((c) => c.id === dono);
        const proprio = !!computador && computador.id === view.agent.agentId;
        const nome = shortModel(m.model);
        const onde = !online ? '' : computador ? `no ${computador.name}` : dono === undefined ? 'em outra entrada' : 'não sei';
        return (
          <PressableScale
            key={m.id}
            disabled={desligado}
            accessibilityLabel={`${nome}${onde ? `, ${onde}` : ''}${lembrado ? ', pela última troca' : ''}`}
            accessibilityHint="Abre a troca deste monitor"
            onPress={() => onAbrir(m.id)}
            style={{ width: largura, alignItems: 'center' }}
          >
            <View style={[styles.moldura, { width: largura, height: largura * 0.625, backgroundColor: t.colors.screenFrame }]}>
              <View style={[styles.tela, { backgroundColor: !computador ? t.colors.screenOff : proprio ? t.colors.screenSelf : t.colors.screenOther }]}>
                {computador ? (
                  <Ionicons name={kindIcon(computador.kind)} size={largura > 90 ? 34 : 22} color={proprio ? 'white' : '#1C1C1E'} />
                ) : online ? (
                  <Ionicons name={dono === undefined ? 'swap-horizontal' : 'help'} size={26} color="#AEAEB2" />
                ) : null}
              </View>
            </View>
            <View style={[styles.haste, { backgroundColor: t.colors.screenFrame }]} />
            <View style={[styles.pe, { backgroundColor: t.colors.screenFrame }]} />
            <View style={[styles.legenda, muitos ? styles.legendaEmpilhada : { maxWidth: largura + vaoMonitores - 6 }]}>
              <Text numberOfLines={1} style={[t.type.caption, { color: t.colors.label, fontWeight: '600' }, muitos ? { flexShrink: 1 } : { flexShrink: 0, maxWidth: '65%' }]}>
                {nome}
              </Text>
              {!!onde && (
                <Text numberOfLines={1} style={[t.type.caption, { color: t.colors.secondary, flexShrink: 1 }]}>
                  {onde}
                </Text>
              )}
              {online && !muitos && <Ionicons name="chevron-forward" size={13} color={t.colors.secondary} />}
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
}

const CORES: Record<Telinha, keyof ThemeColors | null> = { proprio: 'screenSelf', outro: 'screenOther', apagado: 'screenOff', igual: null };

/** Os monitores de um modo em miniatura, com as mesmas cores do cartão. Contorno sem cor: o modo não mexe nele. */
export function Miniatura({ telas }: { telas: Telinha[] }) {
  const t = useTheme();
  const largura = telas.length > 3 ? 18 : telas.length > 2 ? 23 : 28;
  return (
    <View style={styles.miniaturas}>
      {telas.map((tela, i) => {
        const cor = CORES[tela];
        return <View key={i} style={[styles.miniatura, { width: largura, borderColor: cor ? t.colors.screenFrame : t.colors.tertiary, backgroundColor: cor ? t.colors[cor] : 'transparent' }]} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // As alturas daqui são as de MEDIDAS e alturaDoCartao, em painel.ts.
  cartao: { flexDirection: 'row', justifyContent: 'center', borderRadius: RADIUS.large, borderCurve: 'continuous', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  moldura: { borderRadius: 10, borderCurve: 'continuous', padding: 4 },
  tela: { flex: 1, borderRadius: 7, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  haste: { width: 14, height: 7 },
  pe: { width: 48, height: 4, borderRadius: 2 },
  legenda: { flexDirection: 'row', alignItems: 'center', columnGap: 4, paddingTop: 7, paddingBottom: 6 },
  legendaEmpilhada: { flexDirection: 'column', maxWidth: '100%' },
  miniaturas: { flexDirection: 'row', gap: 3 },
  miniatura: { height: 19, borderRadius: 4, borderCurve: 'continuous', borderWidth: 2 },
});
