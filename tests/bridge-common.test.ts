import fs from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

// 勉強ホームの外のページを開く部分（各ページの bridge.ts）の共通の処理（src/lib/bridgeCommon.ts・src/lib/kke1CardPage.ts）。
// 2026-12-25 にまとめた。保存先の名前・鍵の置き場所・端末の保存の名前は前と同じでなければならない（変えると記録や鍵が読めなくなる）。
vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }));
vi.mock('firebase/auth', () => ({ getAuth: () => ({}), onAuthStateChanged: () => () => {} }));
vi.mock('firebase/firestore', () => ({
  doc: (...a: unknown[]) => ({ path: a.slice(1).join('/') }),
  getDoc: async () => ({ exists: () => false, data: () => undefined }),
  getDocFromServer: async () => ({ exists: () => false, data: () => undefined }),
  runTransaction: async () => {},
  initializeFirestore: () => ({}),
  setDoc: async () => {},
}));
const { docName } = await import('../src/lib/bridgeCommon');

const read = (p: string) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BRIDGES = ['wabun', 'kobun330', 'chiri', 'ichimon', 'listen', 'rashinban'];

describe('ページを開く部分の共通化', () => {
  it.each(BRIDGES)('%s：Firebase の用意・端末の保存・ログインの確認は共通のものを使い、自分では持たない', (p) => {
    const s = read(`src/${p}/bridge.ts`);
    expect(s).toMatch(/from '\.\.\/lib\/(bridgeCommon|kke1CardPage)'/);
    expect(s).not.toMatch(/initializeApp|getAuth|onAuthStateChanged|initializeFirestore|getFirestore|firebaseConfig/);
    expect(s).not.toMatch(/function lsGet|function lsSet|const signedIn|function sharedKey|const denied|function docRef/);
  });

  it('保存先の名前は前と同じ（"data/users/{id}/{名前}" の頭を落とす）', () => {
    // 古文漢文（k330-）・一問一答（ichimon-）・地理（chiri-）・和文英訳（そのまま）
    expect(docName('data/users/u1/k330-srs-0', /^k330-/)).toBe('srs-0');
    expect(docName('data/users/u1/k330-meta', /^k330-/)).toBe('meta');
    expect(docName('data/users/u1/ichimon-srs-3', /^ichimon-/)).toBe('srs-3');
    expect(docName('data/users/u1/chiri-srs-0', /^chiri-/)).toBe('srs-0');
    expect(docName('data/users/u1/imported', /^chiri-/)).toBe('imported');
    expect(docName('data/users/u1/wabun-srs-0')).toBe('wabun-srs-0');
    expect(() => docName('data/users/u1/a/b')).toThrow('保存先の形が違います');
    expect(() => docName('users/u1/srs-0')).toThrow('保存先の形が違います');
  });

  it('各ページの保存先（Firestore）と鍵の名前（この端末）は前と同じ', () => {
    const kobun = read('src/kobun330/bridge.ts');
    expect(kobun).toContain("sub: 'kobun330',");
    expect(kobun).toContain("keyPrefix: 'kobun330-key:',");
    expect(kobun).toContain('drop: /^k330-/,');
    const ich = read('src/ichimon/bridge.ts');
    expect(ich).toContain("sub: 'ichimon',");
    expect(ich).toContain("keyPrefix: 'ichimon-key:',");
    expect(ich).toContain('drop: /^ichimon-/,');
    const wabun = read('src/wabun/bridge.ts');
    expect(wabun).toContain("pageDocRef(uid, 'wabun', docName(path))");
    expect(wabun).toContain("const KEY_LS = 'wabun-cards-key';");
    expect(wabun).toContain("doc(db, 'users', uid, 'wabun', 'key')");
    expect(wabun).toContain("doc(db, 'catalog', 'wabun')");
    const chiri = read('src/chiri/bridge.ts');
    expect(chiri).toContain("pageDocRef(uid, 'chiri', docName(path, /^chiri-/))");
    expect(chiri).toContain("const KEY_LS = 'chiri-cards-key';");
    expect(chiri).toContain("doc(db, 'users', uid, 'chiri', 'key')");
    expect(chiri).toContain("doc(db, 'catalog', 'chiri')");
    const listen = read('src/listen/bridge.ts');
    expect(listen).toContain("const keyLs = (uid: string) => 'listen-key:' + uid;");
    expect(listen).toContain("const adminKeyLs = (uid: string) => 'listen-key2:' + uid;");
    expect(read('src/rashinban/bridge.ts')).toContain("const keyLs = (uid: string) => 'rashinban-key:' + uid;");
    const common = read('src/lib/bridgeCommon.ts');
    expect(common).toContain("doc(db, 'users', uid, sub, name)");
    expect(common).toContain("doc(db, 'catalog', 'kakomon')");
    // 端末に読み込みを残さない形のまま（通信の方式だけ Safari で変える。src/lib/firestoreNet.ts）
    expect(common).toContain('initializeFirestore(app, { ignoreUndefinedProperties: true, ...firestoreNet() })');
    expect(common).not.toMatch(/persistentLocalCache|localCache/);
  });
});
