// 相談の回数の上限と質問の数（specs/010-oji-consult の spec.md の Clarifications、research.md S-03・R-02）。
// 2026-12-16 Nao の決定: 1人1日 20 回、サイト全体で1日 500 回、質問はいつも 3 問。
// 2026-12-17 Nao の決定（F11。specs/011-oji-variety の FR-021a・S-08）: 考える量を low にするので、1人1日 10 回に下げる。
// D1 の文（consultations.server.ts）は、この値をバインドする（文に数字を書かない）。

/** 1人が1日（日本時間）に始められる相談の数 */
export const OJI_USER_DAILY_LIMIT = 10;
/** サイト全体で1日（日本時間）に始められる相談の数 */
export const OJI_SITE_DAILY_LIMIT = 500;
/** 1回の相談で聞く質問の数（3問で固定。次に何をするかは問の番号だけで決める） */
export const OJI_QUESTION_COUNT = 3;
/** 1回の相談で「ほかの店も」を使える回数（specs/011-oji-variety の FR-020。応答の othersLeft の初めの値） */
export const OJI_OTHERS_MAX = 2;

// ---- F25 自由に聞く（specs/025-oji-rag の spec.md FR-005・FR-007、research.md S-07・R-03・R-04） ----

/** 自由に聞くの1相談の往復の数 */
export const OJI_FREE_TURN_MAX = 3;

/**
 * 自由に聞くの1つの相談で、Gemini の生成を呼べる回数の上限（F25。独立レビューの指摘）。2・3回目の失敗は往復を戻して1日の回数に数えないので、
 * わざと失敗させて呼び続けられないように、2・3回目を受ける前にこの数で止める（3往復 × 道具なしの呼び直し 2回 = 6 に、失敗の送り直しの余り）
 */
export const OJI_FREE_GEMINI_CALLS_MAX = 10;
/** 自由に聞くの質問の長さの上限（整えた後の書記素の数） */
export const OJI_FREE_QUESTION_MAX_GRAPHEMES = 200;
/** 自由に聞くの質問の長さの上限（整えた後の UTF-16 の長さ。書記素の数え上げに時間を使わないための止め。クチコミと同じ） */
export const OJI_FREE_QUESTION_MAX_CODE_UNITS = 2000;
/** 探して Gemini に渡す店の数（S-07） */
export const OJI_FREE_SHOP_COUNT = 12;
/** 1店に渡すクチコミの数（S-07） */
export const OJI_FREE_REVIEWS_PER_SHOP = 3;
/** 自由に聞くで渡す紹介の長さの上限（コードポイント。S-07） */
export const OJI_FREE_DESCRIPTION_MAX = 200;
/** おぢの答えの文の長さの上限（コードポイント。超えたら切らずに failed。contracts/gemini.md の 2） */
export const OJI_FREE_REPLY_MAX = 600;
/** 最後の往復から、続けて聞けなくなるまで（ミリ秒。FR-024） */
export const OJI_FREE_EXPIRE_MS = 60 * 60 * 1000;
/** 質問の埋め込みの打ち切り（ミリ秒。R-04） */
export const OJI_EMBED_QUERY_TIMEOUT_MS = 3_000;
/** 定期処理の埋め込みの打ち切り（ミリ秒。contracts/gemini.md の 1） */
export const OJI_EMBED_SYNC_TIMEOUT_MS = 20_000;
/** サーバーが Gemini を呼んでよい時間の上限（要求を受けてから。ミリ秒。R-04） */
export const OJI_FREE_BUDGET_MS = 13_000;
/** 道具を外して呼び直してよい経過の上限（ミリ秒。R-04） */
export const OJI_FREE_RETRY_WITHIN_MS = 5_000;
/** 定期処理で1回に作るベクトルの数（R-05） */
export const OJI_EMBED_SYNC_BATCH = 20;
/** 取り込みで1回に作るベクトルの数（R-05） */
export const OJI_EMBED_IMPORT_BATCH = 100;
