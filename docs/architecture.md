# システム全体の設計（architecture）

**版**: 0.20（2026-12-27） | **状態**: F25 の実装（西成おぢの入口・自由に聞く・店とクチコミの検索用のベクトル・Google マップの出典）と突き合わせ済み。F24 の実装（居酒屋のチェックインと来店回数）と突き合わせ済み。F23 の実装（居酒屋の詳細の丸いボタンの列・旅程表追加と書くの2つのシート・クチコミ）と突き合わせ済み。F21 の実装（ホーム画面に追加。manifest・アイコン・導線。service worker なし）と突き合わせ済み。F17 の実装（旅程表の詳細の店のカードを写真なしに）と突き合わせ済み。F13 の実装（一覧のランダムな並び）と突き合わせ済み。F12 の実装（US1〜US5。移行の道具だけ）と突き合わせ済み（F1〜F11 の実装とも突き合わせてある。認証・CSRF は F3 の実装で確かめた）。本物の Google ログイン（`specs/003-auth-mypage/quickstart.md` の 6）と、本物の Places UI Kit・Maps・CPU 時間（`specs/004-izakaya/quickstart.md` の 7、F5 の居酒屋一覧・旅程表の CPU は `specs/005-plans/research.md` の R-12、F8 の段階表示の写真の要素の数と一覧の CPU は `specs/008-izakaya-list-more/quickstart.md` の 6 と spec の Assumptions、F7 の帯と欄の誤りの実機と VoiceOver は `specs/007-error-notices/tasks.md` の Phase 9、F10 の本物の Gemini・おすすめの要求の CPU・費用は `specs/010-oji-consult/quickstart.md` の 6・8、F11 の本物の Gemini での変化・おすすめの偏り・考える量 low の待ち時間と費用・CPU 時間は `specs/011-oji-variety/quickstart.md` の 7、F12 の Nao のテーブルでの取り込みは `specs/012-place-sheet-tags/quickstart.md` の 4・5）など、マージの後に staging で確かめるものが残っている

この文書は、西成泥酔旅行 TS版のシステム全体の設計の正（憲法「Technology & Platform Constraints」）。

- F1 の plan（`specs/001-foundation/`）・F2 の plan（`specs/002-data-migration/`）・F3 の plan（`specs/003-auth-mypage/`）・F4 の plan（`specs/004-izakaya/`）・F5 の plan（`specs/005-plans/`）で決めたものを写した。中身の比較と理由は、それぞれの `research.md`（S-xx・R-xx）を見る。
- F6 以降の plan は、これを読んで合わせる。変えるときは、同じ PR でこの文書を直す。
- 「方針だけ」だった節（認証・CSRF）は、F3 で確かめて書き足した（7 節・13 節）。F4 は、居酒屋の一覧・詳細・お気に入り・地図・近い10件と、Google の地図と写真の部品を足した（1〜11 節、13 節、14 節）。F5 は、旅程表の一覧・作成・詳細・編集・削除と、旅程表への店の追加・外す・並べ替え（ドラッグと「上へ」「下へ」）を足した（2〜4 節、8 節、14 節。テーブルとマイグレーションは足していない）。F8 は、居酒屋一覧を最初の10件で始め、「次の10件を表示」で足す段階表示（C-025）にした（2〜5 節、7 節、10 節、11 節。テーブルとマイグレーションは足していない）。F7 は、エラーの知らせの出し方（画面の下の帯・欄の下の理由・残りの文字数・ログインが切れた理由・失敗の種類の分け方）をそろえた（2〜7 節、11 節、13 節、14 節。テーブルとマイグレーションは足していない）。F9 は、見た目を刷新した（暗い配色だけ・見出しの書体・下のナビ・ログインの入口を `/login` にまとめる・地図の暗いスタイル・フッターをやめる。2 節、4 節、5 節、11 節、13 節。見た目の値と部品の決まりは `docs/design.md`。テーブルとマイグレーションは足していない）。

## 1. 全体の構成

```text
ブラウザ
  │  HTTPS
  ▼
Cloudflare（nishinari-izakaya.net）
  ├─ WAF: 日本以外を止める（C-017。設定済み。確認済みのロボットは通す）
  ├─ 静的ファイル（public/ とビルドの /assets/*）: Worker を通らずに返す
  └─ Worker（workers/app.ts → workers/handler.ts）
       ├─ lat・lng の付いた URL（GET・HEAD。中継する /__/auth/ を除く）→ 2つを外した URL へ 302（F4。入口の 0 番。要求のログの行を出さない。D1 にも React Router にも触れない）
       ├─ /__/auth/* → Firebase Authentication の authDomain へ中継（F3。D1 にも React Router にも触れない）
       ├─ CSRF の確かめ（GET・HEAD 以外。通らなければ 403。F3）
       ├─ 入口の口（F3。React Router の経路にしない）
       │    ├─ POST /auth/session: ID トークンを確かめ、D1 の sessions にセッションを作る
       │    └─ POST・DELETE /logout: D1 の sessions の行を消す
       └─ React Router（SSR）
            ├─ root の middleware: Cookie からセッションを読む（D1 の sessions。F3）
            ├─ D1（F2 以降。Prisma と env.DB.batch()。F3・F4 は要求の中で env.DB の文だけ。F4 の一覧・詳細は誰にでも読み取り1回）
            └─ 定期の処理（Cron。座標の取り直し〈F2〉と期限切れのセッションの削除〈F3〉）

Worker から外へ: Google の公開鍵の置き場（ID トークンの確かめ。ログインのときだけ。F3）、Places API（Cron。F2）
ブラウザから直接: Google アナリティクス（本番だけ）、Google Fonts、Google フォーム（問い合わせの送信）、
                  Maps JavaScript API と Places UI Kit（F4。写真の部品は画面に入ったときに作り、地図は開いたときに読み込む。
                  現在地は、ブラウザの中だけで使い、サーバーに送らない）、Firebase Authentication の SDK（F3。押したときに読み込む。
                  Google のログインの画面からの戻りは、同じオリジンの /__/auth/* の中継を通る）
```

- 構成の部品と版の正は、憲法と `package.json`。
- **Places UI Kit（Place Details Compact の要素と、詳しい版〈Place Details〉の要素。写真の部品）は pre-GA（Experimental）**（F4。R-06。F6 の R-01・R-10）。予告なく変わりうる（SLA の外）。詳しい版（`gmp-place-details`）は、居酒屋の詳細の写真の場所だけで使い、写真・曜日ごとの営業時間・帰属を出す。ほかの画面は Compact のまま。Advanced 版（`gmp-advanced-place-details` など）は使わない（Pro の SKU になる）。備え: 表示できないとき（キーが無い・読み込みの失敗・要素の `gmp-error`）は、代替の画像に替わり、ページは動く。要素の名前や属性が変わったら、F4 の後の小さな修正で直す。急ぐときは、secret の `MAPS_BROWSER_KEY` を外せば、写真は全部が代替の画像になる（地図も出なくなる）。Google が廃止したときに店名とタグだけのカードに戻すかは、その時点で Nao が決める（写真の保存とキャッシュは規約で使えないので、自前の写真には戻せない）。
- Cloudflare のプラン: Workers Free（CPU 10ms／要求）。有料プランへの加入の時期は Nao が決める（STATUS.md T7）。Free の上限に当たりそうな機能は、その plan で Nao に知らせる。

## 2. ディレクトリ構成

| 場所 | 中身 |
| --- | --- |
| `app/root.tsx` | 共通の枠（`<html lang>`・`<head>`・ヘッダー・ヘッダーの下の知らせ・画面の下の帯〈F7〉・`<header>` の外の下のナビ〈F9〉）、root の loader と middleware（セッション → フラッシュ）と `shouldRevalidate`（3 節）、画面が動き出した印と Google から戻ったときの処理、エラーページ（F7 から、ブラウザの中で画面を移るときの通信の失敗は通信の文） |
| `app/entry.server.tsx` | サーバーの描画の入口。失敗のログ（`handleError`・`onError`）と、405 を 404 にする（3節・8節） |
| `app/routes.ts`、`app/routes/` | 経路のテーブルと各画面（React Router のフレームワークモード）。F3: `login`・`oauth-google`・`profile`・`profile-edit`。F4: `izakayas`（一覧）・`izakaya`（詳細）・`favorites`（登録）・`favorite`（解除。この2つは画面の経路。13 節）。F5: `plans`（旅程表一覧 R10 と作成 R12）・`plan-new`（作成の画面 R11）・`plan`（詳細 R13 と更新・削除 R15・R16）・`plan-edit`（編集の画面 R14）・`izakaya-plans`（店の追加 R17）・`izakaya-plan`（店を外す R18）・`izakaya-plan-reorder`（並べ替え R19）。最後の3つは画面の経路（loader がいつも 404。4 節）。F7: action を持つ経路のうち、お気に入りの2つ・`plans`・`plan`・`profile`・`izakaya-plan`・`izakaya-plan-reorder` は `clientAction`（`runServerAction`。14 節）を持つ（店の追加 `izakaya-plans` はふつうのフォームの送信なので持たない）。`/plans/new` は `/plans/:id` より先に置く（`app/routes.ts`）。F23: `izakaya-reviews`（クチコミを書く `POST /izakaya_reviews`）・`izakaya-review`（本人が消す `DELETE /izakaya_reviews/:id`）。どちらも画面の経路（loader がいつも 404。4 節）で、`clientAction`（`runServerAction`）を持つ。改善点 10（A-011）: `plan-favorites`（お気に入りから足す `POST /plans/:id/favorites`。画面の経路で `clientAction` を持つ）。F24（A-012）: `izakaya-checkins`（チェックインする `POST /izakaya_checkins`。画面の経路で `clientAction` を持つ）。`e2e-login`（テスト用ログイン）は E2E のビルドの時だけ足す（11 節） |
| `app/components/` | 画面の部品。`ui/` は shadcn/ui（style `radix-nova`、アイコンは lucide）。F4: 店のカード（`izakaya-card.tsx`）、写真の部品と代替の画像（`place-photo.tsx`）、ハート（`favorite-button.tsx`）、地図の欄（`izakaya-map.tsx`）。F5: 旅程表のカード（`plan-card.tsx`。一覧とマイページ）、旅程表名の表示（`plan-name.tsx`。名前が無ければ「名前なし」の斜体）、作成・編集のフォーム（`plan-form.tsx`。422 のときも同じ部品）、旅程表の店のカード（`plan-item-card.tsx`。F17 から写真の部品を入れず、店名とボタンだけ）、旅程表の店の並び（`plan-item-list.tsx`。持ち主だけ dnd-kit を使い、「上へ」「下へ」と外すボタンを持つ。dnd-kit を読み込むのはこのファイルだけ）、確認つきの削除ボタン（`delete-button.tsx`。旅程表の削除と店を外すで使う）、旅程表の追加（`add-to-plan-form.tsx`。プルダウンのフォームと、各カードの「追加」ボタン〈差分台帳 C-024。F15 からはおぢのシートだけが使う〉。F15 から、居酒屋の詳細の「旅程表に追加」の枠〈`DetailAddToPlan`。差分台帳 C-037〉。F23 で枠をやめ、詳細では「旅程表追加」のシートの中身〈`DetailAddToPlanForm`〉と送信の状態〈`useDetailAddToPlanSubmit`〉にした。C-043）。F8: 一覧の件数の文と「次の10件を表示」のボタン（`izakaya-list-more.tsx`。5 節）。F7: ヘッダーの下の知らせ（`flash-area.tsx`。Cookie の知らせだけ）、画面の下の帯（`action-notice-bar.tsx`）、欄の下の理由（`field-error.tsx`）、残りの文字数（`char-counter.tsx`）、送り先の経路の先読み（`action-route-preload.tsx`。F5 の並べ替えの先読みを共通にした。11 節）。どれも 5 節。`locale-link.tsx` の `LocaleSwitcher` は、Maps を読み込んだページでは、言語の切り替えでページを読み込み直す（6 節）。F9: ナビ（`bottom-nav.tsx`。ヘッダーの中と画面の下の2つの描き方）、ログインの画面の紹介のスライド（`login-intro.tsx`）、ログインの画面とマイページの一番下のリンク（`legal-links.tsx`。フッター〈`site-footer.tsx`〉の代わり）。5 節。F23: 居酒屋の詳細の丸いボタンの列と旅程表追加のシート（`detail-actions.tsx`。節の見出しの id `REVIEWS_HEADING_ID` もここ）、クチコミの節（`review-section.tsx`。一覧・「もっと見る」・ログインの案内・「書く」のシートと書きかけの状態）、書くフォーム（`review-form.tsx`。`ReviewForm`・`useReviewWriter`）、クチコミの1件（`review-item.tsx`。「自分」の印と本人だけの「…」）。`delete-button.tsx` に操作 `review_destroy` と、消えた後のフォーカスの先（`focusAfterRemoval`）を足した。5 節。F24: 居酒屋の詳細のチェックインのボタン（`checkin-button.tsx`）。店のカード（`izakaya-card.tsx`）に任意の `visitCount`（「来店 n回」）、ログインの紹介（`login-intro.tsx`）に4枚目（チェックイン）を足した。5 節 |
| `app/i18n/` | 型付き辞書（`ja.ts` が正、`en.ts` は同じ形）と言語の関数 |
| `app/content/` | 日本語だけの本文（利用規約・プライバシーポリシー） |
| `app/lib/` | 共通の関数。サーバーだけのものは `*.server.ts`。F2: 日時の形（`db-datetime.ts`）、店の表示と座標の決まり（`izakaya-rules.ts`）、Google の店の情報の呼び出し口（`google-places.ts`）、旅程表の削除（`plan-deletion.server.ts`）。14 節。F3: Set-Cookie を重ねない足し方（`set-cookie.server.ts`）、計測に送る referrer の決め方（`analytics-referrer.ts`。10 節）。F4: 一覧の検索のパラメータ・番号の読み方・URL（`izakaya-search.ts`）、一覧と詳細の読み取り（`izakaya-list.server.ts`）、詳細のボタンの URL（`izakaya-links.ts`）、近い10件の距離と地図に渡す値（`nearby.ts`）、お気に入りの登録・解除・マイページの読み取り（`favorites.server.ts`）、お気に入りの要求の本文の読み方（`favorites-request.server.ts`）、計測の URL の絞り込み（`analytics-location.ts`。10 節）。`env.server.ts` に Maps の設定を返す関数を足した（9 節）。F5: 旅程表の読み書き（`plans.server.ts`。一覧・詳細・作成・店の追加・店を外す・並べ替え・編集の前の確かめ・更新・マイページの一覧・旅程表を選ぶ欄の文〈F15 から居酒屋の詳細〉。14 節）、旅程表の要求の本文の読み方（`plans-request.server.ts`。作成・更新・店の追加のフォームと並べ替えの JSON を、決めた項目と大きさの上限だけ読む）。`plan-deletion.server.ts` の `deletePlan` を旅程表の削除の経路が使う。`favorites.server.ts` に、マイページのお気に入りの文を返す関数を足した（`listProfileLists` が旅程表の文と1つの `batch()` にするため。Issue #69 でマイページから旅程表の節を外し、`listProfileLists` は消した）。F8: 一覧の段階表示の件数とボタンの状態（`izakaya-list-more.ts`。5 節）。F13: 一覧の並びの種で並べる（`seeded-shuffle.ts`。`seededShuffle`・`seededKey`・`newListSeed`）、種を決める（`list-seed.server.ts`。`listSeedForTest`・`resolveListSeed`）、`izakaya-search.ts` に種の読み方と URL（`parseRandom`・`withRandom`・`withoutRandom`・`withoutListParams`・`searchToWriteSeed`。4 節）。`izakaya-search.ts` に `shown` の読み方と URL（`parseShown`・`withShown`・`withoutShown`・`izakayasMoreHref`。4 節）、`analytics-location.ts` に page_view を送るかの判定（`shouldSendPageView`。10 節）を足した。F9: ナビの項目の決め方（`nav-items.ts`。`navItems`。5 節）。F7: 失敗の種類と `clientAction` の包み方（`action-failure.ts`。`ActionFailure`・`classifyThrown`・`runServerAction`・`isFailedActionResult`。14 節）、帯に出す知らせの決め方（`action-notice.ts`。`noticeKeyFor`・`noticeForActionResult`）、フラッシュの種類とキーの定数（`flash.ts`。ブラウザでも読む。欄の下に出すキー `FIELD_FLASH_KEYS`。Cookie の読み書きは `flash.server.ts` のまま）、欄の理由のキーと最初の誤りの欄（`field-errors.ts`。`fieldErrorKey`・`firstInvalidField`）、残りの文字数（`char-count.ts`。数え方はサーバーの検証と同じ書記素）。5 節・6 節。F23: クチコミの読み書きの文（`reviews.server.ts`。一覧と件数の文〈`reviewListStatements`。詳細の `batch()` に入れる〉・`toReviewListData`・`createReview`・`removeOwnReview`）、書く・消すの本文の読み方（`reviews-request.server.ts`。決めた名前だけを上限のバイト数まで読む）。`izakaya-list.server.ts` の `getIzakayaDetail` にクチコミの2文と見ている人の番号を足し、`action-failure.ts` に失敗の種類 `limited`、`action-notice.ts` に操作 `review_create`・`review_destroy` を足した。14 節。F24: チェックインの文（`checkins.server.ts`。`createCheckin`〈書く文1つと読む文3つの `batch()`〉・本人の回数の文〈`checkinCountsStatement`・`checkinVisitStatement`〉）、本文の読み方（`checkins-request.server.ts`。`izakaya_id` と `inline` だけを 1,024 バイトまで）。`izakaya-list.server.ts` の一覧と詳細、`favorites.server.ts`（`listProfileFavoritesAndVisits`）にログイン中だけ回数の1文を足した。`current-position.ts` の `requestCurrentPosition` に `store`（置き場に入れない）、`action-failure.ts` に `no_location`、`action-notice.ts` に操作 `checkin_create` と知らせの文に埋める値（`values`）を足した。14 節 |
| `app/lib/plans/` | 旅程表の決まり（F5。純粋な関数。サーバーとブラウザの両方が読む。`rules.ts` の1ファイル）: 旅程タイトルと説明の検証（`validatePlanForm`。50 書記素と 500 書記素）、名前が無いときの表示（`planDisplayName`）、店の追加の本文の読み方（`parseAddItem`）、並べ替えの本文の確かめ（`parseReorderBody`）、並べ替えの送信かの判定（`isReorderSubmission`。`shouldRevalidate` が使う）、「上へ」「下へ」とドラッグの結果の計算（`moveItem`・`moveItemTo`。dnd-kit の関数は使わない）、X の投稿の URL（`buildXShareUrl`）、失敗の種類の型（`PlanFailure`。F7 から `app/lib/action-failure.ts` の `ActionFailure` の別名）。番号の読み方は F4 の `izakaya-search.ts` の `parseId` を使う |
| `app/lib/reviews/` | クチコミの決まり（F23。純粋な関数。サーバーとブラウザの両方が読む。`rules.ts` の1ファイル）: 上限と件数の定数（本文 200 書記素・1日10件・最初 5 件・10 件ずつ・50 件まで・本文のバイト数）、本文の整え方と検証（`normalizeReviewBody`・`validateReviewForm`）、名前の出し方（`reviewAuthorLabel`）、日付の形（`formatReviewDate`）、「もっと見る」の件数（`visibleReviewCount`）、送信の判定（`isReviewSubmission`。`shouldRevalidate` が使う）、`request_id` の形と作り方（`isReviewRequestId`・`newReviewRequestId`）、loader の値の型（`ReviewItem`・`ReviewListData`） |
| `app/lib/checkins/` | チェックインの決まり（F24。純粋な関数。サーバーとブラウザの両方が読む。`rules.ts` の1ファイル）: 半径 100m・1日30店・朝5時区切りの定数と現在地の取り方、朝5時区切りの日付（`visitDayJst`）、100m 以内か（`isWithinCheckinRadius`）、遠いときの距離（`formatCheckinDistance`。10m 単位の切り上げ）、最後に来た日の形（`formatVisitDay`）、押したときの判定（`decideCheckin`）と応答の扱い（`checkinResponseEffect`）、帯の文（`checkinFailureNotice`・`checkinFarNotice`）、送信の判定（`isCheckinSubmission`） |
| `app/lib/google/` | Google の地図と写真の部品の道具（F4。11 節・5 節）: Maps JavaScript API の読み込み口（`maps-loader.ts`。ページで `<script>` を1回だけ足す。失敗した後も、同じページでは足し直さない。E2E のビルドでは `maps-loader.e2e.ts` に替わる）、使う所だけの型の宣言（`maps-types.ts`）、設定を読む関数（`maps-config.server.ts`）、F6: 写真の部品の子の要素の組（`place-elements.ts`。画面ごと〈カードと詳細〉に、部品の種類と子の要素の名前を決める純粋なデータと関数） |
| `app/lib/auth/` | 認証（F3。13 節）。サーバーだけ: ID トークンの確かめ（`verify-id-token.server.ts`）、公開鍵の置き場（`firebase-keys.server.ts`）、紐付けとセッションの作成（`login.server.ts`）、セッションの読み取り・延長・削除（`session.server.ts`）、root の middleware（`session-middleware.server.ts`）、要ログイン（`require-user.server.ts`）、名前の更新の文（`profile.server.ts`）、Firebase の設定（`firebase-config.server.ts`）、ログの行（`auth-log.server.ts`）、テスト用ログイン（`test-login.server.ts`）。ブラウザ・共通: ログインの流れ（`login-flow.client.ts`）、Firebase SDK の部品（`firebase-client.ts`。E2E のビルドでは `firebase-client.e2e.ts` に替わる）、画面の下の帯の状態（`client-flash.tsx`。F7 で F3 の `ClientFlashProvider` を `ActionNoticeProvider`・`useActionNotice` に作り替えた。ファイル名は残した）、アプリ内ブラウザの判定（`in-app-browser.ts`）、戻り先の確かめ（`return-to.ts`）、セッションの決まり（`session-rules.ts`）、名前の決まり（`name-rules.ts`）、`userContext`（`user-context.ts`） |
| `workers/` | Worker の入口（`app.ts`。順序は `handler.ts` の `handleRequest`）と、その周り（ヘッダー〈`security-headers.ts`〉、ログ〈`request-log.ts`〉、中継〈`auth-proxy.ts`〉、CSRF の確かめ〈`csrf.ts`〉、セッションを作る口とログアウトの口〈`session-routes.ts`〉、URL の座標を外す入口の 0 番〈`legacy-location.ts`。F4〉）、定期の処理（座標の取り直し〈`location-refresh.ts`〉、期限切れのセッションの削除〈`session-cleanup.ts`〉、おぢのベクトルを揃える〈`oji-embeddings-sync.ts`。F25〉、自由に聞くの文を消す〈`oji-free-cleanup.ts`。F25〉、呼び方〈`scheduled.ts`〉。14 節） |
| `public/` | 静的ファイル（`_headers`・`robots.txt`・favicon・画像） |
| `prisma/`、`migrations/` | スキーマと D1 のマイグレーション（14 節） |
| `test/` | Vitest（Workers 上）。`test/db/` は D1 に触るテスト（F4: 一覧・詳細・お気に入り・マイページ）、`test/auth/` は認証の決まり、`test/helpers/` はテストの道具（マイグレーションを途中の版まで当てる）。`test/node/` は Node 上（設定・配色・経路の設定） |
| `e2e/` | Playwright（E2E と画面の撮影）。`e2e/helpers/login.ts` はテスト用ログインの道具。F7: 通信とサーバーの失敗の起こし方と経路の先読みの待ち方（`e2e/helpers/error-notices.ts`）、帯の探し方と文（`e2e/helpers/action-notice.ts`）。11 節 |
| `scripts/` | デプロイ・検査（`check-migrations.ts`・`check-forbidden.sh`・`check-build-artifacts.ts`〈ビルドの出力にテスト用ログインが無いこと。11 節〉）・移行の道具（`legacy-db/`・`migrate/`）・合成データ（`seed/`）。どれも Node。14 節 |
| `specs/` | 機能ごとの spec-kit の成果物と画面の撮影 |
| `docs/operations/` | 公開の後も使う運用の手順（F23: 運営がクチコミを消す手順 `review-removal.md`。F24: 運営がチェックインを消す手順 `checkin-removal.md`。14 節） |

## 3. 要求の流れ（Worker の入口）

`workers/handler.ts` の `handleRequest` が、次の順に処理する（`workers/app.ts` は、`APP_ENV` と React Router をそれに渡すだけ）。

0. **URL の `lat`・`lng` を外す**（F4。`workers/legacy-location.ts`。R-13・C-015）。方法が GET・HEAD で、2 番で実際に中継する `/__/auth/` の要求でなく（同じ判定を使う。中継しない `/__/auth/` の要求は外す。T071）、クエリに `lat` か `lng` のキーがあれば、その2つ（すべての値）だけを外した、要求と同じスキーム・ホスト・パスの URL へ 302 で移す（ほかのクエリは元の文字と順のまま）。**どのパスでも**当てる（経路の照合が末尾の `/` を許すので、パスで絞ると抜けが出る）。セキュリティヘッダーを付け、**要求のログの行も失敗のログも出さない**（現行の `/izakayas?lat=…&lng=…` の形の URL を Workers Logs に残さない。8 節）。HTTPS には変えない（HTTP なら、移った先の要求が 1 で転送される。`localhost`・`127.0.0.1` は HTTP のまま）。`/__/auth/*`（クエリに Google の認可の値が入る）と、GET・HEAD 以外の方法は扱わない。F4 から F7 まで、`lat`・`lng` を読む画面は無い。
1. HTTP なら HTTPS へ。GET・HEAD は 301、それ以外は 308（現行の Rails 7.1 と同じ。`localhost`・`127.0.0.1` は除く）。ドメインの「Always Use HTTPS」でも転送する（P7 で確かめる。画像などの静的ファイルはこちらだけ）。
2. `/__/auth/*` は中継へ渡す（`workers/auth-proxy.ts`。Firebase の設定〈9 節の3つ〉がそろうときだけ。そろわない環境と、エンコードされた区切りを含むパスは React Router に渡り、404）。中継の応答はここで返し、6 を通さない（中継先のセキュリティヘッダーを上書きしない。7 節）。要求のログも失敗のログも出さない（8 節）。
3. 状態を変える要求（GET・HEAD 以外）は CSRF を確かめる（`workers/csrf.ts`。7 節）。通らなければ 403（素の文字 `Forbidden`）。D1 にも React Router にも届かない。
4. 入口の口（`workers/session-routes.ts`。React Router の経路にしない）。`POST /auth/session`（Firebase の設定があるとき）と、`POST`・`DELETE /logout`（設定が無くても）。当たらなければ 5 へ。応答は root の middleware を通らない（Cookie を重ねない）。
5. React Router に渡す（root の middleware〈セッション → フラッシュ〉→ loader・action → 描画）。
6. 応答（1 の転送、3 の 403、4 の応答を含む）にセキュリティヘッダーを付け（7 節）、要求のログを1行出す（8 節）。0 の 302 だけは、ヘッダーを付けて返し、ログを出さない。

- 入口の関数は `APP_ENV` を引数で受ける（テストで環境ごとの値を渡すため）。
- 経路は大文字と小文字を区別する（`caseSensitive`。現行の Rails と同じ）。画面に action が無い要求に React Router が返す 405 は、`app/entry.server.tsx` で 404 にする（現行の Rails と同じ）。他のオリジンからの GET・HEAD 以外の要求は、入口の 3 で 403（素の文字）で拒む（D-029・C-013 の例外。F1 の 400 は 403 に置き換わった。React Router の自前の確かめは、入口を通った要求には働かない。`specs/003-auth-mypage/research.md` S-02）。`GET /logout`・`PUT /auth/session` など 4 に当たらない方法は 5 に渡り、経路が無いので 404 のエラーページ。

