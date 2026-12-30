import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { downloadBackup, parseBackup } from './backup';
import { updateHistory } from './history';
import {
  addCategory, addProduct, addRecord, changeCategory, changeProduct, changeRecord, deleteCategory, deleteProduct, deleteRecord, emptyData, inputUnits, isDate, newId,
  lowestRecord, parseNumber, perAmount, pricePerUse, rankProducts, shopNames, sortCategories, sortProducts, splitRecords, toBaseAmount, toTaxIncluded, unitPrice, units, unnamed,
  type Category, type Data, type InputUnit, type PriceRecord, type Product, type RankBy, type Tax, type Unit,
} from './model';
import { loadData, replaceData, updateData } from './storage';
import { appVersion, takeUpdatedNotice, updateApp } from './update';

/* ---------- 画面の移動 ---------- */
type Route =
  | { name: 'home' | 'sortCategories' | 'settings' | 'history' }
  | { name: 'category'; id: string; by?: RankBy }
  | { name: 'sortProducts' | 'product' | 'record'; id: string }
  | { name: 'newProduct'; categoryId: string }
  | { name: 'newRecord'; productId: string };

/** Android の「戻る」でも1つ前の画面に戻れるよう、ブラウザーの履歴を使う。 */
const currentRoute = (): Route => (history.state as Route | null) ?? { name: 'home' };
function useRoute() {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const onPop = () => setRoute(currentRoute());
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => { scrollTo(0, 0); }, [route]);
  const go = useCallback((next: Route) => { history.pushState(next, ''); setRoute(next); }, []);
  const replace = useCallback((next: Route) => { history.replaceState(next, ''); setRoute(next); }, []);
  return { route, go, replace };
}
const back = () => history.back();

/* ---------- 画面全体で使うもの ---------- */
interface Question { title: string; text: string; action: string; onOk: () => Promise<unknown> }
interface AppTools {
  data: Data;
  go: (route: Route) => void;
  /** 今の画面と入れ替える（「戻る」で今の画面に戻らない）。 */
  replace: (route: Route) => void;
  notify: (text: string) => void;
  ask: (question: Question) => void;
  /** 保存する。失敗したら画面で知らせて false を返す（入力は残る）。 */
  save: (change: (data: Data) => Data) => Promise<boolean>;
  /** バックアップの中身と丸ごと入れ替える。失敗したときは save と同じ。 */
  restore: (data: Data) => Promise<boolean>;
}
const AppContext = createContext<AppTools>(null!);
const useApp = () => useContext(AppContext);

export function App() {
  const { route, go, replace } = useRoute();
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [question, setQuestion] = useState<Question | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    loadData().then(setData, error => setLoadError(String(error?.message ?? error)));
    if (takeUpdatedNotice()) setToast('最新版に更新しました');
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  const store = useCallback(async (write: () => Promise<Data>) => {
    try {
      setData(await write());
      setLoadError('');
      // 端末の空きが少なくなっても記録が自動で消されないよう、ブラウザーに頼む（通信はしない）。
      void navigator.storage?.persist?.().catch(() => false);
      return true;
    } catch (error) {
      setSaveError(String((error as Error)?.message ?? error));
      return false;
    }
  }, []);
  const save = useCallback((change: (data: Data) => Data) => store(() => updateData(change)), [store]);
  const restore = useCallback((next: Data) => store(() => replaceData(next)), [store]);

  if (loadError && route.name !== 'settings' && route.name !== 'history') {
    return <><Header title="単価比較"><Gear onClick={() => go({ name: 'settings' })} /></Header><main><p className="error" role="alert">記録を読み込めませんでした。記録は消さずにそのまま残しています。<br />{loadError}</p></main></>;
  }
  if (!data && !loadError) return null;
  return <AppContext value={{ data: data ?? emptyData(), go, replace, notify: setToast, ask: setQuestion, save, restore }}>
    <Screen key={JSON.stringify(route)} route={route} canEdit={!loadError} />
    {question && <Dialog title={question.title} onClose={() => setQuestion(null)}>{close => <>
      <p>{question.text}</p>
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={close}>やめる</button>
        <button type="button" className="button danger" onClick={() => { close(); void question.onOk(); }}>{question.action}</button>
      </div>
    </>}</Dialog>}
    {saveError && <Dialog title="保存できませんでした" onClose={() => setSaveError('')}>{close => <>
      <p>今の操作は保存されていません。前に保存した記録はそのまま残っています。もう一度試してください。</p>
      <p className="sub">{saveError}</p>
      <div className="dialog-buttons"><button type="button" className="button primary" onClick={close}>閉じる</button></div>
    </>}</Dialog>}
    <div className="toast-area" role="status">{toast && <div className="toast">{toast}</div>}</div>
  </AppContext>;
}

