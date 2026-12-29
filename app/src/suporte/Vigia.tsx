import { Component, useEffect, useRef, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { confirmAction } from '../confirm';
import { useDemo } from '../demo/demo';
import { useStore } from '../store';
import { PrimaryButton } from '../ui';
import { SUPORTE, VERSAO } from './config';
import { consentir, lerConsentimento, registrar } from './erros';
import { segredosDe } from './limpar';

/** O que o app sabe agora que não pode sair num relatório. Fora do React: um erro pode acontecer com a tela já desmontada. */
let segredos: string[] = [];
let naDemo = false;
let perguntar: (() => void) | null = null;

/** Na demonstração nada é guardado nem enviado. */
function anotar(erro: unknown, etiquetas: Record<string, string>): Promise<void> {
  if (naDemo) return Promise.resolve();
  return registrar(erro, { segredos, destino: SUPORTE.erros, app: VERSAO, etiquetas }).then(() => perguntar?.());
}

interface Globais {
  ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void };
  HermesInternal?: { enablePromiseRejectionTracker?: (o: { allRejections: boolean; onUnhandled: (id: number, e: unknown) => void }) => void };
}

let instalado = false;
/** Erros que ninguém tratou: o app continua se comportando como antes, só que o erro fica anotado. */
export function instalarVigia(): void {
  if (instalado) return;
  instalado = true;
  const g = globalThis as Globais;
  const antes = g.ErrorUtils?.getGlobalHandler();
  g.ErrorUtils?.setGlobalHandler((e, fatal) => {
    const anotado = anotar(e, { origem: fatal ? 'fatal' : 'js' });
    if (!fatal) return antes?.(e, fatal);
    // O tratamento padrão de um erro fatal fecha o app: espera a anotação chegar ao armazenamento, com limite.
    let feito = false;
    const seguir = () => {
      if (feito) return;
      feito = true;
      antes?.(e, fatal);
    };
    void anotado.then(seguir);
    setTimeout(seguir, 1000);
  });
  if (!__DEV__) g.HermesInternal?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_, e) => void anotar(e, { origem: 'promessa' }) });
}

/** Acompanha o app: mantém a lista do que não pode sair, anota modos que falharam e, no primeiro erro, pergunta se pode enviar. */
export function Vigia() {
  const { views, lastResult } = useStore();
  const { open } = useDemo();
  const perguntando = useRef(false);

  useEffect(() => {
    segredos = open ? [] : segredosDe(views);
    naDemo = open;
  }, [views, open]);

  useEffect(() => {
    if (!lastResult || lastResult.result.ok || lastResult.result.locked) return;
    const falhas = lastResult.result.steps.filter((s) => s.status === 'fail');
    const erro = new Error(falhas.map((s) => `${s.kind}: ${s.message ?? s.reason ?? 'sem motivo'}`).join('; ') || (lastResult.result.error ?? 'sem motivo'));
    erro.name = 'ModoFalhou';
    erro.stack = undefined;
    void anotar(erro, { origem: 'modo', passos: falhas.map((s) => s.kind).join(',') });
  }, [lastResult]);

  useEffect(() => {
    perguntar = () => {
      if (!SUPORTE.erros || perguntando.current) return;
      perguntando.current = true;
      void lerConsentimento().then(async (v) => {
        if (v !== null) return;
        const sim = await confirmAction({
          title: 'Enviar relatórios de erro?',
          message: 'Algo falhou. Com a sua autorização, o app avisa quem o desenvolve, sem nomes, endereços nem chaves de acesso. Dá para mudar em Ajustes → Privacidade.',
          action: 'Autorizar',
        });
        await consentir(sim);
      });
    };
    return () => {
      perguntar = null;
    };
  }, []);

  return null;
}

/** Se uma tela quebrar, mostra uma saída em vez de um app em branco. */
export class LimiteDeErro extends Component<{ children: ReactNode }, { quebrou: boolean }> {
  state = { quebrou: false };
  static getDerivedStateFromError = () => ({ quebrou: true });
  componentDidCatch(erro: Error) {
    void anotar(erro, { origem: 'tela' });
  }
  render() {
    if (!this.state.quebrou) return this.props.children;
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 32, backgroundColor: '#F2F2F7' }}>
        <Text style={{ fontSize: 22, fontWeight: '700', color: 'black', textAlign: 'center' }}>Algo deu errado no app</Text>
        <Text style={{ fontSize: 16, color: '#3C3C43', textAlign: 'center', marginTop: 8, marginBottom: 24 }}>Seus modos continuam guardados no PC. Toque para abrir de novo. Se repetir, conte em Ajustes → Falar com o suporte.</Text>
        <PrimaryButton title="Abrir de novo" onPress={() => this.setState({ quebrou: false })} />
      </View>
    );
  }
}
