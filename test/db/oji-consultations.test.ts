// 相談の記録の文の結合テスト（app/lib/oji/consultations.server.ts。specs/010-oji-consult の data-model.md の 3、research.md S-03・R-03・R-05、
// FR-015・FR-017・FR-017a・FR-021・FR-022、tasks.md T009）。ローカルの D1（マイグレーション 0003 まで。合成データ。モックにしない）で確かめる。
// 合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（ユーザー 1〜3、載せている店・非表示の店・place_id の無い店）。
// サイトの 500 回は、合成のユーザーを 50 人（500 ÷ 1人の上限 10。F11 で 25 人から変えた）足し、oji_consultations に直接 INSERT して作る。
import { env } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import {
  claimOthersRound,
  claimPick,
  endConsultation,
  hasListedIzakayas,
  readConsultationTurns,
  readPreviousQuestions,
  readRecommendSources,
  recordAnswer,
  recordOthers,
  recordRecommendations,
  recordTurn,
  settleConsultation,
  startConsultation,
} from "../../app/lib/oji/consultations.server";
import { OJI_SITE_DAILY_LIMIT, OJI_USER_DAILY_LIMIT } from "../../app/lib/oji/limits";
import { ownPlanOptionsStatement } from "../../app/lib/plans.server";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
/** 日本時間 2026-12-16 の昼 */
const NOW = new Date("2026-12-16T03:00:00.000Z");
const DAY = "2026-12-16";
const PREVIOUS_DAY = "2026-12-15";
const USAGE = { inputTokens: 3000, outputTokens: 190 };

const OJI_TABLES = ["oji_free_turns", "oji_recommendations", "oji_consultation_turns", "oji_consultations"];
const TABLES = [...OJI_TABLES, "izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"];

let uuidCounter = 0;
/** 合成の requestId（UUID の形） */
function newRequestId(): string {
  uuidCounter += 1;
  return `00000000-0000-4000-8000-${uuidCounter.toString(16).padStart(12, "0")}`;
}

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、相談の行を残さない
  await env.DB.batch(OJI_TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
});

type ConsultationRow = {
  id: number;
  user_id: number;
  request_id: string;
  locale: string;
  status: string;
  counted: number;
  day_jst: string;
  gemini_calls: number;
  input_tokens: number;
  output_tokens: number;
};

async function consultationRows(): Promise<ConsultationRow[]> {
  return (
    await env.DB.prepare(
      `SELECT id, user_id, request_id, locale, status, counted, day_jst, gemini_calls, input_tokens, output_tokens FROM oji_consultations ORDER BY id`,
    ).all<ConsultationRow>()
  ).results;
}

async function count(table: string): Promise<number> {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).first<{ n: number }>())!.n;
}

/** 合成のユーザーを足す（番号 from から n 人） */
async function addUsers(from: number, n: number): Promise<number[]> {
  const ids = Array.from({ length: n }, (_, i) => from + i);
  await env.DB.batch(
    ids.map((id) =>
      env.DB.prepare(`INSERT INTO users (id, name, google_sub, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)`).bind(
        id,
        `合成ユーザー${id}`,
        `synthetic-oji-user-${id}`,
        toDbDateTime(SEED_TIME),
      ),
    ),
  );
  return ids;
}

/** 相談の行を直接入れる（数えの準備） */
async function insertConsultations(
  userId: number,
  n: number,
  options: { day?: string; status?: string; counted?: 0 | 1 } = {},
): Promise<void> {
  if (n === 0) return;
  const statements = Array.from({ length: n }, () =>
    env.DB.prepare(
      `INSERT INTO oji_consultations (user_id, request_id, locale, status, counted, day_jst, gemini_calls, input_tokens, output_tokens, created_at, updated_at) ` +
        `VALUES (?1, ?2, 'ja', ?3, ?4, ?5, 0, 0, 0, ?6, ?6)`,
    ).bind(userId, newRequestId(), options.status ?? "recommended", options.counted ?? 1, options.day ?? DAY, toDbDateTime(NOW)),
  );
  // D1 の batch は大きすぎないように分ける
  for (let i = 0; i < statements.length; i += 50) await env.DB.batch(statements.slice(i, i + 50));
}

async function start(userId: number, requestId = newRequestId(), locale: "ja" | "en" = "ja", now = NOW) {
  return startConsultation(env.DB, { userId, requestId, locale, now });
}

/** 始めて、1問目を記録した相談を作る */
async function startedWithFirstTurn(userId = 1): Promise<number> {
  const result = await start(userId);
  if (result.kind !== "started") throw new Error("始められなかった");
  const ok = await recordTurn(env.DB, {
    consultationId: result.consultationId,
    userId,
    turnNo: 1,
    greeting: "やあ、おぢだヨ",
    question: "何人で、呑むのカナ？",
    choices: ["ひとり", "2〜3人", "4人以上"],
    usage: USAGE,
    now: NOW,
  });
  expect(ok).toBe(true);
  return result.consultationId;
}

describe("定数", () => {
  // F11 で 20 → 10 に下げた（specs/011-oji-variety の FR-021a・S-08、tasks.md T020a）
  it("1人1日 10 回、サイト全体で1日 500 回", () => {
    expect(OJI_USER_DAILY_LIMIT).toBe(10);
    expect(OJI_SITE_DAILY_LIMIT).toBe(500);
  });
});