- アプリの設定と束縛（D1 など）は `import { env } from "cloudflare:workers"` で読む。読むのはサーバーだけのコード（`*.server.ts` と `workers/`）。
- セッションの読み取りは、ログインしていない訪問者（セッションの Cookie が無い要求）には、D1 にも外部にも問い合わせない。ただし F4 の一覧（`/izakayas`）と詳細（`/izakayas/:id`）と、F5 の旅程表の一覧（`/plans`）と詳細（`/plans/:id`）は、ログインしていなくても、D1 の読み取りがある（一覧・詳細は `batch()` か1文。ログイン中の居酒屋一覧は、お気に入りと旅程表の文が1つずつ加わる。14 節）。ログイン中は、root の middleware（`app/lib/auth/session-middleware.server.ts`）が、要求ごとにセッションを D1 から1回読む（Cookie の形が違えば読まない。期限が今 + 29 日より前なら、延長の1文が加わる〈1日に1回まで〉。13 節）。F3 の画面の loader は D1 に触れない（名前は middleware が context に入れた値を使う）。F4 の `/izakayas`・`/izakayas/:id`・`/profile`（お気に入り）の loader と、F5 の `/plans`・`/plans/:id`・`/plans/:id/edit`・`/profile`（旅程表）の loader は D1 を読む（`env.DB` の文。要求の中で Prisma は使わない。14 節）。
- loader は、root の1つ（オリジン・測定 ID・フラッシュ・ログイン中か・ブラウザ向けの Firebase の設定〈プロジェクトの ID と API キー。ログインしていないときだけ〉）、`/login`・`/oauth/google`・`/profile`・`/profile/edit`（F3）、`/izakayas`・`/izakayas/:id`（F4。Maps の設定も返す。root の loader には入れない。F15 から、`/izakayas/:id` はログイン中か〈`isLoggedIn`〉と、ログイン中だけ自分の旅程表〈番号と名前〉を返し、`/izakayas` は旅程表を返さない。詳細は店の追加の後に呼び直さない〈`shouldRevalidate`〉。`specs/015-detail-add-to-plan/`。F23 から、`/izakayas/:id` はクチコミ〈`reviews`〉とログイン中だけ本人の今の名前〈`viewer`〉も返す。下の「F23 の詳細の値と読み直し」）、`/plans`・`/plans/new`・`/plans/:id`・`/plans/:id/edit`（F5。`/plans` は公開中と自分の旅程表、`/plans/:id` は詳細で、非公開で持ち主でない人は 302 で `/plans` へ。`/plans/new` は要ログインだけで値は無い）、いつも 404 を投げる `/favorites`・`/favorites/:id`（F4。13 節）と `/izakaya_plans`・`/izakaya_plans/:id`・`/izakaya_plans/:id/reorder`（F5。4 節）と `/izakaya_reviews`・`/izakaya_reviews/:id`（F23。4 節）、404 を投げる `*`、E2E の環境でだけ失敗を投げる `/__e2e/server-error` だけ。ユーザーの番号・Google アカウントの ID・セッション ID はブラウザに渡さない（F5: 旅程表の持ち主の番号〈`plans.user_id`〉と、載せていない店の `place_id` も渡さない。詳細の loader は、持ち主かどうかを真偽の `mine` にして渡す。F17 から、`/plans/:id` は Maps の設定〈ブラウザ用キー〉を返さず、載せている店の `place_id` も渡さない〈店のカードに写真を出さないため。`specs/017-plan-card-plain/`〉）。F4 の一覧が返す店の値は小さくする（番号・自前の店名・place_id・タグの番号・**有効な座標**〈期限切れと無い店は `null`〉・ログイン中だけお気に入りの番号。紹介文・表示順・取得日時は返さない。タグの名前は1回だけ。CPU のため。R-02・S-08）。
- **loader を呼び直さない決まり**（F4。`shouldRevalidate`。R-04・R-09）: お気に入りの送信（`formAction` が `/favorites` で始まる）の後は、root と一覧の loader を呼び直さない（ハートの表示は応答で決まる。要求1回分の CPU と D1 を省く）。一覧は、URL（パスとクエリ）が同じで送信が無いときも呼び直さない（近い10件の「戻る」「進む」）。近い10件を出す移動は、呼び出し側の `defaultShouldRevalidate: false` で、root も一覧も呼ばない（`.data` の要求が出ない）。ほかは React Router の既定のまま。
- **F8 の「次の10件を表示」も loader を呼ばない**（`specs/008-izakaya-list-more/`。S-01・R-03・R-05。contracts/http.md）: JavaScript が動いていれば、押したときにリンクの既定の動きを止め、今の URL の `shown` だけを置き換えた URL（`#` なし。`withShown`）へ、`navigate` の `replace: true`・`preventScrollReset: true`・`defaultShouldRevalidate: false` で移る（近い10件と同じやり方）。root と一覧の `shouldRevalidate` は、どちらも最後に `defaultShouldRevalidate` を返すので、両方とも呼ばない（Worker への要求も `.data` の要求も 0）。経路の `shouldRevalidate` は変えていない。`shown` は loader では読まず、一覧の部品が `useLocation().search` から読む（読み直し・「戻る」では、サーバーの描画も同じ値を読むので、最初の描画で件数がそろう）。JavaScript が無いとき（動き出す前を含む）は、ふつうのリンクとしてページを読み込む（Worker への要求 1）。修飾キー（Ctrl・⌘・Shift・Alt）と中ボタンの押下はブラウザに任せる。
- **F5 で足した「呼び直さない」**（`isReorderSubmission`。`app/lib/plans/rules.ts`。research.md R-06）: 並べ替えの送信（`formMethod` が `PATCH` で、`formAction` が `^/izakaya_plans/[1-9][0-9]*/reorder(\?|$)`。`?locale=` つきも当たる）の後は、root（`app/root.tsx`）と旅程表の詳細（`app/routes/plan.tsx`）の loader を呼び直さない（画面の順はブラウザの中で持つ。CPU と D1 の読み取りを増やさない）。`startsWith("/izakaya_plans")` にはしない: 店を外す（`DELETE /izakaya_plans/:id`）の 303 の後は、詳細と root を読み直さないと、外した店が画面に残り、Cookie の知らせも出ないため。409 のときの `revalidate()`（送信なし・同じ URL）は止めない。
- **F14 で足した「呼び直さない」**（`isAddItemSubmission`。`app/lib/plans/rules.ts`。`specs/014-in-page-actions/research.md` R-04）: 店の追加（`formMethod` が `POST` で、`formAction` が `^/izakaya_plans(\?|$)`）の後は、root と居酒屋一覧（`app/routes/izakayas.tsx`）の loader を呼び直さない（足した結果で変わる値が無い。写真の部品も作り直さない）。店を外す・旅程表の削除の後は既定のまま読み直す（消えたカードを画面から外す）。
- **F23 の詳細の値と読み直し**（`specs/023-izakaya-reviews/`。data-model.md の 4、contracts/http.md の 3、research.md R-03・R-04・R-06）: 詳細の loader は、見ている人の番号（`userContext`。要求の値から取らない。ログインしていなければ `0`）を `getIzakayaDetail` に渡し、店・タグ・クチコミの件数・新しい順の 50 件の4文を1つの `batch()` で読む（ログイン中は旅程表の1文を並べて読む。往復は増やさない）。値に `reviews`（`total`・`items`〈50 件まで〉・`capped`〈51 件目より古いものを出していない〉）と `viewer`（ログイン中だけ `{ name }`。本人の今の名前。ほかは `null`）を足した。クチコミの1件は `author`（匿名は `{ anonymous: true }` だけで名前の欄を持たない）・`date`（日本時間の日まで。時刻は渡さない）・`body` で、見ている本人のクチコミにだけ `mine: { id }`（消すのに使う番号）を付ける。書いた人のユーザーの番号・Google の ID・作った時刻・他人のクチコミの番号・`request_id` は渡さない（FR-009。欄の一覧をテストの `toStrictEqual` で固定している）。`request_id` は loader では作らず、書くシートが画面の中で作る（`newReviewRequestId`）。
  - 読み直し: クチコミの送信（`isReviewSubmission`。`POST` で `^/izakaya_reviews(\?|$)`、`DELETE` で `^/izakaya_reviews/[1-9][0-9]{0,8}(\?|$)`）の後は、root を読み直さず（`app/root.tsx`）、詳細だけを既定のまま読み直す（新しいクチコミ・件数・自分の印をサーバーの値で出し直す。写真の部品は作り直さない）。送った結果が失敗の値（`isFailedActionResult`）なら詳細も読み直さない。消す口の 404（もう無い。`isGoneActionResult`）の後だけは、方法が `DELETE` のときに詳細を読み直す（React Router は 4xx の後は既定で読み直さないので、消えたクチコミが画面に残るため。書く口の 404 では読み直さない）。店の追加（`isAddItemSubmission`）の後は今どおり読み直さない。
- **F24 の値と読み直し**（`specs/024-izakaya-checkins/`。data-model.md の 4、contracts/http.md の 2〜5、research.md R-06〜R-09）: 詳細の loader は、ログイン中だけ `checkin`（店の有効な座標〈期限切れ・無い店は `null`〉と本人の回数 `visits: { count, lastDay, today }`。ログインしていなければ `null`）を返す。一覧とマイページの loader は `visitCounts`（店の番号 → 本人の回数。出す店のうち1回以上の店だけ。ログインしていなければ `{}`）を返す。どれも同じ `batch()` に回数の1文を足すだけで、往復は増やさない。チェックインの番号・作った日時・ユーザーの番号・ほかの人の回数は渡さない（欄の一覧をテストの `toStrictEqual` で固定している）。チェックインの送信（`isCheckinSubmission`。`POST` で `^/izakaya_checkins(\?|$)`）の後は、詳細も root も読み直さない（回数と済みの形は応答の値で替える）。
- **F7 で足した「呼び直さない」**（`isFailedActionResult`。`app/lib/action-failure.ts`。`specs/007-error-notices/research.md` R-03）: 送った結果（`actionResult`）が失敗の値（`error` が `network`・`server`・`unauthenticated`。`clientAction` の `{ ok: false, error }` と、お気に入り・名前・並べ替えの 401 の JSON）なら、root・`/plans`・`/plans/new`・`/plans/:id`・`/plans/:id/edit`・`/profile` の loader を呼び直さない（電波が無いと読み直しも失敗し、画面がエラーページに替わるため）。成功・422・404・409 の値は既定のまま。居酒屋一覧は F4 からお気に入りの送信の後を呼ばないので、足していない。上の F4・F5 の決まりより後に当てる。
- **F19 の「戻る・進むでは呼ばない」**（`app/lib/back-cache.ts`。`specs/019-back-cache/research.md` R-01〜R-05。C-038）: 居酒屋一覧・旅程表一覧・旅程表の詳細・マイページの `clientLoader` が、`popstate` で来た移動で、来た先の履歴の印（`history.state.key`）・パスとクエリ・経路が合う、30分以内の値をタブの JavaScript のメモリから返す（ほかは `serverLoader()`）。root の `shouldRevalidate` もそのときは読み直さない（`.data` の要求が0件）。部品が描いた後に値を持ち（新しいものから10件）、送信（GET でない画面の移動・fetcher）の始まりと終わりに root が全部捨てる。外れたときは、`clientLoader` の経路の分と root の分が別の `.data` になる（single fetch の決まり）。応答のヘッダーと Cloudflare のキャッシュは変えない
- ログイン中の応答（画面・`.data`・転送）には `Cache-Control: private, no-store` を付ける（既に付いていれば変えない。共有の端末で、ログアウトの後に「戻る」で前の画面を出さないため。R-04）。ログインしていない訪問者の応答は F1 のまま。

## 4. URL の互換表

現行のすべての URL の扱い。`:id` は現行の番号のまま（憲法 I）。すべての画面は `?locale=ja|en` を受け、ほかのクエリは許可したものだけを読む。

| ID | 方法 | URL | 新しい扱い | 機能 |
| --- | --- | --- | --- | --- |
| R01 | GET | `/` | トップ | F1 |
| R02 | GET | `/contact` | 問い合わせ（送信は Google フォームへ直接） | F1 |
| R03 | GET | `/terms` | 利用規約（本文は日本語だけ） | F1 |
| R04 | GET | `/privacy_policy` | プライバシーポリシー（本文は日本語だけ） | F1 |
| R05 | GET | `/izakayas` | 一覧・検索。読むクエリは `locale`・`q[name_cont]`（最後の値）・`q[tags_id_all][]`・`shown`（最後の値。F8）だけ（ほかは読まず、エラーにしない）。載せている店〈非表示でなく `place_id` がある〉を選び（並びは F12 までは表示順、F13 から下の種の並び）、loader は条件に合う全店を返す（F8 でも変えない）。カードは並びの先頭から `min(shown, 全件)` 件だけを出す（C-025）。`shown` は loader では読まず、画面の部品が `parseShown`（`app/lib/izakaya-search.ts`）で読む: 数字だけの形（`^[1-9][0-9]{0,8}$`）だけを読み、無い・形に合わない・10 未満は 10、10 の倍数でなければ 10 の倍数に切り上げる。全件より多くても全部を出すだけで、どの値でも 200 で、URL を書き換えない（転送しない）。検索・検索解除・タグ・絞り込み解除の URL（`izakayasHref`）には `shown` を付けず（10件に戻る）、言語の切り替えは `shown` を残す。入口の 0 番の 302 も `shown` を残す。地図と近い10件はブラウザの中で動く（現在地はサーバーに送らない。C-015）。ログインしていなくても D1 を読む。**F13（C-032。`specs/013-izakaya-list-random/`）**: 並びの種 `random`（最後の値。`parseRandom`。番号と同じ形の 1〜9 桁）も読む。loader は、URL の種 → E2E のビルドだけの決まった種（`LIST_SEED_FOR_TEST`。`APP_ENV` が `e2e` のときだけ）→ 新しい種（Web Crypto）の順に種を決め、店を番号の順に取って、種と番号から決まるかぎの順に並べ（`seededShuffle`。絞った店は全店の並びの中の順のまま）、`seed` を返す。表示順（`sort_order`）は一覧の並びに使わない。画面は動き出した後に、URL の種を loader の種にそろえる（replace、loader を呼ばない）。「次の10件を表示」・検索・検索解除・タグ・絞り込み解除・店名検索のフォーム・言語の切り替えには loader の種を付ける（JavaScript が無いときも）。一覧の外から一覧へのリンクには付けない（開くたびに新しい並び）。近い10件の同じ距離と地図のピンは番号の順 | F4・F8・F13 |
| R06 | GET | `/izakayas/:id` | 詳細。`:id` は `^[1-9][0-9]{0,8}$` だけを読み、ほか（`01`・`1-x`・`favorites`）と、無い店・載せていない店は、同じ 404 のエラーページ（C-021） | F4 |
| R07 | GET | `/izakayas/favorites` | 作らない（D-X02）。R06 の番号の形に合わないので、404 のエラーページ | — |
| R08 | POST | `/favorites?izakaya_id=:id` | お気に入りの登録（要ログイン。順は、方法 → 本文〈1,024 バイトまで。読むのは `inline` だけ〉→ ログイン → 番号〈F7。7 節〉。未ログインは何も変えずに、本文に `inline=1` があれば 401 の JSON `{ favoriteId: null, error: "unauthenticated" }`〈番号の確かめより前〉、無ければ 302 で `/login`〈戻り先は一覧。`session_expired` の知らせ。13 節〉）。JavaScript があるとき〈本文に `inline=1`〉は 200 の JSON、無いときは 303 で `/izakayas?locale=<言語>`。存在しない店・載せていない店は 404 | F4・F7 |
| R09 | DELETE・POST | `/favorites/:id` | お気に入りの解除（要ログイン。本人の行だけ。JavaScript が無いときのフォームは POST で、解除の意味）。確かめの順と未ログインの応答は R08 と同じ（F7）。見つからない解除は、JavaScript があるときは 404 の JSON、無いときは 303 と Cookie の知らせ（`danger`・`favorites_not_found`。F7 で `alert` から替えた） | F4・F7 |
| — | GET・HEAD ほか | `/favorites`・`/favorites/:id` | いつも 404 のエラーページ（画面の経路で、loader が 404 を投げる。受けない方法は action が 404。13 節） | F4 |
| R10 | GET | `/plans` | 旅程表の一覧（誰でも。公開中の旅程表と、ログイン中なら自分の旅程表を、作った日時の新しい順に。読むクエリは `locale` だけ。カードの写真は、並べた順で載せている店の1件目） | F5 |
| R11 | GET | `/plans/new` | 作成の画面（要ログイン。未ログインは 302 で `/login?locale=<言語>&return_to=<この URL>`。loader は要ログインの確かめだけ） | F5 |
| R12 | POST | `/plans` | 作成（要ログイン。未ログインは何も作らずに 302 で `/login`〈戻り先は作成の画面〉。`plan[name]`・`plan[public]`〈最後の値〉・`plan[description]` だけを読む。持ち主はログイン中のユーザー。検証に通らなければ 422〈何も作らない。JavaScript があるときは作成の画面の `fetcher.Form` の送信なので、URL は `/plans/new` のまま欄の下に理由。無いときは `/plans` の部品が入れた値と理由の入った作成のフォームを描き、URL は `/plans` のまま。F7〉。作れたら 303 で `/plans/<新しい番号>` と知らせ）。POST 以外は、ログインの確かめより前に 404 | F5・F7 |
| R13 | GET | `/plans/:id` | 詳細（誰でも）。`:id` は `^[1-9][0-9]{0,8}$` だけを読み、ほか・無い番号は 404 のエラーページ。**非公開で持ち主でない人**（未ログインを含む）は、中身を返さずに 302 で `/plans?locale=<言語>` と Cookie の知らせ（`alert`・`plans_public_false`）。店は並べた順。載せていない店は、リンクにしない印を付けて出す。店の `place_id` は返さない（F5 は載せていない店だけ。F17 から全店。店のカードに写真を出さない。差分台帳 C-035） | F5・F17 |
| R14 | GET | `/plans/:id/edit` | 編集の画面（要ログイン。未ログインは `/login` へ〈戻り先はこの URL〉）。持ち主だけ。持ち主でない人（公開中を含む）・無い番号は 404（存在を明かさない） | F5 |
| R15 | PATCH・PUT・POST | `/plans/:id` | 更新（要ログイン。JavaScript が無いフォームは POST。順は、方法 → ログイン → 番号の形と持ち主〈読む文1つ。無い・他人は 404〉→ 検証〈422。JavaScript があるときは URL が `/plans/:id/edit` のまま欄の下に理由、無いときは `/plans/:id` の部品が入れた値と理由の入った編集のフォームを描く。F7〉→ 持ち主の条件つきの `UPDATE`〈0 行なら 404〉。303 で `/plans/<番号>` と知らせ）。受けない方法は 404 | F5・F7 |
| R16 | DELETE | `/plans/:id` | 削除（要ログイン。未ログインは何も消さずに `/login`〈戻り先は一覧〉。`deletePlan`。持ち主でない・無い番号は何も消さずに 404。消せたら 303 で `/plans` と知らせ）。ボタンは JavaScript が動くまで押せない（C-022）。F7 から `fetcher.Form` で送り、通信とサーバーの失敗は画面を移らずに帯（5 節） | F5・F7 |
| R17 | POST | `/izakaya_plans` | 旅程表に店を追加（要ログイン。未ログインは `/login`〈戻り先は居酒屋一覧〉。`izakaya_plan[plan_id]`・`izakaya_plan[izakaya_id]` だけを読む〈本文 1,024 バイトまで〉。足せたら 303 で `/plans/<旅程表の番号>`。足せないときは、どれも 303 で `/izakayas`。旅程表を選んでいないときだけ `alert`・`izakaya_plans_plan_required`〈一覧が旅程表を選ぶ欄の下に出す。JavaScript があるときは送らずに欄の下に出す。F7〉、ほか〈番号の形が合わない・他人の旅程表・無い旅程表・無い店・載せていない店〉は同じ `danger`・`izakaya_plans_create_failure`〈存在を明かさない〉）。画面の経路で、GET・HEAD・ほかの方法は 404。**F14 から、本文の `inline=1`（JavaScript があるときの画面を移らない送信）では移さずに値で返す**: 足せたら 200 の `{ ok: true, planId }`（Cookie の知らせは付けない）、未ログインは 401、旅程表を選んでいない・形が合わないは 422、他人の・無い・載せていない店は 404（どれも `{ ok: false, error }`）。順は、方法 → 本文 → ログイン | F5・F7・F14 |
| R18 | DELETE | `/izakaya_plans/:id` | 旅程表から店を外す（要ログイン。未ログインは `/login`〈戻り先は一覧〉。持ち主の条件つきの `DELETE`。外せたら 303 で `/plans/<旅程表の番号>` と知らせ。持ち主でない・無い行は 404 のエラーページ）。**DELETE だけを受ける**（POST・GET・HEAD は、ログインの確かめより前に 404。JavaScript の無いフォームの POST で、確認なしに外れないため。C-022）。画面の経路。F7 から R16 と同じく `fetcher.Form` で送る。**F14 から、本文の `inline=1`（`DeleteButton` がいつも付ける）では移さずに値で返す**: 外せたら 200 の `{ ok: true }`（Cookie の知らせは付けない）、未ログインは 401、形が合わない・他人の・無い行は 404 の `{ ok: false, error: "not_found" }`（投げない）。R16（旅程表の削除）の `inline=1` も同じ | F5・F7・F14 |
| R19 | PATCH | `/izakaya_plans/:id/reorder` | 並べ替え（`:id` は動かした店の行。本文は JSON `{ "order": [<旅程表の店の番号>…] }`〈65,536 バイトまで。件数の上限は無い〉。応答は JSON で、`data()` で返す〈投げない〉: 200 `{ ok: true }`・400 `invalid`〈形が合わない〉・401 `unauthenticated`〈未ログイン。ログインの画面へは移さない〉・404 `not_found`〈持ち主でない・無い行・番号の形が合わない〉・409 `conflict`〈送った組が今の組と違う〉・500 `server`〈D1 の失敗。エラーの文を出さない1行のログ。8 節〉）。画面の経路で、loader はいつも 404。受けない方法は 404。ブラウザの `clientAction` は、ほかの経路と同じ `runServerAction`〈`classifyThrown`。14 節〉で、通信の失敗は `network`、サーバーの失敗は `server` の値にして返す〈画面のエラーページに替えない。転送と 400〜499 を投げたときは投げ直す〉。C-023 | F5・F7 |
| R20 | GET | `/profile` | マイページ（要ログイン。未ログインは 302 で `/login?locale=<言語>&return_to=<戻り先>`。D-010） | F3 |
| R21 | GET | `/profile/edit` | 名前の編集（JavaScript が無いとき用。要ログイン） | F3 |
| R22 | PATCH/PUT | `/profile` | 名前の更新（要ログイン。POST・PATCH・PUT を受け、DELETE などは 404。ログイン中のユーザーの行だけ）。順は、方法 → 本文〈8,192 バイトまで。読むのは `user[name]` と `inline` だけ〉→ ログイン → 書く〈F7。7 節〉。未ログイン〈行が無いときも〉は、`inline=1` なら 401 の `{ error: "unauthenticated" }`、無ければ 302 で `/login`〈`session_expired` の知らせ〉。検証に通らなければ 422 の `{ error: "invalid_name", reason: "blank" \| "too_long", name }`〈F7 から知らせは付けず、理由は欄の下〉 | F3・F7 |
| R30 | GET | `/oauth/:provider` | `/oauth/google` は 302 で `/login?locale=<言語>`（Firebase の Google ログインに置き換え。C-001）。ほかの `/oauth/<名前>` は 404 | F3 |
| R31 | GET/POST | `/oauth/callback` | 作らない（404。Google から戻る口は `/__/auth/*` の中継） | F3 |
| R32 | DELETE | `/logout` | ログアウト。POST・DELETE を受ける（マイページのボタン〈プロフィールの枠のすぐ後。Issue #69〉はフォームの POST。F9 までヘッダーにあった）。303 で `/?locale=<言語>`、Cookie を消し、成功のフラッシュ「ログアウトしました」。GET は 404 | F3 |
| R33 | GET | `/login` | ログインの画面（未ログイン。C-002）。ログイン済みは 302 で戻り先（確かめた `return_to`）かトップ。GET 以外は 404 | F3 |
| R34〜R36 | — | `/login`（POST）、`/users`、`/sessions` | 作らない（D-X01） | — |
| R37 | GET | `/up` | 作らない（404。D-X07） | — |
| — | GET | `/robots.txt`、`/favicon.ico`、`/apple-touch-icon.png`、`/images/*`、`/assets/*` | 静的ファイル | F1 |
| — | GET・HEAD | 任意のパス（中継する `/__/auth/*` を除く）に `lat` か `lng` のクエリ | その2つを外した同じ URL へ 302（入口の 0 番。ログの行を出さない。3 節。C-015） | F4 |
| — | GET | `/__e2e/server-error` | E2E の環境だけ 500、ほかは 404 | F1 |
| — | POST | `/auth/session` | ログインの口（入口の口。ID トークンを受けて D1 にセッションを作る。FR-020）。POST 以外は 404 | F3 |
| — | GET | `/__/auth/*` | Google ログインの中継（GET・HEAD だけ。ほかは 405。Firebase の設定が無い環境は 404） | F3 |
| — | POST | `/__e2e/login` | テスト用ログイン。E2E のビルドだけ（ほかのビルドには経路が無く、404） | F3 |
| — | POST | `/oji/consultations` | 西成おぢに相談を始める（A-005）。画面を持たない経路（loader はいつも 404）で、POST だけ（ほかの方法は、ログインの確かめより前に 404）。ログインが要る（未ログインは 401 の JSON で、Gemini を呼ばない）。本文は JSON（`requestId`〈UUID〉・`locale`。1,024 バイトまで）。回数の上限（1人1日10回〈F11 で20回から下げた。FR-021a〉・サイト全体1日500回。日本時間の日）に当たれば 429。応答はどれも JSON で `Cache-Control: no-store`。F11 から、相談の始めに選んだ値（題材・選択肢の数・おまかせの問・口調のつまみ・近況のお題）を記録し、おまかせの問なら、サーバーが辞書のおまかせの文を選択肢の最後に足す（本文と応答の形は変えていない） | F10・F11 |
| — | POST | `/oji/answers` | 相談の答え（A-005）。作りは上と同じ。本文は `consultationId`・`turn`（1〜3）・`choice`（選択肢の番号）だけ。相談の番号は本文で受け、URL に載せない（8 節）。持ち主はセッションのユーザーだけで決め、ほかの人の相談は 404。選んだ答えは、サーバーが記録した選択肢と照らし合わせ、合わなければ Gemini を呼ばずに 400。1・2問目の後は次の質問、3問目の後はおすすめ（1〜3店とその人の旅程表）。F11 から、応答に直前の答えへのおぢの反応の一言（`reaction`。検査に合わなければ `null`）を、おすすめには「ほかの店も」の残りの回数（`othersLeft`。初めは 2）を足した。きまぐれにした相談（`kind = 'pick'`）への答えは、照らし合わせより前に 409 | F10・F11 |
| — | POST | `/oji/pick` | おぢのきまぐれ（A-005。F11 の US5）。作りは上の2つと同じ（画面を持たない経路、POST だけ、401 の JSON、1,024 バイトまで、`no-store`）。本文は `consultationId` だけ。その人の進行中のふつうの相談で、1問目に答える前だけ、1つの文で相談を `kind = 'pick'` にして持ち分にし（無い・ほかの人の相談は 404、二重送信・答えた後・終わった相談は 409。どちらも Gemini を呼ばない）、Gemini で1店をすすめる（やりとりは渡さない）。回数の上限に数えない（始めるときの1回だけ。FR-021）。Gemini の失敗は 502・504・503 で、相談は `failed` | F11 |
| — | POST | `/oji/others` | ほかの店も（A-005。F11 の US6）。作りは上と同じ。本文は `consultationId`・`round`（1 か 2）だけ。その人の `recommended` の相談で、まだ使っていない次の回だけ、1つの文で回を持ち分にし（無い・ほかの人の相談は 404、状態と回が合わない・二重送信は 409）、すすめた店をサーバーが一覧から除いてから、Gemini で店をすすめる（ふつうの相談は3問のやりとりのまま 0〜3店、きまぐれの相談は1店）。残りの店が0なら、Gemini を呼ばず回も使わずに 200 の `exhausted`、Gemini が 0 店を返したら 200 の `none`。失敗（502・504・503）でも相談は `recommended` のままで、回は使ったものとして数える（本文に `othersLeft`）。1つの相談で2回まで、回数の上限に数えない | F11 |
| — | POST | `/oji/ask` | 自由に聞く（A-005。F25 の US2・US3。`specs/025-oji-rag/contracts/http.md` の 2）。作りは上と同じ（画面を持たない経路、POST だけ、401 の JSON、`no-store`）。本文は 8,192 バイトまでで、1回目は `requestId`・`locale`・`turn: 1`・`question`、2・3回目は `consultationId`・`turn`・`question`（1〜200 文字）。1回目は `kind = 'free'` の相談を始めて回数を1つ使い（3問と同じ上限）、2・3回目は往復の番号を1つの文で持ち分にする（ほかの人・無い相談は 404、往復が合わない・二重送信は 409 `conflict`、最後の往復から1時間を過ぎたら 409 `expired`）。質問を埋め込みで近い店（12 店。質問の店名・前にすすめた店は必ず入れる）に絞り、その店の資料とクチコミの本文（3件まで）で Gemini が答える。載せている店のことを聞いたときだけ Grounding with Google Maps を使い、出典（https だけ・5つまで）を返す（4xx・読めない応答なら道具なしで1回呼び直す）。3往復目の答え・新しい相談・1時間のうち早いときに、質問・答え・理由の文を消す。ベクトルが無いときは数えずに 503 `resting` | F25 |
| — | POST | `/izakaya_reviews` | クチコミを書く（A-008。現行に無い）。画面の経路（loader はいつも 404）で、POST だけ（ほかの方法はログインの確かめより前に 404）。本文はフォームで、`izakaya_review[izakaya_id]`・`[body]`・`[display]`（`named`・`anonymous`）・`[request_id]`（小文字の UUID）と `inline` だけを読む（32,768 バイトまで）。順は、方法 → 本文 → `inline=1` が無ければ 400 を投げる（ログインの確かめより前。何も書かない。JavaScript 無しの書く口は作らない。S-01 の B）→ ログイン（未ログインは 401 `unauthenticated`。ログインの画面へは移さない）→ 店の番号の形（合わなければ `not_found`）→ `request_id` の形（`invalid`）→ 本文と名前の出し方の検証（422 `validation` と `reasons`）→ 書く（1つの `batch()`。14 節）。応答は値だけ: 200 `{ ok: true }`（二重送信も同じ）・404 `not_found`（無い・載せていない店）・409 `conflict`（同じ `request_id` で違う店）・429 `limited`（その日に書いて残っているクチコミが 10 件）。書いた人はセッションのユーザーだけ | F23 |
| — | DELETE | `/izakaya_reviews/:id` | 本人が自分のクチコミを消す（A-008。現行に無い）。画面の経路で、DELETE だけ（POST も含め、ほかの方法はログインの確かめより前に 404。画面の中の確認を経ずに消さない。C-022 と同じ）。本文は `inline` だけ（1,024 バイトまで）。`inline=1` が無ければ 400 を投げる → 未ログインは 401 `unauthenticated` → 番号の形 → 持ち主の条件つきの `DELETE`（行ごと消す）。200 `{ ok: true }`、他人の・無い・もう消した番号は同じ 404 `not_found`（区別しない） | F23 |
| — | POST | `/izakaya_checkins` | チェックインする（A-012。現行に無い）。画面の経路（loader はいつも 404）で、POST だけ（ほかの方法はログインの確かめより前に 404）。本文はフォームで、`izakaya_id` と `inline` だけを読む（1,024 バイトまで。店の番号を URL に入れないのは、Workers Logs の要求の URL に、どの店にいたかを残さないため）。順は、方法 → 本文 → `inline=1` が無ければ 400 → ログイン（未ログインは 401 `unauthenticated`）→ 店の番号の形（合わなければ 404 `not_found`）→ 書く（1つの `batch()`。14 節）。応答は値だけ: 200 `{ ok: true, status: "created" \| "already", visits: { count, lastDay } }`・404 `not_found`・409 `no_location`（店の座標が無い・期限切れ）・429 `limited`（その日〈朝5時区切り〉に 30 店）。現在地の座標は受け取らない（100m 以内かはブラウザが確かめる） | F24 |
| — | POST | `/plans/:id/favorites` | お気に入りから旅程表に足す（A-011。改善点の洗い出しの 10。現行に無い）。画面の経路（loader はいつも 404）で、POST だけ（ほかの方法はログインの確かめより前に 404）。本文はフォームで、`izakaya_ids`（すべての値。送った順）と `inline` だけを読む（4,096 バイトまで）。順は、方法 → 本文 → ログイン（`inline=1` で未ログインは 401 `unauthenticated`、ふつうの送信は `/login` へ）→ 店の番号の形（1〜100 件。合わなければ 422 `validation`）→ 旅程表の番号の形 → 持ち主と載せている店の条件を持つ1つの `INSERT … SELECT`（`json_each` で並べた順に最後へ足す。0 行なら 404 `not_found`。他人の・無い旅程表・足せる店が無いを区別しない）。`inline=1` は 200 `{ ok: true, planId, added }`、ふつうの送信は 303 で旅程表の詳細と知らせ。行の持ち主はセッションのユーザーだけ。送った後は root を読み直さず（`isAddFavoritesSubmission`）、旅程表の詳細だけ既定のまま読み直す | 改善点 10 |
| — | — | そのほか | 404 のエラーページ | F1 |

