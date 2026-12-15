// Used by dev.mjs. Serve only in-memory snapshots and local fixtures on loopback.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
function instrument(variant, source) {
  const sha = createHash('sha256').update(source).digest('hex');
  const marker = "if (document.readyState === 'loading')";
  if (!source.includes(marker)) throw Error('Bootstrap marker missing');
  // Only the in-memory, localhost version exposes test hooks. No network or release checks.
  const exposed = `window.lab = { sha:'${sha}', state, getDefaultConfig, getDefaultPost, parser:YaohuoParser,
    parseHtmlToDoc, renderPostDetail, renderCommentsOnly, renderRelationPanelHtml, buildPrintableHtml,
    applyThemeAndStyle, openPostDetail, closePostDetail, fetchHtmlWithPrefetch, savePostCache, loadPostCache,
    get root(){return modalOverlay}, get app(){return appRoot}, get settings(){return settingOverlay},
    ${variant !== 'original' ? 'STORAGE_KEYS, checkForUpdates, SCRIPT_VERSION,' : ''}
    ${variant === 'test' ? 'loadPages, updateTags, updateDetailOptions, flushPages,' : ''}
  };`;
  return source.replace('setTimeout(() => checkForUpdates(false), 2000);', '').replace(marker, exposed + marker);
}

export function startLab(sources, once) {
  const scripts = new Map(Object.entries(sources).map(([v, text]) => [v, instrument(v, text)]));
  const checks = read('./checks.js');
  const server = createServer((req,res) => {
    res.setHeader('Cache-Control','no-store');
    if (req.method !== 'GET' || req.headers.host !== `127.0.0.1:${server.address().port}`) return res.writeHead(403).end();
    const path = req.url.split('?')[0];
    const js = data => res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8'}).end(data);
    const html = data => res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">' + data);
    // Only the runner needs to report a result. Test frames cannot make network calls.
    const connect = path === '/' && once ? 'self' : 'none';
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self'; connect-src '${connect}'; img-src data:; style-src 'unsafe-inline'; frame-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'`);
    if (once && (path === '/pass' || path === '/fail') && req.headers['sec-fetch-site'] === 'same-origin') {
      const pass = path === '/pass';
      console.log(pass ? '浏览器回归通过，未发布。' : '浏览器回归失败，请查看页面。');
      process.exitCode = pass ? 0 : 1;
      res.writeHead(204).end();
      server.close();
      return;
    }
    if (path === '/') return html(`<title>Yaohuo Kit · 本地对照验证</title>
      <style>body{font:14px/1.7 system-ui;margin:20px;color:#1c2536}h1{font-size:20px}pre{white-space:pre-wrap;word-break:break-all}iframe{border:0;position:absolute;top:240px;left:0;pointer-events:none}summary{cursor:pointer}</style>
      <h1>Yaohuo Kit · 本地对照验证</h1><pre id="status">初始化</pre><pre id="results"></pre>
      <details><summary>逐样本数据</summary><pre id="samples"></pre></details><script src="/checks.js"></script>`);
    if (path === '/checks.js') return js(checks);
    if (path === '/guard.js') return js(`
      window.errors=[];
      window.menus=[];
      window.GM_registerMenuCommand=name=>menus.push(name);
      onerror=(message, source, line)=>errors.push(message+' @'+line);
      onunhandledrejection=e=>errors.push(String(e.reason));
      window.fetch=(url,opts={})=>{
        if((opts.method||'GET')!=='GET'||!window.mockGet){errors.push('unexpected request');throw Error('unexpected request')}
        return window.mockGet(new URL(url, location.href));
      };
      window.addEventListener('submit',e=>{e.preventDefault();errors.push('unexpected submit')},true);
      window.addEventListener('click',e=>{if(e.target.closest('a'))e.preventDefault()},true);
      const storage=new Map();
      Object.defineProperty(window,'localStorage',{value:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
    `);
    for (const [v,script] of scripts) {
      if (path === `/${v}`) return html(`<title>${v}</title><body><script src="/guard.js"></script><script src="/${v}.js"></script></body>`);
      if (path === `/${v}.js`) return js(script);
    }
    res.writeHead(404).end();
  });
  if (once) process.exitCode = 1;
  server.listen(0,'127.0.0.1',()=>console.log(`http://127.0.0.1:${server.address().port}/${once ? '?fast&check' : ''}`));
  const timer = setTimeout(() => server.close(), 15 * 60 * 1000);
  server.on('close', () => clearTimeout(timer));
}
