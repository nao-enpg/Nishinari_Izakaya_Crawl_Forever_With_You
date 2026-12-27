// 検索用のベクトルの縮め方と元の文の単体テスト（app/lib/oji/embedding-codec.ts。specs/025-oji-rag の research.md S-04・R-05、
// contracts/gemini.md の 1、tasks.md T003）
import { describe, expect, it } from "vitest";

import {
  decodeVector,
  dotQuantized,
  encodeVector,
  OJI_EMBEDDING_DIMENSIONS,
  quantize,
  queryText,
  reviewSourceText,
  shopSourceText,
  sourceHash,
} from "../app/lib/oji/embedding-codec";

/** 決まった種の乱数で、長さ 1 の 768 個の値を作る */
function syntheticVector(seed: number): Float32Array {
  let state = seed >>> 0;
  const out = new Float32Array(OJI_EMBEDDING_DIMENSIONS);
  let norm = 0;
  for (let i = 0; i < out.length; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const value = state / 0xffffffff - 0.5;
    out[i] = value;
    norm += value * value;
  }
  const length = Math.sqrt(norm);
  for (let i = 0; i < out.length; i += 1) out[i] = (out[i] ?? 0) / length;
  return out;
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] ?? 0) * (b[i] ?? 0);
  return sum;
}

describe("quantize・encodeVector・decodeVector", () => {
  it("768 個の往復で、内積の誤差が小さい", () => {
    const a = syntheticVector(1);
    const b = syntheticVector(2);
    const q = quantize(a);
    const decoded = decodeVector(encodeVector(q.values));
    expect(decoded).not.toBeNull();
    expect(Math.abs(dotQuantized(decoded!, q.scale, b) - dot(a, b))).toBeLessThan(0.01);
    expect(Math.abs(dotQuantized(decoded!, q.scale, a) - 1)).toBeLessThan(0.01);
  });

  it("base64 は 1,024 文字（768 バイト）", () => {
    expect(encodeVector(quantize(syntheticVector(3)).values)).toHaveLength(1024);
  });

  it("全部 0 は倍率 0・値も 0", () => {
    const q = quantize(new Float32Array(OJI_EMBEDDING_DIMENSIONS));
    expect(q.scale).toBe(0);
    expect(Array.from(q.values).every((value) => value === 0)).toBe(true);
    expect(dotQuantized(q.values, q.scale, syntheticVector(4))).toBe(0);
  });

  it("値は −127〜127 に収まる", () => {
    const q = quantize([1, -1, 0.5, -0.25]);
    expect(Array.from(q.values)).toEqual([127, -127, 64, -32]);
  });

  it("形の合わない文字は null", () => {
    expect(decodeVector("%%%")).toBeNull();
    expect(decodeVector(btoa("abc"))).toBeNull();
  });

  it("縮める前と後で、上位12件がほぼ同じ（合成の 250 件）", () => {
    const rows = Array.from({ length: 250 }, (_, index) => syntheticVector(100 + index));
    const query = syntheticVector(9);
    const exact = rows.map((row, index) => ({ index, score: dot(row, query) })).sort((x, y) => y.score - x.score).slice(0, 12);
    const approx = rows
      .map((row, index) => {
        const q = quantize(row);
        return { index, score: dotQuantized(q.values, q.scale, query) };
      })
      .sort((x, y) => y.score - x.score)
      .slice(0, 12);
    const overlap = exact.filter((item) => approx.some((other) => other.index === item.index)).length;
    expect(overlap).toBeGreaterThanOrEqual(10);
  });
});

describe("元の文", () => {
  it("店: 紹介とタグがあれば両方、空の項目は入れない", () => {
    expect(shopSourceText({ name: "まるやま", description: "串カツの店", tags: ["立ち呑み", "串カツ"] })).toBe(
      "title: まるやま | text: 串カツの店 タグ: 立ち呑み、串カツ",
    );
    expect(shopSourceText({ name: "まるやま", description: "  ", tags: ["立ち呑み"] })).toBe("title: まるやま | text: タグ: 立ち呑み");
    expect(shopSourceText({ name: "まるやま", description: null, tags: [] })).toBe("title: まるやま | text: まるやま");
  });

  it("クチコミ: 店名と本文だけ", () => {
    expect(reviewSourceText("まるやま", " 安くてうまい ")).toBe("title: まるやま | text: 安くてうまい");
  });

  it("質問: 今の質問と前の質問（新しい順）", () => {
    expect(queryText("そこは何時まで？", ["静かな店ある？"])).toBe("task: search result | query: そこは何時まで？ 静かな店ある？");
    expect(queryText("静かな店ある？")).toBe("task: search result | query: 静かな店ある？");
  });
});

describe("sourceHash", () => {
  it("同じ文は同じ、モデル名・次元・文が変わると変わる", async () => {
    const base = await sourceHash("title: a | text: b");
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(await sourceHash("title: a | text: b")).toBe(base);
    expect(await sourceHash("title: a | text: c")).not.toBe(base);
    expect(await sourceHash("title: a | text: b", "other-model")).not.toBe(base);
    expect(await sourceHash("title: a | text: b", undefined, 256)).not.toBe(base);
  });
});
