import { describe, expect, test } from 'vitest';
import { emptyData, parseData, toTaxIncluded, type Data } from './model';

const sample = (): Data => ({
  format: 1,
  categories: [{ id: 'c', name: '衣類洗剤', unit: 'g' }],
  products: [{ id: 'p', categoryId: 'c', name: '洗剤A', unit: 'g', usage: null }],
  records: [{ id: 'r', productId: 'p', shop: '店A', kind: '', price: 327, inputPrice: 298, tax: 'ex10', amount: 850, count: 2, date: '2026-12-30', sale: false, createdAt: 1 }],
});

describe('税込への換算', () => {
  test.each([[298, 'in', 298], [298, 'ex10', 327], [198, 'ex8', 213], [100, 'ex10', 110], [100, 'ex8', 108], [1150, 'ex8', 1242]] as const)('%i円 %s → %i円', (price, tax, expected) => {
    expect(toTaxIncluded(price, tax)).toBe(expected);
  });
});

describe('データの確認', () => {
  test('正しいデータはそのまま通る', () => {
    expect(parseData(JSON.parse(JSON.stringify(sample())))).toEqual(sample());
    expect(parseData(emptyData())).toEqual(emptyData());
  });
  test.each<[string, (d: any) => void]>([
    ['形式の番号が違う', d => { d.format = 2; }],
    ['一覧がない', d => { delete d.records; }],
    ['値段が0', d => { d.records[0].price = 0; }],
    ['量が文字', d => { d.records[0].amount = '850'; }],
    ['存在しない日付', d => { d.records[0].date = '2026-02-30'; }],
    ['知らない単位', d => { d.products[0].unit = 'kg'; }],
    ['商品のない記録', d => { d.records[0].productId = 'x'; }],
    ['カテゴリのない商品', d => { d.products[0].categoryId = 'x'; }],
    ['IDの重複', d => { d.categories.push(d.categories[0]); }],
  ])('%s → 読み込まない', (_, breakIt) => {
    const data = sample();
    breakIt(data);
    expect(() => parseData(data)).toThrow();
  });
});
