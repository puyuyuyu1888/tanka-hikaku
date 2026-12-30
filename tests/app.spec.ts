import { expect, test as base, type Page } from '@playwright/test';

const test = base.extend<{ errors: string[] }>({
  // どのテストでも、コンソールにエラーが出ていないことを確かめる。
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
});
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

for (const width of [320, 390, 412]) test(`幅${width}pxで横にはみ出さない（ホーム・設定・更新履歴）`, async ({ page }) => {
  await page.setViewportSize({ width, height: 780 });
  await page.goto('./');
  await expect(page.getByText('カテゴリはまだありません')).toBeVisible();
  await noOverflow(page);
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await noOverflow(page);
  await page.getByRole('button', { name: '更新履歴' }).click();
  await expect(page.getByText('「単価比較」アプリを作りました。')).toBeVisible();
  await noOverflow(page);
  await page.goBack();
  await expect(page.getByRole('heading', { name: '設定' })).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(page.getByRole('heading', { name: '単価比較' })).toBeVisible();
});

async function addCategory(page: Page, name: string) {
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByRole('button', { name: 'カテゴリを追加' }).click();
  await page.getByLabel('カテゴリ名').fill(name);
  await page.getByRole('button', { name: '追加', exact: true }).click();
  await expect(page.getByRole('heading', { name: '単価比較' })).toBeVisible();
}
/** 指でつまみを動かす。 */
async function dragHandle(page: Page, name: string, toName: string) {
  const center = async (n: string) => { const b = (await page.getByRole('button', { name: `${n}を動かす`, exact: true }).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const from = await center(name), to = await center(toName), cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: from.x, y }] });
  const sign = Math.sign(to.y - from.y);
  await touch('touchStart', from.y);
  for (let i = 1; i <= 8; i++) await touch('touchMove', from.y + (to.y - from.y + sign * 12) * i / 8);
  await page.waitForTimeout(150);
  await touch('touchEnd');
}
const names = (page: Page) => page.locator('.row-name').allTextContents();

test('カテゴリの追加・並び替え・変更・削除が保存される', async ({ page }) => {
  await page.goto('./');
  await addCategory(page, '衣類洗剤');
  await addCategory(page, '');
  await addCategory(page, 'シャンプー');
  expect(await names(page)).toEqual(['衣類洗剤', '名称未設定', 'シャンプー']);

  await page.getByRole('button', { name: '並び替え' }).click();
  await dragHandle(page, 'シャンプー', '衣類洗剤');
  await expect(page.locator('.sort-row').first()).toContainText('シャンプー');
  await dragHandle(page, 'シャンプー', '衣類洗剤');
  await expect(page.locator('.sort-row').first()).toContainText('衣類洗剤');
  await page.getByRole('button', { name: '名称未設定を動かす' }).press('ArrowUp');
  await expect(page.locator('.sort-row').nth(1)).toContainText('名称未設定');
  await page.getByRole('button', { name: '完了' }).click();
  await page.reload();
  await expect.poll(() => names(page)).toEqual(['衣類洗剤', '名称未設定', 'シャンプー']);

  await page.getByRole('button', { name: '名称未設定' }).click();
  await page.getByRole('button', { name: 'カテゴリの変更' }).click();
  await page.getByLabel('カテゴリ名').fill('トイレットペーパー');
  await page.getByRole('button', { name: 'm', exact: true }).click();
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('heading', { name: 'トイレットペーパー' })).toBeVisible();
  await page.getByRole('button', { name: 'カテゴリの変更' }).click();
  await expect(page.getByRole('button', { name: 'm', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'カテゴリを削除' }).click();
  await expect.poll(() => names(page)).toEqual(['衣類洗剤', 'シャンプー']);
  await page.reload();
  await expect.poll(() => names(page)).toEqual(['衣類洗剤', 'シャンプー']);
});

test('保存に失敗したら知らせ、入力は残る', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('空きがありません', 'QuotaExceededError'); }; });
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByRole('button', { name: 'カテゴリを追加' }).click();
  await page.getByLabel('カテゴリ名').fill('洗剤');
  await page.getByRole('button', { name: '追加', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '保存できませんでした' })).toBeVisible();
  await page.getByRole('button', { name: '閉じる' }).click();
  await expect(page.getByLabel('カテゴリ名')).toHaveValue('洗剤');
});

