// 取り込みの道具の中身（specs/002-data-migration の contracts/migrate-import.md、research.md R-05〜R-07）。
// CLI（scripts/migrate/import.ts）は、ここに画面・問い・秘密の入力・wrangler を渡すだけ。テストはそれらを差し替える。
//
//   pnpm migrate:import <local|staging|production> [--data] [--places [--hide-missing]] [--check | --rehearse-failure]
//
// 画面に出すのは、件数・番号・合否・理由だけ。名前・紹介文・メールアドレス・Google アカウントの ID・place_id の値・
// トークンは出さない（FR-022・FR-048）。wrangler の出力そのものは .migration/logs/ に残す（R-07）。
// F25（specs/025-oji-rag の research.md S-06 の B・R-18）: --places の最後と --embeddings で、おぢの店のベクトルを作る（lib/import-embeddings.ts）。
// F12（specs/012-place-sheet-tags の contracts/migrate-import.md）: --places のとき .migration/tags.csv があれば読み（S-02）、
// 旧番号の行のタグ・紹介文か tags.csv の名前があれば、書く先の確かめの後・当てる前に読むだけの問い合わせを1回流して、
// DB のタグとの表記違いを確かめ、見込み（タグと紹介文の変わる数と行の番号）を出してから当てる（research.md R-06・R-07）。
// --check は、テーブルがあって DB の印が migration なら、今の行の後に見込みを出す（S-03）。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import type { Dataset, DatasetReport } from "./dataset-types.ts";
import { runEmbeddingStep, type EmbeddingStepDeps } from "./import-embeddings.ts";
import { DATA_GUARDS, ImportSqlError, PLACES_GUARDS, SYNTHETIC_GUARDS, buildImportStatements, toSqlFile } from "./import-sql.ts";
import {
  checkDatasetShopsInTable,
  formatProblems,
  isSyntheticDataset,
  tagSpellingProblems,
  validateDataInput,
  validatePlacesTable,
  validateTagsFile,
  type Problem,
} from "./import-validate.ts";
import {
  CHECK_QUERIES,
  COUNT_QUERIES,
  DIAGNOSE_QUERIES,
  PLACES_DIAGNOSE_QUERIES,
  PREVIEW_QUERIES,
  VERIFY_QUERIES,
  formatPreview,
  formatVerifyAll,
  guardHits,
  parseCheck,
  parseCounts,
  parsePlacesRows,
  parsePreviewRows,
  parseVerifyRows,
  placesGuardHits,
  placesVerifyQueries,
  previewBaseFromDataset,
  previewPlaces,
  verifyImport,
  verifyPlaces,
  type PlacesVerifyResult,
  type VerifyResult,
} from "./import-verify.ts";
import { TAGS_PATH, sheetCounts, shopDescription, shopTagNames, type PlacesSheet } from "./places-sheet.ts";
import { PLACES_TABLE_PATH, PlacesTableError, readPlacesTable, readTagsFile, type PlacesTable, type TagsFileRow } from "./places-table.ts";
import {
  IMPORT_TARGETS,
  WRANGLER_LOG_DIR,
  childEnv,
  d1ExecuteArgs,
  d1MigrationsApplyArgs,
  failureReason,
  parseJsonResults,
  type Credentials,
  type FailureReason,
  type ImportTarget,
  type WranglerResult,
} from "./wrangler.ts";

export type { WranglerResult } from "./wrangler.ts";

export type ImportDeps = {
  /** リポジトリの根（.migration/ と wrangler.jsonc のある場所。wrangler もここで起こす） */
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** 画面に1行出す */
  print: (line: string) => void;
  /** 問いを出して1行を読む */
  ask: (question: string) => Promise<string>;
  /** 問いを出して、表示せずに1行を読む */
  askSecret: (question: string) => Promise<string>;
  /** wrangler を起こす（出力はログに残し、画面に出さない） */
  runWrangler: (args: string[], options: { env: NodeJS.ProcessEnv; logName: string }) => Promise<WranglerResult>;
  /** F25: おぢの店のベクトルを作る段の埋め込みの呼び出し（テストで差し替える。既定は globalThis.fetch） */
  fetch?: typeof fetch;
  /** 今の時刻（新しい店の作成日時・更新日時に使う。テストで差し替える） */
  now?: () => Date;
};

export const IMPORT_USAGE =
  "使い方: pnpm migrate:import <local|staging|production> [--data] [--places [--hide-missing]] [--embeddings] [--check | --rehearse-failure]";

const DATASET_PATH = ".migration/dataset.json";
const REPORT_PATH = ".migration/dataset-report.json";

