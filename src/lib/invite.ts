/**
 * 招待コード。管理者が invites/{コード} を作り、コードを知っている人は自分を利用者として登録できる（firestore.rules）。
 * 読み間違えやすい文字（0・O・1・I・L）は使わない。入力は大文字・小文字、空白やハイフンの有無を問わない。
 */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const INVITE_LENGTH = 8;

export function newInviteCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  // 256 は 31 で割り切れないので、偏らないよう 248 以上は捨てて引き直す
  let out = '';
  while (out.length < INVITE_LENGTH) {
    for (const b of random(INVITE_LENGTH * 2)) {
      if (b < 248 && out.length < INVITE_LENGTH) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out;
}

/** 入力されたコードをそろえる。形がおかしければ null */
export function normalizeInvite(input: string): string | null {
  const s = input.toUpperCase().replace(/[\s\-‐－ー]/g, '');
  return /^[A-Z0-9]{6,16}$/.test(s) ? s : null;
}
