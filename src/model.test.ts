import { describe, expect, test } from 'vitest';
import {
  addCategory, addProduct, addRecord, changeCategory, changeProduct, changeRecord, deleteCategory, deleteProduct, deleteRecord, emptyData,
  lowestRecord, parseData, parseNumber, pricePerUse, rankProducts, shopNames, sortCategories, sortProducts, splitRecords, toBaseAmount, toTaxIncluded, unitPrice, type Data, type PriceRecord, type Unit,
} from './model';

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

let serial = 0;
const record = (change: Partial<PriceRecord>): PriceRecord => ({ id: `r${++serial}`, productId: 'p', shop: '店A', kind: '', price: 300, inputPrice: 300, tax: 'in', amount: 500, count: 1, date: '2026-12-01', sale: false, createdAt: serial, ...change });
const prices = (list: PriceRecord[]) => list.map(r => r.price);

describe('数の入力', () => {
  test.each([['298', 298], ['１，２９８', 1298], ['1.5', 1.5], ['.5', 0.5], [' 10 ', 10], ['0', null], ['', null], ['-5', null], ['abc', null], ['1.2.3', null], ['1e5', null]])('「%s」→ %s', (text, expected) => {
    expect(parseNumber(text)).toBe(expected);
  });
  test('kg・L は g・mL に直し、小数の誤差を残さない', () => {
    expect(toBaseAmount(1.35, 'kg')).toBe(1350);
    expect(toBaseAmount(2.01, 'L')).toBe(2010);
    expect(toBaseAmount(12.5, 'm')).toBe(12.5);
    expect(toBaseAmount(0.0001, 'g')).toBeNull();
  });
});

describe('単価', () => {
  test('100g・100mL・1個・1枚・1m あたりで、セット数も含めて計算する', () => {
    expect(unitPrice({ price: 510, amount: 850, count: 2 }, 'g')).toBeCloseTo(30);
    expect(unitPrice({ price: 300, amount: 1500, count: 1 }, 'mL')).toBeCloseTo(20);
    expect(unitPrice({ price: 360, amount: 18, count: 1 }, '個')).toBeCloseTo(20);
    expect(unitPrice({ price: 400, amount: 200, count: 5 }, '枚')).toBeCloseTo(0.4);
    expect(unitPrice({ price: 480, amount: 50, count: 12 }, 'm')).toBeCloseTo(0.8);
  });
});

describe('同じ商品の中の並び順', () => {
  test('値段ではなく単価の安い順', () => {
    const { current } = splitRecords([record({ price: 300, amount: 500 }), record({ shop: '店B', price: 500, amount: 1000 }), record({ shop: '店C', price: 900, amount: 500, count: 4 })]);
    expect(prices(current)).toEqual([900, 500, 300]);
  });
  test('店・種類・量・セット数の組み合わせごとに最新だけを比べ、古い安値は過去に回す', () => {
    const { current, past } = splitRecords([record({ price: 200, date: '2026-01-01' }), record({ price: 350, date: '2026-12-01' }), record({ price: 320, kind: '詰め替え' }), record({ price: 600, count: 2 })]);
    expect(prices(current)).toEqual([600, 320, 350]);
    expect(prices(past)).toEqual([200]);
  });
  test('同じ日付なら後から入力した方が最新', () => {
    expect(prices(splitRecords([record({ price: 310 }), record({ price: 330 })]).current)).toEqual([330]);
  });
  test('特売は、特売以外の記録があれば比べない。特売しかなければ使う', () => {
    const normal = record({ price: 400, date: '2026-11-01' }), sale = record({ price: 100, date: '2026-12-20', sale: true });
    expect(splitRecords([normal, sale])).toEqual({ current: [normal], past: [sale] });
    expect(splitRecords([sale])).toEqual({ current: [sale], past: [] });
  });
  test('店が空欄の記録は1件ずつ別に扱う', () => {
    expect(prices(splitRecords([record({ shop: '', price: 300 }), record({ shop: '', price: 200 })]).current)).toEqual([200, 300]);
  });
  test('単価が同じなら新しい順', () => {
    expect(prices(splitRecords([record({ shop: 'A', price: 300, date: '2026-01-01' }), record({ shop: 'B', price: 600, amount: 1000, date: '2026-02-01' })]).current)).toEqual([600, 300]);
  });
});