function Screen({ route, canEdit }: { route: Route; canEdit: boolean }) {
  switch (route.name) {
    case 'home': return <Home />;
    case 'sortCategories': return <SortCategories />;
    case 'settings': return <Settings canEdit={canEdit} />;
    case 'history': return <History />;
    case 'category': return <CategoryScreen id={route.id} by={route.by} />;
    case 'sortProducts': return <SortProducts id={route.id} />;
    case 'product': return <ProductScreen id={route.id} />;
    case 'record': return <EditRecord id={route.id} />;
    case 'newProduct': return <NewProduct categoryId={route.categoryId} />;
    case 'newRecord': return <NewRecord productId={route.productId} />;
  }
}

/* ---------- 部品 ---------- */
function Header({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="header">
    {currentRoute().name !== 'home' && <button className="icon-button" aria-label="戻る" onClick={back}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>}
    <h1>{title}</h1>
    {children}
  </header>;
}
function Gear({ onClick }: { onClick: () => void }) {
  return <button className="icon-button" aria-label="設定" onClick={onClick}>
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5.4" strokeWidth="3.4" /><path strokeWidth="4" strokeLinecap="butt" d="M12 1.6v4M12 18.4v4M1.6 12h4M18.4 12h4M4.65 4.65l2.8 2.8M16.55 16.55l2.8 2.8M4.65 19.35l2.8-2.8M16.55 7.45l2.8-2.8" /></svg>
  </button>;
}
function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button className="icon-button" aria-label={label} onClick={onClick}><svg viewBox="0 0 24 24"><path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19z M14 6.5l3.5 3.5" /></svg></button>;
}

/** 画面の中央に出す小さな窓。Android の「戻る」でも閉じる。 */
function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal(); }, []);
  return <dialog ref={ref} aria-label={title} onClose={event => { if (event.target === ref.current) onClose(); }}>
    <h2>{title}</h2>
    {children(() => ref.current?.close())}
  </dialog>;
}

function Choices<T extends string>({ label, options, value, onChange, disabled }: { label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void; disabled?: boolean }) {
  return <div className="field" role="group" aria-label={label}>
    <span className="label">{label}</span>
    <div className="choices">{options.map(([key, text]) =>
      <button type="button" key={key} aria-pressed={value === key} disabled={disabled} onClick={() => onChange(key)}>{text}</button>)}</div>
  </div>;
}
const unitOptions = units.map(unit => [unit, unit] as const);

