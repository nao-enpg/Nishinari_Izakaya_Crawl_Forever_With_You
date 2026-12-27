// gemini-client.server.ts の E2E のビルドだけの代わり（specs/010-oji-consult の contracts/gemini.md の 5、data-model.md の 6、tasks.md T018）。
// vite.config.ts が、CLOUDFLARE_ENV が e2e のときだけ、~/lib/oji/gemini-client.server をこのファイルに替える。staging・本番・手元のビルドには入らない。
// - 外に通信しない（fetch を呼ばない）。キーを確かめない（e2e の vars にキーは無い）。本物と同じ名前の関数（callGemini）と定数を出す
// - 見てよいのは OjiPromptInput の全部（locale・step・questionNo・turns の答えの文・izakayas）だけ。ほかは見ない
// - 決まった答え: 言語に合わせたあいさつ・質問・選択肢。recommend では、渡された店のうち番号の小さい2店。決まったトークンの数
// - 1問目の選択肢に「失敗する」「遅れる」「形が崩れる」を含め、直前の答えがそれなら、それぞれ failed・待たずに timeout・検査に合わない答え（failed）にする
// - 目印の値は、実行時に使う（globalThis に置く。使わない値は、ビルドで縮めるときに消えうるため）。scripts/check-build-artifacts.ts の同じ値と、
//   文字のまま合わせる（共有のモジュールにしない。scripts/test/check-build-artifacts.test.ts が一致を確かめる）
// - 本物のモジュール（gemini-client.server.ts）から値を読み込まない（読み込むと、E2E のビルドに本物の呼び出しが入る）。型だけを読む
// F11（specs/011-oji-variety の data-model.md の 6、contracts/gemini.md の 5、tasks.md T021）で足したもの。見てよいのは step・mode・questionNo・
// 答えの文・izakayas の番号と、選択肢の数（choiceCount）・題材の名前（topic）・反応を求めるか（wantReaction）
// - 選択肢の数を渡されたら、その数の選択肢を返し、試しの答えを先頭に置く（1問目は「失敗する」「遅れる」「形が崩れる」、2・3問目は「反応を崩す」）。
//   題材を渡されたら、質問の文に題材の名前を入れる。渡されないときは F10 の答えのまま
// - 反応を求められたら反応の一言を返す。直前の答えが「反応を崩す」なら、反応だけ検査に合わない答え（URL を含む）にする
// - mode が pick なら、渡された店のうち番号の最も小さい1店。others なら、渡された店（すすめた店を除いた一覧）のうち番号の小さい2店。
//   ただし others で、3問目の答えが試しの答え「ほかは無し」なら 0 店（none）にする（3問目の選択肢は「反応を崩す」「ほかは無し」が先頭）
// - 答えは本物と同じ検査（output.server.ts）に通す（おまかせの文の追加と、反応の検査も本物と同じ）
import type { OjiFreePromptInput } from "./free-prompt.server";
import type { FreeGeminiCallResult, FreeMapsCallResult, GeminiCallResult, GeminiCheckOptions, GeminiConfig, GeminiUsage } from "./gemini-client.server";
import { parseFreeOutput, parseQuestionOutput, parseRecommendOutput } from "./output.server";
import type { OjiPromptInput } from "./prompt.server";

export type { FreeGeminiCallResult, FreeMapsCallResult, GeminiCallResult, GeminiCheckOptions, GeminiConfig, GeminiUsage, OjiGeminiOutput, OjiMapsSource } from "./gemini-client.server";

const OJI_GEMINI_E2E_STUB_MARKER = "__oji_gemini_e2e_stub__";

/** 本物と同じ値（打ち切りのミリ秒）。差し替えは待たない */
export const GEMINI_TIMEOUT_MS = 8_000;

/** 決まったトークンの数 */
const STUB_USAGE: GeminiUsage = { inputTokens: 1_000, outputTokens: 100 };

/** 直前の答えで動きを変える選択肢（日本語と英語） */
const FAIL_ANSWERS = new Set(["失敗する", "Fail"]);
const DELAY_ANSWERS = new Set(["遅れる", "Delay"]);
const BROKEN_ANSWERS = new Set(["形が崩れる", "Break the format"]);
/** 直前の答えで、反応だけを検査に合わない答えにする選択肢（F11） */
const BROKEN_REACTION_ANSWERS = new Set(["反応を崩す", "Break the reaction"]);
/** 3問目の答えがこれなら、ほかの店も（others）は 0 店（none）にする */
const NO_OTHERS_ANSWERS = new Set(["ほかは無し", "No others"]);