describe('商品と記録の変更・削除', () => {
  test('記録がある商品は単位を変えられない。記録がなければ変えられる', () => {
    const data = sample();
    expect(() => changeProduct(data, 'p', { name: 'A', unit: 'mL', usage: null })).toThrow();
    expect(changeProduct(data, 'p', { name: 'A2', unit: 'g', usage: 5 }).products[0]).toMatchObject({ name: 'A2', usage: 5 });
    expect(changeProduct(deleteRecord(data, 'r'), 'p', { name: 'A', unit: 'mL', usage: null }).products[0].unit).toBe('mL');
  });
  test('追加・変更・削除', () => {
    let data = addProduct(sample(), { id: 'p2', categoryId: 'c', name: 'B', unit: 'mL', usage: null }, record({ id: 'x', productId: 'p2', shop: '店B', createdAt: 9 }));
    data = addRecord(data, record({ id: 'y', productId: 'p2', shop: '店B', createdAt: 10 }));
    expect(shopNames(data)).toEqual(['店B', '店A']);
    data = changeRecord(data, { ...data.records.find(r => r.id === 'y')!, price: 1 });
    expect(data.records.map(r => r.price)).toEqual([327, 300, 1]);
    expect(parseData(data)).toEqual(data);
    data = deleteProduct(data, 'p2');
    expect(data).toEqual(sample());
    expect(() => addRecord(data, record({ productId: 'p2' }))).toThrow();
  });
});

describe('底値と1回あたり', () => {
  test('底値は特売や過去の記録も含めた最安', () => {
    const sale = record({ price: 100, date: '2020-01-01', sale: true });
    expect(lowestRecord([record({ price: 300 }), sale, record({ price: 200 })])).toBe(sale);
    expect(lowestRecord([])).toBeUndefined();
  });
  test('1回あたりはセット数も含めて計算する', () => {
    expect(pricePerUse({ price: 600, amount: 1000, count: 2 }, 20)).toBeCloseTo(6);
  });
});

describe('商品の並び替えと安い順', () => {
  const data: Data = emptyData();
  data.categories.push({ id: 'c', name: '', unit: 'g' }, { id: 'c2', name: '', unit: 'g' });
  const add = (id: string, unit: Unit, usage: number | null, price: number | null, amount = 1000, categoryId = 'c') => {
    data.products.push({ id, categoryId, name: id, unit, usage });
    if (price) data.records.push(record({ productId: id, price, amount }));
  };
  add('粉', 'g', 30, 500); add('他', 'g', 1, 1, 1000, 'c2'); add('液', 'mL', 10, 400); add('球', '個', 1, 600, 30); add('粉安', 'g', null, 300); add('無', 'g', 10, null);
  const ids = (list: { id: string }[]) => list.map(p => p.id);
  test('手動の並び替えは、ほかのカテゴリの商品を動かさない', () => {
    expect(ids(sortProducts(data, 'c', ['無', '球', '他', '粉', '液', '粉安']).products)).toEqual(['無', '他', '球', '粉', '液', '粉安']);
  });
  test('単価順は単位ごとに分け、記録のない商品は最後', () => {
    const { groups, rest } = rankProducts(data, 'c', 'unit');
    expect(groups.map(g => [g.unit, ids(g.products)])).toEqual([['g', ['粉安', '粉']], ['mL', ['液']], ['個', ['球']]]);
    expect(ids(rest)).toEqual(['無']);
  });
  test('1回あたりは単位が違っても一緒に比べ、使用量のない商品は最後', () => {
    const { groups, rest } = rankProducts(data, 'c', 'use');
    expect(groups.map(g => ids(g.products))).toEqual([['液', '粉', '球']]);
    expect(ids(rest)).toEqual(['粉安', '無']);
  });
});
