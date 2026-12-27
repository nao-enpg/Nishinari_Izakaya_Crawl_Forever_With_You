// 取り込みの最後に店のベクトルを作る段のテスト（scripts/migrate/lib/import-embeddings.ts。specs/025-oji-rag の research.md S-06 の B・R-18、
// tasks.md T016b）。D1 の読み書きと埋め込みの呼び出しを差し替える（本物の Gemini を呼ばない）。
import { describe, expect, it } from "vitest";

import { OJI_EMBEDDING_DIMENSIONS, shopSourceText, sourceHash } from "../../../app/lib/oji/embedding-codec.ts";
import { syntheticEmbedding } from "../../../app/lib/oji/synthetic-embedding.ts";
import { EMBEDDING_SOURCE_QUERIES, IMPORT_EMBED_BATCH, runEmbeddingStep, type EmbeddingStepDeps } from "../lib/import-embeddings.ts";

const NOW = new Date("2026-12-27T03:00:00.000Z");
const FAKE_KEY = "test-gemini-key";

type Shop = { id: number; name: string; description: string | null };

function makeDeps(options: {
  shops: Shop[];
  tags?: { izakaya_id: number; name: string }[];
  hashes?: { izakaya_id: number; source_hash: string }[];
  apiKey?: string | undefined;
  readFails?: boolean;
  embedStatus?: number;
  applyOk?: boolean;
}) {
  const printed: string[] = [];
  const applied: string[][] = [];
  const embedCalls: string[][] = [];
  const deps: EmbeddingStepDeps = {
    query: async (sqls) => {
      expect(sqls).toEqual(EMBEDDING_SOURCE_QUERIES);
      if (options.readFails === true) return null;
      return [options.shops, options.tags ?? [], options.hashes ?? []];
    },
    apply: async (statements) => {
      applied.push([...statements]);
      return options.applyOk ?? true;
    },
    apiKey: "apiKey" in options ? options.apiKey : FAKE_KEY,
    now: NOW,
    print: (line) => printed.push(line),
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (!url.endsWith("/models/gemini-embedding-2:batchEmbedContents")) throw new Error(`想定していない宛先: ${url}`);
      expect(new Headers(init?.headers).get("x-goog-api-key")).toBe(FAKE_KEY);
      const body = JSON.parse(String(init?.body)) as { requests: { content: { parts: { text: string }[] }; outputDimensionality: number }[] };
      expect(body.requests.every((request) => request.outputDimensionality === OJI_EMBEDDING_DIMENSIONS)).toBe(true);
      const texts = body.requests.map((request) => request.content.parts[0]!.text);
      embedCalls.push(texts);
      if ((options.embedStatus ?? 200) !== 200) return new Response("no", { status: options.embedStatus });
      return Response.json({ embeddings: texts.map((text) => ({ values: syntheticEmbedding(text) })) });
    }) as typeof fetch,
  };
  return { deps, printed, applied, embedCalls };
}

const SHOPS: Shop[] = [
  { id: 1, name: "合成の店いち", description: "合成の紹介" },
  { id: 2, name: "合成の店に", description: null },
  { id: 3, name: "合成の店さん", description: "紹介" },
];

describe("runEmbeddingStep", () => {
  it("キーが無ければ飛ばして1行で知らせる（読まない・書かない）", async () => {
    const { deps, printed, applied } = makeDeps({ shops: SHOPS, apiKey: undefined });
    expect(await runEmbeddingStep(deps, { rebuildAll: false })).toBeNull();
    expect(printed).toEqual(["== おぢの店のベクトル: GEMINI_API_KEY が無いので飛ばした（取り込みは成功のまま。毎時の定期処理が作る）"]);
    expect(applied).toHaveLength(0);
  });

  it("ベクトルの無い店とハッシュの変わった店だけを作り、版を上げる", async () => {
    const unchanged = await sourceHash(shopSourceText({ name: "合成の店いち", description: "合成の紹介", tags: ["立ち呑み"] }));
    const { deps, printed, applied, embedCalls } = makeDeps({
      shops: SHOPS,
      tags: [{ izakaya_id: 1, name: "立ち呑み" }],
      hashes: [
        { izakaya_id: 1, source_hash: unchanged },
        { izakaya_id: 3, source_hash: "old" },
      ],
    });
    expect(await runEmbeddingStep(deps, { rebuildAll: false })).toBe(2);
    expect(embedCalls).toEqual([["title: 合成の店に | text: 合成の店に", "title: 合成の店さん | text: 紹介"]]);
    expect(applied).toHaveLength(1);
    expect(applied[0]).toHaveLength(3);
    expect(applied[0]![0]).toContain(`INSERT INTO "oji_shop_embeddings"`);
    expect(applied[0]![0]).toContain("ON CONFLICT");
    expect(applied[0]![2]).toContain(`UPDATE "oji_embedding_state"`);
    expect(printed).toEqual(["== おぢの店のベクトル: 2 店を作った"]);
    // 店名・紹介・ベクトルを画面に出さない
    expect(printed.join("\n")).not.toContain("合成の店");
  });

  it("rebuildAll なら、ハッシュが同じでも全店を作る", async () => {
    const hashes = await Promise.all(
      SHOPS.map(async (shop) => ({ izakaya_id: shop.id, source_hash: await sourceHash(shopSourceText({ ...shop, tags: [] })) })),
    );
    const none = makeDeps({ shops: SHOPS, hashes });
    expect(await runEmbeddingStep(none.deps, { rebuildAll: false })).toBe(0);
    expect(none.printed).toEqual(["== おぢの店のベクトル: 作り直す店は無い"]);
    const all = makeDeps({ shops: SHOPS, hashes });
    expect(await runEmbeddingStep(all.deps, { rebuildAll: true })).toBe(3);
  });

  it("1回に 100 店まで呼ぶ", async () => {
    const shops = Array.from({ length: IMPORT_EMBED_BATCH + 5 }, (_, i) => ({ id: i + 1, name: `合成${i + 1}`, description: null }));
    const { deps, embedCalls, applied } = makeDeps({ shops });
    expect(await runEmbeddingStep(deps, { rebuildAll: false })).toBe(105);
    expect(embedCalls.map((call) => call.length)).toEqual([100, 5]);
    expect(applied[0]).toHaveLength(106);
  });

  it("読めない・埋め込みの失敗・書けないときは、取り込みを失敗にせず1行で知らせる", async () => {
    const read = makeDeps({ shops: SHOPS, readFails: true });
    expect(await runEmbeddingStep(read.deps, { rebuildAll: false })).toBeNull();
    expect(read.printed[0]).toContain("店を読めなかった");

    const embed = makeDeps({ shops: SHOPS, embedStatus: 500 });
    expect(await runEmbeddingStep(embed.deps, { rebuildAll: false })).toBeNull();
    expect(embed.printed[0]).toContain("埋め込みに失敗したので書かなかった");
    expect(embed.applied).toHaveLength(0);

    const apply = makeDeps({ shops: SHOPS, applyOk: false });
    expect(await runEmbeddingStep(apply.deps, { rebuildAll: false })).toBeNull();
    expect(apply.printed[0]).toContain("D1 に書けなかった");
  });
});
