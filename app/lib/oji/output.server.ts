// Gemini の答えの検査（specs/010-oji-consult の contracts/gemini.md の 3・4、research.md R-06、FR-017・FR-018）。
// - 応答の本文から答えの文を取り出し（finishReason が STOP のときだけ）、JSON として読む（readGeminiJson）
// - 決めた形（zod の strict）と長さを確かめ、合わないもの・リンクや HTML の印・制御文字を含むもの・載っていない店の番号は捨てる。
//   合わなければ失敗（null）。呼び直さない（費用と時間を守る）
// - 長さはコードポイントの数で数える（絵文字1つで1字。サロゲートの組を2字に数えない）。前後の空白は切ってから数える
// F11（specs/011-oji-variety の contracts/gemini.md の 4、research.md R-06・R-09〜R-11）: 反応の一言（合わなければ反応だけ null）、
// おまかせの選択肢（サーバーが最後に足す）、おすすめの種類（pick は1店、others は0〜3店）を足した。足した項目を求めないときは F10 のまま
import { z } from "zod";

import { OJI_FREE_REPLY_MAX } from "./limits";

/** 質問（first・next）の答え。next では greeting は null。reaction は反応を求めたときだけある（F11。合わなければ null） */
export type OjiQuestionOutput = { greeting: string | null; question: string; choices: string[]; reaction?: string | null };
/**
 * おすすめ（recommend）の答え。picks は載っている店の番号だけ（normal 1〜3 店、pick 1 店、others 0〜3 店。重ならない）。
 * reaction は反応を求めたときだけある（F11。合わなければ null）。missed は、どの店にも合わなかった問の数（normal で問の番号を渡したときだけ。ログに出す）
 */
export type OjiRecommendOutput = { intro: string; picks: { id: number; reason: string }[]; reaction?: string | null; missed?: number };

/** 質問の答えの検査の選びもの（F11） */
export type OjiQuestionParseOptions = {
  /** 反応の一言を求めたか（next） */
  wantReaction?: boolean;
  /** おまかせの問のとき、辞書のおまかせの文（相談の言語）。サーバーが選択肢の最後に足す */
  omakaseText?: string;
};

/** おすすめの答えの検査の選びもの（F11） */
export type OjiRecommendParseOptions = {
  /** おすすめの種類（無ければ normal） */
  mode?: "normal" | "pick" | "others";
  /** 反応の一言を求めたか（normal のときだけ） */
  wantReaction?: boolean;
  /** 条件にする問の番号（おまかせの問を除く。normal のときだけ使い、拾えなかった数を missed に入れる） */
  questionNos?: readonly number[];
};

/** 文の長さの上限（コードポイント） */
const GREETING_MAX = 120;
const QUESTION_MAX = 80;
const CHOICE_MAX = 30;
const INTRO_MAX = 120;
const REASON_MAX = 60;
/** 反応の一言の上限（F11。FR-010） */
const REACTION_MAX = 60;
/** 選択肢の数の上限（おまかせを足した後も） */
const CHOICES_MAX = 5;

/**
 * どの文にも入れてはいけないもの: リンクの印（http・www.）、HTML の印（< >）、制御文字、書く向きの上書き・埋め込み・隔離の文字
 * （U+202A〜U+202E・U+2066〜U+2069。見た目の並びを入れ替えて、読み手を欺けるため）。ゼロ幅接合子（U+200D）は絵文字の組み合わせに使うので止めない
 */
const FORBIDDEN = /http|www\.|[<>]|\p{Cc}|[\u202A-\u202E\u2066-\u2069]/iu;
/** 選択肢に入れてはいけない絵文字（oji-voice.md の「選択肢と店名には絵文字を入れない」） */
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

const codePoints = (text: string): number => Array.from(text).length;

/** 前後の空白を切り、1〜max 字（コードポイント）で、禁じたものを含まない文 */
function text(max: number) {
  return z
    .string()
    .transform((value) => value.trim())
    .refine((value) => codePoints(value) >= 1 && codePoints(value) <= max && !FORBIDDEN.test(value));
}

const choicesSchema = z
  .array(text(CHOICE_MAX).refine((value) => !PICTOGRAPHIC.test(value)))
  .min(2)
  .max(5)
  .refine((choices) => new Set(choices).size === choices.length);

/** 反応は形の検査で unknown として受け、別に確かめる（合わなくても、ほかの項目の検査を続けるため） */
const reactionField = { reaction: z.unknown().optional() };

