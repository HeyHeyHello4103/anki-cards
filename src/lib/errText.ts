/**
 * 画面に出すエラーの一言。Firebase などの英語の原文はそのまま出さず、日本語の一言にする（docs/DESIGN.md）。
 * こちらで作った日本語のエラー（取り込みの形の確認など）はそのまま出す。
 * 前に付ける言葉とのつなぎは全角のコロン「：」にそろえる（例：「セットを読み込めませんでした：通信できませんでした。…」）。
 */
export function errText(e: unknown): string {
  const code = String((e as { code?: unknown } | null)?.code ?? '');
  const msg = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  const s = (code + ' ' + msg).toLowerCase();
  if (/offline|unavailable|network|failed to fetch|timeout|deadline/.test(s))
    return '通信できませんでした。電波のよい所で、しばらくしてからもう一度試してください。';
  if (/permission|unauthenticated|insufficient/.test(s)) return '読み書きの許可がありません。ログインし直してください。';
  if (/resource-exhausted|quota/.test(s)) return '混み合っています。しばらくしてからもう一度試してください。';
  if (/not-found|404/.test(s)) return 'データが見つかりませんでした。';
  // 日本語の文（こちらで作ったエラー）ならそのまま
  if (/[぀-ヿ一-鿿]/.test(msg)) return msg;
  return 'うまくいきませんでした。しばらくしてからもう一度試してください。';
}
