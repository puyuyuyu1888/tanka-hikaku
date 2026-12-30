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
  await page.getByRole('button', { name: '設定' }).click();
  await noOverflow(page);
  await page.getByRole('button', { name: '更新履歴' }).click();
  await expect(page.getByText('「単価比較」アプリを作りました。')).toBeVisible();
  await noOverflow(page);
  await page.goBack();
  await expect(page.getByRole('heading', { name: '設定' })).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(page.getByRole('heading', { name: '単価比較' })).toBeVisible();
});
