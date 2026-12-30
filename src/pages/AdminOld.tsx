import { useEffect, useState, type ReactNode } from 'react';
import { downloadFile } from '../lib/csv';
import { dayKey } from '../lib/dates';
import { errText } from '../lib/errText';
import { deleteOldCards, readBackup, readLight, restoreOldCards, takeBackup } from '../lib/oldCards';
import { backupFile, backupStatus, type OldLight } from '../lib/oldCardsPlan';

/**
 * 管理の「旧暗記カード」：メニューから外した暗記カード本体（catalog/main・cards/*）と自分の記録の片付け。
 * 1 バックアップを取る（users/{uid}/oldcards/ に写して読み直す）→ 2 消す → 必要なら 3 戻す。本人の希望（2026-12-12）。
 * 開いたときは見出し（枚数・総回答・バックアップの日時と件数）だけ読む（2026-12-22。前は旧カード全部とバックアップ全部を毎回読み直していた）。
 * 中身は、バックアップを取る・消す・戻す・ファイルに保存するときに読む。仕組みは src/lib/oldCards.ts・src/lib/oldCardsPlan.ts
 * editor は旧カードが残っているときだけ下に出す（取り込み・編集。src/pages/Admin.tsx の OldEditor）
 */
const when = (t: number) =>
  new Date(t).toLocaleString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function OldCardsPanel({ uid, editor }: { uid: string; editor?: ReactNode }) {
  const [st, setSt] = useState<OldLight | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = async () => setSt(await readLight(uid));
  useEffect(() => {
    load().catch((e: unknown) => setMsg({ kind: 'error', text: `読み込めませんでした：${errText(e)}` }));
  }, [uid]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg({ kind: 'ok', text: ok });
    } catch (e) {
      setMsg({ kind: 'error', text: errText(e) });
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

  const { hasOld, meta } = st;
  const status = backupStatus(st);
  const backedUp = status === 'taken';
  const deleted = !!meta?.deletedAt && !hasOld;

  // ファイルに保存するときだけ、バックアップの中身を読む
  const save = () =>
    run(async () => {
      const bk = await readBackup(uid);
      if (!bk.meta) throw new Error('バックアップがありません');
      downloadFile(`oldcards-backup-${dayKey(bk.meta.at)}.json`, backupFile(bk.meta, bk.snap), 'application/json');
    }, '');

  return (
    <>
      <section className="panel stack">
        <h2 style={{ margin: 0 }}>旧暗記カードの片付け</h2>
        <p className="small muted" style={{ margin: 0 }}>
          メニューから外した暗記カード本体（いまの英語系・古漢系・地理のカードとは別のもの）のデータです。今のどのページも使っていません。
          バックアップを取ってから消します。バックアップはあなたのアカウントの中に残り、ここから元に戻せます。
        </p>

        {hasOld ? (
          <div className="notice info">
            いまあるもの：カード <b>{st.cardCount.toLocaleString()}</b>枚・あなたの総回答 <b>{st.answers.toLocaleString()}</b>回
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
                  ? `取得済み（${when(meta!.at)}）`
                  : status === 'stale'
                    ? '前のバックアップはいまのデータと違います。取り直してください'
                    : 'まだ取っていません'}
              </span>
            </div>
            <div className="row">
              <button className="btn" disabled={busy} onClick={() => run(() => takeBackup(uid), 'バックアップを取り、読み直して元と同じだと確かめました')}>
                {busy ? '処理中…' : backedUp ? 'バックアップを取り直す' : 'バックアップを取る'}
              </button>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <b>2. 消す</b>
              <span className="small muted">バックアップを取ったあとに押せます（消す前に、いまのデータとまったく同じかを読み直して確かめます）</span>
            </div>
            <div className="row">
              <button
                className="btn danger"
                disabled={busy || !backedUp}
                onClick={() => {
                  if (!confirm(`旧暗記カード ${st.cardCount.toLocaleString()}枚と、あなたの旧カードの記録（総回答 ${st.answers.toLocaleString()}回）を消します。バックアップから戻せます。よろしいですか？`)) return;
                  void run(() => deleteOldCards(uid), '旧暗記カードを消しました。読み直して残っていないことを確かめました');
                }}
              >
                旧暗記カードを消す
              </button>
            </div>
          </div>
        )}

        {meta && (
          <div className="row">
            <button className="btn small" disabled={busy} onClick={() => void save()}>
              バックアップをファイルに保存
            </button>
            {deleted && (
              <button
                className="btn small"
                disabled={busy}
                onClick={() => {
                  if (!confirm('バックアップから旧暗記カードと記録を元に戻します。よろしいですか？')) return;
                  void run(() => restoreOldCards(uid), 'バックアップから元に戻しました');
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
      {hasOld && editor}
    </>
  );
}
