import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { errText } from '../lib/errText';
import { db } from '../lib/firebase';
import { makeYoubou, PAGE_ANY, YOUBOU_COL, YOUBOU_KINDS, YOUBOU_MAX, type YoubouPrefill } from '../lib/youbou';

/** 電波が弱くて届いたか分からないまま待つ時間。過ぎたら「電波が戻ると届きます」と出す（端末に控えがあり、あとで自動で送られる） */
const SLOW_MS = 8000;

type Msg = { tone: 'ok' | 'error' | 'info'; text: string } | null;

/**
 * 要望を送る窓（docs/YOUBOU.md）。勉強ホームのいちばん下の「要望を送る」で開く。
 * 閉じても書きかけは消えない（開いているあいだだけ出し、中身はこの部品が持ち続ける）。
 * pages：「どのページ」の選び肢（value は保存する元の名前、label は画面に出す名前）
 * initial：暗記カードの「このカードは変」から来たときの書きかけ（種類・ページ・中身。src/lib/youbou.ts の readPrefill）
 */
export function YoubouSheet({
  open,
  onClose,
  pages,
  initial = null,
}: {
  open: boolean;
  onClose: () => void;
  pages: { value: string; label: string }[];
  initial?: YoubouPrefill | null;
}) {
  const [kind, setKind] = useState<string>(YOUBOU_KINDS[0][0]);
  const [page, setPage] = useState(PAGE_ANY);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // 「このカードは変」から来たときは、その書きかけを入れて開き、文のいちばん後ろ（「どこが変か：」の後ろ）から書けるようにする
  const textRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!open || !initial) return;
    setKind(initial.kind);
    setPage(initial.page);
    setText(initial.text);
    const t = window.setTimeout(() => {
      const el = textRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollTop = el.scrollHeight;
    }, 0);
    return () => clearTimeout(t);
  }, [open, initial]);

  // 開くたびに前のお知らせを消す。Esc で閉じる
  useEffect(() => {
    if (!open) return;
    setMsg(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    let y;
    try {
      y = makeYoubou({ kind, page, text }, pages.map((p) => p.value));
    } catch (err) {
      setMsg({ tone: 'error', text: errText(err) });
      return;
    }
    setBusy(true);
    setMsg({ tone: 'info', text: '送っています…' });
    const put = addDoc(collection(db, YOUBOU_COL), { ...y, at: serverTimestamp() });
    let slow = 0;
    const res = await Promise.race([
      put.then(
        () => 'ok' as const,
        (err: unknown) => err,
      ),
      new Promise<'slow'>((r) => {
        slow = window.setTimeout(() => r('slow'), SLOW_MS);
      }),
    ]);
    clearTimeout(slow);
    if (!alive.current) return;
    setBusy(false);
    if (res === 'ok') {
      setText('');
      setMsg({ tone: 'ok', text: '送りました。ありがとうございます。' });
    } else if (res === 'slow') {
      setText('');
      setMsg({ tone: 'info', text: '電波が弱いようです。この端末に控えたので、電波が戻ると自動で届きます。' });
      put.then(
        () => {
          if (alive.current) setMsg({ tone: 'ok', text: '送りました。ありがとうございます。' });
        },
        (err: unknown) => {
          if (alive.current) setMsg({ tone: 'error', text: '送れませんでした：' + errText(err) });
        },
      );
    } else {
      setMsg({ tone: 'error', text: '送れませんでした：' + errText(res) });
    }
  };

  return (
    <div className="portal-sheet-bg" onClick={onClose}>
      <form
        className="portal-sheet youbou-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="要望を送る"
        onClick={(e) => e.stopPropagation()}
        onSubmit={send}
      >
        <b className="portal-sheet-title">要望を送る</b>
        <span className="small muted">ほしい機能や、使いにくい所・おかしな所を教えてください。</span>
        <label className="field">
          種類
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {YOUBOU_KINDS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          どのページ
          <select value={page} onChange={(e) => setPage(e.target.value)}>
            {pages.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          中身
          <textarea
            ref={textRef}
            rows={5}
            maxLength={YOUBOU_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="例：過去問セットの一覧に、最後に解いた日も出してほしいです。"
          />
        </label>
        <span className="small muted">
          名前やメールは送られません。届いた要望は、管理者が1件ずつ確かめてから対応します。送った文は管理者とAIが読む置き場に入るので、個人のことは書かないでください。
        </span>
        {msg && (
          <div className={'notice ' + msg.tone} role="status">
            {msg.text}
          </div>
        )}
        <div className="portal-sheet-row">
          {/* 窓のボタンは「やめる｜（する動き）」。送ったあとは「閉じる」（目標を足す窓と同じ。2026-12-17 見た目の統一） */}
          <button type="button" className="btn" onClick={onClose}>
            {msg?.tone === 'ok' ? '閉じる' : 'やめる'}
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            送る
          </button>
        </div>
      </form>
    </div>
  );
}
