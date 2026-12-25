import { Topbar } from '../components/Topbar';
import { Admin, type AdminMe } from './Admin';

/**
 * 管理（#/admin/…）。App.tsx から開いたときだけ読み込む。
 * 暗記カード本体のデータ（src/lib/store.tsx の DataProvider：cards/* 全部など）は読まずに開く（2026-12-22。前は読み終わるまでどのタブも出なかった）。
 * 旧暗記カードの「取り込み・編集」を開いたときだけ、その中で読む（src/pages/AdminOldEdit.tsx）
 */
export default function AdminApp({ tab, me }: { tab: string; me: AdminMe }) {
  return (
    <div className="app">
      <Topbar page="admin" isAdmin={me.member.role === 'admin'} />
      <main>
        <Admin tab={tab} me={me} />
      </main>
    </div>
  );
}
