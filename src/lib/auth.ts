import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { auth, db } from './firebase';
import { errText } from './errText';
import type { MemberDoc } from './types';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'unverified'; user: User }
  | { status: 'notMember'; user: User }
  | { status: 'error'; user: User; message: string }
  | { status: 'ready'; user: User; member: MemberDoc };

export const emailOf = (user: User) => (user.email ?? '').toLowerCase();

async function evaluate(user: User | null): Promise<AuthState> {
  if (!user) return { status: 'signedOut' };
  if (!user.emailVerified) return { status: 'unverified', user };
  const ref = doc(db, 'members', emailOf(user));
  try {
    const snap = await getDoc(ref);
    return snap.exists() ? { status: 'ready', user, member: snap.data() as MemberDoc } : { status: 'notMember', user };
  } catch (e) {
    // メール確認直後はトークンが古いことがあるので、更新して1回だけやり直す
    if ((e as { code?: string }).code === 'permission-denied') {
      try {
        await user.getIdToken(true);
        const snap = await getDoc(ref);
        return snap.exists() ? { status: 'ready', user, member: snap.data() as MemberDoc } : { status: 'notMember', user };
      } catch {
        return { status: 'notMember', user };
      }
    }
    return { status: 'error', user, message: errText(e) };
  }
}

/** 前回の確認で利用者だった人の名簿の中身（この端末に保存）。開くたびに名簿の確認を待たずに画面を出すため */
const memberKey = (uid: string) => 'anki-member:' + uid;
function cachedMember(uid: string): MemberDoc | null {
  try {
    const s = localStorage.getItem(memberKey(uid));
    return s ? (JSON.parse(s) as MemberDoc) : null;
  } catch {
    return null;
  }
}
function keepMember(uid: string, member: MemberDoc | null) {
  try {
    if (member) localStorage.setItem(memberKey(uid), JSON.stringify(member));
    else localStorage.removeItem(memberKey(uid));
  } catch {
    // 保存できなくても、毎回確かめるだけ
  }
}

export function useAuthState(): [AuthState, () => Promise<void>] {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  useEffect(() => {
    let gen = 0;
    return onAuthStateChanged(auth, (user) => {
      const my = ++gen;
      // 前回の確認で利用者だったら、すぐに画面を出す。名簿の確認は後ろで続け、結果が変われば画面も変える
      const cached = user && user.emailVerified ? cachedMember(user.uid) : null;
      if (user && cached) setState({ status: 'ready', user, member: cached });
      void evaluate(user).then((next) => {
        if (my !== gen) return;
        if (user && next.status === 'ready') keepMember(user.uid, next.member);
        if (user && next.status === 'notMember') keepMember(user.uid, null);
        // 電波がないなどで確かめられなかったときは、前回の確認のまま使う
        if (cached && next.status === 'error') return;
        setState(next);
      });
    });
  }, []);
  const recheck = useCallback(async () => {
    const user = auth.currentUser;
    if (user) {
      await user.reload();
      await user.getIdToken(true);
    }
    const next = await evaluate(auth.currentUser);
    if (user && next.status === 'ready') keepMember(user.uid, next.member);
    setState(next);
  }, []);
  return [state, recheck];
}