describe("載せている店があるか（3.1 の前の確かめ）", () => {
  it("合成データには載せている店がある", async () => {
    expect(await hasListedIzakayas(env.DB)).toBe(true);
  });

  it("店が0件なら無い", async () => {
    await env.DB.batch(["izakaya_reviews", "plan_items", "favorites", "izakaya_tags", "izakayas"].map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
    expect(await hasListedIzakayas(env.DB)).toBe(false);
  });

  it("全部が非表示なら無い", async () => {
    await env.DB.prepare(`UPDATE izakayas SET hidden = 1`).run();
    expect(await hasListedIzakayas(env.DB)).toBe(false);
  });

  it("place_id が無い店だけなら無い", async () => {
    await env.DB.prepare(`UPDATE izakayas SET place_id = NULL`).run();
    expect(await hasListedIzakayas(env.DB)).toBe(false);
  });
});

describe("始める（3.1。回数の確かめと作成）", () => {
  it("作った行: in_progress・counted 1・日本時間の日付・Gemini の回数とトークンは 0", async () => {
    const requestId = newRequestId();
    const result = await start(1, requestId, "en");
    expect(result.kind).toBe("started");
    const rows = await consultationRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      user_id: 1,
      request_id: requestId,
      locale: "en",
      status: "in_progress",
      counted: 1,
      day_jst: DAY,
      gemini_calls: 0,
      input_tokens: 0,
      output_tokens: 0,
    });
    if (result.kind === "started") expect(result.consultationId).toBe(rows[0]!.id);
  });

  it("日は日本時間で決まる（UTC 15:00 は次の日）", async () => {
    await start(1, newRequestId(), "ja", new Date("2026-12-16T15:00:00.000Z"));
    expect((await consultationRows())[0]!.day_jst).toBe("2026-12-17");
  });

  it("1人の今日の数え 9 → 作れる、10 → limited（counted = 0 の行を作る）、scope は user", async () => {
    await insertConsultations(1, OJI_USER_DAILY_LIMIT - 1);
    expect((await start(1)).kind).toBe("started");
    expect(await start(1)).toEqual({ kind: "limited", scope: "user" });
    const limited = (await consultationRows()).filter((r) => r.status === "limited");
    expect(limited).toHaveLength(1);
    expect(limited[0]).toMatchObject({ user_id: 1, counted: 0, day_jst: DAY });
  });

  it("サイトの今日の数え 499 → 作れる、500 → limited（ほかの人の行で数える）、scope は site", async () => {
    const users = await addUsers(101, OJI_SITE_DAILY_LIMIT / OJI_USER_DAILY_LIMIT);
    for (const userId of users) await insertConsultations(userId, OJI_USER_DAILY_LIMIT);
    // 500 行から1行を前の日に移して 499 にする
    await env.DB.prepare(`UPDATE oji_consultations SET day_jst = ?1 WHERE id = (SELECT MIN(id) FROM oji_consultations)`).bind(PREVIOUS_DAY).run();
    expect((await start(1)).kind).toBe("started");
    expect(await start(2)).toEqual({ kind: "limited", scope: "site" });
    expect((await consultationRows()).filter((r) => r.counted === 1 && r.day_jst === DAY)).toHaveLength(OJI_SITE_DAILY_LIMIT);
  });

  it("前の日（day_jst が違う）の行は数えない", async () => {
    await insertConsultations(1, 30, { day: PREVIOUS_DAY });
    expect((await start(1)).kind).toBe("started");
  });

  it("limited と counted = 0 の行は数えない", async () => {
    await insertConsultations(1, OJI_USER_DAILY_LIMIT - 1);
    await insertConsultations(1, 5, { status: "limited", counted: 0 });
    expect((await start(1)).kind).toBe("started");
  });

  it("失敗・断った相談（counted = 1）は数えたまま", async () => {
    await insertConsultations(1, OJI_USER_DAILY_LIMIT / 2, { status: "failed" });
    await insertConsultations(1, OJI_USER_DAILY_LIMIT / 2, { status: "rejected" });
    expect(await start(1)).toEqual({ kind: "limited", scope: "user" });
  });

  it("上限で断った行は1人1日1行まで（2回目は行を作らず、limited を返す）", async () => {
    await insertConsultations(1, OJI_USER_DAILY_LIMIT);
    expect(await start(1)).toEqual({ kind: "limited", scope: "user" });
    const before = await count("oji_consultations");
    expect(await start(1)).toEqual({ kind: "limited", scope: "user" });
    expect(await start(1)).toEqual({ kind: "limited", scope: "user" });
    expect(await count("oji_consultations")).toBe(before);
  });

  it("前の日に limited の行があっても、今日の limited の行は作る", async () => {
    await insertConsultations(1, 1, { day: PREVIOUS_DAY, status: "limited", counted: 0 });
    await insertConsultations(1, OJI_USER_DAILY_LIMIT);
    expect(await start(1)).toEqual({ kind: "limited", scope: "user" });
    expect((await consultationRows()).filter((r) => r.status === "limited" && r.day_jst === DAY)).toHaveLength(1);
  });

  it("同じ requestId の2回目は行を作らず、AUTOINCREMENT の番号を進めない", async () => {
    const requestId = newRequestId();
    const first = await start(1, requestId);
    expect(first.kind).toBe("started");
    const second = await start(1, requestId);
    expect(second).toMatchObject({ kind: "existing", status: "in_progress", firstTurn: null });
    expect(await count("oji_consultations")).toBe(1);
    const third = await start(1);
    if (first.kind !== "started" || third.kind !== "started") throw new Error("始められなかった");
    expect(third.consultationId).toBe(first.consultationId + 1);
  });

  it("同じ requestId の2回目は、1問目があればそれを返す（答え済みかも）", async () => {
    const requestId = newRequestId();
    const first = await start(1, requestId);
    if (first.kind !== "started") throw new Error("始められなかった");
    await recordTurn(env.DB, {
      consultationId: first.consultationId,
      userId: 1,
      turnNo: 1,
      greeting: "やあ",
      question: "何人？",
      choices: ["ひとり", "ふたり"],
      usage: USAGE,
      now: NOW,
    });
    expect(await start(1, requestId)).toEqual({
      kind: "existing",
      consultationId: first.consultationId,
      status: "in_progress",
      firstTurn: { greeting: "やあ", question: "何人？", choices: ["ひとり", "ふたり"], answered: false },
    });
    await recordAnswer(env.DB, { consultationId: first.consultationId, userId: 1, turnNo: 1, choice: 1, now: NOW });
    expect(await start(1, requestId)).toMatchObject({ kind: "existing", firstTurn: { answered: true } });
  });

  it("同じ requestId の2回目は、状態をそのまま返す（failed・recommended）", async () => {
    const requestId = newRequestId();
    const first = await start(1, requestId);
    if (first.kind !== "started") throw new Error("始められなかった");
    await endConsultation(env.DB, { consultationId: first.consultationId, userId: 1, status: "failed", geminiCalls: 1, usage: USAGE, now: NOW });
    expect(await start(1, requestId)).toMatchObject({ kind: "existing", status: "failed" });
  });

  it("同じ requestId の limited の行の2回目は limited（数え直さない）", async () => {
    await insertConsultations(1, OJI_USER_DAILY_LIMIT);
    const requestId = newRequestId();
    expect(await start(1, requestId)).toEqual({ kind: "limited", scope: "user" });
    const before = await count("oji_consultations");
    expect(await start(1, requestId)).toEqual({ kind: "limited", scope: "user" });
    expect(await count("oji_consultations")).toBe(before);
  });

  it("ほかの人の同じ requestId は、別の相談として作れる", async () => {
    const requestId = newRequestId();
    expect((await start(1, requestId)).kind).toBe("started");
    expect((await start(2, requestId)).kind).toBe("started");
    expect((await consultationRows()).map((r) => [r.user_id, r.request_id])).toEqual([
      [1, requestId],
      [2, requestId],
    ]);
  });
});

