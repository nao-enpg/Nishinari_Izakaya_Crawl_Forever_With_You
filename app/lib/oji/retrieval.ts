// 近さで店を選ぶ（specs/025-oji-rag の research.md R-06・S-07、spec FR-015、data-model の 5 の EmbeddingRow・RankedShop）。
// D1 を読まない純粋な関数。読み込みと isolate のメモリは embeddings.server.ts。
// - 店の点数 = 店のベクトルの近さと、その店のクチコミの近さの一番高いものの、大きいほう。同点は店の番号の小さい順
// - 載せている店（shops に渡した店）だけを残して上位 limit 店。クチコミは店ごとに近い順に reviewsPerShop 件まで
// - 必ず入れる店: 今の質問と前の質問に載せている店の店名がそのまま入っている店（NFKC にそろえ空白を除いて比べる。3文字未満の店名は比べない）と、
//   前の往復ですすめた店。新しい往復のものから順に枠の先に入れ、limit を超えたら古い往復のものを落とす
import { dotQuantized } from "./embedding-codec";

export type EmbeddingRow = {
  kind: "shop" | "review";
  izakayaId: number;
  /** クチコミの行だけ。店の行は null */
  reviewId: number | null;
  values: Int8Array;
  scale: number;
};

export type RankedShop = {
  izakayaId: number;
  /** 近さ（ベクトルが無い店を必ず入れたときは -Infinity） */
  score: number;
  /** その店のクチコミの番号（近い順に多くて reviewsPerShop 件） */
  reviewIds: number[];
  /** 必ず入れる店として入れたか */
  forced: boolean;
};

/** 前の往復（新しい順に渡す） */
export type PreviousTurn = { question: string; recommendedIds: readonly number[] };

export type RankInput = {
  /** 質問のベクトル（縮めていない値） */
  query: ArrayLike<number>;
  rows: readonly EmbeddingRow[];
  /** 載せている店（hidden = 0 AND place_id IS NOT NULL）の番号と店名 */
  shops: readonly { id: number; name: string }[];
  /** 今の質問 */
  question: string;
  /** 前の往復（新しい順） */
  previous?: readonly PreviousTurn[];
  limit: number;
  reviewsPerShop: number;
};

/** 店名の突き合わせの形（NFKC・空白を除く・英字は小文字） */
export function nameKey(text: string): string {
  return text.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
}

/** 店名が短すぎて比べない長さ（未満） */
const NAME_MIN_LENGTH = 3;

/** 文の中に店名がそのまま入っている店の番号（店の番号の小さい順） */
export function shopsNamedIn(text: string, shops: readonly { id: number; name: string }[]): number[] {
  const haystack = nameKey(text);
  if (haystack === "") return [];
  return shops
    .filter((shop) => {
      const key = nameKey(shop.name);
      return Array.from(key).length >= NAME_MIN_LENGTH && haystack.includes(key);
    })
    .map((shop) => shop.id)
    .sort((a, b) => a - b);
}

/** 上位の店を選ぶ。ベクトルが1行も無ければ空 */
export function rankShops(input: RankInput): RankedShop[] {
  if (input.rows.length === 0 || input.limit <= 0) return [];
  const listed = new Set(input.shops.map((shop) => shop.id));

  const shopScore = new Map<number, number>();
  const reviewScores = new Map<number, { reviewId: number; score: number }[]>();
  for (const row of input.rows) {
    if (!listed.has(row.izakayaId)) continue;
    const score = dotQuantized(row.values, row.scale, input.query);
    if (row.kind === "shop") {
      shopScore.set(row.izakayaId, Math.max(shopScore.get(row.izakayaId) ?? -Infinity, score));
    } else if (row.reviewId !== null) {
      const list = reviewScores.get(row.izakayaId) ?? [];
      list.push({ reviewId: row.reviewId, score });
      reviewScores.set(row.izakayaId, list);
    }
  }

  const reviewsOf = (izakayaId: number): number[] =>
    (reviewScores.get(izakayaId) ?? [])
      .slice()
      .sort((a, b) => b.score - a.score || a.reviewId - b.reviewId)
      .slice(0, Math.max(0, input.reviewsPerShop))
      .map((item) => item.reviewId);
  const scoreOf = (izakayaId: number): number => {
    const reviewBest = (reviewScores.get(izakayaId) ?? []).reduce((best, item) => Math.max(best, item.score), -Infinity);
    return Math.max(shopScore.get(izakayaId) ?? -Infinity, reviewBest);
  };

  // 必ず入れる店（新しい往復から）
  const forced: number[] = [];
  const pushForced = (ids: readonly number[]) => {
    for (const id of ids) if (listed.has(id) && !forced.includes(id)) forced.push(id);
  };
  pushForced(shopsNamedIn(input.question, input.shops));
  for (const turn of input.previous ?? []) {
    pushForced(turn.recommendedIds);
    pushForced(shopsNamedIn(turn.question, input.shops));
  }
  const kept = forced.slice(0, input.limit);
  const result: RankedShop[] = kept.map((izakayaId) => ({ izakayaId, score: scoreOf(izakayaId), reviewIds: reviewsOf(izakayaId), forced: true }));

  const candidates = new Set<number>([...shopScore.keys(), ...reviewScores.keys()]);
  const ranked = Array.from(candidates)
    .filter((id) => !kept.includes(id))
    .map((izakayaId) => ({ izakayaId, score: scoreOf(izakayaId) }))
    .sort((a, b) => b.score - a.score || a.izakayaId - b.izakayaId);
  for (const item of ranked) {
    if (result.length >= input.limit) break;
    result.push({ izakayaId: item.izakayaId, score: item.score, reviewIds: reviewsOf(item.izakayaId), forced: false });
  }
  return result;
}
