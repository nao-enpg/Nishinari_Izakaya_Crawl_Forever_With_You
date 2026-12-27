// スマホのキーボードが出ている間の、見えている範囲の判定（app/lib/keyboard-area.ts。specs/022 の下のナビの R-03 と、おぢのシートで使う）。合成の値だけ。
import { describe, expect, it } from "vitest";

import { keyboardAreaOf } from "../app/lib/keyboard-area";

const OPEN = { textEntry: true, height: 480, offsetTop: 0, scale: 1, maxInnerHeight: 844 };

describe("keyboardAreaOf", () => {
  it("入力欄にフォーカスがあり、高さが最大の 75% 未満で、拡大していなければ、見えている範囲（上の位置と高さ）", () => {
    expect(keyboardAreaOf(OPEN)).toEqual({ top: 0, height: 480 });
    // iPhone は、欄を見せるために画面を上へずらす（offsetTop）
    expect(keyboardAreaOf({ ...OPEN, offsetTop: 210.4 })).toEqual({ top: 210, height: 480 });
  });

  it.each([
    ["入力欄にフォーカスが無い", { textEntry: false }],
    ["高さが 75% 以上（アドレスバーの出入り・パソコン）", { height: 640 }],
    ["拡大している", { scale: 1.5 }],
  ])("%s なら null", (_label, change) => {
    expect(keyboardAreaOf({ ...OPEN, ...change })).toBeNull();
  });
});
