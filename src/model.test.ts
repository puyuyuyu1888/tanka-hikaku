import { describe, expect, test } from 'vitest';
import { addCategory, changeCategory, deleteCategory, emptyData, parseData, sortCategories, toTaxIncluded, type Data } from './model';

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

describe('カテゴリ', () => {
  const three = () => ['a', 'b', 'c'].reduce((d, id) => addCategory(d, { id, name: id, unit: 'g' }), emptyData());
  test('追加したものは最後に並び、名前は空欄でもよい', () => {
    expect(addCategory(three(), { id: 'd', name: '', unit: '枚' }).categories.map(c => c.id)).toEqual(['a', 'b', 'c', 'd']);
  });
  test('名前と単位を変えても順番は変わらない', () => {
    expect(changeCategory(three(), 'b', { name: 'B', unit: 'm' }).categories[1]).toEqual({ id: 'b', name: 'B', unit: 'm' });
    expect(() => changeCategory(three(), 'x', { name: '', unit: 'g' })).toThrow();
  });
  test('並び替え。並び替え中に増えたものは消えない', () => {
    expect(sortCategories(three(), ['c', 'a', 'b']).categories.map(c => c.id)).toEqual(['c', 'a', 'b']);
    expect(sortCategories(three(), ['b', 'a']).categories.map(c => c.id)).toEqual(['b', 'a', 'c']);
  });
  test('削除すると、中の商品と記録だけが一緒に消える', () => {
    const data = addCategory(sample(), { id: 'c2', name: '', unit: 'g' });
    data.products.push({ ...data.products[0], id: 'p2', categoryId: 'c2' });
    data.records.push({ ...data.records[0], id: 'r2', productId: 'p2' });
    const next = deleteCategory(data, 'c');
    expect([next.categories, next.products, next.records].map(list => list.map(x => x.id))).toEqual([['c2'], ['p2'], ['r2']]);
  });
});
