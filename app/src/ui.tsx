import { Ionicons } from '@expo/vector-icons';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { Children, createContext, Fragment, useCallback, useContext, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  LayoutAnimation,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Platform,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReduceMotion } from './feedback';
import { RADIUS, useTheme, type ThemeColors } from './theme';
import type { TelaRolavel } from './tutorial/rolagem';

export type IconName = keyof typeof Ionicons.glyphMap;

const HAIRLINE = StyleSheet.hairlineWidth;

/** Cor de texto de cada tom (verde, laranja e vermelho têm versões mais escuras no tema claro). */
const TEXT_COLOR = { label: 'label', secondary: 'secondary', green: 'greenText', orange: 'orangeText', red: 'redText' } as const;
export type Tone = keyof typeof TEXT_COLOR;

/** Altura a mais que cobre o fim das telas, além da barra de abas (a faixa da demonstração, no iPhone). */
export const ExtraBottomContext = createContext(0);

/** Tela rolável de lista agrupada: fundo do sistema, conteúdo por baixo do cabeçalho translúcido, puxar para atualizar. */
export function Screen({
  children,
  refreshing,
  onRefresh,
  contentStyle,
  tour,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  /** Para o tutorial rolar até o que está explicando. */
  tour?: TelaRolavel;
}) {
  const t = useTheme();
  // No iOS a barra de abas (desenhada pelo JS) é translúcida e fica por cima do conteúdo. O ajuste automático já
  // cobre o topo e a área do indicador de início; aqui só entra o resto da altura da barra, sem contar duas vezes.
  const insets = useSafeAreaInsets();
  const tabBar = useContext(BottomTabBarHeightContext) ?? 0;
  const extra = useContext(ExtraBottomContext);
  const bottom = (Platform.OS === 'ios' ? Math.max(0, tabBar - insets.bottom) : 0) + extra;
  // O indicador só gira quando a pessoa puxa: um "atualizando" já ligado ao abrir a tela esconde o título grande
  // e deixa uma faixa vazia no topo (RefreshControl com título grande no iOS).
  const [pulled, setPulled] = useState(false);
  useEffect(() => {
    if (!refreshing) setPulled(false);
  }, [refreshing]);
  return (
    <ScrollView
      ref={tour?.rolagem}
      style={{ flex: 1, backgroundColor: t.colors.groupedBg }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
      scrollIndicatorInsets={{ bottom }}
      contentContainerStyle={[styles.screenContent, { paddingBottom: bottom }, contentStyle]}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={pulled && !!refreshing}
            onRefresh={() => {
              setPulled(true);
              onRefresh();
            }}
            tintColor={t.colors.secondary}
          />
        ) : undefined
      }
    >
      {tour && <View ref={tour.inicio} collapsable={false} />}
      {children}
      {tour && <View ref={tour.fim} collapsable={false} />}
    </ScrollView>
  );
}

/** Anima a próxima mudança de layout (abrir/fechar uma seção) por mola sem pulinho; com "Reduzir movimento", só esmaece. */
export function animateLayout(reduce: boolean): void {
  LayoutAnimation.configureNext(
    reduce
      ? LayoutAnimation.create(160, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity)
      : {
          duration: 320,
          create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
          update: { type: LayoutAnimation.Types.spring, springDamping: 1 },
          delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
        },
  );
}

/** Uma seção aberta por vez: `open` é a chave aberta (ou null); `toggle` abre/fecha com animação. */
export function useAccordion(): { open: string | null; toggle: (key: string) => void } {
  const reduce = useReduceMotion();
  const [open, setOpen] = useState<string | null>(null);
  const toggle = useCallback(
    (key: string) => {
      animateLayout(reduce);
      setOpen((o) => (o === key ? null : key));
    },
    [reduce],
  );
  return { open, toggle };
}

