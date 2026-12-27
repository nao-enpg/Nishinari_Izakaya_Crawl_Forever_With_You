# 運営がクチコミを消す手順

居酒屋のクチコミ（F23。差分台帳 A-008、`specs/023-izakaya-reviews/` の research.md R-12・S-03、data-model.md の 3.4）を、運営が D1 から消す手順。管理の画面は作らないので、Nao の PC から `wrangler d1 execute` で消す。Claude が書き、Nao が確かめる。公開の後も、この手順をそのまま使う。

- 消すと、そのクチコミの行がすぐ丸ごと無くなる（本文・名前・書いた人との結び付け・日時。物理削除。S-03 の D）。戻す手段は無い。
- この文書の番号や本文は、どれも合成の例。実データの値（本文・名前・クチコミや店の番号）は、この文書にも、PR・Issue・リポジトリの記録にも書かない（リポジトリは public。憲法 III）。

## 1. いつ使うか・誰が決めるか

- 使うのは、次のどれかのとき。
  - 利用規約の第7条（投稿を禁止するコンテンツ）に当たる、そのほか不適切なクチコミを見つけた・知らされたとき（第13条の 3）。
  - 書いた本人から、消してほしいと問い合わせが来たとき（本人は画面の「…」→「削除」でも消せるので、まずそれを案内する）。
  - 権利の侵害（名誉・プライバシー・著作権など）の申し立てがあったとき。
- 消すかどうかを決めるのは Nao。Claude は決めない。
- 乱用（同じ人が規約に反する投稿を繰り返す）を後から調べる要りそうなときだけ、消す前に 3 の記録を取る。ふだんは取らない。

## 2. 用意

- Cloudflare の API トークンは、`scripts/migrate/README.md` の「Cloudflare の API トークンを作る」と同じ作り方にする（権限は「アカウント」・「D1」・「編集」の1行だけ、期限つき。`wrangler login` は使わない）。
- トークンとアカウント ID は、端末で入れて環境変数にだけ置く（画面に出さない。ファイル・チャットに貼らない）。

  ```sh
  read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
  read -r CLOUDFLARE_ACCOUNT_ID && export CLOUDFLARE_ACCOUNT_ID
  ```

- 下の文は本番（`--env production`）の形。staging で試すときは `--env staging` に替える（4 の確かめも staging の画面で見る）。
- 端末の出力（本文の一部が出る）を、Claude とのチャット・PR・Issue に貼らない。

## 3. 消すクチコミを見つける

店の詳細の URL（`/izakayas/<店の番号>`）の番号と、画面に出ている本文の始まり・日付から、そのクチコミの番号を見つける。書いた人の列（`user_id`）は選ばない。

```sh
pnpm exec wrangler d1 execute DB --env production --remote --command "SELECT id, day_jst, display, substr(body, 1, 40) AS body_head FROM izakaya_reviews WHERE izakaya_id = 123 ORDER BY id DESC LIMIT 20"
```

- `123` は合成の例。調べる店の番号に替える。
- 20 件より古いときは `LIMIT` を増やすか、日付で絞る（`AND day_jst = '2026-12-01'`。日付は日本時間）。
- 画面の日付と本文の始まりが合う行の `id` が、消すクチコミの番号。合う行が2つ以上あれば、`substr(body, 1, 40)` の 40 を増やして見分ける。

### 乱用の調べに要るときだけ: 消す前に記録する

```sh
pnpm exec wrangler d1 execute DB --env production --remote --command "SELECT day_jst, (SELECT COUNT(*) FROM izakaya_reviews WHERE user_id = r.user_id) AS author_reviews FROM izakaya_reviews r WHERE id = 700123"
```

- `700123` は合成の例。3 で見つけた番号に替える。
- 記録するのは、このクチコミの日付（`day_jst`）と、同じ人が書いて今残っているクチコミの件数（`author_reviews`）の2つだけ。書いた人の番号そのもの・本文・名前は写さない（data-model.md の 3.4）。
- 記録は Nao の手元にだけ置く（リポジトリ・Issue・PR に書かない）。

## 4. 消す

F25（`specs/025-oji-rag/` の data-model の 4）から、西成おぢの検索用のベクトル（`oji_review_embeddings`）がクチコミを参照している。参照の付いたクチコミは先にベクトルの行を消さないと消せない（連鎖削除は使わない。憲法 II）ので、**ベクトルの行を消す文 → ベクトルの版を上げる文 → クチコミを消す文**の3つを、この順で1回の `--command` に入れて流す。

```sh
pnpm exec wrangler d1 execute DB --env production --remote --command "DELETE FROM oji_review_embeddings WHERE review_id = 700123 AND izakaya_id = 4; UPDATE oji_embedding_state SET version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now') WHERE id = 1; DELETE FROM izakaya_reviews WHERE id = 700123 AND izakaya_id = 4 RETURNING id"
```

- `700123` と `4`（店の番号）は合成の例。3つの文の両方の番号（クチコミの番号は2か所、店の番号も2か所）を、3 で見つけたクチコミの番号と、その店の番号に替える（店の番号も条件に入れ、番号を打ち間違えても別の店のクチコミは消えないようにする）。番号を間違えると別のクチコミが消えて戻せないので、流す前に番号をもう一度見る。
- 結果に番号が1行出れば消えた。0 行なら、その番号のクチコミはもう無い（本人が先に消したなど）。版を上げる文は、0 行のときに流れても害は無い（おぢがベクトルを読み直すだけ）。
- ベクトルの行がまだ無い（書いてすぐで、作る前だった）ときも、同じ文でよい（1つ目の文が0行になるだけ）。
- 消すと、その人のその日の1日の数（10 件まで）が1つ減る（その日に残っているクチコミで数えるため）。
- 店を非表示にしても、クチコミは消えない（店を戻せばまた出る）。店ごと消したいときも、この手順で1件ずつ消す。

## 5. 確かめる

1. クチコミとベクトルの行が無いこと（どちらも 0 が出る）:

   ```sh
   pnpm exec wrangler d1 execute DB --env production --remote --command "SELECT (SELECT COUNT(*) FROM izakaya_reviews WHERE id = 700123) AS reviews, (SELECT COUNT(*) FROM oji_review_embeddings WHERE review_id = 700123) AS vectors"
   ```

2. 店の詳細を開き直し、そのクチコミが消え、「クチコミ X」と節の件数が1つ減ったこと。
3. 終わったらトークンを消す（期限を待たずに Cloudflare のダッシュボードで削除する）。端末の環境変数も消す（`unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID`）。

## 6. 守ること

- 見た本文・名前・番号を、PR・Issue・リポジトリの記録・Claude とのチャットに写さない。記録に残すのは、消した件数と合否だけ（`docs/staging-checks.md` と同じ書き方）。
- 3 の乱用の記録は Nao の手元にだけ置き、本文を写さない。
- 消す文は1件ずつ、番号と店で指す（`WHERE id = <番号> AND izakaya_id = <店の番号>`。ベクトルの行は `WHERE review_id = <番号> AND izakaya_id = <店の番号>`）。番号の無い条件（店や日付だけ）で消さない。
- この手順のほかに、クチコミの行を変える文を流さない（本文の書き換えはしない。編集の機能も無い）。
- 書いた人のユーザーの行は消さない。ユーザーを消す機能は今は無く、作るときは先にその人のクチコミの行を消す（`docs/architecture.md` の 14 節）。