/** つまみを上下に動かして並び替える一覧。指を離すたびに保存する。 */
function SortableList({ items, onSort }: { items: { id: string; label: string }[]; onSort: (ids: string[]) => Promise<unknown> }) {
  const saved = items.map(item => item.id);
  // 動かしている間は見た目の順番だけを変え、指を離してから本当の順番を変える。
  const [order, setOrder] = useState<string[] | null>(null);
  const [active, setActive] = useState('');
  const rows = useRef(new Map<string, HTMLLIElement>());
  const drag = useRef<{ id: string; y: number; order: string[]; frame: number } | null>(null);
  const shown = order ?? saved;

  const step = () => {
    const d = drag.current;
    if (!d) return;
    const top = 110, bottom = innerHeight - 130;
    if (d.y < top) scrollBy(0, -Math.min(14, (top - d.y) / 5));
    else if (d.y > bottom) scrollBy(0, Math.min(14, (d.y - bottom) / 5));
    const others = d.order.filter(id => id !== d.id);
    const index = others.filter(id => { const box = rows.current.get(id)!.getBoundingClientRect(); return box.top + box.height / 2 < d.y; }).length;
    const next = others.toSpliced(index, 0, d.id);
    if (next.join() !== d.order.join()) { d.order = next; setOrder(next); }
    d.frame = requestAnimationFrame(step);
  };
  const commit = async (next: string[]) => {
    if (next.join() !== saved.join()) { setOrder(next); await onSort(next); }
    setOrder(null);
  };
  const start = (event: PointerEvent<HTMLButtonElement>, id: string) => {
    if (drag.current || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id, y: event.clientY, order: shown, frame: requestAnimationFrame(step) };
    setActive(id);
  };
  const end = () => {
    const d = drag.current;
    if (!d) return;
    cancelAnimationFrame(d.frame);
    drag.current = null;
    setActive('');
    void commit(d.order);
  };
  const onKey = (event: KeyboardEvent, id: string) => {
    const move = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0, from = saved.indexOf(id), to = from + move;
    if (!move || drag.current) return;
    event.preventDefault();
    if (to >= 0 && to < saved.length) void commit(saved.toSpliced(from, 1).toSpliced(to, 0, id));
  };
  useEffect(() => () => { if (drag.current) cancelAnimationFrame(drag.current.frame); drag.current = null; }, []);

  return <ul className="list">{items.map(({ id, label }) =>
    <li key={id} ref={el => { if (el) rows.current.set(id, el); else rows.current.delete(id); }} className={`sort-row${active === id ? ' active' : ''}`} style={{ order: shown.indexOf(id) }}>
      <span>{label}</span>
      <button className="handle" aria-label={`${label}を動かす`} onPointerDown={e => start(e, id)} onPointerMove={e => { if (drag.current) drag.current.y = e.clientY; }}
        onPointerUp={end} onPointerCancel={end} onKeyDown={e => onKey(e, id)} onContextMenu={e => e.preventDefault()}>
        <svg viewBox="0 0 24 24"><path d="M5 8h14M5 12h14M5 16h14" /></svg>
      </button>
    </li>)}</ul>;
}

/* ---------- ホーム ---------- */
const categoryName = (category: Category) => category.name || unnamed;

function Home() {
  const { data, go } = useApp();
  return <><Header title="単価比較"><Gear onClick={() => go({ name: 'settings' })} /></Header><main>
    {data.categories.length === 0 && <p className="empty">カテゴリはまだありません。<br />右上の歯車の「カテゴリを追加」から始めてください。</p>}
    <ul className="list">{data.categories.map(category => <li key={category.id}>
      <button className="card row" onClick={() => go({ name: 'category', id: category.id })}>
        <span className="row-name">{categoryName(category)}</span>
        <span className="sub">{data.products.filter(p => p.categoryId === category.id).length}品</span>
      </button>
    </li>)}</ul>
    {data.categories.length > 1 && <button className="button wide" onClick={() => go({ name: 'sortCategories' })}>並び替え</button>}
  </main></>;
}
function SortCategories() {
  const { data, save } = useApp();
  return <><Header title="カテゴリの並び替え" /><main>
    <p className="sub hint">右のつまみを上下に動かしてください。</p>
    <SortableList items={data.categories.map(c => ({ id: c.id, label: categoryName(c) }))} onSort={ids => save(d => sortCategories(d, ids))} />
  </main><div className="bar"><button className="button primary" onClick={back}>完了</button></div></>;
}

/* ---------- カテゴリ ---------- */
function CategoryDialog({ category, onClose, onSaved }: { category?: Category; onClose: () => void; onSaved?: () => void }) {
  const { data, save, ask } = useApp();
  const [name, setName] = useState(category?.name ?? '');
  const [unit, setUnit] = useState<Unit>(category?.unit ?? 'g');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent, close: () => void) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const value = { name: name.trim(), unit };
    const ok = await save(d => (category ? changeCategory(d, category.id, value) : addCategory(d, { id: newId(), ...value })));
    setBusy(false);
    if (ok) { close(); onSaved?.(); }
  };
  const remove = async () => { if (await save(d => deleteCategory(d, category!.id))) back(); };
  const askRemove = () => {
    const products = new Set(data.products.filter(p => p.categoryId === category!.id).map(p => p.id));
    const records = data.records.filter(r => products.has(r.productId)).length;
    if (!products.size) return void remove();
    ask({ title: 'カテゴリの削除', text: `「${categoryName(category!)}」と、中の商品${products.size}品・記録${records}件を削除します。元に戻せません。`, action: '削除する', onOk: remove });
  };
  return <Dialog title={category ? 'カテゴリの変更' : 'カテゴリを追加'} onClose={onClose}>{close => <form onSubmit={e => void submit(e, close)}>
    <label className="field"><span className="label">カテゴリ名（空欄でもよい）</span>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="例：衣類洗剤" maxLength={50} autoComplete="off" enterKeyHint="done" /></label>
    <Choices label="最初に選ばれる単位" options={unitOptions} value={unit} onChange={setUnit} />
    <div className="dialog-buttons">
      <button type="button" className="button" onClick={close}>やめる</button>
      <button className="button primary" disabled={busy}>{category ? '保存' : '追加'}</button>
    </div>
    {category && <button type="button" className="button wide danger-text" onClick={askRemove}>カテゴリを削除</button>}
  </form>}</Dialog>;
}

