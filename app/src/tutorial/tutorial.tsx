import { useIsFocused } from '@react-navigation/native';
import { TourTarget, useTourGuide, type TooltipProps, type TourGuideConfig, type TourStep } from '@wrack/react-native-tour-guide';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDemo } from '../demo/demo';
import { tapLight, useReduceMotion } from '../feedback';
import { useStore } from '../store';
import { RADIUS, useTheme } from '../theme';
import { PrimaryButton, SecondaryButton } from '../ui';
import { ABAS, rolarAte, TITULO, type TelaRolavel } from './rolagem';
import { DICA_LIGAR, PASSOS, type AlvoId, type Passo } from './textos';
import { gravarVisto, lerVisto, NADA_VISTO, TUDO_VISTO, type Visto } from './visto';

interface Tutorial {
  /** Já se sabe o que a pessoa viu: antes disso, nenhuma tela deve aparecer. */
  pronto: boolean;
  visto: Visto;
  apresentando: boolean;
  /** Ajustes → Como usar o app. */
  rever: () => void;
  /** Fecha a apresentação; `verTelas` = começar o tour mesmo que ele já tenha sido visto. */
  fecharApresentacao: (verTelas: boolean) => void;
  tourPedido: boolean;
  marcar: (parte: keyof Visto) => void;
}

const TutorialContext = createContext<Tutorial | null>(null);

export function useTutorial(): Tutorial {
  const c = useContext(TutorialContext);
  if (!c) throw new Error('useTutorial fora do TutorialProvider');
  return c;
}

export function TutorialProvider({ children }: { children: ReactNode }) {
  const { ready, views } = useStore();
  const demo = useDemo();
  const [visto, setVisto] = useState<Visto | null>(null);
  const [revendo, setRevendo] = useState(false);
  const [tourPedido, setTourPedido] = useState(false);
  const carregou = useRef(false);

  // Só na abertura: quem já tinha um PC pareado antes do tutorial existir não é interrompido.
  useEffect(() => {
    if (!ready || carregou.current) return;
    carregou.current = true;
    // A demonstração tem o próprio tour, que não conta como visto para o PC de verdade; a dica de ligar fala da ponte e do Atalho, que ela não usa.
    if (demo.open) {
      setVisto({ apresentacao: true, tour: demo.tourSeen, ligar: true });
      return;
    }
    const jaUsava = views.length > 0;
    void lerVisto().then((v) => {
      if (!v && jaUsava) gravarVisto(TUDO_VISTO);
      setVisto(v ?? (jaUsava ? TUDO_VISTO : NADA_VISTO));
    });
  }, [ready, views, demo.open, demo.tourSeen]);

  const { open: naDemo, markTour } = demo;
  const marcar = useCallback((parte: keyof Visto) => {
    if (parte === 'tour') setTourPedido(false);
    if (naDemo) {
      if (parte === 'tour') markTour();
      setVisto((v) => v && { ...v, [parte]: true });
      return;
    }
    setVisto((v) => {
      if (!v || v[parte]) return v;
      const next = { ...v, [parte]: true };
      gravarVisto(next);
      return next;
    });
  }, [naDemo, markTour]);

  const rever = useCallback(() => setRevendo(true), []);
  const fecharApresentacao = useCallback(
    (verTelas: boolean) => {
      setRevendo(false);
      if (verTelas) setTourPedido(true);
      marcar('apresentacao');
    },
    [marcar],
  );

  const value = useMemo<Tutorial>(
    () => ({
      pronto: visto !== null,
      visto: visto ?? TUDO_VISTO,
      apresentando: revendo || visto?.apresentacao === false,
      rever,
      fecharApresentacao,
      tourPedido,
      marcar,
    }),
    [visto, revendo, rever, fecharApresentacao, tourPedido, marcar],
  );
  return <TutorialContext.Provider value={value}>{children}</TutorialContext.Provider>;
}

