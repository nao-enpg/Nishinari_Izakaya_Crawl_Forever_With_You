// 自由に聞くの D1 の文（specs/025-oji-rag の data-model の 2〜4、research.md R-01・R-02・R-04、spec FR-006〜FR-008・FR-024）。
// - 要求の中で Prisma の client を使わない。書く処理は1つの文か batch()。持ち主の確かめは書く文の条件の中（user_id = ?）
// - 利用者の文とおぢの答えの文は、相談の3往復の間だけ持つ。消すのは「3往復目の答え」「同じ人の新しい相談」「最後の往復から1時間」
//   （文を NULL・すすめた理由を空の文字にし、相談の行に texts_cleared_at を入れる。行と店の番号・回数・トークンは残す）
// - 往復を書く文は、どれも texts_cleared_at IS NULL を条件にする（消した後に届いた往復が文を書き戻さない）
// - 利用者の文・答えの文・店の番号・相談の番号をログに出さない（FR-025）
import { toDbDateTime } from "../db-datetime";
import type { OjiUsage } from "./consultations.server";
import { OJI_FREE_GEMINI_CALLS_MAX } from "./limits";

type Db = Pick<D1Database, "prepare" | "batch">;

/** 自由に聞くの相談の状態（data-model の 3） */
export type OjiFreeStatus = "in_progress" | "finished" | "failed" | "limited";

/** 消していない自由に聞くの相談の文を消す3文の条件（`c` は oji_consultations。番号の数が合うよう呼ぶ側が bind する） */
function clearStatements(db: Db, where: string, binds: unknown[], now: Date): D1PreparedStatement[] {
  const target = `SELECT id FROM oji_consultations WHERE kind = 'free' AND texts_cleared_at IS NULL AND ${where}`;
  return [
    db.prepare(`UPDATE oji_free_turns SET question = NULL, reply = NULL WHERE consultation_id IN (${target})`).bind(...binds),
    db.prepare(`UPDATE oji_recommendations SET reason = '' WHERE consultation_id IN (${target})`).bind(...binds),
    // 最後の文で条件の行（texts_cleared_at IS NULL）が変わるので、この順（data-model の 4）
    db
      .prepare(`UPDATE oji_consultations SET texts_cleared_at = ?${binds.length + 1} WHERE kind = 'free' AND texts_cleared_at IS NULL AND ${where}`)
      .bind(...binds, toDbDateTime(now)),
  ];
}

/**
 * 新しい相談（3問・自由のどちらでも。上限で断った試みを含む）を始めるときに、同じ人の消していない自由に聞くの相談の文を消す3文
 * （data-model の 4）。同じ requestId の相談（二重送信の相手）は消さない。相談を作る文と同じ batch() の、その文より前に置く
 */
export function clearOnNewConsultationStatements(db: Db, args: { userId: number; requestId: string; now: Date }): D1PreparedStatement[] {
  return clearStatements(db, `user_id = ?1 AND request_id <> ?2`, [args.userId, args.requestId], args.now);
}

/** その相談の文を消す3文（3往復目・1時間を過ぎた2・3回目） */
function clearConsultationStatements(db: Db, args: { consultationId: number; userId: number; now: Date }): D1PreparedStatement[] {
  return clearStatements(db, `id = ?1 AND user_id = ?2`, [args.consultationId, args.userId], args.now);
}

/** 最後の往復から1時間を過ぎた相談の文を消す（2・3回目を受けたとき）。消したら true */
export async function clearExpiredConsultation(db: Db, args: { consultationId: number; userId: number; now: Date }): Promise<boolean> {
  const results = await db.batch(clearConsultationStatements(db, args));
  return (results.at(-1)?.meta.changes ?? 0) > 0;
}

/** 毎時の定期処理: 最後の往復（updated_at）から1時間を過ぎた、消していない自由に聞くの相談の文を消す。消した相談の数を返す */
export async function clearExpiredFreeTexts(db: Db, args: { before: Date; now: Date }): Promise<number> {
  const results = await db.batch(clearStatements(db, `updated_at < ?1`, [toDbDateTime(args.before)], args.now));
  return results.at(-1)?.meta.changes ?? 0;
}

/** その人の自由に聞くの相談（2・3回目の確かめと、前の往復の読み） */
export type OjiFreeConsultation = {
  status: string;
  kind: string;
  locale: "ja" | "en";
  freeTurn: number;
  textsCleared: boolean;
  updatedAt: Date;
  /** 前の往復（古い順）。文が消えた往復は question・reply が null */
  turns: { turnNo: number; question: string | null; reply: string | null; recommendedIds: number[] }[];
};