function Missing() {
  const { go } = useApp();
  return <><Header title="" /><main><p className="empty">削除されています。</p><button className="button wide" onClick={() => go({ name: 'home' })}>ホームへ</button></main></>;
}

function CategoryScreen({ id, by }: { id: string; by?: RankBy }) {
  const { data, go, replace } = useApp();
  const [editing, setEditing] = useState(false);
  const category = data.categories.find(c => c.id === id);
  if (!category) return <Missing />;
  const products = data.products.filter(p => p.categoryId === id);
  const ranking = by && rankProducts(data, id, by);
  const show = (next?: RankBy) => replace({ name: 'category', id, by: next });
  const list = (items: Product[]) => <ul className="list">{items.map(product => <li key={product.id}><ProductCard product={product} by={by} /></li>)}</ul>;
  return <><Header title={categoryName(category)}><EditButton label="カテゴリの変更" onClick={() => setEditing(true)} /></Header><main>
    {products.length === 0 && <p className="empty">商品はまだありません。</p>}
    {products.length > 1 && <button className="button wide toggle" aria-pressed={!!by} onClick={() => show(by ? undefined : 'unit')}>{by ? '元の順番に戻す' : '安い順で見る'}</button>}
    {by && products.some(p => p.usage) && <Choices label="比べ方" options={[['unit', '単価'], ['use', '1回あたり']]} value={by} onChange={show} />}
    {!ranking && list(products)}
    {ranking?.groups.map(group => <section key={group.unit ?? 'use'}>
      <h2 className="section">{group.unit ? `${perText(group.unit)}あたりの安い順` : '1回あたりの安い順'}</h2>{list(group.products)}</section>)}
    {ranking && ranking.rest.length > 0 && <section><h2 className="section">{by === 'use' ? '1回の使用量か値段が未入力' : '値段が未入力'}</h2>{list(ranking.rest)}</section>}
    {!by && products.length > 1 && <button className="button wide" onClick={() => go({ name: 'sortProducts', id })}>並び替え</button>}
    {editing && <CategoryDialog category={category} onClose={() => setEditing(false)} />}
  </main><div className="bar"><button className="button primary" onClick={() => go({ name: 'newProduct', categoryId: id })}>商品を追加</button></div></>;
}
function SortProducts({ id }: { id: string }) {
  const { data, save } = useApp();
  return <><Header title="商品の並び替え" /><main>
    <p className="sub hint">右のつまみを上下に動かしてください。</p>
    <SortableList items={data.products.filter(p => p.categoryId === id).map(p => ({ id: p.id, label: p.name }))} onSort={ids => save(d => sortProducts(d, id, ids))} />
  </main><div className="bar"><button className="button primary" onClick={back}>完了</button></div></>;
}

/* ---------- 商品 ---------- */
const yen = (value: number) => `${value.toLocaleString('ja-JP')}円`;
const formatUnitPrice = (value: number) => {
  const digits = value >= 100 ? 1 : 2;
  return value.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
const perText = (unit: Unit) => `${perAmount[unit]}${unit}`;
const amountText = (r: Pick<PriceRecord, 'amount' | 'count'>, unit: Unit) => `${r.amount.toLocaleString('ja-JP', { maximumFractionDigits: 3 })}${unit}${r.count > 1 ? ` × ${r.count}` : ''}`;
const dateText = (date: string) => date.replaceAll('-', '.');
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };

function UnitPrice({ record, unit }: { record: Pick<PriceRecord, 'price' | 'amount' | 'count'>; unit: Unit }) {
  return <span className="unit-price"><b>{formatUnitPrice(unitPrice(record, unit))}</b><small>円 / {perText(unit)}</small></span>;
}

function PerUse({ record, usage }: { record: Pick<PriceRecord, 'price' | 'amount' | 'count'>; usage: number }) {
  return <span className="unit-price"><b>{formatUnitPrice(pricePerUse(record, usage))}</b><small>円 / 1回</small></span>;
}

function ProductCard({ product, by }: { product: Product; by?: RankBy }) {
  const { data, go } = useApp();
  const best = splitRecords(data.records.filter(r => r.productId === product.id)).current[0];
  const { unit, usage } = product, useFirst = by === 'use' && usage;
  return <button className="card product" onClick={() => go({ name: 'product', id: product.id })}>
    <span className="row-name">{product.name}</span>
    {best ? <span className="product-best">
      {useFirst ? <PerUse record={best} usage={usage} /> : <UnitPrice record={best} unit={unit} />}
      <span className="sub">{best.sale && <SaleMark />}{best.shop || '店の記入なし'}</span>
      {usage && <span className="sub other-price">{useFirst ? `${formatUnitPrice(unitPrice(best, unit))}円 / ${perText(unit)}` : `${formatUnitPrice(pricePerUse(best, usage))}円 / 1回`}</span>}
    </span> : <span className="sub">記録なし</span>}
  </button>;
}
const SaleMark = () => <span className="sale">特売</span>;

function RecordCard({ record, product: { unit, usage }, cheapest, lowest }: { record: PriceRecord; product: Product; cheapest?: boolean; lowest?: PriceRecord }) {
  const { go } = useApp();
  return <button className={`card record${cheapest ? ' cheapest' : ''}`} onClick={() => go({ name: 'record', id: record.id })}>
    <span className="record-top">
      <UnitPrice record={record} unit={unit} />
      {cheapest && <span className="badge">最安</span>}
    </span>
    <span className="record-shop">{record.shop || '店の記入なし'}{record.kind && `・${record.kind}`}{record.sale && <SaleMark />}</span>
    <span className="record-detail"><span>{yen(record.price)}・{amountText(record, unit)}</span><span className="sub">{dateText(record.date)}</span></span>
    {usage && <span>1回あたり {formatUnitPrice(pricePerUse(record, usage))}円</span>}
    {lowest && <span className="lowest">{lowest.id === record.id ? '今が底値です' : <>底値 <b>{formatUnitPrice(unitPrice(lowest, unit))}円</b> / {perText(unit)}（{dateText(lowest.date)}・{lowest.shop || '店の記入なし'}{lowest.sale && '・特売'}）</>}</span>}
  </button>;
}

function ProductScreen({ id }: { id: string }) {
  const { data, go } = useApp();
  const [editing, setEditing] = useState(false);
  const product = data.products.find(p => p.id === id);
  if (!product) return <Missing />;
  const records = data.records.filter(r => r.productId === id);
  const { current, past } = splitRecords(records);
  return <><Header title={product.name}><EditButton label="商品の変更" onClick={() => setEditing(true)} /></Header><main>
    {current.length === 0 && <p className="empty">値段の記録はまだありません。</p>}
    {current.length > 0 && <section aria-label="今の値段"><h2 className="section">今の値段（安い順・税込）</h2>
      <ul className="list">{current.map((record, i) => <li key={record.id}><RecordCard record={record} product={product} cheapest={i === 0} lowest={i === 0 && records.length > 1 ? lowestRecord(records) : undefined} /></li>)}</ul></section>}
    {past.length > 0 && <section aria-label="特売・過去の記録"><h2 className="section">特売・過去の記録（新しい順）</h2>
      <ul className="list">{past.map(record => <li key={record.id}><RecordCard record={record} product={product} /></li>)}</ul></section>}
    {editing && <ProductDialog product={product} onClose={() => setEditing(false)} />}
  </main><div className="bar"><button className="button primary" onClick={() => go({ name: 'newRecord', productId: id })}>値段を記録</button></div></>;
}

function ProductDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const { data, save, ask } = useApp();
  const [name, setName] = useState(product.name);
  const [unit, setUnit] = useState(product.unit);
  const [usage, setUsage] = useState(String(product.usage ?? ''));
  const [error, setError] = useState('');
  const usageValue = parseUsage(usage);
  const records = data.records.filter(r => r.productId === product.id).length;
  const submit = async (event: FormEvent, close: () => void) => {
    event.preventDefault();
    if (!name.trim()) return setError('商品名を入れてください');
    if (usageValue === undefined) return;
    if (await save(d => changeProduct(d, product.id, { name: name.trim(), unit, usage: usageValue }))) close();
  };
  const remove = async () => { if (await save(d => deleteProduct(d, product.id))) back(); };
  const askRemove = () => (records
    ? ask({ title: '商品の削除', text: `「${product.name}」と、記録${records}件を削除します。元に戻せません。`, action: '削除する', onOk: remove })
    : void remove());
  return <Dialog title="商品の変更" onClose={onClose}>{close => <form noValidate onSubmit={e => void submit(e, close)}>
    <TextField label="商品名" value={name} onChange={setName} error={error} />
    <Choices label={records ? '単位（記録があるため変更できません）' : '単位'} options={unitOptions} value={unit} onChange={setUnit} disabled={records > 0} />
    <UsageField value={usage} onChange={setUsage} unit={unit} />
    <div className="dialog-buttons">
      <button type="button" className="button" onClick={close}>やめる</button>
      <button className="button primary">保存</button>
    </div>
    <button type="button" className="button wide danger-text" onClick={askRemove}>商品を削除</button>
  </form>}</Dialog>;
}

/* ---------- 記録の入力 ---------- */
function TextField({ label, value, onChange, error, mode, placeholder, suffix }: { label: string; value: string; onChange: (value: string) => void; error?: string; mode?: 'numeric' | 'decimal'; placeholder?: string; suffix?: string }) {
  const errorId = useId();
  return <label className="field"><span className="label">{label}</span>
    <span className="input-row"><input aria-label={label} aria-describedby={error ? errorId : undefined} value={value} onChange={e => onChange(e.target.value)} inputMode={mode} placeholder={placeholder} aria-invalid={!!error}
      className={mode && 'number'} maxLength={mode ? 12 : 50} autoComplete="off" />{suffix && <span>{suffix}</span>}</span>
    {error && <span id={errorId} className="field-error">{error}</span>}
  </label>;
}
/** 自由に入力でき、候補のボタンからも選べる欄。選んだ候補をもう一度押すと空欄に戻る。 */
function SuggestField({ label, value, onChange, options, placeholder }: { label: string; value: string; onChange: (value: string) => void; options: string[]; placeholder?: string }) {
  const shown = options.includes(value) ? options : options.filter(option => option.includes(value.trim()));
  return <div className="suggest"><TextField label={label} value={value} onChange={onChange} placeholder={placeholder} />
    {shown.length > 0 && <div className="choices small" role="group" aria-label={`${label}の候補`}>{shown.slice(0, 12).map(option =>
      <button type="button" key={option} aria-pressed={value === option} onClick={() => onChange(value === option ? '' : option)}>{option}</button>)}</div>}
  </div>;
}
/** 空欄は null（使用量なし）。数でなければ undefined */
function parseUsage(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const value = parseNumber(text);
  return (value && toBaseAmount(value, 'g')) || undefined;
}
function UsageField({ value, onChange, unit }: { value: string; onChange: (value: string) => void; unit: Unit }) {
  return <TextField label="1回の使用量（任意）" value={value} onChange={onChange} mode="decimal" suffix={unit} error={parseUsage(value) === undefined ? '0より大きい数か、空欄にしてください' : ''} />;
}
const taxOptions = [['in', '税込'], ['ex10', '税抜10%'], ['ex8', '税抜8%']] as const;