/** Marca uma parte da tela para o tour apontar. Sem `id`, não muda nada (ex.: o segundo PC da lista). */
export function Alvo({ id, style, children }: { id?: AlvoId; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  if (!id) return <>{children}</>;
  return (
    <TourTarget id={id} style={style}>
      {children}
    </TourTarget>
  );
}

/** Espera a tela assentar (navegação, aviso de pareamento) antes de escurecer. */
const ESPERA_MS = 700;
const FOLGA = 16;

/**
 * Começa o tour na aba Telas: na primeira vez que o PC pareado responde, ou quando a pessoa pede em Ajustes.
 * Devolve as refs da rolagem da tela. Espera a janela que estiver aberta: o iPhone só mostra um Modal por vez. A dica do "Ligar o PC" aparece sozinha uma vez. O tour fica num Modal: nenhum toque chega ao app por baixo.
 */
export function useTourDasTelas(janelaAberta: boolean): TelaRolavel {
  const rolagem = useRef<TelaRolavel['rolagem']['current']>(null);
  const inicio = useRef<TelaRolavel['inicio']['current']>(null);
  const fim = useRef<TelaRolavel['fim']['current']>(null);
  const tela = useMemo<TelaRolavel>(() => ({ rolagem, inicio, fim }), []);
  const { bottom } = useSafeAreaInsets();
  const { views, audioPrompt, applying } = useStore();
  const { pronto, visto, apresentando, tourPedido, marcar } = useTutorial();
  const { startTour, getTarget, isActive } = useTourGuide();
  const reduce = useReduceMotion();
  const t = useTheme();
  const focused = useIsFocused();

  const livre = pronto && focused && !apresentando && !isActive && !audioPrompt && !applying && !janelaAberta;
  const pcNaTela = views.some((v) => v.agent.kind === 'windows' && v.link === 'online' && !!v.setup && v.setup.monitors.length > 0);
  const pcDormindo = views.some((v) => v.agent.kind === 'windows' && v.link === 'offline' && v.errorStatus == null);
  const oQue = !livre ? null : tourPedido || (!visto.tour && pcNaTela) ? 'tour' : !visto.ligar && pcDormindo ? 'ligar' : null;

  useEffect(() => {
    if (!oQue) return;
    const timer = setTimeout(() => {
      const passos: Passo[] = (oQue === 'tour' ? PASSOS : [DICA_LIGAR]).filter((p) => getTarget(p.id));
      if (passos.length === 0) {
        if (oQue === 'tour') marcar('tour');
        return;
      }
      const steps = passos.map(
        (p, i): TourStep => ({
          id: p.id,
          targetId: p.id,
          title: p.titulo,
          description: p.texto,
          spotlightPadding: p.fixo ? 10 : 8,
          spotlightBorderRadius: RADIUS.large + 4,
          accessibilityLabel: `Tutorial, passo ${i + 1} de ${passos.length}. ${p.titulo}. ${p.texto}`,
          before: p.fixo ? undefined : () => rolarAte(getTarget(p.id)?.ref.current, tela, { bottom }),
        }),
      );
      const config: TourGuideConfig = {
        tourId: oQue,
        renderTooltip: (props) => <Cartao {...props} />,
        motion: reduce ? 'none' : 'morph',
        statusBarStyle: 'light-content',
        // O título da tela (em cima) e a barra de abas (embaixo) cobrem o conteúdo.
        extraInsets: { top: TITULO, bottom: ABAS },
        spotlightStyles: { overlayColor: 'black', overlayOpacity: 0.72, enablePulse: !reduce, pulseColor: t.colors.tint },
        onTourEnd: () => marcar(oQue),
      };
      startTour(steps, config);
    }, ESPERA_MS);
    return () => clearTimeout(timer);
  }, [oQue, getTarget, startTour, marcar, reduce, tela, bottom, t.colors.tint]);

  return tela;
}

/** Cartão do passo, com os componentes do app (o da biblioteca esconde os botões do VoiceOver). */
function Cartao({ title, description, position, targetHeight = 0, currentStep, totalSteps, onNext, onPrev, onSkip, isLastStep, screenWidth = 0, screenHeight = 0, insets }: TooltipProps) {
  const t = useTheme();
  const [altura, setAltura] = useState(0);
  const topo = (insets?.top ?? 0) - TITULO + FOLGA / 2;
  const fundo = screenHeight - (insets?.bottom ?? 0) + ABAS - FOLGA / 2;
  const largura = Math.min(420, screenWidth - 2 * FOLGA);
  const abaixo = position.y + targetHeight + FOLGA + 4;
  const acima = position.y - FOLGA - 4 - altura;
  // Embaixo do destaque se couber; senão em cima; senão no lado com mais espaço, sem sair da tela.
  const ideal = abaixo + altura <= fundo ? abaixo : acima >= topo ? acima : position.y - topo > fundo - abaixo ? topo : fundo - altura;
  const unico = totalSteps === 1;
  return (
    <View
      onLayout={(e) => setAltura(e.nativeEvent.layout.height)}
      style={[
        styles.cartao,
        {
          width: largura,
          left: (screenWidth - largura) / 2,
          top: Math.max(topo, ideal),
          maxHeight: fundo - topo,
          backgroundColor: t.dark ? '#2C2C2E' : t.colors.cellBg,
          opacity: altura > 0 ? 1 : 0,
        },
      ]}
    >
      <View style={styles.cabeca}>
        <Text accessibilityRole="header" style={[t.type.title, { color: t.colors.label, flex: 1 }]}>
          {title}
        </Text>
        {!unico && !isLastStep && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pular o tutorial"
            onPress={onSkip}
            hitSlop={8}
            style={({ pressed }) => [styles.pular, { opacity: pressed ? 0.5 : 1 }]}
          >
            <Text style={[t.type.body, { color: t.colors.tint }]}>Pular</Text>
          </Pressable>
        )}
      </View>
      <Text style={[t.type.callout, { color: t.colors.label }]}>{description}</Text>
      <View style={styles.pe}>
        {!unico && (
          <Text accessibilityLabel={`Passo ${currentStep + 1} de ${totalSteps}`} style={[t.type.footnote, { color: t.colors.secondary, flex: 1 }]}>
            {`${currentStep + 1} de ${totalSteps}`}
          </Text>
        )}
        {onPrev && <SecondaryButton title="Voltar" onPress={onPrev} />}
        <PrimaryButton
          title={unico ? 'Entendi' : isLastStep ? 'Concluir' : 'Próximo'}
          onPress={() => {
            tapLight();
            onNext();
          }}
          style={unico ? { flex: 1 } : undefined}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cartao: { position: 'absolute', borderRadius: RADIUS.large, borderCurve: 'continuous', padding: 16, zIndex: 10000 },
  cabeca: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 6 },
  pular: { minHeight: 28, justifyContent: 'center' },
  pe: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
});
