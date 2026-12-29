import { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { parecidas } from '../ajuda/perguntas';
import { useDemo } from '../demo/demo';
import { error as hapticError, success, tapLight } from '../feedback';
import type { AjustesProps } from '../navigation';
import { useStore } from '../store';
import { SUPORTE, VERSAO } from '../suporte/config';
import { listarErros, type Registro } from '../suporte/erros';
import { diagnostico, montarTicket, TIPOS, type TipoTicket } from '../suporte/ticket';
import { useTheme } from '../theme';
import { Cell, Disclosure, Group, Note, PrimaryButton, Row, Screen, SegmentedControl } from '../ui';

const DICA: Record<TipoTicket, string> = {
  duvida: 'O que você quer saber?',
  problema: 'O que você fez, o que esperava e o que aconteceu?',
  melhoria: 'O que o app deveria fazer, e em que situação isso ajudaria?',
};

/** Ajustes → Falar com o suporte. Mostra antes as perguntas parecidas e, no fim, o texto exato que vai ser enviado. */
export function TicketScreen({ route, navigation }: AjustesProps<'Ticket'>) {
  const t = useTheme();
  const { views } = useStore();
  const demo = useDemo();
  const [tipo, setTipo] = useState<TipoTicket>('duvida');
  const [assunto, setAssunto] = useState(route.params?.assunto ?? '');
  const [descricao, setDescricao] = useState('');
  const [incluir, setIncluir] = useState(true);
  const [erros, setErros] = useState<Registro[]>([]);
  const [ver, setVer] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    void listarErros().then(setErros);
  }, []);

  const sugestoes = useMemo(() => parecidas(`${assunto} ${descricao}`), [assunto, descricao]);
  const ticket = useMemo(() => {
    const reais = demo.open ? [] : views;
    const diag = incluir ? diagnostico(reais, { app: VERSAO, sistema: `${Platform.OS === 'ios' ? 'iOS' : Platform.OS} ${Platform.Version ?? ''}`.trim() }, erros) : null;
    return montarTicket({ tipo, assunto, descricao }, diag, reais.map((v) => v.agent.token).filter((x) => x.length > 0));
  }, [demo.open, views, incluir, erros, tipo, assunto, descricao]);
  const pronto = assunto.trim().length > 0 && descricao.trim().length > 0;

  const enviar = async () => {
    setAviso(null);
    try {
      if (SUPORTE.email) {
        await Linking.openURL(`mailto:${SUPORTE.email}?subject=${encodeURIComponent(ticket.assunto)}&body=${encodeURIComponent(ticket.corpo)}`);
        success();
        setAviso({ ok: true, texto: 'O e-mail está pronto. Falta só tocar em enviar nele.' });
        return;
      }
    } catch {
      // Sem um app de e-mail: cai na folha de compartilhar.
    }
    try {
      const r = await Share.share({ title: ticket.assunto, message: `${ticket.assunto}\n\n${ticket.corpo}` });
      if (r.action !== Share.dismissedAction) success();
    } catch {
      hapticError();
      setAviso({ ok: false, texto: 'Não consegui abrir o envio. Copie o texto em "Ver o que vai ser enviado".' });
    }
  };

  const input = [t.type.body, { color: t.colors.label }];
  return (
    <Screen>
      <Group>
        <Cell>
          <SegmentedControl
            segments={TIPOS}
            selected={tipo}
            onSelect={(k) => {
              tapLight();
              setTipo(k as TipoTicket);
            }}
          />
        </Cell>
        <Cell style={styles.field}>
          <TextInput value={assunto} onChangeText={setAssunto} placeholder="Assunto" placeholderTextColor={t.colors.tertiary} accessibilityLabel="Assunto" maxLength={120} style={[input, styles.subject]} />
        </Cell>
        <Cell style={styles.field}>
          <TextInput
            value={descricao}
            onChangeText={setDescricao}
            placeholder={DICA[tipo]}
            placeholderTextColor={t.colors.tertiary}
            accessibilityLabel="Descrição"
            multiline
            maxLength={3000}
            style={[input, styles.body]}
          />
        </Cell>
      </Group>

      {sugestoes.length > 0 && (
        <Group header="Talvez isto já responda">
          {sugestoes.map((p) => (
            <Row key={p.id} icon="help-circle-outline" title={p.pergunta} onPress={() => navigation.navigate('Ajuda', { id: p.id })} />
          ))}
        </Group>
      )}

      <Group footer="Versões, quantidades e os últimos erros. Sem nomes, endereços, números de série nem o token.">
        <Cell style={styles.toggle}>
          <Text style={[t.type.body, { color: t.colors.label, flex: 1 }]}>Incluir informações do app</Text>
          <Switch value={incluir} onValueChange={setIncluir} accessibilityLabel="Incluir informações do app" />
        </Cell>
        <Disclosure title="Ver o que vai ser enviado" open={ver} onToggle={() => setVer((v) => !v)}>
          <View style={styles.preview}>
            <Text selectable style={[t.type.footnote, { color: t.colors.secondary }]}>{`${ticket.assunto}\n\n${ticket.corpo}`}</Text>
          </View>
        </Disclosure>
      </Group>

      <PrimaryButton title={SUPORTE.email ? 'Escrever e-mail' : 'Enviar por…'} icon="send" disabled={!pronto} onPress={() => void enviar()} />
      {aviso && <Note tone={aviso.ok ? 'green' : 'red'}>{aviso.texto}</Note>}
      {!pronto && <Note style={{ textAlign: 'center' }}>Preencha o assunto e a descrição.</Note>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: { paddingVertical: 4 },
  subject: { minHeight: 44 },
  body: { minHeight: 130, textAlignVertical: 'top', paddingVertical: 10 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  preview: { paddingHorizontal: 16, paddingBottom: 16 },
});
