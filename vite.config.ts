import { reactRouter } from "@react-router/dev/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// E2E のビルド（CLOUDFLARE_ENV=e2e）だけ、Firebase の SDK を使う部品を、テスト用ログインの部品に替える。Google Maps の読み込み口も偽物に替える
// （specs/003-auth-mypage の contracts/test-login.md、research.md R-21）。Gemini の呼び出しも差し替えに替える（F10）。ほかの環境では alias を足さない。
// 読み込みの書き方は `~/lib/auth/firebase-client` の1つだけにする（alias は書き方が合わないと効かない）。
const e2eAliases =
  process.env.CLOUDFLARE_ENV === "e2e"
    ? [
        {
          find: /^~\/lib\/auth\/firebase-client$/,
          replacement: fileURLToPath(new URL("./app/lib/auth/firebase-client.e2e.ts", import.meta.url)),
        },
        // Google Maps の読み込み口を偽物に替える（specs/004-izakaya の contracts/google.md の「E2E の差し替え」）。読み込みの書き方は `~/lib/google/maps-loader` の1つだけ
        {
          find: /^~\/lib\/google\/maps-loader$/,
          replacement: fileURLToPath(new URL("./app/lib/google/maps-loader.e2e.ts", import.meta.url)),
        },
        // Gemini の呼び出しを、外に通信しない差し替えに替える（specs/010-oji-consult の contracts/gemini.md の 5）。読み込みの書き方は `~/lib/oji/gemini-client.server` の1つだけ
        {
          find: /^~\/lib\/oji\/gemini-client\.server$/,
          replacement: fileURLToPath(new URL("./app/lib/oji/gemini-client.e2e.server.ts", import.meta.url)),
        },
        // 相談の始めに選ぶもの（乱数の選び方）を、決まった組に替える（specs/011-oji-variety の data-model.md の 6）。読み込みの書き方は `~/lib/oji/variety` の1つだけ
        {
          find: /^~\/lib\/oji\/variety$/,
          replacement: fileURLToPath(new URL("./app/lib/oji/variety.e2e.server.ts", import.meta.url)),
        },
        // 埋め込みの呼び出しを、外に通信しない差し替えに替える（specs/025-oji-rag の research.md R-17）。読み込みの書き方は `~/lib/oji/embedding-client.server` の1つだけ
        {
          find: /^~\/lib\/oji\/embedding-client\.server$/,
          replacement: fileURLToPath(new URL("./app/lib/oji/embedding-client.e2e.server.ts", import.meta.url)),
        },
      ]
    : [];

export default defineConfig({
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: {
    alias: e2eAliases,
    tsconfigPaths: true,
  },
});
