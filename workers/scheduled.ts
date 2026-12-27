// 定期の処理（Cron）の呼び方（specs/003-auth-mypage の contracts/logs-and-jobs.md の「定期の処理」、research.md R-20）。
// workers/app.ts の scheduled が、座標の更新（F2）→ 期限切れのセッションの削除 → おぢのベクトルを揃える → 自由に聞くの文を消す（F25）の順に渡す。
// それぞれ try/catch で囲み、片方が例外を投げても、もう片方を動かす。

export type ScheduledJob = {
  job: "location-refresh" | "session-cleanup" | "oji-embeddings" | "oji-free-cleanup";
  run: () => Promise<unknown>;
};

/**
 * 仕事を順に呼ぶ。例外は捕まえて、`{"type":"scheduled","job":<job>,"ok":false}` の1行だけを console.error に出す
 * （エラーの文は出さない。座標の更新・削除は、自分でログを出して例外を投げないので、ここに来るのは想定外の失敗だけ）。
 */
export async function runScheduledJobs(jobs: readonly ScheduledJob[]): Promise<void> {
  for (const { job, run } of jobs) {
    try {
      await run();
    } catch {
      console.error(JSON.stringify({ type: "scheduled", job, ok: false }));
    }
  }
}
