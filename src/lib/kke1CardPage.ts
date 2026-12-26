// 見るだけモード（src/lib/spectate.ts）は、ほかより先に読む（端末の保存を先に差し替える）
import { showSpectateBar, spectating, viewUid } from './spectate';
import { decrypt, importKey } from '../rashinban/kke1';
import { readHomeLogin, writeHomeLogin } from './homeLogin';
import { denied, docName, lsGet, lsSet, pageDocRef, say, sharedKey, signedIn, type Bridge } from './bridgeCommon';

/**
 * KKE1 で暗号化したカード（public/{ページ}/data.bin）を開いて、暗記カードのページの本体を動かす（古文漢文・一問一答で共通）。
 * 前は src/kobun330/bridge.ts と src/ichimon/bridge.ts がほぼ同じ文字の写しだった（2026-12-25 コードの点検の6でここへまとめた）。
 *
 * - 鍵は catalog/kakomon の key。この端末に覚えておき（localStorage の {keyPrefix}{uid}）、次からはすぐ開く。
 *   覚えていた鍵が今の鍵と違えば覚え直して開き直す。利用登録が外れていたら（ルールで断られたら）覚えた鍵を消して開き直す。
 * - 勉強ホームで確かめたログイン（src/lib/homeLogin.ts）と覚えた鍵があれば、ログインの確認を待たずに開く。
 *   確認は後ろで続け、ログアウトされていた・別の人だったら、覚えたログインを消して開き直す。
 * - ページの本体（<script id="app">）には window.claude.use("db" / "user") の窓口を渡す。
 *   保存先は "data/users/{id}/{名前}" → users/{uid}/{sub}/{名前}（名前の頭の drop は落とす。ルールは users/{uid}/** のまま）。
 */
export type Kke1CardPage<B> = {
  /** Firestore の users/{uid}/{sub}/… */
  sub: string;
  /** 鍵を覚える localStorage の名前の頭（後ろに uid） */
  keyPrefix: string;
  /** 保存先の名前の頭から落とすもの */
  drop: RegExp;
  /** 開いた中身の形を確かめる（違えば例外） */
  check: (b: unknown) => B;
  /** 中身と窓口をページに渡す（window.K330 = …; window.__k330Ready?.(bridge) など） */
  expose: (b: B, bridge: Bridge) => void;
};

export function startKke1CardPage<B>(page: Kke1CardPage<B>) {
  const keyLs = (uid: string) => page.keyPrefix + uid;

  /** 記録の保存先。ログインの確認が終わってから渡す（確認の前に書くと、ルールで断られるため） */
  const bridge: Bridge = {
    use: async (name) => {
      const user = await signedIn;
      if (!user) return null;
      // 記録を読む人（見るだけモードなら見る人。書き込みは src/lib/firestoreGuard.ts が止める）
      const uid = viewUid(user.uid);
      if (name === 'user') return { id: async () => uid };
      if (name === 'db') return { doc: (path: string) => pageDocRef(uid, page.sub, docName(path, page.drop)) };
      return null;
    },
  };

  async function openData(buf: ArrayBuffer, k: string): Promise<B> {
    const plain = await decrypt(await importKey(k), buf);
    return page.check(JSON.parse(new TextDecoder().decode(plain)));
  }

  /** カードの中身を渡して、ページの本体を動かす */
  function run(b: B) {
    page.expose(b, bridge);
    document.body.classList.remove('wl');
    say(spectating() ? '見るだけで開いています。ここで操作しても保存されません' : '記録はこの端末に保存されています');
    const s = document.createElement('script');
    s.textContent = document.getElementById('app')?.textContent ?? '';
    document.body.append(s);
    void signedIn.then((user) => {
      if (!user) say('ログインしていないため、記録はこの端末だけに保存されます。', 'ホームでログイン', 'してから開き直してください。');
    });
  }

  async function main() {
    const bin = fetch('data.bin', { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    });
    bin.catch(() => {});
    // 勉強ホームで確かめたログインと、その人の覚えた鍵があれば、ログインの確認を待たずに開く（確認は後ろで続ける）
    const home = readHomeLogin();
    let uid: string | null;
    if (home && lsGet(keyLs(home.uid))) {
      uid = home.uid;
      void signedIn.then((u) => {
        if (u && u.uid === home.uid) return;
        writeHomeLogin(null);
        location.reload();
      });
    } else {
      uid = (await signedIn)?.uid ?? null;
    }
    if (!uid) {
      say('ログインしていません。', 'ホームでログイン', 'してから開き直してください。');
      return;
    }
    let buf: ArrayBuffer;
    try {
      buf = await bin;
    } catch {
      say('カードを読み込めませんでした。電波のよい所で開き直してください。');
      return;
    }
    const ls = keyLs(uid);
    const saved = lsGet(ls);
    const fresh = sharedKey();
    fresh.catch(() => {});
    if (saved) {
      try {
        run(await openData(buf, saved));
        // 覚えていた鍵ですぐ開き、裏で今の鍵と比べる（電波がなければ比べずにそのまま使う）
        fresh.then(
          (f) => {
            if (f && f !== saved) {
              lsSet(ls, f);
              location.reload();
            }
          },
          (e) => {
            if (denied(e)) {
              lsSet(ls, null);
              location.reload();
            }
          },
        );
        return;
      } catch {
        lsSet(ls, null);
      }
    }
    let k: string;
    try {
      k = await fresh;
    } catch (e) {
      if (denied(e)) say('このページは登録した人だけが開けます。', '勉強ホーム', 'で利用登録を確かめてください。');
      else say('鍵を読み込めませんでした。電波のある場所で開き直してください。');
      return;
    }
    if (!k) {
      say('鍵がまだ用意されていません。管理者に知らせてください。');
      return;
    }
    try {
      const b = await openData(buf, k);
      lsSet(ls, k);
      run(b);
    } catch {
      say('カードを開けませんでした。ページを開き直してください。');
    }
  }

  showSpectateBar('../#/admin/progress');
  void main();
}
