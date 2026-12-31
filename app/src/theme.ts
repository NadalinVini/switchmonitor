import { useColorScheme, type TextStyle } from 'react-native';

export type ThemeColors = {
  groupedBg: string;
  cellBg: string;
  label: string;
  secondary: string;
  tertiary: string;
  separator: string;
  tint: string;
  green: string;
  orange: string;
  red: string;
  fill: string;
  /** Cinza do sistema (fundo de ícone neutro). */
  gray: string;
  /** Texto sobre `tint`, `green` ou `red` cheios (botão principal, chip escolhido). */
  onTint: string;
  /** Fundo do que está escolhido (blocos de escolha). */
  tintFill: string;
  /** Versões para texto: as cores cheias do sistema não têm contraste para letras no tema claro. */
  greenText: string;
  orangeText: string;
  redText: string;
  /** Desenho dos monitores: a moldura, a tela com o próprio PC, com outro computador e desligada. */
  screenFrame: string;
  screenSelf: string;
  screenOther: string;
  screenOff: string;
};

/** Cantos do app: `small` ícones; `medium` botões e campos; `large` cartões, listas e avisos. Sempre com curva contínua. */
export const RADIUS = { small: 8, medium: 12, large: 16, pill: 999 } as const;

export type ThemeType = {
  largeTitle: TextStyle;
  title: TextStyle;
  headline: TextStyle;
  body: TextStyle;
  callout: TextStyle;
  footnote: TextStyle;
  caption: TextStyle;
};

export type Theme = { dark: boolean; colors: ThemeColors; type: ThemeType };

/** Cores do sistema do iOS (UIColor semânticas), claro e escuro. */
const light: ThemeColors = {
  groupedBg: '#F2F2F7',
  cellBg: '#FFFFFF',
  label: '#000000',
  secondary: 'rgba(60,60,67,0.6)',
  tertiary: 'rgba(60,60,67,0.3)',
  separator: 'rgba(60,60,67,0.29)',
  tint: '#007AFF',
  green: '#34C759',
  orange: '#FF9500',
  red: '#FF3B30',
  fill: 'rgba(120,120,128,0.12)',
  gray: '#8E8E93',
  onTint: '#FFFFFF',
  tintFill: 'rgba(0,122,255,0.12)',
  greenText: '#1F7A35',
  orangeText: '#C93400',
  redText: '#D70015',
  screenFrame: '#1F1F1F',
  screenSelf: '#0A6FE0',
  screenOther: '#E5E5EA',
  screenOff: '#3A3A3C',
};

const dark: ThemeColors = {
  groupedBg: '#000000',
  cellBg: '#1C1C1E',
  label: '#FFFFFF',
  secondary: 'rgba(235,235,245,0.6)',
  tertiary: 'rgba(235,235,245,0.3)',
  separator: 'rgba(84,84,88,0.6)',
  tint: '#0A84FF',
  green: '#30D158',
  orange: '#FF9F0A',
  red: '#FF453A',
  fill: 'rgba(120,120,128,0.24)',
  gray: '#8E8E93',
  onTint: '#FFFFFF',
  tintFill: 'rgba(10,132,255,0.24)',
  greenText: '#30D158',
  orangeText: '#FF9F0A',
  redText: '#FF6961',
  screenFrame: '#5A5A5E',
  screenSelf: '#0A6FE0',
  screenOther: '#E5E5EA',
  screenOff: '#2C2C2E',
};

/** Escala de texto do iOS (Dynamic Type no tamanho padrão); títulos com tracking levemente negativo. */
const type: ThemeType = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: -0.37 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.26 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.41 },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400', letterSpacing: 0 },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: '400', letterSpacing: 0 },
  footnote: { fontSize: 15, lineHeight: 20, fontWeight: '400', letterSpacing: 0 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400', letterSpacing: 0 },
};

const LIGHT: Theme = { dark: false, colors: light, type };
const DARK: Theme = { dark: true, colors: dark, type };

/** Tema do iPhone agora (claro ou escuro). */
export function useTheme(): Theme {
  return useColorScheme() === 'light' ? LIGHT : DARK;
}