for (const width of [320, 390, 412]) test(`幅${width}pxで横にはみ出さない（カテゴリ）`, async ({ page }) => {
  await page.setViewportSize({ width, height: 780 });
  await page.goto('./');
  await addCategory(page, 'とても長い名前のカテゴリです'.repeat(3));
  await addCategory(page, 'W'.repeat(50));
  await noOverflow(page);
  await page.getByRole('button', { name: '並び替え' }).click();
  await noOverflow(page);
  await page.goBack();
  await page.getByRole('button', { name: /^W+/ }).click();
  await page.getByRole('button', { name: 'カテゴリの変更' }).click();
  await noOverflow(page);
  expect(await page.locator('dialog').evaluate(d => d.scrollWidth - d.clientWidth)).toBe(0);
});

async function openCategory(page: Page, name = '衣類洗剤') {
  await page.goto('./');
  await addCategory(page, name);
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
}
async function fillRecord(page: Page, r: { price: string; amount: string; count?: string; shop?: string }) {
  await page.getByLabel('値段（セット全体）').fill(r.price);
  await page.getByLabel('量', { exact: true }).fill(r.amount);
  if (r.count) await page.getByLabel('セット数').fill(r.count);
  if (r.shop) await page.getByLabel('店', { exact: true }).fill(r.shop);
}
const saveRecord = (page: Page) => page.getByRole('button', { name: '保存' }).click();
const current = (page: Page) => page.getByRole('region', { name: '今の値段' }).locator('.record');

test('通信を切ったまま、商品と記録を入力し、最安が一番上に出て、残る', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await addCategory(page, '衣類洗剤');
  await page.getByRole('button', { name: /^衣類洗剤/ }).click();
  await page.getByRole('button', { name: '商品を追加' }).click();
  await saveRecord(page);
  await expect(page.getByText('商品名を入れてください')).toBeVisible();
  await expect(page.getByLabel('商品名')).toBeFocused();
  await expect(page.getByLabel('値段（セット全体）')).toHaveAttribute('inputmode', 'numeric');
  await expect(page.getByLabel('量', { exact: true })).toHaveAttribute('inputmode', 'decimal');
  await page.getByLabel('商品名').fill('洗剤A');
  await fillRecord(page, { price: '298', amount: '850', count: '2', shop: '店A' });
  await page.getByRole('button', { name: '税抜10%' }).click();
  await expect(page.getByLabel('単価', { exact: true })).toHaveText('19.24円 / 100g税込 327円');
  await saveRecord(page);

  await expect(page.getByRole('heading', { name: '洗剤A' })).toBeVisible();
  await page.getByRole('button', { name: '値段を記録' }).click();
  await fillRecord(page, { price: '450', amount: '3' });
  await page.getByRole('button', { name: 'kg', exact: true }).click();
  await page.getByRole('group', { name: '種類の候補' }).getByRole('button', { name: '詰め替え' }).click();
  await page.getByRole('group', { name: '店の候補' }).getByRole('button', { name: '店A' }).click();
  await saveRecord(page);
  await expect(current(page)).toHaveCount(2);
  await expect(current(page).first()).toContainText('15.00円 / 100g最安店A・詰め替え450円・3,000g');
  await expect(current(page).nth(1)).toContainText('327円・850g × 2');
  await page.reload();
  await expect(current(page).first()).toContainText('最安');
  await page.goBack();
  await expect(page.locator('.product')).toContainText('洗剤A15.00円 / 100g店A');
  await page.goBack();
  await expect(page.getByRole('heading', { name: '単価比較' })).toBeVisible();
});

test('記録の変更・削除、特売の扱い、商品の変更・削除', async ({ page }) => {
  await openCategory(page);
  await page.getByRole('button', { name: '商品を追加' }).click();
  await page.getByLabel('商品名').fill('洗剤B');
  await fillRecord(page, { price: '400', amount: '1000', shop: '店A' });
  await saveRecord(page);
  await page.getByRole('button', { name: '値段を記録' }).click();
  await fillRecord(page, { price: '200', amount: '1000', shop: '店A' });
  await page.getByLabel('特売の値段').check();
  await saveRecord(page);
  await expect(current(page)).toHaveCount(1);
  await expect(current(page)).toContainText('400円');
  const past = page.getByRole('region', { name: '特売・過去の記録' }).locator('.record');
  await expect(past).toContainText('200円');

  await past.click();
  await page.getByLabel('特売の値段').uncheck();
  await page.getByLabel('値段（セット全体）').fill('380');
  await saveRecord(page);
  await expect(current(page)).toContainText('380円');
  await expect(past).toContainText('400円');
  await past.click();
  await page.getByRole('button', { name: 'この記録を削除' }).click();
  await page.getByRole('button', { name: 'やめる' }).click();
  await page.getByRole('button', { name: 'この記録を削除' }).click();
  await page.getByRole('button', { name: '削除する' }).click();
  await expect(past).toHaveCount(0);

  await page.getByRole('button', { name: '商品の変更' }).click();
  await expect(page.getByRole('button', { name: 'mL', exact: true })).toBeDisabled();
  await page.getByLabel('商品名').fill('洗剤C');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('heading', { name: '洗剤C' })).toBeVisible();
  await page.getByRole('button', { name: '商品の変更' }).click();
  await page.getByRole('button', { name: '商品を削除' }).click();
  await page.getByRole('button', { name: '削除する' }).click();
  await expect(page.getByText('商品はまだありません。')).toBeVisible();
});

