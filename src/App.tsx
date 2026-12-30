import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { updateHistory } from './history';
import type { Data } from './model';
import { loadData } from './storage';
import { appVersion, takeUpdatedNotice, updateApp } from './update';

type Route = { name: 'home' } | { name: 'settings' } | { name: 'history' };

/** 画面の移動。Android の「戻る」でも1つ前の画面に戻れるよう、ブラウザーの履歴を使う。 */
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

function Header({ title, children }: { title: string; children?: ReactNode }) {
  const home = currentRoute().name === 'home';
  return <header className="header">
    {!home && <button className="icon-button" aria-label="戻る" onClick={() => history.back()}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>}
    <h1>{title}</h1>
    {children}
  </header>;
}

export function App() {
  const { route, go } = useRoute();
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState('');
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

  const screen = () => {
    if (route.name === 'settings') return <Settings go={go} notify={setToast} />;
    if (route.name === 'history') return <History />;
    if (loadError) return <><Header title="単価比較"><Gear go={go} /></Header><main><p className="error" role="alert">記録を読み込めませんでした。記録は消さずにそのまま残しています。<br />{loadError}</p></main></>;
    if (!data) return null;
    return <><Header title="単価比較"><Gear go={go} /></Header><main><p className="empty">カテゴリはまだありません。</p></main></>;
  };
  return <>{screen()}<div className="toast-area" role="status">{toast && <div className="toast">{toast}</div>}</div></>;
}

function Gear({ go }: { go: (route: Route) => void }) {
  return <button className="icon-button" aria-label="設定" onClick={() => go({ name: 'settings' })}>
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /><circle cx="12" cy="12" r="6.6" /></svg>
  </button>;
}

function Settings({ go, notify }: { go: (route: Route) => void; notify: (text: string) => void }) {
  const [updating, setUpdating] = useState(false);
  const update = async () => {
    setUpdating(true);
    try {
      if (await updateApp() === 'updated') return;
      notify('最新です');
    } catch { notify('更新できませんでした。今の版のまま使えます'); }
    setUpdating(false);
  };
  return <><Header title="設定" /><main className="menu">
    <button className="menu-button" disabled={updating} onClick={() => void update()}>{updating ? '確認しています…' : '最新版に更新'}</button>
    <button className="menu-button" onClick={() => go({ name: 'history' })}>更新履歴</button>
    <p className="version">今の版：{appVersion.slice(0, 16)}</p>
  </main></>;
}

function History() {
  return <><Header title="更新履歴" /><main>{updateHistory.map(({ date, items }) => <section key={date} className="history">
    <h2>{date.replaceAll('-', '.')}</h2>
    <ul>{items.map(item => <li key={item}>{item}</li>)}</ul>
  </section>)}</main></>;
}