**F5 の経路の作り**（`specs/005-plans/contracts/http.md`・`research.md` の R-01・R-03・R-05・R-06）:

- どの経路も `caseSensitive`。`/plans/new` は `/plans/:id` より先に置く（`app/routes.ts`）。番号は `^[1-9][0-9]{0,8}$` だけを読み、合わないものは「無い番号」と同じ扱い（C-021）。更新・削除・店の追加・店を外す・並べ替えは、受けない方法を、ログインの確かめより前に 404 にする。
- **`/izakaya_plans`・`/izakaya_plans/:id`・`/izakaya_plans/:id/reorder` は画面の経路**（F4 の `/favorites` と同じ。13 節）: loader がいつも 404 を投げ、部品は `null` を返す。action だけの経路にすると、GET に React Router が 400 の JSON を返し、F1 の 404 のエラーページが出ないため。
- **作成・更新の検証の失敗（422）**: 画面が動き出した後は、作成・編集の画面の `PlanForm`（`plan-form.tsx`）が `fetcher.Form` で送り（F7。`specs/007-error-notices/research.md` S-04・R-03）、422 の値の `reasons` を今の画面（`/plans/new`・`/plans/:id/edit`）の欄の下に出す（URL は変わらない）。JavaScript が無いとき（動き出す前を含む）はふつうの POST で、フォームの送り先が `/plans`・`/plans/:id`（現行の URL）なので、失敗の値は一覧（`plans.tsx`）と詳細（`plan.tsx`）の部品に渡り、`actionData` が失敗のときは、入れた値と理由の入った作成・編集のフォームを描く。URL は送り先のままで、読み直すと一覧・詳細に戻る（現行の Rails の `render :new` と同じ）。どちらも理由（空・長すぎる）はフォームの上の知らせに出さず、欄の下の理由と `aria-invalid` で伝える（5 節）。
- 持ち主は、本文・クエリの値で指させず、ログイン中のユーザー（`requireUser` か `userContext`）だけ。行を変える・消す文は、文の中に持ち主の条件を持つ（14 節）。並べ替えの経路だけは、`requireUser` を使わず `userContext` を直接見る（画面の中の fetcher の要求なので、302 でなく 401 の JSON で返す）。旅程表の作成・更新・削除・店を外すは、F7 から `fetcher.Form` で送るが、未ログインは今どおり `requireUser` の 302 で、ログインの画面へ移る。
- 並べ替えの `clientAction`（`izakaya-plan-reorder.tsx`）が要るのは、`useFetcher` が、action が投げた失敗や通信の失敗を、呼んだ経路の ErrorBoundary に出し、詳細の画面全体がエラーページに替わるため。F7 から、ほかの `clientAction` と同じ `runServerAction`（14 節）で包み、画面には `{ ok: false, error }` を返す。画面は元の順に戻して、画面の下の帯に知らせを出す（409 は `notice` の `plans_reorder_conflict` で、`revalidate()` で読み直す）。
- 呼び直さない決まり（`shouldRevalidate`）は 3 節。ログの項目は足さない（旅程表名・説明・X の投稿の本文・並べ替えの本文を出さない。8 節）。

**F7 で変えた応答**（`specs/007-error-notices/contracts/http.md`。経路・方法・読む項目・持ち主の確かめは変えていない）:

- 状態を変える要求（POST・PATCH・PUT・DELETE）の未ログインの 302 には、`Set-Cookie: flash=alert:session_expired` を足す（R08・R09〈`inline` でない〉・R12・R15・R16・R17・R18・R22〈`inline` でない〉。GET・HEAD には付けない。13 節）。
- 画面を移らない送信の未ログインは 401 の JSON（R08・R09・R22 の `inline=1`。R19 は F5 から。R16 の削除・R17・R18 の `inline=1` は F14 から）。お気に入りと名前は、そのために本文を読んでからログインを確かめる（7 節）。
- フラッシュの種類とキー: お気に入りの解除の見つからない（R09）と店の追加の失敗（R17）は `danger`。店の追加で旅程表を選んでいないときだけ、新しいキー `izakaya_plans_plan_required`（`alert`。欄の下に出し、ヘッダーの下には出さない）。名前の 422（R22）は知らせを付けず、本文に `reason` を足した。
- `clientAction` が返す `{ ok: false, error: "network" | "server" }` はブラウザの中の値で、サーバーの応答ではない。404・403（CSRF）・409・400・500 の応答とログの行は変えていない。

**F23 の口の作り**（`specs/023-izakaya-reviews/contracts/http.md`。research.md R-04・S-01 の B）:

- クチコミの2つの口は、F5 の `/izakaya_plans` と同じ画面の経路（loader がいつも 404 を投げ、部品は `null`）。JavaScript があるときの画面を移らない送信（`inline=1`）だけを受けて値で返し、303 と Cookie の知らせ（`flash`）は使わない。`inline` の無い要求は、利用者の画面からは届かない（作った要求かフォームを無理に送ったときだけ。今のエラーページ）。
- 旅程表に足す口（R17）は変えていない。居酒屋の詳細からは、「旅程表追加」のシートの中から `inline=1` で送るだけになった（F15 の JavaScript が無いときの詳細のフォームの送信はやめた。C-043）。そのため、詳細に欄が無いので、作った要求で旅程表を選ばずに送ったときの `izakaya_plans_plan_required` はどこにも出ない（ヘッダーの下にも出さない。5 節）。

細かい根拠は `specs/001-foundation/contracts/routes.md`（F3 の経路は `specs/003-auth-mypage/contracts/http.md`、F4 は `specs/004-izakaya/contracts/http.md`、F5 は `specs/005-plans/contracts/http.md`、F7 の変更は `specs/007-error-notices/contracts/http.md`、F10 の相談の口は `specs/010-oji-consult/contracts/http.md`〈応答の状態の一覧は同じ文書の 1〉、F11 で変えた・足した相談の口は `specs/011-oji-variety/contracts/http.md`、F23 のクチコミの口と詳細の値は `specs/023-izakaya-reviews/contracts/http.md`）。各機能で作ったら、その機能の PR でこのテーブルを直す。

## 5. レイアウトとテーマ

- **見た目の値と部品の決まりの正は `docs/design.md`**（F9。`specs/009-design-refresh/`）。配色の値とコントラストの比・光・書体・余白と角の丸み・部品・ナビ・写真の部品・地図・写真と絵の決まりは、そちらに書き、この節には作り（どこで何をするか）だけを書く。
- 共通の枠: 上に貼り付くヘッダー（背景つき。サイト名と JP/EN だけ）、その下にフラッシュ、本文。スマホの幅では画面の下にナビ。フッターは無い（F9 から。FR-021、C-031。F8 まではトップだけ。Q-003）。お問い合わせ・利用規約・プライバシーポリシーへのリンク（`app/components/legal-links.tsx`。名前 `legal_links.label` の `<nav>`、言語を保つ `LocaleLink`）は、ログインの画面とマイページの一番下にだけ置く。X での共有と © は、どの画面にも出さない（旅程表の公開の X での共有〈F5〉は今のまま）。
- **暗い配色だけ**（F9。C-029。research.md R-01）: OS のライト・ダークの設定によらず、`app/app.css` の `:root` の1組の値（shadcn/ui の CSS 変数〈`--background`・`--primary` など〉と、足した `--input-surface`・`--primary-strong`・`--accent-neon`・`--glow-soft`・`--glow`・`--nav-height`・`--nav-offset`）を使う。`:root` と root の `<meta name="color-scheme" content="dark">` で、ブラウザの既定の部品（スクロールバー・日付・選択）も暗い側。`<meta name="theme-color" content="#07091a">`。`@custom-variant dark`・`prefers-color-scheme` の分岐・`dark:` の class は使わない（Tailwind v4 の `dark:` は既定で OS の設定に従うので、残すと OS がライトの端末で色が変わる。`app/` に `dark:` が無いことを単体テストで確かめる）。サイトの切り替えボタンは無い。
- 文字のコントラスト比は 4.5:1 以上（大きな文字は 3:1 以上）、操作の部品の枠とフォーカスの輪は 3:1 以上。写真の上の文字は半透明の地に載せ、写真が白でも黒でも足りる濃さにする。配色の計算（Node の Vitest。`test/node/contrast.test.ts` が `app/app.css` の `:root` の値を読み、`docs/design.md` の 1 の組を全部確かめる）と axe（E2E。OS のライトとダークの両方の設定で、暗い地で違反 0）で確かめる。
- **書体**（F9。S-02）: 本文・入力欄・ボタン・ナビは BIZ UDPGothic（400・700）、見出し（h1〜h3・サイト名・入口の名前・店の名前）は RocknRoll One（400 だけ。`@theme` の `--font-heading`。base の層で `font-weight: 400` と `font-synthesis: none`、長い名前は折り返す）。この書体に無い文字は BIZ UDPGothic で出る。どちらも Google Fonts から1つの CSS（`display=swap`。読めなければ端末の日本語フォント）で、描画を止めない読み方にする（小さなスクリプトで `<link>` を足し、`<noscript>` にも置く）。読む先は fonts.googleapis.com と fonts.gstatic.com のままで、CSP（7 節）は変えていない。アイコンは lucide（線の太さ 1.75）。Google のロゴは公式の画像（X のロゴの画像〈`public/images/x-logo.svg`〉は、F9 からどの画面も使わないが、ファイルは残す）。
- **ナビ**（F9。`app/components/bottom-nav.tsx` の `BottomNav`、項目は `app/lib/nav-items.ts` の `navItems`。contracts/screens.md の 1・2、research.md R-03）: ホーム（`/`）・さがす（`/izakayas`）・旅程表（`/plans`）・4つ目の4項目。4つ目は、ログインしていなければ「ログイン」（`nav.login`。`/login?locale=<言語>&return_to=<今の画面の道とクエリ>` へのふつうのリンク。`/login` にいるときは今の `return_to` を引き継ぐ）、ログイン中は「マイページ」（`/profile`）。ほかの3つとマイページは `LocaleLink`（言語の指定を保つ）。今いる項目は `aria-current="page"`。描き方は2つで、どちらも名前 `nav.label` の `<nav>`: スマホとタブレットの幅（1024px 未満。2026-12-24 に 768px から上げた）は root が `<header>` の外に置く画面の下のナビ（ヘッダーの `backdrop-blur` の中では `position: fixed` がヘッダーを基準にするため）、パソコンの幅はヘッダーの中に文字で並べる。片方は `display: none` で読み上げにも出ない。
  - 下のナビの分の高さは1つの変数 `--nav-offset`（スマホは `--nav-height`〈64px〉と `env(safe-area-inset-bottom)`〈viewport の meta に `viewport-fit=cover`〉、1024px 以上は 0）。`<body>` の下の余白（本文の最後〈ログインの画面とマイページの一番下のリンクを含む〉が隠れない。フッターは無いので、どの画面も `<main>` が最後）、`<html>` の `scroll-padding-bottom`（Tab で移ったフォーカスが隠れない）、画面の下の帯の `bottom`、画面の高さいっぱいの枠（エラー・トップ・問い合わせ・ログイン・マイページ・名前の編集）がこれを使う。F10 から、右下のおぢのボタンを出している間は、ボタンの分 `--oji-button-space`（`calc(72px + 1rem)`。`app/components/oji-button.tsx` が `<html>` に書き、出していなければ無い）を `<body>` の下の余白・`scroll-padding-bottom`・画面の高さいっぱいの枠（エラーとログインを除く）に足す。
  - 入力中（スマホのキーボードが出ているとき）は、下のナビを隠して `inert` にする。フォーカスが入力欄にあり、`visualViewport` の高さが読み込んでからの `innerHeight` の最大の 75% 未満で、拡大率がほぼ 1 のときだけ。JavaScript が無いときは隠さない。
- **ヘッダー**（`app/components/site-header.tsx`）: サイト名（トップへのリンク）と右上の言語の切り替え（JP / EN）だけ（パソコンの幅では、その間にナビ）。「Googleログイン」「マイページ」「ログアウト」はヘッダーに置かない（F9。C-030）。ログアウトはマイページの中身の最後（その下はサイトの情報へのリンクだけ）にあり、JavaScript が無くても動く、`/logout` へのふつうのフォームの POST（`reloadDocument` で画面全体を読み直す。F3 と同じ部品）。
- **ログインの入口**（F9。FR-020。research.md R-04、contracts/screens.md の 7）: Google のログインを始めるのは、ログインの画面（`/login`）のボタン（`LoginPageButton`）だけ。ナビの「ログイン」と、旅程表の一覧の「旅程表を作成(Googleログイン)」（戻り先は `/plans/new`）は、どちらも `/login?locale=<言語>&return_to=<戻り先>` へのふつうのリンクで、押してもその場ではログインを始めない（F9 まではヘッダーのボタンと旅程表の作成のボタンが、JavaScript があるとその場で始めていた）。画面の下の帯のログインのリンク（F7）、要ログインの誘導（`require-user.server.ts` の 302）、旧 URL `/oauth/google` は前から `/login` へ移る。戻り先の確かめ（`return_to.ts` の `sanitizeReturnTo`）は `/login` の loader が行い、変えていない。
- ログインの画面（`/login`。`app/routes/login.tsx`）は、上から見出し、紹介のスライド（F9。`app/components/login-intro.tsx`。ログインするとできることの4枚〈お気に入り・旅程表を作って並べる・西成おぢに相談・マイページ〉。3枚目は Issue #74 で「公開して X で共有」から替えた。ライブラリを使わず CSS の `scroll-snap` と前後のボタン。勝手には送らない。絵はアプリの画面を簡単にした SVG で、架空の店名。JavaScript が無いときは `@media (scripting: none)` で4枚を縦に積む。ログイン中は出さない）、ログインのボタン、説明、`<noscript>` の文。その枠の下（本文の一番下）に、お問い合わせ・利用規約・プライバシーポリシーへのリンク（F9 の FR-021）。
- アプリ内ブラウザ（X・LINE など）で、ログインの画面のボタンを押したときは、ログインを始めず、ボタンの近くに外部のブラウザで開く案内を出す（`role="status"`。`app/components/in-app-browser-notice.tsx`。判定は押したときに利用者エージェントで行う）。
- ログインの画面・問い合わせ・マイページ・名前の編集は、写真の背景の上に半透明の暗い地（`--photo-scrim`）の枠を敷く。写真は画面に固定した層（`app/components/photo-background.tsx`）に敷き、ヘッダーの下にも続く。トップは、写真（CSS の背景 `.bg-photo-top`）をヘッダーの下から最初の画面いっぱいに敷いて下へいくほど暗くする覆いをかけ（スマホは真ん中、768px 以上は上に合わせる。C-058）、その上に見出しと説明、入口のカード2枚（今までのビールと乾杯の写真を CSS の背景に敷き、名前と説明は半透明の暗い地の上。2026-12-15 Nao が関門2で決めた。F9 の T049）。フッターは無い（F9 の FR-021）。写真は AVIF と JPEG、幅 1280 と 2560 を CSS の `image-set()` と画面の幅で選ぶ（`app/app.css`）。
- フラッシュは4種類（success・danger・notice・alert）を、色・印・読み上げの役割で見分けられるようにする。
- **知らせは2つの場所と、欄の下**（F7。`specs/007-error-notices/contracts/screens.md` の 1〜4。S-01・S-02・R-01・R-06・R-09）:
  - **ヘッダーの下**（`app/components/flash-area.tsx` の `FlashArea`）: 画面を移った先の知らせ（Cookie の `flash`）だけ。貼り付かず、閉じるボタンは無く、次の移動で消える。欄の下に出すキー（`FIELD_FLASH_KEYS`。`app/lib/flash.ts`。今は `izakaya_plans_plan_required` だけ）は出さない。
  - **画面の下の帯**（`app/components/action-notice-bar.tsx` の `ActionNoticeBar`。状態は `app/lib/auth/client-flash.tsx` の `ActionNoticeProvider`・`useActionNotice`）: 画面を移らずに出す知らせ（ブラウザ側の知らせすべて。ハート・名前のその場の編集・並べ替え・旅程表の作成・編集〈JavaScript があるときの通信とサーバーの失敗〉・旅程表に追加・店を外す・旅程表の削除〈F14 から成功・失敗・ログイン切れのすべて。追加の成功は「旅程表を見る」のリンク付き〉・地図の読み込みの失敗・現在地・Google ログインの失敗）。おぢのシート（モーダル）の中の「追加」の結果だけは、帯がシートに隠れるので、シートの中の欄の下に同じ見た目で出す（`InlineActionNotice`。F14 の research.md R-08）。下に貼り付き（F9 から `bottom: var(--nav-offset)`。スマホでは下のナビの上。iPhone の下の端の余白はスマホでは `--nav-offset` に入っているので二重に足さず、パソコンの幅では今までどおり足す）、帯の高さ（`ResizeObserver`）を本文の最後の空きと `<html>` の `scroll-padding-bottom` に使い、下の内容とフォーカスを隠さない（F9 から `scroll-padding-bottom` には `calc(<帯の高さ>px + var(--nav-offset))` を書き、消えたら書いた値を外して CSS の値に戻す。F10 からは `+ var(--oji-button-space, 0px)` も足し、帯の高さを `--action-notice-height` にも書く〈おぢのボタンが帯の上へ動く〉）。1つだけ（新しい知らせが置き換える）で、閉じるボタン（44×44）・次の画面を移らない操作の開始・画面の移動で消え、時間では消えない。`role` は文の要素にだけ付け（`danger`・`alert` は `alert`、`success`・`notice` は `status`）、閉じるボタンとログインのリンクは含めない。`role="status"` の文の要素は、知らせが無いときも中身の空のまま置き（場所を取らない）、中身だけを入れ替える（差し込みでは読み上げられないことがあるため）。`role="alert"` の要素は知らせのときだけ置く（F7 の T056）。フォーカスは動かさず、閉じるボタンで閉じたときだけ、帯を出した操作の要素（無ければ `<main>` の見出し）へ戻す。ログインが切れたときだけ、ログインの画面へのリンク（`/login?locale=<言語>&return_to=<今の画面>`）を出す。
  - **欄の下**（`app/components/field-error.tsx` の `FieldError`・`char-counter.tsx` の `CharCounter`）: 入力の誤りは、誤った欄の下だけに理由（印＋文）を出し、フォームの上の知らせは出さない（名前・旅程表の作成と編集・店の追加・問い合わせ）。欄は `aria-invalid` と、`aria-describedby` に「理由の id」「決まりの説明か残りの文字数の id」をこの順で持つ。最初の誤りの欄（`firstInvalidField`。`app/lib/field-errors.ts`）へ、JavaScript があるときは `focus()`、無いときは `autofocus` で移る。欄には、貼り付くヘッダーに隠れないための `scroll-margin-top`。残りの文字数（名前・旅程タイトル 50、説明 500。数え方はサーバーと同じ書記素）は、動き出した後に出し、超えたら印と誤りの色で「◯文字多い」。超えた瞬間だけ見えない `role="status"` で1回読み上げる。サーバーの描画（JavaScript が無いとき）は決まりの説明。送るのは止めない（`maxLength` を付けない）。写真の上の暗い面では、文字の色を面に合わせる（`tone="photo"`）。
  - 色の種類（S-03）: 操作が通らなかった失敗は赤（`danger`）。黄（`alert`）は、失敗ではないが気を付けてほしいこと（非公開の旅程表・ログインが切れた・現在地を取れない〈D-030〉）だけ。並べ替えの「ほかの画面で変わっていた」は青（`notice`）。
  - Cookie の知らせも帯の知らせも、知らせごとに `key` を替えて出し直し、同じ文が続いても読み上げ直す（F3 の R-16）。
- **送信中のボタン**（F7。`specs/007-error-notices/contracts/screens.md` の 4a）: 名前のその場の編集の「更新」と、旅程表の作成・編集の送信のボタンは、送っている間 `disabled` にせず `aria-disabled="true"` にする（見た目と読み上げは「押せない」、フォーカスは押したボタンに残る。送っている間の押しは `onSubmit` で止め、2回目は送らない）。ハートも `aria-disabled`。動き出す前の HTML は変えない。
- **ホーム画面に追加（PWA）**（F21。`specs/021-pwa-install/`。A-006。S-01〜S-04・R-01〜R-06）:
  - manifest は静的なファイル `public/manifest.webmanifest`（Worker を通らない。`public/_headers` のヘッダーが付く）。名前「西成泥酔旅行」、開く画面と範囲は `/`、standalone、色 #07091a、アイコンは `public/icons/` の 192px・512px（any）と 512px（maskable）。iPhone 用は `public/apple-touch-icon.png`（180px。URL は F1 のまま、絵だけ替えた）。作り方は `public/images/README.md`。ファビコンは替えない（S-03）。
  - head（`app/root.tsx`）に、manifest のリンク（`crossorigin="use-credentials"`。Cloudflare Access の後ろの staging でも取れるように）と `apple-mobile-web-app-title`。
  - **service worker は入れない**（S-01）。オフラインの表示と、画面・応答のキャッシュは無い。CSP（7 節）と一覧の HTML をキャッシュしない方針は変えない。
  - 導線（`app/components/install-guide-card.tsx`）は、マイページのサイトの情報へのリンクの上の1行だけ（C-046。トップの入口のカードの下のカードは 2026-12-25 に外した）。どの案内を出すかは `app/lib/pwa/install-guide.ts` の `decideInstallGuide`（ブラウザの中だけ。ホーム画面から開いている・アプリ内ブラウザ・確認を出せないパソコンは出さない）。追加の確認のイベント（`beforeinstallprompt`）は、root が読み込む `app/lib/pwa/install-prompt.ts` が画面が動き出す前から止めて持つ（1回だけ使える。`appinstalled` でカードを消す）。確認を出せないときは、端末ごとの手順を下から出るシート（`ui/sheet.tsx`）で見せる。
