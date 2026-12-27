// クチコミの決まり（specs/023-izakaya-reviews の data-model.md の 4・6、research.md R-05・R-07・R-08・R-10、S-02 の A）。
// 純粋な関数だけ。サーバーとブラウザ（残りの文字数・送る前の確かめ・書きかけの request_id）の両方で使う。
// サーバーの部品・外の部品・Node の部品を読み込まない（書記素の数え方は名前の決まりと同じものを使う）。
import type { Locale } from "~/i18n";
import { countGraphemes } from "~/lib/auth/name-rules";

/** 本文の上限（整えた後の書記素の数。FR-011） */
export const REVIEW_BODY_MAX_GRAPHEMES = 200;
/** 本文の上限（整えた後の UTF-16 の長さ）。結合文字を重ねた長い値で、書記素の数え上げに時間を使わないための止め（R-07） */
export const REVIEW_BODY_MAX_CODE_UNITS = 2000;
/** 書く口の本文（フォームの値）の大きさの上限（バイト） */
export const REVIEW_FORM_MAX_BYTES = 32_768;
/** 消す口の本文（inline だけ）の大きさの上限（バイト） */
export const REVIEW_DESTROY_MAX_BYTES = 1024;
/** 1人1日（日本時間）に残しておけるクチコミの数（FR-014。消せば枠が戻る。S-03 の D） */
export const REVIEW_DAILY_LIMIT = 10;
/** 最初に出す件数（S-02 の A） */
export const REVIEW_LIST_INITIAL = 5;
/** 「もっと見る」で足す件数（S-02 の A） */
export const REVIEW_LIST_STEP = 10;
/** loader が渡す件数の上限。これより古いものは出さない（S-02 の A） */
export const REVIEW_LIST_MAX = 50;

/** 名前の出し方 */
export type ReviewDisplay = "named" | "anonymous";

/** 本文の検証の理由（欄の下に出す。display はふつう届かない） */
export type ReviewFormReason = "blank" | "too_long" | "display";

/** クチコミの1件（ブラウザに渡る。書いた人のユーザーの番号・Google の ID・作った時刻・他人の番号は持たない。FR-009） */
export type ReviewItem = {
  /** 名前で出したものは投稿したときの名前。匿名のものは名前の欄を持たない */
  author: { anonymous: true } | { anonymous: false; name: string };
  /** 日本時間の日付 YYYY-MM-DD（時刻は渡さない） */
  date: string;
  /** 整えた後の本文（改行を含む） */
  body: string;
  /** 見ている本人のクチコミだけ。消すのに使う番号（ほかの人の値には、この欄自体が無い） */
  mine?: { id: number };
};

export type ReviewListData = {
  /** その店のクチコミの数（「クチコミ X」と節の件数） */
  total: number;
  /** 新しい順。多くて REVIEW_LIST_MAX（50）件 */
  items: ReviewItem[];
  /** total が items の数より多い（51 件目より古いものを出していない。S-02 の A） */
  capped: boolean;
};

// ---- 本文の整え方（R-07） ----

/** 改行の形（\r\n・\r・行の区切り U+2028・段落の区切り U+2029） */
const LINE_BREAKS = /\r\n|[\r\u2028\u2029]/g;

/**
 * 除く文字（制御文字と書式の文字。一覧を手で並べず、Unicode の種類で決める。S1）と、残すタグ文字の並び。
 * 1つ目の組: 黒旗 U+1F3F4 に続く旗の並び（地域の符号に使うタグ文字〈数字 U+E0030〜U+E0039・小文字 U+E0061〜U+E007A〉が2〜6個続き、U+E007F で終わる。
 *   イングランドなどの旗。Unicode の旗の並びの形）。この中のタグ文字は残す。長い並びや大文字・記号のタグ文字は旗とみなさない（見えない文で中身を隠せるため）。
 * ほかの所のタグ文字（U+E0020〜U+E007F。種類は Cf）は、見えない文字で中身を隠せるので除く
 */
const REMOVABLE = /(\u{1F3F4}[\u{E0030}-\u{E0039}\u{E0061}-\u{E007A}]{2,6}\u{E007F})|[\p{Cc}\p{Cf}]/gu;

/** 制御文字・書式の文字のうち残すもの: 改行（そろえた後の \n）・ゼロ幅の非接合子（ZWNJ）・接合子（ZWJ） */
const KEPT_FORMAT_CHARS = new Set(["\n", "\u200C", "\u200D"]);

/**
 * 空の判定でだけ見えない文字として扱うもの: 空白（全角を含む）・残した見えない文字（ZWNJ・ZWJ・異体字セレクタ・タグ文字）・
 * 見た目が空白の文字（ハングルの埋め字 U+3164・U+115F・U+1160・半角の U+FFA0、点字の空白 U+2800）。
 * ほかの文字と一緒なら、除かずに保存する
 */
const INVISIBLE_FOR_BLANK = /[\s\u200C\u200D\uFE00-\uFE0F\u{E0100}-\u{E01EF}\u{E0020}-\u{E007F}\u3164\u115F\u1160\uFFA0\u2800]/gu;

/**
 * 本文を整える（R-07 の 1〜5）。保存するのは整えた後の文字。NFC などの正規化はしない（書いたとおりの文字を保つ）。
 * 1. 改行を \n にそろえる 2. 制御文字・書式の文字を除く（\n・ZWNJ・ZWJ・旗の並びの中のタグ文字は残す。異体字セレクタは種類が Mn なので当たらない）
 * 3. 各行の末尾の空白を除き、空白だけの行を空行にする 4. \n が4つ以上続いたら3つに 5. 前後の空白と改行を除く
 */