const firstSchema = z.strictObject({ greeting: text(GREETING_MAX), question: text(QUESTION_MAX), choices: choicesSchema });
const nextSchema = z.strictObject({ question: text(QUESTION_MAX), choices: choicesSchema });
const nextWithReactionSchema = z.strictObject({ question: text(QUESTION_MAX), choices: choicesSchema, ...reactionField });

const pickSchema = z.strictObject({ id: z.int(), reason: text(REASON_MAX) });
/** 合う問の番号（matches）も受ける形。unknown で受け、形が違ってもおすすめを失敗にしない */
const pickWithMatchesSchema = z.strictObject({ id: z.int(), matches: z.unknown().optional(), reason: text(REASON_MAX) });
/** おすすめの答えの形（種類ごとの店の数。反応は normal で求めたときだけ、matches は normal だけ受ける） */
function recommendSchema(min: number, max: number, wantReaction: boolean, withMatches = false) {
  const picks = z.array(withMatches ? pickWithMatchesSchema : pickSchema).min(min).max(max);
  return wantReaction ? z.strictObject({ intro: text(INTRO_MAX), picks, ...reactionField }) : z.strictObject({ intro: text(INTRO_MAX), picks });
}
const recommendSchemas = {
  normal: recommendSchema(1, 3, false, true),
  normalWithReaction: recommendSchema(1, 3, true, true),
  pick: recommendSchema(1, 1, false),
  others: recommendSchema(0, 3, false),
};

/** 反応の一言を確かめる（F11。FR-010）。前後の空白を切って 1〜60 字で、禁じたものを含まない文字列なら返し、それ以外は null。絵文字は入れてよい */
export function parseReaction(value: unknown): string | null {
  const parsed = text(REACTION_MAX).safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * おまかせの文を選択肢の最後に足す（F11。research.md R-06）。Gemini の選択肢に同じ文（前後の空白を切って比べる）があれば null（答え全体を失敗にする）。
 * Gemini の分が多くて合計が5個を超えるときは、Gemini の選択肢の後ろを切る
 */
function appendOmakase(choices: string[], omakaseText: string): string[] | null {
  const omakase = omakaseText.trim();
  if (choices.some((choice) => choice === omakase)) return null;
  return [...choices.slice(0, CHOICES_MAX - 1), omakase];
}

/** 応答の本文（JSON を読んだもの）の形のうち、ここで使うところ */
const responseSchema = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional() })
          .optional(),
      }),
    )
    .min(1),
});

/**
 * 応答の本文から、答えの JSON を取り出す。1つ目の候補の finishReason が STOP で、考えた分でない部分の文が JSON として読めるときだけ ok。
 * 候補が無い・STOP でない（MAX_TOKENS など）・文が無い・JSON でないときは失敗
 */
export function readGeminiJson(responseBody: unknown): { ok: true; value: unknown } | { ok: false } {
  const answer = readGeminiText(responseBody);
  if (answer === null) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(answer) };
  } catch {
    return { ok: false };
  }
}

/** 応答の本文から、答えの文を取り出す（決まりは readGeminiJson と同じ）。無ければ null */
export function readGeminiText(responseBody: unknown): string | null {
  const parsed = responseSchema.safeParse(responseBody);
  if (!parsed.success) return null;
  const candidate = parsed.data.candidates[0]!;
  if (candidate.finishReason !== "STOP") return null;
  const answer = (candidate.content?.parts ?? [])
    .filter((part) => part.thought !== true)
    .map((part) => part.text ?? "")
    .join("");
  return answer.trim() === "" ? null : answer;
}

/**
 * 質問の答えを確かめる。first はあいさつが要り、next はあいさつを受けない（あれば失敗）。
 * F11: 反応を求めたとき（next）は reaction を受け、合わなければ反応だけ null にする。おまかせの文を渡すと、選択肢の最後に足す
 */
export function parseQuestionOutput(value: unknown, step: "first" | "next", options: OjiQuestionParseOptions = {}): OjiQuestionOutput | null {
  let result: OjiQuestionOutput;
  if (step === "first") {
    const parsed = firstSchema.safeParse(value);
    if (!parsed.success) return null;
    result = { greeting: parsed.data.greeting, question: parsed.data.question, choices: parsed.data.choices };
  } else if (options.wantReaction === true) {
    const parsed = nextWithReactionSchema.safeParse(value);
    if (!parsed.success) return null;
    result = { greeting: null, question: parsed.data.question, choices: parsed.data.choices, reaction: parseReaction(parsed.data.reaction) };
  } else {
    const parsed = nextSchema.safeParse(value);
    if (!parsed.success) return null;
    result = { greeting: null, question: parsed.data.question, choices: parsed.data.choices };
  }
  if (options.omakaseText !== undefined) {
    const choices = appendOmakase(result.choices, options.omakaseText);
    if (choices === null) return null;
    result = { ...result, choices };
  }
  return result;
}

