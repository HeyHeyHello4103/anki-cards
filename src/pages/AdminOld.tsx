import { useEffect, useState } from 'react';
import { downloadFile } from '../lib/csv';
import { dayKey } from '../lib/dates';
import { useData } from '../lib/store';
import { deleteOldCards, readBackup, readCurrent, restoreOldCards, takeBackup } from '../lib/oldCards';
import { backupFile, countAnswers, countCards, countStates, sameSnapshot, type OldMeta, type OldSnapshot } from '../lib/oldCardsPlan';

/**
 * 管理の「旧暗記カード」：メニューから外した暗記カード本体（catalog/main・cards/*）と自分の記録の片付け。
 * 1 バックアップを取る（users/{uid}/oldcards/ に写して読み直す）→ 2 消す → 必要なら 3 戻す。本人の希望（2026-12-12）。
 * 仕組みは src/lib/oldCards.ts・src/lib/oldCardsPlan.ts
 */
type State = { cur: OldSnapshot; meta: OldMeta | null; snap: OldSnapshot; same: boolean };

const when = (t: number) =>
  new Date(t).toLocaleString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function OldCardsPanel() {
  const d = useData();
  const [st, setSt] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = async () => {
    const [cur, bk] = await Promise.all([readCurrent(d.uid), readBackup(d.uid)]);
    setSt({ cur, meta: bk.meta, snap: bk.snap, same: sameSnapshot(cur, bk.snap) });
  };
  useEffect(() => {
    load().catch((e: Error) => setMsg({ kind: 'error', text: `読み込めませんでした：${e.message}` }));
  }, [d.uid]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: 'ok', text: ok });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      await load().catch(() => {});
      setBusy(false);
    }
  };

  if (!st) {
    return (
      <section className="panel">
        <h2>旧暗記カードの片付け</h2>
        {msg ? <div className={`notice ${msg.kind}`}>{msg.text}</div> : <p className="muted">読み込み中…</p>}
      </section>
    );
  }

  const { cur, meta, snap, same } = st;
  const hasOld = !!cur.catalog || Object.keys(cur.cards).length > 0;
  const backedUp = !!meta && !meta.deletedAt && same;
  const deleted = !!meta?.deletedAt && !hasOld;

  const save = () => meta && downloadFile(`oldcards-backup-${dayKey(meta.at)}.json`, backupFile(meta, snap), 'application/json');

  return (
    <section className="panel stack">
      <h2 style={{ margin: 0 }}>旧暗記カードの片付け</h2>
      <p className="small muted" style={{ margin: 0 }}>
        メニューから外した暗記カード本体（いまの英語系・古漢系・地理のカードとは別のもの）のデータです。今のどのページも使っていません。
        バックアップを取ってから消します。バックアップはあなたのアカウントの中に残り、ここから元に戻せます。
      </p>

      {hasOld ? (
        <div className="notice info">
          いまあるもの：カード <b>{countCards(cur).toLocaleString()}</b>枚・あなたの学習状態 <b>{countStates(cur).toLocaleString()}</b>件・総回答{' '}
          <b>{countAnswers(cur).toLocaleString()}</b>回
        </div>
      ) : deleted ? (
        <div className="notice ok">
          片付け済みです（{when(meta!.deletedAt!)}）。バックアップ：カード {meta!.cardCount.toLocaleString()}枚・学習状態 {meta!.stateCount.toLocaleString()}件・総回答{' '}
          {meta!.answers.toLocaleString()}回（{when(meta!.at)} に取得）
        </div>
      ) : (
        <div className="notice ok">旧暗記カードのデータはありません。</div>
      )}

      {hasOld && (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row">
            <b>1. バックアップ</b>
            <span className="small muted">
              {backedUp
                ? `取得済み（${when(meta!.at)}・いまのデータと同じ）`
                : meta && !meta.deletedAt
                  ? '前のバックアップはいまのデータと違います。取り直してください'
                  : 'まだ取っていません'}
            </span>
          </div>
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => run(() => takeBackup(d.uid), 'バックアップを取り、読み直して元と同じだと確かめました')}>
              {busy ? '処理中…' : backedUp ? 'バックアップを取り直す' : 'バックアップを取る'}
            </button>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <b>2. 消す</b>
            <span className="small muted">バックアップがいまのデータと同じときだけ押せます</span>
          </div>
          <div className="row">
            <button
              className="btn danger"
              disabled={busy || !backedUp}
              onClick={() => {
                if (!confirm(`旧暗記カード ${countCards(cur).toLocaleString()}枚と、あなたの旧カードの記録（総回答 ${countAnswers(cur).toLocaleString()}回）を消します。バックアップから戻せます。よろしいですか？`)) return;
                void run(() => deleteOldCards(d.uid), '旧暗記カードを消しました。読み直して残っていないことを確かめました');
              }}
            >
              旧暗記カードを消す
            </button>
          </div>
        </div>
      )}

      {meta && (
        <div className="row">
          <button className="btn small" disabled={busy} onClick={save}>
            バックアップをファイルに保存
          </button>
          {deleted && (
            <button
              className="btn small"
              disabled={busy}
              onClick={() => {
                if (!confirm('バックアップから旧暗記カードと記録を元に戻します。よろしいですか？')) return;
                void run(() => restoreOldCards(d.uid), 'バックアップから元に戻しました');
              }}
            >
              バックアップから戻す
            </button>
          )}
        </div>
      )}
      <p className="small muted" style={{ margin: 0 }}>
        ほかの利用者の旧カードの記録は本人にしか消せないので、そのまま残ります（どの画面にも出ません）。
      </p>
      {msg && <div className={`notice ${msg.kind}`}>{msg.text}</div>}
    </section>
  );
}
