// src/ から dist/ を作る。JavaScript と CSS は HTML の中に埋め込み、外部のファイルには頼らない。
import { build } from 'vite';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const result = await build({
  configFile: false, root, publicDir: false, logLevel: 'warn', cacheDir: path.join(root, '.cache/vite-build'),
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false, cssCodeSplit: false, target: 'es2022',
    lib: { entry: path.join(root, 'src/main.tsx'), formats: ['iife'], name: 'Tanka' },
  },
});
const outputs = (Array.isArray(result) ? result : [result]).flatMap(r => r.output);
const chunks = outputs.filter(o => o.type === 'chunk');
const styles = outputs.filter(o => o.type === 'asset' && o.fileName.endsWith('.css'));
if (chunks.length !== 1 || chunks.length + styles.length !== outputs.length) throw new Error('HTMLに埋め込めない出力が含まれています。');
const js = chunks[0].code.replace(/<\/script/gi, '<\\/script');
const css = styles.map(o => o.source).join('\n');
if (/@import\b|url\s*\(|<\/style/i.test(css)) throw new Error('外部素材を参照するCSSは使用できません。');
const license = (await readFile(path.join(root, 'node_modules/react/LICENSE'), 'utf8')).replaceAll('--', '—');

// 版：ビルドした日時（日本時間）。文字の並びがそのまま新しさの順になる。
const now = new Date();
const time = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'medium' }).format(now).replaceAll('-', '.');
const version = `${time}.${String(now.getMilliseconds()).padStart(3, '0')}`;
if (!/^\d{4}\.\d{2}\.\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/.test(version)) throw new Error(`版の形式が不正です：${version}`);

// 画面からの通信はすべて禁止する。新しい版の取得は Service Worker が同じ公開場所からだけ行う。
const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'none'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'";
const html = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <meta name="theme-color" content="#0b6e4f">
  <meta name="color-scheme" content="light">
  <meta name="app-version" content="${version}">
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="icon" type="image/png" href="icon-192.png">
  <title>単価比較</title>
  <style>${css}</style>
</head>
<body>
  <div id="root"></div>
  <noscript>JavaScriptを有効にして開いてください。</noscript>
  <!-- React / React DOM / Scheduler: ${license} -->
  <script>${js}</script>
</body>
</html>
`;
const manifest = JSON.stringify({
  id: './', name: '単価比較', short_name: '単価比較', lang: 'ja', start_url: './', scope: './',
  display: 'standalone', orientation: 'portrait', theme_color: '#0b6e4f', background_color: '#f4f6f2',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2);

// './'（アプリ本体）と付属ファイル。一覧と、中身を確かめるための値（SHA-256）を version.json に書く。
const files = { './': Buffer.from(html), 'manifest.webmanifest': Buffer.from(manifest) };
for (const name of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) files[name] = await readFile(path.join(root, 'public', name));
const list = Object.entries(files).map(([file, body]) => ({ path: file, sha256: createHash('sha256').update(body).digest('hex') }));

const dist = path.join(root, 'dist');
await rm(dist, { recursive: true, force: true });
await mkdir(dist);
for (const [name, body] of Object.entries(files)) await writeFile(path.join(dist, name === './' ? 'index.html' : name), body);
await writeFile(path.join(dist, 'version.json'), JSON.stringify({ version, files: list }));
// Service Worker は版によって変わらないので、そのまま写す。
await writeFile(path.join(dist, 'sw.js'), await readFile(path.join(root, 'src/sw.js')));
console.log(`dist/ を作りました（版 ${version}、HTML ${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB）`);