describe("1問目・次の質問を記録する（3.2・3.4）", () => {
  it("やりとりの行が入り、gemini_calls とトークンが足される", async () => {
    const id = await startedWithFirstTurn(1);
    const turn = await env.DB.prepare(`SELECT turn_no, greeting, question, choices_json, answer_index FROM oji_consultation_turns WHERE consultation_id = ?1`)
      .bind(id)
      .first();
    expect(turn).toEqual({
      turn_no: 1,
      greeting: "やあ、おぢだヨ",
      question: "何人で、呑むのカナ？",
      choices_json: JSON.stringify(["ひとり", "2〜3人", "4人以上"]),
      answer_index: null,
    });
    expect((await consultationRows())[0]).toMatchObject({ gemini_calls: 1, input_tokens: 3000, output_tokens: 190 });

    await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW });
    expect(
      await recordTurn(env.DB, {
        consultationId: id,
        userId: 1,
        turnNo: 2,
        greeting: null,
        question: "お腹は？",
        choices: ["がっつり", "少し"],
        usage: { inputTokens: 100, outputTokens: 10 },
        now: NOW,
      }),
    ).toBe(true);
    expect((await consultationRows())[0]).toMatchObject({ gemini_calls: 2, input_tokens: 3100, output_tokens: 200 });
    expect(await count("oji_consultation_turns")).toBe(2);
  });

  it("ほかの人の相談には、やりとりの行も数えの更新も入らない", async () => {
    const result = await start(1);
    if (result.kind !== "started") throw new Error("始められなかった");
    const ok = await recordTurn(env.DB, {
      consultationId: result.consultationId,
      userId: 2,
      turnNo: 1,
      greeting: "やあ",
      question: "何人？",
      choices: ["a", "b"],
      usage: USAGE,
      now: NOW,
    });
    expect(ok).toBe(false);
    expect(await count("oji_consultation_turns")).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ gemini_calls: 0, input_tokens: 0, output_tokens: 0 });
  });

  it("in_progress でない相談には、やりとりの行も数えの更新も入らない", async () => {
    const result = await start(1);
    if (result.kind !== "started") throw new Error("始められなかった");
    await endConsultation(env.DB, { consultationId: result.consultationId, userId: 1, status: "failed", geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW });
    const ok = await recordTurn(env.DB, {
      consultationId: result.consultationId,
      userId: 1,
      turnNo: 1,
      greeting: "やあ",
      question: "何人？",
      choices: ["a", "b"],
      usage: USAGE,
      now: NOW,
    });
    expect(ok).toBe(false);
    expect(await count("oji_consultation_turns")).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 0, input_tokens: 0 });
  });
});

describe("答えを記録する（3.3）", () => {
  it("その人の相談のやりとりと状態を読む（選択肢は配列で）", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await readConsultationTurns(env.DB, id, 1)).toEqual({
      status: "in_progress",
      // F11 で足した（specs/011-oji-variety の data-model.md の 3.3）
      kind: "normal",
      varietyJson: null,
      locale: "ja",
      geminiCalls: 1,
      turns: [{ turnNo: 1, question: "何人で、呑むのカナ？", choices: ["ひとり", "2〜3人", "4人以上"], answerIndex: null }],
    });
  });

  it("ほかの人の相談・無い相談は読めない（null）", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await readConsultationTurns(env.DB, id, 2)).toBeNull();
    expect(await readConsultationTurns(env.DB, id + 100, 1)).toBeNull();
  });

  it("終わった相談も読める（状態で 409 を分けるため）", async () => {
    const id = await startedWithFirstTurn(1);
    await endConsultation(env.DB, { consultationId: id, userId: 1, status: "rejected", geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW });
    expect(await readConsultationTurns(env.DB, id, 1)).toMatchObject({ status: "rejected" });
  });

  it("答えを書き、同じ答えの2回目は変わった行が 0（false）", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 2, now: NOW })).toBe(true);
    expect(await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 2, now: NOW })).toBe(false);
    expect(await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW })).toBe(false);
    const turn = await env.DB.prepare(`SELECT answer_index, answered_at FROM oji_consultation_turns WHERE consultation_id = ?1`).bind(id).first();
    expect(turn).toEqual({ answer_index: 2, answered_at: toDbDateTime(NOW) });
  });

  it("ほかの人の相談・in_progress でない相談の答えは書かない", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await recordAnswer(env.DB, { consultationId: id, userId: 2, turnNo: 1, choice: 0, now: NOW })).toBe(false);
    await endConsultation(env.DB, { consultationId: id, userId: 1, status: "failed", geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW });
    expect(await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW })).toBe(false);
    expect((await env.DB.prepare(`SELECT answer_index FROM oji_consultation_turns`).first<{ answer_index: number | null }>())!.answer_index).toBeNull();
  });
});

describe("おすすめ（3.5・3.7）", () => {
  it("店の一覧は、載せている店だけ（番号・店名・紹介文・タグの名前）。旅程表は ownPlanOptionsStatement と同じ並び", async () => {
    const sources = await readRecommendSources(env.DB, 1);
    const listed = (
      await env.DB.prepare(`SELECT id, name, description FROM izakayas WHERE hidden = 0 AND place_id IS NOT NULL ORDER BY sort_order, id`).all<{
        id: number;
        name: string;
        description: string | null;
      }>()
    ).results;
    expect(sources.izakayas.map((s) => s.id)).toEqual(listed.map((s) => s.id));
    expect(sources.izakayas.map((s) => s.name)).toEqual(listed.map((s) => s.name));
    // 非表示（8）と place_id の無い店（7）は入らない
    expect(sources.izakayas.map((s) => s.id)).not.toContain(7);
    expect(sources.izakayas.map((s) => s.id)).not.toContain(8);
    // 紹介文は NULL を空の文字にする
    expect(sources.izakayas.find((s) => s.id === 2)!.description).toBe("");
    // タグの名前（表示順）
    expect(sources.izakayas.find((s) => s.id === 4)!.tags).toEqual(["朝から", "カラオケ", "ホルモン"]);
    expect(sources.izakayas.find((s) => s.id === 1)!.tags).toEqual(["立ち飲み", "安い"]);

    const plans = (await ownPlanOptionsStatement(env.DB, 1).all<{ id: number; name: string | null }>()).results;
    expect(sources.plans).toEqual(plans.map((p) => ({ id: p.id, name: p.name })));
    expect(sources.plans.length).toBeGreaterThan(0);
  });

  it("旅程表はその人の分だけ（0 件もある）", async () => {
    expect((await readRecommendSources(env.DB, 3)).plans).toEqual([]);
    const user2 = await readRecommendSources(env.DB, 2);
    const own = (await env.DB.prepare(`SELECT id FROM plans WHERE user_id = 2`).all<{ id: number }>()).results.map((r) => r.id);
    expect(user2.plans.map((p) => p.id).sort()).toEqual(own.sort());
  });

  it("すすめた店の行と recommended への更新（gemini_calls とトークンも足す）", async () => {
    const id = await startedWithFirstTurn(1);
    const ok = await recordRecommendations(env.DB, {
      consultationId: id,
      userId: 1,
      picks: [
        { izakayaId: 4, reason: "朝から、呑めるヨ" },
        { izakayaId: 1, reason: "安いヨ" },
      ],
      usage: { inputTokens: 12000, outputTokens: 400 },
      now: NOW,
    });
    expect(ok).toBe(true);
    const rows = (
      await env.DB.prepare(`SELECT consultation_id, izakaya_id, position, reason FROM oji_recommendations ORDER BY position`).all()
    ).results;
    expect(rows).toEqual([
      { consultation_id: id, izakaya_id: 4, position: 0, reason: "朝から、呑めるヨ" },
      { consultation_id: id, izakaya_id: 1, position: 1, reason: "安いヨ" },
    ]);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 2, input_tokens: 15000, output_tokens: 590 });
  });

  it("ほかの人の相談・in_progress でない相談には、すすめた店も更新も入らない", async () => {
    const id = await startedWithFirstTurn(1);
    const pick = { consultationId: id, picks: [{ izakayaId: 1, reason: "安いヨ" }], usage: USAGE, now: NOW };
    expect(await recordRecommendations(env.DB, { ...pick, userId: 2 })).toBe(false);
    expect(await count("oji_recommendations")).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "in_progress", gemini_calls: 1 });

    await endConsultation(env.DB, { consultationId: id, userId: 1, status: "failed", geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW });
    expect(await recordRecommendations(env.DB, { ...pick, userId: 1 })).toBe(false);
    expect(await count("oji_recommendations")).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 1 });
  });
});

