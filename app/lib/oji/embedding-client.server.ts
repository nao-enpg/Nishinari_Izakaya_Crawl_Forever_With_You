// 埋め込みの呼び出し（specs/025-oji-rag の contracts/gemini.md の 1、research.md S-04・R-04・R-05）。
// - SDK を足さず、fetch で REST の embedContent（質問）と batchEmbedContents（店とクチコミ）を呼ぶ。ヘッダーは content-type と
//   x-goog-api-key の2つだけ（新しい Headers で作る。Cookie・Authorization・ブラウザの値を付けない）
// - 受けるのは元の文（embedding-codec.ts の queryText・shopSourceText・reviewSourceText で作った文）とキーだけ。ユーザー・セッション・要求の型と値は読まない
// - 結果: キーが無い → 呼ばずに resting、429 → resting、打ち切り → timeout、ほかの 4xx・5xx・通信の失敗・形の違う応答 → failed（状態の番号だけ持つ）
// - E2E のビルドでは、vite.config.ts の別名でこのファイルが embedding-client.e2e.server.ts に替わる（読み込みの書き方は `~/lib/oji/embedding-client.server` の1つだけ）
import { OJI_EMBEDDING_DIMENSIONS, OJI_EMBEDDING_MODEL } from "./embedding-codec";
import { OJI_EMBED_IMPORT_BATCH } from "./limits";

const ENDPOINT_BASE = "https://generativelanguage.googleapis.com/v1beta/models/";

export type EmbeddingFailure = { ok: false; reason: "resting" | "timeout" | "failed"; status: number | null };
export type EmbedQueryResult = { ok: true; values: number[] } | EmbeddingFailure;
export type EmbedBatchResult = { ok: true; vectors: number[][] } | EmbeddingFailure;

/** 768 個の数か（形の確かめ） */
function readValues(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length !== OJI_EMBEDDING_DIMENSIONS) return null;
  for (const item of value) if (typeof item !== "number" || !Number.isFinite(item)) return null;
  return value as number[];
}

function contentOf(text: string) {
  return { model: `models/${OJI_EMBEDDING_MODEL}`, content: { parts: [{ text }] }, outputDimensionality: OJI_EMBEDDING_DIMENSIONS };
}

async function post(apiKey: string, method: "embedContent" | "batchEmbedContents", body: unknown, timeoutMs: number) {
  const headers = new Headers();
  headers.set("content-type", "application/json");
  headers.set("x-goog-api-key", apiKey);
  try {
    const response = await fetch(`${ENDPOINT_BASE}${OJI_EMBEDDING_MODEL}:${method}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 429) {
      await response.body?.cancel().catch(() => {});
      return { ok: false as const, reason: "resting" as const, status: 429 };
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      return { ok: false as const, reason: "failed" as const, status: response.status };
    }
    return { ok: true as const, body: (await response.json()) as unknown };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { ok: false as const, reason: timedOut ? ("timeout" as const) : ("failed" as const), status: null };
  }
}

/** 質問を1つ埋め込む */
export async function embedQuery(text: string, apiKey: string | undefined, timeoutMs: number): Promise<EmbedQueryResult> {
  const key = apiKey?.trim() ?? "";
  if (key === "") return { ok: false, reason: "resting", status: null };
  const result = await post(key, "embedContent", contentOf(text), timeoutMs);
  if (!result.ok) return result;
  const embedding = (result.body as { embedding?: { values?: unknown } } | null)?.embedding;
  const values = readValues(embedding?.values);
  return values === null ? { ok: false, reason: "failed", status: 200 } : { ok: true, values };
}

/** 店とクチコミの文をまとめて埋め込む（1回に OJI_EMBED_IMPORT_BATCH 件まで。超えたら呼ばずに failed） */
export async function embedBatch(texts: readonly string[], apiKey: string | undefined, timeoutMs: number): Promise<EmbedBatchResult> {
  const key = apiKey?.trim() ?? "";
  if (key === "") return { ok: false, reason: "resting", status: null };
  if (texts.length === 0) return { ok: true, vectors: [] };
  if (texts.length > OJI_EMBED_IMPORT_BATCH) return { ok: false, reason: "failed", status: null };
  const result = await post(key, "batchEmbedContents", { requests: texts.map(contentOf) }, timeoutMs);
  if (!result.ok) return result;
  const embeddings = (result.body as { embeddings?: unknown } | null)?.embeddings;
  if (!Array.isArray(embeddings) || embeddings.length !== texts.length) return { ok: false, reason: "failed", status: 200 };
  const vectors: number[][] = [];
  for (const item of embeddings) {
    const values = readValues((item as { values?: unknown } | null)?.values);
    if (values === null) return { ok: false, reason: "failed", status: 200 };
    vectors.push(values);
  }
  return { ok: true, vectors };
}
