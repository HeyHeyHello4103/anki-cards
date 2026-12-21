import 'katex/dist/katex.min.css';
import '../lib/cardLimits.css';
import './machigai.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DeleteButton } from '../components/DeleteButton';
import { HomeLink } from '../components/HomeLink';
import { SaveNote } from '../components/SaveNote';
import { NOLIM, newOf, openLimits, revTotal } from '../lib/cardLimits';
import { errText } from '../lib/errText';
import { pageName } from '../lib/pageName';
import { Rich } from '../components/Rich';
import { GRADES, Rating, formatDue, gradeOfKey, type Grade } from '../lib/scheduler';
import { go, useRoute } from '../lib/router';
import { kakomonUrl, loadDrafts, loadExamDate } from './data';
import {
  allPicked,
  dueCards,
  EMPTY,
  newId,
  nextState,
  todayCards,
  waiting,
  type Card,
  type Draft,
  type DraftCard,
  type Drafts,
  type MDoc,
  type Req,
} from './logic';
import { del, patch, putCard, requestFix, watchDoc } from './store';

/**
 * まちがいカード（#/machigai。docs/MACHIGAI.md）
 *   #/machigai        … 今日の復習
 *   #/machigai/drafts … 下書き（AI が作ったカードを確かめて追加する）
 *   #/machigai/list   … カードの一覧（直す・消す）
 */
export default function MachigaiApp({ uid }: { uid: string }) {
  const route = useRoute();
  const tab = route[1] === 'drafts' ? 'drafts' : route[1] === 'list' ? 'list' : 'study';
  const [d, setD] = useState<MDoc | null>(null);
  const [err, setErr] = useState('');
  const [dr, setDr] = useState<Drafts | null>(null);
  const [drErr, setDrErr] = useState('');
  const [exam, setExam] = useState<string | null>(null);

  useEffect(() => watchDoc(uid, setD, (e) => setErr(errText(e))), [uid]);
  useEffect(() => {
    loadDrafts(uid).then(setDr, (e: Error) => setDrErr(errText(e)));
    loadExamDate(uid).then(setExam);
  }, [uid]);

  const doc = d ?? EMPTY;
  const wait = waiting(doc);
  const nDraft = dr ? wait.filter(([id]) => dr.drafts[id]).length : 0;
  const nDue = dueCards(doc, Date.now()).length;

  return (
    <div className="app mc">
      <div className="stack">
        <HomeLink />
        {/* ホームで入口の名前を変えていれば、その名前（src/lib/pageName.ts） */}
        <h1 className="mc-h1">{pageName(uid, '#/machigai', 'まちがいカード')}</h1>
        <nav className="segmented three mc-tabs" aria-label="画面">
          <button type="button" aria-pressed={tab === 'study'} onClick={() => go('/machigai')}>
            今日の復習{nDue > 0 && <span className="mc-n">{nDue}</span>}
          </button>
          <button type="button" aria-pressed={tab === 'drafts'} onClick={() => go('/machigai/drafts')}>
            下書き{nDraft > 0 && <span className="mc-n">{nDraft}</span>}
          </button>
          <button type="button" aria-pressed={tab === 'list'} onClick={() => go('/machigai/list')}>
            一覧
          </button>
        </nav>
        {err && <div className="notice error">読み込めませんでした：{err}</div>}
        {!d ? (
          <div className="spinner" aria-label="読み込み中" />
        ) : tab === 'drafts' ? (
          <DraftsView uid={uid} doc={doc} dr={dr} drErr={drErr} />
        ) : tab === 'list' ? (
          <ListView uid={uid} doc={doc} />
        ) : (
          <StudyView uid={uid} doc={doc} exam={exam} nWait={wait.length} nDraft={nDraft} />
        )}
      </div>
      <SaveNote />
    </div>
  );
}

function report(p: Promise<unknown>) {
  p.catch((e: Error) => alert('保存できませんでした：' + errText(e)));
}