const TEXT = {
  ja: {
    greeting: "やあ、おぢだヨ😎🍺 さっき、どて焼き、食べてきたトコ😋",
    questions: { 1: "何人で、呑むのカナ⁉️😃", 2: "お腹は、どれくらい、空いてるカナ？🍢💦", 3: "お店の、雰囲気は、どうするカナ？🤔" },
    firstChoices: ["ひとり", "2〜3人", "失敗する", "遅れる", "形が崩れる"],
    choices: { 2: ["がっつり食べたい", "つまみ程度", "呑むだけ"], 3: ["静かなお店", "にぎやかなお店"] },
    intro: "それなら、この2軒が、いいと思うヨ😎👍",
    reasons: ["立ち呑みで、サクッと、いけるヨ😃", "つまみが、うまいんダ🍺🍺"],
    // ここから F11
    /** 選択肢の数を渡されたときの選択肢（先頭が試しの答え。数の分だけ先頭から使う） */
    countedChoices: {
      1: ["失敗する", "遅れる", "形が崩れる", "ひとり", "2〜3人"],
      2: ["反応を崩す", "がっつり食べたい", "つまみ程度", "呑むだけ", "あとで決める"],
      3: ["反応を崩す", "ほかは無し", "静かなお店", "にぎやかなお店", "どちらでも"],
    },
    topicQuestion: (topic: string) => `${topic}は、どうするカナ？🤔`,
    reaction: "いいネ😎 わかったヨ🍺",
    pickIntro: "今日は、おぢの、きまぐれで、ここにしたヨ😎",
    othersIntro: "ほかにも、このお店が、あるヨ😃",
  },
  en: {
    greeting: "Hey, it's Oji 😎🍺 Just had some doteyaki lol",
    questions: { 1: "How many of you are drinking? 😃", 2: "How hungry are you? 🍢", 3: "What kind of vibe do you want? 🤔" },
    firstChoices: ["Just me", "Two or three", "Fail", "Delay", "Break the format"],
    choices: { 2: ["Very hungry", "Just snacks", "Only drinks"], 3: ["Quiet", "Lively"] },
    intro: "Then these two should be good 😎👍",
    reasons: ["Quick standing bar, easy to drop in 😃", "The snacks are great 🍺"],
    countedChoices: {
      1: ["Fail", "Delay", "Break the format", "Just me", "Two or three"],
      2: ["Break the reaction", "Very hungry", "Just snacks", "Only drinks", "Decide later"],
      3: ["Break the reaction", "No others", "Quiet", "Lively", "Either"],
    },
    topicQuestion: (topic: string) => `What about ${topic}? 🤔`,
    reaction: "Nice 😎 Got it 🍺",
    pickIntro: "Today it's Oji's whim: this one 😎",
    othersIntro: "Here are some more 😃",
  },
} as const;

/** 本物の検査に通した答えを、呼び出しの結果にする（合わなければ failed） */
function checked(output: Extract<GeminiCallResult, { ok: true }>["output"] | null): GeminiCallResult {
  return output === null ? { ok: false, reason: "failed", status: 200, usage: STUB_USAGE } : { ok: true, status: 200, output, usage: STUB_USAGE };
}

/** E2E の決まった答えを返す（外に通信しない） */
export async function callGemini(input: OjiPromptInput, _config: GeminiConfig, options: GeminiCheckOptions = {}): Promise<GeminiCallResult> {
  (globalThis as { __ojiGeminiE2eStub?: string }).__ojiGeminiE2eStub = OJI_GEMINI_E2E_STUB_MARKER;
  const text = TEXT[input.locale === "en" ? "en" : "ja"];
  const lastAnswer = input.turns.at(-1)?.answer ?? "";

  if (FAIL_ANSWERS.has(lastAnswer)) return { ok: false, reason: "failed", status: 500, usage: { inputTokens: 0, outputTokens: 0 } };
  if (DELAY_ANSWERS.has(lastAnswer)) return { ok: false, reason: "timeout", status: null, usage: { inputTokens: 0, outputTokens: 0 } };
  if (BROKEN_ANSWERS.has(lastAnswer)) {
    // 検査に合わない答え（あいさつのある next・選択肢が1つ）を、本物と同じ検査に通して失敗にする
    const broken = parseQuestionOutput({ greeting: text.greeting, question: "", choices: ["a"] }, "next");
    if (broken === null) return { ok: false, reason: "failed", status: 200, usage: STUB_USAGE };
  }

  // 反応の一言（求められたときだけ。直前の答えが「反応を崩す」なら URL を含めて、本物の検査で null にする）
  const reaction =
    input.wantReaction === true ? { reaction: BROKEN_REACTION_ANSWERS.has(lastAnswer) ? `http://example.invalid ${text.reaction}` : text.reaction } : {};

  if (input.step === "first" || input.step === "next") {
    const no = input.step === "first" ? 1 : input.questionNo === 3 ? 3 : 2;
    const question = input.topic !== undefined ? text.topicQuestion(input.topic.name) : text.questions[no];
    const choices =
      input.choiceCount !== undefined
        ? text.countedChoices[no].slice(0, input.choiceCount)
        : no === 1
          ? [...text.firstChoices]
          : [...text.choices[no]];
    if (input.step === "first") {
      const output = parseQuestionOutput({ greeting: text.greeting, question, choices }, "first", { omakaseText: options.omakaseText });
      return checked(output === null ? null : { kind: "question", ...output });
    }
    const output = parseQuestionOutput({ question, choices, ...(input.wantReaction === true ? reaction : {}) }, "next", {
      wantReaction: input.wantReaction === true,
      omakaseText: options.omakaseText,
    });
    return checked(output === null ? null : { kind: "question", ...output });
  }

  const mode = input.mode ?? "normal";
  const listed = [...new Set((input.izakayas ?? []).map((shop) => shop.id))].sort((a, b) => a - b);
  const noOthers = mode === "others" && NO_OTHERS_ANSWERS.has(input.turns[2]?.answer ?? "");
  const ids = noOthers ? [] : listed.slice(0, mode === "pick" ? 1 : 2);
  if (ids.length === 0 && !noOthers) return { ok: false, reason: "failed", status: 200, usage: STUB_USAGE };
  const intro = mode === "pick" ? text.pickIntro : mode === "others" ? text.othersIntro : text.intro;
  const wantReaction = mode === "normal" && input.wantReaction === true;
  const output = parseRecommendOutput(
    { intro, picks: ids.map((id, index) => ({ id, reason: text.reasons[index]! })), ...(wantReaction ? reaction : {}) },
    new Set(listed),
    { mode, wantReaction },
  );
  return checked(output === null ? null : { kind: "recommend", ...output });
}

