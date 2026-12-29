import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadDemo, saveDemo, type SavedDemo } from './guardar';
import { buildWorld, type DemoParts, type DemoWorld } from './montar';
import { DemoPc, setDemoPc } from './pc';

interface Demo {
  /** A demonstração guardada já foi lida: antes disso, nenhuma tela deve aparecer. */
  ready: boolean;
  /** O app inteiro está usando o PC de mentira. */
  open: boolean;
  /** Muda a cada demonstração aberta: começar outra monta o app de novo, sem nada da anterior. */
  session: number;
  /** Há uma demonstração guardada para continuar ou aproveitar. */
  saved: boolean;
  /** A tela "Monte a sua mesa" está aberta. */
  building: boolean;
  tourSeen: boolean;
  build: () => void;
  closeBuild: () => void;
  start: (parts: DemoParts) => void;
  resume: () => void;
  /** `thenScan`: sair para parear, abrindo o leitor de QR code. */
  exit: (thenScan?: boolean) => void;
  erase: () => void;
  markTour: () => void;
  world: () => DemoWorld | null;
  /** true uma vez, depois de um `exit(true)`. */
  takeScan: () => boolean;
}

const Ctx = createContext<Demo | null>(null);

export function useDemo(): Demo {
  const c = useContext(Ctx);
  if (!c) throw new Error('useDemo fora do DemoProvider');
  return c;
}

/**
 * Guarda e abre a demonstração. Fica por fora do StoreProvider, que é trocado inteiro ao entrar e sair: o PC pareado não é
 * consultado nem mudado enquanto ela está aberta.
 */
export function DemoProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [saved, setSaved] = useState(false);
  const [building, setBuilding] = useState(false);
  const [tourSeen, setTourSeen] = useState(false);
  const demo = useRef<SavedDemo | null>(null);
  const scan = useRef(false);

  const store = useCallback((next: SavedDemo | null) => {
    demo.current = next;
    setSaved(next !== null);
    saveDemo(next);
  }, []);

  const plug = useCallback(
    (from: SavedDemo) => {
      setDemoPc(new DemoPc(from.world, (world) => demo.current && store({ ...demo.current, world })));
      setSession((n) => n + 1);
      setTourSeen(from.tourSeen);
      setBuilding(false);
      setOpen(true);
    },
    [store],
  );

  useEffect(() => {
    void loadDemo().then((d) => {
      demo.current = d;
      setSaved(d !== null);
      if (d?.open) plug(d);
      setReady(true);
    });
  }, [plug]);

  const start = useCallback(
    (parts: DemoParts) => {
      const next: SavedDemo = { world: buildWorld(parts), open: true, tourSeen: demo.current?.tourSeen ?? false };
      store(next);
      plug(next);
    },
    [plug, store],
  );
  const resume = useCallback(() => {
    if (!demo.current) return;
    // Um PC que ficou desligado na última vez volta ligado: ninguém espera achar a demonstração "sem resposta".
    const next: SavedDemo = { ...demo.current, open: true, world: { ...demo.current.world, on: true } };
    store(next);
    plug(next);
  }, [plug, store]);
  const exit = useCallback(
    (thenScan = false) => {
      scan.current = thenScan;
      if (demo.current) store({ ...demo.current, open: false });
      setDemoPc(null);
      setOpen(false);
    },
    [store],
  );
  const erase = useCallback(() => {
    store(null);
    setDemoPc(null);
    setOpen(false);
  }, [store]);
  const markTour = useCallback(() => {
    setTourSeen(true);
    if (demo.current) store({ ...demo.current, tourSeen: true });
  }, [store]);
  const build = useCallback(() => setBuilding(true), []);
  const closeBuild = useCallback(() => setBuilding(false), []);
  const world = useCallback(() => demo.current?.world ?? null, []);
  const takeScan = useCallback(() => {
    const wanted = scan.current;
    scan.current = false;
    return wanted;
  }, []);

  const value = useMemo<Demo>(
    () => ({ ready, open, session, saved, building, tourSeen, build, closeBuild, start, resume, exit, erase, markTour, world, takeScan }),
    [ready, open, session, saved, building, tourSeen, build, closeBuild, start, resume, exit, erase, markTour, world, takeScan],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