/** 検査の名前と、画面に出す理由（contracts/migrate-import.md の「止まる理由」） */
const GUARD_TEXT: Record<string, string> = {
  ids_collide_with_new_rows: "新しいサイトの行と番号がぶつかる",
  deleted_rows_would_revive: "消した行を生き返らせる",
  db_has_rows_without_marker: "印の無い DB に行がある",
  db_is_synthetic: "合成データの DB",
  db_not_migrated: "移行データの前にテーブルだけを取り込もうとした（DB の印が migration でない）",
  shops_missing_for_table: "移行データの前にテーブルだけを取り込もうとした（テーブルの旧番号の店が DB に無い）",
  new_shop_place_id_taken: "新しい店の place_id が既にある店と同じ",
  place_id_taken_by_other_shop: "選び直した place_id がほかの店と同じ",
  unknown_tag_names: "知らないタグの名前",
  tag_name_not_unique: "同じ名前のタグが DB に2つ以上ある",
  visible_shops_not_in_table: "表示中の店がテーブルに無い（取り込むと非表示になる）",
  rehearse_failure: "わざと入れた検査",
};

/** 検査ごとの、次にすること */
const GUARD_HINT: Record<string, string> = {
  ids_collide_with_new_rows: "Claude に相談する（この画面のテーブルの名前と番号だけを貼る）",
  deleted_rows_would_revive: "Claude に相談する（この画面のテーブルの名前と番号だけを貼る）",
  db_has_rows_without_marker: "Claude に相談する（その行の扱いを決めてから流し直す）",
  db_is_synthetic: "local なら .migration/local-d1 を消して流し直す",
  db_not_migrated: "先に --data で移行データを取り込む（--data --places で一緒でもよい）",
  shops_missing_for_table: "先に --data で移行データを取り込む（--data --places で一緒でもよい）",
  new_shop_place_id_taken:
    "テーブルの行を消すか、place_id を直す（その店は既に載っている）。載っている新しい店の行なら、place_id は最初に選んだ ID のままにする（定期の処理が置き換えた ID に書き換えない）",
  place_id_taken_by_other_shop:
    "テーブルを直す（上の行の place_id を選び直す）。テーブルから消して非表示にした新しい店の ID を、旧番号の店に付けたいときは Claude に相談する",
  unknown_tag_names: "打ち間違いを直す。新しいタグが要るときは .migration/tags.csv に名前を書く",
  tag_name_not_unique: "Claude に相談する（DB のタグの名前を直す）",
  visible_shops_not_in_table:
    "テーブルの行を消していないか確かめる（旧番号の店は pnpm migrate:places を流し直すと行が戻る。載せないときも、行は消さずに非表示に 1 を書く）。新しい店の place_id を選び直したときなど、非表示にしてよいなら --hide-missing を付けて流し直す",
};

/**
 * 当てる前・--check の見込みの読むだけの問い合わせを流した後に出す1行（レビューの軽微）。wrangler の出力（.migration/logs/）に、
 * 店の紹介文とタグの名前がそのまま入るため。止まったときも、問い合わせを流していれば出す
 */
const LOGS_HAVE_VALUES = `   ${WRANGLER_LOG_DIR}/ のログには紹介文・タグの名前などの値が入っている。人に渡さない（使い終わったら消す。scripts/migrate/README.md の「片付け」）`;

const DATA_GUARD_NAMES = new Set<string>([...DATA_GUARDS, ...SYNTHETIC_GUARDS]);
const PLACES_GUARD_NAMES = new Set<string>(PLACES_GUARDS);

export async function runImport(argv: readonly string[], deps: ImportDeps): Promise<number> {
  const { print } = deps;

  // ---- 引数 ----
  let values: { data?: boolean; places?: boolean; "hide-missing"?: boolean; check?: boolean; "rehearse-failure"?: boolean; embeddings?: boolean };
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        data: { type: "boolean" },
        places: { type: "boolean" },
        "hide-missing": { type: "boolean" },
        check: { type: "boolean" },
        "rehearse-failure": { type: "boolean" },
        embeddings: { type: "boolean" },
      },
    }));
  } catch {
    return usage(print);
  }
  const [targetArg, ...rest] = positionals;
  if (!targetArg || rest.length > 0 || !(IMPORT_TARGETS as readonly string[]).includes(targetArg)) return usage(print);
  const target = targetArg as ImportTarget;
  const rehearse = values["rehearse-failure"] === true;
  const hideMissing = values["hide-missing"] === true;
  const embeddings = values.embeddings === true;
  if (values.check && (values.data || values.places || rehearse || embeddings)) return usage(print);
  if (!values.check && !values.data && !values.places && !embeddings) return usage(print);
  if (embeddings && rehearse) return usage(print);
  if (hideMissing && !values.places) return usage(print);

  try {
    if (values.check) return await runCheck(target, deps);
    // F25: --embeddings だけのときは、取り込みをせずに全店のベクトルを作り直す（本番の最初の作成。specs/025-oji-rag の research.md R-18）
    if (!values.data && !values.places) return await runEmbeddingsOnly(target, deps);
    return await runWrite(target, { data: values.data === true, places: values.places === true, hideMissing, rehearse, embeddings }, deps);
  } catch {
    // ここまで来るのは予期しないエラーだけ。メッセージに値が入りうるので出さない
    print("予期しないエラーで止まりました（値を出さないため、詳しい内容は出していません。Claude に相談してください）");
    return 1;
  }
}

