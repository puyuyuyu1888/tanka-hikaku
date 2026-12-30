// バックアップ（書き出し・読み込み）。ファイルは端末のダウンロードに保存し、どこにも送信しない。
import { parseData, type Data } from './model';

const APP = 'tanka-hikaku';

export const toBackupText = (data: Data): string => JSON.stringify({ app: APP, exportedAt: new Date().toISOString(), data }, null, 1);

/** バックアップの中身を取り出す。このアプリのものでない、または壊れているときは例外。 */
export function parseBackup(text: string): Data {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('バックアップのファイルではありません。'); }
  if (typeof value !== 'object' || value === null || !('app' in value) || value.app !== APP || !('data' in value)) throw new Error('「単価比較」のバックアップではありません。');
  return parseData(value.data);
}

export function downloadBackup(data: Data, date: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([toBackupText(data)], { type: 'application/json' }));
  link.download = `tanka-hikaku-${date}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
