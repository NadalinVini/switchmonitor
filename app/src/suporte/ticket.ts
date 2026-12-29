import type { AgentView } from '../store';
import type { Registro } from './erros';
import { limpar, segredosDe, tirar } from './limpar';

export type TipoTicket = 'duvida' | 'problema' | 'melhoria';
export const TIPOS: { key: TipoTicket; label: string }[] = [
  { key: 'duvida', label: 'Dúvida' },
  { key: 'problema', label: 'Problema' },
  { key: 'melhoria', label: 'Melhoria' },
];

export interface Formulario {
  tipo: TipoTicket;
  assunto: string;
  descricao: string;
}

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Versões, quantidades e os últimos erros, sem nomes, endereços nem números de série. A pessoa vê isto antes de enviar. */
export function diagnostico(views: AgentView[], { app, sistema }: { app: string; sistema: string }, erros: Registro[]): string {
  const lines = [`App ${app} · ${sistema}`];
  views.forEach((v, i) => {
    lines.push(
      `PC ${i + 1}: ${v.link}${v.errorStatus ? ` (erro ${v.errorStatus})` : ''}` +
        (v.setup ? ` · ${n(v.setup.monitors.length, 'monitor', 'monitores')} · ${n(v.setup.computers.length, 'computador', 'computadores')} · ${n(v.setup.modes.length, 'modo', 'modos')}` : ''),
    );
    if (v.error) lines.push(`  ${v.error}`);
  });
  if (erros.length > 0) lines.push('Últimos erros:', ...erros.slice(0, 5).map((e) => `  ${e.at.slice(0, 16)} ${e.tipo}: ${e.mensagem}`));
  return limpar(lines.join('\n'), segredosDe(views));
}

/** `tokens`: saem até do texto que a pessoa escreveu, porque dão acesso ao PC. O resto do texto dela não muda. */
export function montarTicket(form: Formulario, diag: string | null, tokens: string[] = []): { assunto: string; corpo: string } {
  const label = TIPOS.find((t) => t.key === form.tipo)!.label;
  const corpo = tirar(form.descricao.trim(), tokens);
  return {
    assunto: `[${label}] ${tirar(form.assunto.trim(), tokens)}`,
    corpo: diag ? `${corpo}\n\n---\nInformações do app:\n${diag}` : corpo,
  };
}
