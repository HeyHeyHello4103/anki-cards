import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';

/** 毎朝の「Claudeの案」をサーバー側で作ったときのトークンの数え（stats/claude-offer。docs/CLAUDE-OFFER.md）。読めるのは管理者だけ（firestore.rules） */
export type OfferStats = {
  period?: string;
  mode?: string;
  limit?: number;
  used?: number;
  calls?: number;
  model?: string;
  at?: number;
  last?: { day?: string; made?: number; failed?: number; stopped?: number; targets?: number; why?: string };
};

/** stats/claude-offer を読む。読み込み中は undefined、ない・読めないときは null */
export function useOfferStats(): OfferStats | null | undefined {
  const [st, setSt] = useState<OfferStats | null | undefined>(undefined);
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'stats', 'claude-offer'),
        (s) => setSt(s.exists() ? (s.data() as OfferStats) : null),
        () => setSt(null),
      ),
    [],
  );
  return st;
}

/** 残りの割合（0〜100、小数1けた）。上限がないときは null */
export function offerLeft(st: OfferStats | null | undefined): { used: number; limit: number; left: number | null } {
  const limit = Number(st?.limit) || 0;
  const used = Number(st?.used) || 0;
  const left = limit > 0 ? Math.max(0, Math.round((1 - used / limit) * 1000) / 10) : null;
  return { used, limit, left };
}
