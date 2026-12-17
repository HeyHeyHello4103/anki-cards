import { useEffect, useState, type ReactNode } from 'react';
import { daysUntil, formatDayJa } from '../lib/dates';
import {
  addGoal,
  GOAL_NAME_MAX,
  goalError,
  GOALS_MAX,
  newGoalId,
  readLocalGoals,
  removeGoal,
  saveGoals,
  shownGoals,
  sortGoals,
  syncGoals,
  updateGoal,
  type Goal,
  type HomeGoals,
} from '../lib/homeGoals';
import { DeleteButton } from './DeleteButton';

/**
 * 勉強ホームの上の「〇〇まで あと n日」の列（本人の希望・2026-12-11。見た目は本人が選んだモックのとおり）。
 * いちばん前に共通テスト（kyotsu。消せない）、その後ろに自分で足した目標を日付の近い順に並べ、端の「＋」で目標を足す。
 * 目標の札を押すと名前・日付の変更と削除。保存のしかたは src/lib/homeGoals.ts。
 */

type Sheet = { kind: 'add' } | { kind: 'edit'; goal: Goal } | null;

/** 札の中身：「〇〇まで あと n日」／当日は「今日は〇〇」（docs/DESIGN.md） */
function PillText({ name, days }: { name: string; days: number }) {
  return days === 0 ? (
    <>今日は{name}</>
  ) : (
    <>
      {name}まで あと<b>{days}</b>日
    </>
  );
}

export function Countdowns({ uid, sync, kyotsu }: { uid: string; sync: boolean; kyotsu: string }) {
  const now = Date.now();
  const kyotsuDays = daysUntil(kyotsu, now);
  const [data, setData] = useState<HomeGoals>(() => readLocalGoals(uid));
  const [sheet, setSheet] = useState<Sheet>(null);

  // ログインの確認が終わってから（sync）アカウントと合わせる。確認の前は、この端末の写しで出す
  useEffect(() => {
    if (!sync) return;
    let alive = true;
    syncGoals(uid, readLocalGoals(uid)).then(
      (v) => {
        if (alive && v) setData(v);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [uid, sync]);

  // 窓は Esc で閉じる
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheet(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  const commit = (goals: Goal[]) => {
    const next = { goals: sortGoals(goals), at: Date.now() };
    setData(next);
    saveGoals(uid, next.goals).then(
      (v) => setData((cur) => (cur.goals === next.goals ? v : cur)),
      () => {},
    );
  };

  const shown = shownGoals(data.goals, now);

  return (
    <>
      <div className="portal-count">
        {kyotsuDays >= 0 && (
          <span className="portal-pill">
            <PillText name="共通テスト" days={kyotsuDays} />
          </span>
        )}
        {shown.map((g) => (
          <button key={g.id} type="button" className="portal-pill portal-pill-btn" onClick={() => setSheet({ kind: 'edit', goal: g })}>
            <PillText name={g.name} days={g.days} />
          </button>
        ))}
        <button type="button" className="portal-pill portal-pill-btn portal-pill-add" aria-label="目標を追加" onClick={() => setSheet({ kind: 'add' })}>
          ＋
        </button>
      </div>

      {sheet && (
        <div className="portal-sheet-bg" onClick={() => setSheet(null)}>
          {sheet.kind === 'add' ? (
            <GoalForm
              title="目標を追加"
              submitLabel="追加"
              full={data.goals.length >= GOALS_MAX}
              onCancel={() => setSheet(null)}
              onSubmit={(name, date) => {
                commit(addGoal(data.goals, name, date, newGoalId()));
                setSheet(null);
              }}
            >
              <div className="portal-goal-list">
                <span className="small muted">追加した目標</span>
                {data.goals.length === 0 ? (
                  <span className="small muted">まだありません。</span>
                ) : (
                  sortGoals(data.goals).map((g) => (
                    <div key={g.id} className="portal-goal-row">
                      <span className="portal-goal-name">{g.name}</span>
                      <span className="small muted">
                        {g.date.slice(0, 4)}年{formatDayJa(g.date)}
                      </span>
                      <DeleteButton onDelete={() => commit(removeGoal(data.goals, g.id))} />
                    </div>
                  ))
                )}
              </div>
            </GoalForm>
          ) : (
            <GoalForm
              title="目標を変える"
              submitLabel="保存"
              goal={sheet.goal}
              onCancel={() => setSheet(null)}
              onSubmit={(name, date) => {
                commit(updateGoal(data.goals, sheet.goal.id, name, date));
                setSheet(null);
              }}
            >
              <DeleteButton
                big
                onDelete={() => {
                  commit(removeGoal(data.goals, sheet.goal.id));
                  setSheet(null);
                }}
              />
            </GoalForm>
          )}
        </div>
      )}
    </>
  );
}

/** 名前と日付を入れる窓（足す・変える）。children は窓のいちばん下に出す */
function GoalForm({
  title,
  submitLabel,
  goal,
  full = false,
  onCancel,
  onSubmit,
  children,
}: {
  title: string;
  submitLabel: string;
  goal?: Goal;
  full?: boolean;
  onCancel: () => void;
  onSubmit: (name: string, date: string) => void;
  children?: ReactNode;
}) {
  const [name, setName] = useState(goal?.name ?? '');
  const [date, setDate] = useState(goal?.date ?? '');
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="portal-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault();
        const bad = goalError(name, date);
        if (bad) return setErr(bad);
        onSubmit(name, date);
      }}
    >
      <b className="portal-sheet-title">{title}</b>
      {full ? (
        <span className="small muted">目標は{GOALS_MAX}個まで追加できます。追加するときは、一覧から消してください。</span>
      ) : (
        <>
          <label className="field">
            名前
            <input
              type="text"
              value={name}
              maxLength={GOAL_NAME_MAX}
              autoFocus={!goal}
              placeholder="東大二次"
              onChange={(e) => {
                setName(e.target.value);
                setErr(null);
              }}
            />
          </label>
          <label className="field">
            日付
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setErr(null);
              }}
            />
          </label>
          {err && <span className="small portal-goal-err">{err}</span>}
        </>
      )}
      <div className="portal-sheet-row">
        <button type="button" className="btn" onClick={onCancel}>
          {full ? '閉じる' : 'やめる'}
        </button>
        {!full && (
          <button type="submit" className="btn primary">
            {submitLabel}
          </button>
        )}
      </div>
      {children}
    </form>
  );
}
