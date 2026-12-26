// 合成データを入れる文（specs/002-data-migration の research.md S-07、contracts/checks-and-seed.md の「合成データ」）。
// pnpm db:seed（scripts/seed/seed.ts）が .wrangler/tmp/seed.sql に1行に1文で書き、workerd のテスト（test/db/seed.test.ts）が
// batch() で当てる。取り込みと同じ関数（scripts/migrate/lib/import-sql.ts）で、DB の印は synthetic。
//
// 手元の D1 に入れるのは F4 の分を足した SYNTHETIC_SEED_DATASET（F2 の移行のテストが使う SYNTHETIC_DATASET は変えない）。
//
// 何も読み込まない（Node の部品も外の部品も。workerd のテストからも読むため）。
//
// F23（specs/023-izakaya-reviews の tasks.md T011）: 合成のクチコミは移行データの形（Dataset）に無いので、番号をキーにした upsert の文を
// 別の関数（syntheticReviewStatements）で作る（取り込みの import-sql.ts には触らない）。buildSeedStatements には入れない
// （マイグレーションを途中の版までしか当てない DB〈test/db/migrations.test.ts〉にも buildSeedStatements を当てるため）。
// pnpm db:seed・db:reset（scripts/seed/lib/run.ts）と workerd のテストの種入れは、buildSeedStatements の後ろに足して、同じまとまりで当てる。
// 取り込みの文の検査（_import_guard。移行データの印の DB・印が無く行がある DB）で止まるときは、同じまとまりの中なので、この文も書かれない。
// クチコミを書く人は、合成データにすでにいるユーザー（1〜3）。ユーザーの番号は AUTOINCREMENT なので、高い番号の人を足すと、
// 後でログインで作られる人の番号が変わる（test/db/login.test.ts）。
//
// F24（specs/024-izakaya-checkins の tasks.md T011）: 合成のチェックインも同じ考えで、別の関数（syntheticCheckinStatements）にする。
// syntheticReviewStatements には入れない（ほかの多くのテストのファイルは、消すテーブルの並びに izakaya_checkins を持たないため。
// 入れると、そのファイルの users・izakayas を消す文が外部キーで止まる）。使うのは pnpm db:seed・db:reset と test/db/seed.test.ts だけ。

import { encodeVector, quantize, reviewSourceText, shopSourceText, sourceHash } from "../../app/lib/oji/embedding-codec.ts";
import { syntheticEmbedding } from "../../app/lib/oji/synthetic-embedding.ts";
import { buildImportStatements, sqlInt, sqlString, type SyntheticShop } from "../migrate/lib/import-sql.ts";
import {
  SYNTHETIC_CHECKINS,
  SYNTHETIC_REVIEWS,
  SYNTHETIC_SEED_DATASET,
  SYNTHETIC_SEED_EXTRAS,
  locationAgeRange,
  locationFetchedAt,
  syntheticDatasetReport,
} from "./synthetic.ts";

/** 合成データ専用の店の値。座標の取得日時は、入れる時刻（now）から決める */
export function syntheticShops(now: Date): SyntheticShop[] {
  return SYNTHETIC_SEED_EXTRAS.map((e) => ({
    izakayaId: e.izakayaId,
    placeId: e.placeId,
    hidden: e.hidden,
    location:
      e.location === null
        ? null
        : {
            lat: e.location.lat,
            lng: e.location.lng,
            fetchedAt: locationFetchedAt(e.location.age, now),
            keep: locationAgeRange(e.location.age, now),
          },
  }));
}

/** 1つの文に入れる行の数（文の長さを抑える） */
const ROWS_PER_STATEMENT = 20;

/** 合成のクチコミの upsert の文（番号をキーにする。何度流しても同じ結果。合成データはいつも上書きする。buildSeedStatements の後ろに足す） */
export function syntheticReviewStatements(): string[] {
  const statements: string[] = [];
  const reviewRows = SYNTHETIC_REVIEWS.map(
    (r) =>
      `(${sqlInt(r.id)}, ${sqlInt(r.izakayaId)}, ${sqlInt(r.userId)}, ${sqlString(r.requestId)}, ${sqlString(r.display)}, ` +
      `${r.displayName === null ? "NULL" : sqlString(r.displayName)}, ${sqlString(r.body)}, ${sqlString(r.dayJst)}, ` +
      `${sqlString(r.createdAt)}, ${sqlString(r.createdAt)})`,
  );
  for (let i = 0; i < reviewRows.length; i += ROWS_PER_STATEMENT) {
    statements.push(
      `INSERT INTO "izakaya_reviews" ("id", "izakaya_id", "user_id", "request_id", "display", "display_name", "body", "day_jst", "created_at", "updated_at") ` +
        `VALUES ${reviewRows.slice(i, i + ROWS_PER_STATEMENT).join(", ")} ` +
        `ON CONFLICT ("id") DO UPDATE SET "izakaya_id" = excluded."izakaya_id", "user_id" = excluded."user_id", ` +
        `"request_id" = excluded."request_id", "display" = excluded."display", "display_name" = excluded."display_name", ` +
        `"body" = excluded."body", "day_jst" = excluded."day_jst", "created_at" = excluded."created_at", "updated_at" = excluded."updated_at"`,
    );
  }
  return statements;
}