describe("失敗・断り（3.6）", () => {
  it("failed・rejected に変え、Gemini の回数とトークンを足す", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await endConsultation(env.DB, { consultationId: id, userId: 1, status: "failed", geminiCalls: 1, usage: { inputTokens: 50, outputTokens: 5 }, now: NOW })).toBe(true);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 2, input_tokens: 3050, output_tokens: 195 });

    const other = await startedWithFirstTurn(1);
    expect(await endConsultation(env.DB, { consultationId: other, userId: 1, status: "rejected", geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW })).toBe(true);
    expect((await consultationRows())[1]).toMatchObject({ status: "rejected", gemini_calls: 1 });
  });

  it("in_progress でない相談・ほかの人の相談は変えない", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await endConsultation(env.DB, { consultationId: id, userId: 2, status: "failed", geminiCalls: 1, usage: USAGE, now: NOW })).toBe(false);
    expect((await consultationRows())[0]).toMatchObject({ status: "in_progress", gemini_calls: 1 });
    await endConsultation(env.DB, { consultationId: id, userId: 1, status: "rejected", geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW });
    expect(await endConsultation(env.DB, { consultationId: id, userId: 1, status: "failed", geminiCalls: 1, usage: USAGE, now: NOW })).toBe(false);
    expect((await consultationRows())[0]).toMatchObject({ status: "rejected", gemini_calls: 1 });
  });
});

describe("記録の失敗の後始末（3.6a）", () => {
  it("進行中の相談は failed にし、Gemini の回数とトークンを足す", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await settleConsultation(env.DB, { consultationId: id, userId: 1, geminiCalls: 1, usage: { inputTokens: 50, outputTokens: 5 }, now: NOW })).toBe(true);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 2, input_tokens: 3050, output_tokens: 195 });
  });

  it("終わった相談は、状態を変えずに回数とトークンだけを足す", async () => {
    for (const status of ["recommended", "rejected", "failed"] as const) {
      const id = await startedWithFirstTurn(1);
      await env.DB.prepare(`UPDATE oji_consultations SET status = ?1 WHERE id = ?2`).bind(status, id).run();
      expect(await settleConsultation(env.DB, { consultationId: id, userId: 1, geminiCalls: 1, usage: USAGE, now: NOW })).toBe(true);
      const row = (await consultationRows()).find((r) => r.id === id)!;
      expect(row, status).toMatchObject({ status, gemini_calls: 2, input_tokens: 6000, output_tokens: 380 });
    }
  });

  it("ほかの人の相談は変えない（持ち主の確かめは文の条件の中）", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await settleConsultation(env.DB, { consultationId: id, userId: 2, geminiCalls: 1, usage: USAGE, now: NOW })).toBe(false);
    expect((await consultationRows())[0]).toMatchObject({ status: "in_progress", gemini_calls: 1, input_tokens: 3000, output_tokens: 190 });
  });
});

describe("batch の原子性（3.8）", () => {
  // テストの中だけで作る一時的なトリガー。相談の行の UPDATE（batch の2つ目以降の文）を失敗させる
  const TRIGGER = `CREATE TRIGGER oji_consultations_batch_test BEFORE UPDATE ON oji_consultations BEGIN SELECT RAISE(ABORT, 'synthetic oji batch failure'); END`;
  const dropTrigger = () => env.DB.prepare(`DROP TRIGGER IF EXISTS oji_consultations_batch_test`).run();

  it("1問目（3.2）: 2つ目の文が失敗したら、やりとりの行が残らない", async () => {
    const result = await start(1);
    if (result.kind !== "started") throw new Error("始められなかった");
    await env.DB.prepare(TRIGGER).run();
    try {
      await expect(
        recordTurn(env.DB, {
          consultationId: result.consultationId,
          userId: 1,
          turnNo: 1,
          greeting: "やあ",
          question: "何人？",
          choices: ["a", "b"],
          usage: USAGE,
          now: NOW,
        }),
      ).rejects.toThrow();
    } finally {
      await dropTrigger();
    }
    expect(await count("oji_consultation_turns")).toBe(0);
  });

  it("次の質問（3.4）: 2つ目の文が失敗したら、やりとりの行が残らない", async () => {
    const id = await startedWithFirstTurn(1);
    await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW });
    await env.DB.prepare(TRIGGER).run();
    try {
      await expect(
        recordTurn(env.DB, { consultationId: id, userId: 1, turnNo: 2, greeting: null, question: "お腹は？", choices: ["a", "b"], usage: USAGE, now: NOW }),
      ).rejects.toThrow();
    } finally {
      await dropTrigger();
    }
    expect(await count("oji_consultation_turns")).toBe(1);
  });

  it("おすすめ（3.5）: 状態の更新が失敗したら、すすめた店の行が残らない", async () => {
    const id = await startedWithFirstTurn(1);
    await env.DB.prepare(TRIGGER).run();
    try {
      await expect(
        recordRecommendations(env.DB, {
          consultationId: id,
          userId: 1,
          picks: [
            { izakayaId: 1, reason: "a" },
            { izakayaId: 4, reason: "b" },
          ],
          usage: USAGE,
          now: NOW,
        }),
      ).rejects.toThrow();
    } finally {
      await dropTrigger();
    }
    expect(await count("oji_recommendations")).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "in_progress" });
  });
});

