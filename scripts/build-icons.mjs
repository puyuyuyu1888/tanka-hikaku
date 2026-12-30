// public/icon.svg から PNG アイコンを作る。テスト用の Chromium（Playwright）で描画する。
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const svg = await readFile(path.join(root, 'public/icon.svg'), 'utf8');
// maskable：Android が端を切り抜くため、背景はそのままで絵だけを小さくする。
const maskable = svg.replace(/(<rect[^>]*>)([\s\S]*)<\/svg>/, '$1<g transform="translate(96 96) scale(0.78) translate(-96 -96)">$2</g></svg>');
const icons = [
  { file: 'icon-192.png', size: 192, source: svg, radius: '18%' },
  { file: 'icon-512.png', size: 512, source: svg, radius: '18%' },
  { file: 'icon-maskable-512.png', size: 512, source: maskable, radius: '0' },
];
const browser = await chromium.launch({ args: ['--disable-breakpad', '--disable-crash-reporter', `--crash-dumps-dir=${path.join(root, '.cache/crashes')}`] });
try {
  for (const { file, size, source, radius } of icons) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px;border-radius:${radius}}</style>${source}`);
    await page.screenshot({ path: path.join(root, 'public', file), omitBackground: true });
    await page.close();
  }
} finally { await browser.close(); }
