// 取り込みの最後に、おぢの検索用の店のベクトルを作る（specs/025-oji-rag の research.md S-06 の B・R-05・R-18、tasks.md T016b）。
//
//   pnpm migrate:import <env> --places               取り込みの最後に、ハッシュが変わった店とベクトルの無い店だけを作る
//   pnpm migrate:import <env> --embeddings           全店を作り直す（本番の最初の作成。取り込みはしない）
//   pnpm migrate:import <env> --places --embeddings  取り込みの後に、全店を作り直す
//
// - Gemini の API キーは環境変数 GEMINI_API_KEY（Nao の PC。リポジトリと .migration/ に置かない）。無ければこの段を飛ばして1行で知らせ、
//   取り込みは成功のまま（取りこぼしは毎時の定期処理が揃える）
// - 1回に 100 件まで batchEmbedContents を呼ぶ。失敗しても取り込みは成功のまま（1行で知らせる）
// - クチコミのベクトルは作らない（クチコミは書いたときと毎時の定期処理で作る）
// - 画面に出すのは件数と合否だけ（店名・本文・ベクトル・キーを出さない）
import {
  encodeVector,
  OJI_EMBEDDING_DIMENSIONS,
  OJI_EMBEDDING_MODEL,
  planEmbeddingWork,
  quantize,
  type PlanShop,
} from "../../../app/lib/oji/embedding-codec.ts";
import { sqlInt, sqlString } from "./import-sql.ts";

/** 1回に作る数（app/lib/oji/limits.ts の OJI_EMBED_IMPORT_BATCH と同じ） */
export const IMPORT_EMBED_BATCH = 100;
/** 1回の呼び出しの打ち切り（ミリ秒） */
const EMBED_TIMEOUT_MS = 60_000;

/** 読むだけの問い合わせ（文ごとの行）。失敗は null */
export type EmbeddingQuery = (sqls: readonly string[]) => Promise<unknown[][] | null>;

export type EmbeddingStepDeps = {
  query: EmbeddingQuery;
  /** 文をまとめて当てる（1つのまとまり）。当たれば true */
  apply: (statements: readonly string[]) => Promise<boolean>;
  apiKey: string | undefined;
  now: Date;
  print: (line: string) => void;
  /** 差し替え用（既定は globalThis.fetch） */
  fetch?: typeof fetch;
};

/** 店と、そのタグの名前と、今のハッシュを読む3文（行の順は import-embeddings のテストと合わせる） */
export const EMBEDDING_SOURCE_QUERIES = [
  `SELECT id, name, description FROM izakayas ORDER BY id`,
  `SELECT it.izakaya_id, t.name FROM izakaya_tags it JOIN tags t ON t.id = it.tag_id ORDER BY t.sort_order, t.id`,
  `SELECT izakaya_id, source_hash FROM oji_shop_embeddings`,
] as const;

/** 1つの数の並びが 768 個の数か */
function isVector(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === OJI_EMBEDDING_DIMENSIONS && value.every((item) => typeof item === "number" && Number.isFinite(item));
}

