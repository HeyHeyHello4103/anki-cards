/**
 * 招待コード。管理者が invites/{コード} を作り、コードを知っている人は自分を利用者として登録できる（firestore.rules）。
 * 招待コードは共通テスト過去問演習と共通で、ルールが認める形は「英小文字・数字・ハイフンの6〜40文字」。
 * ここで作るコードは「xxxx-xxxx」の形で、読み間違えやすい文字（0・o・1・i・l）は使わない。
 */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const HALF = 4;

export function newInviteCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  // 256 は 31 で割り切れないので、偏らないよう 248 以上は捨てて引き直す
  let s = '';
  while (s.length < HALF * 2) {
    for (const b of random(HALF * 4)) {
      if (b < 248 && s.length < HALF * 2) s += ALPHABET[b % ALPHABET.length];
    }
  }
  return s.slice(0, HALF) + '-' + s.slice(HALF);
}

/** 入力されたコードをそろえる（全角は半角に、大文字は小文字に、空白は取る）。ルールの形でなければ null */
export function normalizeInvite(input: string): string | null {
  const s = input.normalize('NFKC').toLowerCase().replace(/\s/g, '');
  return /^[a-z0-9-]{6,40}$/.test(s) ? s : null;
}
