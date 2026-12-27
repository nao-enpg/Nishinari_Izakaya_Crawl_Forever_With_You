// 相談の口のログの1行（specs/010-oji-consult の research.md R-10、FR-022、憲法 III）。
// 要求ごとの1行（type: "request"。F1）のほかに、相談の口ごとに1行 type: "oji" を出す（console.log の JSON の1行。今のログの出し方と同じ）。
// 出すのは決まった項目だけ（step・result・geminiStatus・ms・inputTokens・outputTokens）。ユーザーの番号・相談の番号・本文・質問・選択肢・理由・
// Gemini の応答の中身は、引数に余計な項目があっても出さない（項目を1つずつ写す。app/lib/auth/auth-log.server.ts と同じやり方）。
// F11（specs/011-oji-variety の research.md R-13）: step に pick（きまぐれ）・others（ほかの店も）、result に none（0 店）・exhausted（残りの店が無い）を足した。
// 前置き・理由・反応・題材・前回の質問・回の番号は出さない。

/** result の一覧（R-10） */
export const OJI_LOG_RESULTS = [
  "ok",
  "limited",
  "invalid",
  "rejected",
  "conflict",
  "not_found",
  "resting",
  "no_izakayas",
  "timeout",
  "failed",
  "server",
  "none",
  "exhausted",
  // F25（specs/025-oji-rag の contracts/http.md の 2・3）
  "expired",
] as const;

export type OjiLogResult = (typeof OJI_LOG_RESULTS)[number];

/** step の一覧（F11 で pick・others を足した） */
const OJI_LOG_STEPS = ["start", "answer", "pick", "others", "ask"] as const;
export type OjiLogStep = (typeof OJI_LOG_STEPS)[number];

export type OjiLogInput = {
  /** start: 相談を始める口、answer: 答える口、pick: きまぐれの口、others: ほかの店もの口 */
  step: OjiLogStep;
  result: OjiLogResult;
  /** Gemini の応答の状態の番号。呼ばなかった・応答が無かったときは無し */
  geminiStatus?: number;
  /** 壁時計のミリ秒（Gemini を待つ時間を含む） */
  ms: number;
  inputTokens: number;
  outputTokens: number;
  /** F25（ask だけ）: Google マップを調べたか・出典の数・調べた文章が失敗でサイトだけの答えにしたか */
  maps?: boolean;
  sources?: number;
  fallback?: boolean;
  /** ask だけ: Google マップの呼び出しの応答の状態の番号（応答が無ければ無し。2026-12-27） */
  mapsStatus?: number;
  /** ask だけ: Google マップの出典が、聞かれた店と違う店だったので使わなかったか（そのときだけ書く。2026-12-27） */
  otherPlace?: boolean;
  /** 3問の後のおすすめ（answer）だけ: 答えのうち、どの店にも合わなかった問の数（2026-12-27） */
  missed?: number;
};

export type OjiLog = {
  type: "oji";
  step: OjiLogStep;
  result: OjiLogResult;
  geminiStatus?: number;
  ms: number;
  inputTokens: number;
  outputTokens: number;
  maps?: boolean;
  sources?: number;
  fallback?: boolean;
  mapsStatus?: number;
  otherPlace?: boolean;
  missed?: number;
};

const RESULTS: ReadonlySet<string> = new Set(OJI_LOG_RESULTS);
const STEPS: ReadonlySet<string> = new Set(OJI_LOG_STEPS);

/** 数でない・有限でない値は 0 にし、整数に丸める */
function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
}

/** 行の文字列（JSON の1行）を作る。決まった項目だけを、決まった順で写す */
export function ojiLogLine(input: OjiLogInput): string {
  const log: OjiLog = {
    type: "oji",
    // 型の外から一覧に無い値が来ても、その文は出さない
    step: STEPS.has(input.step) ? input.step : "start",
    // 型の外から一覧に無い値が来ても、その文は出さない
    result: RESULTS.has(input.result) ? input.result : "server",
  } as OjiLog;
  // 項目の順を決まった順にする（geminiStatus は result の後。F25 の maps・sources・fallback は outputTokens の後）
  if (typeof input.geminiStatus === "number" && Number.isInteger(input.geminiStatus)) log.geminiStatus = input.geminiStatus;
  log.ms = count(input.ms);
  log.inputTokens = count(input.inputTokens);
  log.outputTokens = count(input.outputTokens);
  if (log.step === "ask") {
    log.maps = input.maps === true;
    log.sources = count(input.sources);
    log.fallback = input.fallback === true;
    if (typeof input.mapsStatus === "number" && Number.isInteger(input.mapsStatus)) log.mapsStatus = input.mapsStatus;
    if (input.otherPlace === true) log.otherPlace = true;
  }
  if (log.step === "answer" && input.missed !== undefined) log.missed = count(input.missed);
  return JSON.stringify(log);
}
