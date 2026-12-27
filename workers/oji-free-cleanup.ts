// 自由に聞くの文を消す定期処理（F25。specs/025-oji-rag の research.md R-02・R-12、data-model の 4、spec FR-024、tasks.md T038）。
// workers/app.ts の scheduled が、おぢのベクトルを揃えた後に呼ぶ（同じ Cron。毎時 23 分 UTC）。
//
// - 最後の往復（oji_consultations.updated_at）から1時間を過ぎた、消していない自由に聞くの相談の文（質問・答え・すすめた理由）を消す。
//   3文を batch() の1回で流す（途中で失敗すれば全部戻る）。番号・店・回数・時刻は残す
// - 3問の相談には触らない。消した相談は texts_cleared_at が入り、2度は消さない
// - 例外を外に投げない。D1 の失敗は `ok: false`・`cleared: 0` で終える（D1 のエラーの文は出さない）
// - ログは1回に1行の JSON（type・job・ok・cleared・ms）。番号・本文は出さない
import { clearExpiredFreeTexts } from "../app/lib/oji/free.server";
import { OJI_FREE_EXPIRE_MS } from "../app/lib/oji/limits";

/** 1回の処理のログ（contracts/http.md の定期処理の1行。項目の順もこのとおりに出す） */
export type OjiFreeCleanupLog = {
  type: "scheduled";
  job: "oji-free-cleanup";
  ok: boolean;
  cleared: number;
  /** 壁時計のミリ秒 */
  ms: number;
};

export type OjiFreeCleanupInput = {
  db: D1Database;
  now: Date;
  /** 1行のログを出す（既定は console.log） */
  log?: (line: string) => void;
  /** 壁時計（テストで差し替える。既定は Date.now） */
  clock?: () => number;
};

export type OjiFreeCleanupResult = { ok: boolean; cleared: number };

/** 1時間を過ぎた自由に聞くの文を消す。例外を投げない */
export async function cleanupOjiFreeTexts({ db, now, log = console.log, clock = Date.now }: OjiFreeCleanupInput): Promise<OjiFreeCleanupResult> {
  const startedAt = clock();
  let result: OjiFreeCleanupResult;
  try {
    const cleared = await clearExpiredFreeTexts(db, { before: new Date(now.getTime() - OJI_FREE_EXPIRE_MS), now });
    result = { ok: true, cleared };
  } catch {
    // D1 のエラーの文は出さない（ok: false だけ）
    result = { ok: false, cleared: 0 };
  }
  const line: OjiFreeCleanupLog = { type: "scheduled", job: "oji-free-cleanup", ok: result.ok, cleared: result.cleared, ms: clock() - startedAt };
  log(JSON.stringify(line));
  return result;
}
