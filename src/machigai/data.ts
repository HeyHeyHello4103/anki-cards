import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { fetchPlain } from '../kakoset/data';
import type { Drafts } from './logic';

/** AI が作った下書き（public/machigai/drafts.json.bin。問題データの鍵で暗号化。docs/MACHIGAI.md） */
export async function loadDrafts(uid: string): Promise<Drafts> {
  try {
    const buf = await fetchPlain(uid, 'machigai/drafts.json.bin');
    const j = JSON.parse(new TextDecoder().decode(buf)) as Drafts;
    return j && j.drafts ? j : { v: 1, at: '', drafts: {} };
  } catch (e) {
    if (e instanceof Error && /404/.test(e.message)) return { v: 1, at: '', drafts: {} };
    throw e;
  }
}

/** 暗記カードの設定の入試日（間隔の上限に使う）。読めなければ上限なし */
export async function loadExamDate(uid: string): Promise<string | null> {
  try {
    const s = await getDoc(doc(db, 'users', uid));
    const d = s.exists() ? (s.data().settings?.examDate as unknown) : null;
    return typeof d === 'string' && d ? d : null;
  } catch {
    return null;
  }
}

/** 過去問演習でその問を開くリンク */
export function kakomonUrl(h?: string): string {
  return '../kyotsu-kakomon/' + (h ? '#' + h : '');
}
