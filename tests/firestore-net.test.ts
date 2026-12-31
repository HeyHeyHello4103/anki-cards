import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appleWebKit, firestoreNet } from '../src/lib/firestoreNet';

// Safari のときだけ Firestore の通信の方式を変える（src/lib/firestoreNet.ts。2026-12-31）
const read = (p: string) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const UA = {
  iPhoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
  // iPad の Safari は既定でパソコンを名乗る
  iPadSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15',
  iPadMobile: 'Mozilla/5.0 (iPad; CPU OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
  iPhoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  macEdge: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
  macFirefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0',
  winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
};

describe('Firestore の通信の方式', () => {
  it.each(['iPhoneSafari', 'iPadSafari', 'iPadMobile', 'iPhoneChrome'] as const)('%s：Apple の WebKit なので long polling にする', (k) => {
    expect(appleWebKit(UA[k])).toBe(true);
    expect(firestoreNet(UA[k])).toEqual({ experimentalForceLongPolling: true, useFetchStreams: false });
  });

  it.each(['macChrome', 'macEdge', 'macFirefox', 'winChrome', 'androidChrome'] as const)('%s：今までどおり（何も足さない）', (k) => {
    expect(appleWebKit(UA[k])).toBe(false);
    expect(firestoreNet(UA[k])).toEqual({});
  });

  it('勉強ホームと外のページの Firebase の用意で使っている', () => {
    for (const p of ['src/lib/firebase.ts', 'src/lib/bridgeCommon.ts']) {
      const s = read(p);
      expect(s).toMatch(/from '\.\/firestoreNet'/);
      expect(s).toMatch(/initializeFirestore\(app, \{[\s\S]*?\.\.\.firestoreNet\(\)[\s\S]*?\}\)/);
    }
  });
});
