import { collection, collectionGroup, deleteDoc, deleteField, doc, documentId, getDoc, getDocs, onSnapshot, query, setDoc, where, writeBatch } from 'firebase/firestore';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { decodeText, downloadCsv, parseDelimited } from '../lib/csv';
import { lastAt, todayCounts, whenLabel, type Activity } from '../lib/activity';
import { addDays, dayKey } from '../lib/dates';
import { db } from '../lib/firebase';
import {
  exportRows,
  planImport,
  readRows,
  TEMPLATE_ROWS,
  validateRows,
  type Field,
  type ImportRow,
  type Issue,
} from '../lib/importer';
import { commitPlan } from '../lib/commit';
import { useData } from '../lib/store';
import { offerLeft, useOfferStats } from '../lib/claudeUsage';
import { AdminEdit } from './AdminEdit';
import { OldCardsPanel } from './AdminOld';
import { UserDetail } from './AdminUser';
import { newInviteCode } from '../lib/invite';
import { startSpectate } from '../lib/spectate';
import { groupMembers, planMerge, planSplit, selectionActions, type PersonPlan } from '../lib/people';
import type { MemberDoc, Role, UserDoc } from '../lib/types';

export function Admin({ tab }: { tab: string }) {
  const d = useData();
  if (!d.isAdmin) return <div className="notice error">管理者だけが使える画面です。</div>;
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
      {cur === 'members' ? <Members /> : cur === 'progress' ? (
        <>
          <ClaudeUsage />
          <Progress />
        </>
      ) : (
        <OldCards />
      )}
    </div>
  );
}

/** 旧暗記カード：片付け（バックアップ・消す・戻す）と、カードが残っているあいだは前の取り込み・編集 */
function OldCards() {
  const d = useData();
  const has = (d.catalog?.total ?? 0) > 0 || d.cards.length > 0;
  return (
    <div className="stack">
      <OldCardsPanel />
      {has && (
        <details className="panel">
          <summary>
            <b>旧暗記カードの取り込み・編集</b>
          </summary>
          <div className="stack" style={{ marginTop: 12 }}>
            <Cards />
            <AdminEdit />
          </div>
        </details>
      )}
    </div>
  );
}

const FIELD_LABEL: Record<Field, string> = {
  id: 'ID',
  subject: '科目',
  unit: 'セット',
  section: '区分',
  front: '表',
  back: '裏',
  note: '解説',
  tags: 'タグ',
};

