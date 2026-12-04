/**
 * 暗号化したファイル（KKE1）の復号。形と鍵は共通テスト過去問演習（kyotsu-kakomon）と同じ（tools/kke1.mjs）。
 *   0〜3 "KKE1" / 4 flags（1 = gzip してから暗号化）/ 5〜16 IV / 17〜 AES-256-GCM の暗号文と認証タグ
 */
const MAGIC = [0x4b, 0x4b, 0x45, 0x31];
const FLAG_GZIP = 1;

export async function importKey(b64: string): Promise<CryptoKey> {
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = Uint8Array.from(atob(String(b64).trim()), (c) => c.charCodeAt(0));
  } catch {
    throw new Error('鍵の書き方が正しくありません');
  }
  if (raw.length !== 32) throw new Error('鍵の長さが違います');
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']);
}

export async function decrypt(key: CryptoKey, data: ArrayBuffer): Promise<ArrayBuffer> {
  const u = new Uint8Array(data);
  if (u.length < 33 || MAGIC.some((b, i) => u[i] !== b)) throw new Error('暗号化したファイルではありません');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(5, 17) }, key, u.subarray(17));
  if (!(u[4] & FLAG_GZIP)) return plain;
  const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