test('書き出したファイルを読み込むと元に戻る。違うファイルは読み込まない', async ({ page }) => {
  await openCategory(page);
  await page.getByRole('button', { name: '商品を追加' }).click();
  await page.getByLabel('商品名').fill('洗剤D');
  await fillRecord(page, { price: '400', amount: '1000' });
  await saveRecord(page);
  await page.goBack(); await page.goBack();
  await page.getByRole('button', { name: '設定', exact: true }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: /^書き出し/ }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^tanka-hikaku-\d{4}-\d{2}-\d{2}\.json$/);
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
  const input = page.getByLabel('バックアップのファイル');

  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"techo"}') });
  await expect(page.getByRole('dialog', { name: '読み込めませんでした' })).toBeVisible();
  await page.getByRole('button', { name: '閉じる' }).click();
  await page.goBack();
  await addCategory(page, '後から追加');
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.concat(chunks) });
  await expect(page.getByRole('dialog')).toContainText('カテゴリ2・商品1・記録1件');
  await expect(page.getByRole('dialog')).toContainText('カテゴリ1・商品1・記録1件');
  await page.getByRole('button', { name: '入れ替える' }).click();
  await expect(page.locator('.toast')).toHaveText('読み込みました');
  await page.goBack();
  await expect.poll(() => names(page)).toEqual(['衣類洗剤']);
});

for (const width of [320, 390, 412]) test(`幅${width}pxで横にはみ出さない（商品と記録）`, async ({ page }) => {
  await page.setViewportSize({ width, height: 780 });
  await openCategory(page);
  await page.getByRole('button', { name: '商品を追加' }).click();
  await page.getByLabel('商品名').fill('長い商品名'.repeat(10));
  await fillRecord(page, { price: '9999999', amount: '12345.678', count: '9999', shop: 'とても長い店の名前'.repeat(5) });
  await page.getByRole('button', { name: '税抜10%' }).click();
  await page.getByLabel('特売の値段').check();
  await noOverflow(page);
  await saveRecord(page);
  await expect(current(page)).toHaveCount(1);
  await noOverflow(page);
  await page.getByRole('button', { name: '値段を記録' }).click();
  await saveRecord(page);
  await noOverflow(page);
  await page.goBack(); await page.goBack();
  await expect(page.locator('.product')).toBeVisible();
  await noOverflow(page);
});

async function addProduct(page: Page, name: string, r: Parameters<typeof fillRecord>[1] & { unit?: string; usage?: string }) {
  await page.getByRole('button', { name: '商品を追加' }).click();
  await page.getByLabel('商品名').fill(name);
  await fillRecord(page, r);
  if (r.unit) await page.getByRole('button', { name: r.unit, exact: true }).click();
  if (r.usage) await page.getByLabel('1回の使用量（任意）').fill(r.usage);
  await saveRecord(page);
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('商品の並び替え、安い順、1回あたり', async ({ page }) => {
  await openCategory(page);
  await addProduct(page, '粉末', { price: '500', amount: '1000', usage: '30' });
  await page.goBack();
  await addProduct(page, '液体', { price: '400', amount: '1', unit: 'L', usage: '10' });
  await page.goBack();
  await addProduct(page, '安い粉末', { price: '300', amount: '1000' });
  await page.goBack();
  await expect.poll(() => names(page)).toEqual(['粉末', '液体', '安い粉末']);

  await page.getByRole('button', { name: '安い順で見る' }).click();
  await expect.poll(() => names(page)).toEqual(['安い粉末', '粉末', '液体']);
  await expect(page.locator('h2')).toHaveText(['100gあたりの安い順', '100mLあたりの安い順']);
  await page.getByRole('button', { name: '1回あたり' }).click();
  await expect.poll(() => names(page)).toEqual(['液体', '粉末', '安い粉末']);
  await expect(page.locator('.product').first()).toContainText('4.00円 / 1回');
  await page.locator('.product').first().click();
  await expect(page.getByRole('heading', { name: '液体' })).toBeVisible();
  await page.goBack();
  await expect.poll(() => names(page)).toEqual(['液体', '粉末', '安い粉末']);
  await page.getByRole('button', { name: '元の順番に戻す' }).click();
  await expect.poll(() => names(page)).toEqual(['粉末', '液体', '安い粉末']);

  await page.getByRole('button', { name: '並び替え' }).click();
  await dragHandle(page, '粉末', '液体');
  await expect(page.locator('.sort-row').first()).toContainText('液体');
  await page.getByRole('button', { name: '完了' }).click();
  await page.reload();
  await expect.poll(() => names(page)).toEqual(['液体', '粉末', '安い粉末']);
});

test('底値の表示と、1回の使用量の変更', async ({ page }) => {
  await openCategory(page);
  await addProduct(page, '洗剤', { price: '400', amount: '1000', shop: '店A' });
  await expect(page.locator('.lowest')).toHaveCount(0);
  await page.getByRole('button', { name: '値段を記録' }).click();
  await fillRecord(page, { price: '200', amount: '1000', shop: '店A' });
  await page.getByLabel('特売の値段').check();
  await saveRecord(page);
  await expect(page.locator('.lowest')).toContainText('底値 20.00円 / 100g');
  await expect(page.locator('.lowest')).toContainText('店A・特売');
  await page.getByRole('button', { name: '商品の変更' }).click();
  const usage = page.getByLabel('1回の使用量（任意）');
  await usage.fill('abc');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByText('0より大きい数か、空欄にしてください')).toBeVisible();
  await usage.fill('25');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(current(page)).toContainText('1回あたり 10.00円');
});