/**
 * おすすめの答えを確かめる。載っていない店の番号と、重なった番号（後のもの）は捨てる。1店も残らなければ失敗。
 * listedIds は、Gemini に渡した載っている店の番号。
 * F11: pick は1店だけ。others は 0〜3 店で、Gemini が 0 店を返したら店の無い答え（none）として通し、店を返したのに全部捨てたら失敗。
 * 反応を求めたとき（normal）は reaction を受け、合わなければ反応だけ null にする。
 * 問の番号を渡したとき（normal）は、残した店の matches に出てこない問の数を missed に入れる（数えるだけで、失敗にはしない）
 */
export function parseRecommendOutput(
  value: unknown,
  listedIds: ReadonlySet<number>,
  options: OjiRecommendParseOptions = {},
): OjiRecommendOutput | null {
  const mode = options.mode ?? "normal";
  const wantReaction = mode === "normal" && options.wantReaction === true;
  const schema = mode === "pick" ? recommendSchemas.pick : mode === "others" ? recommendSchemas.others : wantReaction ? recommendSchemas.normalWithReaction : recommendSchemas.normal;
  const parsed = schema.safeParse(value);
  if (!parsed.success) return null;
  const reaction = wantReaction ? { reaction: parseReaction((parsed.data as { reaction?: unknown }).reaction) } : {};
  if (mode === "others" && parsed.data.picks.length === 0) return { intro: parsed.data.intro, picks: [], ...reaction };
  const seen = new Set<number>();
  const picks: OjiRecommendOutput["picks"] = [];
  const matched = new Set<unknown>();
  for (const pick of parsed.data.picks) {
    if (!listedIds.has(pick.id) || seen.has(pick.id)) continue;
    seen.add(pick.id);
    picks.push({ id: pick.id, reason: pick.reason });
    const matches = (pick as { matches?: unknown }).matches;
    if (Array.isArray(matches)) for (const no of matches) matched.add(no);
  }
  if (picks.length === 0) return null;
  const missed = mode === "normal" && options.questionNos !== undefined ? { missed: options.questionNos.filter((no) => !matched.has(no)).length } : {};
  return { intro: parsed.data.intro, picks, ...reaction, ...missed };
}

// ---- F25 自由に聞く（specs/025-oji-rag の contracts/gemini.md の 2、research.md R-08） ----

/** 自由に聞くの答え。picks は渡した店の番号だけ（重ならない。0〜3店） */
export type OjiFreeOutput = { reply: string; picks: { id: number; reason: string }[] };

/** reply の上限（コードポイント。超えたら切らずに失敗） */
const FREE_REPLY_MAX = OJI_FREE_REPLY_MAX;
/** reply に入れてはいけないもの（改行は段落に使ってよいので、改行のほかの制御文字だけを止める） */
const FREE_REPLY_FORBIDDEN = /http|www\.|[<>]|[\u0000-\u0009\u000B-\u001F\u007F-\u009F]|[\u202A-\u202E\u2066-\u2069]/iu;

/** 答えの文を確かめる（改行は3つ以上続けない形にそろえる。空・600 字超え・禁じたものを含むなら null） */
export function parseFreeReply(value: string): string | null {
  const reply = value.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return codePoints(reply) < 1 || codePoints(reply) > FREE_REPLY_MAX || FREE_REPLY_FORBIDDEN.test(reply) ? null : reply;
}

/**
 * 自由に聞くの答えを確かめる。reply は空でなく 600 字まで（改行は3つ以上続けない形にそろえる）。picks は形の合うものだけを見て、
 * 渡した店の番号だけを残し、重なりは前を残し、3店まで。reply が合わなければ失敗（null）
 */
export function parseFreeOutput(value: unknown, listedIds: ReadonlySet<number>): OjiFreeOutput | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) => key !== "reply" && key !== "picks")) return null;
  if (typeof record.reply !== "string" || !Array.isArray(record.picks)) return null;
  const reply = parseFreeReply(record.reply);
  if (reply === null) return null;
  const picks: { id: number; reason: string }[] = [];
  for (const item of record.picks) {
    const parsed = pickSchema.safeParse(item);
    if (!parsed.success) continue;
    if (!listedIds.has(parsed.data.id) || picks.some((pick) => pick.id === parsed.data.id)) continue;
    picks.push(parsed.data);
    if (picks.length >= 3) break;
  }
  return { reply, picks };
}
