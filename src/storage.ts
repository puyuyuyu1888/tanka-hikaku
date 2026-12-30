// 保存処理はすべてここにまとめる。保存先は端末内の IndexedDB（tanka-hikaku-v1）だけ。
import { emptyData, parseData, type Data } from './model';

const NAME = 'tanka-hikaku-v1', STORE = 'data', KEY = 'main';

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => { opening = null; throw error; });
  return opening;
}

/** 読み込む。まだ何も保存していなければ空のデータ。中身が壊れていれば例外（上書きはしない）。 */
export async function loadData(): Promise<Data> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(KEY);
    request.onsuccess = () => { try { resolve(request.result === undefined ? emptyData() : parseData(request.result)); } catch (error) { reject(error); } };
    request.onerror = () => reject(request.error);
  });
}

/** 保存されている最新のデータに change を適用し、書き終わってから結果を返す。失敗したら何も変わらない。 */
export async function updateData(change: (data: Data) => Data): Promise<Data> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite', { durability: 'strict' });
    const store = transaction.objectStore(STORE);
    let next: Data, failure: unknown;
    const request = store.get(KEY);
    request.onsuccess = () => {
      try {
        next = change(request.result === undefined ? emptyData() : parseData(request.result));
        store.put(next, KEY);
      } catch (error) { failure = error; transaction.abort(); }
    };
    transaction.oncomplete = () => resolve(next);
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('保存できませんでした。'));
  });
}

/** 今の中身を読まずに、丸ごと入れ替える（バックアップの読み込み用。今の中身が壊れていても使える）。 */
export async function replaceData(data: Data): Promise<Data> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite', { durability: 'strict' });
    transaction.oncomplete = () => resolve(data);
    transaction.onabort = () => reject(transaction.error ?? new Error('保存できませんでした。'));
    transaction.objectStore(STORE).put(data, KEY);
  });
}