for (const width of [320, 390, 412]) test(`幅${width}pxで横にはみ出さない（安い順・底値）`, async ({ page }) => {
  await page.setViewportSize({ width, height: 780 });
  await openCategory(page);
  await addProduct(page, 'A', { price: '9999999', amount: '1', usage: '99999', shop: '長い店の名前'.repeat(8) });
  await page.getByRole('button', { name: '値段を記録' }).click();
  await fillRecord(page, { price: '9999998', amount: '1' });
  await saveRecord(page);
  await expect(page.locator('.lowest')).toBeVisible();
  await noOverflow(page);
  await page.goBack();
  await addProduct(page, 'B', { price: '1', amount: '99999' });
  await page.goBack();
  await noOverflow(page);
  await page.getByRole('button', { name: '安い順で見る' }).click();
  await page.getByRole('button', { name: '1回あたり' }).click();
  await noOverflow(page);
  await page.getByRole('button', { name: '元の順番に戻す' }).click();
  await page.getByRole('button', { name: '並び替え' }).click();
  await noOverflow(page);
});

test('中身のあるカテゴリは、確認してから中身ごと削除する', async ({ page }) => {
  await openCategory(page);
  await addProduct(page, '洗剤', { price: '400', amount: '1000' });
  await page.goBack();
  await page.getByRole('button', { name: 'カテゴリの変更' }).click();
  await page.getByRole('button', { name: 'カテゴリを削除' }).click();
  await expect(page.getByRole('dialog', { name: 'カテゴリの削除' })).toContainText('商品1品・記録1件');
  await page.getByRole('button', { name: 'やめる' }).last().click();
  await expect(page.getByRole('dialog', { name: 'カテゴリの削除' })).toHaveCount(0);
  await page.getByRole('button', { name: 'カテゴリを削除' }).click();
  await page.getByRole('button', { name: '削除する' }).click();
  await expect(page.getByText('カテゴリはまだありません。')).toBeVisible();
});

test('記録が壊れていたら知らせて上書きせず、バックアップから戻せる', async ({ page }) => {
  await openCategory(page);
  await page.evaluate(() => new Promise<void>(resolve => {
    const request = indexedDB.open('tanka-hikaku-v1', 1);
    request.onsuccess = () => { const tx = request.result.transaction('data', 'readwrite'); tx.objectStore('data').put({ broken: true }, 'main'); tx.oncomplete = () => { request.result.close(); resolve(); }; };
  }));
  await page.goto('./');
  await expect(page.getByRole('alert')).toContainText('記録を読み込めませんでした');
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await expect(page.getByRole('button', { name: 'カテゴリを追加' })).toBeDisabled();
  await expect(page.getByRole('button', { name: /^書き出し/ })).toBeDisabled();
  const backup = { app: 'tanka-hikaku', data: { format: 1, categories: [{ id: 'a', name: '戻した', unit: 'g' }], products: [], records: [] } };
  await page.getByLabel('バックアップのファイル').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('button', { name: '入れ替える' }).click();
  await expect(page.locator('.toast')).toHaveText('読み込みました');
  await page.goBack();
  await page.getByRole('button', { name: 'ホームへ' }).click(); // 開いていたカテゴリは、もうない
  await expect.poll(() => names(page)).toEqual(['戻した']);
});
