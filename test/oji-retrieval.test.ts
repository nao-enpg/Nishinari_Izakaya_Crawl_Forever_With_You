// 近さで店を選ぶ単体テスト（app/lib/oji/retrieval.ts。specs/025-oji-rag の research.md R-06・S-07、tasks.md T004）
import { describe, expect, it } from "vitest";

import { quantize } from "../app/lib/oji/embedding-codec";
import { rankShops, type EmbeddingRow } from "../app/lib/oji/retrieval";
import { nameKey, shopsNamedIn } from "../app/lib/oji/shop-names";

/** 1 の位置だけ値がある、長さ 1 の4次元のベクトル（近さを手で決められるように） */
function axis(index: number, weight = 1): number[] {
  const values = [0, 0, 0, 0];
  values[index] = weight;
  return values;
}
function mix(a: number, b: number, weightA: number): number[] {
  const values = [0, 0, 0, 0];
  values[a] = weightA;
  values[b] = Math.sqrt(1 - weightA * weightA);
  return values;
}
function shopRow(izakayaId: number, values: number[]): EmbeddingRow {
  const q = quantize(values);
  return { kind: "shop", izakayaId, reviewId: null, values: q.values, scale: q.scale };
}
function reviewRow(izakayaId: number, reviewId: number, values: number[]): EmbeddingRow {
  const q = quantize(values);
  return { kind: "review", izakayaId, reviewId, values: q.values, scale: q.scale };
}

const SHOPS = [
  { id: 1, name: "まるやま酒場" },
  { id: 2, name: "立ち呑みたまや" },
  { id: 3, name: "串カツ天" },
  { id: 4, name: "大" },
  { id: 5, name: "ホルモン 一番" },
];

const base = { shops: SHOPS, question: "静かな店", limit: 12, reviewsPerShop: 3 };

describe("rankShops", () => {
  it("店とクチコミの近さの大きいほうで並べる", () => {
    const rows = [shopRow(1, mix(0, 1, 0.5)), shopRow(2, axis(1)), reviewRow(2, 20, axis(0)), shopRow(3, mix(0, 1, 0.9))];
    const result = rankShops({ ...base, query: axis(0), rows });
    expect(result.map((item) => item.izakayaId)).toEqual([2, 3, 1]);
    expect(result[0]?.reviewIds).toEqual([20]);
  });

  it("同点は店の番号の小さい順", () => {
    const rows = [shopRow(3, axis(0)), shopRow(1, axis(0)), shopRow(2, axis(0))];
    expect(rankShops({ ...base, query: axis(0), rows }).map((item) => item.izakayaId)).toEqual([1, 2, 3]);
  });

  it("載せていない店（shops に無い店）を除く", () => {
    const rows = [shopRow(1, axis(0)), shopRow(99, axis(0)), reviewRow(98, 1, axis(0))];
    expect(rankShops({ ...base, query: axis(0), rows }).map((item) => item.izakayaId)).toEqual([1]);
  });

  it("limit 店まで", () => {
    const shops = Array.from({ length: 20 }, (_, index) => ({ id: index + 1, name: `店${index + 1}番目の店` }));
    const rows = shops.map((shop) => shopRow(shop.id, mix(0, 1, 1 - shop.id / 100)));
    const result = rankShops({ ...base, shops, query: axis(0), rows });
    expect(result).toHaveLength(12);
    expect(result.map((item) => item.izakayaId)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("1店のクチコミは近い順に3件まで", () => {
    const rows = [
      shopRow(1, axis(1)),
      reviewRow(1, 11, mix(0, 1, 0.2)),
      reviewRow(1, 12, mix(0, 1, 0.9)),
      reviewRow(1, 13, mix(0, 1, 0.5)),
      reviewRow(1, 14, mix(0, 1, 0.7)),
    ];
    expect(rankShops({ ...base, query: axis(0), rows })[0]?.reviewIds).toEqual([12, 14, 13]);
  });

  it("ベクトルが0件なら空", () => {
    expect(rankShops({ ...base, question: "まるやま酒場は？", query: axis(0), rows: [] })).toEqual([]);
  });

  it("質問に店名がそのまま入っている店は、近さにかかわらず先に入れる", () => {
    const shops = Array.from({ length: 15 }, (_, index) => ({ id: index + 1, name: `店${index + 1}番目の店` }));
    const rows = shops.map((shop) => shopRow(shop.id, mix(0, 1, 1 - shop.id / 100)));
    const result = rankShops({ ...base, shops, question: "店15番目の店 は何時まで？", query: axis(0), rows });
    expect(result[0]).toMatchObject({ izakayaId: 15, forced: true });
    expect(result).toHaveLength(12);
  });

  it("店名は NFKC にそろえ、空白を除いて比べる。3文字未満の店名は比べない", () => {
    expect(shopsNamedIn("ホルモン一番って開いてる？", SHOPS)).toEqual([5]);
    expect(shopsNamedIn("ﾏﾙﾔﾏ酒場", [{ id: 9, name: "マルヤマ酒場" }])).toEqual([9]);
    expect(shopsNamedIn("大きい店ある？", SHOPS)).toEqual([]);
    expect(nameKey("Ａ Ｂ ｃ")).toBe("abc");
  });

  it("前の往復ですすめた店と、前の質問の店名を入れる。12店を超えたら新しい往復のものを残す", () => {
    const shops = Array.from({ length: 30 }, (_, index) => ({ id: index + 1, name: `店${index + 1}番目の店` }));
    const rows = shops.map((shop) => shopRow(shop.id, axis(0)));
    const previous = [
      { question: "店30番目の店 はどう？", recommendedIds: [21, 22, 23] }, // 2往復目（新しい）
      { question: "静かな店", recommendedIds: [24, 25, 26, 27, 28, 29, 20, 19, 18] }, // 1往復目
    ];
    const result = rankShops({ ...base, shops, question: "そこは何時まで？", previous, query: axis(0), rows });
    expect(result).toHaveLength(12);
    expect(result.every((item) => item.forced)).toBe(true);
    expect(result.map((item) => item.izakayaId)).toEqual([21, 22, 23, 30, 24, 25, 26, 27, 28, 29, 20, 19]);
  });

  it("必ず入れる店にベクトルが無くても入れる（クチコミは空）", () => {
    const rows = [shopRow(1, axis(0))];
    const result = rankShops({ ...base, question: "串カツ天 は？", query: axis(0), rows });
    expect(result[0]).toEqual({ izakayaId: 3, score: -Infinity, reviewIds: [], forced: true });
    expect(result[1]?.izakayaId).toBe(1);
  });
});
