import { useState } from 'react';
import { saveBlob } from '../lib/csv';
import { errText } from '../lib/errText';
import { makeBackup, type BackupFile } from '../lib/recordBackup';
import { firestoreReader } from '../lib/recordBackupRead';

const n = (v: number) => v.toLocaleString('ja-JP');

/** 管理 → 学習状況 の「記録のバックアップ」。全員分の記録を読み、1つのファイルにして保存する（docs/BACKUP.md） */
export function BackupPanel() {
  const [step, setStep] = useState<{ done: number; all: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<BackupFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setFile(null);
    setStep(null);
    try {
      setFile(await makeBackup(firestoreReader, Date.now(), (done, all) => setStep({ done, all })));
    } catch (e) {
      setError(errText(e) + '（ファイルは作っていません）');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel stack">
      <h2 style={{ margin: 0 }}>記録のバックアップ</h2>
      <p className="small muted" style={{ margin: 0 }}>
        全員分の記録（単語帳・勉強ホーム・共通テスト過去問演習）を1つのファイルにします。読むだけで、記録は変わりません。
      </p>
      <div className="row">
        <button className={'btn' + (file ? '' : ' primary')} disabled={busy} onClick={() => void run()}>
          {busy ? '読み込み中…' : file ? '作り直す' : 'バックアップを作る'}
        </button>
        {file && (
          <button className="btn primary" onClick={() => void saveBlob(file.name, file.blob)}>
            ファイルを保存
          </button>
        )}
        {busy && step && (
          <span className="small muted">
            {step.done}/{step.all}人
          </span>
        )}
      </div>
      {file && (
        <div className="notice ok">
          {n(file.totals.people)}人分を読み、ファイルの中身が同じことを確かめました。単語帳の記録 <b>{n(file.totals.cards)}</b>件・文書 <b>{n(file.totals.docs)}</b>件（
          {(file.blob.size / 1_048_576).toFixed(1)}MB）
          {file.totals.empty > 0 && `。うち記録がまだない人 ${n(file.totals.empty)}人`}
        </div>
      )}
      {error && <div className="notice error">{error}</div>}
    </section>
  );
}