/** その人の相談と往復とすすめた店を読む（batch() の1回）。その人の相談でなければ null */
export async function readFreeConsultation(db: Db, args: { consultationId: number; userId: number }): Promise<OjiFreeConsultation | null> {
  const [consultationResult, turnResult, recommendationResult] = await db.batch([
    db
      .prepare(`SELECT status, kind, locale, free_turn, texts_cleared_at, updated_at FROM oji_consultations WHERE id = ?1 AND user_id = ?2`)
      .bind(args.consultationId, args.userId),
    db
      .prepare(
        `SELECT t.turn_no, t.question, t.reply FROM oji_free_turns t JOIN oji_consultations c ON c.id = t.consultation_id ` +
          `WHERE c.id = ?1 AND c.user_id = ?2 ORDER BY t.turn_no`,
      )
      .bind(args.consultationId, args.userId),
    db
      .prepare(
        `SELECT r.round, r.izakaya_id FROM oji_recommendations r JOIN oji_consultations c ON c.id = r.consultation_id ` +
          `WHERE c.id = ?1 AND c.user_id = ?2 ORDER BY r.position`,
      )
      .bind(args.consultationId, args.userId),
  ]);
  const row = (consultationResult?.results as
    | { status: string; kind: string; locale: string; free_turn: number; texts_cleared_at: string | null; updated_at: string }[]
    | undefined)?.[0];
  if (row === undefined) return null;
  const recommended = new Map<number, number[]>();
  for (const item of (recommendationResult?.results ?? []) as { round: number; izakaya_id: number }[]) {
    const list = recommended.get(item.round) ?? [];
    list.push(item.izakaya_id);
    recommended.set(item.round, list);
  }
  return {
    status: row.status,
    kind: row.kind,
    locale: row.locale === "en" ? "en" : "ja",
    freeTurn: row.free_turn,
    textsCleared: row.texts_cleared_at !== null,
    updatedAt: new Date(row.updated_at),
    turns: ((turnResult?.results ?? []) as { turn_no: number; question: string | null; reply: string | null }[]).map((turn) => ({
      turnNo: turn.turn_no,
      question: turn.question,
      reply: turn.reply,
      recommendedIds: recommended.get(turn.turn_no) ?? [],
    })),
  };
}

/**
 * 2・3回目の往復を先に取る（data-model の 4）。その人の、進行中の、文を消していない自由に聞くの相談で、free_turn が1つ前のときだけ進める。
 * 取れたら true（同時の二重送信は片方だけが取れる）
 */
