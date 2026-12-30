// Service Worker（オフラインで動かすためのファイル）。
// - 版番号やファイル一覧をここに書かない。中身が変わらないので、Chrome が自動で確認しても版は変わらない。
// - アプリのファイルは、端末に保存した「今の版」から返す。
// - 新しい版は、画面の「最新版に更新」から頼まれたときだけ取得する。全部そろうまで今の版は変えない。
// - 同じ公開場所にあるほかのアプリの控え（PREFIX で始まらないもの）には触らない。
const PREFIX = 'tanka-hikaku-';
const META = PREFIX + 'meta';
const TIMEOUT = 20000;

async function readCurrent() {
  if (!await caches.has(META)) return null;
  const saved = await (await caches.open(META)).match('current');
  const value = saved ? await saved.json() : null;
  return value && await caches.has(value.cache) ? value : null;
}
async function setCurrent(value) {
  await (await caches.open(META)).put('current', new Response(JSON.stringify(value)));
}
async function removeOld(...keep) {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== META && !keep.includes(key)).map(key => caches.delete(key)));
}
async function fetchNew(path) {
  const response = await fetch(new Request(path, { cache: 'no-store' }), { signal: AbortSignal.timeout(TIMEOUT) });
  if (!response.ok) throw new Error('ファイルを取得できませんでした：' + path);
  return response;
}
async function fetchVersion() {
  const info = await (await fetchNew('version.json')).json();
  if (typeof info.version !== 'string' || !Array.isArray(info.files) || !info.files.some(file => file.path === './')) throw new Error('版の情報が正しくありません。');
  return info;
}
/** 全ファイルを取得し、中身を確かめてから、新しい控えに入れる。 */
async function download({ version, files }) {
  const name = PREFIX + 'v' + version.replace(/[^0-9]/g, '');
  const responses = await Promise.all(files.map(async file => {
    const response = await fetchNew(file.path);
    const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
    const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (hex !== file.sha256) throw new Error('ファイルの版がそろっていません：' + file.path);
    return response;
  }));
  await caches.delete(name);
  try {
    const cache = await caches.open(name);
    await Promise.all(files.map((file, i) => cache.put(file.path, responses[i])));
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
  return { cache: name, version };
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // 初めて入れるときだけ取得する。
    if (!await readCurrent()) await setCurrent(await download(await fetchVersion()));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const current = await readCurrent();
    if (current) {
      const cached = await (await caches.open(current.cache)).match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
      if (cached) return cached;
    }
    return fetch(request);
  })());
});

let updating = null;
/** 新しい版があれば取得して切り替える。答え：{ status: 'latest' | 'updated' } */
async function update(pageVersion) {
  const info = await fetchVersion();
  let current = await readCurrent();
  if (!current || info.version > current.version) {
    current = await download(info);
    await setCurrent(current);
    await removeOld(current.cache);
  }
  return { status: current.version === pageVersion ? 'latest' : 'updated' };
}
self.addEventListener('message', event => {
  const port = event.ports[0];
  if (!port || event.data?.type !== 'update') return;
  updating ??= update(event.data.version).finally(() => { updating = null; });
  event.waitUntil(updating.then(answer => port.postMessage(answer), () => port.postMessage({ status: 'error' })));
});