function usage(print: (line: string) => void): number {
  print(IMPORT_USAGE);
  return 2;
}

// ---- --data・--places ----

type Inputs = {
  data?: { dataset: Dataset; report: DatasetReport };
  places?: { sheet: PlacesSheet };
};

async function runWrite(
  target: ImportTarget,
  options: { data: boolean; places: boolean; hideMissing: boolean; rehearse: boolean; embeddings: boolean },
  deps: ImportDeps,
): Promise<number> {
  const { print, cwd } = deps;

  // 1. 使うファイルと、書く前の確かめ（DB に触らない）
  const inputs = readInputs(options, deps);
  if (inputs === undefined) return 1;
  const { data, places } = inputs;
  // 合成の移行データ（scripts/seed/write-synthetic-dataset.ts が書いたもの）は、手元で試すためだけのもの（レビューの LOW-7）
  if (target !== "local" && data && isSyntheticDataset(data.dataset)) {
    print(`== 合成の移行データなので、${target} には取り込まない（write-synthetic-dataset.ts で書いたもの。pnpm migrate:local で作り直す）`);
    return 1;
  }

  // 2. 取り込みの SQL を作る
  let statements: string[];
  try {
    statements = buildImportStatements({
      marker: "migration",
      ...(data ? { data } : {}),
      ...(places
        ? { places: { sheet: places.sheet, now: (deps.now ?? (() => new Date()))(), ...(options.hideMissing ? { hideMissing: true } : {}) } }
        : {}),
      rehearseFailure: options.rehearse,
    });
  } catch (error) {
    print(`== 取り込みの SQL を作れない: ${error instanceof ImportSqlError ? error.message : "不明な理由"}`);
    return 1;
  }

  // 3. 書く先の確かめと、トークン
  const env = await prepareTarget(target, "write", deps);
  if (env === undefined) return 1;

  if (target === "local") {
    const migrated = await deps.runWrangler(d1MigrationsApplyArgs(target), { env, logName: "migrations-apply" });
    if (migrated.code !== 0) {
      print(`== local の D1（.migration/local-d1）にマイグレーションを当てられない`);
      print(`   理由: ${reasonText(failureReason(`${migrated.stdout}\n${migrated.stderr}`))}`);
      return 1;
    }
  }

  const query = queryRunner(target, env, deps);
  // F12: 当てる前の読むだけの問い合わせ（DB のタグとの表記違い）
  if (places && needsPreApplyRead(places.sheet)) {
    const ok = await preApplyRead(places.sheet, data, query, print);
    if (!ok) return 1;
  }

  const sqlPath = `.migration/import-${target}.sql`;
  mkdirSync(join(cwd, ".migration"), { recursive: true, mode: 0o700 });
  writeFileSync(join(cwd, sqlPath), toSqlFile(statements), { mode: 0o600 });

  const code = options.rehearse
    ? await rehearseFailure(target, sqlPath, env, query, deps)
    : await applyAndVerify(target, sqlPath, env, inputs, query, deps);
  // F25: 取り込みが成功したら、おぢの店のベクトルを作る（--places の最後。--embeddings なら全店。失敗しても取り込みは成功のまま）
  if (code === 0 && !options.rehearse && (options.places || options.embeddings)) {
    await runEmbeddingStep(embeddingDeps(target, env, query, deps), { rebuildAll: options.embeddings });
  }
  // 失敗したときも、取り込みの SQL とログには名前などの値が入っている（成功したときは消すかを聞く。レビューの LOW-6）
  if (code !== 0) {
    print(`   ${sqlPath} と ${WRANGLER_LOG_DIR}/ には名前などの値が入っている。原因を直して流し直すか、使い終わったら消す（scripts/migrate/README.md の「片付け」）`);
  }
  return code;
}

/** --embeddings だけ: 取り込みをせずに、全店のベクトルを作り直す（F25） */
async function runEmbeddingsOnly(target: ImportTarget, deps: ImportDeps): Promise<number> {
  const env = await prepareTarget(target, "write", deps);
  if (env === undefined) return 1;
  const query = queryRunner(target, env, deps);
  const created = await runEmbeddingStep(embeddingDeps(target, env, query, deps), { rebuildAll: true });
  return created === null ? 1 : 0;
}

