import { createHash, createHmac } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';

export interface Recebido {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
  /** A assinatura confere com o token, o pedido e o corpo. */
  assinado: boolean;
}

export interface AgenteFalso {
  url: string;
  port: number;
  recebidos: Recebido[];
  fechar: () => void;
}

const hmac = (token: string, ...parts: string[]) => createHmac('sha256', token).update(parts.join('\n')).digest('hex');

/**
 * Um agente de mentira que segue o contrato de docs/arquitetura.md com o crypto do Node, sem usar o código do app.
 * `token` diferente do pareado = um impostor que copiou o id; `antigo` = agente anterior à v0.11.0, sem prova.
 */
export async function agenteFalso(o: { id: string; token: string; host?: string; port?: number; antigo?: boolean; rotas?: Record<string, unknown> }): Promise<AgenteFalso> {
  const recebidos: Recebido[] = [];
  let n = 0;
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const url = req.url ?? '';
      const [path, query] = url.split('?');
      const [nonce = '', mac = ''] = String(req.headers['x-switch-auth'] ?? '').split(' ');
      const esperado = hmac(o.token, 'switchmonitor/pedido/1', req.method ?? '', url, nonce, createHash('sha256').update(body).digest('hex'));
      const assinado = !!nonce && mac === esperado;
      recebidos.push({ method: req.method ?? '', url, headers: req.headers, body, assinado });
      const json = (status: number, value: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(value));
      };
      if (path === '/health') {
        const base = { id: o.id, os: 'windows', version: o.antigo ? '0.10.0' : '0.11.0', api: o.antigo ? 2 : 3 };
        const c = new URLSearchParams(query).get('c');
        if (o.antigo || !c) return json(200, base);
        const novo = `nonce${++n}`;
        return json(200, { ...base, nonce: novo, proof: hmac(o.token, 'switchmonitor/pc/1', o.id, c, novo) });
      }
      if (!assinado) return json(401, { error: 'Acesso recusado.' });
      return json(200, o.rotas?.[path] ?? { ok: true });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port ?? 0, o.host ?? '127.0.0.1', resolve);
  });
  const { port } = server.address() as { port: number };
  return {
    url: `http://${o.host ?? '127.0.0.1'}:${port}`,
    port,
    recebidos,
    fechar: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
