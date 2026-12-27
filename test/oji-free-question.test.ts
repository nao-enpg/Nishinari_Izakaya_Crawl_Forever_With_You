// 自由に聞くの質問の整え方の単体テスト（app/lib/oji/free-question.ts。specs/025-oji-rag の research.md R-03、spec FR-005、tasks.md T002）
import { describe, expect, it } from "vitest";

import { normalizeFreeQuestion } from "../app/lib/oji/free-question";

describe("normalizeFreeQuestion", () => {
  it("前後の空白を除き、改行は残す", () => {
    expect(normalizeFreeQuestion("  静かな店\r\nある？  ")).toEqual({ ok: true, question: "静かな店\nある？" });
  });

  it("NFC にそろえる（濁点の結合文字）", () => {
    const decomposed = "か\u3099"; // が（分解）
    expect(normalizeFreeQuestion(decomposed)).toEqual({ ok: true, question: "が" });
  });

  it("改行のほかの制御文字を除く", () => {
    expect(normalizeFreeQuestion("立ち\u0007呑み\u200Bある？")).toEqual({ ok: true, question: "立ち呑みある？" });
  });

  it("空・空白だけ・見えない文字だけは invalid", () => {
    for (const value of ["", "   ", "\n\n", "\u3000", "\u200D", "\u3164"]) {
      expect(normalizeFreeQuestion(value)).toEqual({ ok: false, reason: "invalid" });
    }
  });

  it("文字列でないものは invalid", () => {
    for (const value of [null, undefined, 12, { q: "x" }, ["a"]]) {
      expect(normalizeFreeQuestion(value)).toEqual({ ok: false, reason: "invalid" });
    }
  });

  it("200 書記素までは通し、201 で invalid（絵文字の合成は1つに数える）", () => {
    const family = "👍🏽"; // 肌の色つき（2コードポイントで1書記素）
    expect(normalizeFreeQuestion("あ".repeat(200))).toEqual({ ok: true, question: "あ".repeat(200) });
    expect(normalizeFreeQuestion(family.repeat(200))).toEqual({ ok: true, question: family.repeat(200) });
    expect(normalizeFreeQuestion("あ".repeat(201))).toEqual({ ok: false, reason: "invalid" });
    expect(normalizeFreeQuestion(family.repeat(201))).toEqual({ ok: false, reason: "invalid" });
  });

  it("結合文字を重ねた長い値は UTF-16 の長さで止める", () => {
    expect(normalizeFreeQuestion("a" + "\u0301".repeat(3000))).toEqual({ ok: false, reason: "invalid" });
  });
});