/** ベクトルの段に渡すもの（読むだけの問い合わせと、文を1つのまとまりで当てる関数。ベクトルの SQL は当てた後に消す） */
function embeddingDeps(target: ImportTarget, env: NodeJS.ProcessEnv, query: ReturnType<typeof queryRunner>, deps: ImportDeps): EmbeddingStepDeps {
  return {
    query: async (sqls) => {
      const answer = await query(sqls, "embeddings-read");
      return "results" in answer ? answer.results : null;
    },
    apply: async (statements) => {
      const sqlPath = `.migration/embeddings-${target}.sql`;
      mkdirSync(join(deps.cwd, ".migration"), { recursive: true, mode: 0o700 });
      writeFileSync(join(deps.cwd, sqlPath), toSqlFile([...statements]), { mode: 0o600 });
      try {
        const applied = await deps.runWrangler(d1ExecuteArgs(target, ["--file", sqlPath]), { env, logName: "embeddings" });
        return applied.code === 0;
      } finally {
        rmSync(join(deps.cwd, sqlPath), { force: true });
      }
    },
    apiKey: deps.env.GEMINI_API_KEY,
    now: (deps.now ?? (() => new Date()))(),
    print: deps.print,
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  };
}

/** 当てて、突き合わせる。成功したら片付けを聞く */
async function applyAndVerify(
  target: ImportTarget,
  sqlPath: string,
  env: NodeJS.ProcessEnv,
  inputs: Inputs,
  query: ReturnType<typeof queryRunner>,
  deps: ImportDeps,
): Promise<number> {
  const { print } = deps;
  // 4. 当てる（ファイル全体が1つのまとまり）
  const applied = await deps.runWrangler(d1ExecuteArgs(target, ["--file", sqlPath]), { env, logName: "import" });
  if (applied.code !== 0) {
    const reason = failureReason(`${applied.stdout}\n${applied.stderr}`);
    print(`== ${target} に取り込む: 失敗（何も書かれていない）`);
    print(`   理由: ${reasonText(reason)}`);
    if (reason.kind === "guard") {
      const hits = await diagnose(reason.name, inputs, query);
      if (hits === undefined) print("   当たった行: 読めなかった");
      else if (hits.length > 0) print(`   当たった行: ${hits.join("、")}`);
      const hint = GUARD_HINT[reason.name];
      if (hint) print(`   すること: ${hint}`);
    }
    print("   原因を直して、同じコマンドを流し直せばよい（失敗した取り込みは何も残していない）");
    return 1;
  }
  print(`== ${target} に取り込む: 成功（1 つのまとまり）`);

  // 5. 突き合わせ
  const verified = await verify(inputs, query, print);
  if (!verified) return 1;

  // 6. 片付け
  await offerCleanup(target, deps);
  return 0;
}

/** 当てる前に DB を読むか（F12。旧番号の行のタグ・紹介文の欄に書いたものか、tags.csv の名前があるとき） */
function needsPreApplyRead(sheet: PlacesSheet): boolean {
  return sheet.shops.some((s) => shopTagNames(s) !== null || shopDescription(s) !== null) || (sheet.tagsToAdd ?? []).length > 0;
}

/**
 * 当てる前の読むだけの問い合わせ（F12 の research.md R-06・R-07、contracts/migrate-import.md の 2・4 の 2）。tags.csv の名前が DB のタグと
 * 表記だけ違えば、何も書かずに止める（false）。読めなくても止める。止めなければ見込みを出す（--data と一緒のときは移行データと比べる）。
 */
async function preApplyRead(
  sheet: PlacesSheet,
  data: Inputs["data"],
  query: ReturnType<typeof queryRunner>,
  print: (line: string) => void,
): Promise<boolean> {
  const answer = await query(PREVIEW_QUERIES.map((q) => q.sql), "pre-apply");
  try {
    return previewBeforeApply(sheet, data, answer, print);
  } finally {
    print(LOGS_HAVE_VALUES);
  }
}

