// 合成の埋め込み（specs/025-oji-rag の research.md R-17）。E2E の差し替え（embedding-client.e2e.server.ts）と、合成データを入れる処理
// （scripts/seed/）の両方が使う決まった関数。実データではない。文から決まった 768 個の値（長さ 1）を作る。
// ほかのファイルを読み込まない（Node の scripts から拡張子つきで読めるように）。次元の既定は embedding-codec.ts の OJI_EMBEDDING_DIMENSIONS と同じ 768。

/** 文の FNV-1a（32 ビット）を種にした乱数で、長さ 1 の値を作る */
export function syntheticEmbedding(text: string, dimensions = 768): number[] {
  let seed = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    seed ^= text.charCodeAt(i);
    seed = Math.imul(seed, 0x01000193) >>> 0;
  }
  const values: number[] = [];
  let norm = 0;
  let state = seed || 1;
  for (let i = 0; i < dimensions; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const value = state / 0xffffffff - 0.5;
    values.push(value);
    norm += value * value;
  }
  const length = Math.sqrt(norm) || 1;
  return values.map((value) => value / length);
}
