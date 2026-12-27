// Google マップの道具を付けるかの判定（app/lib/oji/maps-decision.ts。specs/025-oji-rag の research.md S-02、spec FR-018）。合成データだけを使う。
import { describe, expect, it } from "vitest";

import { shouldUseMapsTool } from "../app/lib/oji/maps-decision";

const SHOPS = [
  { id: 1, name: "架空酒場いち" },
  { id: 2, name: "にほ" },
];

describe("shouldUseMapsTool", () => {
  it("載せている店の店名が質問にあれば付ける", () => {
    expect(shouldUseMapsTool({ question: "架空酒場いちって何時まで？", shops: SHOPS, previousRecommendedIds: [] })).toBe(true);
  });

  it("3文字未満の店名では付けない", () => {
    expect(shouldUseMapsTool({ question: "にほって何時まで？", shops: SHOPS, previousRecommendedIds: [] })).toBe(false);
  });

  it("店選びの質問・雑談には付けない", () => {
    expect(shouldUseMapsTool({ question: "静かに飲める店ある？", shops: SHOPS, previousRecommendedIds: [1] })).toBe(false);
  });

  it("前の店を指す言葉があり、前の往復ですすめた店があれば付ける", () => {
    expect(shouldUseMapsTool({ question: "そこって予約いる？", shops: SHOPS, previousRecommendedIds: [1] })).toBe(true);
    expect(shouldUseMapsTool({ question: "Is that place open late?", shops: SHOPS, previousRecommendedIds: [1] })).toBe(true);
  });

  it("前の往復ですすめた店が無ければ、指す言葉があっても付けない", () => {
    expect(shouldUseMapsTool({ question: "そこって予約いる？", shops: SHOPS, previousRecommendedIds: [] })).toBe(false);
  });

  it("「そこそこ」は前の店を指す言葉にしない（PR #128 のレビューの指摘）", () => {
    expect(shouldUseMapsTool({ question: "そこそこ安い店ある？", shops: SHOPS, previousRecommendedIds: [1] })).toBe(false);
    expect(shouldUseMapsTool({ question: "そこそこ混んでる？そこって予約いる？", shops: SHOPS, previousRecommendedIds: [1] })).toBe(true);
  });
});