/** 当てる前の読むだけの問い合わせの結果を確かめ、見込みを出す（preApplyRead の続き） */
function previewBeforeApply(sheet: PlacesSheet, data: Inputs["data"], answer: QueryAnswer, print: (line: string) => void): boolean {
  if (!("results" in answer)) {
    print(`== 書く前の確かめ（DB のタグ）: 読めなかった（理由: ${reasonText(answer.failed)}。何も書いていない）`);
    return false;
  }
  let base;
  try {
    base = parsePreviewRows(answer.results);
  } catch {
    print("== 書く前の確かめ（DB のタグ）: 結果の形が違う（何も書いていない。Claude に相談する）");
    return false;
  }
  const problems = tagSpellingProblems(sheet.tagsToAdd ?? [], base.tags.map((t) => t.name), "DB");
  if (problems.length > 0) {
    print("== 書く前の確かめ（DB のタグ）: 問題あり（何も書いていない）");
    for (const line of formatProblems(problems)) print(`   ${line}`);
    return false;
  }
  const preview = data
    ? formatPreview(
        previewPlaces({ sheet, base: previewBaseFromDataset(data.dataset) }),
        "== 当てる前の見込み（移行データと比べた。空の DB への最初の取り込みの数。タグと紹介文だけ）",
      )
    : formatPreview(previewPlaces({ sheet, base }), "== 当てる前の見込み（DB と比べた。タグと紹介文だけ）");
  for (const line of preview) print(line);
  return true;
}

/** 使うファイルを読んで画面に出し、書く前の確かめを通す。止まるときは理由を出して undefined */
function readInputs(options: { data: boolean; places: boolean }, deps: ImportDeps): Inputs | undefined {
  const { print, cwd } = deps;
  let datasetJson: unknown;
  let reportJson: unknown;
  if (options.data) {
    datasetJson = readJson(join(cwd, DATASET_PATH), `移行データ（${DATASET_PATH}）`, print);
    if (datasetJson === undefined) return undefined;
    reportJson = readJson(join(cwd, REPORT_PATH), `移行データのレポート（${REPORT_PATH}）`, print);
    if (reportJson === undefined) return undefined;
  }
  let table: PlacesTable | null = null;
  if (options.places) {
    try {
      table = readPlacesTable(join(cwd, PLACES_TABLE_PATH));
    } catch (error) {
      print(`店の確認のテーブル（${PLACES_TABLE_PATH}）を読めない: ${error instanceof PlacesTableError ? error.message : "不明な理由"}`);
      return undefined;
    }
    if (table === null) {
      print(`店の確認のテーブル（${PLACES_TABLE_PATH}）が無い（先に pnpm migrate:places で作る。scripts/migrate/README.md）`);
      return undefined;
    }
  }
  // tags.csv（F12 の S-02。--places のとき、あれば読む）
  let tagsRows: TagsFileRow[] | null = null;
  if (options.places) {
    try {
      tagsRows = readTagsFile(join(cwd, TAGS_PATH));
    } catch (error) {
      print(`tags.csv（${TAGS_PATH}）を読めない: ${error instanceof PlacesTableError ? error.message : "不明な理由"}`);
      return undefined;
    }
  }

  const problems: Problem[] = [];
  let data: Inputs["data"];
  if (options.data) {
    const validated = validateDataInput(datasetJson, reportJson);
    if (validated.ok) data = { dataset: validated.dataset, report: validated.report };
    else problems.push(...validated.problems);
  }
  let places: Inputs["places"];
  if (table !== null) {
    // --data と一緒のときだけ、番号が移行データにあるかを確かめる（--places だけのときは SQL の検査で DB と比べる）
    const ids = data ? new Set(data.dataset.izakayas.map((s) => s.id)) : null;
    const validated = validatePlacesTable(table, ids);
    if (validated.ok) places = { sheet: validated.sheet };
    else problems.push(...validated.problems);
    // 移行データの店の行が無いと、取り込みはその店を非表示にするか、表示中なら止まる（レビューの MEDIUM-1）
    if (ids !== null) problems.push(...checkDatasetShopsInTable(table, ids));
  }
  if (tagsRows !== null) {
    // --data と一緒のときは、移行データのタグとの表記違いもここで確かめる（DB とは当てる前に。research.md R-07）
    const validated = validateTagsFile(tagsRows, data ? data.dataset.tags.map((t) => t.name) : null);
    if (!validated.ok) problems.push(...validated.problems);
    else if (places && validated.tagsToAdd.length > 0) places.sheet.tagsToAdd = validated.tagsToAdd;
  }

  const lines: string[] = [];
  if (options.data) lines.push(`--data  ${DATASET_PATH}（${datasetCounts(datasetJson)}）`);
  if (table !== null) lines.push(`--places ${PLACES_TABLE_PATH}（${places ? sheetCounts(places.sheet) : `行 ${table.rows.length}`}）`);
  if (table !== null) {
    lines.push(tagsRows === null ? `--places ${TAGS_PATH} は無い（タグは足さない）` : `--places ${TAGS_PATH}（名前 ${tagsRows.length}）`);
  }
  print(`== 入力: ${lines[0]}`);
  for (const line of lines.slice(1)) print(`         ${line}`);

  if (problems.length > 0) {
    print("== 書く前の確かめ: 問題あり（何も書いていない）");
    for (const line of formatProblems(problems)) print(`   ${line}`);
    return undefined;
  }
  print("== 書く前の確かめ: 問題なし");
  return { ...(data ? { data } : {}), ...(places ? { places } : {}) };
}

