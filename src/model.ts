// 保存するデータの形と、その計算。画面や保存先には依存しない。
export const units = ['g', 'mL', '個', '枚', 'm'] as const;
export type Unit = typeof units[number];
export const taxes = ['in', 'ex10', 'ex8'] as const;
/** in：税込、ex10：税抜（10%）、ex8：税抜（8%） */
export type Tax = typeof taxes[number];

export interface Category { id: string; name: string; unit: Unit }
/** usage：1回の使用量（unit と同じ単位）。入れていなければ null */
export interface Product { id: string; categoryId: string; name: string; unit: Unit; usage: number | null }
export interface PriceRecord {
  id: string; productId: string; shop: string; kind: string;
  /** 税込の値段（円）。セット全体の値段 */
  price: number;
  inputPrice: number; tax: Tax;
  /** 1つあたりの量（商品の unit） */
  amount: number; count: number;
  date: string; sale: boolean; createdAt: number;
}
/** 並び順は配列の順番で表す。 */
export interface Data { format: 1; categories: Category[]; products: Product[]; records: PriceRecord[] }

export const emptyData = (): Data => ({ format: 1, categories: [], products: [], records: [] });

export function toTaxIncluded(price: number, tax: Tax): number {
  // 小数の誤差を避けるため、整数のまま計算して1円未満を切り捨てる。
  return tax === 'in' ? price : Math.floor(price * (tax === 'ex10' ? 110 : 108) / 100);
}

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** 保存データやバックアップの中身を確かめる。おかしければ例外を投げる。 */
export function parseData(value: unknown): Data {
  const fail = (what: string): never => { throw new Error(`データの形が正しくありません（${what}）。`); };
  const object = (v: unknown, what: string) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v : fail(what)) as Record<string, unknown>;
  const list = (v: unknown, what: string) => (Array.isArray(v) ? v : fail(what)).map((item: unknown) => object(item, what));
  const text = (v: unknown, what: string) => (typeof v === 'string' ? v : fail(what)) as string;
  const positive = (v: unknown, what: string) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fail(what)) as number;
  const integer = (v: unknown, what: string) => (Number.isSafeInteger(v) ? positive(v, what) : fail(what)) as number;
  const oneOf = <T extends string>(v: unknown, all: readonly T[], what: string) => (all.includes(v as T) ? v : fail(what)) as T;
  const ids = (items: { id: string }[], what: string) => {
    const set = new Set(items.map(item => item.id));
    if (set.size !== items.length || set.has('')) fail(what);
    return set;
  };

  const root = object(value, '全体');
  if (root.format !== 1) fail('形式の番号');
  const categories = list(root.categories, 'カテゴリ').map(c => ({ id: text(c.id, 'カテゴリ'), name: text(c.name, 'カテゴリ名'), unit: oneOf(c.unit, units, '単位') }));
  const categoryIds = ids(categories, 'カテゴリ');
  const products = list(root.products, '商品').map(p => ({
    id: text(p.id, '商品'), categoryId: text(p.categoryId, '商品'), name: text(p.name, '商品名'),
    unit: oneOf(p.unit, units, '単位'), usage: p.usage === null ? null : positive(p.usage, '1回の使用量'),
  }));
  const productIds = ids(products, '商品');
  if (products.some(p => !categoryIds.has(p.categoryId))) fail('商品のカテゴリ');
  const records = list(root.records, '記録').map(r => ({
    id: text(r.id, '記録'), productId: text(r.productId, '記録'), shop: text(r.shop, '店'), kind: text(r.kind, '種類'),
    price: integer(r.price, '値段'), inputPrice: integer(r.inputPrice, '値段'), tax: oneOf(r.tax, taxes, '税'),
    amount: positive(r.amount, '量'), count: integer(r.count, 'セット数'),
    date: (isDate(r.date) ? r.date : fail('日付')) as string,
    sale: (typeof r.sale === 'boolean' ? r.sale : fail('特売')) as boolean, createdAt: positive(r.createdAt, '入力日時'),
  }));
  ids(records, '記録');
  if (records.some(r => !productIds.has(r.productId))) fail('記録の商品');
  return { format: 1, categories, products, records };
}

/* ---------- カテゴリ ---------- */
export const unnamed = '名称未設定';
export const newId = () => crypto.randomUUID();
const missing = (): never => { throw new Error('対象が見つかりません。すでに削除されている可能性があります。'); };

/** items のうち ids に含まれるものだけを、ids の順に入れ替える（ほかのものの位置は変えない）。 */
function sortByIds<T extends { id: string }>(items: T[], ids: string[]): T[] {
  const byId = new Map(items.map(item => [item.id, item]));
  const sorted = ids.flatMap(id => byId.get(id) ?? []);
  const targets = new Set(sorted);
  let next = 0;
  return items.map(item => (targets.has(item) ? sorted[next++] : item));
}

export const addCategory = (data: Data, category: Category): Data => ({ ...data, categories: [...data.categories, category] });
export function changeCategory(data: Data, id: string, change: Pick<Category, 'name' | 'unit'>): Data {
  if (!data.categories.some(c => c.id === id)) missing();
  return { ...data, categories: data.categories.map(c => (c.id === id ? { ...c, ...change } : c)) };
}
/** カテゴリと、その中の商品・記録を消す。 */
export function deleteCategory(data: Data, id: string): Data {
  const products = new Set(data.products.filter(p => p.categoryId === id).map(p => p.id));
  return {
    ...data,
    categories: data.categories.filter(c => c.id !== id),
    products: data.products.filter(p => !products.has(p.id)),
    records: data.records.filter(r => !products.has(r.productId)),
  };
}
export const sortCategories = (data: Data, ids: string[]): Data => ({ ...data, categories: sortByIds(data.categories, ids) });
