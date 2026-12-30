import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const test = base.extend<{ errors: string[] }>({
  // どのテストでも、コンソールにエラーが出ていないことを確かめる（通信を切ったときの読み込み失敗は除く）。
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error' && !/net::ERR_/.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
});

const NEW = '2099.01.01 00:00:00.000';
const version = (page: Page) => page.locator('meta[name="app-version"]').getAttribute('content');
const toast = (page: Page) => page.locator('.toast');
async function open(page: Page) {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}
async function pressUpdate(page: Page) {
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByRole('button', { name: '最新版に更新' }).click();
}
/** 公開場所に新しい版があることにする。broken のファイルは取得に失敗、mixed なら本体だけ古いまま。 */
async function publish(context: BrowserContext, { broken = '', mixed = false } = {}) {
  const hits: string[] = [];
  const oldHtml = readFileSync('dist/index.html', 'utf8');
  const info = JSON.parse(readFileSync('dist/version.json', 'utf8'));
  const html = oldHtml.replace(`name="app-version" content="${info.version}"`, `name="app-version" content="${NEW}"`);
  const files = info.files.map((f: { path: string }) => f.path === './' ? { path: './', sha256: createHash('sha256').update(html).digest('hex') } : f);
  await context.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    hits.push(path);
    if (path === broken) return route.abort();
    if (path === '/version.json') return route.fulfill({ json: { version: NEW, files } });
    if (path === '/') return route.fulfill({ body: mixed ? oldHtml : html, contentType: 'text/html' });
    return route.continue();
  });
  return hits;
}
const appHits = (hits: string[]) => hits.filter(path => path !== '/sw.js'); // sw.js は Chrome が自分で確認する

test('通信を切っても起動する', async ({ page, context }) => {
  await open(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: '単価比較' })).toBeVisible();
});

test('新しい版を公開しても、押すまで古い版のまま通信もしない。押すと新しい版になり、もう一度押すと「最新です」', async ({ page, context }) => {
  await open(page);
  const old = await version(page);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('tanka-hikaku-v1', 1);
    request.onsuccess = () => {
      const tx = request.result.transaction('data', 'readwrite');
      tx.objectStore('data').put({ format: 1, categories: [{ id: 'a', name: '洗剤', unit: 'g' }], products: [], records: [] }, 'main');
      tx.oncomplete = () => { request.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }));
  const hits = await publish(context);
  for (let i = 0; i < 2; i++) { await page.reload(); await expect(page.getByRole('heading', { name: '単価比較' })).toBeVisible(); }
  await page.waitForTimeout(1500);
  expect(await version(page)).toBe(old);
  expect(appHits(hits)).toEqual([]);

  await pressUpdate(page);
  await expect(toast(page)).toHaveText('最新版に更新しました');
  expect(await version(page)).toBe(NEW);
  await page.getByRole('button', { name: '最新版に更新' }).click();
  await expect(toast(page)).toHaveText('最新です');

  await context.setOffline(true);
  await page.reload();
  expect(await version(page)).toBe(NEW);
  const saved = await page.evaluate(() => new Promise<any>(resolve => {
    const request = indexedDB.open('tanka-hikaku-v1');
    request.onsuccess = () => { const get = request.result.transaction('data').objectStore('data').get('main'); get.onsuccess = () => resolve(get.result); };
  }));
  expect(saved.categories[0].name).toBe('洗剤');
});

for (const [name, options] of [['取得の途中で失敗しても', { broken: '/icon-512.png' }], ['公開の途中で版がそろっていなくても', { mixed: true }]] as const) {
  test(`${name}、今の版のまま使える`, async ({ page, context }) => {
    await open(page);
    const old = await version(page), before = await page.evaluate(() => caches.keys());
    await publish(context, options);
    await pressUpdate(page);
    await expect(toast(page)).toHaveText('更新できませんでした。今の版のまま使えます');
    expect(await page.evaluate(() => caches.keys())).toEqual(before);
    await context.setOffline(true);
    await page.reload();
    expect(await version(page)).toBe(old);
  });
}

test('通信できないときに更新を押すと、知らせて今の版のまま', async ({ page, context }) => {
  await open(page);
  await context.setOffline(true);
  await pressUpdate(page);
  await expect(toast(page)).toHaveText('更新できませんでした。今の版のまま使えます');
});

test('ほかのアプリの保存領域と控えに触らない', async ({ page, context }) => {
  await page.route('**/sw.js', route => route.continue());
  await page.goto('manifest.webmanifest');
  const others = () => page.evaluate(async () => ({
    caches: (await caches.keys()).filter(k => !k.startsWith('tanka-hikaku-')).sort(),
    databases: (await indexedDB.databases()).map(d => d.name).filter(n => n !== 'tanka-hikaku-v1').sort(),
    local: Object.entries(localStorage).sort(),
  }));
  await page.evaluate(async () => {
    await caches.open('techo-app-v1'); await caches.open('memo-v6');
    localStorage.setItem('memo-app-data', 'x');
    await new Promise(resolve => { const r = indexedDB.open('techo-v1'); r.onsuccess = () => { r.result.close(); resolve(null); }; });
  });
  const before = await others();
  expect(before.caches).toEqual(['memo-v6', 'techo-app-v1']);
  await open(page);
  await publish(context);
  await pressUpdate(page);
  await expect(toast(page)).toHaveText('最新版に更新しました');
  expect(await others()).toEqual(before);
});

test('Service Worker に版番号を書いていない', async () => {
  const { version } = JSON.parse(readFileSync('dist/version.json', 'utf8'));
  const sw = readFileSync('dist/sw.js', 'utf8');
  expect(sw).not.toContain(version);
  expect(sw).toBe(readFileSync('src/sw.js', 'utf8'));
});
