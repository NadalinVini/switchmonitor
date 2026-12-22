import type { ComponentRef, RefObject } from 'react';
import { Platform, type ScrollViewInstance, type View } from 'react-native';

/** Refs da tela que o tour rola: a ScrollView e duas marcas sem altura, no começo e no fim do conteúdo. */
export interface TelaRolavel {
  rolagem: RefObject<ScrollViewInstance | null>;
  inicio: RefObject<ComponentRef<typeof View> | null>;
  fim: RefObject<ComponentRef<typeof View> | null>;
}

interface Caixa {
  y: number;
  altura: number;
}

/** measureInWindow como promessa. null se não der para medir (ou se a resposta não vier: o tour não pode travar). */
function medir(node: unknown): Promise<Caixa | null> {
  return new Promise((resolve) => {
    const n = node as { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;
    if (typeof n?.measureInWindow !== 'function') return resolve(null);
    const limite = setTimeout(() => resolve(null), 400);
    n.measureInWindow((_x, y, _w, altura) => {
      clearTimeout(limite);
      resolve({ y, altura });
    });
  });
}

/** Barra do título recolhida e barra de abas do iPhone; as duas são translúcidas e cobrem o conteúdo. */
export const TITULO = 44;
export const ABAS = 49;
const FOLGA = 24;
/** Tempo para a posição nova valer nas medições (no iOS ela chega ao JS logo depois da rolagem). */
const ASSENTAR_MS = 150;

/**
 * Põe o alvo logo abaixo do título, com o cartão embaixo dele; perto do fim da página, para onde a rolagem acaba.
 * Não usa a rolagem da biblioteca: ela passa um número a `measureLayout`, que o React Native novo recusa sem responder,
 * e o passo ficava sem cartão. A posição sai da distância entre o alvo e a marca do início, que não depende de quanto
 * a tela já rolou. Os limites são daqui porque o scrollTo do iOS passa do fim da página.
 */
export async function rolarAte(alvo: unknown, tela: TelaRolavel, insets: { top: number; bottom: number }): Promise<void> {
  const [a, inicio, fim, janela] = await Promise.all([alvo, tela.inicio.current, tela.fim.current, tela.rolagem.current].map(medir));
  if (!a || !inicio || !fim || !janela || janela.altura <= 0) return;
  const ios = Platform.OS === 'ios';
  const topo = ios ? insets.top + TITULO : 0; // o que cobre o começo da ScrollView
  const base = ios ? insets.bottom + ABAS : 0; // o que cobre o fim dela
  const minimo = -topo;
  const maximo = Math.max(minimo, fim.y - inicio.y + base - janela.altura);
  const y = Math.min(maximo, Math.max(minimo, a.y - inicio.y - topo - FOLGA));
  tela.rolagem.current?.scrollTo({ y, animated: false });
  await new Promise((r) => setTimeout(r, ASSENTAR_MS));
}
