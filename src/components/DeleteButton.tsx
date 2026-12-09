import { useEffect, useState } from 'react';

/**
 * 削除ボタン。両サイトで同じ形・同じ確かめ方にそろえる（docs/DESIGN.md）：
 * 赤い字の枠ボタン「削除」→ 1回押すと「本当に削除」になり、3秒以内にもう一度押すと消す（書き込みの「全部消す」と同じ確かめ方）
 */
export function DeleteButton({ onDelete, label = '削除', big = false }: { onDelete: () => void; label?: string; big?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={'btn danger' + (big ? '' : ' small') + (armed ? ' armed' : '')}
      onClick={() => {
        if (!armed) return setArmed(true);
        setArmed(false);
        onDelete();
      }}
    >
      {armed ? '本当に' + label : label}
    </button>
  );
}
