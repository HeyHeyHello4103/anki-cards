// 東大リスニングのキムタツ2冊（kb・ks）の音声を、管理者だけが読める鍵で暗号化し直す（docs/LISTEN.md）。
// GitHub Actions（.github/workflows/listen-admin-key.yml）で動かす。手元では動かさない。
//
//   - いまの音声は利用者みんなが読める鍵（catalog/kakomon の key）で暗号化してあり、kyotsu-kakomon-data の enc/listen/audio/{kb,ks}/ にある
//   - 管理者だけが読める鍵 adminkeys/listen の key を読む（なければ作る）。ルールで読めるのは管理者だけ（firestore.rules）
//   - 音声を1本ずつ前の鍵で開き、管理者の鍵で暗号化し直して out/listen-admin/{kb,ks}/<名前>.mp3.bin に書く
//     （kyotsu-kakomon-data の enc/listen/admin/ に置くもの。置くのは別の手順）
//   - リポジトリは公開なので、ログには本数だけを出す（鍵は出さない）
//
// 環境変数：GCP_TOKEN（Google Cloud の短い期限の証明書。サービスアカウント claude-offer）、GITHUB_TOKEN（一覧を読むだけ）
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decryptFile, encryptFile, keyBytes, newKey } from './kke1.mjs';

const BASE = 'https://firestore.googleapis.com/v1/projects/anki-cards-81b14/databases/(default)/documents';
const DATA_REPO = 'HeyHeyHello4103/kyotsu-kakomon-data';
const PAGES = 'https://heyheyhello4103.github.io/kyotsu-kakomon-data/enc/listen/audio/';
const OUT = path.resolve('out/listen-admin');
const SETS = ['kb', 'ks'];

const env = process.env;
if (!env.GCP_TOKEN) throw new Error('GCP_TOKEN がありません');

async function fs(method, p, body) {
  const res = await fetch(`${BASE}/${p}`, {
    method,
    headers: { Authorization: `Bearer ${env.GCP_TOKEN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore ${method} ${p.split('?')[0]}: ${res.status}`);
  return res.json();
}

const keyOf = (d) => (d && d.fields && d.fields.key && typeof d.fields.key.stringValue === 'string' ? d.fields.key.stringValue : '');

const shared = keyOf(await fs('GET', 'catalog/kakomon'));
if (!shared) throw new Error('catalog/kakomon の鍵が読めません');
let admin = keyOf(await fs('GET', 'adminkeys/listen'));
if (!admin) {
  const k = newKey();
  // 同じ名前の文書がもうあれば作らずに失敗する（別の実行が先に作ったとき）
  await fs('POST', 'adminkeys?documentId=listen', { fields: { key: { stringValue: k }, at: { timestampValue: new Date().toISOString() } } });
  admin = keyOf(await fs('GET', 'adminkeys/listen'));
  if (admin !== k) throw new Error('adminkeys/listen を作れませんでした');
  console.log('管理者の鍵 adminkeys/listen を作りました');
} else console.log('管理者の鍵 adminkeys/listen はもうあります');
if (admin === shared) throw new Error('管理者の鍵が利用者の鍵と同じです');
const k1 = keyBytes(shared);
const k2 = keyBytes(admin);

async function names(set) {
  const res = await fetch(`https://api.github.com/repos/${DATA_REPO}/contents/enc/listen/audio/${set}`, {
    headers: { Accept: 'application/vnd.github+json', ...(env.GITHUB_TOKEN ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}) },
  });
  if (!res.ok) throw new Error(`一覧 ${set}: ${res.status}`);
  return (await res.json()).map((f) => f.name).filter((n) => /^[A-Za-z0-9-]+\.mp3\.bin$/.test(n));
}

let n = 0;
for (const set of SETS) {
  const list = await names(set);
  if (!list.length) throw new Error(`${set} の音声が見つかりません`);
  mkdirSync(path.join(OUT, set), { recursive: true });
  for (const name of list) {
    const res = await fetch(PAGES + set + '/' + name);
    if (!res.ok) throw new Error(`${set}/${name}: ${res.status}`);
    const plain = decryptFile(k1, Buffer.from(await res.arrayBuffer()));
    const mp3 = plain[0] === 0x49 && plain[1] === 0x44 && plain[2] === 0x33; // "ID3"
    const frame = plain[0] === 0xff && (plain[1] & 0xe0) === 0xe0;
    if (!mp3 && !frame) throw new Error(`${set}/${name} が mp3 になりませんでした`);
    const enc = encryptFile(k2, 'listen/admin/' + set + '/' + name.replace(/\.bin$/, ''), plain);
    if (!decryptFile(k2, enc).equals(plain)) throw new Error(`${set}/${name} の確かめに失敗しました`);
    writeFileSync(path.join(OUT, set, name), enc);
    n++;
  }
  console.log(`${set}: ${list.length}本`);
}
console.log(`合わせて ${n}本を管理者の鍵で暗号化し直しました`);