// ---- F25 自由に聞く（specs/025-oji-rag の research.md R-17、tasks.md T026・T032） ----
// 見てよいのは OjiFreePromptInput の locale・question・history の数・izakayas の番号と店名だけ。
// - 質問に「失敗」「遅れ」が入れば failed・timeout。「雑談」が入れば店をすすめない答え
// - それ以外は、渡された店のうち番号の小さい2店をすすめる。Google マップの文章は、1店目の店名を題にした決まった出典と一緒に返す
// - 答えは本物と同じ検査（parseFreeOutput）に通す

const FREE_TEXT = {
  ja: {
    answer: (turn: number) => `${turn}回目の答えだヨ。この2軒がええと思うヨ😎`,
    chat: "おぢは、店のことなら聞けるヨ😉",
    maps: "Google マップの情報も見たヨ。夜まで開いてるみたいだヨ😃",
    reasons: ["静かに呑めるヨ😃", "つまみがうまいんダ🍺"],
  },
  en: {
    answer: (turn: number) => `Answer number ${turn}. These two should be good 😎`,
    chat: "I can only help with the shops 😉",
    maps: "I checked Google Maps too. Looks like it's open late 😃",
    reasons: ["Quiet and relaxed 😃", "The snacks are great 🍺"],
  },
} as const;

/** E2E の決まった答えを返す（外に通信しない） */
export async function callFreeGemini(input: OjiFreePromptInput, _config: GeminiConfig, _timeoutMs: number): Promise<FreeGeminiCallResult> {
  (globalThis as { __ojiGeminiE2eStub?: string }).__ojiGeminiE2eStub = OJI_GEMINI_E2E_STUB_MARKER;
  const text = FREE_TEXT[input.locale === "en" ? "en" : "ja"];
  if (/失敗|fail/i.test(input.question)) return { ok: false, reason: "failed", status: 500, usage: { inputTokens: 0, outputTokens: 0 } };
  if (/遅れ|delay/i.test(input.question)) return { ok: false, reason: "timeout", status: null, usage: { inputTokens: 0, outputTokens: 0 } };
  const listed = [...new Set(input.izakayas.map((shop) => shop.id))].sort((a, b) => a - b);
  const chat = /雑談|small talk/i.test(input.question);
  const ids = chat ? [] : listed.slice(0, 2);
  const reply = chat ? text.chat : text.answer(input.history.length + 1);
  const output = parseFreeOutput({ reply, picks: ids.map((id, index) => ({ id, reason: text.reasons[index]! })) }, new Set(listed));
  if (output === null) return { ok: false, reason: "failed", status: 200, usage: STUB_USAGE };
  return { ok: true, status: 200, output, usage: STUB_USAGE };
}

/** E2E の決まった Google マップの文章を返す（外に通信しない） */
export async function callFreeMaps(input: OjiFreePromptInput, _config: GeminiConfig, _timeoutMs: number, _placeIds: readonly string[]): Promise<FreeMapsCallResult> {
  const first = input.izakayas[0];
  const sources = first === undefined ? [] : [{ uri: `https://maps.google.com/?cid=${first.id}`, title: first.name }];
  return { ok: true, status: 200, reply: FREE_TEXT[input.locale === "en" ? "en" : "ja"].maps, sources, otherPlace: false, usage: STUB_USAGE };
}
