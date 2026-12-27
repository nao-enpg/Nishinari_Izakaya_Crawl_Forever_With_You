// Google マップで調べる店の判定（specs/025-oji-rag の research.md S-02、spec FR-018）。純粋な関数。
// - 質問に載せている店の店名がそのまま入っている（retrieval.ts の shopsNamedIn。3文字未満の店名は比べない）→ その店
// - または、前の答えの店を指す言葉があり、同じ相談の前の往復ですすめた店がある → その店（すすめた順）
// どちらも無ければ空（店選びの質問・雑談では調べない）。サーバーが呼ぶ前に決める
import { nameKey, shopsNamedIn } from "./retrieval";

/** 前の答えの店を指す言葉（日本語と英語。NFKC・空白なし・小文字にそろえて比べる） */
const POINTER_WORDS = [
  "そこ",
  "その店",
  "そのお店",
  "この店",
  "このお店",
  "あの店",
  "あのお店",
  "あそこ",
  "さっきの",
  "1軒目",
  "2軒目",
  "3軒目",
  "一軒目",
  "二軒目",
  "三軒目",
  "最初の店",
  "thatplace",
  "thatshop",
  "thatbar",
  "thisplace",
  "thisshop",
  "thatone",
  "thefirst",
  "thesecond",
  "thethird",
].map(nameKey);

export function mapsShopIds(input: {
  question: string;
  shops: readonly { id: number; name: string }[];
  /** 同じ相談の前の往復ですすめた店の番号（全部） */
  previousRecommendedIds: readonly number[];
}): number[] {
  const named = shopsNamedIn(input.question, input.shops);
  if (named.length > 0) return named;
  // 「そこそこ」（ほどほどの意味）を「そこ」と取り違えないよう、先に外す（PR #128 のレビューの指摘）
  const key = nameKey(input.question).replaceAll(nameKey("そこそこ"), "");
  return POINTER_WORDS.some((word) => key.includes(word)) ? [...new Set(input.previousRecommendedIds)] : [];
}
