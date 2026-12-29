/** UTF-8 として読めなければ Shift_JIS（Excel の「CSV（コンマ区切り）」）として読む */
export function decodeText(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('shift_jis').decode(bytes);
  }
}

/** 1行目にタブがあればTSV、なければCSVとして読む（引用符・セル内改行に対応） */
export function parseDelimited(text: string): string[][] {
  const firstLineEnd = text.search(/\r?\n/);
  const firstLine = firstLineEnd === -1 ? text : text.slice(0, firstLineEnd);
  const delim = firstLine.includes('\t') ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"' && field === '') {
      quoted = true;
      i++;
    } else if (c === delim) {
      row.push(field);
      field = '';
      i++;
    } else if (c === '\r' || c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += c === '\r' && text[i + 1] === '\n' ? 2 : 1;
    } else {
      field += c;
      i++;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

function quote(v: string): string {
  return /[",\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toCsv(rows: string[][]): string {
  return rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n';
}

/** Excel で文字化けしないよう BOM 付き UTF-8 で保存させる */
export function downloadCsv(filename: string, rows: string[][]): void {
  downloadFile(filename, '﻿' + toCsv(rows), 'text/csv;charset=utf-8');
}

export function downloadFile(filename: string, text: string, type: string): void {
  downloadBlob(filename, new Blob([text], { type }));
}

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * 大きいファイルを保存する。iPhone・iPad のホーム画面から開いたときは、リンクからの保存が効かないことがあるので、
 * 共有の窓（「"ファイル"に保存」を選べる）を出す。ほかはふつうに保存する
 */
export async function saveBlob(filename: string, blob: Blob): Promise<void> {
  const standalone = (navigator as { standalone?: boolean }).standalone === true;
  const file = new File([blob], filename, { type: blob.type });
  if (standalone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // 窓を閉じただけ
    }
  }
  downloadBlob(filename, blob);
}
