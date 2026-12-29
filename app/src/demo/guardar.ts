import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DemoWorld } from './montar';

const KEY = 'switchmonitor/demo/v1';

/** A demonstração guardada no celular: a pessoa pode instalar o programa no PC só depois, e aí aproveita os modos. */
export interface SavedDemo {
  world: DemoWorld;
  /** O app estava na demonstração quando fechou. */
  open: boolean;
  tourSeen: boolean;
}

export async function loadDemo(): Promise<SavedDemo | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<SavedDemo>) : null;
    if (!v?.world?.setup || !Array.isArray(v.world.tvs) || !Array.isArray(v.world.displays)) return null;
    return { world: v.world, open: !!v.open, tourSeen: !!v.tourSeen };
  } catch {
    return null;
  }
}

export function saveDemo(demo: SavedDemo | null): void {
  (demo ? AsyncStorage.setItem(KEY, JSON.stringify(demo)) : AsyncStorage.removeItem(KEY)).catch(() => {});
}
