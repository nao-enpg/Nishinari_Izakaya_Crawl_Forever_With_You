// クチコミの文（specs/023-izakaya-reviews の data-model.md の 3.1〜3.3・3.5、research.md R-03・R-05・R-06、S-03 の D）。
// - 要求の中では Prisma の client を使わず、env.DB の文を使う。値はすべて prepare().bind() で渡す（?1 から飛ばさずに番号を振る）
// - 書く文は1つ（batch() の2・3つ目は読むだけ）。条件（載せている店・二重送信・1日の上限）はすべて書く文の中に持つ（読んでから書く形にしない）
// - 消す文は1つの DELETE で、持ち主の条件を文の中に持つ（先に読んで確かめてから消す形にしない。憲法 III）
// - 一覧の文は書いた人の番号（user_id）・作った日時・request_id・他人の行の番号を選ばない（FR-009。R-06）
// - D1 の失敗（例外）は捕まえずに投げる（本文は bind で渡すので、エラーの文に入らない）
import { toDbDateTime } from "./db-datetime";
import { dayJst } from "./oji/day-jst";
import { bumpEmbeddingVersionStatement, deleteOwnReviewEmbeddingStatement } from "./oji/embeddings.server";
import { REVIEW_DAILY_LIMIT, REVIEW_LIST_MAX, type ReviewDisplay, type ReviewItem, type ReviewListData } from "./reviews/rules";

/** 件数の文（?1 店の番号） */
const COUNT_SQL = `SELECT COUNT(*) AS total FROM izakaya_reviews WHERE izakaya_id = ?1`;

/** 一覧の文（?1 店の番号、?2 見ている人の番号〈ログインしていなければ 0〉、?3 件数の上限）。新しい順（番号の大きい順） */
const LIST_SQL =
  `SELECT CASE WHEN user_id = ?2 THEN id END AS mine_id, display, display_name, body, day_jst ` +
  `FROM izakaya_reviews WHERE izakaya_id = ?1 ORDER BY id DESC LIMIT ?3`;

type ReviewListRow = { mine_id: number | null; display: string; display_name: string | null; body: string; day_jst: string };

/**
 * 詳細の一覧と件数の2文（data-model.md の 3.1）。詳細の読み取りの batch() に入れる（往復を増やさない）。
 * viewerId は見ている人の番号（loader が userContext から取る。ログインしていなければ 0。どの行にも当たらない）
 */
export function reviewListStatements(
  db: Pick<D1Database, "prepare">,
  izakayaId: number,
  viewerId: number,
): [count: D1PreparedStatement, list: D1PreparedStatement] {
  return [db.prepare(COUNT_SQL).bind(izakayaId), db.prepare(LIST_SQL).bind(izakayaId, viewerId, REVIEW_LIST_MAX)];
}

/** 1行を画面に渡す1件に写す。名前で出して表示名があれば名前、ほかは匿名（名前の欄を作らない）。本人の行だけ mine を付ける */
function toReviewItem(row: ReviewListRow): ReviewItem {
  const author: ReviewItem["author"] =
    row.display === "named" && row.display_name !== null ? { anonymous: false, name: row.display_name } : { anonymous: true };
  const item: ReviewItem = { author, date: row.day_jst, body: row.body };
  if (row.mine_id !== null) item.mine = { id: row.mine_id };
  return item;
}

/** 2文の結果を、画面に渡す値（ReviewListData）にする */
export function toReviewListData(countResult: D1Result, listResult: D1Result): ReviewListData {
  const total = (countResult.results[0] as { total: number } | undefined)?.total ?? 0;
  const items = (listResult.results as ReviewListRow[]).map(toReviewItem);
  return { total, items, capped: total > items.length };
}

/** 書く文の結果（data-model.md の 3.2 の結果の分け方） */
export type CreateReviewOutcome = "created" | "duplicate" | "conflict" | "not_found" | "limited";

export type CreateReviewInput = {
  /** ログイン中のユーザーの番号（新しく作る行の持ち主。要求の値から取らない） */
  userId: number;
  izakayaId: number;
  /** 形を確かめた request_id（isReviewRequestId） */
  requestId: string;
  display: ReviewDisplay;
  /** validateReviewForm を通した後の本文 */
  body: string;
  /** 経路が1回だけ取った今の時刻（日本時間の日付と日時の両方に使う） */
  now: Date;
};

