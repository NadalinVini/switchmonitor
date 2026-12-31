import { isDeskPosition, monitorOwner, tvActions } from './modes';
import type { AgentStatus, Mode, Setup, SetupComputer, SetupMonitor } from './types';

// Regras da aba Telas, sem nada de tela: o que aparece, quanto cabe e para onde vai cada monitor.

// ---- Monitores ----

/** Computadores que têm entrada em pelo menos um destes monitores. */
export function computadoresDaMesa(setup: Setup, monitores: SetupMonitor[] = setup.monitors): SetupComputer[] {
  return setup.computers.filter((c) => monitores.some((m) => m.inputs[c.id] != null));
}

/** Monitores com entrada para algum computador. */
export function monitoresDaMesa(setup: Setup): SetupMonitor[] {
  return setup.monitors.filter((m) => setup.computers.some((c) => m.inputs[c.id] != null));
}

/** `dono`: null = sem leitura; undefined = entrada que não é de nenhum computador. `lembrado`: vale a última troca que o PC mandou. */
export interface Dono {
  dono: string | null | undefined;
  lembrado: boolean;
}

/** Sem leitura DDC (o PC desliga no Windows a tela que foi para o Mac), vale a última entrada que o PC mandou (`desk` do /status). */
export function donoDoMonitor(monitor: SetupMonitor, status: AgentStatus | null): Dono {
  const leitura = status?.monitors.find((m) => m.id === monitor.id)?.currentInput ?? null;
  if (leitura !== null) return { dono: monitorOwner(monitor, leitura), lembrado: false };
  const memoria = status?.desk?.find((d) => d.monitorId.toLowerCase() === monitor.id.toLowerCase());
  return memoria ? { dono: monitorOwner(monitor, memoria.input), lembrado: true } : { dono: null, lembrado: false };
}

/** Computadores para onde "passar todos" ainda muda alguma coisa. Com um monitor só, trocar um já é trocar todos. */
export function destinosParaTodos(setup: Setup, status: AgentStatus | null): SetupComputer[] {
  return setup.computers.filter((c) => {
    const dele = setup.monitors.filter((m) => m.inputs[c.id] != null);
    return dele.length > 1 && dele.some((m) => donoDoMonitor(m, status).dono !== c.id);
  });
}

// ---- Modos ----

/** Os modos do painel, na ordem do cadastro (Ajustes → Modos → Ordem). Os que só trocam os monitores ficam fora: tocar no monitor faz o mesmo. */
export function modosDoPainel(setup: Setup): Mode[] {
  return setup.modes.filter((m) => !isDeskPosition(m, setup));
}

/** Quando não cabem todos, o último lugar vira o botão "Mais". */
export function partirModos(modos: Mode[], cabem: number): { visiveis: Mode[]; resto: Mode[] } {
  if (modos.length <= cabem) return { visiveis: modos, resto: [] };
  return { visiveis: modos.slice(0, cabem - 1), resto: modos.slice(cabem - 1) };
}

/** O que um monitor mostra depois do modo: o PC que aplica, outro computador, nada (desligado no Windows) ou o que já mostrava. */
export type Telinha = 'proprio' | 'outro' | 'apagado' | 'igual';

/** Um desenho por monitor, na ordem da mesa. null = o modo não mexe em nenhum. `proprioId`: o PC que aplica. */
export function miniatura(mode: Mode, setup: Setup, proprioId: string | undefined): Telinha[] | null {
  const telas = monitoresDaMesa(setup).map((m): Telinha => {
    const ligada = !!mode.screens?.on.some((s) => s.id === m.id);
    // Mesma regra do agente: tela ligada por um modo do PC mostra o PC, mesmo sem escolha no modo.
    const para = mode.desk[m.id] ?? (ligada && mode.computerId === proprioId ? proprioId : undefined);
    if (para !== undefined && para !== proprioId) return 'outro';
    if (mode.screens && !ligada) return 'apagado';
    return para === undefined ? 'igual' : 'proprio';
  });
  return telas.every((t) => t === 'igual') ? null : telas;
}

export const ligaTv = (mode: Mode): boolean => tvActions(mode).some((t) => t.action === 'on');
export const abreJogo = (mode: Mode): boolean => mode.steam === 'open' || mode.hydra === 'open';