describe("記録の列（FR-022、SC-006）", () => {
  it.each(OJI_TABLES)("%s に、メール・Google の ID・緯度経度・IP・セッション・Cookie に当たる列が無い", async (table) => {
    const columns = (await env.DB.prepare(`SELECT name FROM pragma_table_info(?1)`).bind(table).all<{ name: string }>()).results.map((c) => c.name);
    expect(columns.length).toBeGreaterThan(0);
    for (const column of columns) {
      expect(column).not.toMatch(/mail|google|sub|lat|lng|lon|location|ip|session|cookie|token_value|id_token/i);
    }
  });

  it("相談の列は data-model.md の 1 のとおり", async () => {
    const columns = (await env.DB.prepare(`SELECT name FROM pragma_table_info('oji_consultations') ORDER BY cid`).all<{ name: string }>()).results.map(
      (c) => c.name,
    );
    expect(columns).toEqual([
      "id",
      "user_id",
      "request_id",
      "locale",
      "status",
      "counted",
      "day_jst",
      "gemini_calls",
      "input_tokens",
      "output_tokens",
      "created_at",
      "updated_at",
      // F11 で足した列（specs/011-oji-variety の data-model.md の 1）
      "kind",
      "variety_json",
      "others_count",
      // F25 で足した列（specs/025-oji-rag の data-model の 2。マイグレーション 0009）
      "free_turn",
      "maps_calls",
      "embed_calls",
      "embed_chars",
      "texts_cleared_at",
    ]);
  });
});