function Cards() {
  const d = useData();
  const [fileName, setFileName] = useState('');
  const [table, setTable] = useState<string[][] | null>(null);
  const [defaults, setDefaults] = useState({ subject: '', unit: '' });
  const [deleteMissing, setDeleteMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const existing = useMemo(() => {
    const m = new Map<string, { card: (typeof d.cards)[number]; subjectName: string }>();
    for (const c of d.cards) m.set(c.id, { card: c, subjectName: d.subjectName(c.s) });
    return m;
  }, [d]);

  const parsed = useMemo(() => (table ? readRows(table, defaults) : null), [table, defaults]);
  const issues: Issue[] = useMemo(
    () => (parsed && parsed.missingColumns.length === 0 ? validateRows(parsed.rows, existing) : []),
    [parsed, existing],
  );
  const errors = issues.filter((i) => i.level === 'error');
  const warns = issues.filter((i) => i.level === 'warn');
  const plan = useMemo(
    () =>
      parsed && parsed.missingColumns.length === 0 && errors.length === 0
        ? planImport(parsed.rows, d.catalog, d.chunks, { deleteMissing })
        : null,
    [parsed, errors.length, d.catalog, d.chunks, deleteMissing],
  );

  const onFile = async (file: File | undefined) => {
    setResult(null);
    if (!file) return;
    setFileName(file.name);
    setTable(parseDelimited(decodeText(await file.arrayBuffer())));
  };

  const doImport = async () => {
    if (!plan) return;
    if (plan.deleted > 0 && !confirm(`${plan.deleted}枚のカードを削除します。よろしいですか？`)) return;
    setBusy(true);
    try {
      await commitPlan(plan);
      setResult({
        kind: 'ok',
        text: `取り込みました（追加 ${plan.added}枚・更新 ${plan.updated}枚・変更なし ${plan.unchanged}枚${plan.deleted ? `・削除 ${plan.deleted}枚` : ''}）`,
      });
      setTable(null);
      setFileName('');
    } catch (e) {
      setResult({ kind: 'error', text: `取り込みに失敗しました：${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  };

  const needDefaults = parsed && (parsed.columns.subject === undefined || parsed.columns.unit === undefined);

  return (
    <div className="stack">
      <section className="panel">
        <h2>登録済みのカード</h2>
        {d.catalog && d.catalog.subjects.length > 0 ? (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>科目</th>
                  <th className="num">セット数</th>
                  <th className="num">カード数</th>
                </tr>
              </thead>
              <tbody>
                {d.catalog.subjects.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="num">{s.units.length}</td>
                    <td className="num">{s.count}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <b>合計</b>
                  </td>
                  <td />
                  <td className="num">
                    <b>{d.catalog.total}</b>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            まだありません。下からCSVファイルを取り込んでください。
          </p>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button
            className="btn small"
            disabled={d.cards.length === 0}
            onClick={() => downloadCsv(`cards-${dayKey(Date.now())}.csv`, exportRows(d.catalog, d.cards))}
          >
            登録済みカードをCSVで書き出す
          </button>
          <button className="btn small" onClick={() => downloadCsv('cards-template.csv', TEMPLATE_ROWS)}>
            記入用のひな形をダウンロード
          </button>
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          カードを直すときは、書き出したCSVを編集して取り込み直してください。ID列が同じカードは上書きされ、学習記録も引き継がれます。
        </p>
      </section>

      <section className="panel stack">
        <h2 style={{ margin: 0 }}>CSVを取り込む</h2>
        <p className="small muted" style={{ margin: 0 }}>
          1行目に見出し（ID・科目・セット・区分・表・裏・解説・タグ）を入れてください。表と裏は必須です。区分を入れると、セットを開いたときにその区分で絞り込めます。数式は <code>$x^2$</code>、化学式は{' '}
          <code>{'\\ce{H2O}'}</code> のように書けます。Excelで保存したCSV（Shift_JIS・UTF-8のどちらも可）やタブ区切りのファイルも読めます。
        </p>
        <div>
          <label className="btn file-pick">
            CSVファイルを選ぶ
            <input
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                // 同じファイルを直して選び直したときも読み込めるようにする
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {parsed && (
          <>
            <div className="small">
              <b>{fileName}</b>：{parsed.rows.length}行を読み込みました。
              認識した列：
              {(Object.keys(parsed.columns) as Field[]).map((f) => FIELD_LABEL[f]).join('・') || 'なし'}
            </div>
            {needDefaults && (
              <div className="row">
                {parsed.columns.subject === undefined && (
                  <label className="field" style={{ flex: 1, minWidth: 140 }}>
                    科目名（科目の列がないため）
                    <input type="text" value={defaults.subject} onChange={(e) => setDefaults({ ...defaults, subject: e.target.value })} />
                  </label>
                )}
                {parsed.columns.unit === undefined && (
                  <label className="field" style={{ flex: 1, minWidth: 140 }}>
                    セット名（セットの列がないため。空欄なら「全般」）
                    <input type="text" value={defaults.unit} onChange={(e) => setDefaults({ ...defaults, unit: e.target.value })} />
                  </label>
                )}
              </div>
            )}
            {parsed.missingColumns.length > 0 && (
              <div className="notice error">
                {parsed.missingColumns.map((f) => FIELD_LABEL[f]).join('・')}
                {parsed.missingColumns.includes('subject') && parsed.missingColumns.length === 1
                  ? 'の名前を入力してください。'
                  : 'の列が見つかりません。1行目の見出しを確認してください。'}
              </div>
            )}
            {parsed.missingColumns.length === 0 && (
              <>
                <IssueList issues={issues} rows={parsed.rows} />
                {errors.length === 0 && plan && (
                  <div className="notice info">
                    取り込むと：追加 <b>{plan.added}</b>枚・更新 <b>{plan.updated}</b>枚・変更なし {plan.unchanged}枚
                    {deleteMissing && (
                      <>
                        ・削除 <b>{plan.deleted}</b>枚
                      </>
                    )}
                    {warns.length > 0 && '（要確認の項目はそのまま取り込めますが、内容を確認してください）'}
                  </div>
                )}
                <label className="check">
                  <input type="checkbox" checked={deleteMissing} onChange={(e) => setDeleteMissing(e.target.checked)} />
                  <span>このファイルにない登録済みカードを削除する（書き出したCSVを編集して取り込み直すとき用）</span>
                </label>
                <div>
                  <button className="btn primary" disabled={busy || !plan || errors.length > 0} onClick={doImport}>
                    {busy ? '取り込み中…' : '取り込む'}
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {result && <div className={`notice ${result.kind}`}>{result.text}</div>}
      </section>
    </div>
  );
}

function IssueList({ issues, rows }: { issues: Issue[]; rows: ImportRow[] }) {
  if (rows.length === 0) return <div className="notice error">データの行がありません。</div>;
  if (issues.length === 0) return <div className="notice ok">点検の結果、問題は見つかりませんでした。</div>;
  const errors = issues.filter((i) => i.level === 'error').length;
  const kinds = new Map<string, number>();
  for (const i of issues) kinds.set(i.kind, (kinds.get(i.kind) ?? 0) + 1);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className={`notice ${errors ? 'error' : 'warn'}`}>
        {errors > 0 ? `修正が必要な項目が${errors}件あります。直してから取り込んでください。` : '確認したほうがよい項目があります。'}
        （{[...kinds].map(([k, n]) => `${k} ${n}件`).join('・')}）
      </div>
      <ul className="issue-list">
        {issues.slice(0, 300).map((i, idx) => (
          <li key={idx}>
            <span className={`tag ${i.level}`}>{i.level === 'error' ? '要修正' : '要確認'}</span>
            {i.lines.length > 0 && <span className="muted">{i.lines.slice(0, 8).join('・')}行目：</span>}
            {i.message}
          </li>
        ))}
        {issues.length > 300 && <li className="muted">ほか{issues.length - 300}件</li>}
      </ul>
    </div>
  );
}

function Members() {
  const d = useData();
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
                        {key === d.email ? (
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
                    <b style={{ fontSize: 18, letterSpacing: '0.06em' }}>{code}</b>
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
          招待コードを作る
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
      <h2 style={{ margin: 0 }}>Claudeの案（毎朝の自動）</h2>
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
 *  どれも users/{uid}/** の読み取り（管理者は読める）：home/seen（ホームを開いた時刻）・today/{学習日}（今日やること）・
 *  kakomon_home/sum（共通テスト過去問演習の最後の記録）・home/offer（毎朝の案を受け取るか）。
 *  共通テスト過去問演習だけを使い users/{uid} の文書がない人もいるので、kakomon_home はコレクショングループでも読む
 *  （firestore.rules の /{path=**}/kakomon_home。管理者だけ）。名前がわからない人は「名前のわからない利用者」と出す */
type ProgressRow = Activity & {
  uid: string;
  email: string;
  label: string;
  todayItems: number;
  /** 毎朝の Claude が今日の分として届けた案の数（users/{uid}/inbox/{合言葉}。本人が「決める」まではリストに入らないので別に数える） */
  offerItems: number;
  listDays: number;
  offer: boolean | null;
};

async function readProgress(uid: string, today: string): Promise<Omit<ProgressRow, 'uid' | 'email' | 'label'>> {
  const from = addDays(today, -6);
  const [seen, offer, ky, days] = await Promise.all([
    getDoc(doc(db, 'users', uid, 'home', 'seen')).catch(() => null),
    getDoc(doc(db, 'users', uid, 'home', 'offer')).catch(() => null),
    getDoc(doc(db, 'users', uid, 'kakomon_home', 'sum')).catch(() => null),
    getDocs(query(collection(db, 'users', uid, 'today'), where(documentId(), '>=', from), where(documentId(), '<=', today))).catch(() => null),
  ]);
  const at = seen?.data()?.at;
  const kat = ky?.data()?.at;
  const code = offer?.exists() ? offer.data().code : undefined;
  let offerItems = 0;
  if (typeof code === 'string' && code) {
    const box = await getDoc(doc(db, 'users', uid, 'inbox', code)).catch(() => null);
    const b = box?.exists() ? box.data() : null;
    if (b && b.day === today && Array.isArray(b.items)) offerItems = b.items.length;
  }
  let todayItems = 0;
  let listDays = 0;
  days?.forEach((x) => {
    const items = x.data().items;
    const n = Array.isArray(items) ? items.length : 0;
    if (n > 0) listDays++;
    if (x.id === today) todayItems = n;
  });
  return {
    homeAt: typeof at === 'number' ? at : 0,
    kyotsuAt: typeof kat === 'number' ? kat : 0,
    todayItems,
    offerItems,
    listDays,
    offer: offer?.exists() ? offer.data().auto !== false : null,
  };
}

/** 共通テスト過去問演習の記録がある人の uid（users/{uid} の文書がない人も含む）。ルールが古くて読めなければ空 */
async function kyotsuUids(): Promise<string[]> {
  try {
    const q = await getDocs(collectionGroup(db, 'kakomon_home'));
    const out = new Set<string>();
    q.forEach((x) => {
      const user = x.ref.parent.parent;
      if (x.id === 'sum' && user && user.parent.id === 'users') out.add(user.id);
    });
    return [...out];
  } catch {
    return [];
  }
}

function Progress() {
  const d = useData();
  const [rows, setRows] = useState<ProgressRow[] | null>(null);
  const [members, setMembers] = useState<Record<string, MemberDoc>>({});
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const today = dayKey(Date.now());
      const [u, m, ky] = await Promise.all([getDocs(collection(db, 'users')), getDocs(collection(db, 'members')), kyotsuUids()]);
      const mm: Record<string, MemberDoc> = {};
      m.forEach((x) => (mm[x.id] = x.data() as MemberDoc));
      const known = new Map(u.docs.map((x) => [x.id, x.data() as UserDoc]));
      const uids = [...new Set([...known.keys(), ...ky])];
      const list = await Promise.all(
        uids.map(async (uid) => {
          const data = known.get(uid) ?? ({} as UserDoc);
          const email = (data.email ?? '').toLowerCase();
          const label = mm[email]?.name || data.name || email || `名前のわからない利用者（${uid.slice(0, 6)}）`;
          return { uid, email, label, ...(await readProgress(uid, today)) };
        }),
      );
      setMembers(mm);
      setRows(list.sort((a, b) => lastAt(b) - lastAt(a) || a.label.localeCompare(b.label, 'ja')));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const now = Date.now();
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
            今日使った人 <b>{c.any}</b>人（ホーム {c.home}人・共通テスト過去問演習 {c.kyotsu}人、うち共通テスト過去問演習だけ {c.kyotsuOnly}人）
          </div>
        )}
        {!rows ? (
          <p className="muted">読み込み中…</p>
        ) : active.length === 0 ? (
          <p className="muted">まだだれも開いていません。</p>
        ) : (
          active.map((r) => (
            <div className="user-card" key={r.uid}>
              <div className="row">
                <button className="link-btn" aria-expanded={open === r.uid} onClick={() => setOpen(open === r.uid ? null : r.uid)}>
                  <b>{r.label}</b> <span className="small muted">{open === r.uid ? '▲ 閉じる' : '▼ 詳しく'}</span>
                </button>
                {r.email && r.label !== r.email && <span className="small muted">{r.email}</span>}
                <span className="spacer" />
                {r.uid !== d.uid && (
                  <button
                    className="btn small"
                    title="この人の画面を、その人と同じように開いて見ます（見るだけ。何も保存されません）"
                    onClick={() => startSpectate({ uid: r.uid, name: r.label, email: r.email }, d.uid)}
                  >
                    画面を見る
                  </button>
                )}
              </div>
              <div className="user-stats">
                <span>
                  ホームを開いた <b>{whenLabel(r.homeAt, now)}</b>
                </span>
                <span>
                  共通テスト過去問演習 <b>{whenLabel(r.kyotsuAt, now)}</b>
                </span>
                <span>
                  今日やること（決めたもの） <b>{r.todayItems}</b>件
                </span>
                <span>
                  今日のClaudeの案 <b>{r.offerItems}</b>件
                </span>
                <span>
                  直近7日でリストを作った日 <b>{r.listDays}</b>日
                </span>
                <span>
                  毎朝の案 <b>{r.offer === false ? '受け取らない' : '受け取る'}</b>
                </span>
              </div>
              {open === r.uid && <UserDetail uid={r.uid} today={dayKey(now)} />}
            </div>
          ))
        )}
        {/* 説明は短く、欄の意味はたたむ（2026-12-21 説明文の点検） */}
        <p className="small muted" style={{ marginBottom: 0 }}>
          「画面を見る」でその人の画面を見られます（保存されません）。1日の区切りは朝4時。
        </p>
        <details className="small muted">
          <summary>欄の意味</summary>
          <ul style={{ margin: '6px 0 0', paddingLeft: '1.2em' }}>
            <li>ホームを開いた：その日はじめて勉強ホームを開いた時刻（2026年12月12日から）</li>
            <li>共通テスト過去問演習：最後に開いたか解いた時刻</li>
            <li>今日やること（決めたもの）：本人がリストに入れた数（毎朝の案は「決める」まで入らない）</li>
          </ul>
        </details>
        {rows && notYet.length > 0 && (
          <p className="small muted" style={{ marginBottom: 0 }}>
            どちらの記録もない利用者：{notYet.map((e) => members[e]?.name || e).join('、')}
          </p>
        )}
      </section>
    </div>
  );
}
