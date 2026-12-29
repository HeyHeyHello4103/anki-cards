import { useEffect, useState } from 'react';

/** 壊れた文字（「%」だけなど）が入っていても、画面が真っ白にならないようにそのまま返す */
function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** URL の # 以降を「/」で区切って返す（GitHub Pages でも動くようハッシュで画面を切り替える） */
export function useRoute(): string[] {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onChange = () => setHash(location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(decode);
}

export function go(path: string) {
  location.hash = path;
}
