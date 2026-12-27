-- F25 西成おぢの RAG 化と「自由に聞く」（specs/025-oji-rag の data-model の 1・2）。
-- 店とクチコミの検索用のベクトル、ベクトルの版（1行）、自由に聞くの往復を足し、相談の行に5列を足す。足すだけ（テーブルの作り直しなし）。
-- CreateTable
CREATE TABLE "oji_shop_embeddings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "izakaya_id" INTEGER NOT NULL,
    "source_hash" TEXT NOT NULL,
    "vector" TEXT NOT NULL,
    "scale" REAL NOT NULL,
    "created_at" DATETIME NOT NULL,
    CONSTRAINT "oji_shop_embeddings_izakaya_id_fkey" FOREIGN KEY ("izakaya_id") REFERENCES "izakayas" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- CreateTable
CREATE TABLE "oji_review_embeddings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "review_id" INTEGER NOT NULL,
    "izakaya_id" INTEGER NOT NULL,
    "source_hash" TEXT NOT NULL,
    "vector" TEXT NOT NULL,
    "scale" REAL NOT NULL,
    "created_at" DATETIME NOT NULL,
    CONSTRAINT "oji_review_embeddings_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "izakaya_reviews" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT "oji_review_embeddings_izakaya_id_fkey" FOREIGN KEY ("izakaya_id") REFERENCES "izakayas" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- CreateTable
CREATE TABLE "oji_embedding_state" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "oji_free_turns" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "consultation_id" INTEGER NOT NULL,
    "turn_no" INTEGER NOT NULL,
    "question" TEXT,
    "reply" TEXT,
    "maps_used" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL,
    CONSTRAINT "oji_free_turns_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "oji_consultations" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- AlterTable（列を足すだけ。テーブルの作り直しを避けるため、Prisma の作り直しの文を 0004 と同じ ADD COLUMN に置き換えた。
-- 結果のスキーマが prisma/schema.prisma と同じことは scripts/check-migrations.ts の 4 で確かめる）
ALTER TABLE "oji_consultations" ADD COLUMN "free_turn" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "oji_consultations" ADD COLUMN "maps_calls" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "oji_consultations" ADD COLUMN "embed_calls" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "oji_consultations" ADD COLUMN "embed_chars" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "oji_consultations" ADD COLUMN "texts_cleared_at" DATETIME;

-- CreateIndex
CREATE UNIQUE INDEX "oji_shop_embeddings_izakaya_id_key" ON "oji_shop_embeddings"("izakaya_id");

-- CreateIndex
CREATE UNIQUE INDEX "oji_review_embeddings_review_id_key" ON "oji_review_embeddings"("review_id");

-- CreateIndex
CREATE INDEX "oji_review_embeddings_izakaya_id_idx" ON "oji_review_embeddings"("izakaya_id");

-- CreateIndex
CREATE UNIQUE INDEX "oji_free_turns_consultation_id_turn_no_key" ON "oji_free_turns"("consultation_id", "turn_no");

-- ベクトルの版の行（id = 1。ベクトルを変えるたびに version を上げる。research.md R-06）
INSERT INTO "oji_embedding_state" ("id", "version", "updated_at") VALUES (1, 0, '1970-01-01T00:00:00.000+00:00');
