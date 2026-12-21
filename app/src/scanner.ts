import { createContext, useContext } from 'react';

/** Abre o leitor de QR de pareamento (montado em App.tsx) de qualquer tela. */
const ScannerContext = createContext<() => void>(() => {});
export const ScannerProvider = ScannerContext.Provider;
export function useOpenScanner(): () => void {
  return useContext(ScannerContext);
}