async function embedTexts(texts: readonly string[], apiKey: string, fetcher: typeof fetch): Promise<number[][] | null> {
  const headers = new Headers();
  headers.set("content-type", "application/json");
  headers.set("x-goog-api-key", apiKey);
  try {
    const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${OJI_EMBEDDING_MODEL}:batchEmbedContents`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: `models/${OJI_EMBEDDING_MODEL}`,
          content: { parts: [{ text }] },
          outputDimensionality: OJI_EMBEDDING_DIMENSIONS,
        })),
      }),
      signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
    });
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    const body = (await response.json()) as { embeddings?: { values?: unknown }[] };
    const vectors = (body.embeddings ?? []).map((item) => item?.values);
    if (vectors.length !== texts.length || !vectors.every(isVector)) return null;
    return vectors as number[][];
  } catch {
    return null;
  }
}

/** 店のベクトルを書く文（店の番号で一意。何度流しても同じ行。app/lib/oji/embeddings.server.ts の upsertShopEmbeddingStatement と同じ形） */
export function shopEmbeddingUpsertSql(izakayaId: number, hash: string, values: readonly number[], now: Date): string {
  const q = quantize(values);
  const stamp = now.toISOString().replace(/Z$/, "+00:00");
  return (
    `INSERT INTO "oji_shop_embeddings" ("izakaya_id", "source_hash", "vector", "scale", "created_at") ` +
    `SELECT ${sqlInt(izakayaId)}, ${sqlString(hash)}, ${sqlString(encodeVector(q.values))}, ${q.scale}, ${sqlString(stamp)} ` +
    `WHERE EXISTS (SELECT 1 FROM "izakayas" WHERE "id" = ${sqlInt(izakayaId)}) ` +
    `ON CONFLICT ("izakaya_id") DO UPDATE SET "source_hash" = excluded."source_hash", "vector" = excluded."vector", "scale" = excluded."scale", "created_at" = excluded."created_at"`
  );
}

/** 版を上げる文 */
export function bumpVersionSql(now: Date): string {
  const stamp = now.toISOString().replace(/Z$/, "+00:00");
  return `UPDATE "oji_embedding_state" SET "version" = "version" + 1, "updated_at" = ${sqlString(stamp)} WHERE "id" = 1`;
}

/**
 * 店のベクトルを作る段。取り込みの成否は変えない（何があっても例外を投げない）。作った数を返す（飛ばした・失敗したときは null）
 */
export async function runEmbeddingStep(deps: EmbeddingStepDeps, options: { rebuildAll: boolean }): Promise<number | null> {
  const { print } = deps;
  const apiKey = deps.apiKey?.trim() ?? "";
  if (apiKey === "") {
    print("== おぢの店のベクトル: GEMINI_API_KEY が無いので飛ばした（取り込みは成功のまま。毎時の定期処理が作る）");
    return null;
  }
  try {
    const rows = await deps.query(EMBEDDING_SOURCE_QUERIES);
    if (rows === null || rows.length !== EMBEDDING_SOURCE_QUERIES.length) {
      print("== おぢの店のベクトル: 店を読めなかったので飛ばした（取り込みは成功のまま。毎時の定期処理が作る）");
      return null;
    }
    const [shopRows, tagRows, hashRows] = rows as [
      { id: number; name: string; description: string | null }[],
      { izakaya_id: number; name: string }[],
      { izakaya_id: number; source_hash: string }[],
    ];
    const tags = new Map<number, string[]>();
    for (const row of tagRows) {
      const list = tags.get(row.izakaya_id);
      if (list) list.push(row.name);
      else tags.set(row.izakaya_id, [row.name]);
    }
    const shops: PlanShop[] = shopRows.map((row) => ({ id: row.id, name: row.name, description: row.description, tags: tags.get(row.id) ?? [] }));
    const plan = await planEmbeddingWork({
      shops,
      reviews: [],
      shopHashes: new Map(hashRows.map((row) => [row.izakaya_id, row.source_hash] as const)),
      reviewHashes: new Map(),
      rebuildAll: options.rebuildAll,
    });
    const items = plan.items.filter((item) => item.kind === "shop");
    if (items.length === 0) {
      print("== おぢの店のベクトル: 作り直す店は無い");
      return 0;
    }
    const statements: string[] = [];
    for (let i = 0; i < items.length; i += IMPORT_EMBED_BATCH) {
      const chunk = items.slice(i, i + IMPORT_EMBED_BATCH);
      const vectors = await embedTexts(
        chunk.map((item) => item.text),
        apiKey,
        deps.fetch ?? globalThis.fetch,
      );
      if (vectors === null) {
        print(`== おぢの店のベクトル: 埋め込みに失敗したので書かなかった（${items.length} 店。取り込みは成功のまま。毎時の定期処理が作る）`);
        return null;
      }
      chunk.forEach((item, index) => statements.push(shopEmbeddingUpsertSql(item.izakayaId, item.hash, vectors[index]!, deps.now)));
    }
    statements.push(bumpVersionSql(deps.now));
    if (!(await deps.apply(statements))) {
      print(`== おぢの店のベクトル: D1 に書けなかった（${items.length} 店。取り込みは成功のまま。毎時の定期処理が作る）`);
      return null;
    }
    print(`== おぢの店のベクトル: ${items.length} 店を作った`);
    return items.length;
  } catch {
    print("== おぢの店のベクトル: 予期しないエラーで飛ばした（取り込みは成功のまま。毎時の定期処理が作る）");
    return null;
  }
}