- 画面が動き出すと、`<html>` に `data-hydrated` が付く（E2E が、動き出す前のボタンを押さないための印）。
- **居酒屋の画面（F4。`specs/004-izakaya/contracts/screens.md`）**:
  - **店のカード**（`app/components/izakaya-card.tsx`。一覧とマイページで同じもの）: `<article aria-labelledby>`。見出し（`h2`）の中に、自前の店名の詳細へのリンク（`LocaleLink`）。その下に写真の場所、タグ（表示順の `ul`）。ログイン中の一覧だけ、ハートを差し込み口に入れる。マイページのお気に入りも同じカード（現行の「背景に写真を敷き、店名を重ねたカード」はやめた。部品の上に文字を重ねないため。C-003）。
  - **写真の部品**（`app/components/place-photo.tsx`。S-03・S-04）: Google の Places UI Kit の部品（Place Details Compact と詳しい版。pre-GA。1 節）を、**枠が画面に入ったときだけ**（`IntersectionObserver`、手前 200px から）作って入れる。作った部品はタブのメモリ（`app/lib/google/place-element-cache.ts`。30分・60件まで）に持ち、「戻る」などで同じ店の枠がまた描かれたら、作り直さずに付け直す（中が押された部品と失敗した部品は持たない）。自動で動くブラウザ（`app/lib/google/automated-agent.ts`）では Maps JavaScript API を読み込まず、代替の画像にする（どちらも C-057）。課金は要素を作るごとに1件なので、全店で最初に作らない（月の無料枠を超える。費用の要。E2E で、スクロールの前に作る数がスマホ 4・パソコン 12 以下であることを確かめる）。一覧は F8 から段階表示（下の「一覧の段階表示」）なので、最後までスクロールしても作る部品は出しているカードの数まで（最初は10件、1回押すと20件まで。E2E で確かめる）。サーバーの描画では最小 180px の空の枠だけ。部品の種類と子の要素は、画面ごとの組（`variant`。`card` か `detail`。省けば `card`）で決め、組は `app/lib/google/place-elements.ts` に置く（F6。R-04）。**カード**（一覧・マイページのお気に入り・旅程表一覧。マイページの旅程表は #69 で外した。旅程表の詳細の店のカードは F17 から部品を作らない〈差分台帳 C-035。`specs/017-plan-card-plain/`〉）は `gmp-place-details-compact` に、写真・営業中かどうか・帰属。**詳細**（居酒屋の詳細。`app/routes/izakaya.tsx` が `variant="detail"` を渡す）は詳しい版の `gmp-place-details` に、写真・曜日ごとの営業時間・帰属（営業中かどうかの子は入れない。今が営業中かどうかは営業時間の部品が出すものに任せる。S-02 の P2）。**評価・種類・価格帯と、Google の表記の店名（`gmp-place-name`）は、どちらの組にも入れない**（C-003 の (5)）。Compact に置けない子（営業時間）は入れない（単体テストで、種類ごとの許可の一覧と組を照らし合わせる）。部品は詳細へのリンクにせず、写真の拡大（`lightbox-preferred`）も付けず、上に何も重ねない（帰属を隠さない）。詳細へは店名の見出しで移る。明暗は F9 から暗い側に固める（部品の既定は OS の設定に従うため）: 部品を入れる枠の class `.place-photo-frame`（`app/app.css`）に `color-scheme: dark`・部品の CSS の変数（値は `docs/design.md` の 7）・角を置き、帰属の要素に `dark-scheme-color="white"` と `light-scheme-color="white"` を付ける（`place-photo.tsx`）。変えるのは部品が許す変数と帰属の色だけで、子・遅延の読み込み・作る数の上限は変えていない。枠の幅は呼ぶ側の入れ物で決める（カード 180〜300px、詳細 250〜400px）。写真・URL は D1 にもブラウザの保存にも置かない。
  - **代替の画像**: キーが無い・読み込みの失敗・要素の `gmp-error` のときは、同じ枠に、薄い地の上のアイコン（lucide）を置いた画像（`role="img"`、名前は辞書の `izakayas.photo_alt`）。一覧とマイページのカードでは詳細へのリンク、詳細の画面ではリンクにしない。居酒屋のカードと旅程表のカードでは、写真の場所（部品・代替の画像）の上に、押しを受けるだけの透明の覆い（`app/components/card-photo.tsx`。`aria-hidden`、色なし）を重ね、押すとカードの詳細へ移る（Issue #92、C-039）。代替の画像に替わるときは、枠と代替の画像の `key` を分けて、枠ごと作り直し、失敗した部品の要素を写真の場所に残さない（部品は React の外で枠に入れるため、同じ要素のままだと `gmp-error` の後も残る。リンクにしない代替の画像〈居酒屋の詳細と旅程表のカード〉で起きていた。F6 の FR-005）。詳細では、部品が表示できないとき、写真と営業時間が一緒に代替の画像になる（知らせは出さない）。
  - **ハート**（`app/components/favorite-button.tsx`。ログイン中だけ）: `<form method="post">` の中の `<button type="submit" aria-pressed>`。名前は「お気に入り」（入っているかは `aria-pressed` で伝える。D-031）。JavaScript が無くてもフォームの送信で動き（13 節）、あれば `useFetcher` で送って画面を移らない。
  - **地図の欄**（`app/components/izakaya-map.tsx`。C-006）: 「Googleマップを表示」を押して初めて Maps JavaScript API を読み込み、地図を1つだけ作る（閉じても作り直さない）。高さは 500px（スマホは画面の高さの 60% まで）。ピンは、近い10件を出していないときは条件に合う全店（有効な座標のある店。出しているカードの数〈`shown`〉によらない。F8）、近い10件のときはその10件の座標から作り、押すと詳細へ移る（カードに出ていない店のピンも詳細へ移れる）。全店のピンの配列は loader の店の配列が替わったときだけ作り直すので、「次の10件を表示」を押してもピンを立て直さない（開いた地図も開いたまま）。Map ID が無い・読み込みの失敗は、地図の場所を出さない。**地図のスタイル**（F9。FR-018。research.md S-03）: 地図を作るときに `colorScheme: "DARK"`（`google.maps.ColorScheme` の値。型は `app/lib/google/maps-types.ts` の `MapColorScheme`）を渡し、Map ID に付けたダーク用のスタイルで出す。ダーク用のスタイルは Nao が Google Cloud の「地図のスタイル」で作り、今の Map ID（staging と本番）に付ける（Map ID と `MAPS_MAP_ID` の値は替えない。9 節）。`colorScheme` は地図を作るときにだけ効く。`core` のライブラリは読まない（読むのは今の `maps`・`marker`）。読み込む回数と Map loads の数は変わらない。E2E の偽物（`maps-loader.e2e.ts`）は受け取った `colorScheme` を記録する。
  - **一覧の段階表示**（F8。`specs/008-izakaya-list-more/contracts/screens.md`。C-025。S-01・S-03・R-02・R-03）: 近い10件を出していないときは、条件に合う店の表示順の先頭から `min(shown, 全件)` 件をカードにする（サーバーの描画も同じ件数。数の決まりは `app/lib/izakaya-list-more.ts` の `listMoreState`）。カードの並びの直後に `app/components/izakaya-list-more.tsx` が、上から件数の文（`<p role="status">`。「{全件}件中{出している数}件を表示」。条件に合う店が10件を超えるときだけ出し、全部を出した後も残す）と、ボタン（残りがあるときだけ。残りが10件以上なら「次の10件を表示」、10件未満なら「残りの{n}件を表示」。辞書の `izakayas.index.show_more`・`show_remaining`・`shown_count`）を置く。10件以下と0件の一覧は、どちらも出さない。ボタンは見た目が outline のボタンで、中身は React Router の `<Link>` でないふつうの `<a>`（`href` は今の URL の `shown` だけを置き換え、`#izakaya-<足す最初の店の番号>` を付けたもの。`izakayasMoreHref`）。一覧のカードだけ `<article id="izakaya-<番号>">` と、貼り付くヘッダーに隠れないための `scroll-margin-top` を持つ（マイページのカードには付けない）。押したとき（JavaScript あり）の移り方は 3 節。カードの `key` は店の番号で、先頭からの切り出しなので、押しても前のカードと写真の部品は同じ要素のまま残り（作り直さない。写真の件数を数え直さない）、ハートの最後の結果も残る（loader の店の配列が替わらないため）。押した後は、足した最初の店のカードの見出しのリンクにフォーカスを移す（最後の押下でボタンが消えても、フォーカスが `body` に落ちない）。素早く2回押したとき（描画の前の2回目）は、1回目に頼んだ件数から10件を足す。近い10件を出しているときは、ボタンと件数の文を出さない（近い10件は `shown` によらず条件に合う全店から選ぶ）。
  - **タグの見出し**（C-054。`app/lib/tag-categories.ts`）: 「タグ」の欄の中で、タグを `tags.category` の見出しごとにまとめる（`groupTagsByCategory`。見出しは決まった順で「その他」が最後、タグの無い見出しは出さない、どのタグにも見出しが無ければ1つの並び）。今あるタグの見出しは、名前で入れる1文（`TAG_CATEGORY_SEED_SQL`。見出しが空の行だけを書く）を、マイグレーション 0006 と取り込み（`scripts/migrate/lib/import-sql.ts`。移行データか tags.csv のタグを入れた後）で流して入れる。本番（P7）はマイグレーションを当ててからタグを取り込むので、取り込みの側が要る。2つの文が同じことは `test/node/tag-categories-migration.test.ts` が確かめる。
  - **開閉の欄**: 店名検索とタグの欄は、ブラウザ標準の `<details>`（React で `open` を指定しない。JavaScript が無くても開閉でき、一覧の中の移動で開いたまま。Q-002）。地図と近い10件のボタンは、画面が動き出すまで `disabled`。
  - **ブラウザ側の知らせに足したもの**（F4。F7 から画面の下の帯に出す）: 現在地が使えない（`geolocation_unsupported`）、取れなかった（`geolocation_failed`。どちらも `alert`。D-030）、解除しようとしたお気に入りが無い（`favorites_not_found`。F7 から `danger`）。F7 で、地図の読み込みの失敗（`map_load_failure`。読み直しのボタンは付けない）と、ハートの通信・サーバーの失敗・ログインが切れたを足した。
- **居酒屋の詳細（F23。`specs/023-izakaya-reviews/contracts/screens.md`。C-043・A-008。research.md R-01〜R-03・R-09・R-15・S-01〜S-04）**:
  - 並びは、店名（h1）とタグ → 丸いボタンの列（`DetailActions`）→ 写真の部品 → 紹介文（あれば）→ クチコミの節（`ReviewSection`）。F15 の「旅程表に追加」の枠と、「行き方を調べる」「YouTubeで検索」の行（`ExternalRow`）はやめた。
  - 丸いボタンの列: `role="group"`（名前「この店の操作」）の等しい幅の格子に、ログイン中は「旅程表追加」「経路検索」「動画検索」「クチコミ X」、ログインしていないときは後ろの3つ。「経路検索」「動画検索」は新しいタブのリンク（行き先は今の `izakayaLinks`。見えない文字「（新しいタブで開きます）」）。「クチコミ X」は `#reviews` へのリンクで、動き出した後は URL に `#` を足さずに節の見出しを画面に入れてフォーカスを移す。
  - 2つのシート（`ui/sheet.tsx`。高さは中身に合わせる `h-auto max-h-[75svh]`）: 「旅程表追加」のシート（中身は `DetailAddToPlanForm`。開け閉めと送信の状態は `DetailActions` が持つ）と、節の「書く」のシート（`ReviewForm`。書きかけ〈本文・名前の出し方・`request_id`〉と送信の状態は `ReviewSection` が持つ）。状態をシートの外に持つのは、Radix がシートを閉じると中身を外すため（送っている途中で閉じても送信は続き、結果は帯に出る。開き直すと書きかけが戻る）。開くボタンは動き出した後は `SheetTrigger asChild`（閉じたら開いたボタンへフォーカスが戻る）。成功はシートを閉じ、閉じ終えてから（`onCloseAutoFocus` の後）画面の下の帯に出す（閉じる動きの間はシートの外が `aria-hidden` のため）。失敗はシートを開いたまま、送るボタンの上に帯と同じ見た目（`InlineActionNotice`）で出し、入れた値を残す（S-04）。
  - **JavaScript が無いとき（動き出す前を含む）は、「旅程表追加」と「書く」を押せない**（`disabled` の `<button>`。S-01 の B。C-037 の JavaScript が無いときの詳細からの追加はやめた）。JavaScript が無いときだけのフォームの枠は作らない。読むのは JavaScript が無くてもでき、クチコミは 50 件まで全部見える。
  - クチコミの節: 見出し（h2「クチコミ」と件数。`id="reviews"`・`tabIndex=-1`）。新しい順に、最初 5 件、「もっと見る」（要求を出さない）で 10 件ずつ、50 件まで（S-02）。サーバーは 50 件までを全部描き、6 件目より後と「新しい50件を表示しています」に、JavaScript があるときだけ隠す class（`scripting-hidden`。display は `app/app.css` の `@media (scripting: enabled)`）を付ける。動き出した後は状態の件数だけを描き、足した最初のクチコミへフォーカスを移す。ログインしていない人には「ログインするとクチコミを書けます」とログインへのリンク（戻り先は同じ店の詳細）。
  - クチコミの1件（`ReviewItem`。`<article>`）: 名前（匿名は「匿名」）・日付（`<time>`）・本文（文字のまま。`white-space: pre-line`。リンクにも HTML にもしない）。本人のクチコミだけ「自分」の印と「…」（F22 の旅程表のカードと同じ `<details>`）の中の「削除」（`DeleteButton` の操作 `review_destroy`。画面の中の確認。動き出すまで押せない。C-022）。消えた後のフォーカスは節の見出し。
- **居酒屋のチェックインと来店回数（F24。`specs/024-izakaya-checkins/contracts/screens.md`。A-012。research.md R-01・R-02・R-10・R-11、S-01〜S-03 の A）**:
  - 詳細の並びは、店名（h1）とタグ → **チェックインのボタン**（`CheckinButton`。幅いっぱい・高さ 48px のシアンのボタン）→ 丸いボタンの列 → 写真の部品 → 紹介文 → クチコミの節。ボタンのすぐ下に、1回以上のときだけ「来店 n回・最終来店 M月D日」。
  - ログインしていない人は、押すと下から出るシート「ログインが必要です」（`ui/sheet.tsx`。説明・「ログイン画面に進む」〈ログインの画面へのリンク。戻り先は同じ詳細〉・「閉じる」と ×）を開く。すぐにはログインの画面へ移らない（2026-12-25 Nao。A-012）。動き出す前はログインの画面へのリンク。ログイン中でも、動き出す前と座標の無い店（添え書きを `aria-describedby` で結ぶ）は押せない。今日（朝5時区切り）もう済みの店は「今日はチェックイン済み」で押せない（S-01 の A。`aria-disabled` にして押した後もフォーカスを残す）。
  - 押すと、現在地を1回だけ取り（高い精度・前の値を使わない・置き場に入れない）、ブラウザの中で店の座標までの距離を計り、100m 以内なら店の番号だけを送る。位置情報の失敗（断られた・取れない〈時間切れを含む〉・使えないブラウザの3つの文。S-02 の A）と遠いとき（10m 単位で切り上げた距離）は、送らずに画面の下の帯で知らせる。取った現在地は近い10件・地図・おぢの距離には使わない。
  - 店のカード（一覧〈近い10件を含む〉とマイページのお気に入り）は、1回以上のときだけタグの行の終わりに「来店 n回」（アイコンとシアンの小さな文字。札の形にしない）。旅程表とおぢのシートのカードには出さない。
  - ログインの画面の紹介は5枚（4枚目がチェックイン）。


## 6. 多言語化（i18n）

- 表示言語は、要求の URL の `?locale=` だけで決める。小文字の `ja`・`en` だけが有効で、ほか（無し・空・大文字・未知）は日本語。重複は最後の値。
- サイト内のリンクは `LocaleLink` で作り、いつも `?locale=<表示言語>` を付ける。言語の切り替えは `locale` だけを置き換え、ほかのクエリと `#` を残す（`#` はサーバーに届かないので、ブラウザで動き出した後に付ける）。
- 訳語は自前の型付き辞書（`app/i18n/`）。`ja.ts` が正、`en.ts` は `satisfies Messages` で、キーの欠けは型エラー。画面では `useT()` で `t.header.login` のように読む。キーは現行の訳語のキーを引き継ぐ。
- 文言に値を差し込む必要が出たら、辞書の値に関数を許す（F3 以降で決める）。
- 日本語だけのもの: 規約・プライバシーポリシーの本文（`app/content/`）。英語の画面では本文を囲む要素に `lang="ja"` を付ける（逆に、日本語の画面の英語だけの文言には `lang="en"`）。店名・タグ・紹介文などのデータの扱いは Q-006 の決定に従う（F4・F5）。
- **居酒屋のデータ（F4。Q-006・R-11）**: 店名・タグ名・紹介文は、英語の画面でも日本語のまま、その要素に `lang="ja"` を付ける（日本語の画面では付けない。`<html lang="ja">` のため）。地図のピンの `title` も自前の店名のまま。リンクは `LocaleLink`、フォームには `locale` の隠し欄、転送の URL には `?locale=` を付けて、言語を保つ。
- **クチコミ（F23。research.md R-10）**: 本文と名前は書いた人の言葉のまま、`lang` を付けない（英語の画面でも）。日付は `formatReviewDate`（日本語「2026年12月22日」、英語 "Dec 22, 2026"。日本時間の日の文字から作り、時刻を使わないので、サーバーとブラウザで同じ文字になる）。「匿名」「自分」とボタンの名前は辞書の文言。
- **Maps を読み込んだページの言語の切り替えは、読み込み直す**（F4。R-07）。Maps JavaScript API は、読み込んだ後に表示の言語を変えられないため。`LocaleSwitcher` は、押した時点で `window.google?.maps` があれば、サイト内の移動でなく `window.location.assign` で読み込み直す（修飾キー・中ボタンはブラウザに任せる）。写真の部品と地図の文言も新しい言語になる。読み込み直すので、開いていた欄は閉じ、近い10件はふつうの一覧に戻る（条件の URL は残る）。Maps を読み込んでいないページ（キーの無い環境など）は、サイト内の移動のまま。
- 辞書のキーは、すべて画面のコードで使われていること（使わない訳語を置かない）をテストで確かめる（`test/i18n.test.ts`）。キーを文字列で引く `flash.types.*`・`flash.messages.*`・`field_errors.*` は、この確かめから外し（`LOOKED_UP_BY_KEY`）、機能の終わりにキーごとに `grep` で使う所を見る（F7 の T051）。
- **キーの名前の付け方**（F7。`specs/007-error-notices/data-model.md` の 5）: 知らせの文は `flash.messages.<名前>`（Cookie の知らせと帯の知らせで同じキーを使う。F7 で足した帯の文は `action_network_failure`・`action_server_failure`・`session_expired`・`plans_reorder_conflict`・`map_load_failure`。通信とサーバーの文は操作ごとに分けない）。欄の下の理由は `field_errors.<フォーム>_<理由>`（例 `plan_name_too_long`。名前は `name_*`、問い合わせは `contact_*`。`fieldErrorKey` が返し、`{max}` を `fillMessage` で埋める）。残りの文字数は `char_count.*`（`remaining`・`over`・`limit_reached`）、帯の閉じるボタンとログインのリンクは `action_notice.*`、通信の失敗のエラーページは `errors.network_error.*`。欄の理由と残りの文字数は `errors` の下に置かない（`errors` はエラーページの文の場所）。

## 7. セキュリティ

### 応答のヘッダー