/** category：新しい商品と最初の記録。product：記録を追加。record：記録の変更 */
function RecordForm({ category, product, record }: { category?: Category; product?: Product; record?: PriceRecord }) {
  const { data, save, ask, replace } = useApp();
  const [name, setName] = useState('');
  const [price, setPrice] = useState(record ? String(record.inputPrice) : '');
  const [tax, setTax] = useState<Tax>(record?.tax ?? 'in');
  const [amount, setAmount] = useState(record ? String(record.amount) : '');
  const [unit, setUnit] = useState<InputUnit>(product?.unit ?? category?.unit ?? 'g');
  const [count, setCount] = useState(String(record?.count ?? 1));
  const [shop, setShop] = useState(record?.shop ?? '');
  const [kind, setKind] = useState(record?.kind ?? '');
  const [date, setDate] = useState(record?.date ?? today);
  const [sale, setSale] = useState(record?.sale ?? false);
  const [usage, setUsage] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const whole = (text: string) => { const value = parseNumber(text); return value !== null && Number.isInteger(value) ? value : null; };
  const priceValue = whole(price), countValue = whole(count), amountInput = parseNumber(amount);
  const amountValue = amountInput && toBaseAmount(amountInput, unit);
  const base = inputUnits[unit].base;
  const usageValue = parseUsage(usage);
  const entered = priceValue && countValue && amountValue ? { price: toTaxIncluded(priceValue, tax), amount: amountValue, count: countValue } : null;
  const errors = {
    name: category && !name.trim() ? '商品名を入れてください' : '',
    price: priceValue ? '' : '値段を1円以上の整数で入れてください',
    amount: amountValue ? '' : '量を0より大きい数で入れてください',
    count: countValue ? '' : 'セット数を1以上の整数で入れてください',
    date: isDate(date) ? '' : '日付を入れてください',
    usage: usageValue === undefined ? '使用量' : '',
  };
  const shownErrors: Partial<typeof errors> = tried ? errors : {};
  const options = (Object.keys(inputUnits) as InputUnit[]).filter(u => !product || inputUnits[u].base === product.unit).map(u => [u, u] as const);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setTried(true);
    if (!entered || !priceValue || Object.values(errors).some(Boolean)) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
      return;
    }
    setBusy(true);
    const productId = product?.id ?? newId();
    const value: PriceRecord = { id: record?.id ?? newId(), productId, shop: shop.trim(), kind: kind.trim(), ...entered, inputPrice: priceValue, tax, date, sale, createdAt: record?.createdAt ?? Date.now() };
    const ok = await save(d => (record ? changeRecord(d, value)
      : product ? addRecord(d, value)
      : addProduct(d, { id: productId, categoryId: category!.id, name: name.trim(), unit: base, usage: usageValue! }, value)));
    if (!ok) return setBusy(false);
    if (category) replace({ name: 'product', id: productId }); else back();
  };
  const askRemove = () => ask({
    title: '記録の削除', text: `${record!.shop || '店の記入なし'}・${yen(record!.price)}・${amountText(record!, base)}（${dateText(record!.date)}）の記録を削除します。元に戻せません。`, action: '削除する',
    onOk: async () => { if (await save(d => deleteRecord(d, record!.id))) back(); },
  });

  return <><Header title={category ? '商品を追加' : product!.name} /><form ref={form} noValidate onSubmit={e => void submit(e)}><main>
    {category && <TextField label="商品名" value={name} onChange={setName} error={shownErrors.name} />}
    <TextField label="値段（セット全体）" value={price} onChange={setPrice} mode="numeric" suffix="円" error={shownErrors.price} />
    <Choices label="税" options={taxOptions} value={tax} onChange={setTax} />
    <div className="amount-row">
      <TextField label="量" value={amount} onChange={setAmount} mode="decimal" suffix={unit} error={shownErrors.amount} />
      <span className="times">×</span>
      <TextField label="セット数" value={count} onChange={setCount} mode="numeric" error={shownErrors.count} />
    </div>
    {options.length > 1 && <Choices label="量の単位" options={options} value={unit} onChange={setUnit} />}
    <SuggestField label="店" value={shop} onChange={setShop} options={shopNames(data)} />
    <SuggestField label="種類" value={kind} onChange={setKind} options={['本体', '詰め替え', '特大']} />
    <label className="field"><span className="label">日付</span><input type="date" value={date} onChange={e => setDate(e.target.value)} aria-invalid={!!shownErrors.date} />
      {shownErrors.date && <span className="field-error">{shownErrors.date}</span>}</label>
    {category && <UsageField value={usage} onChange={setUsage} unit={base} />}
    <label className="check"><input type="checkbox" checked={sale} onChange={e => setSale(e.target.checked)} />特売の値段</label>
    {record && <button type="button" className="button wide danger-text" onClick={askRemove}>この記録を削除</button>}
  </main><div className="bar"><div className="bar-row">
    <output aria-label="単価">{entered ? <><UnitPrice record={entered} unit={base} />{tax !== 'in' && <span className="sub">税込 {yen(entered.price)}</span>}</> : <span className="sub">値段と量を入れると単価が出ます</span>}</output>
    <button className="button primary" disabled={busy}>保存</button>
  </div></div></form></>;
}
function NewProduct({ categoryId }: { categoryId: string }) {
  const category = useApp().data.categories.find(c => c.id === categoryId);
  return category ? <RecordForm category={category} /> : <Missing />;
}
function NewRecord({ productId }: { productId: string }) {
  const product = useApp().data.products.find(p => p.id === productId);
  return product ? <RecordForm product={product} /> : <Missing />;
}
function EditRecord({ id }: { id: string }) {
  const { data } = useApp();
  const record = data.records.find(r => r.id === id), product = data.products.find(p => p.id === record?.productId);
  return record && product ? <RecordForm product={product} record={record} /> : <Missing />;
}

