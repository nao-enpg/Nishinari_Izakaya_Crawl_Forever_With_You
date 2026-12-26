// Worker の入口。要求の順序と中身は workers/handler.ts（specs/001-foundation/contracts/http.md）、
// 定期の処理は workers/location-refresh.ts（座標の更新）と workers/session-cleanup.ts（期限切れのセッションの削除）。
import { createRequestHandler } from "react-router";

import { handleRequest } from "./handler";
import { placesServerKey, refreshLocations } from "./location-refresh";
import { runScheduledJobs } from "./scheduled";
import { syncOjiEmbeddings } from "./oji-embeddings-sync";
import { cleanupOjiFreeTexts } from "./oji-free-cleanup";
import { cleanupExpiredSessions } from "./session-cleanup";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env) {
    return handleRequest(request, { appEnv: env.APP_ENV, env, app: (req) => requestHandler(req) });
  },
  // 定期の処理（staging と本番の Cron。毎時 23 分 UTC）。座標の更新（specs/002-data-migration の contracts/location-refresh.md、research.md R-09）
  // → 期限切れのセッションの削除（specs/003-auth-mypage の research.md R-20）→ おぢのベクトルを揃える（F25）→ 自由に聞くの文を消す（F25）の順に呼ぶ。どれかが失敗しても、ほかを動かす
  async scheduled(_controller, env) {
    await runScheduledJobs([
      { job: "location-refresh", run: () => refreshLocations({ db: env.DB, apiKey: placesServerKey(env), now: new Date() }) },
      { job: "session-cleanup", run: () => cleanupExpiredSessions({ db: env.DB, now: new Date() }) },
      // おぢの検索用のベクトルを揃える（specs/025-oji-rag の research.md R-05）
      { job: "oji-embeddings", run: () => syncOjiEmbeddings({ db: env.DB, apiKey: (env as Env & GeminiSecretEnv).GEMINI_API_KEY, now: new Date() }) },
      // 自由に聞くの文を、最後の往復から1時間で消す（specs/025-oji-rag の research.md R-02）
      { job: "oji-free-cleanup", run: () => cleanupOjiFreeTexts({ db: env.DB, now: new Date() }) },
    ]);
  },
} satisfies ExportedHandler<Env>;
