// 埋め込みの呼び出しの単体テスト（app/lib/oji/embedding-client.server.ts。specs/025-oji-rag の contracts/gemini.md の 1、tasks.md T007）。
// fetch を差し替える。想定の宛先のほかは失敗にする（書き忘れで本物を呼ばないように）。キーは偽の値か無し。
import { afterEach, describe, expect, it, vi } from "vitest";

import { embedBatch, embedQuery } from "../app/lib/oji/embedding-client.server";
import { OJI_EMBEDDING_DIMENSIONS } from "../app/lib/oji/embedding-codec";
import { OJI_EMBED_IMPORT_BATCH, OJI_EMBED_QUERY_TIMEOUT_MS } from "../app/lib/oji/limits";

const FAKE_KEY = "test-gemini-key";
const BASE = "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:";
const values = (seed: number) => Array.from({ length: OJI_EMBEDDING_DIMENSIONS }, (_, index) => ((index + seed) % 7) / 10);

type Captured = { url: string; init: RequestInit | undefined };
let captured: Captured[] = [];

function stubFetch(respond: (url: string) => Promise<Response> | Response): void {
  captured = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(BASE)) throw new Error(`想定していない宛先: ${url}`);
    captured.push({ url, init });
    return respond(url);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("embedQuery", () => {
  it("ヘッダーは2つだけ、768 次元を求め、値を返す", async () => {
    stubFetch(() => Response.json({ embedding: { values: values(1) } }));
    const result = await embedQuery("task: search result | query: 静かな店", FAKE_KEY, OJI_EMBED_QUERY_TIMEOUT_MS);
    expect(result).toEqual({ ok: true, values: values(1) });
    expect(captured).toHaveLength(1);
    expect(captured[0]?.url).toBe(`${BASE}embedContent`);
    const headers = new Headers(captured[0]?.init?.headers);
    expect(Array.from(headers.keys()).sort()).toEqual(["content-type", "x-goog-api-key"]);
    expect(headers.get("x-goog-api-key")).toBe(FAKE_KEY);
    const body = JSON.parse(String(captured[0]?.init?.body));
    expect(body).toEqual({
      model: "models/gemini-embedding-2",
      content: { parts: [{ text: "task: search result | query: 静かな店" }] },
      outputDimensionality: 768,
    });
  });

  it("キーが無いときは呼ばずに resting", async () => {
    stubFetch(() => Response.json({}));
    expect(await embedQuery("x", undefined, 1000)).toEqual({ ok: false, reason: "resting", status: null });
    expect(await embedQuery("x", "  ", 1000)).toEqual({ ok: false, reason: "resting", status: null });
    expect(captured).toHaveLength(0);
  });

  it("429 は resting、500 は failed", async () => {
    stubFetch(() => new Response("no", { status: 429 }));
    expect(await embedQuery("x", FAKE_KEY, 1000)).toEqual({ ok: false, reason: "resting", status: 429 });
    vi.restoreAllMocks();
    stubFetch(() => new Response("no", { status: 500 }));
    expect(await embedQuery("x", FAKE_KEY, 1000)).toEqual({ ok: false, reason: "failed", status: 500 });
  });

  it("打ち切りは timeout、通信の失敗は failed", async () => {
    stubFetch(() => {
      throw new DOMException("timed out", "TimeoutError");
    });
    expect(await embedQuery("x", FAKE_KEY, 1)).toEqual({ ok: false, reason: "timeout", status: null });
    vi.restoreAllMocks();
    stubFetch(() => {
      throw new TypeError("network");
    });
    expect(await embedQuery("x", FAKE_KEY, 1000)).toEqual({ ok: false, reason: "failed", status: null });
  });

  it("形の違う応答（次元が違う・数でない）は failed", async () => {
    for (const body of [{}, { embedding: { values: [1, 2, 3] } }, { embedding: { values: [...values(1).slice(1), "x"] } }]) {
      vi.restoreAllMocks();
      stubFetch(() => Response.json(body));
      expect(await embedQuery("x", FAKE_KEY, 1000)).toEqual({ ok: false, reason: "failed", status: 200 });
    }
  });
});

describe("embedBatch", () => {
  it("文ごとの要求をまとめて送り、順に値を返す", async () => {
    stubFetch(() => Response.json({ embeddings: [{ values: values(1) }, { values: values(2) }] }));
    const result = await embedBatch(["title: a | text: b", "title: c | text: d"], FAKE_KEY, 1000);
    expect(result).toEqual({ ok: true, vectors: [values(1), values(2)] });
    expect(captured[0]?.url).toBe(`${BASE}batchEmbedContents`);
    const body = JSON.parse(String(captured[0]?.init?.body));
    expect(body.requests).toHaveLength(2);
    expect(body.requests[1]).toEqual({ model: "models/gemini-embedding-2", content: { parts: [{ text: "title: c | text: d" }] }, outputDimensionality: 768 });
  });

  it("100 件を超えると呼ばずに failed。0 件は呼ばずに空", async () => {
    stubFetch(() => Response.json({}));
    expect(await embedBatch(Array.from({ length: OJI_EMBED_IMPORT_BATCH + 1 }, () => "x"), FAKE_KEY, 1000)).toEqual({
      ok: false,
      reason: "failed",
      status: null,
    });
    expect(await embedBatch([], FAKE_KEY, 1000)).toEqual({ ok: true, vectors: [] });
    expect(captured).toHaveLength(0);
  });

  it("数が合わない応答は failed", async () => {
    stubFetch(() => Response.json({ embeddings: [{ values: values(1) }] }));
    expect(await embedBatch(["a", "b"], FAKE_KEY, 1000)).toEqual({ ok: false, reason: "failed", status: 200 });
  });
});