const INSERT_SQL =
  `INSERT INTO izakaya_reviews (izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at) ` +
  `SELECT i.id, ?1, ?3, ?4, CASE WHEN ?4 = 'named' THEN u.name ELSE NULL END, ?5, ?6, ?7, ?7 ` +
  `FROM izakayas i JOIN users u ON u.id = ?1 ` +
  `WHERE i.id = ?2 AND i.hidden = 0 AND i.place_id IS NOT NULL ` +
  `AND NOT EXISTS (SELECT 1 FROM izakaya_reviews WHERE user_id = ?1 AND request_id = ?3) ` +
  `AND (SELECT COUNT(*) FROM izakaya_reviews WHERE user_id = ?1 AND day_jst = ?6) < ?8 ` +
  `ON CONFLICT (user_id, request_id) DO NOTHING ` +
  `RETURNING id`;

const SAME_REQUEST_SQL = `SELECT id, izakaya_id FROM izakaya_reviews WHERE user_id = ?1 AND request_id = ?2`;

const LISTED_SQL = `SELECT 1 AS listed FROM izakayas WHERE id = ?1 AND hidden = 0 AND place_id IS NOT NULL`;

/**
 * クチコミを書く（data-model.md の 3.2。POST /izakaya_reviews）。batch() の1回に3文（作る・同じ request_id の行・載せている店か）。
 * 表示名は同じ文の中で users.name から写す（要求の値の名前は読まない。FR-015）。1日の数は、その人のその日に残っている行の数（S-03 の D）。
 * 作らなかったときは、後ろの2文の結果で理由を分ける: 同じ request_id の行が同じ店なら duplicate（1回目と同じ成功）、違う店なら conflict、
 * 載せていない店なら not_found、ほかは limited
 */
export async function createReview(db: Pick<D1Database, "prepare" | "batch">, input: CreateReviewInput): Promise<CreateReviewOutcome> {
  return (await createReviewWithId(db, input)).outcome;
}

/**
 * createReview と同じ。作ったときは、作った行の番号も返す（F25: 書いた後におぢの検索用のベクトルを作るため。specs/025-oji-rag の research.md R-05）。
 * 番号はサーバーの中だけで使い、応答には入れない（FR-009）
 */
export async function createReviewWithId(
  db: Pick<D1Database, "prepare" | "batch">,
  input: CreateReviewInput,
): Promise<{ outcome: CreateReviewOutcome; reviewId: number | null }> {
  const day = dayJst(input.now);
  const at = toDbDateTime(input.now);
  const [insertResult, sameRequestResult, listedResult] = await db.batch([
    db.prepare(INSERT_SQL).bind(input.userId, input.izakayaId, input.requestId, input.display, input.body, day, at, REVIEW_DAILY_LIMIT),
    db.prepare(SAME_REQUEST_SQL).bind(input.userId, input.requestId),
    db.prepare(LISTED_SQL).bind(input.izakayaId),
  ]);
  const inserted = (insertResult!.results as { id: number }[])[0];
  if (inserted !== undefined) return { outcome: "created", reviewId: inserted.id };
  const same = (sameRequestResult!.results as { id: number; izakaya_id: number }[])[0];
  if (same !== undefined) return { outcome: same.izakaya_id === input.izakayaId ? "duplicate" : "conflict", reviewId: null };
  if (listedResult!.results.length === 0) return { outcome: "not_found", reviewId: null };
  return { outcome: "limited", reviewId: null };
}

/** 消す文の結果。他人の行・無い番号・もう消した番号は、どれも同じ not_found（あるかどうかを明かさない） */
export type RemoveReviewOutcome = "removed" | "not_found";

const DELETE_SQL = `DELETE FROM izakaya_reviews WHERE id = ?1 AND user_id = ?2 RETURNING id`;

/**
 * 本人が自分のクチコミを消す（data-model.md の 3.3。DELETE /izakaya_reviews/:id）。行ごと消す（物理削除。S-03 の D）。
 * 持ち主の条件（user_id = ログイン中のユーザー）を文の中に持つ。載せていない店の自分の行も消せる。
 * F25（specs/025-oji-rag の data-model の 4、research.md R-05）: おぢの検索用のベクトル（oji_review_embeddings）がクチコミを参照するので、
 * 1回の batch() で、ベクトルの行を消す文 → ベクトルの版を上げる文 → クチコミを消す文の順に流す（子から親。連鎖削除を使わない。憲法 II）。
 * 途中の文が失敗すれば全部戻る
 */
export async function removeOwnReview(
  db: Pick<D1Database, "prepare" | "batch">,
  input: { userId: number; reviewId: number; now: Date },
): Promise<RemoveReviewOutcome> {
  const results = await db.batch([
    deleteOwnReviewEmbeddingStatement(db as D1Database, input.reviewId, input.userId),
    bumpEmbeddingVersionStatement(db as D1Database, input.now),
    db.prepare(DELETE_SQL).bind(input.reviewId, input.userId),
  ]);
  return (results[2]?.results.length ?? 0) > 0 ? "removed" : "not_found";
}