/** 検査で止まったときに、当たった行を読むだけの問い合わせで調べる。読めなければ undefined */
async function diagnose(guard: string, inputs: Inputs, query: ReturnType<typeof queryRunner>): Promise<string[] | undefined> {
  if (DATA_GUARD_NAMES.has(guard) && inputs.data) {
    const answer = await query(DIAGNOSE_QUERIES.map((q) => q.sql), "diagnose");
    return "results" in answer ? guardHits(guard, answer.results, inputs.data.dataset) : undefined;
  }
  if (PLACES_GUARD_NAMES.has(guard) && inputs.places && guard !== "db_not_migrated") {
    const answer = await query(PLACES_DIAGNOSE_QUERIES.map((q) => q.sql), "diagnose");
    return "results" in answer ? placesGuardHits(guard, answer.results, inputs.places.sheet) : undefined;
  }
  return [];
}

async function verify(inputs: Inputs, query: ReturnType<typeof queryRunner>, print: (line: string) => void): Promise<boolean> {
  const dataSqls = inputs.data ? VERIFY_QUERIES.map((q) => q.sql) : [];
  const placesQueries = inputs.places ? placesVerifyQueries(inputs.places.sheet) : [];
  const placesSqls = placesQueries.map((q) => q.sql);
  const answer = await query([...dataSqls, ...placesSqls], "verify");
  if (!("results" in answer)) {
    print(`== 突き合わせ: 読めなかった（理由: ${reasonText(answer.failed)}）`);
    return false;
  }
  let data: VerifyResult | undefined;
  let places: PlacesVerifyResult | undefined;
  try {
    if (inputs.data) {
      const snapshot = parseVerifyRows(answer.results.slice(0, dataSqls.length));
      data = verifyImport({ data: inputs.data, snapshot, ...(inputs.places ? { sheet: inputs.places.sheet } : {}) });
    }
    if (inputs.places) {
      const snapshot = parsePlacesRows(answer.results.slice(dataSqls.length), placesQueries);
      places = verifyPlaces({ sheet: inputs.places.sheet, snapshot });
    }
  } catch {
    print("== 突き合わせ: 結果の形が違う（Claude に相談する）");
    return false;
  }
  for (const line of formatVerifyAll({ ...(data ? { data } : {}), ...(places ? { places } : {}) })) print(line);
  return (data?.ok ?? true) && (places?.ok ?? true);
}

// ---- --rehearse-failure ----

async function rehearseFailure(
  target: ImportTarget,
  sqlPath: string,
  env: NodeJS.ProcessEnv,
  query: ReturnType<typeof queryRunner>,
  deps: ImportDeps,
): Promise<number> {
  const { print } = deps;
  const countsNow = async (logName: string) => {
    const answer = await query(COUNT_QUERIES.map((q) => q.sql), logName);
    if (!("results" in answer)) {
      print(`   件数を読めなかった（理由: ${reasonText(answer.failed)}）`);
      return undefined;
    }
    try {
      return parseCounts(answer.results);
    } catch {
      print("   件数の結果の形が違う");
      return undefined;
    }
  };

  const before = await countsNow("rehearse-before");
  if (before === undefined) return 1;
  const applied = await deps.runWrangler(d1ExecuteArgs(target, ["--file", sqlPath]), { env, logName: "rehearse" });
  if (applied.code === 0) {
    print(`== ${target} で失敗の練習: わざと失敗する文で止まらなかった（取り込みが書かれた。Claude に相談する）`);
    return 1;
  }
  const reason = failureReason(`${applied.stdout}\n${applied.stderr}`);
  const expected = reason.kind === "guard" && reason.name === "rehearse_failure";
  if (expected) {
    print(`== ${target} で失敗の練習: わざと入れた検査で止まった（rehearse_failure）`);
  } else {
    print(`== ${target} で失敗の練習: わざと入れた検査より前に止まった`);
    print(`   理由: ${reasonText(reason)}`);
    if (reason.kind === "not_authorized") {
      print("   番号の記録（sqlite_sequence）を書けない（権限が無い）かもしれない。Claude に相談する（research.md の Open Questions）");
    }
  }

  const after = await countsNow("rehearse-after");
  if (after === undefined) return 1;
  const changed = COUNT_QUERIES.filter((q) => before[q.key] !== after[q.key]).map((q) => `${q.key} ${before[q.key]} → ${after[q.key]}`);
  print(`   件数は当てる前と同じ: ${changed.length === 0 ? "一致" : `不一致（${changed.join("、")}）`}`);
  if (!expected || changed.length > 0) return 1;
  await offerCleanup(target, deps);
  return 0;
}

// ---- --check ----