function SrcLine({ src }: { src: { ref: string; h?: string } }) {
  return (
    <a className="mc-src" href={kakomonUrl(src.h)}>
      {src.ref}
    </a>
  );
}

/* ---------- 今日の復習 ---------- */
function StudyView({ uid, doc, exam, nWait, nDraft }: { uid: string; doc: MDoc; exam: string | null; nWait: number; nDraft: number }) {
  const [now, setNow] = useState(() => Date.now());
  const today = useMemo(() => todayCards(doc.cards, doc.lim, now), [doc, now]);
  const due = today.list;
  const [open, setOpen] = useState(false);
  const [fix, setFix] = useState(false);
  const cur = due[0];
  useEffect(() => setOpen(false), [cur?.[0]]);
  // 10分後・1分後に出すカードのために、ときどき数え直す
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // キー：W（スペース）＝答えを見る・隠す、A・S・D（1・2・3）＝評価（カードのページと同じ）
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const total = Object.keys(doc.cards).length;
  // 上限設定（暗記カードのページと同じ窓と言葉。src/lib/cardLimits.ts）：新規/日と復習/日（区分はないので1つ）。保存は users/{uid}/mcard/main の lim
  const limBar = (
    <div className="row mc-limbar">
      <button
        type="button"
        className="btn small limbtn"
        aria-haspopup="dialog"
        onClick={() =>
          openLimits({
            title: 'まちがいカード',
            secs: [],
            value: doc.lim ?? {},
            account: true,
            newHint: '追加した順に出す',
            onSave: (v) => {
              report(patch(uid, { lim: { n: v.n, r: v.r && Object.keys(v.r).length ? v.r : del() } }));
            },
          })
        }
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d="M2 4h7M12 4h2M2 12h2M7 12h7" />
          <circle cx="10.5" cy="4" r="1.6" />
          <circle cx="5.5" cy="12" r="1.6" />
        </svg>
        上限設定
      </button>
      <span className="limnow">
        今日 新規 <b>{today.newDone}</b>
        {newOf(doc.lim) < NOLIM && ' / ' + newOf(doc.lim)}・復習 <b>{today.revDone}</b>
        {revTotal(doc.lim, []) < NOLIM && ' / ' + revTotal(doc.lim, [])}
      </span>
      <span className="spacer" />
      {/* 残りの枚数は右に（和文英訳・地理・古文のカードの「残り○枚」と同じ位置。2026-12-17 見た目の統一） */}
      {cur && <span className="small muted mc-count">残り{due.length}枚</span>}
    </div>
  );
  keyRef.current = (e) => {
    if (!cur || fix || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, select')) return;
    if (e.key === 'w' || e.key === 'W' || e.key === ' ') {
      e.preventDefault();
      setOpen((o) => !o);
      return;
    }
    // Enter＝1つ進む（答えを出す →「できた」）、Backspace・Delete＝1つ戻る（答えを隠す）。和文英訳・地理・古文のカードと同じ（2026-12-17 見た目の統一）
    if (e.key === 'Enter' && !e.isComposing) {
      if (t.closest('a, button')) return;
      e.preventDefault();
      if (e.repeat) return;
      if (!open) setOpen(true);
      else {
        const t2 = Date.now();
        report(putCard(uid, cur[0], { ...cur[1], s: nextState(cur[1], Rating.Good, t2, exam) }));
        setNow(t2);
      }
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      if (!open) return;
      e.preventDefault();
      if (!e.repeat) setOpen(false);
      return;
    }
    const g = open ? gradeOfKey(e.key) : undefined;
    if (g) {
      const t2 = Date.now();
      report(putCard(uid, cur[0], { ...cur[1], s: nextState(cur[1], g.rating, t2, exam) }));
      setNow(t2);
    }
  };
  if (!cur)
    return (
      <div className="stack">
        {limBar}
        <div className="panel stack">
          <p style={{ margin: 0 }}>{total ? (today.held ? '今日の復習は上限に届きました。' : '今出すカードはありません。') : 'まだカードがありません。'}</p>
          {today.held > 0 && (
            <p className="small" style={{ margin: 0 }}>
              残りの復習{today.held}枚は明日以降に回します。「上限設定」で復習/日の数字を増やすか空欄にすると、今日のうちに進められます。
            </p>
          )}
          {today.newLeft > 0 && (
            <p className="small" style={{ margin: 0 }}>
              未学習があと{today.newLeft}枚あります。「上限設定」で新規/日の数字を増やすか空欄にすると、今日のうちに進められます。
            </p>
          )}
          {nDraft > 0 ? (
            <p className="small" style={{ margin: 0 }}>
              確かめていない下書きが{nDraft}件あります。<a href="#/machigai/drafts">下書きを見る</a>
            </p>
          ) : nWait > 0 ? (
            <p className="small muted" style={{ margin: 0 }}>
              下書きを作っているものが{nWait}件あります（毎朝できます）。
            </p>
          ) : (
            <p className="small muted" style={{ margin: 0 }}>
              共通テスト過去問演習で答え合わせをしたあと、判断の根拠に×を付けると「カードにする」が出ます。押すと、翌朝までに下書きができます。
            </p>
          )}
        </div>
      </div>
    );

  const [id, c] = cur;
  const grade = (g: Grade) => {
    const t = Date.now();
    report(putCard(uid, id, { ...c, s: nextState(c, g, t, exam) }));
    setNow(t);
  };
  const preview = (g: Grade) => formatDue(nextState(c, g, Date.now(), exam).due, Date.now());

  return (
    <div className="stack">
      {limBar}
      {/* カードを押して答えを出す・隠す（和文英訳・地理・古文のカードと同じ。キーは W） */}
      <div
        className="panel mc-card"
        role="button"
        tabIndex={0}
        aria-label={open ? '答えを隠す' : '答えを見る'}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a')) return;
          setOpen(!open);
        }}
      >
        <Rich className="mc-q" text={c.q} />
        {open && (
          <>
            <hr />
            <p className="mc-lab2">答え</p>
            <Rich className="mc-a" text={c.a} />
            {c.n && <Rich className="mc-note" text={c.n} />}
            <SrcLine src={c.src} />
          </>
        )}
        <p className="tap-hint">{open ? '自分の答えと比べて、下で評価' : '頭の中で答えてから、タップして答えを表示'}</p>
      </div>
      {open && (
        <>
          <div className="grades">
            {GRADES.map((g) => (
              <button key={g.rating} type="button" className={'grade ' + g.tone} onClick={() => grade(g.rating)}>
                <b>{g.label}</b>
                <span>{preview(g.rating)}</span>
                <kbd className="kb">{g.letter}</kbd>
              </button>
            ))}
          </div>
          <p className="mc-badrow">
            <button type="button" className="mc-bad" onClick={() => setFix(true)}>
              このカードは変
            </button>
          </p>
        </>
      )}
      {fix && <FixDialog uid={uid} id={id} c={c} onClose={() => setFix(false)} />}
    </div>
  );
}

