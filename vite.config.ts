import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// GitHub Actions では公開するコミットの番号、手元では dev
const version = (process.env.GITHUB_SHA ?? 'dev').slice(0, 7);
const builtAt = new Date().toISOString();

// GitHub Pages ではリポジトリ名のサブパスで配信されるため、相対パスで出力する
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __BUILT_AT__: JSON.stringify(builtAt),
  },
  resolve: {
    // 見るだけモード（src/lib/spectate.ts）のあいだ Firestore に書かないよう、firebase/firestore を書き込みを包んだもの
    // （src/lib/firestoreGuard.ts）に差し替える。中身は @firebase/firestore のまま
    alias: [{ find: /^firebase\/firestore$/, replacement: fileURLToPath(new URL('./src/lib/firestoreGuard.ts', import.meta.url)) }],
  },
  plugins: [
    react(),
    {
      // 開いている画面が古くなったかを確かめるためのファイル
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, builtAt }) });
      },
    },
  ],
  build: {
    chunkSizeWarningLimit: 1500,
    // 暗記カード本体と、和文英訳 復習カード（wabun/。docs/WABUN.md）、受験の羅針盤（rashinban/。docs/RASHINBAN.md）、
    // 地理 一問一答カード（chiri/。docs/CHIRI.md）、古文単語330 復習カード（kobun330/。docs/KOBUN330.md）、
    // 東大リスニング（listen/。docs/LISTEN.md）、共通テスト 一問一答カード（ichimon/。docs/ICHIMON.md）の7ページ
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        wabun: fileURLToPath(new URL('./wabun/index.html', import.meta.url)),
        rashinban: fileURLToPath(new URL('./rashinban/index.html', import.meta.url)),
        chiri: fileURLToPath(new URL('./chiri/index.html', import.meta.url)),
        kobun330: fileURLToPath(new URL('./kobun330/index.html', import.meta.url)),
        listen: fileURLToPath(new URL('./listen/index.html', import.meta.url)),
        ichimon: fileURLToPath(new URL('./ichimon/index.html', import.meta.url)),
      },
    },
  },
});