async function runCheck(target: ImportTarget, deps: ImportDeps): Promise<number> {
  const { print } = deps;
  const env = await prepareTarget(target, "read", deps);
  if (env === undefined) return 1;
  print(`== ${target} を確かめる（何も書かない）`);
  const answer = await queryRunner(target, env, deps)(CHECK_QUERIES.map((q) => q.sql), "check");
  if (!("results" in answer)) {
    print(`   接続: できない（理由: ${reasonText(answer.failed)}）`);
    return 1;
  }
  let check;
  try {
    check = parseCheck(answer.results);
  } catch {
    print("   結果の形が違う（Claude に相談する）");
    return 1;
  }
  const counts = Object.entries(check.counts).map(([t, n]) => `${t} ${n}`);
  print("   接続: できた");
  print(`   テーブルを読める: ${counts.length} テーブル（${counts.join("・")}）`);
  print(`   参照の検査（pragma_foreign_key_check）: 違反 ${check.foreignKeyViolations}`);
  print(`   番号の記録（sqlite_sequence）: 読める（${check.sequenceRows} 行）`);
  print(`   DB の印: ${check.marker ?? "なし"}`);
  print(`   place_id があって座標の無い店: ${check.locatedMissing}`);
  const problems = check.placeIdProblems;
  print(`   place_id の確認で問題のある店: ${problems.length}${problems.length > 0 ? `（番号: ${problems.join(", ")}）` : ""}`);
  const code = check.foreignKeyViolations === 0 ? 0 : 1;
  // F12: 取り込みの見込み（S-03。終了コードは、見込みを出せないときだけ 1 にする）
  const previewOk = await checkPreview(check.marker, queryRunner(target, env, deps), deps);
  return previewOk ? code : 1;
}

/**
 * --check の取り込みの見込み（F12 の contracts/migrate-import.md の 3）。テーブルが無い・DB の印が migration でないときは出さない（true）。
 * 書く前の確かめ（PC の上）で問題があるとき・読めないときは、理由を出して false。今の CHECK_QUERIES とは別の2回目の問い合わせで読む。
 */
async function checkPreview(marker: string | null, query: ReturnType<typeof queryRunner>, deps: ImportDeps): Promise<boolean> {
  const { print, cwd } = deps;
  const problems: Problem[] = [];
  let table: PlacesTable | null;
  let tagsRows: TagsFileRow[] | null = null;
  try {
    table = readPlacesTable(join(cwd, PLACES_TABLE_PATH));
  } catch (error) {
    table = null;
    problems.push({ where: `店の確認のテーブル（${PLACES_TABLE_PATH}）`, reason: error instanceof PlacesTableError ? error.message : "読めない" });
  }
  if (table === null && problems.length === 0) {
    print("   店の確認のテーブルが無いので、見込みは出さない");
    return true;
  }
  if (marker !== "migration") {
    print("   DB の印が migration でないので、見込みは出さない（--data の後に出る）");
    return true;
  }
  try {
    tagsRows = readTagsFile(join(cwd, TAGS_PATH));
  } catch (error) {
    problems.push({ where: `tags.csv（${TAGS_PATH}）`, reason: error instanceof PlacesTableError ? error.message : "読めない" });
  }
  let sheet: PlacesSheet | undefined;
  if (table !== null) {
    const validated = validatePlacesTable(table, null);
    if (validated.ok) sheet = validated.sheet;
    else problems.push(...validated.problems);
  }
  if (tagsRows !== null) {
    const validated = validateTagsFile(tagsRows, null);
    if (!validated.ok) problems.push(...validated.problems);
    else if (sheet && validated.tagsToAdd.length > 0) sheet.tagsToAdd = validated.tagsToAdd;
  }
  if (problems.length > 0 || sheet === undefined) {
    print("   見込みを出せない（書く前の確かめで問題あり）");
    for (const line of formatProblems(problems)) print(`   ${line}`);
    return false;
  }
  const answer = await query(PREVIEW_QUERIES.map((q) => q.sql), "check-preview");
  try {
    if (!("results" in answer)) {
      print(`   見込み: 読めなかった（理由: ${reasonText(answer.failed)}）`);
      return false;
    }
    let base;
    try {
      base = parsePreviewRows(answer.results);
    } catch {
      print("   見込み: 読めなかった（理由: 結果の形が違う）");
      return false;
    }
    for (const line of formatPreview(previewPlaces({ sheet, base }), "== 取り込みの見込み（--places。タグと紹介文だけ。何も書かない）")) print(line);
    return true;
  } finally {
    print(LOGS_HAVE_VALUES);
  }
}

// ---- 共通 ----

