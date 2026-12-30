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

/* ---------- 商品と記録 ---------- */
export function addProduct(data: Data, product: Product, record: PriceRecord): Data {
  if (!data.categories.some(c => c.id === product.categoryId)) missing();
  return { ...data, products: [...data.products, product], records: [...data.records, record] };
}
/** 単位は、記録がない商品だけ変えられる。 */
export function changeProduct(data: Data, id: string, change: Pick<Product, 'name' | 'unit' | 'usage'>): Data {
  const product = data.products.find(p => p.id === id) ?? missing();
  if (product.unit !== change.unit && data.records.some(r => r.productId === id)) throw new Error('記録がある商品の単位は変更できません。');
  return { ...data, products: data.products.map(p => (p.id === id ? { ...p, ...change } : p)) };
}
export const deleteProduct = (data: Data, id: string): Data => ({ ...data, products: data.products.filter(p => p.id !== id), records: data.records.filter(r => r.productId !== id) });
export function addRecord(data: Data, record: PriceRecord): Data {
  if (!data.products.some(p => p.id === record.productId)) missing();
  return { ...data, records: [...data.records, record] };
}
export function changeRecord(data: Data, record: PriceRecord): Data {
  if (!data.records.some(r => r.id === record.id)) missing();
  return { ...data, records: data.records.map(r => (r.id === record.id ? record : r)) };
}
export const deleteRecord = (data: Data, id: string): Data => ({ ...data, records: data.records.filter(r => r.id !== id) });

/** 入力に使える単位。base は保存する単位、times はそれに直すときの倍率。 */
export const inputUnits = {
  g: { base: 'g', times: 1 }, kg: { base: 'g', times: 1000 }, mL: { base: 'mL', times: 1 }, L: { base: 'mL', times: 1000 },
  個: { base: '個', times: 1 }, 枚: { base: '枚', times: 1 }, m: { base: 'm', times: 1 },
} as const satisfies Record<string, { base: Unit; times: number }>;
export type InputUnit = keyof typeof inputUnits;
/** 入力した文字を数にする。全角の数字や「,」も受け付ける。0以下や数でないものは null */
export function parseNumber(text: string): number | null {
  const plain = text.normalize('NFKC').replaceAll(',', '').trim();
  const value = /^(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : 0;
  return value > 0 && value < 1e8 ? value : null;
}
/** 小数の誤差を消して、保存する単位に直す（0.001 まで）。 */
export function toBaseAmount(value: number, unit: InputUnit): number | null {
  return Math.round(value * inputUnits[unit].times * 1000) / 1000 || null;
}

/* ---------- 単価と並び順 ---------- */
/** 単価を表示するときの量（100g あたり、1個 あたりなど） */
export const perAmount: Record<Unit, number> = { g: 100, mL: 100, 個: 1, 枚: 1, m: 1 };
type Priced = Pick<PriceRecord, 'price' | 'amount' | 'count'>;
const total = (r: Priced) => r.amount * r.count;
export const unitPrice = (r: Priced, unit: Unit) => r.price / total(r) * perAmount[unit];

const newerFirst = (a: PriceRecord, b: PriceRecord) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1);
/** 単価の安い順。同じなら新しい順。 */
export const cheaperFirst = (a: PriceRecord, b: PriceRecord) => a.price * total(b) - b.price * total(a) || newerFirst(a, b);

/**
 * 1つの商品の記録を、比べる値段（current：単価の安い順）と、それ以外（past：新しい順）に分ける。
 * 店・種類・量・セット数の組み合わせごとに、特売以外の最新を比べる。特売しかなければ最新の特売を使う。
 * 店が空欄の記録は、別の店かもしれないので1件ずつ別に扱う。
 */
export function splitRecords(records: PriceRecord[]): { current: PriceRecord[]; past: PriceRecord[] } {
  const groups = new Map<string, PriceRecord>();
  for (const record of records.toSorted(newerFirst)) {
    const key = JSON.stringify(record.shop ? [record.shop, record.kind, record.amount, record.count] : [record.id]);
    const chosen = groups.get(key);
    if (!chosen || (chosen.sale && !record.sale)) groups.set(key, record);
  }
  const chosen = new Set(groups.values());
  return { current: [...chosen].sort(cheaperFirst), past: records.filter(r => !chosen.has(r)).sort(newerFirst) };
}

/** 過去に入力した店の名前（最近入力した順）。 */
export const shopNames = (data: Data): string[] => [...new Set(data.records.toSorted((a, b) => b.createdAt - a.createdAt).map(r => r.shop).filter(Boolean))];

/** 底値：特売や過去も含めた、これまでで一番安い記録。 */
export const lowestRecord = (records: PriceRecord[]): PriceRecord | undefined => records.toSorted(cheaperFirst)[0];
/** 1回の使用量あたりの値段 */
export const pricePerUse = (r: Priced, usage: number) => r.price / total(r) * usage;

/** カテゴリの中の商品を並び替える（ほかのカテゴリの商品は動かさない）。 */
export function sortProducts(data: Data, categoryId: string, ids: string[]): Data {
  const own = new Set(data.products.filter(p => p.categoryId === categoryId).map(p => p.id));
  return { ...data, products: sortByIds(data.products, ids.filter(id => own.has(id))) };
}

export type RankBy = 'unit' | 'use';
export interface RankGroup { unit: Unit | null; products: Product[] }
/**
 * カテゴリの中の商品を、今の最安の値段で安い順に並べる。
 * unit：単価で比べる。単位が違う商品は分ける。use：1回あたりで、単位が違う商品も一緒に比べる。
 * 比べられない商品（記録や使用量がない）は、最後に手動の順番のまま置く。
 */
export function rankProducts(data: Data, categoryId: string, by: RankBy): { groups: RankGroup[]; rest: Product[] } {
  const rows = data.products.filter(p => p.categoryId === categoryId).map(product => {
    const best = splitRecords(data.records.filter(r => r.productId === product.id)).current[0];
    const value = !best ? null : by === 'unit' ? unitPrice(best, product.unit) : product.usage && pricePerUse(best, product.usage);
    return { product, value };
  });
  const ranked = rows.filter((row): row is { product: Product; value: number } => row.value !== null).sort((a, b) => a.value - b.value);
  const groups = by === 'use'
    ? [{ unit: null, products: ranked.map(row => row.product) }]
    : units.map(unit => ({ unit, products: ranked.filter(row => row.product.unit === unit).map(row => row.product) }));
  return { groups: groups.filter(group => group.products.length > 0), rest: rows.filter(row => row.value === null).map(row => row.product) };
}