// ここから F11（specs/011-oji-variety の data-model.md の 1・3、research.md R-08〜R-11、FR-006・FR-012・FR-013・FR-019〜FR-021、tasks.md T008）。
// 合成の値だけを使う（店は合成データの番号 1・2・4〜6。合成データに 3 番の店は無い。旅程表は使わない）。
describe("F11: 足した5列（data-model.md の 1）", () => {
  it("F10 の書き方で入れた行は、既定値（normal・NULL・0・NULL・0）で読める", async () => {
    await env.DB.prepare(
      `INSERT INTO oji_consultations (id, user_id, request_id, locale, status, counted, day_jst, gemini_calls, input_tokens, output_tokens, created_at, updated_at) ` +
        `VALUES (501, 1, ?1, 'ja', 'recommended', 1, ?2, 4, 0, 0, ?3, ?3)`,
    )
      .bind(newRequestId(), DAY, toDbDateTime(NOW))
      .run();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO oji_consultation_turns (consultation_id, turn_no, greeting, question, choices_json, answer_index, created_at) VALUES (501, 1, 'やあ', '合成の質問', '["a","b"]', 0, ?1)`,
      ).bind(toDbDateTime(NOW)),
      env.DB.prepare(`INSERT INTO oji_recommendations (consultation_id, izakaya_id, position, reason, created_at) VALUES (501, 1, 0, '合成の理由', ?1)`).bind(
        toDbDateTime(NOW),
      ),
    ]);
    expect(await env.DB.prepare(`SELECT kind, variety_json, others_count FROM oji_consultations WHERE id = 501`).first()).toEqual({
      kind: "normal",
      variety_json: null,
      others_count: 0,
    });
    expect(await env.DB.prepare(`SELECT reaction FROM oji_consultation_turns WHERE consultation_id = 501`).first()).toEqual({ reaction: null });
    expect(await env.DB.prepare(`SELECT round FROM oji_recommendations WHERE consultation_id = 501`).first()).toEqual({ round: 0 });
    expect(await readConsultationTurns(env.DB, 501, 1)).toMatchObject({ status: "recommended", kind: "normal", varietyJson: null });
  });

  it("相談を始めるときに variety_json を記録し、読み直せる（二重送信は1回目の値のまま）", async () => {
    const requestId = newRequestId();
    const json = JSON.stringify({ synthetic: "合成の選んだ値" });
    const result = await startConsultation(env.DB, { userId: 1, requestId, locale: "ja", now: NOW, varietyJson: json });
    if (result.kind !== "started") throw new Error("始められなかった");
    expect(await env.DB.prepare(`SELECT variety_json FROM oji_consultations WHERE id = ?1`).bind(result.consultationId).first()).toEqual({ variety_json: json });
    await startConsultation(env.DB, { userId: 1, requestId, locale: "ja", now: NOW, varietyJson: JSON.stringify({ other: 1 }) });
    expect(await env.DB.prepare(`SELECT variety_json FROM oji_consultations WHERE id = ?1`).bind(result.consultationId).first()).toEqual({ variety_json: json });
  });

  it("variety_json を渡さないと NULL（F10 と同じ）", async () => {
    const result = await start(1);
    if (result.kind !== "started") throw new Error("始められなかった");
    expect(await env.DB.prepare(`SELECT variety_json, kind, others_count FROM oji_consultations WHERE id = ?1`).bind(result.consultationId).first()).toEqual({
      variety_json: null,
      kind: "normal",
      others_count: 0,
    });
  });
});

/** 合成の題材を記録した variety_json（1問目の題材だけを読むテストに使う） */
function varietyWithFirstTopic(topic: string): string {
  return JSON.stringify({
    topics: [topic, "合成の題材2", "合成の題材3"],
    choiceCounts: [3, 3, 3],
    omakase: [false, false, false],
    knobs: {},
    greetingTopic: "合成のお題",
    time: { day: "平日", band: "昼", season: "冬" },
  });
}

/** 相談を始めて、質問の行を n 問ぶん入れる（前の問には答える）。status を変えたいときは最後に書き換える */
async function consultationWithQuestions(
  userId: number,
  questions: string[],
  options: { locale?: "ja" | "en"; status?: string; varietyJson?: string | null } = {},
): Promise<number> {
  const result = await startConsultation(env.DB, {
    userId,
    requestId: newRequestId(),
    locale: options.locale ?? "ja",
    now: NOW,
    varietyJson: options.varietyJson ?? null,
  });
  if (result.kind !== "started") throw new Error("始められなかった");
  const id = result.consultationId;
  for (const [index, question] of questions.entries()) {
    if (index > 0) await recordAnswer(env.DB, { consultationId: id, userId, turnNo: index, choice: 0, now: NOW });
    await recordTurn(env.DB, { consultationId: id, userId, turnNo: index + 1, greeting: index === 0 ? "やあ" : null, question, choices: ["a", "b"], usage: USAGE, now: NOW });
  }
  if (options.status !== undefined) await env.DB.prepare(`UPDATE oji_consultations SET status = ?1 WHERE id = ?2`).bind(options.status, id).run();
  return id;
}

describe("F11: 前回の相談の質問を読む（3.2。research.md R-08）", () => {
  it("同じ人の、1問目のある最新の相談の質問（1〜3問目の順）と、その1問目の題材", async () => {
    await consultationWithQuestions(1, ["古い合成の質問1"], { status: "recommended" });
    await consultationWithQuestions(1, ["合成の質問1", "合成の質問2", "合成の質問3"], { status: "recommended", varietyJson: varietyWithFirstTopic("合成の題材1") });
    expect(await readPreviousQuestions(env.DB, { userId: 1, locale: "ja" })).toEqual({
      questions: ["合成の質問1", "合成の質問2", "合成の質問3"],
      firstTopic: "合成の題材1",
    });
  });

  it("前回が無ければ空", async () => {
    expect(await readPreviousQuestions(env.DB, { userId: 1, locale: "ja" })).toEqual({ questions: [], firstTopic: null });
  });

  it("ほかの人の相談・断った相談・言語の違う相談・1問目の無い相談は読まない", async () => {
    await consultationWithQuestions(1, ["読むはずの合成の質問"], { status: "failed" });
    await consultationWithQuestions(2, ["ほかの人の合成の質問"]);
    await consultationWithQuestions(1, ["断った合成の質問"], { status: "rejected" });
    await consultationWithQuestions(1, ["英語の合成の質問"], { locale: "en" });
    await consultationWithQuestions(1, []); // 1問目の無い相談（Gemini の失敗の前）
    await insertConsultations(1, 1, { status: "limited", counted: 0 });
    expect(await readPreviousQuestions(env.DB, { userId: 1, locale: "ja" })).toEqual({ questions: ["読むはずの合成の質問"], firstTopic: null });
    expect(await readPreviousQuestions(env.DB, { userId: 1, locale: "en" })).toEqual({ questions: ["英語の合成の質問"], firstTopic: null });
  });

  it("variety_json が無い・形の合わない相談は、題材を null にして質問だけを返す", async () => {
    await consultationWithQuestions(1, ["合成の質問"], { varietyJson: "{壊れた" });
    expect(await readPreviousQuestions(env.DB, { userId: 1, locale: "ja" })).toEqual({ questions: ["合成の質問"], firstTopic: null });
  });

  it("読むのは1つの文（D1 の batch を使わない。prepare が1回）", async () => {
    await consultationWithQuestions(1, ["合成の質問"]);
    let prepared = 0;
    const counting = { prepare: (query: string) => ((prepared += 1), env.DB.prepare(query)) } as unknown as D1Database;
    await readPreviousQuestions(counting, { userId: 1, locale: "ja" });
    expect(prepared).toBe(1);
  });
});

describe("F11: きまぐれの持ち分（3.3。research.md R-10）", () => {
  it("1問目に答える前の進行中のふつうの相談なら持ち分を取り、kind を pick にする", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await claimPick(env.DB, { consultationId: id, userId: 1, now: NOW })).toBe("claimed");
    expect(await env.DB.prepare(`SELECT kind, status FROM oji_consultations WHERE id = ?1`).bind(id).first()).toEqual({ kind: "pick", status: "in_progress" });
  });

  it("同時の2回は、1回分だけ取れる（もう1回は conflict）", async () => {
    const id = await startedWithFirstTurn(1);
    const results = await Promise.all([
      claimPick(env.DB, { consultationId: id, userId: 1, now: NOW }),
      claimPick(env.DB, { consultationId: id, userId: 1, now: NOW }),
    ]);
    expect([...results].sort()).toEqual(["claimed", "conflict"]);
  });

  it("ほかの人の相談・無い相談は not_found（kind を変えない）", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await claimPick(env.DB, { consultationId: id, userId: 2, now: NOW })).toBe("not_found");
    expect(await claimPick(env.DB, { consultationId: id + 100, userId: 1, now: NOW })).toBe("not_found");
    expect(await env.DB.prepare(`SELECT kind FROM oji_consultations WHERE id = ?1`).bind(id).first()).toEqual({ kind: "normal" });
  });

  it("1問目に答えた後・1問目が無い・終わった相談は conflict", async () => {
    const answered = await startedWithFirstTurn(1);
    await recordAnswer(env.DB, { consultationId: answered, userId: 1, turnNo: 1, choice: 0, now: NOW });
    expect(await claimPick(env.DB, { consultationId: answered, userId: 1, now: NOW })).toBe("conflict");

    const noTurn = await start(1);
    if (noTurn.kind !== "started") throw new Error("始められなかった");
    expect(await claimPick(env.DB, { consultationId: noTurn.consultationId, userId: 1, now: NOW })).toBe("conflict");

    const ended = await startedWithFirstTurn(1);
    await endConsultation(env.DB, { consultationId: ended, userId: 1, status: "failed", geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW });
    expect(await claimPick(env.DB, { consultationId: ended, userId: 1, now: NOW })).toBe("conflict");
  });

  it("きまぐれにした相談には、答えを書けず、endConsultation も何も変えない", async () => {
    const id = await startedWithFirstTurn(1);
    expect(await claimPick(env.DB, { consultationId: id, userId: 1, now: NOW })).toBe("claimed");
    expect(await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW })).toBe(false);
    expect(await endConsultation(env.DB, { consultationId: id, userId: 1, status: "rejected", geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW })).toBe(false);
    expect((await consultationRows())[0]).toMatchObject({ status: "in_progress" });
    expect(await readConsultationTurns(env.DB, id, 1)).toMatchObject({ kind: "pick", status: "in_progress" });
  });

  it("きまぐれと答えが同時に届いたら、どちらか一方だけが通る", async () => {
    const id = await startedWithFirstTurn(1);
    const [pick, answer] = await Promise.all([
      claimPick(env.DB, { consultationId: id, userId: 1, now: NOW }),
      recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW }),
    ]);
    expect([pick === "claimed", answer].filter(Boolean)).toHaveLength(1);
  });

  it("きまぐれの店は recordRecommendations（round 0）で記録し、recommended にする", async () => {
    const id = await startedWithFirstTurn(1);
    await claimPick(env.DB, { consultationId: id, userId: 1, now: NOW });
    expect(await recordRecommendations(env.DB, { consultationId: id, userId: 1, picks: [{ izakayaId: 4, reason: "合成の理由" }], usage: USAGE, now: NOW })).toBe(true);
    expect((await env.DB.prepare(`SELECT izakaya_id, position, round FROM oji_recommendations`).all()).results).toEqual([{ izakaya_id: 4, position: 0, round: 0 }]);
    expect(await env.DB.prepare(`SELECT status, kind FROM oji_consultations WHERE id = ?1`).bind(id).first()).toEqual({ status: "recommended", kind: "pick" });
  });
});

/** おすすめまで終えた相談（最初のおすすめの店 izakayaIds、round 0） */
async function recommendedConsultation(userId = 1, izakayaIds: number[] = [1, 2]): Promise<number> {
  const id = await startedWithFirstTurn(userId);
  const ok = await recordRecommendations(env.DB, {
    consultationId: id,
    userId,
    picks: izakayaIds.map((izakayaId) => ({ izakayaId, reason: "合成の最初の理由" })),
    usage: USAGE,
    now: NOW,
  });
  expect(ok).toBe(true);
  return id;
}

type RecommendationRow = { izakaya_id: number; position: number; round: number; reason: string };
async function recommendationRows(id: number): Promise<RecommendationRow[]> {
  return (
    await env.DB.prepare(`SELECT izakaya_id, position, round, reason FROM oji_recommendations WHERE consultation_id = ?1 ORDER BY position`)
      .bind(id)
      .all<RecommendationRow>()
  ).results;
}

describe("F11: ほかの店もの回の持ち分（3.4。research.md R-11）", () => {
  it("1回目は others_count 0 のとき、2回目は 1 のときだけ取れる（3回目・飛ばした回・使った回は取れない）", async () => {
    const id = await recommendedConsultation();
    expect(await claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 2, now: NOW })).toBe(false);
    expect(await claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 1, now: NOW })).toBe(true);
    expect(await claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 1, now: NOW })).toBe(false);
    expect(await claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 2, now: NOW })).toBe(true);
    expect(await claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 3 as 2, now: NOW })).toBe(false);
    expect(await env.DB.prepare(`SELECT others_count FROM oji_consultations WHERE id = ?1`).bind(id).first()).toEqual({ others_count: 2 });
  });

  it("同時の2回（同じ回）は、1回分だけ取れる", async () => {
    const id = await recommendedConsultation();
    const results = await Promise.all([
      claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 1, now: NOW }),
      claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 1, now: NOW }),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await env.DB.prepare(`SELECT others_count FROM oji_consultations WHERE id = ?1`).bind(id).first()).toEqual({ others_count: 1 });
  });

  it("ほかの人の相談・recommended でない相談は取れない", async () => {
    const id = await recommendedConsultation();
    expect(await claimOthersRound(env.DB, { consultationId: id, userId: 2, round: 1, now: NOW })).toBe(false);
    const inProgress = await startedWithFirstTurn(1);
    expect(await claimOthersRound(env.DB, { consultationId: inProgress, userId: 1, round: 1, now: NOW })).toBe(false);
    expect(await env.DB.prepare(`SELECT others_count FROM oji_consultations WHERE id = ?1`).bind(id).first()).toEqual({ others_count: 0 });
  });
});

describe("F11: ほかの店もの記録（3.5）", () => {
  it("店の行を round つき・position は続きの番号で足し、Gemini の回数とトークンを足す。記録した店を返す", async () => {
    const id = await recommendedConsultation(1, [1, 2]);
    await claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 1, now: NOW });
    const recorded = await recordOthers(env.DB, {
      consultationId: id,
      userId: 1,
      round: 1,
      picks: [
        { izakayaId: 6, reason: "合成の理由6" },
        { izakayaId: 4, reason: "合成の理由4" },
      ],
      geminiCalls: 1,
      usage: { inputTokens: 100, outputTokens: 10 },
      now: NOW,
    });
    expect(recorded).toEqual([
      { izakayaId: 6, position: 2, reason: "合成の理由6" },
      { izakayaId: 4, position: 3, reason: "合成の理由4" },
    ]);
    expect(await recommendationRows(id)).toEqual([
      { izakaya_id: 1, position: 0, round: 0, reason: "合成の最初の理由" },
      { izakaya_id: 2, position: 1, round: 0, reason: "合成の最初の理由" },
      { izakaya_id: 6, position: 2, round: 1, reason: "合成の理由6" },
      { izakaya_id: 4, position: 3, round: 1, reason: "合成の理由4" },
    ]);
    // 最初の記録で gemini_calls 2・3000+3000、ほかの店もで 3・+100
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 3, input_tokens: 6100, output_tokens: 390 });
  });

  it("すでにすすめた店は記録せず、返さない", async () => {
    const id = await recommendedConsultation(1, [1, 2]);
    const recorded = await recordOthers(env.DB, {
      consultationId: id,
      userId: 1,
      round: 1,
      picks: [
        { izakayaId: 2, reason: "合成の重なった店" },
        { izakayaId: 5, reason: "合成の新しい店" },
      ],
      geminiCalls: 1,
      usage: USAGE,
      now: NOW,
    });
    expect(recorded).toEqual([{ izakayaId: 5, position: 2, reason: "合成の新しい店" }]);
    expect((await recommendationRows(id)).filter((row) => row.izakaya_id === 2)).toHaveLength(1);
  });

  it("1回目と2回目が重なっても、同じ店を2度記録せず、position がぶつからず、回数とトークンは両方残る", async () => {
    const id = await recommendedConsultation(1, [1, 2]);
    await claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 1, now: NOW });
    await claimOthersRound(env.DB, { consultationId: id, userId: 1, round: 2, now: NOW });
    const [first, second] = await Promise.all([
      recordOthers(env.DB, {
        consultationId: id,
        userId: 1,
        round: 1,
        picks: [
          { izakayaId: 6, reason: "合成の1回目A" },
          { izakayaId: 4, reason: "合成の1回目B" },
        ],
        geminiCalls: 1,
        usage: { inputTokens: 100, outputTokens: 10 },
        now: NOW,
      }),
      recordOthers(env.DB, {
        consultationId: id,
        userId: 1,
        round: 2,
        picks: [
          { izakayaId: 4, reason: "合成の2回目A" },
          { izakayaId: 5, reason: "合成の2回目B" },
        ],
        geminiCalls: 1,
        usage: { inputTokens: 200, outputTokens: 20 },
        now: NOW,
      }),
    ]);
    const rows = await recommendationRows(id);
    expect(rows.map((row) => row.position)).toEqual([0, 1, 2, 3, 4]);
    expect(new Set(rows.map((row) => row.izakaya_id)).size).toBe(rows.length);
    expect(rows.map((row) => row.izakaya_id).sort((a, b) => a - b)).toEqual([1, 2, 4, 5, 6]);
    // 返したのは本当に記録した店だけ（4 はどちらか一方だけ）
    expect([...first, ...second].map((pick) => pick.izakayaId).sort((a, b) => a - b)).toEqual([4, 5, 6]);
    expect((await consultationRows())[0]).toMatchObject({ gemini_calls: 4, input_tokens: 6300, output_tokens: 410 });
  });

  it("0 店（none）と失敗のときは、行を足さずに回数とトークンだけを足す（キーが無くて呼ばなかったときは回数を足さない）", async () => {
    const id = await recommendedConsultation(1, [1]);
    expect(await recordOthers(env.DB, { consultationId: id, userId: 1, round: 1, picks: [], geminiCalls: 1, usage: { inputTokens: 50, outputTokens: 5 }, now: NOW })).toEqual(
      [],
    );
    expect(await recordOthers(env.DB, { consultationId: id, userId: 1, round: 2, picks: [], geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW })).toEqual(
      [],
    );
    expect(await count("oji_recommendations")).toBe(1);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 3, input_tokens: 6050, output_tokens: 385 });
  });

  it("ほかの人の相談には、店の行も回数とトークンも入らない", async () => {
    const id = await recommendedConsultation(1, [1]);
    expect(
      await recordOthers(env.DB, { consultationId: id, userId: 2, round: 1, picks: [{ izakayaId: 6, reason: "合成" }], geminiCalls: 1, usage: USAGE, now: NOW }),
    ).toEqual([]);
    expect(await count("oji_recommendations")).toBe(1);
    expect((await consultationRows())[0]).toMatchObject({ gemini_calls: 2, input_tokens: 6000 });
  });

  it("recommended でない相談には店の行を足さない（回数とトークンは足す）", async () => {
    const id = await recommendedConsultation(1, [1]);
    await env.DB.prepare(`UPDATE oji_consultations SET status = 'failed' WHERE id = ?1`).bind(id).run();
    expect(
      await recordOthers(env.DB, { consultationId: id, userId: 1, round: 1, picks: [{ izakayaId: 6, reason: "合成" }], geminiCalls: 1, usage: USAGE, now: NOW }),
    ).toEqual([]);
    expect(await count("oji_recommendations")).toBe(1);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 3 });
  });
});

describe("F11: 反応の一言の記録（3.6・3.7。FR-012）", () => {
  const reactionOf = async (id: number, turnNo: number) =>
    (await env.DB.prepare(`SELECT reaction FROM oji_consultation_turns WHERE consultation_id = ?1 AND turn_no = ?2`).bind(id, turnNo).first<{ reaction: string | null }>())!
      .reaction;

  it("次の質問の記録と一緒に、答えた問（1つ前の問）の行に反応を書く", async () => {
    const id = await startedWithFirstTurn(1);
    await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW });
    expect(
      await recordTurn(env.DB, { consultationId: id, userId: 1, turnNo: 2, greeting: null, question: "合成の2問目", choices: ["a", "b"], reaction: "合成の反応", usage: USAGE, now: NOW }),
    ).toBe(true);
    expect(await reactionOf(id, 1)).toBe("合成の反応");
    expect(await reactionOf(id, 2)).toBeNull();
  });

  it("反応が null（捨てた）なら書かない", async () => {
    const id = await startedWithFirstTurn(1);
    await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW });
    await recordTurn(env.DB, { consultationId: id, userId: 1, turnNo: 2, greeting: null, question: "合成の2問目", choices: ["a", "b"], reaction: null, usage: USAGE, now: NOW });
    expect(await reactionOf(id, 1)).toBeNull();
  });

  it("おすすめの記録と一緒に、3問目の行に反応を書く（状態を変える前に）", async () => {
    const id = await consultationWithQuestions(1, ["合成の1問目", "合成の2問目", "合成の3問目"]);
    await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 3, choice: 1, now: NOW });
    expect(
      await recordRecommendations(env.DB, { consultationId: id, userId: 1, picks: [{ izakayaId: 1, reason: "合成" }], reaction: "合成の3問目への反応", usage: USAGE, now: NOW }),
    ).toBe(true);
    expect(await reactionOf(id, 3)).toBe("合成の3問目への反応");
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended" });
  });

  it("ほかの人の相談・終わった相談には反応を書かない", async () => {
    const id = await startedWithFirstTurn(1);
    await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW });
    expect(
      await recordTurn(env.DB, { consultationId: id, userId: 2, turnNo: 2, greeting: null, question: "合成", choices: ["a", "b"], reaction: "ほかの人の反応", usage: USAGE, now: NOW }),
    ).toBe(false);
    expect(await reactionOf(id, 1)).toBeNull();

    await endConsultation(env.DB, { consultationId: id, userId: 1, status: "failed", geminiCalls: 0, usage: { inputTokens: 0, outputTokens: 0 }, now: NOW });
    expect(
      await recordTurn(env.DB, { consultationId: id, userId: 1, turnNo: 2, greeting: null, question: "合成", choices: ["a", "b"], reaction: "終わった後の反応", usage: USAGE, now: NOW }),
    ).toBe(false);
    expect(
      await recordRecommendations(env.DB, { consultationId: id, userId: 1, picks: [{ izakayaId: 1, reason: "合成" }], reaction: "終わった後の反応", usage: USAGE, now: NOW }),
    ).toBe(false);
    expect(await reactionOf(id, 1)).toBeNull();
  });
});

describe("F11: batch の原子性（反応とほかの店も）", () => {
  const TRIGGER = `CREATE TRIGGER oji_consultations_f11_batch_test BEFORE UPDATE ON oji_consultations BEGIN SELECT RAISE(ABORT, 'synthetic oji batch failure'); END`;
  const dropTrigger = () => env.DB.prepare(`DROP TRIGGER IF EXISTS oji_consultations_f11_batch_test`).run();

  it("次の質問と反応: 相談の更新が失敗したら、やりとりの行も反応も残らない", async () => {
    const id = await startedWithFirstTurn(1);
    await recordAnswer(env.DB, { consultationId: id, userId: 1, turnNo: 1, choice: 0, now: NOW });
    await env.DB.prepare(TRIGGER).run();
    try {
      await expect(
        recordTurn(env.DB, { consultationId: id, userId: 1, turnNo: 2, greeting: null, question: "合成", choices: ["a", "b"], reaction: "合成の反応", usage: USAGE, now: NOW }),
      ).rejects.toThrow();
    } finally {
      await dropTrigger();
    }
    expect(await count("oji_consultation_turns")).toBe(1);
    expect((await env.DB.prepare(`SELECT reaction FROM oji_consultation_turns WHERE consultation_id = ?1`).bind(id).first<{ reaction: string | null }>())!.reaction).toBeNull();
  });

  it("ほかの店も: 回数とトークンの更新が失敗したら、店の行が残らない", async () => {
    const id = await recommendedConsultation(1, [1]);
    await env.DB.prepare(TRIGGER).run();
    try {
      await expect(
        recordOthers(env.DB, {
          consultationId: id,
          userId: 1,
          round: 1,
          picks: [
            { izakayaId: 6, reason: "a" },
            { izakayaId: 4, reason: "b" },
          ],
          geminiCalls: 1,
          usage: USAGE,
          now: NOW,
        }),
      ).rejects.toThrow();
    } finally {
      await dropTrigger();
    }
    expect(await count("oji_recommendations")).toBe(1);
  });
});
