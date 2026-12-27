// 自由に聞くの質問の整え方（specs/025-oji-rag の spec.md FR-005、research.md R-03、data-model の 5 の FreeQuestion）。
// 純粋な関数だけ。サーバーとブラウザ（送る前の確かめ・残りの文字数）の両方で使う。
// 整え方はクチコミの本文（app/lib/reviews/rules.ts の normalizeReviewBody）と同じにしたうえで、先に NFC にそろえる。
// 改行は残す。数え方は書記素（クチコミ・名前と同じ countGraphemes）。
import { countGraphemes } from "~/lib/auth/name-rules";
import { isBlank, normalizeReviewBody } from "~/lib/reviews/rules";

import { OJI_FREE_QUESTION_MAX_CODE_UNITS, OJI_FREE_QUESTION_MAX_GRAPHEMES } from "./limits";

/** 整えた質問（1〜200 書記素）か、合わない（空・空白だけ・長すぎる・文字列でない） */
export type FreeQuestionResult = { ok: true; question: string } | { ok: false; reason: "invalid" };

/** 質問を整える（NFC → 改行をそろえて制御文字を除く → 各行の末尾と前後の空白を除く）。合わなければ invalid */
export function normalizeFreeQuestion(value: unknown): FreeQuestionResult {
  if (typeof value !== "string") return { ok: false, reason: "invalid" };
  // 大きすぎる値で NFC の時間を使わない（UTF-16 の長さの上限の数倍で打ち切る）
  if (value.length > OJI_FREE_QUESTION_MAX_CODE_UNITS * 4) return { ok: false, reason: "invalid" };
  const question = normalizeReviewBody(value.normalize("NFC"));
  if (isBlank(question)) return { ok: false, reason: "invalid" };
  if (question.length > OJI_FREE_QUESTION_MAX_CODE_UNITS) return { ok: false, reason: "invalid" };
  if (countGraphemes(question) > OJI_FREE_QUESTION_MAX_GRAPHEMES) return { ok: false, reason: "invalid" };
  return { ok: true, question };
}
