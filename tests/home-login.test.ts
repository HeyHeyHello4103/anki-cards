import { describe, expect, it } from 'vitest';
import { HOME_LOGIN_KEY, parseHomeLogin } from '../src/lib/homeLogin';

// 勉強ホームで確かめたログイン（共通テスト過去問演習の src/main.js も同じキー・同じ形で読む）
describe('勉強ホームで確かめたログイン', () => {
  it('キーの名前は変えない（過去問演習も読む）', () => {
    expect(HOME_LOGIN_KEY).toBe('anki-home');
  });
  it('そろっていればそのまま返す', () => {
    const v = { uid: 'u1', email: 'a@example.com', name: '太郎', isAdmin: true };
    expect(parseHomeLogin(JSON.stringify(v))).toEqual(v);
  });
  it('管理者かどうかは true のときだけ管理者', () => {
    expect(parseHomeLogin('{"uid":"u1","email":"a@example.com","name":"x","isAdmin":"yes"}')?.isAdmin).toBe(false);
  });
  it('uid・メール・名前のどれかがなければ使わない（古い形や壊れた中身）', () => {
    expect(parseHomeLogin(null)).toBeNull();
    expect(parseHomeLogin('')).toBeNull();
    expect(parseHomeLogin('{')).toBeNull();
    expect(parseHomeLogin('{"name":"x","isAdmin":false}')).toBeNull();
    expect(parseHomeLogin('{"uid":"","email":"a@example.com","name":"x"}')).toBeNull();
    expect(parseHomeLogin('{"uid":"u1","name":"x"}')).toBeNull();
    expect(parseHomeLogin('[1]')).toBeNull();
  });
});
