// Tira as imagens das Perguntas frequentes (app/assets/ajuda) do próprio app, na demonstração: só nomes de exemplo.
//
// Uso, na raiz do repositório:  node scripts/imagens-ajuda.mjs [nome da imagem...]
// Precisa do Google Chrome; em outro caminho, defina CHROME. Rode de novo quando uma tela mudar.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(fileURLToPath(import.meta.url), '..', '..');
const SAIDA = join(RAIZ, 'app', 'assets', 'ajuda');
const CHROME =
  process.env.CHROME ??
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync);
const LARGURA = 390;
const ALTURA = 844;

// Cada imagem: o que tocar até chegar nela, o que destacar e a altura da foto (o corte começa em `de`, ou no topo).
const IMAGENS = {
  montar: { passos: ["tocar('Experimentar sem o PC')", "tocar('3')", "tocar('Tenho uma')"], altura: 700 },
  mesa: { demo: true, passos: [], altura: 240 },
  segurar: { demo: true, passos: ["segurar('Foco')", "tocar('Dividir a mesa')"], destaque: "botao('Excluir 2 modos')", altura: 844 },
  editor: { demo: true, passos: ["ajustes()", "tocar('Modos')", "tocar('Jogar na TV')"], altura: 640 },
  som: { demo: true, passos: ["ajustes()", "tocar('Modos')", "tocar('Jogar na TV')", "tocar('Som')", "tocar('Headset')"], altura: 640, de: 222 },
  monitores: { demo: true, passos: ["ajustes()", "tocar('Monitores')", "tocar('Monitor 1')"], altura: 560 },
  tv: { demo: true, passos: ["ajustes()", "tocar('TV')"], altura: 440 },
  energia: { demo: true, passos: ["ajustes()", "tocar('Ao desligar o PC')"], altura: 330 },
  ligar: { demo: true, passos: ["tocar('Desligar o PC')", "espera(5000)"], destaque: "botao('Ligar o PC')", altura: 480 },
};

const AJUDANTES = `
  window.confirm = () => true;
  window.espera = (n) => new Promise((r) => setTimeout(r, n));
  const visiveis = () => [...document.querySelectorAll('[role=button],[role=radio],[role=tab],[role=checkbox]')].reverse().filter((x) => x.offsetParent);
  const nome = (x) => x.getAttribute('aria-label') ?? '';
  window.botao = (t) => visiveis().find((x) => x.innerText.trim() === t || nome(x) === t || nome(x).startsWith(t + ',') || nome(x) === 'Aplicar o modo ' + t);
  window.tocar = async (t) => { const e = botao(t); if (!e) throw new Error('não achei: ' + t); e.click(); await espera(900); };
  window.ajustes = async () => { [...document.querySelectorAll('[role=tab],a')].find((x) => x.innerText.trim().endsWith('Ajustes')).click(); await espera(900); };
  window.segurar = async (t) => { const e = botao(t); const ev = (n) => e.dispatchEvent(new MouseEvent(n, { bubbles: true, cancelable: true, button: 0, buttons: 1 })); ev('mousedown'); await espera(900); ev('mouseup'); await espera(500); };
  window.destacar = (e) => { e.style.outline = '4px solid #FF9500'; e.style.outlineOffset = '3px'; e.style.borderRadius = '16px'; };
`;

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' };
const pasta = mkdtempSync(join(tmpdir(), 'sm-ajuda-'));

function servir(raiz) {
  const servidor = createServer((q, r) => {
    const caminho = decodeURIComponent(q.url.split('?')[0]);
    const arquivo = resolve(raiz, '.' + (caminho === '/' ? '/index.html' : caminho));
    if (!arquivo.startsWith(resolve(raiz)) || !existsSync(arquivo) || !statSync(arquivo).isFile()) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream' }).end(readFileSync(arquivo));
  });
  return new Promise((ok) => servidor.listen(0, '127.0.0.1', () => ok(servidor)));
}

/** Fala com o Chrome pelo protocolo dele (CDP), com o WebSocket do próprio Node. */
async function conectar(porta) {
  for (let i = 0; i < 100; i++) {
    try {
      const abas = await (await fetch(`http://127.0.0.1:${porta}/json`)).json();
      const ws = new WebSocket(abas.find((a) => a.type === 'page').webSocketDebuggerUrl);
      await new Promise((ok, falha) => ((ws.onopen = ok), (ws.onerror = falha)));
      let id = 0;
      const esperas = new Map();
      ws.onmessage = (m) => {
        const r = JSON.parse(m.data);
        esperas.get(r.id)?.(r);
        esperas.delete(r.id);
      };
      const mandar = (method, params = {}) =>
        new Promise((ok, falha) => {
          esperas.set(++id, (r) => (r.error ? falha(new Error(r.error.message)) : ok(r.result)));
          ws.send(JSON.stringify({ id, method, params }));
        });
      return { mandar, fechar: () => ws.close() };
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error('o Chrome não abriu');
}

const pedidas = process.argv.slice(2);
let chrome, servidor;
try {
  console.log('Gerando a versão web do app…');
  const web = join(pasta, 'web');
  const r = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', web], { cwd: join(RAIZ, 'app'), shell: true, env: { ...process.env, CI: '1' }, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  servidor = await servir(web);
  const base = `http://127.0.0.1:${servidor.address().port}/`;
  const porta = 9300 + Math.floor(Math.random() * 500);
  chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${porta}`, `--user-data-dir=${join(pasta, 'perfil')}`, 'about:blank'], { stdio: 'ignore' });
  const { mandar, fechar } = await conectar(porta);
  const rodar = async (js) => {
    const x = await mandar('Runtime.evaluate', { expression: `(async () => { ${js} })()`, awaitPromise: true, returnByValue: true });
    if (x.exceptionDetails) throw new Error(x.exceptionDetails.exception?.description ?? x.exceptionDetails.text);
    return x.result.value;
  };
  await mandar('Emulation.setDeviceMetricsOverride', { width: LARGURA, height: ALTURA, deviceScaleFactor: 2, mobile: true });
  await mandar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  const abrir = async () => {
    await mandar('Page.navigate', { url: base });
    await new Promise((ok) => setTimeout(ok, 2500));
    await rodar(AJUDANTES);
  };

  for (const [nome, foto] of Object.entries(IMAGENS)) {
    if (pedidas.length > 0 && !pedidas.includes(nome)) continue;
    await abrir();
    await rodar(`localStorage.clear(); localStorage.setItem('switchmonitor/tutorial/v1', JSON.stringify({ apresentacao: true, tour: true, ligar: true }));`);
    await abrir();
    if (foto.demo) {
      await rodar(`await tocar('Experimentar sem o PC'); await tocar('Tenho uma'); await tocar('Começar'); await espera(2000); const p = botao('Pular o tutorial') ?? botao('Pular'); if (p) { p.click(); await espera(700); }`);
    }
    for (const passo of foto.passos) await rodar(`await ${passo}`);
    if (foto.destaque) await rodar(`destacar(${foto.destaque}); await espera(200);`);
    await rodar('await espera(500)');
    const { data } = await mandar('Page.captureScreenshot', { format: 'jpeg', quality: 82, clip: { x: 0, y: foto.de ?? 0, width: LARGURA, height: foto.altura - (foto.de ?? 0), scale: 1 } });
    writeFileSync(join(SAIDA, `${nome}.jpg`), Buffer.from(data, 'base64'));
    console.log(`${nome}.jpg`);
  }
  fechar();
} finally {
  chrome?.kill();
  servidor?.close();
  await new Promise((r) => setTimeout(r, 500));
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
}