/** Linha recolhida que mostra o valor atual ("Tecla de atalho — Nenhuma") e abre o conteúdo embaixo dela ao tocar. Vai dentro de um `Group`. */
export function Disclosure({
  title,
  subtitle,
  value,
  valueTone,
  icon,
  iconColor,
  open,
  onToggle,
  children,
}: {
  title: string;
  subtitle?: string;
  value?: string;
  valueTone?: 'secondary' | 'red' | 'orange' | 'green';
  icon?: IconName;
  iconColor?: string;
  open: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  const t = useTheme();
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[title, value ?? subtitle].filter(Boolean).join(', ')}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.colors.fill : 'transparent' }]}
      >
        {icon && (
          <View style={[styles.rowIcon, { backgroundColor: iconColor ?? t.colors.tint }]}>
            <Ionicons name={icon} size={18} color={t.colors.onTint} />
          </View>
        )}
        <View style={styles.rowText}>
          <Text style={[t.type.body, { color: t.colors.label }]}>{title}</Text>
          {!!subtitle && <Text style={[t.type.caption, { color: t.colors.secondary, marginTop: 2 }]}>{subtitle}</Text>}
        </View>
        {!!value && (
          <Text style={[t.type.body, styles.disclosureValue, { color: t.colors[TEXT_COLOR[valueTone ?? 'secondary']] }]} numberOfLines={1}>
            {value}
          </Text>
        )}
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={t.colors.tertiary} style={{ marginLeft: 6 }} />
      </Pressable>
      {open && <View style={styles.disclosureBody}>{children}</View>}
    </View>
  );
}

/** Linha de escolha dentro de uma seção aberta: marca à direita, como nos Ajustes do iOS. */
export function OptionRow({
  title,
  subtitle,
  selected,
  disabled,
  onPress,
  leading,
  trailing,
  destructive,
  hideCheck,
}: {
  title: string;
  subtitle?: string;
  /** O próprio `trailing` mostra a escolha. */
  hideCheck?: boolean;
  destructive?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  leading?: ReactNode;
  trailing?: ReactNode;
}) {
  const t = useTheme();
  const body = (
    <>
      {leading}
      <View style={styles.rowText}>
        <Text style={[t.type.body, { color: destructive ? t.colors.redText : t.colors.label }]}>{title}</Text>
        {!!subtitle && <Text style={[t.type.caption, { color: t.colors.secondary }]}>{subtitle}</Text>}
      </View>
      {trailing}
      {selected && !hideCheck && <Ionicons name="checkmark" size={20} color={t.colors.tint} style={{ marginLeft: 8 }} />}
    </>
  );
  if (!onPress) return <View style={[styles.option, disabled && { opacity: 0.4 }]}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.option, { backgroundColor: pressed ? t.colors.fill : 'transparent', opacity: disabled ? 0.4 : 1 }]}
    >
      {body}
    </Pressable>
  );
}

export type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'error'; message: string };

/** Estado discreto do salvamento automático: "Salvando…", "Salvo" ou o erro do PC em vermelho. */
export function SaveStatus({ state }: { state: SaveState }) {
  const t = useTheme();
  if (state.kind === 'idle') return null;
  const text = state.kind === 'saving' ? 'Salvando…' : state.kind === 'saved' ? 'Salvo' : state.message;
  return (
    <Text accessibilityLiveRegion="polite" style={[t.type.caption, styles.saveStatus, { color: state.kind === 'error' ? t.colors.redText : t.colors.secondary }]}>
      {text}
    </Text>
  );
}

/** Grupo de lista do iOS: título pequeno em maiúsculas, células arredondadas com separador recuado, rodapé. */
export function Group({ header, footer, children, style }: { header?: string; footer?: string; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.group, style]}>
      {!!header && <Text style={[t.type.caption, styles.groupHeader, { color: t.colors.secondary }]}>{header.toUpperCase()}</Text>}
      {items.length > 0 && (
        <View style={[styles.groupBody, { backgroundColor: t.colors.cellBg }]}>
          {items.map((child, i) => (
            <Fragment key={(child as ReactElement).key ?? i}>
              {i > 0 && <View style={[styles.separator, { backgroundColor: t.colors.separator }]} />}
              {child}
            </Fragment>
          ))}
        </View>
      )}
      {!!footer && <Text style={[t.type.caption, styles.groupFooter, { color: t.colors.secondary }]}>{footer}</Text>}
    </View>
  );
}

