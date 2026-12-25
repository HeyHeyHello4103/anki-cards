import type { MemberDoc } from './types';

/** 利用者の名簿（members/{メールアドレス}）。同じ人が別のアカウントでも登録しているとき、管理者が手でまとめる（管理 → 利用者）。
 *  まとめたアカウントには同じ person（「p-」で始まるまとめの名前）を書く。person がなければ、そのアカウントだけで1人 */
export type MemberMap = Record<string, MemberDoc>;

/** そのアカウントが入っている人のキー。まとめの名前は「p-」で始まり、メールアドレス（@ を含む）とは重ならない */
export const personKey = (email: string, m: MemberDoc | undefined): string => m?.person || email;

export const newPersonId = (): string => {
  const r = crypto.getRandomValues(new Uint32Array(2));
  return 'p-' + Array.from(r, (n) => n.toString(36)).join('');
};

const at = (m: MemberDoc | undefined) => m?.addedAt ?? 0;

/** 人ごとのアカウントの組（メールアドレスの列）。組は最初に登録したアカウントの順、組の中も登録した順 */
export function groupMembers(members: MemberMap): string[][] {
  const groups = new Map<string, string[]>();
  const emails = Object.keys(members).sort((a, b) => at(members[a]) - at(members[b]) || a.localeCompare(b));
  for (const e of emails) {
    const k = personKey(e, members[e]);
    const g = groups.get(k);
    if (g) g.push(e);
    else groups.set(k, [e]);
  }
  return [...groups.values()];
}

export const countPeople = (members: MemberMap): number => groupMembers(members).length;

/** 書きかえる中身：メールアドレス → 新しい person（null は消す）。今と同じものは入れない */
export type PersonPlan = Record<string, string | null>;

/** 選んだアカウントを同じ人にまとめる。選んだアカウントがすでにほかのアカウントとまとまっていれば、その組ごと1人にする。
 *  まとめの名前は、選んだ中でいちばん早く登録したアカウントがすでに持っているものを使い、だれも持っていなければ新しく作る */
export function planMerge(members: MemberMap, selected: string[], newId: () => string = newPersonId): PersonPlan {
  const sel = selected.filter((e) => members[e]);
  const keys = new Set(sel.map((e) => personKey(e, members[e])));
  if (keys.size < 2) return {};
  const owner = [...sel].sort((a, b) => at(members[a]) - at(members[b]) || a.localeCompare(b)).find((e) => members[e].person);
  const target = owner ? (members[owner].person as string) : newId();
  const plan: PersonPlan = {};
  for (const [e, m] of Object.entries(members)) {
    if (keys.has(personKey(e, m)) && m.person !== target) plan[e] = target;
  }
  return plan;
}

/** 選んだアカウントを、まとめから外す（そのアカウントだけで1人に戻す）。組に1つしか残らなければ、残ったものからも person を消す */
export function planSplit(members: MemberMap, selected: string[]): PersonPlan {
  const plan: PersonPlan = {};
  const touched = new Set<string>();
  for (const e of selected) {
    const p = members[e]?.person;
    if (p) {
      plan[e] = null;
      touched.add(p);
    }
  }
  for (const p of touched) {
    const left = Object.entries(members).filter(([e, m]) => m.person === p && !(e in plan));
    if (left.length === 1) plan[left[0][0]] = null;
  }
  return plan;
}

/** 選んだものに、まとめられる組があるか（ちがう人が2人以上）・外せるものがあるか（ほかとまとまっているアカウント） */
export function selectionActions(members: MemberMap, selected: string[]): { merge: boolean; split: boolean } {
  const sel = selected.filter((e) => members[e]);
  const size = new Map<string, number>();
  for (const [e, m] of Object.entries(members)) size.set(personKey(e, m), (size.get(personKey(e, m)) ?? 0) + 1);
  return {
    merge: new Set(sel.map((e) => personKey(e, members[e]))).size >= 2,
    split: sel.some((e) => (size.get(personKey(e, members[e])) ?? 0) >= 2),
  };
}
