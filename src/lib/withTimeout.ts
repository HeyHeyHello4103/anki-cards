/**
 * 終わるのを ms だけ待ち、だめなら失敗にする。Firestore の保存は、電波がないとつながるまで終わらない（端末には入っている）ので、
 * ボタンを「待っている」まま止めないために使う。失敗の言葉は src/lib/errText.ts の「通信できませんでした」になる
 */
export function withTimeout<T>(p: Promise<T>, ms = 15_000): Promise<T> {
  let id: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<never>((_, no) => (id = setTimeout(() => no(new Error('timeout')), ms)))]).finally(() => clearTimeout(id));
}
