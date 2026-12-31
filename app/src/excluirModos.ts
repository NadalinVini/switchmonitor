import { confirmDestructive } from './confirm';
import { removeModes, takeModes, type ModeToAdd } from './setupEdits';
import { useStore } from './store';
import type { Mode } from './types';

export const contar = (n: number) => (n === 1 ? '1 modo' : `${n} modos`);
const citados = (modes: Mode[]) => {
  const nomes = modes.map((m) => `"${m.name}"`);
  return nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`;
};

/** Confirma e exclui modos numa gravação só. Devolve o que foi tirado, para desfazer; null = cancelou ou falhou. */
export function useExcluirModos() {
  const { editSetup } = useStore();
  return async (agentId: string, modes: Mode[]): Promise<{ removidos: ModeToAdd[] | null; erro: string | null }> => {
    const sim = await confirmDestructive({
      title: modes.length === 1 ? `Excluir o modo ${citados(modes)}?` : `Excluir ${contar(modes.length)}?`,
      message: `${modes.length === 1 ? '' : `${citados(modes)}. `}Teclas, Atalhos do iPhone e botões que usam ${modes.length === 1 ? 'esse modo' : 'esses modos'} deixam de funcionar.`,
      action: 'Excluir',
    });
    if (!sim) return { removidos: null, erro: null };
    const ids = modes.map((m) => m.id);
    let removidos: ModeToAdd[] = [];
    const r = await editSetup(agentId, (s) => {
      removidos = takeModes(s, ids);
      return removeModes(s, ids);
    });
    return r.ok ? { removidos, erro: null } : { removidos: null, erro: r.message ?? 'Não foi possível excluir.' };
  };
}
