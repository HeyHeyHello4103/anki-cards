import { describe, expect, it } from 'vitest';
import { checkNewPassword, linkErrorMessage } from '../src/lib/passwordSetup';

describe('パスワードを付ける（Googleなしでログイン）', () => {
  it('8文字以上で、確認と一致すること', () => {
    expect(checkNewPassword('abc', 'abc')).toMatch('8文字以上');
    expect(checkNewPassword('abcdefgh', 'abcdefgx')).toMatch('一致しません');
    expect(checkNewPassword('abcdefgh', 'abcdefgh')).toBeNull();
  });
  it('ログインし直しが要るときは null（Googleで確かめてから続ける）', () => {
    expect(linkErrorMessage('auth/requires-recent-login')).toBeNull();
    expect(linkErrorMessage('auth/credential-already-in-use')).toMatch('パスワードを忘れた場合');
    expect(linkErrorMessage('auth/xyz')).toMatch('auth/xyz');
  });
});
