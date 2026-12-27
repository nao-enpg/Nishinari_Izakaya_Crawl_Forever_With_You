// embedding-client.server.ts の E2E のビルドだけの代わり（specs/025-oji-rag の research.md R-17、tasks.md T013）。
// vite.config.ts が、CLOUDFLARE_ENV が e2e のときだけ、~/lib/oji/embedding-client.server をこのファイルに替える。staging・本番・手元のビルドには入らない。
// - 外に通信しない（fetch を呼ばない）。キーを確かめない。本物と同じ名前の関数を出す
// - 決まった値（synthetic-embedding.ts。合成データのベクトルと同じ関数）を返す。文に「埋め込み失敗」があれば failed
// - 目印の値は gemini-client.e2e.server.ts と同じ（scripts/check-build-artifacts.ts が、staging・本番のビルドに無いことを確かめる）
import type { EmbedBatchResult, EmbedQueryResult } from "./embedding-client.server";
import { syntheticEmbedding } from "./synthetic-embedding";

export type { EmbedBatchResult, EmbedQueryResult, EmbeddingFailure } from "./embedding-client.server";

const OJI_GEMINI_E2E_STUB_MARKER = "__oji_gemini_e2e_stub__";

const FAIL_TEXTS = ["埋め込み失敗", "embedding failure"];

function stubMarker(): void {
  (globalThis as { __ojiEmbeddingE2eStub?: string }).__ojiEmbeddingE2eStub = OJI_GEMINI_E2E_STUB_MARKER;
}

export async function embedQuery(text: string, _apiKey: string | undefined, _timeoutMs: number): Promise<EmbedQueryResult> {
  stubMarker();
  if (FAIL_TEXTS.some((fail) => text.includes(fail))) return { ok: false, reason: "failed", status: 500 };
  return { ok: true, values: syntheticEmbedding(text) };
}

export async function embedBatch(texts: readonly string[], _apiKey: string | undefined, _timeoutMs: number): Promise<EmbedBatchResult> {
  stubMarker();
  return { ok: true, vectors: texts.map((text) => syntheticEmbedding(text)) };
}
