import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Switch, Text } from 'react-native';
import { tapLight } from '../feedback';
import { POLITICA_URL, SUPORTE } from '../suporte/config';
import { apagarErros, consentir, lerConsentimento, listarErros, type Registro } from '../suporte/erros';
import { useTheme } from '../theme';
import { Cell, Disclosure, Group, Note, Row, Screen, useAccordion } from '../ui';

const quando = (at: string) => new Date(at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Ajustes → Privacidade: autorizar ou não os relatórios de erro, ver o que está guardado e a política. */
export function PrivacidadeScreen() {
  const t = useTheme();
  const { open, toggle } = useAccordion();
  const [sim, setSim] = useState(false);
  const [erros, setErros] = useState<Registro[]>([]);
  useEffect(() => {
    void lerConsentimento().then((v) => setSim(v === true));
    void listarErros().then(setErros);
  }, []);

  return (
    <Screen>
      {SUPORTE.erros ? (
        <Group footer="Quando algo falha, o app avisa quem o desenvolve, para corrigir antes de você precisar pedir. Vai só o erro e a versão do app: sem nomes, endereços, números de série nem chaves. O app funciona igual sem isso.">
          <Cell style={styles.toggle}>
            <Text style={[t.type.body, { color: t.colors.label, flex: 1 }]}>Enviar relatórios de erro</Text>
            <Switch
              value={sim}
              accessibilityLabel="Enviar relatórios de erro"
              onValueChange={(v) => {
                tapLight();
                setSim(v);
                void consentir(v);
              }}
            />
          </Cell>
        </Group>
      ) : (
        <Group>
          <Cell>
            <Note style={{ marginTop: 0 }}>Esta versão não envia relatórios de erro. Os erros ficam neste celular e só saem se você os incluir num pedido ao suporte.</Note>
          </Cell>
        </Group>
      )}

      <Group header="Erros guardados neste celular" footer={erros.length > 0 ? 'Já sem dados que identificam você ou a sua rede. Ficam os 20 mais recentes.' : undefined}>
        {erros.length === 0 ? (
          <Cell>
            <Note style={{ marginTop: 0 }}>Nenhum.</Note>
          </Cell>
        ) : (
          erros.map((e, i) => (
            <Disclosure key={`${e.at}-${i}`} title={quando(e.at)} subtitle={e.mensagem.slice(0, 80)} open={open === `${i}`} onToggle={() => toggle(`${i}`)}>
              <Text selectable style={[t.type.caption, styles.detail, { color: t.colors.secondary }]}>{`${e.tipo}: ${e.mensagem}`}</Text>
            </Disclosure>
          ))
        )}
        {erros.length > 0 && <Row title="Apagar" destructive accessory="none" onPress={() => void apagarErros().then(() => setErros([]))} />}
      </Group>

      <Group>
        <Row icon="document-text-outline" title="Política de privacidade" onPress={() => void Linking.openURL(POLITICA_URL).catch(() => {})} />
      </Group>
    </Screen>
  );
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  detail: { paddingHorizontal: 16, paddingBottom: 14 },
});
