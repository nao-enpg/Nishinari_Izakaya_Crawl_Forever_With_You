# Contract: 相談の口（HTTP。F25 で変える・足すところ）

**Spec**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md) | 元の約束: `specs/010-oji-consult/contracts/http.md` と `specs/011-oji-variety/contracts/http.md`（ここに書かないところはそのまま）

F10 の共通の決まり（POST だけ、JSON の本文、`userContext` で 401、ユーザーの値を受けない、相談の番号は本文、`Cache-Control: no-store`、`type: "oji"` のログの1行）と、状態の一覧（F10 の 1）は、新しい口にもそのまま当てはまる。変えるのは次の2つ。

- **本文の大きさの上限**: `POST /oji/ask` だけ 8,192 バイト（200 書記素の質問〈絵文字の合成を含む。2,000 コード単位まで〉が UTF-8 で収まるため）。ほかの口は 1,024 バイトのまま。
- **1つの要求で呼ぶ Gemini**: `POST /oji/ask` は、埋め込み1回と生成1回（店のことを聞かれたときは、Google マップだけの文章の生成をもう1回、同時に呼ぶ。research.md S-01・R-04）。3問の口は今のまま（生成1回。埋め込みなし）。

## 1. `POST /oji/consultations`・`/oji/answers`・`/oji/pick`・`/oji/others`（変えるところ）

- 要求と応答の形は変えない。
- `POST /oji/consultations`: 相談の行を作る `batch()` に、同じ人の消していない自由に聞くの文を消す3文を足す（data-model の 4）。
- おすすめの段（`answers` の3問目・`pick`・`others`）: 今のまま（全店の資料・クチコミなし。research.md R-10）。

## 2. `POST /oji/ask`（自由に聞く。新しい）

要求の本文:

| 往復 | 本文 |
| --- | --- |
| 1回目 | `{ "requestId": "<UUID>", "locale": "ja" \| "en", "turn": 1, "question": "<文>" }` |
| 2・3回目 | `{ "consultationId": 12, "turn": 2 \| 3, "question": "<文>" }` |

- `question` は research.md R-03 で整えて 1〜200 書記素。外れたら 400 `invalid`（Gemini を呼ばない。数えない）。ほかの名前の項目も `invalid`。
- 1回目は、今の `POST /oji/consultations` と同じ確かめ（載せている店が0件なら 503 `no_izakayas`・回数の上限で 429 `limited`）で、`kind = 'free'` の相談を作って数える。ベクトルが0件なら、行を作らず数えずに 503 `resting`（FR-021）。
- 1回目の二重送信（同じ `requestId`）: 行を作らない。1往復目が記録済みで文が消えていなければその答えを 200 で返す（Gemini を呼ばない。`sources` は空）。文が消えていれば 409 `expired`、処理中か失敗した相談なら 409 `conflict`。Google マップを使った往復は出典を保存しないので、出典なしで返さずに 409 `conflict`。2・3回目も同じく、書いた後に同じ往復を同じ質問で送り直したら記録済みの答えを返し（Google マップを使っていない往復だけ）、ほかは 409 `conflict`（PR #128 のレビューの指摘。3往復目は書いたときに文を消すので、送り直しは 409 `expired`）。画面は、1回目が通信の失敗・時間切れのときは同じ `requestId` のまま送り直す（サーバーが答えを書き終えていれば、その答えが返る）。ほかの失敗と 409 `conflict` では `requestId` を作り直す。
- 確かめの順: 401 → CSRF → 本文（400）→ 持ち主（404）→ 文が消えた・最後の往復から1時間（409 `expired`。1時間のときはこの要求で文を消す）→ 状態と往復の番号（409 `conflict`）。往復は1つの文で先に取り、同時の二重送信は片方だけが Gemini を呼ぶ（data-model の 4）。

| 場合 | 応答 |
| --- | --- |
| 答えられた | 200 `{ ok: true, kind: "free_answer", consultationId, turn, reply, izakayas: [{ id, name, reason }]（0〜3）, plans: [{ id, name }], sources: [{ title, uri }]（Google マップを使ったときだけ1件以上。ほかは空）, turnsLeft: 0〜2 }` |
| 2・3回目で、その人の自由に聞く相談が無い・ほかの人の相談 | 404 `not_found` |
| `turn` が次の往復の番号でない（二重送信・4回目・終わった相談） | 409 `conflict` |
| 1つの相談で Gemini の生成を呼んだ回数が上限（`OJI_FREE_GEMINI_CALLS_MAX` = 10。2・3回目の失敗は数えないので、わざと失敗させて呼び続けられないように）に達した後の2・3回目 | 409 `conflict` |
| 2・3回目で、文がもう消えている（`texts_cleared_at` がある） | 409 `expired`（Gemini を呼ばない。シートは「新しく相談」を案内） |
| 埋め込みか生成の失敗 | 502 `failed`・504 `timeout`・503 `resting`（1回目は相談を `failed` に。2・3回目は `in_progress` のまま、往復の番号を進めない） |

- `izakayas` は、サーバーが探した12店の中の載せている店だけ（Gemini の答えのほかの番号は捨てる。research.md R-08）。`reason` は 120 字まで。
- `sources` の `uri` は `https://` で始まるものだけ。`title` は 120 字まで。
- 3回目の 200 を返す前に、相談を `finished` にし、文を消す（応答の本文には今回の文を入れて返す。D1 には残さない）。
- Google マップの出典がある往復の `reply` も D1 に相談の間だけ持つ（終わったら消す）。`sources` は D1 に持たない（FR-019）。
- `plans` は今のおすすめと同じく、その人の旅程表（カードの旅程表への追加のため）。

## 3. ログの1行（`type: "oji"`）

- `step` に `ask` を足し、`maps`（Google マップを調べたか）・`mapsStatus`（その呼び出しの応答の状態の番号）・`sources`（出典の数）・`fallback`（調べた文章が失敗で、サイトだけの答えにしたか）・`otherPlace`（出典が聞かれた店と違い、使わなかったとき。true のときだけ）を足す（`ms` は今もある）。質問の文・答えの文・ベクトル・店の番号・相談の番号は出さない。
- 定期処理の1行（research.md R-12）: `job` が `oji-embeddings`（`made`・`removed`・`ms`）と `oji-free-cleanup`（`cleared`・`ms`）。番号・本文・ベクトルは出さない。