/** Célula com conteúdo livre (texto, botões) dentro de um `Group`. */
export function Cell({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.cell, style]}>{children}</View>;
}

/** Linha de lista: ícone colorido, título, valor à direita e seta. */
export function Row({
  icon,
  iconColor,
  title,
  subtitle,
  detail,
  value,
  valueTone,
  onPress,
  destructive,
  accessory,
  disabled,
}: {
  icon?: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  /** Conteúdo livre embaixo do título. */
  detail?: ReactNode;
  value?: string;
  valueTone?: 'secondary' | 'red' | 'orange' | 'green';
  onPress?: () => void;
  destructive?: boolean;
  accessory?: 'chevron' | 'none';
  disabled?: boolean;
}) {
  const t = useTheme();
  const showChevron = (accessory ?? (onPress ? 'chevron' : 'none')) === 'chevron';
  const content = (
    <>
      {icon && (
        <View style={[styles.rowIcon, { backgroundColor: iconColor ?? t.colors.tint }]}>
          <Ionicons name={icon} size={18} color={t.colors.onTint} />
        </View>
      )}
      <View style={styles.rowText}>
        <Text style={[t.type.body, { color: destructive ? t.colors.redText : t.colors.label }]}>{title}</Text>
        {!!subtitle && <Text style={[t.type.caption, { color: t.colors.secondary, marginTop: 2 }]}>{subtitle}</Text>}
        {detail}
      </View>
      {!!value && (
        <Text style={[t.type.body, styles.rowValue, { color: t.colors[TEXT_COLOR[valueTone ?? 'secondary']] }]} numberOfLines={1}>
          {value}
        </Text>
      )}
      {showChevron && <Ionicons name="chevron-forward" size={18} color={t.colors.tertiary} style={{ marginLeft: 6 }} />}
    </>
  );
  if (!onPress) return <View style={[styles.row, disabled && { opacity: 0.4 }]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}, ${value}` : title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.colors.fill : 'transparent' }, disabled && { opacity: 0.4 }]}
    >
      {content}
    </Pressable>
  );
}

/** Encolhe para 0,97 ao apertar, por mola sem pulinho; com "Reduzir movimento", só esmaece. */
export function PressableScale({
  children,
  style,
  disabled,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  const to = (value: number) => Animated.spring(v, { toValue: value, useNativeDriver: true, bounciness: 0, speed: value ? 40 : 20 }).start();
  const animated = reduce
    ? { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) }
    : { transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.97] }) }] };
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      {...props}
      onPressIn={(e) => {
        to(1);
        props.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(0);
        props.onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </Pressable>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

function BaseButton({ title, onPress, loading, disabled, icon, style, accessibilityLabel, bg, fg }: ButtonProps & { bg: string; fg: string }) {
  const t = useTheme();
  const off = disabled || loading;
  return (
    <PressableScale
      onPress={onPress}
      disabled={off}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      style={[styles.button, { backgroundColor: bg, opacity: disabled ? 0.4 : 1 }, style]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon && <Ionicons name={icon} size={20} color={fg} style={{ marginRight: 8 }} />}
          <Text style={[t.type.headline, { color: fg, textAlign: 'center', flexShrink: 1 }]}>{title}</Text>
        </View>
      )}
    </PressableScale>
  );
}

/** Botão cheio na cor de destaque. */
export function PrimaryButton(props: ButtonProps) {
  const t = useTheme();
  return <BaseButton {...props} bg={t.colors.tint} fg={t.colors.onTint} />;
}

/** Botão cinza do sistema (Cancelar, ações secundárias). */
export function SecondaryButton(props: ButtonProps) {
  const t = useTheme();
  return <BaseButton {...props} bg={t.colors.fill} fg={t.colors.tint} />;
}

/** Ação destrutiva discreta: texto vermelho sobre fundo cinza. */
export function DestructiveButton(props: ButtonProps) {
  const t = useTheme();
  return <BaseButton {...props} bg={t.colors.fill} fg={t.colors.redText} />;
}

export type PillState = 'online' | 'offline' | 'outdated' | 'checking' | 'desk' | 'partDesk' | 'offDesk';

const PILL: Record<PillState, { text: string; color: (c: ThemeColors) => string }> = {
  online: { text: 'Conectado', color: (c) => c.green },
  offline: { text: 'Sem resposta', color: (c) => c.secondary },
  outdated: { text: 'Desatualizado', color: (c) => c.orange },
  checking: { text: 'Conectando…', color: (c) => c.tertiary },
  desk: { text: 'Nos monitores', color: (c) => c.green },
  partDesk: { text: 'Em parte dos monitores', color: (c) => c.orange },
  offDesk: { text: 'Fora dos monitores', color: (c) => c.secondary },
};

/** Ponto colorido + estado do computador. */
export function StatusPill({ state, text }: { state: PillState; text?: string }) {
  const t = useTheme();
  const p = PILL[state];
  return (
    <View style={[styles.pill, { backgroundColor: t.colors.fill }]} accessibilityLabel={text ?? p.text}>
      <View style={[styles.dot, { backgroundColor: p.color(t.colors) }]} />
      <Text style={[t.type.caption, { color: t.colors.label }]}>{text ?? p.text}</Text>
    </View>
  );
}

/** Ponto de cor (linhas de estado e histórico). */
export function StatusDot({ color }: { color: string }) {
  return <View style={[styles.dot, { backgroundColor: color, marginRight: 8 }]} />;
}

/** Barra de progresso de 0 a 1, animada por mola. */
export function ProgressBar({ value, tone = 'tint' }: { value: number; tone?: 'tint' | 'green' | 'red' }) {
  const t = useTheme();
  const v = Math.max(0, Math.min(1, value));
  const anim = useRef(new Animated.Value(v)).current;
  useEffect(() => {
    // width não anda no driver nativo; a barra é pequena e muda a cada meio segundo.
    Animated.spring(anim, { toValue: v, useNativeDriver: false, bounciness: 0, speed: 8 }).start();
  }, [anim, v]);
  return (
    <View
      style={[styles.track, { backgroundColor: t.colors.fill }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
    >
      <Animated.View
        style={[styles.trackFill, { backgroundColor: t.colors[tone], width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]}
      />
    </View>
  );
}

export type ToastMessage = { text: string; tone: 'ok' | 'error' | 'info'; loading?: boolean };

/** Aviso no topo que some sozinho em 4 s (enquanto `loading`, fica). */
export function Toast({ message, onHide }: { message: ToastMessage | null; onHide: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  const shown = useRef<ToastMessage | null>(null);
  if (message) shown.current = message;

  useEffect(() => {
    Animated.spring(v, { toValue: message ? 1 : 0, useNativeDriver: true, bounciness: 0, speed: 14 }).start();
    if (!message || message.loading) return;
    const timer = setTimeout(onHide, 4000);
    return () => clearTimeout(timer);
  }, [message, onHide, v]);

  const m = shown.current;
  if (!m) return null;
  const icon: IconName = m.tone === 'ok' ? 'checkmark-circle' : m.tone === 'error' ? 'alert-circle' : 'information-circle';
  const color = m.tone === 'ok' ? t.colors.green : m.tone === 'error' ? t.colors.red : t.colors.tint;
  const motion = reduce ? {} : { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] };
  return (
    <Animated.View
      pointerEvents={message ? 'box-none' : 'none'}
      style={[styles.toastWrap, { top: insets.top + 8, opacity: v }, motion]}
      accessibilityLiveRegion="polite"
    >
      <Pressable
        onPress={m.loading ? undefined : onHide}
        accessibilityRole="alert"
        style={[styles.toast, { backgroundColor: t.colors.cellBg, borderColor: t.colors.separator }]}
      >
        {m.loading ? (
          <ActivityIndicator color={t.colors.secondary} style={{ marginRight: 10 }} />
        ) : (
          <Ionicons name={icon} size={22} color={color} style={{ marginRight: 10 }} />
        )}
        <Text style={[t.type.footnote, { color: t.colors.label, flexShrink: 1 }]}>{m.text}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[t.type.caption, { color: t.colors.secondary, marginBottom: 6 }]}>{label}</Text>
      <TextInput
        placeholderTextColor={t.colors.tertiary}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
        {...props}
        style={[t.type.body, styles.input, { color: t.colors.label, backgroundColor: t.colors.fill }, props.style]}
      />
    </View>
  );
}

/** Tela sem conteúdo: ícone, título, explicação e uma ação. */
export function EmptyState({
  icon,
  title,
  message,
  children,
  action,
  secondary,
}: {
  icon: IconName;
  title: string;
  message: string;
  /** Entre o texto e os botões. */
  children?: ReactNode;
  action?: { title: string; onPress: () => void };
  secondary?: { title: string; onPress: () => void };
}) {
  const t = useTheme();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={56} color={t.colors.tertiary} />
      <Text style={[t.type.title, { color: t.colors.label, marginTop: 16, textAlign: 'center' }]}>{title}</Text>
      <Text style={[t.type.footnote, { color: t.colors.secondary, marginTop: 8, textAlign: 'center' }]}>{message}</Text>
      {children}
      {action && <PrimaryButton title={action.title} onPress={action.onPress} style={{ marginTop: 24, alignSelf: 'stretch' }} />}
      {secondary && <SecondaryButton title={secondary.title} onPress={secondary.onPress} style={{ marginTop: 12, alignSelf: 'stretch' }} />}
    </View>
  );
}

/** Texto de apoio (nota de rodapé), na cor do tom. */
export function Note({ children, tone = 'secondary', style }: { children: ReactNode; tone?: Tone; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return <Text style={[t.type.footnote, { color: t.colors[TEXT_COLOR[tone]], marginTop: 4 }, style]}>{children}</Text>;
}

/** Título de um bloco dentro de uma célula. */
export function CellTitle({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={[t.type.headline, { color: t.colors.label }]}>{children}</Text>;
}

/** Botões lado a lado, com a mesma largura. */
export function ButtonRow({ children }: { children: ReactNode }) {
  return <View style={styles.buttonRow}>{children}</View>;
}

const styles = StyleSheet.create({
  // O indicador acompanha a curva do trilho: raio do trilho menos a folga.
  segTrack: { flexDirection: 'row', borderRadius: RADIUS.medium, borderCurve: 'continuous', padding: 2 },
  segThumb: { position: 'absolute', top: 2, bottom: 2, left: 2, borderRadius: RADIUS.medium - 2, borderCurve: 'continuous', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  screenContent: { paddingHorizontal: 16, paddingTop: 8 },
  group: { marginBottom: 24 },
  disclosureValue: { marginLeft: 8, maxWidth: '55%', flexShrink: 1 },
  disclosureBody: { paddingBottom: 6 },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  // Cabe no espaço entre os grupos (24): aparecer e sumir não empurra a tela.
  saveStatus: { marginHorizontal: 16, marginTop: -21, marginBottom: 3 },
  groupHeader: { marginHorizontal: 16, marginBottom: 6 },
  groupFooter: { marginHorizontal: 16, marginTop: 6 },
  groupBody: { borderRadius: RADIUS.large, borderCurve: 'continuous', overflow: 'hidden' },
  separator: { height: HAIRLINE, marginLeft: 16 },
  cell: { paddingHorizontal: 16, paddingVertical: 12 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  rowIcon: { width: 30, height: 30, borderRadius: RADIUS.small, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  rowText: { flex: 1 },
  rowValue: { marginLeft: 8, maxWidth: '50%' },
  button: { minHeight: 50, borderRadius: RADIUS.medium, borderCurve: 'continuous', paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  buttonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: RADIUS.pill, paddingHorizontal: 10, paddingVertical: 4 },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginVertical: 8 },
  trackFill: { height: 6, borderRadius: 3 },
  toastWrap: { position: 'absolute', left: 16, right: 16, zIndex: 100, elevation: 100 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.large,
    borderCurve: 'continuous',
    borderWidth: HAIRLINE,
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  input: { borderRadius: RADIUS.medium, borderCurve: 'continuous', paddingHorizontal: 12, paddingVertical: 10, minHeight: 44 },
  buttonRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  empty: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 48, paddingBottom: 24 },
});

export interface Segment {
  key: string;
  label: string;
}

/**
 * Controle segmentado do iOS: trilho cinza, indicador claro que desliza por mola até o segmento escolhido (com
 * "Reduzir movimento", só aparece no lugar). `selected` null = nenhum escolhido; `busy` = spinner naquele segmento.
 */
export function SegmentedControl({
  segments,
  selected,
  busy,
  disabled,
  onSelect,
  compact,
}: {
  segments: Segment[];
  selected: string | null;
  busy?: string | null;
  disabled?: boolean;
  onSelect: (key: string) => void;
  compact?: boolean;
}) {
  const t = useTheme();
  const reduce = useReduceMotion();
  const [width, setWidth] = useState(0);
  const index = segments.findIndex((s) => s.key === selected);
  const segWidth = segments.length > 0 ? Math.max(0, (width - 4) / segments.length) : 0;
  const x = useRef(new Animated.Value(0)).current;
  const shown = useRef(new Animated.Value(index >= 0 ? 1 : 0)).current;
  const placed = useRef(false);

  useEffect(() => {
    if (index < 0 || segWidth === 0) {
      Animated.timing(shown, { toValue: 0, duration: 150, useNativeDriver: true }).start();
      return;
    }
    const to = index * segWidth;
    if (reduce || !placed.current) x.setValue(to);
    else Animated.spring(x, { toValue: to, damping: 26, stiffness: 300, mass: 1, useNativeDriver: true }).start();
    placed.current = true;
    Animated.timing(shown, { toValue: 1, duration: 150, useNativeDriver: true }).start();
  }, [index, segWidth, reduce, x, shown]);

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.segTrack, { backgroundColor: t.colors.fill, opacity: disabled ? 0.4 : 1, minHeight: 44 }]}
    >
      {segWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segThumb,
            { width: segWidth, backgroundColor: t.dark ? '#636366' : '#FFFFFF', opacity: shown, transform: [{ translateX: x }] },
          ]}
        />
      )}
      {segments.map((s) => {
        const on = s.key === selected;
        return (
          <Pressable
            key={s.key}
            accessibilityRole="tab"
            accessibilityLabel={s.label}
            accessibilityState={{ selected: on, disabled: !!disabled, busy: busy === s.key }}
            disabled={disabled || !!busy}
            onPress={() => onSelect(s.key)}
            hitSlop={{ top: 2, bottom: 2 }}
            style={({ pressed }) => [styles.segItem, { opacity: pressed && !on ? 0.6 : 1 }]}
          >
            {busy === s.key ? (
              <ActivityIndicator size="small" color={t.colors.secondary} />
            ) : (
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[compact ? t.type.footnote : t.type.callout, { color: t.colors.label, fontWeight: on ? '600' : '500' }]}>
                {s.label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