// ---- Quanto cabe ----

/** Medidas do painel, em pontos. A tela usa estas mesmas constantes: mudou aqui, muda lá. */
export const MEDIDAS = {
  margem: 16,
  topo: 8,
  fundo: 14,
  /** Entre o cartão dos monitores e os modos. */
  entre: 14,
  /** Título "Modos", com o espaço embaixo. */
  tituloModos: 38,
  vao: 8,
  cartao: 16,
  pe: 11,
} as const;

/** Botão de modo: borda, respiro, miniatura, nome e as linhas de descrição. */
export const alturaDoModo = (linhas: number, escala: number): number => Math.ceil(4 + 16 + 21 + 4 + (22 + 1 + 17 * linhas) * escala);
const MAX_LINHAS = 4;
/** Com poucos modos, os botões param de crescer aqui e sobra espaço embaixo. */
export const alturaMaxima = (escala: number): number => alturaDoModo(MAX_LINHAS, escala) + 24;

const alturaDoCartao = (larguraMonitor: number, monitores: number, escala: number): number =>
  monitores === 0 ? 0 : MEDIDAS.cartao + larguraMonitor * 0.625 + MEDIDAS.pe + 7 + (monitores > 2 ? 35 : 18) * escala + 14 + MEDIDAS.entre;

const LARGURAS = [150, 118, 104];

export interface Encaixe {
  /** Quantos modos aparecem sem rolar (sempre fileiras inteiras de dois). */
  cabem: number;
  larguraMonitor: number;
  vaoMonitores: number;
  /** Linhas de descrição em cada botão: duas, uma no aperto, mais quando sobra altura. */
  linhas: number;
}

/**
 * Quantos modos cabem na altura que sobra. Os monitores encolhem antes de um modo sair da tela, e a descrição perde uma linha
 * antes de sobrarem menos de três fileiras.
 */
export function encaixe({ altura, largura, modos, monitores, escala }: { altura: number; largura: number; modos: number; monitores: number; escala: number }): Encaixe {
  const vaoMonitores = monitores > 2 ? 12 : 22;
  const maxima = monitores === 0 ? 150 : Math.floor((largura - 2 * MEDIDAS.margem - 2 * MEDIDAS.cartao - (monitores - 1) * vaoMonitores) / monitores);
  const larguras = [...new Set(LARGURAS.map((l) => Math.min(l, maxima)))];
  const livre = (larguraMonitor: number) => altura - MEDIDAS.topo - MEDIDAS.fundo - MEDIDAS.tituloModos - alturaDoCartao(larguraMonitor, monitores, escala);
  const fileiras = (larguraMonitor: number, linhas: number) => Math.max(0, Math.floor((livre(larguraMonitor) + MEDIDAS.vao) / (alturaDoModo(linhas, escala) + MEDIDAS.vao)));
  const precisa = Math.ceil(modos / 2);
  const melhor = (linhas: number) => {
    const n = Math.min(precisa, Math.max(...larguras.map((l) => fileiras(l, linhas))));
    return { n, linhas, larguraMonitor: larguras.find((l) => fileiras(l, linhas) >= n) ?? larguras[larguras.length - 1] };
  };
  const folgado = melhor(2);
  const apertado = melhor(1);
  const { n, linhas, larguraMonitor } = folgado.n < Math.min(3, precisa) && apertado.n > folgado.n ? apertado : folgado;
  // As fileiras dividem a altura que sobra: ela vira linhas de descrição.
  const cada = (livre(larguraMonitor) - (n - 1) * MEDIDAS.vao) / Math.max(1, n);
  const sobra = Math.floor((cada - alturaDoModo(0, escala)) / (17 * escala));
  return { cabem: 2 * Math.max(2, n), larguraMonitor, vaoMonitores, linhas: Math.max(linhas, Math.min(MAX_LINHAS, sobra)) };
}

// ---- Ordem ----

/** Põe `id` na posição `para`, empurrando os outros. */
export function moverPara(ids: string[], id: string, para: number): string[] {
  if (!ids.includes(id)) return ids;
  const resto = ids.filter((x) => x !== id);
  const i = Math.max(0, Math.min(resto.length, para));
  return [...resto.slice(0, i), id, ...resto.slice(i)];
}
