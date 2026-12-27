// 合成データのコマンドが wrangler を起こす部分（pnpm db:seed・pnpm db:reset。specs/002-data-migration の research.md S-07）。
//
// - Windows の PowerShell・Mac・Linux で同じに動くように、shell を使わず、Node 自身で wrangler の JS の入口を起こす
//   （scripts/migrate/lib/wrangler.ts の wranglerCommand）。
// - 手元の D1 の合成データだけを扱うので、wrangler の出力の取り出しは失敗の理由だけにする（成功のときは件数だけを出す）。

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { failureReason, wranglerCommand } from "../../migrate/lib/wrangler.ts";
import { toSqlFile } from "../../migrate/lib/import-sql.ts";
import { buildSeedStatements, syntheticCheckinStatements, syntheticEmbeddingStatements, syntheticReviewStatements } from "../seed-sql.ts";
import { SYNTHETIC_REVIEWS, SYNTHETIC_SEED_DATASET } from "../synthetic.ts";
import {
  LocalOnlyError,
  SEED_SQL_PATH,
  assertLocalOnly,
  localChildEnv,
  migrationsApplyArgs,
  seedExecuteArgs,
} from "./local-d1.ts";

export type RunResult = { code: number; output: string };

/** wrangler を起こし、終わるのを待つ（出力は画面に出さずに返す） */
export async function runLocalWrangler(args: readonly string[]): Promise<RunResult> {
  const cmd = wranglerCommand(args, { env: localChildEnv(process.env) });
  return new Promise<RunResult>((resolve) => {
    const child = spawn(cmd.command, cmd.args, cmd.options);
    const chunks: Buffer[] = [];
    child.stdout?.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr?.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", (error) => resolve({ code: 1, output: `wrangler を起こせない: ${error.message}` }));
    child.on("close", (code) => resolve({ code: code ?? 1, output: Buffer.concat(chunks).toString("utf8") }));
  });
}

/** 失敗の理由を、直し方と一緒に1つの文にする */
export function seedFailureMessage(output: string): string {
  const reason = failureReason(output);
  if (reason.kind === "guard" && reason.name === "db_is_migration") {
    return "手元の D1 に移行データの印があるので、何も書かずに止めました（合成データと混ぜない）。まっさらにするときは pnpm db:reset を流してください。";
  }
  if (reason.kind === "guard" && reason.name === "db_has_rows_without_marker") {
    return "手元の D1 に印の無い行があるので、何も書かずに止めました。まっさらにするときは pnpm db:reset を流してください。";
  }
  if (/no such table/i.test(output)) {
    return "手元の D1 にテーブルがありません。先に pnpm db:migrate:local を流してください（まっさらにするときは pnpm db:reset）。";
  }
  if (reason.kind === "unique") {
    return `一意の値がぶつかりました（${reason.target}）。合成データの値を、新しいサイトで作った行が使っています。pnpm db:reset でまっさらにしてください。`;
  }
  return "合成データを入れられませんでした（何も書いていません）。wrangler の出力の最後:\n" + output.trim().split(/\r?\n/).slice(-15).join("\n");
}

/** 合成データの SQL を書き、手元の D1 に当てる。成功なら 0。合成のクチコミ（F23）とチェックイン（F24）も同じファイル（同じまとまり）に入れる */
export async function seedLocal(now: Date = new Date()): Promise<number> {
  mkdirSync(dirname(SEED_SQL_PATH), { recursive: true });
  writeFileSync(
    SEED_SQL_PATH,
    toSqlFile([...buildSeedStatements(now), ...syntheticReviewStatements(), ...syntheticCheckinStatements(), ...(await syntheticEmbeddingStatements(now))]),
  );
  console.log(`== 合成データを手元の D1 に入れる（${SEED_SQL_PATH}）`);
  const result = await runLocalWrangler(seedExecuteArgs(SEED_SQL_PATH));
  if (result.code !== 0) {
    console.error(seedFailureMessage(result.output));
    return 1;
  }
  console.log(seedSummary());
  return 0;
}

/** 入れた合成データの件数の1行（成功のときに出す） */
export function seedSummary(): string {
  const d = SYNTHETIC_SEED_DATASET;
  return (
    `合成データを入れた: 店 ${d.izakayas.length}・タグ ${d.tags.length}・店とタグの組 ${d.izakayaTags.length}・ユーザー ${d.users.length}` +
    `・旅程表 ${d.plans.length}・旅程表の店 ${d.planItems.length}・お気に入り ${d.favorites.length}・クチコミ ${SYNTHETIC_REVIEWS.length}（2回目も同じ結果）`
  );
}

/** 手元の D1 にマイグレーションを当てる。成功なら 0 */
export async function migrateLocal(): Promise<number> {
  console.log("== マイグレーションを手元の D1 に当てる");
  const result = await runLocalWrangler(migrationsApplyArgs());
  if (result.code !== 0) {
    console.error("マイグレーションを当てられませんでした。wrangler の出力の最後:\n" + result.output.trim().split(/\r?\n/).slice(-15).join("\n"));
    return 1;
  }
  return 0;
}

/**
 * コマンドの始めの確かめ。引数があれば使い方を出して 2 で、CLOUDFLARE_ENV が staging・production なら 1 で終える
 * （どちらも wrangler を起こす前、ファイルを書く前）
 */
export function checkStart(args: readonly string[], usage: string): void {
  if (args.length > 0) {
    console.error(usage);
    process.exit(2);
  }
  try {
    assertLocalOnly(process.env);
  } catch (error) {
    if (!(error instanceof LocalOnlyError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}
