// クチコミを書いた後に、おぢの検索用のベクトルを作る（F25。specs/025-oji-rag の research.md R-05、data-model の 3、spec FR-020、tasks.md T039）。
// - 書く口（app/routes/izakaya-reviews.tsx）が、応答を待たせないよう cloudflare:workers の waitUntil に渡す
// - 作る文は INSERT … SELECT FROM izakaya_reviews（埋め込みを待つ間に消されたら行を作らない）。版を上げる文と同じ batch() に入れる
// - 失敗（キーが無い・Gemini の失敗・時間切れ・D1 の失敗）でも例外を投げない。書く操作は成功のまま、毎時の定期処理で揃える
// - クチコミの本文・番号はログに出さない
import { reviewSourceText, sourceHash } from "~/lib/oji/embedding-codec";
import { embedBatch } from "~/lib/oji/embedding-client.server";
import { bumpEmbeddingVersionStatement, readReviewSource, upsertReviewEmbeddingStatement } from "~/lib/oji/embeddings.server";
import { OJI_EMBED_SYNC_TIMEOUT_MS } from "~/lib/oji/limits";

/** 書いたクチコミのベクトルを作る。作ったら true。どの失敗でも false（例外を投げない） */
export async function embedNewReview(args: { db: D1Database; apiKey: string | undefined; reviewId: number; now: Date }): Promise<boolean> {
  try {
    const source = await readReviewSource(args.db, args.reviewId);
    if (source === null) return false;
    const text = reviewSourceText(source.shopName, source.body);
    const embedded = await embedBatch([text], args.apiKey, OJI_EMBED_SYNC_TIMEOUT_MS);
    if (!embedded.ok || embedded.vectors.length !== 1) return false;
    const hash = await sourceHash(text);
    const [upsert] = await args.db.batch([
      upsertReviewEmbeddingStatement(args.db, { reviewId: args.reviewId, hash, values: embedded.vectors[0]!, now: args.now }),
      bumpEmbeddingVersionStatement(args.db, args.now),
    ]);
    return (upsert?.meta.changes ?? 0) > 0;
  } catch {
    return false;
  }
}
