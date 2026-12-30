import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { emptyData } from './model';
import { loadData, replaceData, updateData } from './storage';

const add = (name: string) => updateData(d => ({ ...d, categories: [...d.categories, { id: name, name, unit: 'g' }] }));

test('最初は空。保存すると読み込める。専用の名前だけを使う', async () => {
  expect(await loadData()).toEqual(emptyData());
  const saved = await add('洗剤');
  expect(saved.categories).toHaveLength(1);
  expect(await loadData()).toEqual(saved);
  expect((await indexedDB.databases()).map(db => db.name)).toEqual(['tanka-hikaku-v1']);
});

test('続けて保存しても、どちらも残る', async () => {
  await Promise.all([add('A'), add('B')]);
  expect((await loadData()).categories.map(c => c.name)).toEqual(['洗剤', 'A', 'B']);
});

test('保存に失敗したら例外になり、元のデータが残る', async () => {
  const before = await loadData();
  await expect(updateData(() => { throw new Error('失敗'); })).rejects.toThrow('失敗');
  await expect(updateData(d => ({ ...d, bad: () => 0 }) as never)).rejects.toThrow();
  expect(await loadData()).toEqual(before);
});

test('中身が壊れていたら読み込みは例外になり、上書きしない。バックアップからは入れ替えられる', async () => {
  await replaceData({ broken: true } as never);
  await expect(loadData()).rejects.toThrow();
  await expect(add('C')).rejects.toThrow();
  await replaceData(emptyData());
  expect(await loadData()).toEqual(emptyData());
});
