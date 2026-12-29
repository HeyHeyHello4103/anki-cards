import { esc } from '../lib/cardCore';

/** カードの文字の書き方（英語・古文漢文で同じ） */

/** { } で囲んだところに色をつける */
export const mark = (s: string): string => esc(s).replace(/\{([^}]*)\}/g, '<em>$1</em>');
/** 色をつける印（{ }）を外した文字（検索・一覧の訳）。書いていなければ空 */
export const plain = (s?: string | null): string => (s ?? '').replace(/[{}]/g, '');

/** 品詞のラベル（「名」「自・他」など） */
const POS = '(?:自・他|名|形|他|自|句|副|前|接|代|助)';
const POS_HEAD = new RegExp('^(' + POS + ')[ \\u3000]'), POS_ONLY = new RegExp('^' + POS + '$');

const split = new Map<string, string[]>();   // 同じ文字は1回だけ分ける
/**
 * 鉄壁・古文単語の意味の文字を、意味ごとに分ける。「；」・品詞のラベル・①②で区切り、括弧の中は区切らない（「、」は同じ意味の言いかえなので分けない）。
 * 品詞のラベルは、次のラベルが出てくるまで後ろの意味にも付ける（「名 本；予約」→「名 本」「名 予約」）
 */
export function splitSenses(text: string): string[] {
  const known = split.get(text);
  if (known) return known;
  const parts: string[] = [];
  let part = '', depth = 0;
  const cut = () => {
    if (part.trim()) parts.push(part.trim());
    part = '';
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('(（[［'.includes(ch)) depth++;
    else if (')）]］'.includes(ch)) depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      const space = ch === ' ' || ch === '\u3000';
      if (ch === '；' || ch === ';' || (space && part.trim() && POS_HEAD.test(text.slice(i + 1)))) {
        cut();
        continue;
      }
      if (/[①-⑳]/.test(ch) && part.trim() && !POS_ONLY.test(part.trim())) cut();
    }
    part += ch;
  }
  cut();
  let pos = '';
  const senses = parts.map((s) => {
    const own = POS_HEAD.exec(s);
    if (own) pos = own[1];
    return own || !pos ? s : pos + ' ' + s;
  });
  split.set(text, senses);
  return senses;
}
