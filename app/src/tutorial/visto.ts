import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'switchmonitor/tutorial/v1';

/** Partes do tutorial que esta pessoa já viu (ou pulou). */
export interface Visto {
  apresentacao: boolean;
  tour: boolean;
  ligar: boolean;
}

export const NADA_VISTO: Visto = { apresentacao: false, tour: false, ligar: false };
export const TUDO_VISTO: Visto = { apresentacao: true, tour: true, ligar: true };

/** null = nunca gravado (primeira abertura desta versão). Se a leitura falhar, conta como visto: melhor não insistir. */
export async function lerVisto(): Promise<Visto | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Visto> | null;
    return { apresentacao: !!v?.apresentacao, tour: !!v?.tour, ligar: !!v?.ligar };
  } catch {
    return TUDO_VISTO;
  }
}

export function gravarVisto(v: Visto): void {
  AsyncStorage.setItem(KEY, JSON.stringify(v)).catch(() => {});
}
