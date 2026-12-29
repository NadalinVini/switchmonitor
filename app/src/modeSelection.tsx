import { useIsFocused } from '@react-navigation/native';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

interface Selection {
  agentId: string;
  ids: string[];
}

interface ModeSelection {
  selection: Selection | null;
  /** Segurou um modo: começa com ele marcado. */
  start: (agentId: string, modeId: string) => void;
  /** Marca ou desmarca. Desmarcar o último sai da seleção. */
  toggle: (modeId: string) => void;
  clear: () => void;
}

const Ctx = createContext<ModeSelection | null>(null);

export function useModeSelection(): ModeSelection {
  const c = useContext(Ctx);
  if (!c) throw new Error('useModeSelection fora do ModeSelectionProvider');
  return c;
}

/** Seleção de modos na aba Telas, de um PC por vez. Enquanto ela existe, tocar num modo marca e nunca aplica. */
export function ModeSelectionProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const focused = useIsFocused();

  const clear = useCallback(() => setSelection(null), []);
  const start = useCallback((agentId: string, modeId: string) => setSelection({ agentId, ids: [modeId] }), []);
  const toggle = useCallback((modeId: string) => {
    setSelection((s) => {
      if (!s) return s;
      const ids = s.ids.includes(modeId) ? s.ids.filter((id) => id !== modeId) : [...s.ids, modeId];
      return ids.length > 0 ? { ...s, ids } : null;
    });
  }, []);

  // Trocar de aba sai da seleção: voltar e tocar num modo tem de aplicá-lo.
  useEffect(() => {
    if (!focused) clear();
  }, [focused, clear]);

  const value = useMemo(() => ({ selection, start, toggle, clear }), [selection, start, toggle, clear]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