export function normalizeReviewBody(text: string): string {
  const unified = text.replace(LINE_BREAKS, "\n");
  const stripped = unified.replace(REMOVABLE, (match: string, flag: string | undefined) => {
    if (flag !== undefined) return flag;
    return KEPT_FORMAT_CHARS.has(match) ? match : "";
  });
  const lines = stripped
    .split("\n")
    .map((line) => line.replace(/\s+$/u, ""))
    .join("\n");
  return lines.replace(/\n{4,}/g, "\n\n\n").trim();
}

/** 整えた本文が空か（空白・残した見えない文字・見た目が空白の文字だけ） */
export function isBlank(normalized: string): boolean {
  return normalized.replace(INVISIBLE_FOR_BLANK, "") === "";
}

export type ReviewFormResult = { ok: true; value: { body: string; display: ReviewDisplay } } | { ok: false; reasons: ReviewFormReason[] };

/**
 * 書くフォームの値の検証（R-07・R-08）。本文は整えてから、空（blank）か、長すぎる（too_long。先に UTF-16 の長さ、次に書記素の数）かを見る。
 * 名前の出し方は named・anonymous だけ（display）。理由は重ねて返す（本文の理由が先）。通ったときの本文は整えた後の文字
 */
export function validateReviewForm(input: { body: string | null | undefined; display: string | null | undefined }): ReviewFormResult {
  const reasons: ReviewFormReason[] = [];
  const body = normalizeReviewBody(input.body ?? "");
  if (isBlank(body)) reasons.push("blank");
  else if (body.length > REVIEW_BODY_MAX_CODE_UNITS || countGraphemes(body) > REVIEW_BODY_MAX_GRAPHEMES) reasons.push("too_long");
  const display = input.display;
  if (display !== "named" && display !== "anonymous") reasons.push("display");
  if (reasons.length > 0) return { ok: false, reasons };
  return { ok: true, value: { body, display: display as ReviewDisplay } };
}

// ---- 表示（R-08・R-10） ----

/** 表示する名前。匿名は渡した「匿名」の文言、名前で出したものは投稿したときの名前のまま */
export function reviewAuthorLabel(author: ReviewItem["author"], anonymousLabel: string): string {
  return author.anonymous ? anonymousLabel : author.name;
}

const JA_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const EN_DATE_FORMAT = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });

/**
 * 日付の形（R-10）。日本語は「2026年12月22日」、英語は "Dec 22, 2026"。日付（日本時間の YYYY-MM-DD）から作った UTC の 0 時を使い、
 * 時刻を使わないので、サーバーとブラウザで同じ文字になる
 */
export function formatReviewDate(dayJst: string, locale: Locale): string {
  const match = JA_DATE.exec(dayJst);
  if (match === null) return dayJst;
  const [, year, month, day] = match as unknown as [string, string, string, string];
  if (locale === "en") return EN_DATE_FORMAT.format(new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))));
  return `${Number(year)}年${Number(month)}月${Number(day)}日`;
}

/**
 * 出す件数（S-02 の A）。shown は今出している件数（まだ何も出していなければ 0）、total は渡されたクチコミの数。
 * 最初（shown が 5 未満）は 5 件、「もっと見る」のたびに 10 件ずつ足し、total と 50 を超えない。
 * 部品は、最初の件数を visibleReviewCount(0, total)、「もっと見る」の後を visibleReviewCount(今の件数, total) にする
 */
export function visibleReviewCount(shown: number, total: number): number {
  const cap = Math.max(0, Math.min(total, REVIEW_LIST_MAX));
  const next = shown < REVIEW_LIST_INITIAL ? REVIEW_LIST_INITIAL : shown + REVIEW_LIST_STEP;
  return Math.min(next, cap);
}

// ---- 送信（R-04・R-05） ----

const CREATE_ACTION_PATTERN = /^\/izakaya_reviews(?:\?|$)/;
const DESTROY_ACTION_PATTERN = /^\/izakaya_reviews\/[1-9][0-9]{0,8}(?:\?|$)/;

/**
 * クチコミの送信（POST /izakaya_reviews か DELETE /izakaya_reviews/:id）か（research.md R-04）。
 * 真なら root は読み直さない（詳細は読み直す。新しいクチコミ・件数・自分の印をサーバーの値でそろえる）
 */
export function isReviewSubmission(formMethod: string | undefined, formAction: string | undefined): boolean {
  if (formMethod === undefined || formAction === undefined) return false;
  const method = formMethod.toUpperCase();
  if (method === "POST") return CREATE_ACTION_PATTERN.test(formAction);
  if (method === "DELETE") return DESTROY_ACTION_PATTERN.test(formAction);
  return false;
}

/** request_id の形（小文字の UUID だけ。data-model.md の 6） */
const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** request_id の形か（小文字の UUID だけ。大文字・波かっこ・長さ違いは偽） */
export function isReviewRequestId(value: string | null | undefined): value is string {
  return typeof value === "string" && REQUEST_ID_PATTERN.test(value);
}

/** newReviewRequestId に渡せる crypto（テストで偽のものを渡せるように） */
export type ReviewCryptoLike = {
  randomUUID?: () => string;
  getRandomValues(array: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>;
};

/**
 * 書きかけの request_id を作る（research.md R-05。M1）。crypto.randomUUID があればそれを使い、無いとき（http: で開いた手元の別の端末など、
 * 安全でない環境）は getRandomValues の 16 バイトから版 4 の UUID の形（小文字）を作る
 */
export function newReviewRequestId(cryptoLike: ReviewCryptoLike = globalThis.crypto): string {
  if (typeof cryptoLike.randomUUID === "function") return cryptoLike.randomUUID();
  const bytes = cryptoLike.getRandomValues(new Uint8Array(16));
  // 版 4（上位 4 ビットを 0100）と変種（上位 2 ビットを 10）
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
