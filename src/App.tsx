import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { updateHistory } from './history';
import { addCategory, changeCategory, deleteCategory, newId, sortCategories, units, unnamed, type Category, type Data, type Unit } from './model';
import { loadData, updateData } from './storage';
import { appVersion, takeUpdatedNotice, updateApp } from './update';

/* ---------- 画面の移動 ---------- */
type Route =
  | { name: 'home' | 'sortCategories' | 'settings' | 'history' }
  | { name: 'category'; id: string };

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
  return { route, go };
}
const back = () => history.back();

/* ---------- 画面全体で使うもの ---------- */
interface Question { title: string; text: string; action: string; onOk: () => Promise<unknown> }
interface AppTools {
  data: Data;
  go: (route: Route) => void;
  notify: (text: string) => void;
  ask: (question: Question) => void;
  /** 保存する。失敗したら画面で知らせて false を返す（入力は残る）。 */
  save: (change: (data: Data) => Data) => Promise<boolean>;
}
const AppContext = createContext<AppTools>(null!);
const useApp = () => useContext(AppContext);

export function App() {
  const { route, go } = useRoute();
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
  const save = useCallback(async (change: (data: Data) => Data) => {
    try {
      setData(await updateData(change));
      // 端末の空きが少なくなっても記録が自動で消されないよう、ブラウザーに頼む（通信はしない）。
      void navigator.storage?.persist?.().catch(() => false);
      return true;
    } catch (error) {
      setSaveError(String((error as Error)?.message ?? error));
      return false;
    }
  }, []);

  if (loadError && route.name !== 'settings' && route.name !== 'history') {
    return <><Header title="単価比較"><Gear onClick={() => go({ name: 'settings' })} /></Header><main><p className="error" role="alert">記録を読み込めませんでした。記録は消さずにそのまま残しています。<br />{loadError}</p></main></>;
  }
  if (!data && !loadError) return null;
  return <AppContext value={{ data: data ?? { format: 1, categories: [], products: [], records: [] }, go, notify: setToast, ask: setQuestion, save }}>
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
    case 'category': return <CategoryScreen id={route.id} />;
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
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /><circle cx="12" cy="12" r="6.6" /></svg>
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

function CategoryScreen({ id }: { id: string }) {
  const { data } = useApp();
  const [editing, setEditing] = useState(false);
  const category = data.categories.find(c => c.id === id);
  if (!category) return <Missing />;
  return <><Header title={categoryName(category)}><EditButton label="カテゴリの変更" onClick={() => setEditing(true)} /></Header><main>
    <p className="empty">商品はまだありません。</p>
    {editing && <CategoryDialog category={category} onClose={() => setEditing(false)} />}
  </main></>;
}

/* ---------- 設定（歯車） ---------- */
function Settings({ canEdit }: { canEdit: boolean }) {
  const { go, notify } = useApp();
  const [updating, setUpdating] = useState(false);
  const [adding, setAdding] = useState(false);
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
    <button className="menu-button" onClick={() => go({ name: 'history' })}>更新履歴</button>
    <p className="version">今の版：{appVersion.slice(0, 16)}</p>
    {adding && <CategoryDialog onClose={() => setAdding(false)} onSaved={() => { notify('カテゴリを追加しました'); back(); }} />}
  </main></>;
}

function History() {
  return <><Header title="更新履歴" /><main>{updateHistory.map(({ date, items }) => <section key={date} className="history">
    <h2>{date.replaceAll('-', '.')}</h2>
    <ul>{items.map(item => <li key={item}>{item}</li>)}</ul>
  </section>)}</main></>;
}