/** 合成のチェックインの upsert の文（番号をキーにする。何度流しても同じ結果。syntheticReviewStatements の後ろに足す） */
export function syntheticCheckinStatements(): string[] {
  const statements: string[] = [];
  const rows = SYNTHETIC_CHECKINS.map(
    (c) => `(${sqlInt(c.id)}, ${sqlInt(c.izakayaId)}, ${sqlInt(c.userId)}, ${sqlString(c.visitDay)}, ${sqlString(c.createdAt)})`,
  );
  for (let i = 0; i < rows.length; i += ROWS_PER_STATEMENT) {
    statements.push(
      `INSERT INTO "izakaya_checkins" ("id", "izakaya_id", "user_id", "visit_day", "created_at") ` +
        `VALUES ${rows.slice(i, i + ROWS_PER_STATEMENT).join(", ")} ` +
        `ON CONFLICT ("id") DO UPDATE SET "izakaya_id" = excluded."izakaya_id", "user_id" = excluded."user_id", ` +
        `"visit_day" = excluded."visit_day", "created_at" = excluded."created_at"`,
    );
  }
  return statements;
}

/** 合成データを入れる文（1つのまとまりで当てる。合成のクチコミは入らない。syntheticReviewStatements） */
export function buildSeedStatements(now: Date): string[] {
  return buildImportStatements({
    marker: "synthetic",
    data: { dataset: SYNTHETIC_SEED_DATASET, report: syntheticDatasetReport(SYNTHETIC_SEED_DATASET) },
    synthetic: syntheticShops(now),
  });
}

/**
 * 合成のベクトルの upsert の文（F25。specs/025-oji-rag の research.md R-17）。合成データの全店と合成のクチコミに、E2E の差し替えと同じ決まった関数
 * （app/lib/oji/synthetic-embedding.ts）で作ったベクトルを入れ、版を上げる。元の文のハッシュは本物と同じ作り方（定期処理が作り直さないように）。
 * 実データではない。syntheticReviewStatements の後ろに足す（クチコミのベクトルはクチコミの行を参照するため）
 */
export async function syntheticEmbeddingStatements(now: Date): Promise<string[]> {
  const tagNames = new Map(SYNTHETIC_SEED_DATASET.tags.map((tag) => [tag.id, tag] as const));
  const shopName = new Map(SYNTHETIC_SEED_DATASET.izakayas.map((shop) => [shop.id, shop.name] as const));
  const stamp = sqlString(toDbDateTimeForSeed(now));
  const shopRows: string[] = [];
  for (const shop of SYNTHETIC_SEED_DATASET.izakayas) {
    const tags = SYNTHETIC_SEED_DATASET.izakayaTags
      .filter((link) => link.izakayaId === shop.id)
      .map((link) => tagNames.get(link.tagId))
      .filter((tag) => tag !== undefined)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      .map((tag) => tag.name);
    const text = shopSourceText({ name: shop.name, description: shop.description, tags });
    const q = quantize(syntheticEmbedding(text));
    shopRows.push(`(${sqlInt(shop.id)}, ${sqlString(await sourceHash(text))}, ${sqlString(encodeVector(q.values))}, ${q.scale}, ${stamp})`);
  }
  const reviewRows: string[] = [];
  for (const review of SYNTHETIC_REVIEWS) {
    const text = reviewSourceText(shopName.get(review.izakayaId) ?? "", review.body);
    const q = quantize(syntheticEmbedding(text));
    reviewRows.push(
      `(${sqlInt(review.id)}, ${sqlInt(review.izakayaId)}, ${sqlString(await sourceHash(text))}, ${sqlString(encodeVector(q.values))}, ${q.scale}, ${stamp})`,
    );
  }
  const statements: string[] = [];
  for (let i = 0; i < shopRows.length; i += ROWS_PER_STATEMENT) {
    statements.push(
      `INSERT INTO "oji_shop_embeddings" ("izakaya_id", "source_hash", "vector", "scale", "created_at") VALUES ${shopRows.slice(i, i + ROWS_PER_STATEMENT).join(", ")} ` +
        `ON CONFLICT ("izakaya_id") DO UPDATE SET "source_hash" = excluded."source_hash", "vector" = excluded."vector", "scale" = excluded."scale", "created_at" = excluded."created_at"`,
    );
  }
  for (let i = 0; i < reviewRows.length; i += ROWS_PER_STATEMENT) {
    statements.push(
      `INSERT INTO "oji_review_embeddings" ("review_id", "izakaya_id", "source_hash", "vector", "scale", "created_at") VALUES ${reviewRows.slice(i, i + ROWS_PER_STATEMENT).join(", ")} ` +
        `ON CONFLICT ("review_id") DO UPDATE SET "izakaya_id" = excluded."izakaya_id", "source_hash" = excluded."source_hash", "vector" = excluded."vector", "scale" = excluded."scale", "created_at" = excluded."created_at"`,
    );
  }
  statements.push(`UPDATE "oji_embedding_state" SET "version" = "version" + 1, "updated_at" = ${stamp} WHERE "id" = 1`);
  return statements;
}

/** D1 に書く日時の形（app/lib/db-datetime.ts の toDbDateTime と同じ） */
function toDbDateTimeForSeed(date: Date): string {
  return date.toISOString().replace(/Z$/, "+00:00");
}