/* ---------- 設定（歯車） ---------- */
function Settings({ canEdit }: { canEdit: boolean }) {
  const { data, go, notify, ask, restore } = useApp();
  const [updating, setUpdating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [readError, setReadError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const counts = (d: Data) => `カテゴリ${d.categories.length}・商品${d.products.length}・記録${d.records.length}件`;
  const read = async (selected: File) => {
    try {
      const next = parseBackup(await selected.text());
      ask({
        title: 'バックアップの読み込み', action: '入れ替える',
        text: `今のデータ（${canEdit ? counts(data) : '読み込めない状態'}）を消して、ファイルの中身（${counts(next)}）と入れ替えます。元に戻せません。`,
        onOk: async () => { if (await restore(next)) notify('読み込みました'); },
      });
    } catch (error) { setReadError(String((error as Error)?.message ?? error)); }
  };
  const update = async () => {
    setUpdating(true);
    try {
      if (await updateApp() === 'updated') return;
      notify('最新です');
    } catch { notify('更新できませんでした。今の版のまま使えます'); }
    setUpdating(false);
  };
  return <><Header title="設定" /><main className="menu">
    <button className="menu-button" disabled={!canEdit} onClick={() => setAdding(true)}>カテゴリを追加</button>
    <button className="menu-button" disabled={updating} onClick={() => void update()}>{updating ? '確認しています…' : '最新版に更新'}</button>
    <button className="menu-button" disabled={!canEdit} onClick={() => { downloadBackup(data, today()); notify('ダウンロードに書き出しました'); }}>書き出し<small>記録をファイルに保存します</small></button>
    <button className="menu-button" onClick={() => file.current!.click()}>読み込み<small>書き出したファイルから記録を戻します</small></button>
    <input ref={file} type="file" hidden aria-label="バックアップのファイル" onChange={e => { const selected = e.target.files?.[0]; e.target.value = ''; if (selected) void read(selected); }} />
    <button className="menu-button" onClick={() => go({ name: 'history' })}>更新履歴</button>
    <p className="version">今の版：{appVersion.slice(0, 16)}</p>
    {readError && <Dialog title="読み込めませんでした" onClose={() => setReadError('')}>{close => <>
      <p>{readError}</p><p>今の記録は変わっていません。</p>
      <div className="dialog-buttons"><button type="button" className="button primary" onClick={close}>閉じる</button></div>
    </>}</Dialog>}
    {adding && <CategoryDialog onClose={() => setAdding(false)} onSaved={() => { notify('カテゴリを追加しました'); back(); }} />}
  </main></>;
}

function History() {
  return <><Header title="更新履歴" /><main>{updateHistory.map(({ date, items }) => <section key={date} className="history">
    <h2>{date.replaceAll('-', '.')}</h2>
    <ul>{items.map(item => <li key={item}>{item}</li>)}</ul>
  </section>)}</main></>;
}