| ヘッダー | 値 | 範囲 |
| --- | --- | --- |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` | Worker の応答（コード）と静的ファイル（`public/_headers`） |
| `X-Frame-Options` | `SAMEORIGIN` | 同上 |
| `X-Content-Type-Options` | `nosniff` | 同上 |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | 同上 |
| `Permissions-Policy` | `geolocation=(self), camera=(), microphone=(), payment=(), usb=()` | 同上（差分台帳 A-003） |
| `Content-Security-Policy` | 下の「CSP」。要求ごとの nonce が入る | HTML の画面（React Router の描画。404・500 のエラーページを含む）だけ。e2e・staging・production（手元は付けない）。A-003 |
| `X-Robots-Tag` | `noindex, nofollow` | staging の Worker の応答だけ |

- 301・308 の転送と、F3 の 403、入口の口（`/auth/session`・`/logout`）の応答、F4 の入口の 0 番の 302（`lat`・`lng` を外す転送）にも付ける。
- `/__/auth/*` の中継の応答（F3）は、中継先のセキュリティヘッダーを上書きしない（憲法 III。入口の 6 を通さない）。中継先に無いものだけを足す: `Strict-Transport-Security`・`X-Frame-Options: SAMEORIGIN`・`X-Content-Type-Options: nosniff`、staging は `X-Robots-Tag`。`Referrer-Policy` は自サイトのふだんの値でなく `no-referrer`（憲法 v1.0.3。中継の画面から戻った画面の `document.referrer` に、Google の認可の値を含む URL が入り、GA に送られるのを防ぐため。R-18）。中継の応答はいつも `Cache-Control: no-store` で、中継先の `Set-Cookie` は返さない。中継が自分で作る応答（405・502）は、自サイトのセキュリティヘッダーを付ける。
- 設定が無い環境（Firebase の3つがそろわない。手元・secret を入れる前の staging）では、`/__/auth/*` は F1 と同じ 404（ヘッダーつき）。
- 中継の応答には、CSP と `Permissions-Policy` を足さない（Firebase のページが壊れないように）。

### CSP（差分台帳 A-003。Issue #38）

- **付ける場所**: `app/entry.server.tsx` が要求ごとに nonce（16 バイトの乱数の base64）を作り、`Content-Security-Policy` を付ける（HEAD も同じ）。値は `workers/security-headers.ts` の `buildContentSecurityPolicy`。`.data`・入口の口・403・転送・静的ファイルには付けない（HTML ではない）。手元（`APP_ENV=local`、`pnpm dev`）は Vite の HMR があるので付けない。
- **nonce の受け渡し**: `<ServerRouter nonce>`（React Router 8.5.3 が `Links`・`Scripts`〈modulepreload を含む〉・`ScrollRestoration`・エラー境界に付ける）、`renderToReadableStream({ nonce })`（流し込みのスクリプト）、`NonceProvider`（`app/lib/csp-nonce.tsx`。root のフォントのスクリプトと gtag の2つのスクリプト）。ブラウザは nonce の属性を読ませないので、自前の `<script>` には `suppressHydrationWarning` を付ける。
- **方針**: 強制（Report-Only を挟まない）。違反の報告の口は作らない（ブラウザのコンソールと E2E で見る）。そのため、本番の GA が止まっても気づきにくい（マージの後に本番で確かめる。`docs/staging-checks.md`）。
- **指令**:

| 指令 | 値 | 理由 |
| --- | --- | --- |
| `default-src` | `'self'` | |
| `script-src` | `'nonce-…' 'strict-dynamic' https: 'unsafe-eval' blob:` | nonce の付いたスクリプトが足すもの（Maps JS・gtag.js・Firebase の SDK・`import()`）も通る。`https:` は古いブラウザ向けの予備。`'unsafe-eval'` と `blob:` は Maps JS の CSP のガイドどおり |
| `style-src` | `'self' 'unsafe-inline' https://fonts.googleapis.com` | style 属性（React の `style`、Maps・UI Kit が足すもの）があるため |
| `font-src` | `'self' https://fonts.gstatic.com` | Google Fonts |
| `img-src` | `'self' data:` と Maps（`*.googleapis.com`・`*.gstatic.com`・`*.google.com`・`*.googleusercontent.com`）と GA4（`www.googletagmanager.com`・`*.google-analytics.com`） | |
| `connect-src` | `'self' data: blob:` と Maps（`*.googleapis.com`・`*.google.com`・`*.gstatic.com`）と GA4（`www.googletagmanager.com`・`*.google-analytics.com`・`*.analytics.google.com`） | Firebase の認証の API（identitytoolkit・securetoken など）も `*.googleapis.com` に入る |
| `frame-src` | `'self' https://*.google.com https://www.googletagmanager.com` | ログインの iframe（`/__/auth/iframe`）は自サイト |
| `worker-src` | `blob:` | Maps JS |
| `object-src` / `base-uri` | `'none'` | |
| `form-action` | `'self' https://docs.google.com` | 問い合わせフォームの送り先 |
| `frame-ancestors` | `'self'` | `X-Frame-Options: SAMEORIGIN` と同じ意味 |

- **F10 で CSP は変えていない**（FR-027）。Gemini はサーバー（Worker）からだけ呼び、ブラウザは自サイトの相談の口（`/oji/*`。`connect-src 'self'`）にだけ送る。おぢの絵は自サイトの静的ファイル（`public/images/oji.png`。`img-src 'self'`）。`test/csp-entry.test.tsx`・`test/security-headers.test.ts` は直さずに通り、シートを使う E2E でも違反の報告は0件（`e2e/fixtures.ts`）。F11 でも CSP は変えていない（足した2つの口も `/oji/*` で、`connect-src 'self'` の中）。
- GA4 の広告の機能（Google シグナルなど）の通信先（`*.g.doubleclick.net`、`google.co.jp` などの国別のドメイン、`pagead2.googlesyndication.com`）は入れていない。使うなら足す（Nao が決める）。
- **テスト**: 単体（`test/security-headers.test.ts`・`test/csp-entry.test.tsx`・`test/handler.test.ts`）。E2E は、すべてのテストで `securitypolicyviolation` を集めて0件を確かめ（`e2e/fixtures.ts`）、`e2e/headers.spec.ts` で値と nonce、`e2e/csp.spec.ts` で入り込んだ HTML のスクリプト（`onerror` などの属性と、HTML として読み込まれた nonce の無い `<script>`）が止まることを確かめる。`'strict-dynamic'` は、DOM の関数（`createElement` など）で足したスクリプトは通す（Maps JS・gtag.js のため。CSP の仕様どおり）ので、E2E もそれを止まる例にしない。E2E は Maps・Firebase が偽物で、外への通信も止めるので、本物の Google の通信先は staging（Maps・ログイン）と本番（GA）で確かめる。

### Cookie

| 名前 | 用途 | 属性 | 機能 |
| --- | --- | --- | --- |
| `flash` | 操作の結果の知らせ（種類と文言のキーだけ） | `Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60` | F1 |
| `__Host-session` | ログインのセッション（セッション ID は43文字の乱数。D1 には SHA-256 のハッシュだけ） | `Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`（30 日。最後に使ってから。期限が今 + 29 日より前なら付け直して延ばす〈1日に1回まで〉。C-009。13 節）。ログアウトと、無効なセッションを読んだときは `Max-Age=0` で消す | F3 |
| `_ga` など | 計測（本番だけ。GA が作る） | GA の既定 | F1 |

- Cookie ではないブラウザの保存（F3）: `sessionStorage` の `login.pending`（戻り先と始めた時刻。Google から戻ったかの判定にだけ使い、10 分を過ぎたら無視して消す）と、Firebase の SDK の保存（タブのセッションだけ。ログインの直後に `signOut` で消す）。セッションは自前の Cookie だけが持つ。同じ名前の `Set-Cookie` は重ねない（root の middleware のセッションとフラッシュは、応答が既に持っていれば足さない。後ろの値が勝つため。R-04）。

### CSRF（F3 で作って確かめた。`workers/csrf.ts`）

- 状態を変える要求（GET・HEAD 以外のすべて。存在しない URL・`.data`・`/auth/session`・`/logout`・`/profile` を含む）は、Worker の入口の 3 で、`Origin` がある要求は要求の URL のオリジンと同じであること（`null`・URL でないものは拒む）、`Origin` が無い要求は `Sec-Fetch-Site: same-origin` であることを確かめる。どちらでもなければ 403（`text/plain` の素の文字 `Forbidden`。セキュリティヘッダーつき）。ルートの有無を見る前に確かめるので、ルートの無い URL への POST も 403（現行は 404）。D1 にも React Router にも届かない。
- 現行は 422 のエラーページ。素の文字の 403 は C-013 の例外（S-02）。ブラウザでない道具（`curl`・Playwright の `request`）は `Origin` も `Sec-Fetch-Site` も付けないので、GET・HEAD 以外は 403 になる。テストで送るときは `Origin` にサイトのオリジンを付ける。
- セッションの Cookie の SameSite=Lax と合わせて二重に守る。セッションを作る口（`POST /auth/session`）は、さらに JSON だけを受け（`Content-Type` が違えば 415。本文は 8,192 バイトまで、超えれば 413）、ログインから5分以内の ID トークンだけを受ける（13 節。技術検証 d）。
- 状態を変える操作は GET で作らない。`/logout` は POST・DELETE だけ（GET は 404）。

### 未ログインの要求の確かめの順（F7。`specs/007-error-notices/contracts/http.md` の 2・5、research.md R-04・R-05）

- お気に入り（`POST /favorites`・`POST|DELETE /favorites/:id`）と名前の更新（`/profile`）は、**本文を読んでからログインを確かめる**（方法 → 本文〈上限は今のまま。お気に入り 1,024・名前 8,192 バイト〉→ ログイン → 番号 → 書く）。本文の `inline=1`（JavaScript があるときの画面を移らない送信）を見て、未ログインを 302 でなく 401 の JSON（お気に入りは `{ favoriteId: null, error: "unauthenticated" }`、名前は `{ error: "unauthenticated" }`。名前の行が無い `!updated` も同じ）で返すため。読んだ値は `inline` だけを使い、ほかは捨てる。CSRF の確かめは入口で先に済んでいる。お気に入りの 401 は番号の確かめより前なので、番号の形や店があるかで応答が変わらない。本文が上限を超える未ログインは、`inline` を読まずに 302（`Content-Length` で超えるときは本文を読まない）。
- `inline` でない未ログインと、ほかの要ログインの経路は、今どおり 302 で `/login`（13 節）。並べ替えは F5 から 401。
- クチコミの書く口（`POST /izakaya_reviews`）と消す口（`DELETE /izakaya_reviews/:id`）（F23。`specs/023-izakaya-reviews/contracts/http.md` の 0〜2）も、**本文を読んでからログインを確かめる**（方法 → 本文〈書く 32,768・消す 1,024 バイトまで。決めた名前だけ〉→ `inline=1` が無ければ 400 → ログイン → 番号など）。`inline` の無い要求は、未ログインでも 400 で、ログインの画面へは移さない（JavaScript 無しの書き込みの口は作らない）。未ログインはどちらも 401 の値 `{ ok: false, error: "unauthenticated" }` だけ（302 は使わない）。書いた人・消す人はセッションのユーザーだけで決め、本文・クエリのユーザーの値は読まない。
- チェックインの口（`POST /izakaya_checkins`。F24。`specs/024-izakaya-checkins/contracts/http.md` の 1）も、**本文を読んでからログインを確かめる**（方法 → 本文〈1,024 バイトまで。`izakaya_id` と `inline` だけ〉→ `inline=1` が無ければ 400 → ログイン → 番号）。未ログインは 401 の値だけ（302 は使わない）。行の持ち主はセッションのユーザーだけで決め、本文・クエリのユーザーの値・座標・日付は読まない。

### 秘密情報

- サーバーだけが使う秘密は、Workers の secret（手元は git が無視する `.dev.vars`）か GitHub の environment の secret に置く。`VITE_` で始まる変数とリポジトリに入れない。
- 秘密ではない設定は `wrangler.jsonc` の `vars`（9 節）。Firebase の Web 設定は秘密ではなく、`vars` に置く。
- ブラウザ用の Maps API キーは、ブラウザに渡るので秘密ではないが、リポジトリに書かず Workers の secret（`MAPS_BROWSER_KEY`）に置き、サーバーが HTML に入れる（2026-12-05 の決定。セキュリティレビューの勧め。`VITE_` で始まる変数は使わない）。リファラーと API の種類の制限で守る。費用の守りは、日次クォータと予算のアラート（2026-12-05 の決定。`docs/STATUS.md` の決定の記録と T11。2026-11-14 の「日次の上限は設けない」を改めたもの）: 日次クォータは、Google Cloud のコンソールで、Maps JavaScript API の地図の読み込みと Places UI Kit にだけ付け、サーバー用の Places API (New) には付けない。値は Nao が決めて設定する（T11。2026-12-12 に設定済み。値は差分台帳の C-003）。予算のアラートは必須（金額は Nao が決める。通知するだけで課金を止めないので、日次クォータと組み合わせる）。日次クォータに達したときは、写真の部品が表示されず、代替の画像に替わる見込み（費用の見積もりの 5 章の想定。部品が表示できないときの作りは 5 節）で、ページは止めない（憲法 IV）。写真の部品は画面に入ったカードごとに1件と数えるので、一覧を全店1ページのまま最後までスクロールすると1回で全店分（staging で 155 件）になり、日次クォータにすぐ届く。F8 で一覧を段階表示にし、最後までスクロールしても出しているカードの数（最初は10件、押すごとに +10）までにした（5 節。C-025。費用の見積もりは `docs/poc/2026-11-14-cost-estimate.md` と F4 の R-18・F8 の R-09）。制限の中身は、HTTP リファラーを staging と本番のホストだけに、API を Maps JavaScript API と Places UI Kit だけに（Google Cloud のコンソールで Nao が付ける。`specs/004-izakaya/quickstart.md` の 7）。Maps の設定を読むのは `app/lib/google/maps-config.server.ts` の1か所で、一覧・詳細・マイページの loader だけがブラウザに渡す（root の loader には入れない）。キーが無い環境では、写真の部品が代替の画像になり、地図の場所が出ないだけで、ページは動く。Map ID（`MAPS_MAP_ID`）は秘密ではなく、`vars` に置く（9 節）。
- **Gemini の API キー**（F10。`specs/010-oji-consult/research.md` の S-07、FR-016）は、Workers の secret `GEMINI_API_KEY`（手元は `.dev.vars`。無くてよい）。サーバーだけが使い、ブラウザには渡さない（Maps・Firebase のキーと違い、ブラウザにも HTML にも出さない）。呼び出しは `app/lib/oji/gemini-client.server.ts` の1か所で、ヘッダーは `content-type` と `x-goog-api-key` の2つだけ（Cookie や認証の値を付けない）。Gemini に送るのは、おぢの質問と選択肢・選んだ答え・言語・店の情報（番号・店名・80 字で切った紹介文・タグ）だけで、ユーザーの番号・名前・メール・Google の ID・セッション・位置は送らない（要求の材料の型 `OjiPromptInput` が持てない。R-04）。F11 で足したのは、サーバーが選んだ名前と文だけ（時の情報の言葉〈「平日・夜・冬」など。日付と時刻は送らない〉・その問の題材と関わるタグの名前・選択肢の数・口調のつまみ・近況のお題・おまかせを選んだ答えの印・おすすめの種類）と、同じ人・同じ言語の前回の相談で聞いた質問の文（資料の欄に入れ、指示として扱わせない。相談の番号と日時は送らない。`specs/011-oji-variety/contracts/gemini.md` の 2）。考える量は `low`、出力の上限は質問 2,048・おすすめ 3,072 トークン、打ち切りは 8 秒のまま。2026-12-27 からは、3問の答えから選ぶおすすめと「ほかの店も」だけ `medium`・8,192 トークン・13 秒〈差分台帳 A-005〉（F11 の S-06）。費用の守りは、Google AI Studio の月の支払いの上限（5ドル。Nao が設定）と、回数の上限（1人1日10回〈F11。FR-021a〉・サイト全体1日500回。きまぐれと「ほかの店も」は数えず、「ほかの店も」は1相談2回まで）。キーが無い環境では呼ばずに「おぢは休み」になる。ビルドの出力の検査が、ブラウザ向けの出力に Gemini の宛先とキーの名前が無いことを確かめる（11 節）。
- Firebase の Web API キーも同じ扱い（F3。S-03）。ブラウザの SDK に渡るので秘密ではないが、リポジトリに書かず Workers の secret（`FIREBASE_API_KEY`。手元は `.dev.vars`）に置き、root の loader がログインしていない訪問者にだけ返す。`VITE_` で始まる変数は使わない。Google Cloud のコンソールで、このキーに次の制限を付ける（憲法 III）: アプリケーションの制限は HTTP リファラー（その環境のホストだけ）、API の制限は Identity Toolkit API と Token Service API。staging は secret を入れるときに Nao が確かめ（`specs/003-auth-mypage/quickstart.md` の 6）、本番は本番用の Firebase のプロジェクトを作るとき（T26）に付ける。Firebase のプロジェクトの ID と authDomain も秘密ではなく、`vars` に置く（9 節）。authDomain はサーバー（中継先）だけが使い、ブラウザの SDK には自サイトのホストを渡す。

## 8. ログ（Workers Logs）

- Cloudflare の自動の要求のログ（invocation logs）は切る（`observability.logs.invocation_logs: false`。すべての環境）。要求の URL とヘッダー（Cookie を含みうる）が残るため。
- **ただし、`console.log` で出した行にも、Cloudflare が付加情報（`$workers.event.request` の `url`・`search`）として要求の URL をクエリごと付ける**（2026-12-05 に staging で確かめた。`docs/staging-checks.md` の F1）。そのため、ログに残してはいけない値（下の「出さないもの」）は、URL（パスとクエリ）に載せない。差分台帳 C-015（F4）は「座標を URL に載せない」方式にした（近い10件の現在地はブラウザの中だけで使い、サーバーに送らない。URL にもログにも D1 にも届かない）。現行の形の URL（`/izakayas?lat=…&lng=…`）が届いたときだけは、入口の 0 番（3 節）が2つを外した URL へ 302 で移し、**要求のログの行も失敗のログも出さない**（ログの行を出さなければ、Workers Logs に URL が残らない見込み。マージの後に staging で確かめる。`specs/004-izakaya/quickstart.md` の 7）。移った先の要求には、ふつうにログの行が出るが、座標は無い。一覧の店名の語とタグ（クエリ）は、出してよい値（憲法 III の禁止に当たらない）なので、URL に残ってよい。行を出さない要求（`/__/auth/*` の中継）は、URL も残らない見込み（マージの後に staging で確かめる。`specs/003-auth-mypage/quickstart.md` の 6）。中継は `console` を一切呼ばず、例外の中身も持ち回らない（クエリに Google の認可の値が入るため）。
- Worker が要求ごとに1行の JSON を出す。項目は `type`（`request`）、`method`、`path`（クエリを除く）、`locale`、`status`、`ms`（壁時計。CPU 時間ではない。Workers の時計は I/O の間しか進まないので、I/O の無い要求では 0 になる）、`colo`、`country` だけ。
- サーバーの失敗は `type: "error"` の行で、`path`・`status` と、エラーの名前・メッセージ・スタック（`?` から後ろは `?…` に伏せる）を出す。React Router の 4xx（405 など）、入口の CSRF の 403、ID トークンの確かめの失敗（401・503）、本文の形の誤り（400・413・415）は、サーバーの失敗ではないので失敗のログを出さない（状態コードは要求のログに残る）。React Router の内部のエラーで 5xx のものは、メッセージに URL のクエリが入るので `status` だけ。出すのは `app/entry.server.tsx` の `handleError`・`onError` と Worker の入口。React Router の既定の `console.error` は使わない。
- **D1 の失敗**（`/auth/session` の 500、ログアウトの失敗、セッションの読み取りの失敗）では、D1 のエラーの文が値（Google アカウントの ID など）を含みうるので、`type`・`path`・`status`・`name` だけの行を出す（`buildDetaillessErrorLog`。`message` と `stack` は出さない）。セッションの読み取りの失敗は、画面を失敗にせず、ログインしていない扱いで返す（`status` は「サーバーの失敗」の分類で、応答の状態コードではない）。
- 出さないもの（憲法 III）: クエリ、ヘッダー、本文、IP アドレス、メールアドレス、Google アカウントの ID、利用者の緯度経度、セッション ID、Cookie、ID トークン、`/__/auth/*` の URL。項目を足すときは、この節を直し、禁止に当たらないことを plan で確かめる。
- F4 で足したログの項目は無い。お気に入りの登録・解除はログの行を足さない。F4 の経路（一覧・詳細・お気に入り・マイページ）は D1 の失敗を捕まえず、F3 の名前の更新と同じく、React Router の `handleError`（`app/entry.server.tsx`）が出す `type: "error"` の行（名前・メッセージ・スタック）になる。F4 の文は値をすべて `bind` で渡し、文に埋め込まないので、禁止の値はエラーの文に入らない（上の「D1 の失敗」の、メッセージを出さない行は、セッションと入口の口だけ。2026-12-07、T061 のレビューで、ここの書き方を実装に合わせて直した）。現在地の座標は、サーバーに届かないので、どのログにも出ない。
- F5 も、ログの項目を足さない。旅程表の作成・更新・削除・店の追加・店を外すの D1 の失敗は、捕まえずに投げ、F4 と同じく `handleError` の `type: "error"` の行（500 のエラーページ）になる。文は値をすべて `bind` で渡す。**並べ替え（`PATCH /izakaya_plans/:id/reorder`）だけは、action が D1 の失敗を捕まえ**（画面の中の fetcher の要求で、500 の JSON を返すため）、`buildDetaillessErrorLog` の `type`・`path`・`status`・`name` だけの1行を出す（D1 のエラーの文・旅程表名・並べ替えの本文・クエリは出さない）。旅程表名・説明・X の投稿の本文は、どのログにも出さない。
- F23 も、ログの項目を足さない。クチコミの本文・表示名・クチコミの番号・`request_id` は、どのログにも出さない（要求の1行の `path` には `/izakaya_reviews/<番号>` が残るが、番号は書いた人を示さない値で、消す口は本人のクチコミの番号だけを受ける）。書く・消すの D1 の失敗は、捕まえずに投げ、F5 と同じく `handleError` の `type: "error"` の行になる（値は `bind` で渡すので、エラーの文に本文は入らない）。
- F24 も、ログの項目を足さない。チェックインの店の番号・ユーザーの番号・日付と、現在地の座標は、どのログにも出さない（店の番号は本文で受けるので、要求の1行の `path` は `/izakaya_checkins` だけ。座標はサーバーに届かない）。書く文の D1 の失敗は、捕まえずに投げ、`handleError` の `type: "error"` の行になる（値は `bind` で渡すので、エラーの文に番号・日付は入らない）。
- ログインとログアウトは、`type: "auth"` の1行（`app/lib/auth/auth-log.server.ts`）。項目は `event`（`login`・`login_failed`・`logout`）と、`newUser`・`reason`（ID トークンの確かめの失敗のコード、`keys_unavailable`、`no_name`）・`via`（`firebase` か `e2e`）・`hadSession` のうち、その `event` のものだけ。ユーザーやセッションの番号・名前は出さない（項目は1つずつ写す）。`/auth/session` の 500 では `auth` の行を出さず、上の `type: "error"` の行だけ。
- **西成おぢに相談**（F10。`app/lib/oji/oji-log.server.ts`。research.md R-10）は、相談の口ごとに `type: "oji"` の1行を、要求の1行に加えて出す。項目は `step`（`start`・`answer`、F11 から `pick`〈きまぐれ〉・`others`〈ほかの店も〉、F25 から `ask`〈自由に聞く〉）・`result`（`ok`・`limited`・`invalid`・`rejected`・`conflict`・`not_found`・`resting`・`no_izakayas`・`timeout`・`failed`・`server`、F11 から `none`〈0 店〉・`exhausted`〈残りの店が無い〉、F25 から `expired`〈1時間を過ぎた〉）・`geminiStatus`（Gemini の応答の状態の番号。呼ばなかった・応答が無かったときは無し）・`ms`（Gemini を待つ時間を含む壁時計）・`inputTokens`・`outputTokens`、`ask` のときだけその後に `maps`（Google マップを調べたか）・`mapsStatus`（その応答の状態の番号）・`sources`（出典の数）・`fallback`（調べた文章が失敗で、サイトだけの答えにしたか）・`otherPlace`（出典が聞かれた店と違い、使わなかったとき。true のときだけ）だけ（項目を1つずつ写す。質問・答え・出典の URL は出さない）。ユーザーの番号・相談の番号・本文・質問・選択肢・理由・Gemini の応答の中身は出さない（F11 で足した反応の一言・題材・前回の質問・回の番号も出さない）。相談の番号は URL に載せず本文で受けるので、要求の1行の `path` にも残らない。D1 の失敗は、F5 の並べ替えと同じく経路が捕まえ、`buildDetaillessErrorLog` の1行（500 の JSON）。 3問の後のおすすめ（`step: "answer"`）には、どの店にも合わなかった問の数 `missed` も出す（数だけ。2026-12-27）。
- **おぢのおすすめの戻り先**（F16。`app/lib/oji/return-state.ts`。`specs/016-oji-return/research.md` の R-01〜R-03）: おすすめの結果（相談の番号・反応・回の並び〈店の番号・店名・理由〉・旅程表の番号と名前・「ほかの店も」の残りの回数・言語・戻り先の `location.key` と URL・フォーカスを戻す店の番号）だけを、ブラウザのタブの `sessionStorage`（鍵 `nishinari:oji-return`）に持つ。メールアドレス・ユーザーの番号・セッションの値は持たず、サーバーには送らない。同じ一覧の履歴の位置に戻ったら、口を呼ばずにシートを開いて出す。自分で閉じた・新しい相談・ログインしていない（ログアウト・ログイン切れ）ときに捨てる。
- 要求ごとの CPU 時間は、Workers の metrics の画面で見る。
- 定期の処理のログは、1回に1行の JSON（`type: "scheduled"`・`job: "location-refresh"`）。件数・合否・店の番号と `ms` だけで、座標・店名・place_id・キー・Google の応答の本文・D1 のエラーの文は出さない（14 節。項目は `specs/002-data-migration/contracts/location-refresh.md`）。
- おぢのベクトルを揃える（F25）は1回に1行（`job: "oji-embeddings"`。項目は `ok`・`made`〈作った数〉・`removed`〈消した数〉・`remaining`〈次の回に残した数〉・失敗のときの `reason`・`ms`）、自由に聞くの文を消す（F25）も1回に1行（`job: "oji-free-cleanup"`。項目は `ok`・`cleared`〈文を消した相談の数〉・`ms`）。番号・本文・ベクトルは出さない。
- 期限切れのセッションの削除（F3）も、1回に1行（`job: "session-cleanup"`。項目は `ok`・`deleted`〈消した行の数〉・`ms` だけ。セッションの番号・ハッシュ・ユーザーの番号は出さない。14 節。項目は `specs/003-auth-mypage/contracts/logs-and-jobs.md`）。想定外の例外は `{"type":"scheduled","job":<仕事>,"ok":false}` の1行だけ（エラーの文は出さない）。

## 9. 環境と環境変数

| 環境 | 用途 | Worker の名前 | `APP_ENV` | `GA_MEASUREMENT_ID` | D1 |
| --- | --- | --- | --- | --- | --- |
| 最上位 | 手元の開発・Vitest | `nishinari-next-local` | `local` | 無し | ローカル（`.wrangler/state`。合成データは `pnpm db:seed`） |
| `e2e` | E2E のビルド（デプロイしない） | — | `e2e` | 偽物（E2E は Google への通信を止める） | ローカル |
| `staging` | 確認用 | `nishinari-next-staging` | `staging` | 無し | staging |
| `production` | 本番 | `nishinari-next` | `production` | `G-9MPR30BKGN` | 本番 |

- 環境はビルド時に `CLOUDFLARE_ENV` で決まる（`scripts/deploy.sh`）。wrangler の `env` は `vars` と `d1_databases` を引き継がないので、環境ごとに書く（`env.e2e` の D1 は最上位と同じ手元のもの）。`observability` は引き継ぐが、約束をテストで確かめやすいよう、すべての環境に明示する。
- E2E の環境でだけ効くもの（偽の測定 ID、`/__e2e/server-error`）は、staging と本番で効かないことをテストで確かめる（憲法 VI）。
- 定期の処理（Cron。`triggers.crons` の `23 * * * *`。毎時 23 分、UTC。座標の取り直し〈F2〉→ 期限切れのセッションの削除〈F3〉の順に、同じ Cron で呼ぶ。14 節）は staging と本番だけに置く。`triggers` は `env` に引き継がれないので、環境ごとに書く（最上位と `e2e` には置かない。手元は `pnpm dev` の `/cdn-cgi/local/scheduled` で呼べる）。約束は `test/node/wrangler-config.test.ts`。
- サーバー用の Places API キーは Workers の secret `PLACES_SERVER_KEY`（staging は STATUS.md の T24、本番は T26。手元は `.dev.vars`。無くてよい）。無い環境では、定期の処理は 30 日を過ぎた座標を消すだけで終える（14 節）。
- Firebase の設定（F3。Firebase のプロジェクトは staging と本番で分ける。`app/lib/auth/firebase-config.server.ts` が読む）:

| 名前 | 置き場 | 環境 |
| --- | --- | --- |
| `FIREBASE_PROJECT_ID` | `wrangler.jsonc` の `vars`（秘密ではない） | `e2e`（合成の値 `e2e-dummy`）、`staging`（入れてある）、`production`（本番用の別のプロジェクト。P7 の A-2 で足した）。最上位には置かない |
| `FIREBASE_AUTH_DOMAIN` | 同上。中継先。サーバーだけが使う | `e2e`（合成の値 `e2e-dummy.invalid`）、`staging`、`production` |
| `FIREBASE_API_KEY` | Workers の secret（手元は `.dev.vars`。7 節）。`e2e` だけは `vars` の合成の値（`e2e-dummy-api-key`） | `staging`（マージの後に Nao が入れる）、`production`（T26） |

  - 3つがそろわない環境（手元・secret を入れる前の staging）では、中継（`/__/auth/*`）と `POST /auth/session` は React Router に渡り 404 になり、ログインのボタンを押すと失敗の知らせが出る。`/logout` は設定が無くても動く。
  - 型: `vars` の2つは `wrangler types` が作る。secret は `workers/env.d.ts` に別の型（`FIREBASE_API_KEY?: string`）として宣言し、読む側で確かめる（F2 の `PLACES_SERVER_KEY` と同じ。生成された `Env` とぶつけない）。
  - `test/node/wrangler-config.test.ts` が、`e2e` の3つが合成の値であることと、どの環境の `vars` にも `AIza` の形の値が無いことを確かめる。
- Gemini の設定（F10。`specs/010-oji-consult/research.md` の S-07）:

| 名前 | 置き場 | 環境 |
| --- | --- | --- |
| `GEMINI_MODEL` | `wrangler.jsonc` の `vars`（秘密ではない。`env` に引き継がれないので4か所に書く） | 最上位・`e2e`・`staging`・`production` のすべてで `gemini-3.5-flash-lite`（F10 の clarify の2回目で Nao が決めた。FR-020a） |
| `GEMINI_THINKING_LEVEL` | `wrangler.jsonc` の `vars`（F25 の S-05） | `staging` だけ `low`（`medium` に替えて答えを比べる）。ほかの環境には置かない（`low`）。「自由に聞く」の生成にだけ効く（3問は low のまま） |
| `GEMINI_API_KEY` | Workers の secret（手元は `.dev.vars`。7 節） | `staging`（2026-12-16 に Nao が入れた）、`production`（公開の準備〈P7〉のときに Nao が入れる）。`e2e` は差し替えのモジュール（11 節）で、キーを見ない |

  - 型: `GEMINI_MODEL` は `wrangler types` が作る。secret は `workers/env.d.ts` に別の型（`GEMINI_API_KEY?: string`）として宣言し、読む側で確かめる（ほかのキーと同じ）。
  - キーが無い・空白だけの環境では Gemini を呼ばず、シートは「おぢは休み」（503 `resting`）。ほかの画面は動く。
  - 回数の上限（1人1日10回〈F11 で20回から下げた。FR-021a〉・サイト全体1日500回）と質問の数（3）と「ほかの店も」の回数（1相談2回。F11）、自由に聞くの往復の数（3）・質問の長さ（200 文字）・絞る店の数（12）・文を消すまでの時間（1時間）・待つ時間（全体 13 秒。F25）は設定にせず、`app/lib/oji/limits.ts` の定数に置く。日は日本時間で数える（`app/lib/oji/day-jst.ts`）。
- セッションの期間（30 日・1日1回の延長・期限切れの削除の上限）は設定にせず、`app/lib/auth/session-rules.ts` の定数に置く。
- `e2e` だけで効くもの（F3）: テスト用ログイン（`POST /__e2e/login`。ビルドの時に `CLOUDFLARE_ENV` が `e2e` のときだけ経路を足し、経路の中でも `APP_ENV` が `e2e` でなければ 404）と、Firebase の SDK の部品の差し替えと、Google の Maps の読み込み口の差し替え（F4。11 節）。staging・本番・手元のビルドには入らない。
- Maps の設定（F4。S-07。`app/lib/google/maps-config.server.ts` が読む。一覧・詳細・マイページの loader だけが返す）:

| 名前 | 置き場 | 環境 |
| --- | --- | --- |
| `MAPS_BROWSER_KEY` | Workers の secret（手元は `.dev.vars`。7 節）。`e2e` だけは `vars` の合成の値（`e2e-dummy-maps-key`） | `staging`（マージの後に Nao が入れる）、`production`（T26） |
| `MAPS_MAP_ID` | `wrangler.jsonc` の `vars`（秘密ではない。地図のピン〈AdvancedMarker〉に要る） | 最上位（手元）は Google の開発用の値 `DEMO_MAP_ID`、`e2e` は合成の値 `e2e-dummy-map-id`。`staging`・`production` は Nao が作った Map ID（別々の値。`specs/004-izakaya/tasks.md` の T067、P7 の A-2） |

  - 型: `MAPS_MAP_ID` は `wrangler types` が作る。secret は `workers/env.d.ts` に別の型（`MAPS_BROWSER_KEY?: string`）として宣言し、読む側で確かめる（Firebase・Places のキーと同じ）。
  - キーが無い・空白だけの環境では、設定は `null`。写真の部品が代替の画像になり、地図の場所が出ないだけで、ページは動く。Map ID が無いとき（staging・本番の、足す前など）は、地図の場所だけを出さない（写真の部品は動く）。
  - `test/node/wrangler-config.test.ts` が、`e2e` の2つが合成の値であることと、手元・staging・本番の `vars` に `MAPS_BROWSER_KEY` が無いことを確かめる（どの環境の `vars` にも `AIza` の形の値が無いことは既にある）。

## 10. 計測

- 本番だけで Google アナリティクス 4 を読み込む（E2E の環境では、偽の測定 ID で読み込み、Google への通信を止めて回数を数える）。`send_page_view: false` にして、自前で page_view を送る。エラーページでは読み込まず、送らない（現行どおり）。
- **page_view を送る時（F8 で変えた。`specs/008-izakaya-list-more/contracts/head.md`。R-06・FR-011）**: ページを開いたとき（最初の描画。読み直しも含む）と、サイト内の移動で、計測に送る URL（下の `page_location`。許可したクエリだけに絞った URL）が前に送ったものから変わったときだけ、1回送る（判定は `app/lib/analytics-location.ts` の純粋な関数 `shouldSendPageView(前に送った URL, 今の URL)`）。F1・F4 の「パスかクエリが変わった移動のたびに送る」を置き換えた。`shown` は許可リストに無いので、「次の10件を表示」（`shown` だけが変わる移動）では送らない。どの画面にも当たり、許可していないクエリだけが違う移動（例: `/login?return_to=…` の値だけ違う移動）でも続けては送らない（計測に送る URL が同じなので、同じページの page_view が続かなくなるだけ。数えすぎを防ぐ方向）。
- **canonical と og:url（F8 で変えた。`app/lib/meta.ts` の `buildMeta`。R-07・FR-012）**: オリジン＋パス＋クエリから、`shown` のキー（すべての値）だけを除いた URL（`app/lib/izakaya-search.ts` の `withoutShown`。ほかのクエリは元の文字と順のまま。残るクエリが無ければ `?` を付けない）。og:url は canonical と同じ。どの画面にも当てる。例: `/izakayas?locale=ja&shown=20` → `https://<オリジン>/izakayas?locale=ja`。F1 の「開いた URL のまま」を置き換えた（F1 の contracts/head.md は直さない。flow-forward）。 F13 から、並びの種 `random` も除く（`withoutListParams`。`specs/013-izakaya-list-random` の FR-008）。
- GA の管理画面の「ブラウザの履歴イベントに基づくページの変更」はオフにする（Nao。P7 の前）。
- 読み込めなくても画面は止まらない。
- 作り: `<head>` の `gtag.js` と設定は root の `Layout` が出し（エラーページでは出さない）、page_view は root の `App` の `Analytics`（`app/components/analytics.tsx`）が送る。最初に開いたのがエラーページでも、サイト内のリンクで移った先から送る（そのときは `Analytics` が gtag を用意する。React が足す `gtag.js` と重ならないよう、同じ `<script>` があれば足さない）。
- **`page_location` の絞り込み（F4。`app/lib/analytics-location.ts`。R-12・FR-028）**: page_view の `page_location` は、許可したクエリだけに絞った URL を送る。許可するのは `locale`・`q[name_cont]`・`q[tags_id_all][]` の3つだけ（元の順・元の文字のまま。`#` 以降も送らない）。ほかのクエリ（`lat`・`lng`・`q[s]`、F8 の `shown`、F13 の `random` など）は送らない（F8・F13 でも許可リストは変えない。種だけが URL に書き込まれる移動では page_view を送らない）。F3 の `/login` の `return_to` も、計測に要らないので送らなくなった。gtag の `config` は `send_page_view: false` のままで、最初の page_view も自前で送る。gtag.js が自動で送るイベント（`user_engagement` など）も絞った URL を使うように、page_view の前に `gtag("set", { page_location })` で絞った URL を置く（2026-12-07、T061 のレビューで足した）。入口の 0 番（3 節）が `lat`・`lng` を外すので、これらは画面にも届かないが、二重に守る。近い10件は URL を変えない（履歴の `state` に印を入れるだけ）ので、page_view は増えない。
- サイト内の移動のたびに、root の `loader` のために Worker への要求が1回ある（Free の1日 10 万件の枠に数える）。ログイン中は、その要求ごとに D1 の読み取りが1回加わる（3 節）。F4 の近い10件と、お気に入りの送信の後と、F8 の「次の10件を表示」（JavaScript があるとき）は、root の loader を呼ばない（3 節）。
- **ログインの page_view（F3）**: Google から戻った画面（`login.pending` の処理が動く画面）と、処理の後に `location.replace` で移った戻り先の画面で、page_view が2回になる（どちらも画面の読み込みなので、そのまま送る）。
- Google から戻った画面の `document.referrer` が自サイトの `/__/auth/` の URL のときは、`app/lib/analytics-referrer.ts` が、送る referrer（`page_referrer`）を自サイトのオリジンだけにする（クエリにログインの途中の値が入りうるため。中継の応答の `Referrer-Policy: no-referrer`〈7 節〉に加えた二重の守り。R-18）。ほかの referrer はそのまま gtag.js に任せる。

## 11. テストの基盤

| 種類 | 置き場 | 動く場所 | 何を確かめるか |
| --- | --- | --- | --- |
| Vitest | `test/` | workerd（`@cloudflare/vitest-plugin`）。D1 はローカル（`DB` はマイグレーションを当て済み、`MIGRATION_TEST_DB` は当てていない） | 関数・部品・Worker の入口（中継・CSRF・入口の口）・D1 に触る処理（D1 はモックにしない）・取り込みと合成データの文・定期の処理（座標・セッションの削除）・マイグレーション・認証の決まり（`test/auth/`。ID トークンの確かめ・公開鍵・戻り先・セッション・ログインの流れ）・ログに出してはいけない値が無いこと。F4: 検索のパラメータと番号の読み方・LIKE のエスケープ・近い10件の距離・詳細のボタンの URL・計測の URL・入口の 0 番、一覧・詳細・お気に入り（登録と解除・持ち主・重なっても番号の記録が進まない）・マイページの D1 の読み取り、経路（お気に入りの経路の 404・`shouldRevalidate`） |
| Vitest | `test/node/`、`scripts/**/test/`、`scripts/test/` | Node | 設定ファイルの約束（e2e の Firebase の合成の値を含む）、経路の設定（`/__e2e/login` が E2E のビルドだけにあること）、配色の計算、移行の道具、合成データのコマンド、マイグレーションの検査、ビルドの出力の検査（`check-build-artifacts.ts`。テスト用ログインの目印と、F4 の Google の偽物の目印） |
| Playwright | `e2e/` | E2E 用のビルド（`pnpm build:e2e`。`CLOUDFLARE_ENV=e2e`）を `vite preview`（workerd）で動かし、Chromium | 受け入れシナリオ（ログイン・ログアウト・マイページ。F4: 一覧・検索・詳細・ハート・マイページのお気に入り・地図・近い10件。F8: 一覧の段階表示）、HTTP の応答、コントラスト（axe） |
| 画面の撮影 | `e2e/screenshots.spec.ts` | 同上（`pnpm screenshots`） | `specs/<機能>/screenshots/`（`SCREENSHOTS_DIR` で変える）に、スマホとパソコンの幅 × 日本語と英語（F9 から。憲法 v1.1.0。F8 までの撮影はライト／ダーク × 日本語／英語） |

- E2E では Google と Firebase への通信を止めるか差し替える。差し替えは e2e の環境だけで効かせる。
- **Google の差し替え**（F4。`specs/004-izakaya/contracts/google.md`。R-15）: `vite.config.ts` が、E2E のビルドだけ `~/lib/google/maps-loader` を `app/lib/google/maps-loader.e2e.ts` に替える（読み込みの書き方は1つだけ。F3 の Firebase と同じやり方）。偽の読み込み口は、Google に通信せず、偽の `Map`・`AdvancedMarkerElement`・写真の部品の要素を用意し、`window.__e2eGoogle` に数（読み込みの回数・地図を作った回数・立てたピン・作った写真の要素の数）を記録する。F6 では、偽の部品に詳しい版（`gmp-place-details`）と営業時間の子（`gmp-place-opening-hours`）を足した。偽の Compact（箱の印 `e2e-place-photo`）と詳しい版（箱の印 `e2e-place-details`）は、place_id を書いた箱を子の後ろに足し、`gmp-load`（`photo-error` の指示では `gmp-error`）を出す。子の要素は消さない（E2E が部品の直下の子の名前を読む）。箱の文字は、place_id と、部品の直下の子の名前（`gmp-place-` を除いた名前。`gmp-place-details-place-request` は除く）を「・」でつないだもの（撮影で子の組が見える）。`placeElements` は、**作った UI Kit の部品すべて（Compact と詳しい版。課金の件数）**の place_id を作った順に並べたもの、`placeElementKinds` は、部品の種類（`gmp-place-details-compact` か `gmp-place-details`）と place_id の記録（作った順）、`loadLocales` は、読み込み口に渡された言語（呼んだ順。言語の切り替えの E2E が読む）。`localStorage` の `e2e.google` で読み込みの失敗と部品のエラーも再現できる。目印の値 `E2E_FAKE_GOOGLE_MAPS` は、偽の部品と `scripts/check-build-artifacts.ts` の2か所に文字のまま置く。念のため、`e2e/fixtures.ts` の自動のフィクスチャが、`maps.googleapis.com`・`maps.gstatic.com`・`places.googleapis.com` への要求を止めて記録し、テストの終わりに0件であることを確かめる。位置情報は、Playwright の `setGeolocation`・`grantPermissions` と `addInitScript` で差し替える。
- **Gemini の差し替え**（F10。`specs/010-oji-consult/contracts/gemini.md` の 5）: `vite.config.ts` が、E2E のビルドだけ `~/lib/oji/gemini-client.server` を `app/lib/oji/gemini-client.e2e.server.ts` に替える（読み込みの書き方は1つだけ。Maps・Firebase と同じやり方）。差し替えは外に通信せず、決まった質問とおすすめを返す。失敗・時間切れ・形の崩れた答えは、選んだ答えの文で起こす（共通の部品と文は `e2e/helpers/oji.ts`）。相談する E2E と撮影は、テストごとに一意の合成の `googleSub` の新しい人としてログインする（1人1日10回に当たらないため）。サイト全体の1日500回に当たらないよう、E2E と撮影の前に `pnpm db:reset` する。Vitest では `fetch` を差し替えて、本物の呼び出し口（`gemini-client.server.ts`）の要求の形と、ユーザーの値が入らないことを確かめる。ビルドの出力の検査（`check-build-artifacts.ts`）は、差し替えの目印の値が staging・本番・手元のビルドに無く、E2E のビルドにあること（`--expect-present`）、E2E のビルドのサーバーの出力に Gemini の宛先が無いこと、どのビルドでもブラウザ向けの出力（`client/`）に Gemini の宛先とキーの名前が無いことを確かめる。
- **相談の始めに選ぶものの差し替え**（F11。`specs/011-oji-variety/data-model.md` の 6）: 乱数で選ぶと E2E の試しの答えが消えうるので、`vite.config.ts` が、E2E のビルドだけ `~/lib/oji/variety` を `app/lib/oji/variety.e2e.server.ts` に替える（読み込みの書き方は1つだけ）。差し替えは乱数を使わず、決まった組（1問目は選択肢5個・おまかせ無し、2問目は3個・おまかせ有り、3問目は4個・おまかせ無し。題材・つまみ・お題は文書の先頭のもの）を返す。記録の読み（`parseVariety`）は本物のまま。Gemini の差し替えは、mode ごとの答え（`choiceCount` の数の選択肢で試しの答えを先頭・題材に応じた質問・反応の一言・きまぐれの1店・ほかの店）を返し、2問目・3問目の試しの答え「反応を崩す」で反応を捨てる場合を、3問目の試しの答え「ほかは無し」（英語 "No others"）で「ほかの店も」の 0 店（`none`）を起こす。ビルドの出力の検査は、`--expect-present` で、本物の `planVariety` だけが持つ文が E2E のビルドのサーバーの出力に無いことも確かめる。E2E は `e2e/oji-variety.spec.ts`（US1〜US6）。F10 の `e2e/oji-consult.spec.ts` は、質問と選択肢が変わっても通るよう、固定の文でなく役割と数で待つ。Vitest では、乱数の関数と時刻を外から渡して、選び方・時の情報と祝日・並びの混ぜ方を固定して確かめる（`test/oji-random.test.ts`・`test/oji-variety.test.ts`・`test/oji-time-of-day.test.ts` ほか）。
- **テスト用ログイン**（F3。`specs/003-auth-mypage/contracts/test-login.md`）: 本物の Google ログインは E2E で通せないので、ID トークンの確かめだけを飛ばす口を E2E のビルドだけに足す。
  - `POST /__e2e/login`（`app/routes/e2e-login.ts`。処理は `app/lib/auth/test-login.server.ts`）。経路はビルドの時に `CLOUDFLARE_ENV` が `e2e` のときだけ足す。本文の `marker` が目印の値（`E2E_TEST_LOGIN_MARKER`。値は経路・E2E 用の部品・検査の3か所に文字のまま置き、共有のコードに置かない）と違えば 400。ふつうのログインと同じ関数でセッションを作る（`auth` の行の `via` は `e2e`）。
  - ブラウザ側は、`vite.config.ts` が E2E のビルドだけ `firebase-client.ts` を `firebase-client.e2e.ts` に替える。Firebase の SDK を読み込まず、`localStorage` の `e2e.login`（Playwright の `page.addInitScript` が入れる。道具は `e2e/helpers/login.ts`）の指示で結果を返す。ボタン・二重押し・`login.pending`・戻り先・移動・知らせは、本物と同じ流れ（`login-flow.client.ts`）を通る。
  - 合成データの旧ユーザー（`synthetic-user-000N`）は読むだけにし、名前を変えるテストと新しい人のテストは、テストごとに一意の合成の `googleSub` を使う（E2E は並べて動き、同じ D1 を使うため）。E2E の前に `pnpm db:reset` で手元の D1 を作り直す。
  - ビルドの出力の検査（`scripts/check-build-artifacts.ts`。`pnpm check:build`）: 目印の値と `__e2e/login`（`.map` 以外）、F4 の Google の偽物の目印の値（`.map` を含むすべての文字のファイル）が、staging・本番・手元のビルドに無いことを確かめる。`--expect-present` は逆に E2E のビルドにあることを確かめる（検査が素通りしないため）。
- 撮影は合成データで行う（実データを使わない）。ログイン中の画面の撮影は、テスト用ログインで入る。F4 の撮影（一覧・検索とタグの欄・地図・ハート・近い10件と知らせ・詳細・マイページのお気に入り。`specs/004-izakaya/contracts/screens.md` の「撮影」）は、偽の Google の姿で撮る（関門2の前。T057・T058）。
- お気に入りの登録・解除をするテストは、テストごとに一意の合成の `googleSub` で新しい人としてテスト用ログインする（E2E は並べて動き、同じ D1 を使うため。合成のユーザー1〈旧ユーザー〉のお気に入りは、マイページの並びと載せていない店を確かめるために読むだけ）。
- CI: `check`（Prisma の版の確かめ・`prisma generate`・マイグレーションの検査〈`node scripts/check-migrations.ts`。14 節〉・禁止パターン・型・Vitest・`CLOUDFLARE_ENV=production pnpm build` の後にビルドの出力の検査〈`node scripts/check-build-artifacts.ts`〉）、`legacy-sql`（移行の SQL の確認）、`e2e`（Playwright。F1 で足した。`pnpm db:reset` → `pnpm test:e2e`〈webServer が E2E のビルドを作る〉→ `node scripts/check-build-artifacts.ts --expect-present`。ビルドは2回しない。失敗したら報告を artifact に残す）のジョブ。どれも手動で動かす（デプロイの前には自動で呼ばれる）。
- 撮影では、見た目を正しく撮るため Google Fonts だけを本物に届ける（E2E では止める）。
- **通信とサーバーの失敗の E2E**（F7。`e2e/error-notices.spec.ts`・`e2e/error-notices-a11y.spec.ts`、共通の部品は `e2e/helpers/error-notices.ts`。research.md R-03・R-14）: 通信の失敗は、画面が動き出し、送り先の経路の先読みが済んだ後に `context.setOffline(true)` で起こし、確かめの後に `setOffline(false)` で戻す（送信だけを止める `route.abort` では、送った後の読み直しの失敗を確かめられないため）。サーバーの失敗は、送り先の `.data` の GET 以外の要求に `route.fulfill({ status: 500, contentType: "text/plain" })` を返す（`induceFailure`）。
  - 経路の先読みの待ち方: React Router は、経路の情報（`/__manifest`）と経路の JavaScript を初めて使うときに取りに行く。アプリは画面が動き出した後に `ActionRoutePreload`（`app/components/action-route-preload.tsx`。見えない `<Form>` と `<link rel="modulepreload">`）で先に読むので、E2E は通信を切る前に `waitForActionRoute(page, …routeIds)` で、ページの経路の一覧（`window.__reactRouterManifest.routes`）に送り先の経路が入り、その JavaScript（`module`・`clientActionModule`・`imports`）がすべて読み終わった（`performance` の resource の記録）ことを待つ。`<link>` の数を数えるだけだと、経路の情報が届いてから `<link>` が出るまでの間に「読み終わった」と見えてしまうため。番号の入った送り先は、React Router が URL ごとに経路の情報を取りに行くので、`waitForDiscovered(page, pathname)` で、その URL を含む `/__manifest?paths=` の取得が済むのを待つ。
  - エラーページにならないこと（`expectNoErrorPage`）、帯の文、見た目が戻ること、通信を戻してもう一度押すと通ることを確かめる。帯の文は `e2e/helpers/action-notice.ts` の `ACTION_NOTICE_TEXTS`、帯は `actionNotice(page)`（`data-testid="action-notice"`）で探す。
  - Google ログインの失敗は、テスト用の差し替え（`firebase-client.e2e.ts`）の指示 `{ result: "network_error" }` などで起こす。
- テストを書く順: ドメインのロジックのテストを、その実装より前に書く（憲法 VI）。

## 12. デプロイ

- staging も本番も、GitHub Actions の「Deploy staging」「Deploy production」を手動で動かす。中身は `scripts/deploy.sh`（ビルド → ビルドの出力の検査 → D1 のマイグレーション → 参照の確かめ → デプロイ）。
- ビルドの出力の検査（F3）: ビルドの直後（マイグレーションの前）に `pnpm check:build`（`scripts/check-build-artifacts.ts`）を流し、テスト用ログインの目印の値か `__e2e/login`、F4 の Google の偽物の目印の値が入っていたら、D1 にも Worker にも触れずに止まる（11 節）。`node` で直に呼ばず `pnpm` を通す（deploy.sh の順序のテストが偽の `pnpm` で流すため）。
- 参照の確かめ: マイグレーションを当てた後、コードを出す前に、遠隔の D1 で `PRAGMA foreign_key_check` を流し、1行でもあれば止まる（出すのはテーブルの名前と行の番号だけ）。
- 本番は main からだけ。D1 のマイグレーションを含むブランチは、main に入れてから staging に出す。
- CI を飛ばす（staging だけ。2026-12-19）: 「Deploy staging」は最初のジョブ（`ci-status`。`scripts/find-passed-ci.ts`、権限は actions と contents の読みだけ）で、出すコミットとファイルの木が同じコミットで「CI」が成功しているかを、成功した実行の新しい順の 30 件から探す。あれば check を飛ばし、無いときと CI の記録を読めないときは今までどおり CI を流す。ビルドの出力の検査と参照の確かめは deploy.sh の中で毎回流す。「Deploy production」は毎回 CI を流す。

## 13. 認証（F3）

F3 で作って確かめた（`specs/003-auth-mypage/`。比較と理由は research.md の S-xx・R-xx、約束は `contracts/`）。CSRF は 7 節。Firebase の設定は 9 節。

- Firebase Authentication の Google ログインだけ（Spark プランのまま）。方式はリダイレクト（S-01）。メールアドレスは持たない（C-018）。Google ログインには JavaScript が要る（C-001）。

### ログインの流れ

1. ログインの画面（`/login`）のボタンを押す（F9 から、ほかの入口は `/login` へのリンク。5 節）。ブラウザ側（`app/lib/auth/login-flow.client.ts`）が、アプリ内ブラウザなら案内を出して終わる。そうでなければ、メモリの印で二重押しを防ぎ、`sessionStorage` の `login.pending` に戻り先と時刻を書き、Firebase の SDK（`firebase/app`・`firebase/auth` だけ。押したときに `import()`）で `signInWithRedirect`（`prompt: select_account`、`authDomain` は自サイトのホスト、保存は `browserSessionPersistence`）。
2. Google のアカウントの選択 → `/__/auth/handler`（同じオリジンの中継が `authDomain` へ中継）→ 始めた画面に戻る。
3. root の `Layout` の中の部品（`LoginFlowBridge`。エラーページでも動く）の副作用が、`login.pending` があれば `getRedirectResult` で ID トークンを得て、`POST /auth/session?locale=<言語>`（`{ idToken, returnTo }`）。200 なら `location.replace(redirectTo)`。どの場合も最後に SDK の `signOut` と `login.pending` の削除。失敗は、通信の失敗（`fetch` が届かない・SDK の読み込みの失敗・Firebase の `auth/network-request-failed`）とサーバーの失敗（`/auth/session` が 200 以外・ほかのエラー・設定が無い）に分け、帯に `action_network_failure`・`action_server_failure` を出す（F7。`noticeKeyFor("login", …)`。research.md R-10）。取り消しは何も出さない。
4. bfcache で Google の画面から戻ったとき（`pageshow` の `persisted`）は、ボタンを押せる状態に戻す。
5. 戻り先（`returnTo`・`return_to`）は、ブラウザとサーバーの両方で確かめる（`app/lib/auth/return-to.ts`。R-10）。同じオリジンの、`/` で始まる（`//`・`\`・制御文字・`.data` で終わるパス・`/login`・`/logout`・`/auth/`・`/__/`・`/__e2e/` で始まるパスを除く）、2,048 文字までの値だけを、正規化した後のパスとクエリで受ける。受けなければトップ（`/?locale=<言語>`）。

