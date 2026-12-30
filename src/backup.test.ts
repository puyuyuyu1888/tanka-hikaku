import { expect, test } from 'vitest';
import { parseBackup, toBackupText } from './backup';
import type { Data } from './model';

const data: Data = {
  format: 1,
  categories: [{ id: 'c', name: '', unit: 'mL' }],
  products: [{ id: 'p', categoryId: 'c', name: '洗剤"A"', unit: 'mL', usage: 10.5 }],
  records: [{ id: 'r', productId: 'p', shop: '店', kind: '詰め替え', price: 327, inputPrice: 298, tax: 'ex10', amount: 850, count: 2, date: '2026-12-30', sale: true, createdAt: 5 }],
};
test('書き出したものを読み込むと元と同じになる', () => expect(parseBackup(toBackupText(data))).toEqual(data));
test.each([['JSONでない', 'abc'], ['空', ''], ['ほかのアプリ', '{"app":"techo","data":{}}'], ['null', 'null'], ['中身が壊れている', '{"app":"tanka-hikaku","data":{"format":1,"categories":[]}}']])('%s → 読み込まない', (_, text) => {
  expect(() => parseBackup(text)).toThrow();
});
