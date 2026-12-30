import 'katex/dist/katex.min.css';
import { useMemo, useState } from 'react';
import { decodeText, downloadCsv, parseDelimited } from '../lib/csv';
import { dayKey } from '../lib/dates';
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
import { errText } from '../lib/errText';
import { DataProvider, useData } from '../lib/store';
import type { AdminMe } from './Admin';
import { AdminEdit } from './AdminEdit';

/**
 * 管理 → 旧暗記カード の「旧暗記カードの取り込み・編集」（前は Admin.tsx の中。2026-12-22 に分けた）。
 * 暗記カード本体のデータ（cards/* 全部・catalog/main・自分の states）を読むので、開いたときだけ読み込む（src/pages/Admin.tsx の OldEditor）。
 * KaTeX（カードの数式の表示）もここでだけ読む
 */
export default function OldCardsEditor({ uid, email, name, member }: AdminMe) {
  return (
    <DataProvider uid={uid} email={email} displayName={name} member={member}>
      <Editor />
    </DataProvider>
  );
}

function Editor() {
  const d = useData();
  if (d.loadError) return <div className="notice error">データを読み込めませんでした：{d.loadError}</div>;
  if (!d.ready) return <p className="muted">読み込み中…</p>;
  return (
    <>
      <Cards />
      <AdminEdit />
    </>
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
      setResult({ kind: 'error', text: `取り込めませんでした：${errText(e)}` });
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