export async function claimFreeTurn(db: Db, args: { consultationId: number; userId: number; turn: 2 | 3; now: Date }): Promise<boolean> {
  // updated_at は答えを書いたときだけ進める（1時間は最後に答えた往復から数える。失敗した試みで延ばさない）。
  // 1つの相談で Gemini を呼べる回数に上限を置く（2・3回目の失敗は回数に数えないので、わざと失敗させて呼び続けられないように）。
  // 1往復で多くて2回（道具なしの呼び直し）呼ぶので、上限から2を引いた数までに取れる往復を限る（上限を超えない）
  const result = await db
    .prepare(
      `UPDATE oji_consultations SET free_turn = ?3 ` +
        `WHERE id = ?1 AND user_id = ?2 AND kind = 'free' AND status = 'in_progress' AND free_turn = ?3 - 1 AND texts_cleared_at IS NULL ` +
        `AND gemini_calls <= ?4 - 2`,
    )
    .bind(args.consultationId, args.userId, args.turn, OJI_FREE_GEMINI_CALLS_MAX)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/** 1往復で使ったもの（回数とトークン。失敗した往復も足す） */
export type OjiFreeSpend = { geminiCalls: number; usage: OjiUsage; embedCalls: number; embedChars: number; mapsCalls: number };

/**
 * 使った回数とトークンを足す文。touch のときだけ updated_at（?9）を進める（答えを書いたときだけ。1時間は最後に答えた往復から数える）。
 * extraWhere で ?10 を使うときは extraBind に値を渡す（touch のときだけ）
 */
function spendStatement(
  db: Db,
  args: { consultationId: number; userId: number; spend: OjiFreeSpend; now: Date; touch: boolean; extraSet?: string; extraWhere?: string; extraBind?: unknown },
) {
  const binds: unknown[] = [
    args.consultationId,
    args.userId,
    args.spend.geminiCalls,
    args.spend.usage.inputTokens,
    args.spend.usage.outputTokens,
    args.spend.embedCalls,
    args.spend.embedChars,
    args.spend.mapsCalls,
  ];
  if (args.touch) binds.push(toDbDateTime(args.now));
  if (args.touch && args.extraBind !== undefined) binds.push(args.extraBind);
  return db
    .prepare(
      `UPDATE oji_consultations SET gemini_calls = gemini_calls + ?3, input_tokens = input_tokens + ?4, output_tokens = output_tokens + ?5, ` +
        `embed_calls = embed_calls + ?6, embed_chars = embed_chars + ?7, maps_calls = maps_calls + ?8${args.touch ? ", updated_at = ?9" : ""}${args.extraSet ?? ""} ` +
        `WHERE id = ?1 AND user_id = ?2${args.extraWhere ?? ""}`,
    )
    .bind(...binds);
}

/**
 * 往復を書く（data-model の 4）。batch() の1回で、往復の行（取った往復で、文を消していないときだけ）→ すすめた店（position は相談の中の続きの番号）
 * → 回数・トークン・状態の UPDATE（3往復目は finished）→ 3往復目なら文を消す3文。往復の行ができたら true（できなければ何も書いていない扱い。呼ぶ側は 409 expired）
 */
export async function recordFreeTurn(
  db: Db,
  args: {
    consultationId: number;
    userId: number;
    turn: 1 | 2 | 3;
    question: string;
    reply: string;
    mapsUsed: boolean;
    picks: { id: number; reason: string }[];
    spend: OjiFreeSpend;
    final: boolean;
    now: Date;
  },
): Promise<boolean> {
  const now = toDbDateTime(args.now);
  const owned = `EXISTS (SELECT 1 FROM oji_consultations WHERE id = ?1 AND user_id = ?2 AND kind = 'free' AND status = 'in_progress' AND free_turn = ?3 AND texts_cleared_at IS NULL)`;
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO oji_free_turns (consultation_id, turn_no, question, reply, maps_used, created_at) SELECT ?1, ?3, ?4, ?5, ?6, ?7 WHERE ${owned}`,
      )
      .bind(args.consultationId, args.userId, args.turn, args.question, args.reply, args.mapsUsed ? 1 : 0, now),
  ];
  for (const pick of args.picks) {
    statements.push(
      db
        .prepare(
          `INSERT INTO oji_recommendations (consultation_id, izakaya_id, position, reason, round, created_at) ` +
            `SELECT ?1, ?4, COALESCE((SELECT MAX(position) FROM oji_recommendations WHERE consultation_id = ?1), 0) + 1, ?5, ?3, ?6 ` +
            `WHERE EXISTS (SELECT 1 FROM oji_free_turns WHERE consultation_id = ?1 AND turn_no = ?3 AND question IS NOT NULL) AND ${owned}`,
        )
        .bind(args.consultationId, args.userId, args.turn, pick.id, pick.reason, now),
    );
  }
  statements.push(
    // 往復の行を書けたときだけ足す（書けなければ、呼ぶ側の失敗の処理〈settle〉が1回だけ足す。二重に数えない）
    spendStatement(db, {
      consultationId: args.consultationId,
      userId: args.userId,
      spend: args.spend,
      now: args.now,
      touch: true,
      extraWhere: ` AND EXISTS (SELECT 1 FROM oji_free_turns WHERE consultation_id = ?1 AND turn_no = ?10 AND question IS NOT NULL)`,
      extraBind: args.turn,
      ...(args.final ? { extraSet: `, status = 'finished'` } : {}),
    }),
  );
  if (args.final) statements.push(...clearConsultationStatements(db, { consultationId: args.consultationId, userId: args.userId, now: args.now }));
  const results = await db.batch(statements);
  return (results[0]?.meta.changes ?? 0) > 0;
}

/**
 * 2・3回目の失敗（埋め込み・生成）: 取った往復を戻し、使った回数とトークンを足す（状態は in_progress のまま）。batch() の1回
 */
export async function releaseFreeTurn(db: Db, args: { consultationId: number; userId: number; turn: 2 | 3; spend: OjiFreeSpend; now: Date }): Promise<void> {
  await db.batch([
    db
      .prepare(`UPDATE oji_consultations SET free_turn = ?3 - 1 WHERE id = ?1 AND user_id = ?2 AND kind = 'free' AND free_turn = ?3`)
      .bind(args.consultationId, args.userId, args.turn),
    spendStatement(db, { consultationId: args.consultationId, userId: args.userId, spend: args.spend, now: args.now, touch: false }),
  ]);
}

/** 1回目の失敗: 相談を failed にし、使った回数とトークンを足す（ほかの要求が先に変えていても、使った分は足す） */
export async function failFreeConsultation(db: Db, args: { consultationId: number; userId: number; spend: OjiFreeSpend; now: Date }): Promise<void> {
  await spendStatement(db, {
    consultationId: args.consultationId,
    userId: args.userId,
    spend: args.spend,
    now: args.now,
    touch: false,
    extraSet: `, status = CASE WHEN status = 'in_progress' THEN 'failed' ELSE status END`,
  }).run();
}

// ---- 探す材料（research.md R-04 の 2・R-06・R-07） ----

/** 載せている店（番号・店名・紹介・タグ・place_id〈Google マップの出典との突き合わせだけに使い、Gemini に送らない〉）と、その人の旅程表と、ベクトルの版の番号を batch() の1回で読む */
export async function readFreeSources(db: Db, userId: number): Promise<{
  shops: { id: number; name: string; description: string; tags: string[]; placeId: string }[];
  plans: { id: number; name: string | null }[];
  version: number;
}> {
  const [shopResult, tagResult, planResult, versionResult] = await db.batch([
    db.prepare(`SELECT id, name, description, place_id FROM izakayas WHERE hidden = 0 AND place_id IS NOT NULL ORDER BY id`),
    db.prepare(
      `SELECT it.izakaya_id, t.name FROM izakaya_tags it JOIN tags t ON t.id = it.tag_id JOIN izakayas i ON i.id = it.izakaya_id ` +
        `WHERE i.hidden = 0 AND i.place_id IS NOT NULL ORDER BY t.sort_order, t.id`,
    ),
    db.prepare(`SELECT id, name FROM plans WHERE user_id = ?1 ORDER BY created_at DESC, id DESC`).bind(userId),
    db.prepare(`SELECT version FROM oji_embedding_state WHERE id = 1`),
  ]);
  const tags = new Map<number, string[]>();
  for (const row of (tagResult?.results ?? []) as { izakaya_id: number; name: string }[]) {
    const list = tags.get(row.izakaya_id);
    if (list) list.push(row.name);
    else tags.set(row.izakaya_id, [row.name]);
  }
  const versionRow = (versionResult?.results as { version: number }[] | undefined)?.[0];
  return {
    shops: ((shopResult?.results ?? []) as { id: number; name: string; description: string | null; place_id: string }[]).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? "",
      tags: tags.get(row.id) ?? [],
      placeId: row.place_id,
    })),
    plans: ((planResult?.results ?? []) as { id: number; name: string | null }[]).map((row) => ({ id: row.id, name: row.name })),
    version: typeof versionRow?.version === "number" ? versionRow.version : 0,
  };
}

/** クチコミの本文を番号で読む（今あるものだけ。消したクチコミの本文は渡らない。SC-005）。書いた人の名前・日付・ユーザーの番号は読まない */
export async function readReviewBodies(db: Pick<D1Database, "prepare">, reviewIds: readonly number[]): Promise<Map<number, string>> {
  if (reviewIds.length === 0) return new Map();
  const placeholders = reviewIds.map((_, index) => `?${index + 1}`).join(", ");
  const rows = (await db.prepare(`SELECT id, body FROM izakaya_reviews WHERE id IN (${placeholders})`).bind(...reviewIds).all<{ id: number; body: string }>()).results;
  return new Map(rows.map((row) => [row.id, row.body] as const));
}

/**
 * 送り直し（通信が切れた後に同じ往復をもう一度送った）の応答のために、記録済みの往復の質問・答え・Google マップを使ったか・すすめた店（店名つき）を読む。
 * 文が消えている・その往復が無いときは null（独立レビューと PR #128 のレビューの指摘）
 */
export async function readTurnAnswer(db: Db, args: { consultationId: number; userId: number; turn: 1 | 2 | 3 }): Promise<{
  question: string;
  reply: string;
  mapsUsed: boolean;
  picks: { id: number; name: string; reason: string }[];
} | null> {
  const [turnResult, pickResult] = await db.batch([
    db
      .prepare(
        `SELECT t.question, t.reply, t.maps_used FROM oji_free_turns t JOIN oji_consultations c ON c.id = t.consultation_id ` +
          `WHERE c.id = ?1 AND c.user_id = ?2 AND t.turn_no = ?3 AND c.texts_cleared_at IS NULL AND t.question IS NOT NULL AND t.reply IS NOT NULL`,
      )
      .bind(args.consultationId, args.userId, args.turn),
    db
      .prepare(
        `SELECT r.izakaya_id, i.name, r.reason FROM oji_recommendations r JOIN oji_consultations c ON c.id = r.consultation_id ` +
          `JOIN izakayas i ON i.id = r.izakaya_id WHERE c.id = ?1 AND c.user_id = ?2 AND r.round = ?3 ORDER BY r.position`,
      )
      .bind(args.consultationId, args.userId, args.turn),
  ]);
  const turn = (turnResult?.results as { question: string; reply: string; maps_used: number }[] | undefined)?.[0];
  if (turn === undefined) return null;
  return {
    question: turn.question,
    reply: turn.reply,
    mapsUsed: turn.maps_used === 1,
    picks: ((pickResult?.results ?? []) as { izakaya_id: number; name: string; reason: string }[]).map((row) => ({
      id: row.izakaya_id,
      name: row.name,
      reason: row.reason,
    })),
  };
}