### 中継（`/__/auth/*`。`workers/auth-proxy.ts`）

- Firebase Hosting 以外でリダイレクト方式を使うため、Safari などの第三者の保存領域の制限を避けて、同じオリジンで中継する（FR-025。R-18）。
- 中継先は設定の `authDomain` に固定する（要求のホストから決めない）。パスは `/__/auth/` の下だけで、`%2e`・`%2f`・`%5c`・`\` を含むものは中継しない。GET・HEAD だけ（ほかは 405）。要求のヘッダーは `accept`・`accept-language`・`user-agent`・`if-none-match`・`if-modified-since` だけを送り、Cookie と認証ヘッダーは送らない。リダイレクトはたどらず、`authDomain` 自身への `Location` だけ自サイトに書き換える。時間切れは 10 秒（502）。
- 応答は `Cache-Control: no-store`、中継先の `Set-Cookie` は返さず、セキュリティヘッダーは中継先のものを残す（7 節）。ログを出さない（8 節）。

### ID トークンの確かめ（`app/lib/auth/verify-id-token.server.ts`。R-06）

- `jose` の `jwtVerify`（`alg` は `RS256` だけ。`kid` で公開鍵を選ぶ）と、jose が確かめないものの自前の確かめ。項目は `aud`（文字列で、プロジェクトの ID と同じ。配列は拒む）・`iss`（`https://securetoken.google.com/<プロジェクトの ID>`）・`exp`・`iat`（未来を拒む）・`sub`（1〜128 文字）・`auth_time`（未来を拒み、セッションを作る口では5分以内）・`firebase.sign_in_provider`（`google.com`）・`firebase.identities["google.com"][0]`（数字の文字列）。時計のずれは 60 秒まで許す。
- 結果は `googleSub` と `name`（前後の空白を除く）と `authTime` だけ。`email` は読まない。失敗は理由のコードだけを持つ（`malformed`・`unsupported_alg`・`unknown_kid`・`bad_signature`・`expired`・`claim_invalid`・`not_google`・`stale_login`・`keys_unavailable`）。トークンも jose のエラーも持ち回らない。
- 口（`workers/session-routes.ts`）の応答は、確かめの失敗が 401（`keys_unavailable` は 503）、新しい人で名前が無いと 401 `no_name`、D1 の失敗が 500。どれも理由のコードだけの JSON で `Cache-Control: no-store`。

### 公開鍵（`app/lib/auth/firebase-keys.server.ts`。R-07）

- Google の X.509 の証明書の置き場（`securetoken@system.gserviceaccount.com`）から取り、isolate のメモリに持つ。`Cache-Control` の `max-age` の間は取り直さない（無ければ 1 時間）。同時の取得は1回にまとめる。知らない `kid` での取り直しは 60 秒に1回まで。取得の時間切れは 5 秒。取れないときは `keys_unavailable`。

### 紐付けとセッション

- 紐付けは Google アカウントの ID（`users.google_sub`）だけ（R-01）。旧ユーザーは同じ番号でログインし、名前は変えない。新しい人は、Google の名前の前後の空白を除いた先頭 50 書記素で作る（名前が無ければ 401 `no_name`）。
- ユーザーの作成（`WHERE NOT EXISTS` つき。既にいる人では行を作らず、番号の記録も進めない）・セッションの作成・前のセッションの削除は、1つの `env.DB.batch()`（`app/lib/auth/login.server.ts`）。
- セッション ID は 32 バイトの乱数（base64url、43 文字）。D1 の `sessions` には SHA-256 のハッシュだけを入れる（14 節。R-03）。Cookie は `__Host-session`（7 節）。有効期間は最後に使ってから 30 日で、期限が今 + 29 日より前の要求で延ばす（条件つきの `UPDATE` 1文なので、同時の要求でも書くのは1回）。
- 読み取りは root の middleware（`app/lib/auth/session-middleware.server.ts`）が要求ごとに行い、ログイン中のユーザー（番号と名前）を `userContext` に入れる（`env.DB` の1文。Prisma は使わない。R-05）。Cookie が無いか形が違うときは D1 に問い合わせない（形が違えば Cookie を消す）。行が無い・期限切れなら未ログインとして扱い、Cookie を消す。D1 の読み取りの失敗は未ログインとして返し、Cookie は消さない。延長の失敗はログインしたまま扱う。
- ログアウト（`POST`・`DELETE /logout`）は、その要求の Cookie のセッションの行だけを消し、Cookie を消し、成功のフラッシュを付けて 303 で `/?locale=<言語>`。未ログインでも、D1 の失敗でも同じ応答。

### 要ログイン（`app/lib/auth/require-user.server.ts`）

- `requireUser(context, request, returnTo?)`。ログイン中ならユーザーを返し、そうでなければ `/login?locale=<言語>&return_to=<戻り先>` への 302 を投げる（406 にしない。D-010）。戻り先は、GET・HEAD は要求のパスとクエリ（`.data` と `_routes` を外す）、状態を変える要求は呼ぶ側が渡した画面の URL。F4・F5 の要ログインの経路も、この関数を使う。
- **誘導の理由**（F7。`shouldExplainLogin`。research.md R-04、contracts/http.md の 5）: 状態を変える要求（POST・PATCH・PUT・DELETE）の 302 には、ログインの画面のヘッダーの下に「ログインが切れました」を出す `Set-Cookie: flash=alert:session_expired` を付ける（画面を開いた時はログインしていたことになるので、「切れた」と言える。期限切れか初めから無いかは見分けない）。GET・HEAD の 302 には付けない（ブックマークから開いた人に「切れた」と言わない）。この Cookie は、フラッシュの middleware の消す Cookie で上書きされない（`appendSetCookieIfAbsent`。ふつうの POST と `.data` の両方をテストで確かめる）。書きかけの値は戻さない。
- **お気に入りの経路（F4。R-09）**: `POST /favorites?izakaya_id=:id` と `DELETE`（JavaScript が無いときは `POST`）`/favorites/:id` は、`requireUser(context, request, "/izakayas?locale=<言語>")` を使う（未ログインは何も変えずに `/login` へ。戻り先は一覧。F7 から、本文に `inline=1` があるときは 401 の JSON。7 節の「未ログインの要求の確かめの順」。受けない方法は、ログインの確かめより前に 404）。他のオリジンからの要求は、その前に入口の CSRF の確かめで 403（7 節）。持ち主はログイン中のユーザーだけで、本文・クエリの値で指させない。読む本文の値は `inline` だけ（1,024 バイトまで）。
- **画面の経路にする**（F4。R-09）: この2つの経路は、action だけの経路（リソースの経路）にせず、**画面の経路**（loader・action・`null` を返す部品）にする。loader はいつも 404 を投げる（`e2e-login` と同じ形）。action だけの経路にすると、GET に React Router が 400（JSON。「loader が無い」）を返し、`app/entry.server.tsx` の 405 → 404 の読み替えも通らず、F1 の 404 のエラーページが出ないため（差分台帳 C-013 の「受けない方法は 404」に合わない）。JavaScript があるときの失敗の 404 は、投げずに `data({ … }, { status: 404 })` で返す（fetcher に届く。ハートが応答で状態を合わせ、知らせを出す）。
- 名前の更新（`POST`・`PATCH`・`PUT /profile`）の文は、ログイン中のユーザーの番号だけで行を指す（`UPDATE users SET name = ?, updated_at = ? WHERE id = ?`）。要求の値で番号を指定させない（FR-018）。名前は書記素で数え、空白だけと 50 書記素超えを 422 にする。

## 14. データ（D1）

F2 で作って確かめた（`specs/002-data-migration/`。比較と理由は research.md の S-xx・R-xx）。F3 で `sessions` を足した（`specs/003-auth-mypage/`）。F4 はテーブルもマイグレーションも足さず、読み書きを足した（`specs/004-izakaya/`。下の「居酒屋の読み書き」）。F5 も同じで、テーブル・列・マイグレーションを足さず、`plans`・`plan_items` の読み書きを足した（`specs/005-plans/`。下の「旅程表の読み書き」。R-02）。テーブルと列の正は `prisma/schema.prisma` と `migrations/`、列ごとの根拠は `specs/002-data-migration/data-model.md` と `specs/003-auth-mypage/data-model.md`。F5 の文の正は `specs/005-plans/data-model.md` の 3。F10 で、相談の記録の3つのテーブルを足した（`migrations/0003_oji_consult.sql`。`specs/010-oji-consult/data-model.md`。下の「おぢの相談の記録を見る」）。F11 で、その3つのテーブルに5列を足した（`migrations/0004_oji_variety.sql`。足すだけ。`specs/011-oji-variety/data-model.md` の 1）。F23 で、クチコミの `izakaya_reviews` を足した（`migrations/0005_izakaya_reviews.sql`。足すだけ。`specs/023-izakaya-reviews/data-model.md` の 1・2。下の「クチコミの読み書き」）。F24 で、チェックインの `izakaya_checkins` を足した（`migrations/0007_izakaya_checkins.sql`。足すだけ。`specs/024-izakaya-checkins/data-model.md` の 1・2。下の「チェックインの読み書き」）。

