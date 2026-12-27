// 質問の中の店名を探す決まり（app/lib/oji/shop-names.ts。specs/025-oji-rag の research.md S-02。2026-12-27 Nao「略した店名でも答えてほしい」）。
// 店名は全部、合成（架空）のもの
import { describe, expect, it } from "vitest";

import { nameKey, shopsNamedIn } from "../app/lib/oji/shop-names";

const SHOPS = [
  { id: 1, name: "大衆酒場 かぜ&かぜ" },
  { id: 2, name: "ホルモン カクウマル 本店" },
  { id: 3, name: "合成酒店" },
  { id: 4, name: "西成酒場 架空屋 本店" },
  { id: 5, name: "どて焼 架空屋" },
  { id: 6, name: "スタンド千架１号店" },
  { id: 7, name: "スタンド千架2号店" },
  { id: 8, name: "立ち呑み グルメ" },
  { id: 9, name: "架空町 公衆トイレ" },
  { id: 10, name: "喫茶 通天閣" },
  { id: 11, name: "架空屋珈琲" },
  { id: 12, name: "立ち飲み 銀架" },
  { id: 13, name: "KAKUUDO CURRY&RICE" },
  { id: 14, name: "居酒屋 なごり" },
  { id: 15, name: "どん" },
  { id: 16, name: "西成ピコピコ" },
  { id: 17, name: "西成ホルモン【ピポパ】" },
  { id: 18, name: "酒の架空穴" },
  { id: 19, name: "opencafe 架空亭" },
];
const named = (question: string) => shopsNamedIn(question, SHOPS);

describe("登録どおりの店名", () => {
  it("NFKC にそろえ、空白を除いて比べる。聞き方は問わない", () => {
    expect(named("ホルモン　ｶｸｳﾏﾙ本店 みたいな店ある？")).toEqual([2]);
    expect(nameKey("Ａ Ｂ ｃ")).toBe("abc");
  });

  it("長い店名の中に含まれる短い店名は、別の店として数えない", () => {
    const shops = [
      { id: 1, name: "架空屋" },
      { id: 2, name: "架空屋珈琲" },
    ];
    expect(shopsNamedIn("架空屋珈琲は何時まで？", shops)).toEqual([2]);
    expect(shopsNamedIn("架空屋は何時まで？", shops)).toEqual([1]);
    expect(shopsNamedIn("架空屋と架空屋珈琲は何時まで？", shops)).toEqual([1, 2]);
  });

  it("「立ち飲み」「立ち呑み」「立呑み」の書き方の違いは、同じとみなす", () => {
    for (const name of ["立ち呑みグルメ", "立ち飲みグルメ", "立呑み グルメ"]) expect(named(`${name}は何時まで？`)).toEqual([8]);
  });
});

describe("略した店名", () => {
  it.each([
    ["業種の言葉を略す", "かぜ&かぜは何時まで開いてる？", [1]],
    ["記号も略す", "かぜかぜって定休日いつ？", [1]],
    ["前と後ろを略す", "カクウマルは何時まで？", [2]],
    ["後ろだけ略す", "ホルモンカクウマルの営業時間は？", [2]],
    ["「酒店」を略した2文字", "合成って何曜日が休み？", [3]],
    ["2文字の漢字", "銀架は今日やってる？", [12]],
    ["ひらがな", "なごりってどんな店？", [14]],
    ["英字", "What time does Kakuudo close?", [13]],
    ["名前だけを聞く", "カクウマルは？", [2]],
    ["地域を頭に付ける（空白あり）", "西成 銀架は何時まで？", [12]],
    ["地域を頭に付ける（空白なし）", "西成銀架は何時まで？", [12]],
    ["地域を頭に付ける（の）", "西成のカクウマルは何時まで？", [2]],
    ["地域から始まる店名", "ピコピコは何時まで？", [16]],
  ])("%s: %s", (_label, question, expected) => {
    expect(named(question)).toEqual(expected);
  });

  it("助詞で始まる・終わる切れ端は、略した店名にしない", () => {
    expect(shopsNamedIn("の架空穴は何時まで？", [{ id: 1, name: "酒の架空穴" }])).toEqual([]);
    expect(shopsNamedIn("架空人のは何時まで？", [{ id: 1, name: "架空人の居酒屋" }])).toEqual([]);
    // 「と」から始まる名前そのものは使う
    expect(shopsNamedIn("とかくうは何時まで？", [{ id: 1, name: "居酒屋 とかくう" }])).toEqual([1]);
  });

  it("同じ略し方の店が複数あれば全部（3店まで）", () => {
    expect(named("千架は何時まで？")).toEqual([6, 7]);
    expect(named("架空屋は何時まで？")).toEqual([4, 5, 11]);
    const many = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, name: `合成町${i + 1}号店` }));
    expect(shopsNamedIn("合成町は何時まで？", many)).toEqual([]);
  });

  it.each([
    ["店選びの質問", "カクウマルみたいに朝から開いてる店ある？"],
    ["店のことを聞いていない", "カクウマルが好き"],
    ["一般的な言葉だけ", "グルメは何時まで？"],
    ["業種の言葉だけ", "ホルモンは何時まで食べられる？"],
    ["地域だけ", "西成は何時まで飲める？"],
    ["地域と業種の言葉だけ", "西成ホルモンはどこ？"],
    ["英語の open", "What time does it open?"],
    ["目印の名前", "通天閣は何時まで？"],
    ["トイレの場所の町名", "架空町は何時まで？"],
    ["別の言葉の一部（後ろ）", "合成写真はどこ？"],
    ["別の言葉の一部（前）", "大合成は何時まで？"],
    ["ひらがな2文字の店名", "どんは何時まで？"],
    ["雑談", "今日はどこも寒いね"],
  ])("調べない — %s: %s", (_label, question) => {
    expect(named(question)).toEqual([]);
  });
});