/** staging・production では対象の名前を打ち直させ、トークンとアカウント ID を用意する。子のプロセスの環境変数を返す */
async function prepareTarget(
  target: ImportTarget,
  mode: "write" | "read",
  deps: ImportDeps,
): Promise<NodeJS.ProcessEnv | undefined> {
  if (target === "local") return childEnv(deps.env);
  const action = mode === "write" ? `${target} に書きます。` : `${target} を読みます（何も書かない）。`;
  const typed = (await deps.ask(`${action}確かめのため、対象の名前（${target}）を打ってください: `)).trim();
  if (typed !== target) {
    deps.print("対象の名前が違うので、何もしないで止めました");
    return undefined;
  }
  let credentials: Credentials;
  try {
    credentials = {
      apiToken:
        deps.env.CLOUDFLARE_API_TOKEN ||
        (await deps.askSecret("Cloudflare の API トークン（D1 の編集だけ）を貼り付けて Enter（表示されません）: ")).trim(),
      accountId:
        deps.env.CLOUDFLARE_ACCOUNT_ID || (await deps.askSecret("Cloudflare のアカウント ID を貼り付けて Enter（表示されません）: ")).trim(),
    };
  } catch {
    deps.print("トークンを読めなかった。PowerShell などの端末から流すか、環境変数 CLOUDFLARE_API_TOKEN・CLOUDFLARE_ACCOUNT_ID で渡す");
    return undefined;
  }
  if (credentials.apiToken === "" || credentials.accountId === "") {
    deps.print("トークンかアカウント ID が空なので止めました");
    return undefined;
  }
  return childEnv(deps.env, credentials);
}

type QueryAnswer = { results: unknown[][] } | { failed: FailureReason };

/** 読むだけの問い合わせを1回の wrangler で流し、文ごとの結果の行を返す */
function queryRunner(target: ImportTarget, env: NodeJS.ProcessEnv, deps: ImportDeps) {
  return async (sqls: readonly string[], logName: string): Promise<QueryAnswer> => {
    const r = await deps.runWrangler(d1ExecuteArgs(target, ["--json", "--command", sqls.join("; ")]), { env, logName });
    if (r.code !== 0) return { failed: failureReason(`${r.stdout}\n${r.stderr}`) };
    try {
      const results = parseJsonResults(r.stdout);
      if (results.length !== sqls.length) return { failed: { kind: "unknown" } };
      return { results };
    } catch {
      return { failed: { kind: "unknown" } };
    }
  };
}

async function offerCleanup(target: ImportTarget, deps: ImportDeps): Promise<void> {
  const sqlPath = `.migration/import-${target}.sql`;
  const answer = (await deps.ask(`${sqlPath} と ${WRANGLER_LOG_DIR}/ を消しますか？ [Y/n] `)).trim().toLowerCase();
  if (answer === "" || answer === "y" || answer === "yes") {
    rmSync(join(deps.cwd, sqlPath), { force: true });
    rmSync(join(deps.cwd, WRANGLER_LOG_DIR), { recursive: true, force: true });
    deps.print("消しました");
  } else {
    deps.print(`残しました（使い終わったら消す。${sqlPath} には名前などの値が入っている）`);
  }
}

function reasonText(reason: FailureReason): string {
  switch (reason.kind) {
    case "guard":
      return `${GUARD_TEXT[reason.name] ?? "検査に当たった"}（${reason.name}）`;
    case "unique":
      return `一意の索引に当たった（${reason.target}）`;
    case "not_null":
      return `必須の値が無い（${reason.target}）`;
    case "foreign_key":
      return "参照の検査に当たった";
    case "not_authorized":
      return "権限が無い（トークン・アカウント ID を確かめる。quickstart.md の 6）";
    case "network":
      return "届かない（ネットワークを確かめる）";
    case "unknown":
      return `分からない（${WRANGLER_LOG_DIR}/ のログを見る。人に渡すときは画面の内容だけにする）`;
  }
}

/** JSON のファイルを読む。無い・読めないときは、理由だけを出して undefined（JSON の誤りの文には値が入るので出さない） */
function readJson(path: string, label: string, print: (line: string) => void): unknown {
  if (!existsSync(path)) {
    print(`${label}が無い（先に pnpm migrate:local を流す。scripts/migrate/README.md）`);
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    print(`${label}を JSON として読めない`);
    return undefined;
  }
}

/** 画面に出す件数（形が違っても止まらずに数える） */
function datasetCounts(value: unknown): string {
  const d = (value ?? {}) as Record<string, unknown>;
  const n = (key: keyof Dataset) => (Array.isArray(d[key]) ? String((d[key] as unknown[]).length) : "?");
  return `店 ${n("izakayas")}・タグ ${n("tags")}・ユーザー ${n("users")}・旅程表 ${n("plans")}・旅程表の店 ${n("planItems")}・お気に入り ${n("favorites")}`;
}