### テーブルと参照

| テーブル | 中身 |
| --- | --- |
| `izakayas` | 店（店名・紹介文・表示順・非表示・`place_id`・`sheet_place_id`・place_id の確認の結果・座標と取得日時・問い合わせ日時） |
| `tags`・`izakaya_tags` | タグと、店とタグの組。`tags.category` はタグの見出し（`area`・`style`・`time`・`food`・`mood`〈店の特徴〉。NULL は「その他」。マイグレーション 0006、差分台帳 C-054） |
| `users` | ユーザー（名前・Google アカウントの ID）。メールアドレスは持たない（C-018） |
| `sessions` | ログインのセッション（F3。`0002_sessions.sql`）。主キーは `id_hash`（セッション ID の SHA-256 の16進、64 文字。セッション ID そのものは持たない）、`user_id`（`users` への参照）、`created_at`、`expires_at`（最後に使ってから 30 日）。`user_id` と `expires_at` に索引。AUTOINCREMENT の番号は持たない |
| `plans`・`plan_items` | 旅程表と、旅程表の店（並び順〈`position`。一意にしない〉。同じ店を2回入れてよい〈D-014。一意の制約は無い〉）。F5 が書く |
| `favorites` | お気に入り（ユーザーと店の組は一意）。F4 が書く |
| `oji_consultations` | 西成おぢに相談の1回ごとの記録（F10。`0003_oji_consult.sql`）。`user_id`（`users` への参照）・`request_id`（ブラウザが作る UUID。ユーザーとの組は一意で、二重送信を見分ける）・言語・状態（`in_progress`・`recommended`・`limited`・`rejected`・`failed`）・回数に数えたか（`counted`）・日本時間の日（`day_jst`）・Gemini を呼んだ回数とトークンの数・作成と更新の日時。`(user_id, day_jst)` と `day_jst` に索引（回数の上限の文が使う）。F11 で、種類（`kind`。`normal`・`pick`〈きまぐれ〉。既定 `normal`）・相談の始めに選んだ値の名前（`variety_json`。JSON の文字列。F10 の行は NULL）・「ほかの店も」を使った回数（`others_count`。0〜2。既定 0）を足した |
| `oji_consultation_turns` | 相談の質問ごとの行（F10）。相談への参照・問の番号（1〜3。相談との組は一意）・あいさつ（1問目だけ）・質問・選択肢（JSON の文字列）・選んだ答えの番号・作成と答えた日時。答えは選択肢の番号だけで、自由に書いた文は入らない。F11 で、その問の答えへのおぢの反応の一言（`reaction`。検査を通ったものだけ。NULL 可）を足した |
| `oji_recommendations` | 相談ですすめた店（F10）。相談への参照・店への参照（`izakayas`）・並び（相談との組は一意）・理由。F11 で、何回目のおすすめか（`round`。0 が最初のおすすめ・きまぐれ、1・2 が「ほかの店も」。既定 0）を足した。並びは相談の中の通しの番号（最初のおすすめの続きに「ほかの店も」の店） |
| `izakaya_reviews` | 居酒屋のクチコミ（F23。`0005_izakaya_reviews.sql`）。1件1行。店への参照（`izakayas`）・書いた人への参照（`users`。画面と応答には出さない）・`request_id`（書くシートが作る UUID。ユーザーとの組は一意で、二重送信を見分ける）・名前の出し方（`named`・`anonymous`）・表示名（`named` のときだけ、投稿したときの名前。`anonymous` は NULL）・整えた後の本文（200 書記素まで）・日本時間の日（`day_jst`）・作成と更新の日時。索引は `(izakaya_id, id)`（詳細の一覧と件数）と `(user_id, day_jst)`（1日の上限）。消した印の列は無い（消すと行ごと消す）。メール・Google の ID・IP・セッション ID・緯度経度は入らない |
| `izakaya_checkins` | 居酒屋のチェックイン（F24。`0007_izakaya_checkins.sql`）。1回1行。店への参照（`izakayas`）・来た人への参照（`users`。画面と応答には本人の回数としてだけ出す）・朝5時区切りの日本時間の日付（`visit_day`）・作った日時。更新日時は持たない（行は作ったら変えない）。一意の索引 `(user_id, izakaya_id, visit_day)`（1店1日1回と、本人の店ごとの回数）と索引 `(user_id, visit_day)`（1日30店の数え上げ）。緯度経度・距離・位置の粗さ・メール・Google の ID・IP は入らない |
| `oji_free_turns` | 自由に聞くの往復ごとの行（F25。`0009_oji_rag.sql`）。相談への参照・往復の番号（1〜3。相談との組は一意）・質問・答え（どちらも文を消したら NULL）・Google マップを使ったか。相談の行には、F25 で `free_turn`（取った往復の番号）・`maps_calls`・`embed_calls`・`embed_chars`・`texts_cleared_at`（文を消した日時）の5列を足した |
| `oji_shop_embeddings`・`oji_review_embeddings` | おぢの検索用のベクトル（F25）。店への参照（店ごとに一意）、クチコミへの参照（クチコミごとに一意。店の番号も持つ）・元の文の SHA-256（モデル名・次元を含めて作る）・8 ビットに縮めたベクトル（base64）・倍率・作った日時。作り直しは `INSERT … ON CONFLICT DO UPDATE` |
| `oji_embedding_state` | ベクトルの版の番号の1行（F25。`id = 1`）。ベクトルを変えたら上げ、Worker の isolate は版が同じ間メモリのベクトルを使う |
| `db_meta` | DB の印（`dataset` が `migration`〈取り込み〉か `synthetic`〈合成データ〉）。相手の印のある DB には書かない |

- 参照はすべて `ON DELETE NO ACTION ON UPDATE NO ACTION`。連鎖削除（`onDelete: Cascade`）は使わない（D1 では外部キーの強制を止められず、テーブルの作り直しで子の行が消えるため）。消すときは、子から親の順に1つの `batch()` で消す。
- `CHECK` の制約は使わない（Prisma のスキーマに書けず、作り直しで消えるため）。項目どうしの決まりは、書く処理とテストで守る。
- Prisma 7（`prisma-client` ジェネレータ、`runtime = "cloudflare"`、`@prisma/adapter-d1`）。`$transaction` とネストした書き込みは D1 では原子的でないので、原子性が要る処理（並べ替え・削除・取り込み・親子の同時作成）は `env.DB.batch([...])` か1本の SQL で書く。定期の処理は Prisma を読み込まず `env.DB` を直接使う（CPU を抑える）。**F3 は、要求の中でも Prisma の client を使わない**（セッションの読み取りは画面のすべての要求で動くので、CPU と Worker の大きさを残す。ログイン・セッション・名前の更新は `env.DB` の文。Prisma のスキーマは、テーブルの正とマイグレーションを作るために使う。F4 も同じ: 一覧・詳細・マイページ・お気に入りは `env.DB` の文だけで、Worker の大きさは F3 と変わらない〈約 0.2MB〉。F5 も同じ: 旅程表の読み書きは `env.DB` の文だけ。F6 以降が Prisma を使うときは、その plan で大きさを見積もる。R-05・R-22。F4 の S-05）。ユーザーを消す処理が出たら、`sessions` の行を先に消す（連鎖削除を使わないため。F3 には無い）。

### 居酒屋の読み書き（F4。`specs/004-izakaya/`。R-01・R-09・R-10・S-05・S-08）

- **一覧**（`app/lib/izakaya-list.server.ts` の `listIzakayas`）: `env.DB.batch()` の1回の往復で、店・載せている店のタグの組・すべてのタグ（ログイン中だけ、そのユーザーのお気に入りを足した4文。F5 で足した旅程表のプルダウンの文は、F15 で居酒屋の詳細へ移した〈下の「旅程表の読み書き」〉）を読む。値は `bind` で渡し、文に埋め込まない。載せている店は SQL の `hidden = 0 AND place_id IS NOT NULL`、座標が有効かは関数の中で `isLocationValid` で決める（決まりを `izakaya-rules.ts` の1か所に保つ）。並びは表示順（`sort_order`、同じなら番号）。「0 件」の印（長すぎる語・誤ったタグの値・違うタグが 50 個を超える選び方）のときは、すべてのタグを読む1文だけを流し（タグの欄から選び直せるように。FR-004）、店・店のタグ・お気に入りは読まない（2026-12-07、T061 のレビューで、タグも読まなかったのを直した）。 **F13 から**: 店の文は番号の順（`ORDER BY id`）にし、loader が渡す種で `seededShuffle`（`app/lib/seeded-shuffle.ts`。種と番号から決まるかぎの順。絞った店は全店の並びの中の順のまま）に並べる。表示順（`sort_order`）は一覧の並びに使わない（上の「並びは表示順」は F12 までの記録）。
- **検索のパラメータ**（`app/lib/izakaya-search.ts`。純粋な関数）: 読むのは `locale`・`q[name_cont]`（最後の値）・`q[tags_id_all][]` だけ。店名は前後の空白を除き、`\`・`%`・`_` を `\` で逃がして `%…%` で囲み、`LIKE ? ESCAPE '\'` で渡す（SQLite の LIKE は ASCII の英字の大文字と小文字だけを同じに扱う。Q-009）。タグは `GROUP BY izakaya_id HAVING COUNT(*) = <選んだ違うタグの数>` の AND。番号とタグの値は `^[1-9][0-9]{0,8}$` の形だけを数にし、合わない値は、どの店にも当たらない条件（0 件）にする（条件を黙って広げない。C-021）。
- **詳細**（`getIzakayaDetail`）: 載せている店だけを `batch()` の1回（店・タグの2文）で読む。非表示・`place_id` の無い店・無い番号は、同じ `null`（呼ぶ側が同じ 404 にする）。
- **お気に入りの登録**（`app/lib/favorites.server.ts` の `addFavorite`）: 1つの `batch()` に、`INSERT INTO favorites … SELECT ?, id, ? FROM izakayas WHERE id = ? AND hidden = 0 AND place_id IS NOT NULL AND NOT EXISTS (…) ON CONFLICT (user_id, izakaya_id) DO NOTHING` と、お気に入りの番号を返す `SELECT`。持ち主はログイン中のユーザーだけ。続けて押しても同時に届いても1件に限り、エラーにしない（冪等。D-013）。`NOT EXISTS` は、既にあるときに番号の記録（`sqlite_sequence`）を進めないため（F3 のユーザーの作成と同じ形。同時の要求ですり抜けた分は `ON CONFLICT` が受ける）。存在しない店・載せていない店では行を作らず、404。
- **お気に入りの解除**（`removeFavorite`）: `DELETE FROM favorites WHERE id = ? AND user_id = ? RETURNING izakaya_id` の1文。本人の行だけ（他人の番号では何も消えず、見つからないのと同じ応答）。載せていない店のお気に入りも消せる。
- **マイページ**（`listProfileFavorites`）: 1文。本人の行だけを、載せている店に絞って、入れた日時の新しい順（同じなら番号の大きい順）。載せていない店の行は出さないが消さない（店が表示に戻れば出る）。
- **Workers Free の上限**（S-08・T7）: 一覧は約 185 店のカードをサーバーで描くので、F1〜F3 の画面より CPU を使う（Node での見積もりで、暖まった状態は中央値 4〜6ms、冷えた最初の1回は 22〜44ms。10ms への余裕が小さい）。loader の値を小さくした（3 節）うえで、staging で測って決める。合否の基準は、CPU の上限を超えたエラー（1102）が0件で、CPU 時間の中央値が 5ms 以下。1102 が1件でもあれば、本番に出す前に Nao が有料プランか一覧の作りの変更かを決める（結果は `docs/staging-checks.md` の F4）。D1 は一覧1回で約 1,000 行を読む（Free の1日 500 万行に対して余裕がある）。

### 旅程表の読み書き（F5。`specs/005-plans/`。R-02・R-03・R-04・R-05・R-11・S-05・S-06）

文は `app/lib/plans.server.ts`（と `plan-deletion.server.ts`）にあり、どれも `prepare().bind()` で値を渡す（`?1` から飛ばさずに番号を振る。D1 は使っていない番号があると引数の数を確かめて失敗する）。`$transaction`・ネストした書き込み・`CASCADE` は使わない。持ち主は、呼ぶ側が渡す `userId`（ログイン中のユーザー）だけで、要求の本文・クエリの値では指させない。載せている店は `hidden = 0 AND place_id IS NOT NULL`（`izakaya-rules.ts` の `isListed` と同じ決まり）。

| 操作 | 文（原子性の持たせ方） | 持ち主の条件と結果 |
| --- | --- | --- |
| 一覧（`listPlans`） | `SELECT` 1文。`WHERE p.is_public = 1 OR p.user_id = ?1`。未ログインは `?1` に `0`（どのユーザーにも当たらない）。カードの写真の `place_id` は、同じ文の副問い合わせ（並べた順で載せている店の1件目）で決める | 公開中と自分のものだけ。持ち主の番号は返さない（`mine` の真偽だけ） |
| 詳細（`getPlanDetail`） | `batch()` の1回に2文（旅程表1行、旅程表の店〈並び順。店名・載せているか・`place_id`〉）。載せていない店の `place_id` は文の中で `NULL` にする | 非公開で持ち主でないときに隠すのは loader（文は何も隠さない）。F17 から、loader は全店の `place_id` を外してブラウザに渡す（写真を出さないため。文は変えない） |
| 作成（`createPlan`） | `INSERT … RETURNING id` の1文 | 持ち主はログイン中のユーザー |
| 更新（`updatePlan`） | `UPDATE … WHERE id = ?1 AND user_id = ?2` の1文（名前・公開・説明・更新日時だけを変える） | 変えた行が 0 なら 404。更新の前に、持ち主の旅程表かを読む1文（`getOwnPlan`。編集の画面も同じ文）を置くのは、検証の失敗（422）より先に 404 を返すため。書く文も条件を持つ |
| 削除（`deletePlan`。F2） | `batch()` の1回に2文（旅程表の店 → 旅程表） | どちらの文にも `plans.user_id` の条件。`deleted: false` なら 404 |
| 店の追加（`addPlanItem`） | `INSERT INTO plan_items … SELECT … FROM plans p, izakayas i WHERE p.id = ?2 AND p.user_id = ?1 AND i.id = ?3 AND i.hidden = 0 AND i.place_id IS NOT NULL RETURNING id` の1文。位置は今の最大 + 1（無ければ 0。外した後の間が空いていても最後に入る） | 他人の旅程表・無い旅程表・無い店・載せていない店は、行が1つも作られず、同じ応答（種類は分けない） |
| 店を外す（`removePlanItem`） | `DELETE FROM plan_items WHERE id = ?1 AND plan_id IN (SELECT id FROM plans WHERE user_id = ?2) RETURNING plan_id` の1文。残りの位置は書き換えない（間が空いても順は変わらない） | 他人の行・無い行は何も消えず、404 |
| 並べ替え（`reorderPlanItems`） | `UPDATE plan_items SET position = (json_each の何番目か), updated_at = ? WHERE …` の**1文**。位置は 0 からの連番。`json_each` に、確かめた番号の並び（`JSON.stringify`）を渡す | 同じ文の `WHERE` に、「動かした行が、ログイン中のユーザーの旅程表の行」「送った件数が今の件数と同じ」「今の行のどれも送った番号に含まれる」を持つ。**組がちょうど同じときだけ**書き換える。変えた行が 0 なら、続けて読む1文（動かした行がログイン中のユーザーの旅程表にあるか）で、無ければ 404、あれば 409 を分ける |
| マイページ | Issue #69 で旅程表の節を外したので、旅程表は読まない（loader はお気に入りの1文〈F4 の `listProfileFavorites`〉だけ。F5 から Issue #69 までは `listProfileLists` が `batch()` の1回に2文で読んでいた） | — |
| 旅程表を選ぶ欄（`ownPlanOptionsStatement`） | F15 から、居酒屋の詳細の loader が**ログイン中だけ**流す（`SELECT id, name FROM plans WHERE user_id = ?1 ORDER BY created_at DESC, id DESC`）。店の読み取りと並べて読む（`Promise.all`）。F5〜F14 は居酒屋一覧の `batch()` の5つ目の文だった（下の記録） | 自分の旅程表だけ。プルダウンは一覧の上に1つだけで、店ごとには持たない（C-024。各カードに描くと、旅程表の数に比例して描画の CPU が増え、Workers Free の上限に当たる見込みだったため。R-12）。「0 件」の印のとき（`search.none`）は流さない |

- **追加・外す・並べ替えは、どれも1つの文で、文の中に持ち主の条件を持つ**。先に読んで確かめてから書く形にしない（読んだ後に変わりうるため）。結果の行数（`RETURNING`・変えた行の数）で、本人の行だったかを決める。応答を決めるために前に読む文（更新の 404 と 422 の順、並べ替えの 404 と 409 の区別）はあるが、書く文が持ち主の条件を持つので、読んだ後に変わっても他人の行は変わらない。
- **並べ替えが1文でよい理由**（R-04）: 1つの `UPDATE` 文は、途中で失敗しても一部だけ書き換わらない（`batch()` は要らない）。位置を一意にしないので、書き換え中に重なっても失敗しない。「文が失敗しても位置が変わらない」ことは、テストで一時的なトリガー（`RAISE(ABORT)`）を置いて確かめる。
- 日時は `toDbDateTime`。行を変える文は `updated_at` を今にする（作成・店の追加・並べ替え・更新）。
- 失敗の種類は `ActionFailure`（F7。`app/lib/action-failure.ts`。F5 の `PlanFailure` は、その別名として `app/lib/plans/rules.ts` に残す）で、コードの中で分けて持つ（`validation`・`unauthenticated`・`not_found`・`conflict`・`invalid`・`network`・`server`）。無い・他人の・載せていない（`not_found`・`invalid`）は区別しない（FR-004）。
  - ブラウザの `clientAction` は `runServerAction(serverAction)` で包む（お気に入りの2つ・名前・旅程表の作成と更新・削除・店を外す・並べ替え。削除と店を外すは、今の画面への 303 を履歴に足さない `runServerActionOnSamePage`）。返した値（200・401・404・409・422）はそのまま、投げた値は `classifyThrown` で分ける: リダイレクト（300〜399）・400〜499・画面の移動での取り消し（`AbortError`）は投げ直す（React Router に任せる）。`TypeError`（`fetch` が届かない）と、`cause` が `TypeError` の `Error`（応答の途中で切れた）は `network`。500 以上のエラーの応答と、ほかの `Error`（本番で中身を消した `Unexpected Server Error`）は `server`。失敗はどの経路も `{ ok: false, error: "network" | "server" }` の1つの形で返し、画面はエラーページに替わらない。
  - 送った後の loader の読み直しは、`actionResult` が失敗の値（`network`・`server`・`unauthenticated`。`isFailedActionResult`）なら止める（root・作成と編集の画面・旅程表一覧・詳細・マイページの `shouldRevalidate`）。電波が無いと読み直しも失敗し、結局エラーページになるため。
  - 帯に出す文は `noticeKeyFor(operation, failure)`・`noticeForActionResult`（`app/lib/action-notice.ts`。純粋な関数）が決める。`validation` は帯に出さず欄の下（5 節）。旅程表の作成・編集・削除・店を外すは、画面が動き出した後は `useFetcher` の `fetcher.Form` で送り（成功の 303 は今どおり移る）、422 は今の画面のまま欄の下に、通信とサーバーの失敗は入れた値を残して帯に出す（S-04。JavaScript が無いときは今のふつうの送信）。
  - 店の追加（`parseAddItem`）は、旅程表を選んでいない（`plan_required`。`flash=alert:izakaya_plans_plan_required` を欄の下に出す）と、ほかの形の誤り・無い・他人の・載せていない（`invalid` ほか。どれも同じ `flash=danger:izakaya_plans_create_failure`）を分ける（S-02・R-08）。
- Workers Free の上限（T7）: 居酒屋一覧にプルダウンを1つ足した分と、旅程表の一覧・詳細の CPU は、`specs/005-plans/research.md` の R-12 で見積もった。staging での測定は、マージの後に `docs/staging-checks.md` の F5 に書く（旅程表の詳細・一覧とも、見積もりは暖まった状態で 1〜2ms。居酒屋一覧は、旅程表 10 件のログイン中で、2026-12-12 に計った見込みが F4 の一覧 + 0.4〜1.1ms、遅い1割 約 4〜8ms〈R-12。各カードにプルダウンを描く形は基準を超えたので、一覧の上に1つにした。C-024〉）。D1 の読み取りは、旅程表の一覧・詳細・マイページとも1回（詳細は `batch()` の2文）。

### クチコミの読み書き（F23。`specs/023-izakaya-reviews/`。data-model.md の 3、research.md R-03・R-05・R-06・R-12・S-03 の D）

文は `app/lib/reviews.server.ts` にあり、どれも `prepare().bind()` で値を渡す。`$transaction`・ネストした書き込み・`CASCADE` は使わない。持ち主は、経路が渡すログイン中のユーザーの番号だけで決める。

| 操作 | 文（原子性の持たせ方） | 持ち主の条件と結果 |
| --- | --- | --- |
| 詳細の一覧と件数（`reviewListStatements`） | 詳細の `batch()`（店・タグ）に2文を足す: `COUNT(*)` と、新しい順（`ORDER BY id DESC`）の 50 件（`LIMIT`）。自分の行かは文の中で決め（`CASE WHEN user_id = ?2 THEN id END`）、`user_id`・他人の行の番号・`request_id`・`created_at` は選ばない | 見ている人の番号はログインしていなければ `0`（どの行にも当たらない）。店の文が0行なら 404（クチコミの文の結果は使わない） |
| 書く（`createReview`） | `batch()` の1回に3文: 条件をすべて文の中に持つ `INSERT … SELECT … ON CONFLICT (user_id, request_id) DO NOTHING RETURNING id`（載せている店・同じ人の同じ `request_id` の行が無い・その人のその日〈日本時間〉に残っている行が 10 未満）と、作れなかったときの理由を分ける2つの `SELECT`（同じ `request_id` の行・載せている店か） | 持ち主はログイン中のユーザー。表示名は同じ文の中で `users.name` から写す（要求の値の名前は読まない）。結果は `created`・`duplicate`（1回目と同じ成功）・`conflict`・`not_found`・`limited` |
| 本人が消す（`removeOwnReview`） | `batch()` の1回に3文（F25）: おぢのベクトルの行を消す文（本人の行だけ）→ ベクトルの版を上げる文 → `DELETE FROM izakaya_reviews WHERE id = ?1 AND user_id = ?2 RETURNING id`。行ごと消す | 他人の・無い・もう消した番号は0行で、どれも同じ 404 |

- **1日の上限**（1人1日10件。`REVIEW_DAILY_LIMIT`）は、その日（日本時間。`app/lib/oji/day-jst.ts` の `dayJst`）に書いて**残っている行**の数で数える。消したクチコミは行ごと無いので数えず、消せば枠が戻る（S-03 の D）。読んでから書く形にせず、書く文の条件で守る（D1 は文を1つずつ流すので、1つの文の中の数え上げと書き込みの間にほかの書き込みは入らない。一意の索引は同時に届いた2つの守り）。経路は今の時刻を1回だけ取り、日付と日時の両方に使う。
- **消したクチコミは行ごと消す**（物理削除。本人も運営も。S-03 の D）。消した印の列も、後から消す定期の処理も無い。行を変える文は無い（編集は作らない）ので、`updated_at` は作ったときの日時のまま。`izakaya_reviews` を参照するのは、西成おぢの検索用のベクトル（`oji_review_embeddings`。F25）だけで、消すときは同じ `batch()` で先にベクトルの行を消す。店を非表示にしても、クチコミの行は消さない（店を戻せばまた出る）。
- **運営が消す**のは管理の画面でなく、手順書 [operations/review-removal.md](operations/review-removal.md) で Nao の PC から、ベクトルの行を消す文・版を上げる文・`DELETE FROM izakaya_reviews WHERE id = <番号>` の3つをこの順に流す（F25）。乱用の調べに要るときだけ、消す前にそのクチコミの日付と、同じ人が書いて残っているクチコミの件数を記録する（書いた人の番号そのもの・本文・名前は記録に写さない）。
- **ユーザーを消す機能は今は無い**。作るときは、`izakaya_reviews.user_id` の参照が `NO ACTION` なので、先にその人のクチコミの行を消す（か、書いた人の結び付けを外す）文を、ユーザーの行を消す文より前に同じ `batch()` に入れる（F23 の plan の「見送ったこと」）。

### チェックインの読み書き（F24。`specs/024-izakaya-checkins/`。data-model.md の 3、research.md R-04・R-05・R-14）

文は `app/lib/checkins.server.ts` にあり、どれも `prepare().bind()` で値を渡す。持ち主は、経路が渡すログイン中のユーザーの番号だけで決める。

- **書く**（`createCheckin`）: 1つの `batch()` に、書く文1つ（`INSERT … SELECT … ON CONFLICT (user_id, izakaya_id, visit_day) DO NOTHING RETURNING id`）と読む文3つ（その日もう済みか・店が載っていて座標が有効か・本人のこの店の回数と最後の日）。条件（載せている店・座標が有効〈`location_fetched_at` が 30 日の境より新しい。`izakaya-rules.ts` と同じ境で、`toDbDateTime` の形の文字で比べる〉・その日の本人の行が 30 未満・1店1日1回）はすべて書く文の中に持つ（読んでから書く形にしない）。結果は、作った → `created`、その日もう済み → `already`（上限より先）、載っていない → `not_found`、座標が無い → `no_location`、残りは上限 → `limited`。
- **1日**は日本時間の朝5時区切り（`visitDayJst`。4:59 までは前の日）。経路は今の時刻を1回だけ取り、日付と日時の両方に使う。
- **回数**: 一覧・マイページは `SELECT izakaya_id, COUNT(*) … WHERE user_id = ?1 GROUP BY izakaya_id`（出す店に絞って返す）、詳細は本人のその店の `COUNT(*)`・`MAX(visit_day)`・今日の有無。ログインしていなければ文を流さない。
- **取り消しと編集は無い**（行を変える文は無い）。**運営が消す**のは手順書 [operations/checkin-removal.md](operations/checkin-removal.md) で、本人の問い合わせを受けて Nao の PC から `DELETE FROM izakaya_checkins WHERE user_id = <番号>`（店を絞るときは `AND izakaya_id`）を流す。`izakaya_checkins` を参照するテーブルは無い。
- **ユーザーを消す機能を作るとき**は、`izakaya_checkins.user_id` の参照も `NO ACTION` なので、先にその人のチェックインの行を消す文を同じ `batch()` に入れる。

### おぢの相談の記録を見る（F10。`specs/010-oji-consult/`。FR-021〜FR-023）

- 相談の記録（`oji_consultations`・`oji_consultation_turns`・`oji_recommendations`）は、乱用やおかしなおすすめを後から調べるための証跡。利用者に見せる画面と、管理の画面は作らない。Nao が必要なときに D1 で直接見る（FR-023）。
- 記録にメール・Google の ID・緯度経度・IP・セッション ID・Cookie は入らない（FR-022。`test/db/oji-records.test.ts` で確かめる）。見た結果（質問・答え・理由の文）を PR・Issue・リポジトリの記録に写さない。
- 書く文はどれも、文の中にその人の進行中の相談の条件（`user_id` と `status = 'in_progress'`）を持つ。おすすめの記録と相談の終わりは1つの `batch()` で書く（`app/lib/oji/consultations.server.ts`。data-model.md の 3）。回数の上限は、その日の数を数える条件を持つ1本の `INSERT … SELECT` の文で守る（R-03。data-model.md の 3）。
- F11 で足した文（`specs/011-oji-variety/data-model.md` の 3）も、どれも文の中に持ち主（`user_id`）の条件を持つ。きまぐれの持ち分は、進行中・ふつうの相談・1問目が未回答の条件を持つ1つの `UPDATE`（`kind = 'pick'` にする）、「ほかの店も」の回の持ち分は、`status = 'recommended'` と `others_count = round - 1` の条件を持つ1つの `UPDATE` で取り、変わった行の数で二重送信を見分ける。答えの記録とふつうの相談の終わりの文は `kind = 'normal'` の条件を持つ（きまぐれにした相談を答えで変えない）。きまぐれの失敗の後始末は、kind で絞らない `settleConsultation` で `failed` にする。「ほかの店も」の店は、`recommended` の相談で、同じ店がまだ記録されていないときだけ足し（`position` は文の中で決める）、回数とトークンは持ち主だけを条件に足す（`batch()`。失敗しても相談は `recommended` のまま）。前回の相談の質問は、相談の行を作る前に、同じ人・同じ言語・断っていない最新の相談の質問を1つの文で読む（索引は足していない）。`variety_json` に入るのは選んだ値の名前だけで、文の本文とユーザーの値は入らない。
- 記録を決めた期間で消す定期の処理は作らない（FR-023。目的が無くなったら消す。目的と期間はプライバシーポリシーに書く）。
- 直近の相談の結果を見る文（quickstart.md の 8。本番は `--env production`）:

  ```sh
  pnpm exec wrangler d1 execute DB --env staging --remote --command "SELECT status, counted, day_jst, gemini_calls, input_tokens, output_tokens FROM oji_consultations ORDER BY id DESC LIMIT 5"
  ```

