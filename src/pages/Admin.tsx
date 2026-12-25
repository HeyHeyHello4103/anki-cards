import { collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { lastAt, todayCounts, whenLabel, type Activity } from '../lib/activity';
import { readProgressCache, writeProgressCache, type ProgressBase } from '../lib/adminProgressCache';
import { dayKey } from '../lib/dates';
import { db } from '../lib/firebase';
import { offerLeft, useOfferStats } from '../lib/claudeUsage';
import { OldCardsPanel } from './AdminOld';
import { UserDetail } from './AdminUser';
import { newInviteCode } from '../lib/invite';
import { startSpectate } from '../lib/spectate';
import { groupMembers, planMerge, planSplit, selectionActions, type PersonPlan } from '../lib/people';
import type { MemberDoc, Role, UserDoc } from '../lib/types';

/** 旧暗記カードの取り込み・編集（カードのデータと KaTeX を読む重い部分）は、開いたときに読み込む */
const OldCardsEditor = lazy(() => import('./AdminOldEdit'));

/** 管理を開いている人（App.tsx の Ready から。見るだけモードでは member が利用者になる） */
export type AdminMe = { uid: string; email: string; name: string; member: MemberDoc };

/**
 * 管理の画面（src/pages/AdminApp.tsx から）。暗記カード本体のデータ（src/lib/store.tsx の DataProvider）は読まない（2026-12-22）。
 * 前は DataProvider の中にあり、旧暗記カードを全部読み終わるまでどのタブも出なかった
 */
export function Admin({ tab, me }: { tab: string; me: AdminMe }) {
  if (me.member.role !== 'admin') return <div className="notice error">管理者だけが使える画面です。</div>;
  // 旧暗記カード本体（メニューから外したもの）の取り込み・編集・片付けは「旧暗記カード」にまとめる（2026-12-12）。
  // 前の #/admin（カード）・#/admin/edit は利用者・旧暗記カードに読み替える
  const cur = tab === 'progress' ? 'progress' : tab === 'old' || tab === 'edit' ? 'old' : 'members';
  const tabs = [
    ['members', '利用者', '#/admin/members'],
    ['progress', '学習状況', '#/admin/progress'],
    ['old', '旧暗記カード', '#/admin/old'],
  ];
  return (
    <div className="stack">
      <nav className="tabs">
        {tabs.map(([key, label, href]) => (
          <a key={key} href={href} aria-current={cur === key ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      {cur === 'members' ? <Members me={me} /> : cur === 'progress' ? (
        <>
          <ClaudeUsage />
          <Progress me={me} />
        </>
      ) : (
        <OldCardsPanel uid={me.uid} editor={<OldEditor me={me} />} />
      )}
    </div>
  );
}

/** 旧暗記カードの取り込み・編集（旧カードが残っているときだけ出る）。開いたときにはじめてカードのデータを読み、そのあとは閉じても残す */
function OldEditor({ me }: { me: AdminMe }) {
  const [opened, setOpened] = useState(false);
  return (
    <details className="panel" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>
        <b>旧暗記カードの取り込み・編集</b>
      </summary>
      {opened && (
        <div className="stack" style={{ marginTop: 12 }}>
          <Suspense fallback={<p className="muted">読み込み中…</p>}>
            <OldCardsEditor {...me} />
          </Suspense>
        </div>
      )}
    </details>
  );
}

function Members({ me }: { me: AdminMe }) {
  const [members, setMembers] = useState<Record<string, MemberDoc> | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(
    () =>
      onSnapshot(
        collection(db, 'members'),
        (q) => {
          const m: Record<string, MemberDoc> = {};
          q.forEach((x) => (m[x.id] = x.data() as MemberDoc));
          setMembers(m);
        },
        (e) => setMsg({ kind: 'error', text: e.message }),
      ),
    [],
  );

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const key = email.trim().toLowerCase();
    if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(key)) {
      setMsg({ kind: 'error', text: 'メールアドレスの形式が正しくありません' });
      return;
    }
    try {
      await setDoc(doc(db, 'members', key), { role, name: name.trim(), addedAt: Date.now() });
      setMsg({ kind: 'ok', text: `${key} を登録しました。このメールアドレスでログインすると使えるようになります。` });
      setEmail('');
      setName('');
      setRole('member');
    } catch (err) {
      setMsg({ kind: 'error', text: (err as Error).message });
    }
  };

  const remove = async (key: string) => {
    if (!confirm(`${key} の登録を解除します。この人はログインしても使えなくなります（学習記録は残ります）。よろしいですか？`)) return;
    await deleteDoc(doc(db, 'members', key)).catch((err: Error) => setListErr(err.message));
  };

  // 同じ人の別のアカウントをまとめる（✓を入れて「同じ人にまとめる」、外すときも✓から。src/lib/people.ts）
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [listErr, setListErr] = useState<string | null>(null);
  const all = members ?? {};
  const groups = groupMembers(all);
  const accounts = groups.reduce((n, g) => n + g.length, 0);
  const sel = picked.filter((e) => all[e]);
  const can = selectionActions(all, sel);
  const toggle = (e: string) => setPicked((p) => (p.includes(e) ? p.filter((x) => x !== e) : [...p, e]));
  const apply = async (plan: PersonPlan) => {
    setBusy(true);
    setListErr(null);
    try {
      const b = writeBatch(db);
      for (const [e, v] of Object.entries(plan)) b.update(doc(db, 'members', e), { person: v ?? deleteField() });
      await b.commit();
      setPicked([]);
    } catch (err) {
      setListErr((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <Invites />
      <form className="panel stack" onSubmit={add}>
        <h2 style={{ margin: 0 }}>利用者を追加</h2>
        <p className="small muted" style={{ margin: 0 }}>
          このメールアドレス（Googleならそのアドレス）でログインすると使えます。
        </p>
        <label className="field">
          メールアドレス
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <div className="row">
          <label className="field" style={{ flex: 2, minWidth: 160 }}>
            表示名（学習状況の一覧に出ます）
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field" style={{ flex: 1, minWidth: 120 }}>
            権限
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="member">利用者</option>
              <option value="admin">管理者</option>
            </select>
          </label>
        </div>
        <div>
          <button className="btn primary" type="submit">
            登録
          </button>
        </div>
        {msg && <div className={`notice ${msg.kind}`}>{msg.text}</div>}
      </form>

      <section className="panel">
        <h2>
          登録済みの利用者（{groups.length}人{groups.length !== accounts ? `・${accounts}アカウント` : ''}）
        </h2>
        {sel.length > 0 && (
          <div className="notice info row member-bar">
            <span>{sel.length}件選んでいます</span>
            <span className="spacer" />
            {/* まとめられるならまとめるだけを出す（まとまった組の1つとほかを選んだときは組ごとまとめる）。外すのは、まとまっているものだけを選んだとき */}
            {can.merge ? (
              <button className="btn small primary" onClick={() => apply(planMerge(all, sel))} disabled={busy}>
                同じ人にまとめる
              </button>
            ) : can.split ? (
              <button className="btn small" onClick={() => apply(planSplit(all, sel))} disabled={busy}>
                まとめを外す
              </button>
            ) : null}
          </div>
        )}
        {listErr && <div className="notice error">{listErr}</div>}
        <div className="table-wrap">
          <table className="data members">
            <tbody>
              {groups.flatMap((g) =>
                g.map((key, i) => {
                  const m = all[key];
                  const cls = [sel.includes(key) ? 'picked' : '', g.length > 1 ? 'same' : '', g.length > 1 && i < g.length - 1 ? 'joined' : '']
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <tr key={key} className={cls || undefined}>
                      <td>
                        <label className="check">
                          <input type="checkbox" checked={sel.includes(key)} onChange={() => toggle(key)} />
                          <span style={{ minWidth: 0 }}>
                            <span>{m.name || key}</span>
                            {m.role === 'admin' && <span className="tag plain member-role">管理者</span>}
                            {m.name && <span className="small muted member-mail">{key}</span>}
                          </span>
                        </label>
                      </td>
                      <td className="num">
                        {key === me.email ? (
                          <span className="small muted">あなた</span>
                        ) : (
                          <button className="btn small danger" onClick={() => remove(key)}>
                            解除
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/** 招待コード（invites/{コード}）。コードを知っている人は、ログインしたあと自分で利用者として登録できる */
function Invites() {
  const [codes, setCodes] = useState<{ code: string; createdAt: number }[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(
    () =>
      onSnapshot(
        collection(db, 'invites'),
        (q) => {
          const list = q.docs.map((x) => ({ code: x.id, createdAt: (x.data() as { createdAt?: number }).createdAt ?? 0 }));
          setCodes(list.sort((a, b) => a.createdAt - b.createdAt));
          setMsg(null);
        },
        (e) =>
          setMsg(
            (e as { code?: string }).code === 'permission-denied'
              ? '招待コードを使うには、Firebase のルールを新しいもの（firestore.rules）に更新してください'
              : e.message,
          ),
      ),
    [],
  );

  const create = () =>
    setDoc(doc(db, 'invites', newInviteCode()), { createdAt: Date.now() }).catch((e: Error) => setMsg(e.message));
  const remove = (code: string) => {
    if (!confirm(`招待コード ${code} を削除します。このコードではもう登録できなくなります（登録済みの人はそのまま使えます）。よろしいですか？`)) return;
    deleteDoc(doc(db, 'invites', code)).catch((e: Error) => setMsg(e.message));
  };

  return (
    <section className="panel stack">
      <h2 style={{ margin: 0 }}>招待コード</h2>
      <p className="small muted" style={{ margin: 0 }}>
        このコードで自分で登録できます（管理者にはなれません）。
      </p>
      {codes && codes.length > 0 && (
        <div className="table-wrap">
          <table className="data">
            <tbody>
              {codes.map(({ code, createdAt }) => (
                <tr key={code}>
                  <td>
                    <b style={{ fontSize: 17, letterSpacing: '0.06em' }}>{code}</b>
                  </td>
                  <td className="small muted">{createdAt ? new Date(createdAt).toLocaleDateString('ja-JP') + ' に作成' : ''}</td>
                  <td className="num">
                    <button className="btn small danger" onClick={() => remove(code)}>
                      削除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div>
        <button className="btn" onClick={create} disabled={codes === null}>
          招待コードを作成
        </button>
      </div>
      {msg && <div className="notice error">{msg}</div>}
    </section>
  );
}

/** 毎朝の「Claudeの案」をサーバー側で作ったときのトークンの数え（stats/claude-offer。docs/CLAUDE-OFFER.md） */
function ClaudeUsage() {
  const st = useOfferStats();
  if (st === undefined) return null;
  const { used, limit, left } = offerLeft(st);
  const last = st?.last;
  const why = last?.why === 'nolimit' ? '上限が決まっていないので止めました' : last?.why === 'nokey' ? '鍵がないので止めました' : last?.why === 'auth' ? '鍵が使えませんでした' : '';
  return (
    <section className="panel stack">
      <h2 style={{ margin: 0 }}>AI案（毎朝の自動）</h2>
      {!st ? (
        <p className="muted">まだ一度も動いていません（docs/CLAUDE-OFFER.md）。</p>
      ) : (
        <>
          <div>
            <strong style={{ fontSize: 22 }}>{left === null ? '—' : `残り ${left}%`}</strong>
            <div className="muted small">
              {st.mode === 'total' ? 'これまでの合計' : `${st.period ?? ''} の月`}：{used.toLocaleString('ja-JP')} / {limit ? limit.toLocaleString('ja-JP') : '上限なし'} トークン
              {st.calls ? `（${st.calls}回）` : ''}
            </div>
            {limit > 0 && (
              <div className="claude-usage-bar" role="img" aria-label={`残り ${left}%`}>
                <span style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
              </div>
            )}
          </div>
          {last && (
            <div className="muted small">
              最後に動いた日 {last.day}：作った {last.made ?? 0}人
              {last.failed ? `／うまくいかなかった ${last.failed}人` : ''}
              {last.stopped ? `／作らずに止めた ${last.stopped}人` : ''}
              {why ? `（${why}）` : ''}
              {st.at ? ` ・ ${new Date(st.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}
            </div>
          )}
          <div className="muted small">上限は GitHub の Variables（CLAUDE_TOKEN_LIMIT）で変えます。</div>
        </>
      )}
    </section>
  );
}

/** 利用者ごとの今の使い方（2026-12-12 に作り直し。前は旧暗記カードの回答だけを数えていた）。
 *  一覧に出すのは「ホームを開いた時刻」（users/{uid}/home/seen）と「共通テスト過去問演習の最後の時刻」（kakomon_home/sum）だけ。
 *  共通テスト過去問演習の時刻は、kakomon_home をコレクショングループでまとめて1回で読む（firestore.rules の /{path=**}/kakomon_home。管理者だけ）。
 *  これで users/{uid} の文書がない（共通テスト過去問演習だけを使った）人も出る。名前がわからない人は「名前のわからない利用者」と出す。
 *  ホームを開いた時刻は1人1回ずつ読み、読めた人から出す（2026-12-22。前は1人4〜5回読み、全員そろうまで何も出さなかった）。
 *  今日やることの数・毎朝の案などの細かい数は、名前を押したときに読む（src/pages/AdminUser.tsx） */
type Base = ProgressBase;
type ProgressRow = Base & Activity & { homeReady: boolean };

/** 共通テスト過去問演習の記録がある人（users/{uid} の文書がない人も含む）と、その最後の時刻。ルールが古くて読めなければ空 */
async function kyotsuTimes(): Promise<Map<string, number>> {
  try {
    const q = await getDocs(collectionGroup(db, 'kakomon_home'));
    const out = new Map<string, number>();
    q.forEach((x) => {
      const user = x.ref.parent.parent;
      if (x.id !== 'sum' || !user || user.parent.id !== 'users') return;
      const at = x.data().at;
      out.set(user.id, typeof at === 'number' ? at : 0);
    });
    return out;
  } catch {
    return new Map();
  }
}

/** その日はじめて勉強ホームを開いた時刻（users/{uid}/home/seen の at）。読めなければ 0 */
async function readHomeAt(uid: string): Promise<number> {
  const s = await getDoc(doc(db, 'users', uid, 'home', 'seen')).catch(() => null);
  const at = s?.data()?.at;
  return typeof at === 'number' ? at : 0;
}

function Progress({ me }: { me: AdminMe }) {
  /** このタブで前に読んだ一覧の控え。あればすぐ出して、裏で読み直す（見るだけモードの「やめる」で戻ったとき。2026-12-25。src/lib/adminProgressCache.ts） */
  const [saved] = useState(() => readProgressCache(me.uid));
  const [base, setBase] = useState<Base[] | null>(saved?.base ?? null);
  /** 読めた人のホームを開いた時刻（更新しても、読み直すまでは前の値を出す） */
  const [homeAt, setHomeAt] = useState<Record<string, number>>(saved?.homeAt ?? {});
  /** いまの読み込みで、まだホームを開いた時刻が届いていない人数 */
  const [pending, setPending] = useState(0);
  const [members, setMembers] = useState<Record<string, MemberDoc>>(saved?.members ?? {});
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  /** 読み込みの回の番号。「更新」で前の回の結果が後から届いても使わない（画面を離れたときも進める） */
  const runRef = useRef(0);

  const load = async () => {
    const run = ++runRef.current;
    setError(null);
    try {
      const [u, m, ky] = await Promise.all([getDocs(collection(db, 'users')), getDocs(collection(db, 'members')), kyotsuTimes()]);
      if (run !== runRef.current) return;
      const mm: Record<string, MemberDoc> = {};
      m.forEach((x) => (mm[x.id] = x.data() as MemberDoc));
      const known = new Map(u.docs.map((x) => [x.id, x.data() as UserDoc]));
      const uids = [...new Set([...known.keys(), ...ky.keys()])];
      const list: Base[] = uids.map((uid) => {
        const data = known.get(uid) ?? ({} as UserDoc);
        const email = (data.email ?? '').toLowerCase();
        const label = mm[email]?.name || data.name || email || `名前のわからない利用者（${uid.slice(0, 6)}）`;
        return { uid, email, label, kyotsuAt: ky.get(uid) ?? 0 };
      });
      setMembers(mm);
      setBase(list);
      setPending(list.length);
      // この回で届いたホームを開いた時刻。全員分そろったら控えに書く
      const got: Record<string, number> = {};
      for (const r of list) {
        void readHomeAt(r.uid).then((at) => {
          if (run !== runRef.current) return;
          setHomeAt((h) => ({ ...h, [r.uid]: at }));
          setPending((n) => n - 1);
          got[r.uid] = at;
          if (Object.keys(got).length === list.length) writeProgressCache({ by: me.uid, at: Date.now(), base: list, homeAt: got, members: mm });
        });
      }
    } catch (e) {
      if (run === runRef.current) setError((e as Error).message);
    }
  };
  useEffect(() => {
    void load();
    return () => {
      runRef.current++;
    };
  }, []);

  const rows: ProgressRow[] | null = useMemo(
    () =>
      base
        ? base
            .map((b) => ({ ...b, homeAt: homeAt[b.uid] ?? 0, homeReady: b.uid in homeAt }))
            .sort((a, b) => lastAt(b) - lastAt(a) || a.label.localeCompare(b.label, 'ja'))
        : null,
    [base, homeAt],
  );
  const now = Date.now();
  /** 一覧の全員のホームを開いた時刻がある（控えから出したときもそう）。読み直しの途中かは pending で見る */
  const shown = (rows ?? []).filter((r) => r.homeReady).length;
  const loading = !rows || shown < rows.length;
  const active = (rows ?? []).filter((r) => lastAt(r) > 0);
  const notYet = Object.keys(members).filter((e) => !active.some((r) => r.email === e));
  const c = todayCounts(active, now);

  return (
    <div className="stack">
      <section className="panel">
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>利用者ごとの学習状況</h2>
          <span className="spacer" />
          <button className="btn small" onClick={load}>
            更新
          </button>
        </div>
        {error && <div className="notice error">{error}</div>}
        {rows && (
          <div className="notice">
            {loading ? (
              <>
                読み込み中…（{shown}/{rows.length}人）
              </>
            ) : (
              <>
                今日使った人 <b>{c.any}</b>人（ホーム {c.home}人・共通テスト過去問演習 {c.kyotsu}人、うち共通テスト過去問演習だけ {c.kyotsuOnly}人）
                {pending > 0 && <span className="small muted">　読み直しています…</span>}
              </>
            )}
          </div>
        )}
        {!rows ? (
          <p className="muted">読み込み中…</p>
        ) : active.length === 0 ? (
          <p className="muted">{loading ? '読み込み中…' : 'まだだれも開いていません。'}</p>
        ) : (
          active.map((r) => (
            <div className="user-card" key={r.uid}>
              <div className="row">
                {/* 開け閉めのしるしは今日やることと同じ左の ▽（閉じているときは ▷。2026-12-17 見た目の統一） */}
                <button className="link-btn fold-btn" aria-expanded={open === r.uid} title={open === r.uid ? '閉じる' : '詳しく'} onClick={() => setOpen(open === r.uid ? null : r.uid)}>
                  <span className={'chev' + (open === r.uid ? '' : ' is-closed')} aria-hidden="true">
                    ▽
                  </span>
                  <b>{r.label}</b>
                </button>
                {r.email && r.label !== r.email && <span className="small muted">{r.email}</span>}
                <span className="spacer" />
                {r.uid !== me.uid && (
                  <button
                    className="btn small"
                    title="この人の画面を、その人と同じように開いて見ます（見るだけ。何も保存されません）"
                    onClick={() => startSpectate({ uid: r.uid, name: r.label, email: r.email }, me.uid)}
                  >
                    画面を見る
                  </button>
                )}
              </div>
              <div className="user-stats">
                <span>
                  ホームを開いた <b>{r.homeReady ? whenLabel(r.homeAt, now) : '…'}</b>
                </span>
                <span>
                  共通テスト過去問演習 <b>{whenLabel(r.kyotsuAt, now)}</b>
                </span>
              </div>
              {open === r.uid && <UserDetail uid={r.uid} today={dayKey(now)} />}
            </div>
          ))
        )}
        {/* 説明は短く、欄の意味はたたむ（2026-12-21 説明文の点検） */}
        <p className="small muted" style={{ marginBottom: 0 }}>
          名前を押すと、今日やることや毎朝のAI案の数も出ます。「画面を見る」でその人の画面を見られます（保存されません）。1日の区切りは朝4時。
        </p>
        <details className="small muted">
          <summary>欄の意味</summary>
          <ul style={{ margin: '6px 0 0', paddingLeft: '1.2em' }}>
            <li>ホームを開いた：その日はじめて勉強ホームを開いた時刻（2026年12月12日から）</li>
            <li>共通テスト過去問演習：最後に開いたか解いた時刻</li>
            <li>今日やること（決めたもの）：本人がリストに入れた数（毎朝のAI案は「決める」まで入らない）</li>
          </ul>
        </details>
        {rows && !loading && notYet.length > 0 && (
          <p className="small muted" style={{ marginBottom: 0 }}>
            どちらの記録もない利用者：{notYet.map((e) => members[e]?.name || e).join('、')}
          </p>
        )}
      </section>
    </div>
  );
}
