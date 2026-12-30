// 版の表示と「最新版に更新」。通信はこのボタンを押したときだけ、Service Worker が行う。
export const appVersion = document.querySelector<HTMLMetaElement>('meta[name="app-version"]')?.content ?? '';
const UPDATED_KEY = 'tanka-hikaku-v1:updated';
const TIMEOUT_MS = 60_000;

export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  // 登録済みなら何もしない（余分な通信をしない）。
  if (!await navigator.serviceWorker.getRegistration()) await navigator.serviceWorker.register('sw.js');
}

/** 更新して読み込み直す。すでに最新なら 'latest' を返す。失敗したら例外を投げ、今の版のまま。 */
export async function updateApp(): Promise<'latest' | 'updated'> {
  const worker = (await navigator.serviceWorker?.getRegistration())?.active;
  if (!worker) throw new Error('オフライン用の準備がまだ終わっていません。');
  const status = await new Promise<string>((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => reject(new Error('時間切れです。')), TIMEOUT_MS);
    port1.onmessage = event => { clearTimeout(timer); port1.close(); resolve(event.data.status); };
    worker.postMessage({ type: 'update', version: appVersion }, [port2]);
  });
  if (status === 'latest') return 'latest';
  if (status !== 'updated') throw new Error('更新できませんでした。');
  try { sessionStorage.setItem(UPDATED_KEY, '1'); } catch { /* お知らせが出ないだけで、更新はできる */ }
  location.reload();
  return 'updated';
}

/** 更新して読み込み直した直後なら true（1回だけ）。 */
export function takeUpdatedNotice(): boolean {
  try {
    const updated = sessionStorage.getItem(UPDATED_KEY) !== null;
    sessionStorage.removeItem(UPDATED_KEY);
    return updated;
  } catch { return false; }
}
