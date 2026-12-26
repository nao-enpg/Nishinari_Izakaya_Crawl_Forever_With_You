// 検索用のベクトルを揃える定期処理（specs/025-oji-rag の research.md R-05・R-12・S-06、spec FR-020、tasks.md T016）。
// workers/app.ts の scheduled が、座標の更新・期限切れのセッションの削除の後に呼ぶ（同じ Cron。毎時 23 分 UTC）。
// - ハッシュが変わった・ベクトルが無い店とクチコミを、1回に 20 件まで batchEmbedContents で作る（店 → クチコミ、番号の小さい順）。
//   元のクチコミが無くなった行は消す。どれかを変えたら同じ batch() で版を上げる。変わりが無ければ埋め込みを呼ばない
// - 例外を外に投げない。埋め込み・D1 の失敗は ok: false の1行で終える（エラーの文・店の番号・本文・ベクトルは出さない。FR-025）
// - ログは1回に1行の JSON（type・job・ok・created・deleted・remaining・reason・ms）
import { embedBatch } from "~/lib/oji/embedding-client.server";
import { planEmbeddingWork } from "~/lib/oji/embedding-codec";
import {
  bumpEmbeddingVersionStatement,
  deleteOrphanReviewEmbeddingStatement,
  readEmbeddingSources,
  upsertReviewEmbeddingStatement,
  upsertShopEmbeddingStatement,
} from "~/lib/oji/embeddings.server";
import { OJI_EMBED_SYNC_BATCH, OJI_EMBED_SYNC_TIMEOUT_MS } from "~/lib/oji/limits";

export type EmbeddingsSyncLog = {
  type: "scheduled";
  job: "oji-embeddings";
  ok: boolean;
  /** 作った・作り直したベクトルの数 */
  created: number;
  /** 消した行の数（元のクチコミが無い行） */
  deleted: number;
  /** この回で作らずに残った数（次の回に作る） */
  remaining: number;
  /** 失敗の種類（ok のときは無し） */
  reason?: "resting" | "timeout" | "failed" | "db";
  ms: number;
};

export type EmbeddingsSyncInput = {
  db: D1Database;
  apiKey: string | undefined;
  now: Date;
  log?: (line: string) => void;
  clock?: () => number;
  /** 1回に作る数（テストで変える。既定は 20） */
  batchSize?: number;
};

export type EmbeddingsSyncResult = { ok: boolean; created: number; deleted: number; remaining: number };

export async function syncOjiEmbeddings({
  db,
  apiKey,
  now,
  log = console.log,
  clock = Date.now,
  batchSize = OJI_EMBED_SYNC_BATCH,
}: EmbeddingsSyncInput): Promise<EmbeddingsSyncResult> {
  const startedAt = clock();
  const finish = (result: EmbeddingsSyncResult, reason?: EmbeddingsSyncLog["reason"]): EmbeddingsSyncResult => {
    const line: EmbeddingsSyncLog = { type: "scheduled", job: "oji-embeddings", ok: result.ok, created: result.created, deleted: result.deleted, remaining: result.remaining, ms: 0 };
    if (reason !== undefined) line.reason = reason;
    line.ms = clock() - startedAt;
    log(JSON.stringify(line));
    return result;
  };

  let plan: Awaited<ReturnType<typeof planEmbeddingWork>>;
  try {
    plan = await planEmbeddingWork(await readEmbeddingSources(db));
  } catch {
    return finish({ ok: false, created: 0, deleted: 0, remaining: 0 }, "db");
  }

  const batch = plan.items.slice(0, batchSize);
  const remainingAfter = plan.items.length - batch.length;
  let vectors: number[][] = [];
  if (batch.length > 0) {
    const embedded = await embedBatch(
      batch.map((item) => item.text),
      apiKey,
      OJI_EMBED_SYNC_TIMEOUT_MS,
    );
    if (!embedded.ok) {
      // 埋め込みが失敗しても、消し損ねの行だけは消す
      const deleted = await deleteOrphans(db, plan.orphanReviewIds, now);
      return finish({ ok: false, created: 0, deleted: deleted ?? 0, remaining: plan.items.length }, embedded.reason);
    }
    vectors = embedded.vectors;
  }
  if (batch.length === 0 && plan.orphanReviewIds.length === 0) return finish({ ok: true, created: 0, deleted: 0, remaining: 0 });

  const statements: D1PreparedStatement[] = [];
  batch.forEach((item, index) => {
    const values = vectors[index] ?? [];
    statements.push(
      item.kind === "shop"
        ? upsertShopEmbeddingStatement(db, { izakayaId: item.izakayaId, hash: item.hash, values, now })
        : upsertReviewEmbeddingStatement(db, { reviewId: item.reviewId, hash: item.hash, values, now }),
    );
  });
  for (const reviewId of plan.orphanReviewIds) statements.push(deleteOrphanReviewEmbeddingStatement(db, reviewId));
  statements.push(bumpEmbeddingVersionStatement(db, now));
  try {
    const results = await db.batch(statements);
    const deleted = results
      .slice(batch.length, batch.length + plan.orphanReviewIds.length)
      .reduce((sum, result) => sum + (result.meta.changes ?? 0), 0);
    return finish({ ok: true, created: batch.length, deleted, remaining: remainingAfter });
  } catch {
    return finish({ ok: false, created: 0, deleted: 0, remaining: plan.items.length }, "db");
  }
}

async function deleteOrphans(db: D1Database, reviewIds: readonly number[], now: Date): Promise<number | null> {
  if (reviewIds.length === 0) return 0;
  try {
    const results = await db.batch([...reviewIds.map((id) => deleteOrphanReviewEmbeddingStatement(db, id)), bumpEmbeddingVersionStatement(db, now)]);
    return results.slice(0, reviewIds.length).reduce((sum, result) => sum + (result.meta.changes ?? 0), 0);
  } catch {
    return null;
  }
}