const WHY = ['答えが1つに決まらない', '表と裏が噛み合わない', '元の問題・解説と食い違う', '長すぎる・2つ以上のことを聞いている', '問題を見ないと答えられない'];

/** 「変」：理由を選んで、直した下書きを頼む */
function FixDialog({ uid, id, c, onClose }: { uid: string; id: string; c: Card; onClose: () => void }) {
  const [why, setWhy] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // Esc で閉じる（ほかのページの窓と同じ）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const send = async () => {
    const w = [...why, text.trim()].filter(Boolean).join('／');
    if (!w) return setMsg('どこが変かを選ぶか、書いてください');
    setBusy(true);
    try {
      await requestFix(uid, id, c, w);
      onClose();
    } catch (e) {
      setMsg(
        (e as { code?: string }).code === 'permission-denied'
          ? '送れませんでした（受け付けの準備がまだです。docs/MACHIGAI.md）'
          : '送れませんでした。電波のよい所でもう一度押してください',
      );
      setBusy(false);
    }
  };
  return (
    <div className="mc-modal" role="dialog" aria-modal="true" aria-label="このカードは変" onClick={onClose}>
      <div className="panel stack" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ margin: 0 }}>このカードは変</h2>
        <p className="small muted" style={{ margin: 0 }}>
          翌朝までに直した下書きを作ります（それまでこのカードは出しません）。
        </p>
        <div className="mc-why">
          {WHY.map((w) => (
            <label key={w}>
              <input
                type="checkbox"
                checked={why.includes(w)}
                onChange={(e) => setWhy(e.target.checked ? [...why, w] : why.filter((x) => x !== w))}
              />
              {w}
            </label>
          ))}
        </div>
        <textarea rows={3} maxLength={200} placeholder="ほかに気づいたこと（なくてもよい）" value={text} onChange={(e) => setText(e.target.value)} />
        <p className="small" style={{ margin: 0 }}>
          送るのはカードの表・裏と理由だけです（名前は送りません）。
        </p>
        {msg && <p className="small mc-err">{msg}</p>}
        <div className="row">
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            やめる
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={send}>
            直してもらう
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 下書き ---------- */
function DraftsView({ uid, doc, dr, drErr }: { uid: string; doc: MDoc; dr: Drafts | null; drErr: string }) {
  const wait = waiting(doc);
  if (drErr) return <div className="notice error">下書きを読み込めませんでした：{drErr}</div>;
  if (!dr) return <div className="spinner" aria-label="読み込み中" />;
  if (!wait.length)
    return (
      <p className="muted">
        確かめる下書きはありません。共通テスト過去問演習で、×を付けた判断の根拠の「カードにする」を押すと、翌朝までにここに下書きが届きます。
      </p>
    );
  const ready = wait.filter(([id]) => dr.drafts[id]);
  const pend = wait.filter(([id]) => !dr.drafts[id]);
  return (
    <div className="stack">
      {ready.map(([id, r]) => (
        <DraftBox key={id} uid={uid} doc={doc} id={id} r={r} dft={dr.drafts[id]} />
      ))}
      {pend.length > 0 && (
        <section className="stack">
          <h2 className="mc-h2">作っているもの（{pend.length}件・毎朝できます）</h2>
          {pend.map(([id, r]) => (
            <div key={id} className="panel mc-wait">
              <div className="row">
                <SrcLine src={r} />
                <span className="spacer" />
                <button type="button" className="btn small" onClick={() => report(cancel(uid, doc, id, r))}>
                  取り消す
                </button>
              </div>
              <p className="small" style={{ margin: 0 }}>
                {r.kind === 'bad' ? '直してもらうカード：' + (doc.cards[r.card ?? '']?.q ?? '') : r.t}
              </p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

/** 依頼を取り消す（「変」の依頼なら、カードの印も外してまた出す） */
function cancel(uid: string, doc: MDoc, id: string, r: Req) {
  const part: Record<string, unknown> = { reqs: { [id]: { st: 'drop' } } };
  if (r.kind === 'bad' && r.card && doc.cards[r.card]) part.cards = { [r.card]: { bad: del() } };
  return patch(uid, part);
}

function DraftBox({ uid, doc, id, r, dft }: { uid: string; doc: MDoc; id: string; r: Req; dft: Draft }) {
  const old = r.kind === 'bad' && r.card ? doc.cards[r.card] : undefined;
  const finish = (part: Record<string, unknown>, pick: Record<string, 'add' | 'no'>) => {
    const done = allPicked({ ...r, pick: { ...r.pick, ...pick } }, dft);
    (part.reqs as Record<string, unknown>)[id] = { pick, ...(done ? { st: 'done' } : {}) };
    return part;
  };
  const add = (i: number, c: DraftCard) => {
    const part: Record<string, unknown> = { reqs: {} };
    const card = { q: c.q.trim(), a: c.a.trim(), ...(c.n?.trim() ? { n: c.n.trim() } : {}) };
    if (old && r.card) {
      // 「変」から直したもの：同じカードを書き換える（学習の記録はそのまま）。2枚目からは新しいカードにする
      const replaced = Object.values(r.pick ?? {}).includes('add');
      if (!replaced) part.cards = { [r.card]: { ...card, n: card.n ?? del(), bad: del() } };
      else part.cards = { [newId()]: { ...card, src: old.src, at: Date.now() } };
    } else {
      part.cards = { [newId()]: { ...card, src: { qid: r.qid, g: r.g, ref: r.ref, t: r.t, ...(r.h ? { h: r.h } : {}) }, at: Date.now() } };
    }
    report(patch(uid, finish(part, { [String(i)]: 'add' })));
  };
  const skip = (i: number) => {
    const part: Record<string, unknown> = { reqs: {} };
    const pick = { ...r.pick, [String(i)]: 'no' as const };
    // 「変」の直しを全部使わなかったら、元のカードをまた出す
    if (old && r.card && allPicked({ ...r, pick }, dft) && !Object.values(pick).includes('add')) part.cards = { [r.card]: { bad: del() } };
    report(patch(uid, finish(part, { [String(i)]: 'no' })));
  };
  const none = () => {
    const part: Record<string, unknown> = { reqs: { [id]: { st: 'done' } } };
    if (old && r.card) part.cards = { [r.card]: { bad: del() } };
    report(patch(uid, part));
  };

  return (
    <section className="panel stack mc-draft">
      <div className="row">
        <SrcLine src={r} />
        <span className="spacer" />
        <span className="small muted">{dft.at} に作成</span>
      </div>
      <div className="mc-from">
        <span className="small muted">{r.kind === 'bad' ? '変だったカード' : '×を付けた根拠'}</span>
        {old ? (
          <p>
            表：{old.q}
            <br />
            裏：{old.a}
            <br />
            <span className="small">理由：{r.why}</span>
          </p>
        ) : (
          <p>{r.t}</p>
        )}
        {dft.p && <p className="small muted">{dft.p}</p>}
      </div>
      {dft.cards.length === 0 ? (
        <>
          <p className="small" style={{ margin: 0 }}>
            カードにしませんでした：{dft.why || '理由なし'}
          </p>
          <div className="row">
            <span className="spacer" />
            <button type="button" className="btn small" onClick={none}>
              わかった
            </button>
          </div>
        </>
      ) : (
        dft.cards.map((c, i) => <DraftCardEdit key={i} c={c} pick={r.pick?.[String(i)]} onAdd={(x) => add(i, x)} onSkip={() => skip(i)} />)
      )}
      {dft.chk && (
        <details className="small">
          <summary>作るときに確かめたこと</summary>
          <p style={{ whiteSpace: 'pre-wrap' }}>{dft.chk}</p>
        </details>
      )}
    </section>
  );
}

function DraftCardEdit({
  c,
  pick,
  onAdd,
  onSkip,
}: {
  c: DraftCard;
  pick?: 'add' | 'no';
  onAdd: (c: DraftCard) => void;
  onSkip: () => void;
}) {
  const [q, setQ] = useState(c.q);
  const [a, setA] = useState(c.a);
  const [n, setN] = useState(c.n ?? '');
  const [edit, setEdit] = useState(false);
  if (pick) return <p className="small muted mc-picked">{pick === 'add' ? '追加しました' : '使いませんでした'}：{c.q}</p>;
  return (
    <div className="mc-dc">
      {edit ? (
        <div className="stack">
          <label className="mc-field">
            <span>表</span>
            <textarea rows={2} value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <label className="mc-field">
            <span>裏</span>
            <textarea rows={2} value={a} onChange={(e) => setA(e.target.value)} />
          </label>
          <label className="mc-field">
            <span>補足</span>
            <textarea rows={2} value={n} onChange={(e) => setN(e.target.value)} />
          </label>
        </div>
      ) : (
        <div className="mc-face">
          <div>
            <span className="mc-lab">表</span>
            <Rich text={q} />
          </div>
          <div>
            <span className="mc-lab">裏</span>
            <Rich text={a} />
          </div>
          {n && (
            <div className="small muted">
              <span className="mc-lab">補足</span>
              <Rich text={n} />
            </div>
          )}
        </div>
      )}
      <div className="row">
        <span className="spacer" />
        <button type="button" className="btn small" onClick={onSkip}>
          使わない
        </button>
        {!edit && (
          <button type="button" className="btn small" onClick={() => setEdit(true)}>
            直す
          </button>
        )}
        <button type="button" className="btn small primary" disabled={!q.trim() || !a.trim()} onClick={() => onAdd({ q, a, n })}>
          {edit ? '直して追加' : '追加'}
        </button>
      </div>
    </div>
  );
}

/* ---------- 一覧 ---------- */
function ListView({ uid, doc }: { uid: string; doc: MDoc }) {
  const list = Object.entries(doc.cards).sort((a, b) => b[1].at - a[1].at);
  const [editing, setEditing] = useState<string | null>(null);
  if (!list.length) return <p className="muted">まだカードがありません。</p>;
  const now = Date.now();
  return (
    <div className="stack">
      <p className="small muted" style={{ margin: 0 }}>
        {list.length}枚
      </p>
      {list.map(([id, c]) =>
        editing === id ? (
          <EditCard key={id} c={c} onCancel={() => setEditing(null)} onSave={(x) => (report(putCard(uid, id, { ...c, ...x })), setEditing(null))} />
        ) : (
          <div key={id} className="panel mc-li">
            <div className="mc-face">
              <Rich text={c.q} />
              <Rich className="mc-a" text={c.a} />
            </div>
            <div className="row small">
              <SrcLine src={c.src} />
              <span className="spacer" />
              <span className="muted">{c.bad ? '直してもらっています' : c.s ? '次 ' + formatDue(c.s.due, now) : '未学習'}</span>
            </div>
            <div className="row">
              <span className="spacer" />
              <button type="button" className="btn small" onClick={() => setEditing(id)}>
                直す
              </button>
              <DeleteButton onDelete={() => report(patch(uid, { cards: { [id]: del() } }))} />
            </div>
          </div>
        ),
      )}
    </div>
  );
}

function EditCard({ c, onSave, onCancel }: { c: Card; onSave: (x: Pick<Card, 'q' | 'a' | 'n'>) => void; onCancel: () => void }) {
  const [q, setQ] = useState(c.q);
  const [a, setA] = useState(c.a);
  const [n, setN] = useState(c.n ?? '');
  return (
    <div className="panel stack">
      <label className="mc-field">
        <span>表</span>
        <textarea rows={2} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <label className="mc-field">
        <span>裏</span>
        <textarea rows={2} value={a} onChange={(e) => setA(e.target.value)} />
      </label>
      <label className="mc-field">
        <span>補足</span>
        <textarea rows={2} value={n} onChange={(e) => setN(e.target.value)} />
      </label>
      <div className="row">
        <span className="spacer" />
        <button type="button" className="btn small" onClick={onCancel}>
          やめる
        </button>
        <button type="button" className="btn small primary" disabled={!q.trim() || !a.trim()} onClick={() => onSave({ q: q.trim(), a: a.trim(), n: n.trim() })}>
          保存
        </button>
      </div>
    </div>
  );
}
