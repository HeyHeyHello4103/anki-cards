/** 暗記カード本体と管理の画面の上の帯（勉強ホームへのリンクと、管理者には「管理」） */
export function Topbar({ page, isAdmin }: { page: string; isAdmin: boolean }) {
  // 暗記カード本体（セット一覧 #/cards・統計・設定）はメニューに出さない。URL で開けば今までどおり使える
  const links: [string, string, string][] = [['', 'ホーム', '#/']];
  if (isAdmin) links.push(['admin', '管理', '#/admin']);
  return (
    <header className="topbar">
      <a className="brand" href="#/">
        勉強ホーム
      </a>
      <nav className="seg">
        {links.map(([key, label, href]) => (
          <a key={key} href={href} aria-current={page === key ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
    </header>
  );
}
