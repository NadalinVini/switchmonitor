import type { AgentView } from '../store';

/** Nomes que qualquer um tem: tirá-los só atrapalharia a leitura. */
const GENERICO = /^(pc|mac|windows|outro pc|monitor|tv)( \d+)?$/i;

/** O que identifica a pessoa, os aparelhos ou o acesso dela, tirado do que o app sabe agora. */
export function segredosDe(views: AgentView[]): string[] {
  const all = views.flatMap(({ agent, setup, status }) => [
    agent.token,
    agent.agentId,
    agent.hostname,
    agent.name,
    /^\w+:\/\/([^/:]+)/.exec(agent.agentUrl)?.[1],
    ...(setup?.computers.flatMap((c) => [c.name, c.id]) ?? []),
    ...(setup?.monitors.flatMap((m) => [m.id, m.model]) ?? []),
    // O id de um modo é o nome dele em minúsculas.
    ...(setup?.modes.flatMap((m) => [m.name, m.id]) ?? []),
    ...(status?.displays?.flatMap((d) => [d.id, d.name]) ?? []),
    ...(status?.audio?.flatMap((a) => [a.id, a.name]) ?? []),
  ]);
  return [...new Set(all.filter((s): s is string => !!s && s.length >= 3 && !GENERICO.test(s)))];
}

const REGRAS: [RegExp, string][] = [
  [/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '[mac]'],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail]'],
  [/\buuid:[\w-]+/gi, '[id]'],
  [/\b(?:[0-9a-f]{1,4}:|:){3,7}[0-9a-f]{0,4}\b/gi, '[ip]'],
  [/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[ip]'],
  [/\b[\w-]+\.local\b/gi, '[nome].local'],
  [/([A-Z]:\\Users\\|\/Users\/|\/home\/)[^\\/\r\n]+/gi, '$1[usuario]'],
  // Chaves e tokens que o app não conhece: compridos, com letras e números misturados.
  [/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{20,}\b/g, '[chave]'],
];

/** Tira de um texto os segredos conhecidos e tudo o que tem cara de endereço, chave ou nome de aparelho. */
export function limpar(texto: string, segredos: string[]): string {
  let limpo = tirar(texto, segredos);
  for (const [regra, troca] of REGRAS) limpo = limpo.replace(regra, troca);
  return limpo;
}

/** Só os segredos dados, sem as outras regras (para o texto que a própria pessoa escreveu). */
export function tirar(texto: string, segredos: string[]): string {
  let limpo = texto;
  // Os mais compridos primeiro: um nome pode estar dentro de outro.
  for (const s of [...segredos].sort((a, b) => b.length - a.length)) limpo = limpo.replace(new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '•••');
  return limpo;
}
