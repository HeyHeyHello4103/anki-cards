import { useState } from 'react';
import { loadSetsData } from '../kakoset/data';
import type { Item, KSet } from '../kakoset/logic';
import { watchSets } from '../kakoset/store';
import { buildHomeReport, type CardPart } from '../lib/report';

/** 過去問セットを1回だけ読む */
function readSetsOnce(uid: string): Promise<KSet[]> {
  return new Promise((resolve, reject) => {
    let stop: (() => void) | null = null;
    let done = false;
    stop = watchSets(
      uid,
      (sets) => {
        if (done) return;
        done = true;
        resolve(sets);
        setTimeout(() => stop?.(), 0);
      },
      (e) => {
        if (done) return;
        done = true;
        reject(e);
      },
    );
  });
}

/** 学習状況の画面の「AIに渡す学習記録」（文章にするのは src/lib/report.ts） */
export function AiReport(props: { uid: string; date: string; cards: CardPart }) {
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const make = async () => {
    setBusy(true);
    setMsg('');
    let sets: KSet[] = [];
    let setsError: string | undefined;
    const byId = new Map<string, Item>();
    try {
      sets = await readSetsOnce(props.uid);
      if (sets.length) {
        try {
          for (const it of (await loadSetsData(props.uid)).items) byId.set(it.id, it);
        } catch {
          // 問題の一覧が読めなくても、数だけは書ける
        }
      }
    } catch (e) {
      setsError = (e as { code?: string }).code || (e as Error).message || '不明なエラー';
    }
    setText(buildHomeReport({ date: props.date, cards: props.cards, sets, byId, setsError }));
    setBusy(false);
  };

  const copy = async () => {
    if (text == null) return;
    try {
      await navigator.clipboard.writeText(text);
      setMsg('コピーしました。AIの入力欄に貼り付けてください');
    } catch {
      setMsg('コピーできませんでした。文章を選んでコピーしてください');
    }
  };

  const save = () => {
    if (text == null) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `学習記録_勉強ホーム_${props.date}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="panel">
      <div className="row">
        <h2 style={{ margin: 0 }}>AIに渡す学習記録</h2>
        <span className="spacer" />
        {text == null ? (
          <button className="btn small primary" onClick={make} disabled={busy}>
            {busy ? '作成しています…' : '作成'}
          </button>
        ) : (
          <button className="btn small" onClick={() => setText(null)}>
            閉じる
          </button>
        )}
      </div>
      <p className="small muted" style={{ margin: '6px 0 0' }}>
        暗記カードと過去問セットの記録を、ChatGPT・Claude などのAIにそのまま貼って読める文章にします（記録の取り込みには使えません）。共通テストの記録は、共通テスト過去問演習の「記録」から出せます。
      </p>
      {text != null && (
        <>
          <textarea className="ai-report" readOnly spellCheck={false} rows={12} value={text} aria-label="AIに渡す学習記録" />
          <div className="row">
            <button className="btn primary" onClick={copy}>
              コピー
            </button>
            <button className="btn" onClick={save}>
              ファイルで保存
            </button>
            {msg && <span className="small muted">{msg}</span>}
          </div>
        </>
      )}
    </section>
  );
}
