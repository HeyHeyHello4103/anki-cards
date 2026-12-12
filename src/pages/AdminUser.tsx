import { collection, doc, documentId, getDoc, getDocs, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { addDays } from '../lib/dates';
import { db } from '../lib/firebase';
import { readDay, readKyotsuSum } from '../today/logic';
import { readSet } from '../kakoset/store';
import { dayDetail, dayLabel, kakoDetail, kyotsuDetail, type DayDetail, type KakoDetail, type KyDetail } from '../lib/userDetail';
import { whenLabel } from '../lib/activity';

const DAYS = 14;

type Loaded = { days: DayDetail[]; ky: KyDetail; kyAt: number; kako: KakoDetail[] };

/** 利用者1人の詳しい中身（管理 → 学習状況で名前を押すと開く）。どれも users/{uid}/** の読み取りだけ（src/lib/userDetail.ts） */
export function UserDetail({ uid, today }: { uid: string; today: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const from = addDays(today, -(DAYS - 1));
      const [days, sum, sets] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'today'), where(documentId(), '>=', from), where(documentId(), '<=', today))).catch(() => null),
        getDoc(doc(db, 'users', uid, 'kakomon_home', 'sum')).catch(() => null),
        getDocs(collection(db, 'users', uid, 'kakoset')).catch(() => null),
      ]);
      const list: DayDetail[] = [];
      days?.forEach((x) => {
        const d = dayDetail(x.id, readDay(x.data()));
        if (d.total > 0) list.push(d);
      });
      list.sort((a, b) => b.day.localeCompare(a.day));
      const raw = sum?.exists() ? sum.data() : null;
      const at = raw?.at;
      const kset = sets ? sets.docs.map((x) => readSet(x.id, x.data())) : [];
      return { days: list, ky: kyotsuDetail(readKyotsuSum(raw), today), kyAt: typeof at === 'number' ? at : 0, kako: kakoDetail(kset) };
    })().then(
      (d) => alive && setData(d),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [uid, today]);

  if (error) return <div className="notice error">{error}</div>;
  if (!data) return <p className="small muted">読み込み中…</p>;

  const now = Date.now();
  const todayList = data.days.find((d) => d.day === today) ?? null;
  const past = data.days.filter((d) => d.day !== today);

  return (
    <div className="user-detail">
      <h3>今日やること</h3>
      {todayList ? <DayRows d={todayList} now={now} /> : <p className="small muted">今日のリストはまだありません。</p>}

      <h3>前の日の今日やること（直近{DAYS}日）</h3>
      {past.length === 0 ? (
        <p className="small muted">記録はありません。</p>
      ) : (
        past.map((d) => (
          <details key={d.day}>
            <summary>
              {dayLabel(d.day)}　{d.done}/{d.total} 済み
            </summary>
            <DayRows d={d} now={now} />
          </details>
        ))
      )}

      <h3>共通テスト過去問演習</h3>
      {data.kyAt === 0 ? (
        <p className="small muted">記録はありません。</p>
      ) : (
        <>
          <p className="small muted">最後の記録 {whenLabel(data.kyAt, now)}</p>
          {data.ky.today.length > 0 ? (
            <ul className="detail-list">
              {data.ky.today.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : (
            <p className="small muted">今日はまだ解いていません。</p>
          )}
          {data.ky.subjects.map((s) => (
            <details key={s.name}>
              <summary>
                {s.name}　解いた回 {s.done.length}・途中 {s.part.length}
              </summary>
              <ul className="detail-list">
                {s.done.map((l) => (
                  <li key={'d' + l}>✓ {l}</li>
                ))}
                {s.part.map((l) => (
                  <li key={'p' + l}>… {l}（途中）</li>
                ))}
              </ul>
            </details>
          ))}
        </>
      )}

      <h3>過去問セット</h3>
      {data.kako.length === 0 ? (
        <p className="small muted">記録はありません。</p>
      ) : (
        <ul className="detail-list">
          {data.kako.map((k) => (
            <li key={k.name}>
              {k.name}　記録 {k.count}回{k.last ? `・最後 ${k.last}` : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DayRows({ d, now }: { d: DayDetail; now: number }) {
  return (
    <>
      <ul className="detail-list">
        {d.rows.map((r, i) => (
          <li key={i}>
            {r.done === null ? '・' : r.done ? '✓' : '○'} {r.label}
            {r.mins ? <span className="muted">（目安 {r.mins}分）</span> : null}
          </li>
        ))}
      </ul>
      {d.at > 0 && <p className="small muted">本人のホームで最後に保存した時点（{whenLabel(d.at, now)}）の済み・未です。</p>}
    </>
  );
}