### 番号の振り方と日時の形

- 番号は `INTEGER PRIMARY KEY AUTOINCREMENT`。旧 DB の行は旧番号のまま、新しい行は番号の記録（`sqlite_sequence`）の続き。消した番号は使わない。取り込みは、番号の記録を旧 DB の続き（移行データのレポートの「新しい番号の振り始め」）まで上げる（S-04）。
- 日時は `+00:00` 付きの ISO 8601（ミリ秒まで。`app/lib/db-datetime.ts` の `toDbDateTime`。Prisma の D1 アダプターと同じ形）。同じ形なので、文字列の大小が時刻の前後と一致し、SQL の比べる条件に使える。旧 DB のマイクロ秒はミリ秒に切り捨てる。

### 書く処理の決まり（F3〜F6 も従う）

- **行を変える処理は、更新日時を今の時刻にする**（取り込みのやり直しが、新しいサイトで変えた行を上書きしないため。S-04）。例外と、取り込みの補足は次のとおり。
  - 例外: 取り込みが店の確認のテーブルから書く `place_id`・`sheet_place_id`・非表示と、定期の処理が書く自前の管理の値（座標・取得日時・問い合わせ日時・確認の結果）は、更新日時を変えない。
  - 例外: 取り込みが店とタグの組（`izakaya_tags`）を足す・外すときは、店の更新日時を変えない（組の行は日時を持たない。F2 の新しい店のタグと、F12 の旧番号の店のタグ）。
  - 取り込み（F12）が店の確認のテーブルから旧番号の店の紹介文を書くときは、更新日時を取り込みの時刻にする（新しいサイトで変えた行として扱い、後の `--data` が上書きしないように）。紹介文は改行の形と前後の空白をそろえて DB の値と比べ、違う店だけを書く（Excel を通しただけでは書かない。`specs/012-place-sheet-tags/research.md` の R-02）。
  - 取り込み（F12）は、`.migration/tags.csv` の名前のうち DB に無いものだけを `tags` に足す（ファイルの順に表示順の最後へ。作成日時と更新日時は取り込みの時刻。番号は番号の記録の続き）。今あるタグは消さず、名前も表示順も変えない。
- **利用者の操作で行を変える・消す文は、子の文にも持ち主の条件を付ける**（D1 の `batch()` は、0 行しか変えない文があっても巻き戻さないので、親の文だけに条件を付けると、他人の子の行が変わるため。憲法 III）。手本は `app/lib/plan-deletion.server.ts` の `deletePlan`（旅程表の店 → 旅程表を1つの `batch()` で。どちらの文にも `plans.user_id` の条件）。F5 の追加・外す・並べ替え・更新は、どれも1つの文の中に持ち主の条件を持つ（上の「旅程表の読み書き」）。F3 の名前の更新は、ログイン中のユーザーの番号を `WHERE id = ?` に入れた1文（`app/lib/auth/profile.server.ts`）、ログアウトの削除は、その要求の Cookie のハッシュの行だけを消す1文。
- 新しく作る行の持ち主は、ログイン中のユーザーにする。検索などのパラメータは許可したものだけを読む。店名検索は LIKE のワイルドカードをエスケープし、前後の空白を除く（CLAUDE.md）。
- 座標と取得日時（`lat`・`lng`・`location_fetched_at`）は、3つとも有るか3つとも無い。いつも1つの文で書くか消す（FR-005）。

### マイグレーション

- 作り方は CLAUDE.md の「D1 のマイグレーション」（`prisma migrate diff` は、失敗しても空の出力で正常終了することがあるので、出力に `CREATE`・`ALTER` などがあることを確かめる）。
- **テーブルの作り直し**（`DROP TABLE` を含むもの）には、`scripts/lib/redefine-guard.ts` の決まった文を付ける: 前に番号の記録を取っておく1文、後ろに番号の記録を戻す3文と、参照の壊れでマイグレーションごと失敗させる3文（R-04）。作り直しは番号の記録を「今ある最大の番号」に戻し、消した番号をもう一度使ってしまうため。
- CI の検査（`node scripts/check-migrations.ts`。R-03）: 道具が動くか、`migrations/` が一時の DB に当たるか、スキーマとマイグレーションの食い違い、参照の動作が `NO ACTION` か、`DROP TABLE` を含むファイルに決まった文がそろっているか。`scripts/check-forbidden.sh` は `$transaction`・`onDelete: Cascade`・`ON DELETE CASCADE` などを見つける。
- テスト: `test/helpers/migrate-to.ts` で作り直しの直前の版まで当て、合成の行（消した番号を含む）を入れてから残りを当て、行の数・子の行が指す親・`PRAGMA foreign_key_check`・番号の記録を確かめる（手本は `test/db/migrations.test.ts`）。
- デプロイは、マイグレーションの後に参照を確かめてから、コードを出す（12 節）。
- **0004（F11）は手で書いた**: `prisma migrate diff` は、既定値つきの NOT NULL の列（`kind`・`others_count`・`round`）のために `oji_consultations` と `oji_recommendations` の作り直しを出した。Nao が承認したのは「足すだけの5列、作り直し無し」なので、`ALTER TABLE … ADD COLUMN` の5つだけを手で書き（SQLite の `ADD COLUMN … NOT NULL DEFAULT` は既存の行に既定値が入る）、`check-migrations.ts` の食い違いの検査で `schema.prisma` と一致することを確かめた（`specs/011-oji-variety/tasks.md` の T010 の記録）。0003 と同じく、入れたら戻せないが、足すだけなので F10 のコードのままでも動く。
- **0005（F23）**は `prisma migrate diff` の出力のまま（`CREATE TABLE "izakaya_reviews"` と索引3つ〈一意の索引1つを含む〉。`DROP` は無く、作り直しの決まった文と `test/helpers/migrate-to.ts` のテストは要らない）。新しいテーブルが今のテーブルを参照するだけなので、F22 までのコードのままでも動く。入れたら戻せないが、足すだけ。D1 のマイグレーションを含むので、staging に出すのは main に入れた後（12 節）。

### 店の表示と座標の決まり（`app/lib/izakaya-rules.ts`）

| 決まり | 中身 | 使う機能 |
| --- | --- | --- |
| 一覧などに出す店 | 非表示でなく、`place_id` がある。一覧・詳細・お気に入りの登録・マイページの SQL の条件も同じ（F4）。F5 の旅程表も同じ条件を SQL の中に持つ（店の追加は載せている店だけ。詳細は載せていない店を「今は見られない店」として出し、`place_id` を返さない〈F17 から、詳細の loader は全店の `place_id` を外す〉。カードの写真は載せている店の1件目。14 節） | F4（一覧・詳細・地図・近い10件・お気に入り・マイページ）、F5（旅程表に入った店の見せ方） |
| 座標が有効 | 取得から 30 日まで（過ぎた座標は、消える前でも無いものとして扱う）。F4 の一覧の loader は、有効な座標だけをブラウザに渡す（期限切れは `null`。座標は表示のためで、ブラウザの保存には置かない） | F4（地図・近い10件）、定期の処理 |
| 座標を取り直す店 | `place_id` があり、座標が無いか取得から 20 日を過ぎ、前の問い合わせから1日たった | 定期の処理 |

- 日数と件数（30 日・20 日・1 日・1回 10 店）は、このファイルの1か所に置く。
- Google の規約: 無期限に保存するのは place_id と自前のデータだけ。座標は取得から 30 日まで。写真・住所・営業時間・Google が返す店名は保存もキャッシュもしない。

### `place_id` と `sheet_place_id`

- `sheet_place_id`: 店の確認のテーブルで Nao が選んだ place_id。取り込みだけが書く。テーブルの値がこれと違うときだけ、取り込みが `place_id` を書き直す（そのとき座標と確認の結果も消す）。新しい店（旧 DB に無い店）は、これをキーに同じ店と見なす（S-05）。
- `place_id`: 今使う ID。定期の処理が、Google が返す新しい ID に置き換える。ほかの店の `place_id` か `sheet_place_id` と同じになるときは置き換えず、`place_id_status` を `conflict` に、Google に無ければ `not_found` にする。Nao は `pnpm migrate:import <対象> --check` で、問題のある店の数と番号を見る。
- どちらも一意（NULL は何件でもよい）。

### 定期の処理（Cron）

- staging と本番だけ、毎時 23 分（UTC）。`workers/app.ts` の `scheduled` が `workers/location-refresh.ts` の `refreshLocations` を呼ぶ（9 節）。
- 1回の流れ: 座標の更新（F2。下）の後に、期限切れのセッションの削除（F3。`workers/session-cleanup.ts`）、おぢのベクトルを揃える（F25。`workers/oji-embeddings-sync.ts`。ハッシュが変わった・無い店とクチコミを1回に20件まで作り、元が消えた行を消し、変えたら版を上げる）、自由に聞くの文を消す（F25。`workers/oji-free-cleanup.ts`。最後の往復から1時間を過ぎた相談の質問・答え・理由を3文の `batch()` で消す）を呼ぶ（`workers/scheduled.ts` の `runScheduledJobs`。どれかが失敗しても、ほかを動かす）。座標の更新は、30 日を過ぎた座標を消す（キーが無くても）→ キーが無ければ終える → 取り直す店を 10 店まで選ぶ（座標の無い店 → 取得の古い順 → 番号の順）→ 店ごとに順に Place Details (New)（項目は `id,location` だけ）→ 店ごとに1つの `UPDATE` で書く（`batch()` にまとめない。1つの店の失敗で、ほかの店の結果と問い合わせ日時を消さないため）。上限（quota）とキーの拒否（denied）では、その店から先を書かずに終える。
- 書く文は、選んだときの `place_id` のままの店だけに当たる（その間に取り込みが選び直した店に、前の店の座標を書かない）。
- 期限切れのセッションの削除（F3）: 1文（`expires_at` が今以前の行を、期限の古い順に 1,000 行まで消す。残りは次の回）。D1 の失敗は `ok: false` で終え、例外を投げない（8 節）。R-20。
- Workers Free の上限: 1回に外部への問い合わせ 23 まで（Google 10・D1 13。セッションの削除の1回を含む。上限は 50）、CPU は数 ms の見込み、Cron は2つ（R-11）。
- Google の呼び出し口は `app/lib/google-places.ts`（`getPlace`・`searchText`。要る項目だけを頼み、時間切れは 5 秒、やり直さない。結果にキー・応答の本文・URL を入れない）。

### 移行の道具と合成データ

| 場所 | 中身 |
| --- | --- |
| `scripts/legacy-db/` | 旧 DB の調査と書き出し（Nao の PC） |
| `scripts/migrate/` | 移行データを作る（`pnpm migrate:local`）、place_id の付与と店の確認のテーブル（`pnpm migrate:places`）、取り込み（`pnpm migrate:import <local\|staging\|production>`）。F12 で、テーブルの旧番号の行のタグと紹介文、`.migration/tags.csv` でタグを足すこと、`--check` の取り込みの見込みを足した。手順は `scripts/migrate/README.md` |
| `scripts/seed/` | 合成データ（`pnpm db:seed`・`pnpm db:reset`。手元の D1 だけ） |

- 取り込みは、Nao の PC で SQL のファイル（`.migration/` の下）を作り、`wrangler d1 execute --file` で1つのまとまりとして当てる（途中で失敗すれば何も残らない。S-02）。DB の状態に依る確かめは、同じファイルの中の検査のテーブル（`_import_guard`）で行う。staging と本番には、D1 の編集だけの期限つきの API トークンで書く（画面で入力し、保存しない。S-03）。
- 移行データと、それから作ったファイルは `.migration/` の下だけに置き、使い終わったら消す。画面とログには件数・番号・合否・理由だけを出す。
- 合成データは、取り込みと同じ関数で入れる（DB の印は `synthetic`）。F3〜F6 の E2E と画面の撮影の土台（S-07）。手元の D1 に入れるのは、F4 の分（有効な座標のある店・店名に `%`・`_`・`\`・全角英字を含む店・合成のユーザー1の載せていない店のお気に入り）を足した `SYNTHETIC_SEED_DATASET`。F2 の移行のテストが使う `SYNTHETIC_DATASET` は変えない（R-16）。

## 変更の履歴

| 版 | 日付 | 内容 |
| --- | --- | --- |
| 0.1 | 2026-12-05 | F1 の plan から作成 |
| 0.2 | 2026-12-05 | F1 の実装と突き合わせた。入口の順序を `workers/handler.ts` に分けたこと、写真の背景の作り、計測の作り、CI の e2e、撮影の保存先を足した。独立したコードのレビューを受けて、他のオリジンからの要求の 400（D-029）、失敗のログに 4xx を出さないこと、言語の切り替えの `#`、計測の F4 への注意を足した |
| 0.2.1 | 2026-12-05 | P0 の外部の準備で決まったことを写した: Maps のブラウザ用キーは secret からサーバーが HTML に入れる、Firebase のプロジェクトは staging と本番で分ける（7 節・9 節）。F1 の staging での確認の結果: `console.log` の行に要求の URL が付くので、ログに残してはいけない値を URL に載せない（8 節）|
| 0.3 | 2026-12-06 | F2 の実装と突き合わせた。14 節（データ）を作り、13 節のスキーマを移した。2 節（ディレクトリ）、8 節（定期の処理のログ）、9 節（Cron と secret）、11 節（CI とテストの D1）、12 節（デプロイの参照の確かめ）を直した |
| 0.4 | 2026-12-07 | F3 の実装と突き合わせた。認証と CSRF を「方針だけ」から作ったものにした（7 節の CSRF・Cookie・中継の応答のヘッダー〈`Referrer-Policy: no-referrer`。憲法 v1.0.3〉・Firebase の Web API キーの制限、13 節の認証）。1 節（図に入口の口と D1 のセッション）、2 節（`app/lib/auth/` と `workers/` の新しいファイル）、3 節（入口の順序を中継・CSRF・入口の口の6段にし、D-029 の 400 を 403 に置き換え、ログインしていない訪問者には問い合わせないこと）、4 節（R20〜R22・R30〜R33 と `/auth/session`・`/__e2e/login`・`/__/auth/*`）、5 節（ヘッダー・アプリ内ブラウザの案内・ブラウザ側の知らせ）、8 節（`auth` と `session-cleanup` の行、D1 の失敗の行）、9 節（Firebase の `vars` と secret、e2e のテスト用ログイン）、10 節（ログインの page_view と referrer）、11 節（テスト用ログインとビルドの出力の検査）、12 節（デプロイのビルドの検査）、14 節（`sessions`、要求の中で Prisma を使わないこと、Cron の外への問い合わせを 22 から 23 に）を直した |
| 0.5 | 2026-12-07 | F4 の実装（US1〜US6）と突き合わせた。居酒屋の一覧・詳細・お気に入り・マイページのお気に入り・地図・近い10件を足した。1 節（Places UI Kit は pre-GA で、表示できないときは代替の画像）、2 節（F4 のファイルと `app/lib/google/`、`workers/legacy-location.ts`）、3 節（入口の 0 番〈`lat`・`lng` を外して 302。ログの行を出さない〉、ログインしていなくても一覧・詳細は D1 を読むこと、loader の一覧、`shouldRevalidate`）、4 節（R05〜R09 と `lat`・`lng` の行）、5 節（店のカード・写真の部品と代替の画像・ハート・地図・開閉の欄・ブラウザ側の知らせ）、6 節（店名・タグ・紹介文は `lang="ja"`、Maps を読み込んだページの言語の切り替えは読み込み直す）、7 節（Maps のキーの守りは、リファラーと API の種類の制限で、日次の上限は設けない）、8 節（座標を URL に載せない方式、入口の 0 番のログ）、9 節（`MAPS_BROWSER_KEY`・`MAPS_MAP_ID`）、10 節（`page_location` を `locale`・`q[name_cont]`・`q[tags_id_all][]` だけに絞る）、11 節（Google の差し替えとビルドの検査）、13 節（お気に入りの経路は要ログインで、loader が 404 を投げる画面の経路）、14 節（要求の中で Prisma を使わないこと、一覧・詳細・お気に入りの文、Workers Free の CPU の見積もり）を直した。差分台帳は C-015・C-003・D-031・C-021 を足した・書き足した（v0.14） |
| 0.6 | 2026-12-12 | F5 の実装と突き合わせた。旅程表の一覧・作成・詳細・編集・削除と、店の追加・外す・並べ替えを足した。2 節（`app/lib/plans/`・`plans.server.ts`・`plans-request.server.ts` と、F5 の経路・部品のファイル）、3 節（旅程表の loader、持ち主の番号と載せていない店の `place_id` を渡さないこと、並べ替えの送信の後に root と詳細の loader を呼び直さない `shouldRevalidate`）、4 節（R10〜R19 の中身と、F5 の経路の作り〈画面の経路、422 を action を持つ経路の部品が描くこと、並べ替えの `clientAction`〉）、8 節（並べ替えの D1 の失敗だけ、エラーの文を出さない1行）、14 節（旅程表の書く文: 追加・外す・並べ替え・更新はどれも1つの文で、文の中に持ち主の条件。並べ替えは組がちょうど同じときだけ書き換え、0 行なら続けて読む1文で 404 と 409 を分ける。削除は `deletePlan` の `batch()`。マイページは `batch()` 1回。居酒屋一覧の `batch()` に、ログイン中だけ旅程表の1文を足した〈プルダウンは一覧の上に1つ。C-024〉）を直した。テーブルとマイグレーションは足していない。差分台帳は C-022・C-023・C-024 を足した（v0.17） |
| 0.7 | 2026-12-12 | F6 の実装（US1・US2）と突き合わせた。居酒屋の詳細の写真の場所を Places UI Kit の詳しい版（`gmp-place-details`）にし、曜日ごとの営業時間を出した。カードの写真の部品から評価・種類・価格帯を外した。1 節（詳しい版も pre-GA で、Advanced 版は使わない）、2 節（`app/lib/google/place-elements.ts`）、5 節（写真の部品の子の組〈カードは写真・営業中かどうか・帰属、詳細は写真・曜日ごとの営業時間・帰属〉と、代替の画像に替わるときの枠ごとの作り直し）、11 節（偽の `gmp-place-details`・`gmp-place-opening-hours`、箱の印 `e2e-place-details`、`placeElements` の意味と `placeElementKinds`）を直した。テーブルとマイグレーションは足していない。差分台帳は v0.19 |
| 0.8 | 2026-12-12 | F8 の実装（US1〜US4）と突き合わせた。居酒屋一覧を最初の10件で始め、「次の10件を表示」で10件ずつ足す段階表示にした（C-025）。2 節（`izakaya-list-more.ts`・`izakaya-list-more.tsx` と、`izakaya-search.ts`・`analytics-location.ts` に足した関数）、3 節（「次の10件を表示」は `defaultShouldRevalidate: false` の `navigate` で、root と一覧の loader を呼ばない。経路の `shouldRevalidate` は変えていない）、4 節（R05 の `shown`。読み方・10件に戻る移動と残す移動）、5 節（一覧の段階表示〈件数の文とボタン・カードの `id` と `scroll-margin-top`・押した後のフォーカス〉、写真の部品は出しているカードの数まで、地図のピンは `shown` によらず条件に合う全店で、押しても立て直さない）、7 節（費用の守りを、2026-12-05 の決定〈Maps JavaScript API の地図の読み込みと Places UI Kit にだけ日次クォータ。値は Nao。予算のアラートは必須〉に合わせた。2026-11-14 の「日次の上限は設けない」が残っていた）、10 節（page_view は計測に送る URL が変わったときだけ送る。canonical と og:url から `shown` を除く）、11 節（E2E の範囲に一覧の段階表示）を直した。テーブルとマイグレーションは足していない。差分台帳は v0.20 |
| 0.9 | 2026-12-13 | F7 の実装（US1〜US5）と突き合わせた。5 節（知らせの2つの場所〈ヘッダーの下と画面の下の帯〉と欄の下の理由・残りの文字数・色の種類・送信中のボタンの `aria-disabled`）、6 節（辞書のキーの名前の付け方と、キーで引くキーの確かめ）、7 節（お気に入りと名前で、本文を読んでからログインを確かめる順と 401）、11 節（通信とサーバーの失敗の E2E: `setOffline` と経路の先読みの待ち方）、13 節（ログインの失敗の分け方と、要ログインの誘導の理由 `session_expired`）、14 節（`ActionFailure` と `runServerAction`・読み直しを止める決まり・店の追加の分け方）。2〜4 節も合わせた: 2 節（F7 のファイルと、`client-flash.tsx` の `ActionNoticeProvider`）、3 節（失敗の値の後に loader を呼び直さない決まり）、4 節（R08・R09・R12・R15〜R19・R22 の応答、F5 の経路の作りの 422〈JavaScript があるときは今の画面の欄の下〉と並べ替えの `clientAction`、「F7 で変えた応答」） |
| 0.10 | 2026-12-15 | F9 の実装（US1〜US4・US6）と突き合わせた。5 節（見た目の値と部品の決まりの正を `docs/design.md` にした。暗い配色だけ〈`:root` の1組、`color-scheme: dark` と `theme-color`、`dark:` を使わない〉、書体〈見出しは RocknRoll One〉、ナビ〈`BottomNav` の2つの描き方、`navItems`、`--nav-offset`、入力中に隠す〉、ヘッダーはサイト名と JP/EN だけでログアウトはマイページへ、ログインの入口は Google のログインを始めるのが `/login` のボタンだけ、ログインの画面の紹介のスライド、トップの入口のカードは写真を使わない、写真の部品を暗い側に固める、地図の `colorScheme: "DARK"` と Map ID のダーク用のスタイル、画面の下の帯の `bottom` と `scroll-padding-bottom` に `--nav-offset`）、2 節（`bottom-nav.tsx`・`login-intro.tsx`・`nav-items.ts`、root の下のナビ）、4 節（R32 のログアウトのボタンはマイページ）、11 節（画面の撮影はスマホとパソコンの幅 × 日本語と英語）、13 節（ログインの流れはログインの画面のボタンから）を直した。テーブルとマイグレーションは足していない |
| 0.11 | 2026-12-17 | F10 の実装（US1〜US4）と突き合わせた。4 節（相談の2つの口 `POST /oji/consultations`・`POST /oji/answers`）、7 節（`GEMINI_API_KEY` はサーバーだけが持つこと、Gemini に送る値と送らない値、CSP を変えていないこと）、8 節（ログの `type: "oji"` の1行）、9 節（`GEMINI_MODEL` と `GEMINI_API_KEY`、キーが無いときの「おぢは休み」、回数の上限の定数）、11 節（Gemini の差し替えと、ビルドの出力の検査の Gemini の項目）、14 節（相談の記録の3つのテーブルとマイグレーション 0003、書く文の持ち主の条件、消す処理を作らないこと。記録の見方の欄は Phase 7 で足したもの）を足した |
| 0.12 | 2026-12-19 | F11 の実装（US1〜US6）と突き合わせた。4 節（`POST /oji/pick`・`POST /oji/others` を足し、相談の2つの口の変更〈おまかせの文・反応の一言・`othersLeft`・きまぐれの相談への 409〉と1人1日の上限10回を書いた）、7 節（Gemini に足して送る値、考える量 low と出力の上限、上限10回と近道を数えないこと、CSP を変えていないこと）、8 節（ログの `step` の `pick`・`others` と `result` の `none`・`exhausted`）、9 節（上限10回と「ほかの店も」の回数の定数）、11 節（相談の始めに選ぶものの差し替えと、Gemini の差し替えの目印の答え、ビルドの出力の検査の F11 の項目）、14 節（足した5列とマイグレーション 0004 を手で書いたこと、F11 の文の持ち主と持ち分の条件）を直した |
| 0.13 | 2026-12-19 | F12 の実装（US1〜US5）と突き合わせた。14 節の書く処理の決まり（更新日時の例外と取り込みの補足に、店とタグの組は店の更新日時を変えないこと、取り込みが旧番号の店の紹介文を書くときは更新日時を取り込みの時刻にすること、`tags.csv` のタグを足すこと）と、移行の道具のテーブル（F12 で足したもの）を直した。テーブルとマイグレーションは足しておらず、Worker のコードは変えていない |
| 0.14 | 2026-12-19 | F13（一覧のランダムな並び。C-032）の実装と突き合わせた。4 節の R05（種 `random`、並び、リンクとフォームの種）、2 節の部品、10 節の canonical と計測（`random` を除く）、14 節の一覧の並び。 |
| 0.15 | 2026-12-20 | F17（旅程表の詳細の店のカードを写真なしに。C-035）の実装と突き合わせた。2 節の部品（`plan-item-card.tsx`）、3 節の loader（`/plans/:id` は Maps の設定と place_id を返さない）、4 節の R13、5 節の写真の部品の画面の一覧、14 節の詳細と「一覧などに出す店」 |
| 0.16 | 2026-12-20 | F19（戻ったときに呼び直さない。C-038）を3節の「呼び直さない決まり」に足した |
| 0.17 | 2026-12-21 | F21 の実装と突き合わせた。5 節にホーム画面に追加（manifest・アイコン・head・導線のカード・service worker なし）を足した |
| 0.18 | 2026-12-23 | F23 の実装（US1〜US5。居酒屋の詳細の丸いボタンの列・旅程表追加と書くのシート・クチコミ）と突き合わせた。2 節（経路2つ・部品4つ・`app/lib/reviews/`・`reviews.server.ts`・`reviews-request.server.ts`・`docs/operations/`）、3 節（詳細の loader の `reviews`・`viewer` と、書く・消すの後の読み直し〈root は読み直さない・消す口の 404 の後は詳細を読み直す〉）、4 節（`POST /izakaya_reviews`・`DELETE /izakaya_reviews/:id`。A-008。R17 は変えず、詳細からは `inline=1` だけ）、5 節（詳細の並び・丸いボタン・2つのシート・クチコミの節。JavaScript が無いときは「旅程表追加」と「書く」を押せない。C-043・S-01 の B）、6 節（本文と名前に `lang` を付けない・日付の形）、7 節（書く・消すの口の確かめる順。`inline` が無ければ 400、未ログインは 401）、8 節（ログの項目を足さない）、14 節（`izakaya_reviews`・読み書きの文・1日の上限は残っている行で数える・消すと行ごと消す・運営の手順書・`0005`・ユーザーを消すときは先にクチコミの行を消す） |
| 0.19 | 2026-12-25 | F24 の実装（居酒屋のチェックインと来店回数。A-012）と突き合わせた。2 節（経路 `izakaya-checkins`・部品 `checkin-button.tsx`・`app/lib/checkins/`・`checkins.server.ts`・`checkins-request.server.ts`・手順書 `checkin-removal.md`）、3 節（詳細の `checkin`・一覧とマイページの `visitCounts`、チェックインの後は詳細も root も読み直さない）、4 節（`POST /izakaya_checkins`）、5 節（詳細のボタン・回数の文・カードの「来店 n回」・紹介の4枚目）、7 節（口の確かめる順）、8 節（ログの項目を足さない）、14 節（`izakaya_checkins`・書く文と回数の文・朝5時区切り・運営の手順書・`0007`） |
