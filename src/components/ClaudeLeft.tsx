import { offerLeft, useOfferStats } from '../lib/claudeUsage';

/**
 * ホームの「今日やること」の下に、毎朝の Claude の案に使ってよいトークンの残りを小さく出す。
 * 管理者だけ（本人の希望・2026-12-12）。出すかどうかは Portal が isAdmin で決め、データもルールで管理者しか読めない。
 */
export function ClaudeLeft() {
  const st = useOfferStats();
  if (!st) return null;
  const { used, limit, left } = offerLeft(st);
  if (left === null) return null;
  return (
    <a className="claude-left" href="#/admin/progress" aria-label={`Claudeの案のトークン 残り ${left}%。管理の学習状況を開く`}>
      <span>Claudeのトークン 残り <strong>{left}%</strong></span>
      <span className="claude-left-bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
      </span>
      <span className="muted small">
        {used.toLocaleString('ja-JP')} / {limit.toLocaleString('ja-JP')}（管理者だけに表示）
      </span>
    </a>
  );
}
