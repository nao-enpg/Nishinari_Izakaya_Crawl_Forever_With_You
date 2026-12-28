// 画面の撮影（specs/001-foundation/research.md R-12、SC-008）。`pnpm screenshots` で流す（ふだんの `pnpm test:e2e` には含まない）。
// - スマホ幅（390×844、DPR 2、ページ全体）: トップ・問い合わせ・規約・プライバシー・404・500
// - PC 幅（1280×800）: トップと問い合わせ
// - それぞれライト／ダーク × 日本語／英語。JPEG で保存する
// - 保存先は SCREENSHOTS_DIR（既定は specs/001-foundation/screenshots/。後の機能でも使う）
// - 見た目を正しく撮るため、Google Fonts だけは本物に届ける（届かなければ端末のフォントで撮れる）。GA などほかの外部は止めたまま
// - F1 の画面に出るのは、サイトの固定の文言だけ（利用者のデータは無い。CLAUDE.md「画面の撮影は合成データで行う」）
//
// F3（認証とマイページ。specs/003-auth-mypage/contracts/screens.md の「画面の撮影」、tasks.md T077・T078）の撮影は、テストの名前に `@f3` を付けて分けてある。
// F3 の分だけを F3 のディレクトリに撮る:
//   SCREENSHOTS_DIR=specs/003-auth-mypage/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f3
// F1 の撮影は、今までどおり `pnpm screenshots --grep-invert "@f3|@f4|@f5|@f6|@f7|@f8|@f9|@f10|@f11|@f13|@f14|@f17|@f18|@f20|@f21|@f22|@f23|@f24|@i74|@top-revert|@pc-detail|@f25"`（保存先は既定の specs/001-foundation/screenshots/。F1 の画像は撮り直さない）。
// F3 の画面のユーザーは、テスト用ログインの合成のユーザー（名前は合成の名前だけ。e2e/helpers/f3-screens.ts）
//
// F4（居酒屋。specs/004-izakaya/contracts/screens.md の「撮影」、tasks.md T057・T058）の撮影は、テストの名前に `@f4` を付けて分けてある。
// 合成データ（pnpm db:reset の後）と偽の Google（app/lib/google/maps-loader.e2e.ts）で撮る。ログイン中の画面は、新しい人（一覧のハート）と合成のユーザー1（マイページのお気に入り。読むだけ）。
// F4 の分だけを F4 のディレクトリに撮る:
//   SCREENSHOTS_DIR=specs/004-izakaya/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f4
//
// F5（旅程表。specs/005-plans/contracts/screens.md の「撮影」、tasks.md T059・T060）の撮影は、テストの名前に `@f5` を付けて分けてある。
// 合成データ（pnpm db:reset の後）と偽の Google で撮る。持ち主の画面は新しい人（旅程表を作ってから）、他人の旅程表・載せていない店の入った旅程表は合成のユーザー1（読むだけ）。マイページの旅程表（profile-plans）は Issue #69 でマイページから外したので撮らない。
// F5 の分だけを F5 のディレクトリに撮る:
//   SCREENSHOTS_DIR=specs/005-plans/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f5
//
// F6（営業時間と閉業。specs/006-opening-hours/quickstart.md の 5、tasks.md T014・T015）の撮影は、テストの名前に `@f6` を付けて分けてある。
// 合成データ（pnpm db:reset の後）と偽の Google で撮る。Google の部品は偽の姿（子の要素の名前が分かる形）で撮る。本物の営業時間は staging で見る。
// 状態は F4・F5 の部品（openF4State・openF5State）を使い回す。居酒屋一覧・居酒屋の詳細はスマホと PC、ほかはスマホだけ。
// F6 の分だけを F6 のディレクトリに撮る:
//   SCREENSHOTS_DIR=specs/006-opening-hours/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f6
//
// F8（居酒屋一覧の段階表示。specs/008-izakaya-list-more/contracts/screens.md の「撮影」、tasks.md T022・T024）の撮影は、テストの名前に `@f8` を付けて分けてある。
// 合成データ（pnpm db:reset の後。載せている店は 25 店）と偽の Google で撮る。未ログイン。状態は e2e/helpers/f8-screens.ts（openF8State）で開く:
// 最初の10件（/izakayas）、1回押した後（shown=20。「残りの5件を表示」）、全店（/izakayas?shown=30。ボタンなし）。
// スマホ（390×844）とパソコン（1280×800）× ライト／ダーク × 日本語／英語。名前は契約のとおり `izakayas-<more|remaining|all>-<sp|pc>-<ja|en>-<light|dark>.jpg`。
// パソコンの幅は画面の上の部分だけを撮るので、件数の文とボタンを画面のまんなかに入れてから撮る（scrollToListMore）。
// F8 の分だけを F8 のディレクトリに撮る:
//   SCREENSHOTS_DIR=specs/008-izakaya-list-more/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f8
//
// F7（エラーの知らせ。specs/007-error-notices/contracts/screens.md の 7、tasks.md T053）の撮影は、テストの名前に `@f7` を付けて分けてある。
// 合成データ（pnpm db:reset の後）と偽の Google で撮る。ログイン中の画面は新しい人。状態は e2e/helpers/f7-screens.ts（openF7State）で開く:
// 名前のその場の編集の誤り、旅程表の作成の誤り、店の追加で旅程表を選んでいない、帯（ハートの通信の失敗・ログインが切れた）、
// ログインの画面の「ログインが切れた」、500 のエラーページ。スマホ（390×844）だけ × ライト／ダーク × 日本語／英語。
// 帯は画面の下に貼り付くので、帯の2つはページ全体でなく、スクロールした位置の画面（ビューポート）を撮る。
// F7 の分だけを F7 のディレクトリに撮る:
//   SCREENSHOTS_DIR=specs/007-error-notices/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f7
//
// F9（見た目の作り直し。specs/009-design-refresh の research.md S-05、tasks.md T038）の撮影は、テストの名前に `@f9` を付けて分けてある。
// F9 から暗い配色だけ（ライトの配色が無い。憲法 1.1.0 の関門2）なので、配色で分けず、スマホ（390×844、DPR 2、ページ全体）とパソコン（1280×800、画面の上の部分）× 日本語／英語で撮る。
// 合成データ（pnpm db:reset の後）と偽の Google で撮る。写真の部品（Places UI Kit）は F6 と同じく偽の姿（子の要素の名前が分かる形）で撮れる。本物の写真と帰属は staging で見る。
// 状態は e2e/helpers/f9-screens.ts（openF9State）で開く: トップ・居酒屋一覧・居酒屋の詳細・ログイン（紹介の1枚目）は未ログイン、旅程表の一覧とマイページは合成のユーザー1（読むだけ）。
// 名前は `<state>-<sp|pc>-<ja|en>.jpg`（state は top・izakayas・izakaya・login・plans・profile）。
// あわせて spec の Edge Cases の2枚: スマホの幅で拡大 200% 相当（viewport 195×422、DPR 4）のログインの画面 `login-sp-ja-zoom200.jpg`（ナビとログインのボタンが押せる位置にあることも確かめる）と、
// 長い店名（合成）が見出しの書体で折り返す詳細の画面 `izakaya-sp-ja-long-name.jpg`（合成データに長い店名が無いので、撮影の中で見出しの文字だけを替える。DB と偽の Google の応答は替えない）。
// F9 の分だけを F9 のディレクトリに撮る:
//   SCREENSHOTS_DIR=specs/009-design-refresh/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f9
//
// F10（西成おぢに相談。specs/010-oji-consult の contracts/screens.md の 3、tasks.md T041）の撮影は、テストの名前に `@f10` を付けて分けてある。
// F9 と同じく暗い配色だけで、スマホ（390×844、DPR 2）とパソコン（1280×800）× 日本語／英語で撮る。ボタンとシートは画面に固定なので、どちらも画面（ビューポート）を撮る。
// 合成データ（pnpm db:reset の後）と偽の Google と差し替えの Gemini で撮る。状態は e2e/helpers/f10-screens.ts（openF10State）で開く:
// 一覧の上のボタン・1問目・おすすめ・上限の知らせは新しい人（上限は、その撮影だけの人で 10 回を使う）、ログインの案内は未ログイン。
// 名前は `oji-<state>-<sp|pc>-<ja|en>.jpg`（state は button・question・recommended・limited・login）。
// あわせて spec の Edge Cases の3枚: スマホの幅で拡大 200% 相当（viewport 195×422、DPR 4）の1問目 `oji-question-sp-ja-zoom200.jpg`（選択肢と閉じるボタンが押せる位置にあることも確かめる）、
// 長い選択肢（30 字）の1問目 `oji-question-sp-ja-long-choice.jpg` と、長い店名のおすすめ `oji-recommended-sp-ja-long-name.jpg`（どちらも撮影の中でシートの文字だけを替える）。
// F10 の分だけを F10 のディレクトリに撮る（サイト全体の1日500回に当たらないよう、先に pnpm db:reset）:
//   SCREENSHOTS_DIR=specs/010-oji-consult/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f10
//
// F11（西成おぢの変化。specs/011-oji-variety の contracts/screens.md の「確かめ（E2E・撮影）」、spec の SC-007、tasks.md T043）の撮影は、テストの名前に `@f11` を付けて分けてある。
// F10 と同じく暗い配色だけで、スマホ（390×844、DPR 2）とパソコン（1280×800）× 日本語／英語で、画面（ビューポート）を撮る。
// 合成データ（pnpm db:reset の後）と偽の Google と E2E のビルドの差し替え（相談の始めに選ぶものの決まった組と、差し替えの Gemini）で撮る。
// 状態は e2e/helpers/f11-screens.ts（openF11State）で開く: 反応の吹き出しのある2問目・1問目のきまぐれのボタン・きまぐれのおすすめ・「ほかの店も」を1回押した後。
// 名前は `oji-<state>-<sp|pc>-<ja|en>.jpg`（state は reaction・pick-button・pick・others）。
// F11 の分だけを F11 のディレクトリに撮る（サイト全体の1日500回に当たらないよう、先に pnpm db:reset）:
//   SCREENSHOTS_DIR=specs/011-oji-variety/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f11
//
// F13（居酒屋一覧のランダムな並び。specs/013-izakaya-list-random の spec.md の Assumptions「画面の撮影」、tasks.md T026）の撮影は、テストの名前に `@f13` を付けて分けてある。
// F9 と同じく暗い配色だけで、スマホ（390×844、DPR 2、ページ全体）とパソコン（1280×800、画面の上の部分）× 日本語／英語で撮る。
// 合成データ（pnpm db:reset の後）と偽の Google で撮る。未ログイン。並びは E2E のビルドの決まった種（e2e/helpers/list-seed.ts）。
// 状態は e2e/helpers/f13-screens.ts（openF13State）で開く: 最初の10件（/izakayas。URL に種が書き込まれた後）と、「次の10件を表示」を1回押した後（shown=20）。
// 名前は `izakayas-random-<first|more>-<sp|pc>-<ja|en>.jpg`。パソコンの幅は、押した後だけ件数の文とボタンを画面のまんなかに入れてから撮る（F8 と同じ）。
// F13 の分だけを F13 のディレクトリに撮る:
//   SCREENSHOTS_DIR=specs/013-izakaya-list-random/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f13
// F13 から一覧の並びは決まった種で混ぜた並びなので、F4〜F10 の居酒屋一覧の撮影のテストを今流すと、その並びで撮る（コミットしない。上と同じ）。
//
// F17（旅程表の詳細の店のカードを写真なしに。specs/017-plan-card-plain の research.md R-04、tasks.md T011）の撮影は、テストの名前に `@f17` を付けて分けてある。
// F9 と同じく暗い配色だけで、スマホ（390×844、DPR 2、ページ全体）とパソコン（1280×800、画面の上の部分）× 日本語／英語で撮る。合成データと偽の Google で撮る。
// 状態は e2e/helpers/f5-screens.ts（openF5State）の plan-show-owner（持ち主・店4件）・plan-show-other（ほかの人）・plan-show-unlisted（載せていない店入り）。
// 名前は `plan-card-<owner|other|unlisted>-<sp|pc>-<ja|en>.jpg`。F17 の分だけを F17 のディレクトリに撮る:
//   SCREENSHOTS_DIR=specs/017-plan-card-plain/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f17
// F17 から旅程表の詳細の店のカードに写真が無いので、F5・F9 の旅程表の詳細の撮影のテストを今流すと、写真の無い画面を撮る（コミットしない。flow-forward）。
//
// 居酒屋一覧は F8 から最初の10件と件数の文・ボタンで出るので、F4・F5・F6 の居酒屋一覧の撮影のテスト（F4 の list など、F5 の izakayas-select、F6 の list）を
// 今流すと、F8 の画面を撮る。それらの画像は、マージした時点の記録なのでコミットしない（flow-forward。specs/008-izakaya-list-more/research.md R-10）。
// 流すときは、保存先を scratchpad などの別の場所にする。
// Issue #74（ログインの紹介の3枚目を西成おぢの紹介に替えた）の撮影は、テストの名前に `@i74` を付けて分けてある。
// 暗い配色だけで、スマホ（390×844、DPR 2、画面の上の部分）× 日本語／英語。未ログインで /login を開き、「次へ」を2回押して3枚目を出してから撮る。
// 名前は `login-intro-oji-sp-<ja|en>.jpg`。画像はリポジトリに入れない（PR で見せるだけ。撮影の CI の artifact か、保存先を別の場所にする）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @i74
// F18（カード全体を押して詳細へ。specs/018-card-link の research.md R-06・R-07、tasks.md T009）の撮影は、テストの名前に `@f18` を付けて分けてある。暗い配色だけ。
// 押す動きは写らないので、居酒屋のカードの「詳細」（スマホ。ログイン中はハートと並ぶ・未ログインの英語）と、指したときの見た目（パソコン）の3枚だけ撮る（2026-12-20 Nao「ci減らして」）。
// 画像はリポジトリに入れない（PR で見せるだけ。撮影の CI の artifact か、保存先を別の場所にする）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f18
// F20（一覧の上の操作の整理。specs/020-izakaya-list-toolbar の research.md S-05、tasks.md T011）の撮影は、テストの名前に `@f20` を付けて分けてある。暗い配色だけ。
// スマホ（390×844、DPR 2、画面の上の部分）・日本語の4枚だけ（2026-12-20 Nao「推しでok」）: 条件なし、店名とタグで絞ってタグの欄を開いた、地図を開いた、0件。
// 画像はリポジトリに入れない（PR で見せるだけ。撮影の CI の artifact）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f20
// F21（ホーム画面に追加。specs/021-pwa-install の research.md R-07、tasks.md T013）の撮影は、テストの名前に `@f21` を付けて分けてある。暗い配色だけ。
// スマホ（390×844、DPR 2）× 日本語と英語: トップのカード（iPhone の UA）、iPhone の手順のシート、Android の手順のシート、マイページのカード（日本語）。
// 本物の beforeinstallprompt は止める（e2e/pwa-install.spec.ts と同じ）。画像はリポジトリに入れない（撮影の CI の artifact）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f21
// F22（ヘッダーとボタン。specs/022-header-buttons の research.md S-05、tasks.md T016）の撮影は、テストの名前に `@f22` を付けて分けてある。暗い配色だけ・日本語だけ。
// スマホ（390×844、DPR 2）の5枚: トップ、居酒屋一覧、旅程表一覧（持ち主。「…」を開いた）、旅程表の詳細（持ち主）、マイページ（ページ全体）。パソコン（1280×800）の1枚: 居酒屋一覧。
// 画像はリポジトリに入れない（撮影の CI の artifact）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f22
// F23（居酒屋の詳細の操作の整理とクチコミ。specs/023-izakaya-reviews の research.md S-05 の A、contracts/screens.md の 9、tasks.md T054）の撮影は、
// テストの名前に `@f23` を付けて分けてある。暗い配色だけ。合成データ（pnpm db:reset の後）と偽の Google だけ。7枚:
// - スマホ（390×844、DPR 2）・日本語の5枚: 詳細（ログインしていない。丸いボタン3つ）、詳細（ログイン中。丸いボタン4つ）、旅程表追加のシート、
//   クチコミの節（名前・匿名・「自分」の印と「…」を開いた）、書くシート（匿名を選んだ状態）
// - スマホ・英語の1枚: 詳細（ログイン中）。パソコン（1280×800）・日本語の1枚: 詳細（ログイン中）
// 店は合成のクチコミのある REVIEW_SHOP_MIXED（e2e/helpers/reviews.ts）。ログイン中は合成の旧ユーザー（LEGACY_GOOGLE_SUB。旅程表と、その店の名前と匿名の
// クチコミを1件ずつ持つ）で、読むだけ（シートを開いても送らない。「…」を開いても消さない）。画像はリポジトリに入れない（撮影の CI の artifact）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f23
// F24（居酒屋のチェックインと来店回数。specs/024-izakaya-checkins の research.md S-04 の A、contracts/screens.md の 8、tasks.md T040）の撮影は、
// テストの名前に `@f24` を付けて分けてある。暗い配色だけ。合成データ（pnpm db:reset の後）と偽の Google だけ。現在地は合成の座標。8枚:
// - スマホ（390×844、DPR 2）・日本語の5枚: 詳細（チェックインの前）、詳細（チェックインの後。来店 1回と帯）、遠いときの帯、一覧のカードの「来店 n回」、
//   ログインの紹介の4枚目
// - スマホ・英語の1枚: 詳細（チェックインの後）。パソコン（1280×800）・日本語の1枚: 詳細（来店 3回の店）
// - 幅 320px・日本語の1枚: 詳細（チェックインの後。実装の後のレビューで足した。合わせて8枚）
// チェックインする画面は新しい人（uniqueGoogleSub）、回数の画面は合成の旧ユーザー（LEGACY_GOOGLE_SUB。読むだけ）。画像はリポジトリに入れない（撮影の CI の artifact）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f24
// チェックインの、ログインしていないときのシート（2026-12-25 Nao。差分台帳 A-012）の撮影は、テストの名前に `@checkin-login` を付けて分けてある。
// 暗い配色・日本語・ログインしていない人だけ。2枚: スマホ（390×844、DPR 2）とパソコン（1280×800）で、詳細の「チェックイン」を押してシートを開いたところ:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @checkin-login
// F25（西成おぢの入口と自由に聞く。specs/025-oji-rag の research.md S-08 の A、tasks.md T051）の撮影は、テストの名前に `@f25` を付けて分けてある。
// 暗い配色だけ。合成データ（pnpm db:reset の後。合成のベクトルつき）と、E2E のビルドの差し替えの Gemini と埋め込みだけ。7枚:
// - スマホ（390×844、DPR 2）・日本語の5枚: 入口、自由に聞くの最初、答えとカード、3往復目の後、Google マップの出典つきの答え
// - スマホ・英語の1枚: 答えとカード。パソコン（1280×800）・日本語の1枚: 答えとカード
// どれも新しい人（uniqueGoogleSub）でログインする。画像はリポジトリに入れない（撮影の CI の artifact）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f25
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import type { Page } from "@playwright/test";

import { expect, open, test, type ColorScheme, type Locale } from "./fixtures";
import { openF3State, type F3State } from "./helpers/f3-screens";
import { openF4State, waitForAnimations, type F4State } from "./helpers/f4-screens";
import { openF5State, type F5State } from "./helpers/f5-screens";
import { openF7State, type F7State } from "./helpers/f7-screens";
import { openF8State, scrollToListMore, type F8State } from "./helpers/f8-screens";
import { F10_STATES, openF10State, replaceWithLongOjiTexts } from "./helpers/f10-screens";
import { F11_STATES, openF11State } from "./helpers/f11-screens";
import { F13_STATES, openF13State } from "./helpers/f13-screens";
import { openF9State, replaceShopNameWithLong, type F9State } from "./helpers/f9-screens";
import { LEGACY_GOOGLE_SUB, loginPageButton, loginViaNav, navLoginLink, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { loginAsNewPerson, OJI_STUB, OJI_TEXTS, ojiEntryButton, ojiSheet, openOjiEntry } from "./helpers/oji";
import { acceptDeleteConfirmations } from "./helpers/delete-confirm";
import { detailAddSheet, detailAddSubmit, openDetailAddSheet } from "./helpers/detail-add-sheet";
import { openPlanCardMenu } from "./helpers/plan-card";
import { REVIEW_SHOP_MIXED } from "./helpers/reviews";
import { SYNTHETIC_CHECKIN_SHOPS, SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";

const OUT_DIR = resolve(process.env.SCREENSHOTS_DIR ?? "specs/001-foundation/screenshots");

const PAGES = [
  { slug: "top", path: "/", status: 200, desktop: true },
  { slug: "contact", path: "/contact", status: 200, desktop: true },
  { slug: "terms", path: "/terms", status: 200, desktop: false },
  { slug: "privacy-policy", path: "/privacy_policy", status: 200, desktop: false },
  { slug: "404", path: "/no-such-page", status: 404, desktop: false },
  { slug: "500", path: "/__e2e/server-error", status: 500, desktop: false },
] as const;

const DEVICES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, fullPage: true },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, fullPage: false },
} as const;

test.beforeAll(() => {
  mkdirSync(OUT_DIR, { recursive: true });
});

for (const [device, settings] of Object.entries(DEVICES)) {
  test.describe(device, () => {
    test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

    for (const target of PAGES) {
      if (device === "desktop" && !target.desktop) continue;
      for (const colorScheme of ["light", "dark"] as const) {
        for (const locale of ["ja", "en"] as const) {
          const name = `${target.slug}-${device}-${colorScheme}-${locale}.jpg`;
          test(name, async ({ page }) => {
            await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
            const response = await open(page, target.path, { locale, colorScheme });
            expect(response?.status()).toBe(target.status);
            await page.waitForLoadState("networkidle");
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: settings.fullPage });
          });
        }
      }
    }
  });
}

// ---- F3（@f3）----

/** アプリ内ブラウザの合成の利用者エージェント（app/lib/auth/in-app-browser.ts の目印 "Twitter" を含む） */
const IN_APP_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/10.0";

interface F3Scene {
  slug: string;
  state: F3State;
  /** PC 幅も撮るか（スマホ幅は全部撮る） */
  desktop: boolean;
  /** ページ全体でなく、画面の上の部分（ビューポート）だけ撮る（知らせの撮影） */
  viewportOnly?: boolean;
  userAgent?: string;
}

const F3_SCENES: readonly F3Scene[] = [
  { slug: "header-logged-in", state: "header-logged-in", desktop: true },
  { slug: "login", state: "login", desktop: false },
  { slug: "in-app-browser", state: "in-app-browser", desktop: false, userAgent: IN_APP_USER_AGENT },
  // ヘッダーに出るアプリ内ブラウザの案内（in-app-browser-header）は、F9 で入口が無くなった（C-030、specs/009-design-refresh の tasks.md T013a）ので撮らない
  { slug: "profile", state: "profile", desktop: true },
  { slug: "profile-inline-editing", state: "profile-inline-editing", desktop: false },
  { slug: "profile-invalid", state: "profile-invalid", desktop: false },
  { slug: "profile-edit", state: "profile-edit", desktop: false },
  { slug: "flash-login-success", state: "flash-login-success", desktop: false, viewportOnly: true },
  { slug: "flash-logout", state: "flash-logout", desktop: false, viewportOnly: true },
  { slug: "flash-profile-updated", state: "flash-profile-updated", desktop: false, viewportOnly: true },
];

for (const [device, settings] of Object.entries(DEVICES)) {
  for (const scene of F3_SCENES) {
    if (device === "desktop" && !scene.desktop) continue;
    test.describe(`${device} ${scene.slug}`, () => {
      test.use({
        viewport: settings.viewport,
        deviceScaleFactor: settings.deviceScaleFactor,
        ...(scene.userAgent ? { userAgent: scene.userAgent } : {}),
      });

      for (const colorScheme of ["light", "dark"] as const satisfies readonly ColorScheme[]) {
        for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
          const name = `${scene.slug}-${device}-${colorScheme}-${locale}.jpg`;
          test(`${name} @f3`, async ({ page }, testInfo) => {
            await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
            await openF3State(page, scene.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo) });
            await page.waitForLoadState("networkidle");
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({
              path: join(OUT_DIR, name),
              type: "jpeg",
              quality: 70,
              fullPage: settings.fullPage && !scene.viewportOnly,
            });
          });
        }
      }
    });
  }
}

// ---- F4（@f4）----

interface F4Scene {
  slug: string;
  state: F4State;
  /** PC 幅も撮るか（スマホ幅は全部撮る） */
  desktop: boolean;
  /** ページ全体でなく、画面の上の部分（ビューポート）だけ撮る（位置情報の失敗の知らせ） */
  viewportOnly?: boolean;
}

const F4_SCENES: readonly F4Scene[] = [
  { slug: "list", state: "list", desktop: true },
  { slug: "list-search", state: "list-search", desktop: true },
  { slug: "list-map", state: "list-map", desktop: false },
  { slug: "list-logged-in", state: "list-logged-in", desktop: true },
  { slug: "nearby", state: "nearby", desktop: false },
  { slug: "nearby-failed", state: "nearby-failed", desktop: false, viewportOnly: true },
  { slug: "detail", state: "detail", desktop: true },
  { slug: "detail-no-description", state: "detail-no-description", desktop: false },
  { slug: "profile-favorites", state: "profile-favorites", desktop: true },
];

for (const [device, settings] of Object.entries(DEVICES)) {
  for (const scene of F4_SCENES) {
    if (device === "desktop" && !scene.desktop) continue;
    test.describe(`${device} ${scene.slug}`, () => {
      test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

      for (const colorScheme of ["light", "dark"] as const satisfies readonly ColorScheme[]) {
        for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
          const name = `${scene.slug}-${device}-${colorScheme}-${locale}.jpg`;
          test(`${name} @f4`, async ({ page }, testInfo) => {
            await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
            await openF4State(page, scene.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo) });
            await page.waitForLoadState("networkidle");
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({
              path: join(OUT_DIR, name),
              type: "jpeg",
              quality: 70,
              fullPage: settings.fullPage && !scene.viewportOnly,
            });
          });
        }
      }
    });
  }
}

// ---- F5（@f5）----

interface F5Scene {
  slug: string;
  state: F5State;
  /** PC 幅も撮るか（スマホ幅は全部撮る） */
  desktop: boolean;
}

const F5_SCENES: readonly F5Scene[] = [
  { slug: "plans-list", state: "plans-list", desktop: true },
  { slug: "plans-list-logged-in", state: "plans-list-logged-in", desktop: true },
  { slug: "plan-new", state: "plan-new", desktop: false },
  { slug: "plan-new-invalid", state: "plan-new-invalid", desktop: false },
  { slug: "plan-edit", state: "plan-edit", desktop: false },
  { slug: "plan-show-owner", state: "plan-show-owner", desktop: true },
  { slug: "plan-show-other", state: "plan-show-other", desktop: false },
  { slug: "plan-show-unlisted", state: "plan-show-unlisted", desktop: true },
  { slug: "plan-reorder-failed", state: "plan-reorder-failed", desktop: false },
  { slug: "izakayas-select", state: "izakayas-select", desktop: true },
];

for (const [device, settings] of Object.entries(DEVICES)) {
  for (const scene of F5_SCENES) {
    if (device === "desktop" && !scene.desktop) continue;
    test.describe(`${device} ${scene.slug}`, () => {
      test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

      for (const colorScheme of ["light", "dark"] as const satisfies readonly ColorScheme[]) {
        for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
          const name = `${scene.slug}-${device}-${colorScheme}-${locale}.jpg`;
          test(`${name} @f5`, async ({ page }, testInfo) => {
            await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
            await openF5State(page, scene.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo) });
            await page.waitForLoadState("networkidle");
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({
              path: join(OUT_DIR, name),
              type: "jpeg",
              quality: 70,
              fullPage: settings.fullPage,
            });
          });
        }
      }
    });
  }
}

// ---- F6（@f6）----

interface F6Scene {
  slug: string;
  /** 状態は F4 か F5 の部品で開く */
  source: "f4" | "f5";
  state: F4State | F5State;
  /** PC 幅も撮るか（スマホ幅は全部撮る） */
  desktop: boolean;
}

const F6_SCENES: readonly F6Scene[] = [
  { slug: "list", source: "f4", state: "list", desktop: true },
  { slug: "detail", source: "f4", state: "detail", desktop: true },
  { slug: "profile-favorites", source: "f4", state: "profile-favorites", desktop: false },
  { slug: "plans-list", source: "f5", state: "plans-list", desktop: false },
  { slug: "plan-show-owner", source: "f5", state: "plan-show-owner", desktop: false },
];

for (const [device, settings] of Object.entries(DEVICES)) {
  for (const scene of F6_SCENES) {
    if (device === "desktop" && !scene.desktop) continue;
    test.describe(`${device} ${scene.slug}`, () => {
      test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

      for (const colorScheme of ["light", "dark"] as const satisfies readonly ColorScheme[]) {
        for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
          const name = `${scene.slug}-${device}-${colorScheme}-${locale}.jpg`;
          test(`${name} @f6`, async ({ page }, testInfo) => {
            await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
            const options = { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo) };
            if (scene.source === "f4") await openF4State(page, scene.state as F4State, options);
            else await openF5State(page, scene.state as F5State, options);
            await page.waitForLoadState("networkidle");
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({
              path: join(OUT_DIR, name),
              type: "jpeg",
              quality: 70,
              fullPage: settings.fullPage,
            });
          });
        }
      }
    });
  }
}

// ---- F7（@f7）----

interface F7Scene {
  slug: string;
  state: F7State;
  /** ページ全体でなく、画面（ビューポート）だけ撮る（画面の下に貼り付く帯を、スクロールした位置で撮る） */
  viewportOnly?: boolean;
}

const F7_SCENES: readonly F7Scene[] = [
  { slug: "profile-inline-invalid", state: "profile-inline-invalid" },
  { slug: "plan-new-field-errors", state: "plan-new-invalid" },
  { slug: "izakayas-plan-required", state: "izakayas-plan-required" },
  { slug: "notice-network", state: "notice-network", viewportOnly: true },
  { slug: "notice-session-expired", state: "notice-session-expired", viewportOnly: true },
  { slug: "login-session-expired", state: "login-session-expired" },
  { slug: "server-error", state: "server-error" },
];

// 幅 390 px（contracts/screens.md の 7）だけ
for (const scene of F7_SCENES) {
  const settings = DEVICES.phone;
  test.describe(`phone ${scene.slug}`, () => {
    test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

    for (const colorScheme of ["light", "dark"] as const satisfies readonly ColorScheme[]) {
      for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
        const name = `${scene.slug}-phone-${colorScheme}-${locale}.jpg`;
        test(`${name} @f7`, async ({ page }, testInfo) => {
          await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
          await openF7State(page, scene.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo) });
          await page.waitForLoadState("networkidle");
          await page.evaluate(() => document.fonts.ready);
          await page.screenshot({
            path: join(OUT_DIR, name),
            type: "jpeg",
            quality: 70,
            fullPage: settings.fullPage && !scene.viewportOnly,
          });
        });
      }
    }
  });
}

// ---- F8（@f8）----

/** 契約（specs/008-izakaya-list-more/contracts/screens.md の「撮影」）の名前の中の、端末の呼び方 */
const F8_DEVICE_NAMES: Record<keyof typeof DEVICES, string> = { phone: "sp", desktop: "pc" };

const F8_SCENES: readonly { slug: string; state: F8State }[] = [
  { slug: "izakayas-more", state: "more" },
  { slug: "izakayas-remaining", state: "remaining" },
  { slug: "izakayas-all", state: "all" },
];

for (const [device, settings] of Object.entries(DEVICES) as [keyof typeof DEVICES, (typeof DEVICES)[keyof typeof DEVICES]][]) {
  for (const scene of F8_SCENES) {
    test.describe(`${device} ${scene.slug}`, () => {
      test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

      for (const colorScheme of ["light", "dark"] as const satisfies readonly ColorScheme[]) {
        for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
          const name = `${scene.slug}-${F8_DEVICE_NAMES[device]}-${locale}-${colorScheme}.jpg`;
          test(`${name} @f8`, async ({ page }) => {
            await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
            await openF8State(page, scene.state, { locale, colorScheme });
            await page.waitForLoadState("networkidle");
            await page.evaluate(() => document.fonts.ready);
            // パソコンの幅（画面の上の部分だけを撮る）は、件数の文とボタンを画面に入れる。スマホの幅はページ全体を撮るので、先頭のまま
            if (!settings.fullPage) await scrollToListMore(page);
            await page.screenshot({
              path: join(OUT_DIR, name),
              type: "jpeg",
              quality: 70,
              fullPage: settings.fullPage,
            });
          });
        }
      }
    });
  }
}

// ---- F9（@f9）----

/** F9 の撮影の名前の中の、端末の呼び方（F8 と同じ） */
const F9_DEVICE_NAMES = F8_DEVICE_NAMES;

const F9_STATES: readonly F9State[] = ["top", "izakayas", "izakaya", "login", "plans", "profile"];

/** 撮る前のそろえ: 動き出した後の通信が止み、フォントが届くのを待つ（Google Fonts は本物に届ける。届かなければ端末のフォントで撮れる） */
async function settleF9(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
}

for (const [device, settings] of Object.entries(DEVICES) as [keyof typeof DEVICES, (typeof DEVICES)[keyof typeof DEVICES]][]) {
  for (const state of F9_STATES) {
    test.describe(`${device} f9 ${state}`, () => {
      test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

      for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
        const name = `${state}-${F9_DEVICE_NAMES[device]}-${locale}.jpg`;
        test(`${name} @f9`, async ({ page }) => {
          await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
          await openF9State(page, state, locale);
          await settleF9(page);
          await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: settings.fullPage });
        });
      }
    });
  }
}

// spec の Edge Cases（tasks.md T038 の最後の文）: 拡大 200%（スマホの幅）のログインの画面。
// 幅 390px の端末でブラウザの拡大を 200% にしたときと同じ CSS の幅（195px）と、同じ画素の細かさ（DPR 2 × 2 = 4）で開く
test.describe("phone f9 login zoom200", () => {
  test.use({ viewport: { width: 195, height: 422 }, deviceScaleFactor: 4 });

  const name = "login-sp-ja-zoom200.jpg";
  test(`${name} @f9`, async ({ page }) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF9State(page, "login", "ja");
    await settleF9(page);
    // ナビの「ログイン」と、ログインの画面のボタンが、見えていて、ほかの要素（下のナビなど）に覆われずに押せる（trial は押す手前の確かめだけで、押さない）
    await expect(navLoginLink(page, "ja")).toBeVisible();
    await navLoginLink(page, "ja").click({ trial: true });
    await expect(loginPageButton(page, "ja")).toBeEnabled();
    await loginPageButton(page, "ja").click({ trial: true });
    // 確かめでスクロールした位置を先頭に戻してから、ページ全体を撮る
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: true });
  });
});

// spec の Edge Cases: 長い店名（合成）が、詳細の見出しの書体で折り返す（スマホの幅。合成データに無いので、撮影の中で見出しの文字だけを替える）
test.describe("phone f9 izakaya long name", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  const name = "izakaya-sp-ja-long-name.jpg";
  test(`${name} @f9`, async ({ page }) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF9State(page, "izakaya", "ja");
    await settleF9(page);
    await replaceShopNameWithLong(page);
    await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: true });
  });
});

// ---- F10（@f10）----

/** F10 の撮影の名前の中の、端末の呼び方（F8・F9 と同じ） */
const F10_DEVICE_NAMES = F8_DEVICE_NAMES;

for (const [device, settings] of Object.entries(DEVICES) as [keyof typeof DEVICES, (typeof DEVICES)[keyof typeof DEVICES]][]) {
  for (const state of F10_STATES) {
    test.describe(`${device} f10 ${state}`, () => {
      test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

      for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
        const name = `oji-${state}-${F10_DEVICE_NAMES[device]}-${locale}.jpg`;
        test(`${name} @f10`, async ({ page }, testInfo) => {
          await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
          await openF10State(page, state, locale, testInfo);
          await settleF9(page);
          // ボタンとシートは画面に固定なので、画面（ビューポート）を撮る
          await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: false });
        });
      }
    });
  }
}

// spec の Edge Cases（tasks.md T041 の最後の文）: 拡大 200%（スマホの幅）の1問目。F9 の login zoom200 と同じ CSS の幅（195px）と画素の細かさ（DPR 4）
test.describe("phone f10 question zoom200", () => {
  test.use({ viewport: { width: 195, height: 422 }, deviceScaleFactor: 4 });

  const name = "oji-question-sp-ja-zoom200.jpg";
  test(`${name} @f10`, async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF10State(page, "question", "ja", testInfo);
    await settleF9(page);
    // 選択肢と閉じるボタンが、見えていて、ほかの要素に覆われずに押せる（trial は押す手前の確かめだけで、押さない）。シートの中のスクロールで届く
    const sheet = ojiSheet(page, "ja");
    for (const choice of OJI_STUB.ja.choices[0]) {
      const button = sheet.getByRole("button", { name: choice, exact: true });
      await expect(button).toBeVisible();
      await button.click({ trial: true });
    }
    await sheet.getByRole("button", { name: OJI_TEXTS.ja.close, exact: true }).click({ trial: true });
    // 確かめでスクロールしたシートの中を先頭に戻してから撮る
    await sheet.evaluate((element) => {
      for (const node of [element, ...element.querySelectorAll("*")]) if (node.scrollTop > 0) node.scrollTop = 0;
    });
    await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: false });
  });
});

// spec の Edge Cases: 長い選択肢（30 字）と長い店名（合成）が、シートの中で折り返す（スマホの幅。差し替えと合成データに無いので、撮影の中でシートの文字だけを替える）
test.describe("phone f10 long texts", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  for (const [state, name] of [
    ["question", "oji-question-sp-ja-long-choice.jpg"],
    ["recommended", "oji-recommended-sp-ja-long-name.jpg"],
  ] as const) {
    test(`${name} @f10`, async ({ page }, testInfo) => {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
      await openF10State(page, state, "ja", testInfo);
      await settleF9(page);
      await replaceWithLongOjiTexts(page, state, "ja");
      await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: false });
    });
  }
});

// ---- F11（@f11）----

/** F11 の撮影の名前の中の、端末の呼び方（F8〜F10 と同じ） */
const F11_DEVICE_NAMES = F8_DEVICE_NAMES;

for (const [device, settings] of Object.entries(DEVICES) as [keyof typeof DEVICES, (typeof DEVICES)[keyof typeof DEVICES]][]) {
  for (const state of F11_STATES) {
    test.describe(`${device} f11 ${state}`, () => {
      test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

      for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
        const name = `oji-${state}-${F11_DEVICE_NAMES[device]}-${locale}.jpg`;
        test(`${name} @f11`, async ({ page }, testInfo) => {
          await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
          await openF11State(page, state, locale, testInfo);
          await settleF9(page);
          // ボタンとシートは画面に固定なので、画面（ビューポート）を撮る
          await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: false });
        });
      }
    });
  }
}

// ---- F13（@f13）----

/** F13 の撮影の名前の中の、端末の呼び方（F8〜F11 と同じ） */
const F13_DEVICE_NAMES = F8_DEVICE_NAMES;

for (const [device, settings] of Object.entries(DEVICES) as [keyof typeof DEVICES, (typeof DEVICES)[keyof typeof DEVICES]][]) {
  for (const state of F13_STATES) {
    test.describe(`${device} f13 ${state}`, () => {
      test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

      for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
        const name = `izakayas-random-${state}-${F13_DEVICE_NAMES[device]}-${locale}.jpg`;
        test(`${name} @f13`, async ({ page }) => {
          await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
          await openF13State(page, state, locale);
          await settleF9(page);
          // パソコンの幅（画面の上の部分だけを撮る）で押した後は、件数の文とボタンを画面に入れる（足したカードが写る）。最初の10件は先頭のまま
          if (!settings.fullPage && state === "more") await scrollToListMore(page);
          await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: settings.fullPage });
        });
      }
    });
  }
}

// ---- F17（@f17）----

/** F17 の撮影の名前の中の、端末の呼び方（F8〜F13 と同じ） */
const F17_DEVICE_NAMES = F8_DEVICE_NAMES;

const F17_SCENES: readonly { slug: string; state: F5State }[] = [
  { slug: "owner", state: "plan-show-owner" },
  { slug: "other", state: "plan-show-other" },
  { slug: "unlisted", state: "plan-show-unlisted" },
];

for (const [device, settings] of Object.entries(DEVICES) as [keyof typeof DEVICES, (typeof DEVICES)[keyof typeof DEVICES]][]) {
  for (const scene of F17_SCENES) {
    test.describe(`${device} f17 ${scene.slug}`, () => {
      test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

      for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
        const name = `plan-card-${scene.slug}-${F17_DEVICE_NAMES[device]}-${locale}.jpg`;
        test(`${name} @f17`, async ({ page }, testInfo) => {
          await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
          await openF5State(page, scene.state, { locale, colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
          await settleF9(page);
          await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: settings.fullPage });
        });
      }
    });
  }
}

// ---- Issue #74（@i74）----

/** 紹介の名前と「次へ」のボタンの名前（e2e/login-intro.spec.ts の INTRO_TEXTS と同じ。辞書の login_intro.label・login_intro.next） */
const I74_INTRO: Record<Locale, { label: string; next: string }> = {
  ja: { label: "ログインするとできること", next: "次へ" },
  en: { label: "What you can do after logging in", next: "Next" },
};

test.describe("phone i74 login intro oji", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
    const name = `login-intro-oji-sp-${locale}.jpg`;
    test(`${name} @i74`, async ({ page }) => {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
      await openF9State(page, "login", locale);
      await settleF9(page);
      const intro = page.getByRole("region", { name: I74_INTRO[locale].label, exact: true });
      const next = intro.getByRole("button", { name: I74_INTRO[locale].next, exact: true });
      const slides = intro.locator('[role="group"][aria-roledescription]');
      // 1枚ずつ送り、その枚が横の並びの左の端に止まるのを待ってから次を押す（滑らかなスクロールの途中で押すと、同じ枚から数え直すため）
      for (const index of [1, 2]) {
        await next.click();
        await expect
          .poll(() => slides.nth(index).evaluate((element: HTMLElement) => Math.abs(element.offsetLeft - element.parentElement!.scrollLeft) <= 1))
          .toBe(true);
      }
      await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70 });
    });
  }
});

// ---- F14（@f14）----
// 保存・削除で画面を移らない（specs/014-in-page-actions の spec.md の Assumptions、tasks.md T029）。暗い配色だけで、スマホ（390×844、DPR 2、画面の見えている部分。
// 帯は画面の下に貼り付くので、ページ全体ではなく見えている部分を撮る）。合成データと偽の Google で撮る。画像はリポジトリに入れない（PR で見せるだけ）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f14
// - in-page-add-list-sp-<ja|en>.jpg: 居酒屋一覧で旅程表を選び、最初のカードの「追加」を押した後（帯に知らせと「旅程表を見る」）。F15 からは店の詳細の枠で押した後
// - in-page-remove-plan-sp-ja.jpg: 旅程表の詳細（店4件）で2番目の店を外した後（帯に知らせ。カードは3枚）
// - in-page-add-oji-sp-ja.jpg: おぢのおすすめで旅程表を選び、最初の店の「追加」を押した後（シートの中の欄の下に知らせ）

const F14_ADDED: Record<Locale, string> = { ja: "旅程表に追加しました。", en: "Added to the itinerary." };

test.describe("phone f14 in-page actions", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
    const name = `in-page-add-list-sp-${locale}.jpg`;
    test(`${name} @f14`, async ({ page }, testInfo) => {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
      await openF5State(page, "izakayas-select", { locale, colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
      // F15 から追加は店の詳細の枠（izakayas-select の状態は詳細を開く）。F23 から枠は「旅程表追加」で開くシート（状態はシートを開いて選んだところ）
      const add = detailAddSubmit(page, locale);
      await add.scrollIntoViewIfNeeded();
      await add.click();
      await expect(page.getByTestId("action-notice")).toContainText(F14_ADDED[locale]);
      await settleF9(page);
      await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70 });
    });
  }

  test("in-page-remove-plan-sp-ja.jpg @f14", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF5State(page, "plan-show-owner", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    await acceptDeleteConfirmations(page);
    const remove = page.getByRole("main").getByRole("article").nth(1).getByRole("button", { name: /^削除 / });
    await remove.scrollIntoViewIfNeeded();
    await remove.click();
    await expect(page.getByTestId("action-notice")).toContainText("旅程表から削除しました。");
    await expect(page.getByRole("main").getByRole("article")).toHaveCount(3);
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "in-page-remove-plan-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("in-page-add-oji-sp-ja.jpg @f14", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF10State(page, "recommended", "ja", testInfo);
    const sheet = ojiSheet(page, "ja");
    await sheet.getByRole("combobox", { name: "旅程表を選択", exact: true }).selectOption({ index: 1 });
    await sheet.getByRole("article").first().getByRole("button", { name: /^追加 / }).click();
    const inline = sheet.getByTestId("inline-action-notice");
    await expect(inline).toContainText(F14_ADDED.ja);
    await inline.scrollIntoViewIfNeeded();
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "in-page-add-oji-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });
});

// 旅程表への追加を居酒屋の詳細へ（specs/015-detail-add-to-plan の spec.md の Assumptions、tasks.md T019）。暗い配色だけで、スマホ（390×844、DPR 2）。
// 合成データと偽の Google で撮る。画像はリポジトリに入れない（PR で見せるだけ）:
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f15
// - detail-add-box-sp-<ja|en>.jpg: 店の詳細の「旅程表に追加」の枠（旅程表2つ。新しい方を選んだ状態。枠を画面に入れて撮る）
//   F23（specs/023-izakaya-reviews の tasks.md T047）から、枠は丸いボタンの「旅程表追加」で開くシート（<main> の外の dialog）。撮影の名前は今のまま
// - detail-add-done-sp-ja.jpg: 枠の「追加」を押した後（帯に知らせと「旅程表を見る」）
// - detail-add-no-plans-sp-ja.jpg: 旅程表の無い人の枠（案内と「旅程表を作成」）
// - list-no-add-sp-ja.jpg: 旅程表のある人の居酒屋一覧（欄とカードの「追加」が無い。画面の上の部分）

test.describe("phone f15 detail add to plan", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  for (const locale of ["ja", "en"] as const satisfies readonly Locale[]) {
    const name = `detail-add-box-sp-${locale}.jpg`;
    test(`${name} @f15`, async ({ page }, testInfo) => {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
      await openF5State(page, "izakayas-select", { locale, colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
      const box = detailAddSheet(page, locale);
      await expect(box).toBeVisible();
      await settleF9(page);
      await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70 });
    });
  }

  test("detail-add-done-sp-ja.jpg @f15", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF5State(page, "izakayas-select", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const add = detailAddSubmit(page, "ja");
    await add.scrollIntoViewIfNeeded();
    await add.click();
    await expect(page.getByTestId("action-notice")).toContainText(F14_ADDED.ja);
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "detail-add-done-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("detail-add-no-plans-sp-ja.jpg @f15", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    // 旅程表を作らずに詳細を開く（izakayas-select は旅程表を2つ作るので使わない）
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の撮影の利用者" });
    await open(page, "/", { locale: "ja", colorScheme: "dark" });
    await loginViaNav(page, "ja");
    await open(page, "/izakayas/2", { locale: "ja", colorScheme: "dark" });
    await waitForHydration(page);
    const box = await openDetailAddSheet(page, "ja");
    await expect(box.getByRole("link", { name: "旅程表を作成", exact: true })).toBeVisible();
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "detail-add-no-plans-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("list-no-add-sp-ja.jpg @f15", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF5State(page, "izakayas-select", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    await open(page, "/izakayas", { locale: "ja", colorScheme: "dark" });
    await waitForHydration(page);
    await expect(page.getByRole("main").getByRole("article").first()).toBeVisible();
    await expect(page.getByRole("main").getByRole("combobox")).toHaveCount(0);
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "list-no-add-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });
});

// ---- F18（@f18）----

test.describe("phone f18 card details", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  test("card-details-logged-in-sp-ja.jpg @f18", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF4State(page, "list-logged-in", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    await page.getByRole("main").getByRole("article").first().scrollIntoViewIfNeeded();
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "card-details-logged-in-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("card-details-sp-en.jpg @f18", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF4State(page, "list", { locale: "en", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    await page.getByRole("main").getByRole("article").first().scrollIntoViewIfNeeded();
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "card-details-sp-en.jpg"), type: "jpeg", quality: 70 });
  });
});

test.describe("pc f18 card hover", () => {
  test.use({ viewport: DEVICES.desktop.viewport, deviceScaleFactor: DEVICES.desktop.deviceScaleFactor });

  test("card-hover-pc-ja.jpg @f18", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF4State(page, "list", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const card = page.getByRole("main").getByRole("article").first();
    await card.scrollIntoViewIfNeeded();
    await settleF9(page);
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + 6, box.y + box.height - 6);
    await page.screenshot({ path: join(OUT_DIR, "card-hover-pc-ja.jpg"), type: "jpeg", quality: 70 });
  });
});

// ---- F20（@f20）----

test.describe("phone f20 list toolbar", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  const states: { name: string; state: F4State }[] = [
    { name: "toolbar-sp-ja.jpg", state: "list" },
    { name: "toolbar-tags-sp-ja.jpg", state: "list-search" },
    { name: "toolbar-map-sp-ja.jpg", state: "list-map" },
  ];
  for (const { name, state } of states) {
    test(`${name} @f20`, async ({ page }, testInfo) => {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
      await openF4State(page, state, { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
      await page.evaluate(() => window.scrollTo(0, 0));
      await settleF9(page);
      await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70 });
    });
  }

  test("toolbar-empty-sp-ja.jpg @f20", async ({ page }) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await open(page, "/izakayas?q%5Bname_cont%5D=%E5%AD%98%E5%9C%A8%E3%81%97%E3%81%AA%E3%81%84%E5%BA%97%E5%90%8Dzzz", { locale: "ja", colorScheme: "dark" });
    await waitForHydration(page);
    await expect(page.getByTestId("izakaya-count")).toHaveText("0件");
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "toolbar-empty-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });
});

// ---- トップの写真と文言を戻す（@top-revert。2026-12-25 Nao の「spは背景のメインイメージの存在感がなくなっちゃったので元に戻す」「文言も元に戻す」
// 「pwaの案内はマイページにもうあるので外す」。差分台帳 C-046）----
// 撮り方: PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium SCREENSHOTS_DIR=… pnpm screenshots --grep @top-revert
// スマホは iPhone の UA（ホーム画面に追加の案内が出る端末でも、トップに出ないことが見える）で、最初の画面と全体。パソコンは全体。
const TOP_REVERT_IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";

test.describe("phone top revert", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor, userAgent: TOP_REVERT_IOS_UA, hasTouch: true });

  for (const locale of ["ja", "en"] as const) {
    test(`top-revert-sp-${locale}.jpg @top-revert`, async ({ page }) => {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
      await open(page, "/", { locale, colorScheme: "dark" });
      await waitForHydration(page);
      await settleF9(page);
      await page.screenshot({ path: join(OUT_DIR, `top-revert-sp-${locale}.jpg`), type: "jpeg", quality: 70 });
      if (locale === "ja") await page.screenshot({ path: join(OUT_DIR, "top-revert-sp-ja-full.jpg"), type: "jpeg", quality: 70, fullPage: true });
    });
  }

  // 英語の入口のカード（長い文が狭いカードで何行にも折れる。PR #117 のレビュー）。幅 320 と 390 で、入口のカードのところまで動かして撮る
  for (const width of [320, 390]) {
    test(`top-revert-sp-en-cards-${width}.jpg @top-revert`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
      await open(page, "/", { locale: "en", colorScheme: "dark" });
      await waitForHydration(page);
      await page.getByRole("main").getByRole("link", { name: "Make a Drinking Plan", exact: true }).scrollIntoViewIfNeeded();
      await settleF9(page);
      await page.screenshot({ path: join(OUT_DIR, `top-revert-sp-en-cards-${width}.jpg`), type: "jpeg", quality: 70 });
    });
  }

  // iPhone 14 の Safari の見える高さ（ツールバーの分を引いた高さ）
  test("top-revert-sp-ja-664.jpg @top-revert", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await open(page, "/", { locale: "ja", colorScheme: "dark" });
    await waitForHydration(page);
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "top-revert-sp-ja-664.jpg"), type: "jpeg", quality: 70 });
  });
});

test.describe("desktop top revert", () => {
  test.use({ viewport: DEVICES.desktop.viewport, deviceScaleFactor: DEVICES.desktop.deviceScaleFactor });

  test("top-revert-pc-ja.jpg @top-revert", async ({ page }) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await open(page, "/", { locale: "ja", colorScheme: "dark" });
    await waitForHydration(page);
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "top-revert-pc-ja.jpg"), type: "jpeg", quality: 70, fullPage: true });
  });
});

// ---- F21（@f21）----

const F21_UA = {
  ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  // iPhone の Chrome の手順（2026-12-28 Nao「実装に進む」。案C）
  "ios-chrome":
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
} as const;
const F21_BUTTON = { ja: "ホーム画面に追加", en: "Add to Home Screen" } as const;

async function blockRealInstallPromptF21(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.addEventListener("beforeinstallprompt", (event) => event.stopImmediatePropagation(), { capture: true });
  });
}

for (const os of ["ios", "ios-chrome", "android"] as const) {
  test.describe(`phone f21 install guide ${os}`, () => {
    test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor, userAgent: F21_UA[os], hasTouch: true });

    for (const locale of ["ja", "en"] as const) {
      // トップの案内（install-card-top-sp-*）は撮らない（2026-12-25 Nao の「pwaの案内はマイページにもうあるので外す」でトップから外した）。手順のシートはマイページの行から出す
      test(`install-sheet-${os}-sp-${locale}.jpg @f21`, async ({ page }, testInfo) => {
        await blockRealInstallPromptF21(page);
        await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
        await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のホーム画面の撮影" });
        await open(page, "/", { locale, colorScheme: "dark" });
        await loginViaNav(page, locale);
        await page.goto(`/profile?locale=${locale}`);
        await waitForHydration(page);
        await page.getByRole("button", { name: F21_BUTTON[locale], exact: true }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await settleF9(page);
        await page.screenshot({ path: join(OUT_DIR, `install-sheet-${os}-sp-${locale}.jpg`), type: "jpeg", quality: 70 });
      });
    }

    if (os === "ios") {
      test("install-card-profile-sp-ja.jpg @f21", async ({ page }, testInfo) => {
        await blockRealInstallPromptF21(page);
        await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
        await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のホーム画面の撮影" });
        await open(page, "/", { locale: "ja", colorScheme: "dark" });
        await loginViaNav(page, "ja");
        await page.goto("/profile?locale=ja");
        await waitForHydration(page);
        await page.getByRole("button", { name: F21_BUTTON.ja, exact: true }).scrollIntoViewIfNeeded();
        await settleF9(page);
        await page.screenshot({ path: join(OUT_DIR, "install-card-profile-sp-ja.jpg"), type: "jpeg", quality: 70 });
      });
    }
  });
}

// ---- F22（@f22）----

test.describe("phone f22 header and buttons", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  for (const [name, state] of [
    ["header-top-sp-ja.jpg", "top"],
    ["header-izakayas-sp-ja.jpg", "izakayas"],
  ] as const) {
    test(`${name} @f22`, async ({ page }) => {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
      await openF9State(page, state, "ja");
      await page.evaluate(() => window.scrollTo(0, 0));
      await settleF9(page);
      await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70 });
    });
  }

  test("header-plans-menu-sp-ja.jpg @f22", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF5State(page, "plans-list-logged-in", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const owned = page.getByRole("main").getByRole("article").filter({ has: page.locator("summary") }).first();
    await openPlanCardMenu(owned);
    await owned.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -80));
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "header-plans-menu-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("header-plan-show-owner-sp-ja.jpg @f22", async ({ page }, testInfo) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF5State(page, "plan-show-owner", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    await page.evaluate(() => window.scrollTo(0, 0));
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "header-plan-show-owner-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("header-profile-sp-ja.jpg @f22", async ({ page }) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF9State(page, "profile", "ja");
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "header-profile-sp-ja.jpg"), type: "jpeg", quality: 70, fullPage: true });
  });
});

test.describe("desktop f22 header and buttons", () => {
  test.use({ viewport: DEVICES.desktop.viewport, deviceScaleFactor: DEVICES.desktop.deviceScaleFactor });

  test("header-izakayas-pc-ja.jpg @f22", async ({ page }) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await openF9State(page, "izakayas", "ja");
    await page.evaluate(() => window.scrollTo(0, 0));
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "header-izakayas-pc-ja.jpg"), type: "jpeg", quality: 70 });
  });
});

// ---- F23（@f23）----

const F23_TEXTS = {
  ja: { write: "書く", writeSheet: "クチコミを書く", mine: "自分" },
  en: { write: "Write", writeSheet: "Write a review", mine: "You" },
} as const;

/** 居酒屋の詳細を開き、画面が動き出すのを待つ。login なら先に合成の旧ユーザーでログインする（読むだけ） */
async function openF23Detail(page: Page, locale: Locale, login: boolean): Promise<void> {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
  if (login) {
    await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    await open(page, "/", { locale, colorScheme: "dark" });
    await loginViaNav(page, locale);
  }
  await open(page, `/izakayas/${REVIEW_SHOP_MIXED}`, { locale, colorScheme: "dark" });
  await waitForHydration(page);
}

/** クチコミの節（<main> の中） */
const f23Section = (page: Page) => page.getByRole("main").locator('section[aria-labelledby="reviews"]');

for (const [device, settings, locales] of [
  ["sp", DEVICES.phone, ["ja", "en"]],
  ["pc", DEVICES.desktop, ["ja"]],
] as const) {
  test.describe(`${device} f23 detail`, () => {
    test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

    for (const locale of locales) {
      test(`reviews-detail-login-${device}-${locale}.jpg @f23`, async ({ page }) => {
        await openF23Detail(page, locale, true);
        await page.evaluate(() => window.scrollTo(0, 0));
        await settleF9(page);
        await page.screenshot({ path: join(OUT_DIR, `reviews-detail-login-${device}-${locale}.jpg`), type: "jpeg", quality: 70 });
      });
    }
  });
}

test.describe("sp f23 detail screens", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  test("reviews-detail-guest-sp-ja.jpg @f23", async ({ page }) => {
    await openF23Detail(page, "ja", false);
    await page.evaluate(() => window.scrollTo(0, 0));
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "reviews-detail-guest-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("reviews-add-sheet-sp-ja.jpg @f23", async ({ page }) => {
    await openF23Detail(page, "ja", true);
    await openDetailAddSheet(page, "ja");
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "reviews-add-sheet-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("reviews-section-sp-ja.jpg @f23", async ({ page }) => {
    await openF23Detail(page, "ja", true);
    // 合成の旧ユーザーのクチコミ（名前で出したもの）の「…」を開く（消さない）
    const own = f23Section(page).getByRole("article").filter({ hasText: "合成の旧ユーザーのクチコミです（名前で出す）。" });
    await expect(own.getByText(F23_TEXTS.ja.mine, { exact: true })).toBeVisible();
    await own.locator("summary").click();
    await expect(own.locator("details")).toHaveAttribute("open", "");
    await f23Section(page).getByRole("heading", { level: 2 }).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -80));
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "reviews-section-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("reviews-write-sheet-sp-ja.jpg @f23", async ({ page }) => {
    await openF23Detail(page, "ja", true);
    await f23Section(page).getByRole("button", { name: F23_TEXTS.ja.write, exact: true }).click();
    const sheet = page.getByRole("dialog", { name: F23_TEXTS.ja.writeSheet, exact: true });
    await expect(sheet).toBeVisible();
    // 匿名を選んだ状態（開いたときの既定）のまま、合成の本文を入れる（送らない）
    await expect(sheet.getByRole("radio", { name: "匿名で出す", exact: true })).toBeChecked();
    await sheet.getByRole("textbox", { name: "クチコミ", exact: true }).fill("合成の書きかけのクチコミです。\nどて焼きがうまい。");
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "reviews-write-sheet-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });
});

// ---- F24（@f24）----

/** チェックインする店（合成の、本人がまだ来ていない座標の新しい店）と、合成の旧ユーザーが 3 回来た店 */
const F24_TARGET = SYNTHETIC_CHECKIN_SHOPS.notVisited;
const F24_THREE = SYNTHETIC_CHECKIN_SHOPS.threeVisits;
const f24LocationOf = (id: number) => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.location!;
  return { lat: location.lat, lng: location.lng };
};
const F24_TEXTS = {
  ja: { button: "チェックイン", done: "今日はチェックイン済み", next: "次へ" },
  en: { button: "Check in", done: "Checked in today", next: "Next" },
} as const;

/** 新しい人でログインし、店から north メートル北に立って、チェックインする店の詳細を開く */
async function openF24CheckinDetail(page: Page, locale: Locale, testInfo: Parameters<typeof uniqueGoogleSub>[0], north: number): Promise<void> {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
  await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のチェックインの人" });
  await open(page, "/", { locale, colorScheme: "dark" });
  await loginViaNav(page, locale);
  const shop = f24LocationOf(F24_TARGET);
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: shop.lat + north / 111_320, longitude: shop.lng });
  await open(page, `/izakayas/${F24_TARGET}`, { locale, colorScheme: "dark" });
  await waitForHydration(page);
}

/** 合成の旧ユーザーでログインする（読むだけ） */
async function loginF24Legacy(page: Page, locale: Locale): Promise<void> {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
  await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
  await open(page, "/", { locale, colorScheme: "dark" });
  await loginViaNav(page, locale);
}

const f24Button = (page: Page) => page.getByTestId("checkin").getByRole("button");

test.describe("sp f24 checkin", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  test("checkin-detail-before-sp-ja.jpg @f24", async ({ page }, testInfo) => {
    await openF24CheckinDetail(page, "ja", testInfo, 30);
    await expect(f24Button(page)).toHaveText(F24_TEXTS.ja.button);
    await page.evaluate(() => window.scrollTo(0, 0));
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "checkin-detail-before-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  for (const locale of ["ja", "en"] as const) {
    test(`checkin-detail-after-sp-${locale}.jpg @f24`, async ({ page }, testInfo) => {
      await openF24CheckinDetail(page, locale, testInfo, 30);
      await f24Button(page).click();
      await expect(f24Button(page)).toHaveText(F24_TEXTS[locale].done);
      await page.evaluate(() => window.scrollTo(0, 0));
      await settleF9(page);
      await page.screenshot({ path: join(OUT_DIR, `checkin-detail-after-sp-${locale}.jpg`), type: "jpeg", quality: 70 });
    });
  }

  test("checkin-far-sp-ja.jpg @f24", async ({ page }, testInfo) => {
    await openF24CheckinDetail(page, "ja", testInfo, 230);
    await f24Button(page).click();
    await expect(page.getByTestId("action-notice").getByRole("alert")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "checkin-far-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("checkin-card-sp-ja.jpg @f24", async ({ page }) => {
    await loginF24Legacy(page, "ja");
    await open(page, "/izakayas", { locale: "ja", colorScheme: "dark" });
    await waitForHydration(page);
    const name = SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === F24_THREE)!.name;
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { level: 2, name, exact: true }) });
    await expect(card.getByTestId("izakaya-visits")).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "checkin-card-sp-ja.jpg"), type: "jpeg", quality: 70, fullPage: false });
  });

  test("checkin-intro-sp-ja.jpg @f24", async ({ page }) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
    await open(page, "/login", { locale: "ja", colorScheme: "dark" });
    await waitForHydration(page);
    const next = page.getByRole("button", { name: F24_TEXTS.ja.next, exact: true });
    const slides = page.locator('[role="group"][aria-roledescription]');
    // 1枚ずつ、次の枚が画面に入り切るのを待ってから押す（滑らかなスクロールの途中で押すと、同じ枚に戻ることがある）
    for (let i = 1; i <= 3; i += 1) {
      await next.click();
      await expect(slides.nth(i)).toBeInViewport({ ratio: 0.9 });
    }
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "checkin-intro-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });
});

test.describe("narrow f24 checkin", () => {
  // 320px の幅でボタン・回数の文・帯が崩れないか（実装の後のレビュー）
  test.use({ viewport: { width: 320, height: 640 }, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  test("checkin-detail-after-320-ja.jpg @f24", async ({ page }, testInfo) => {
    await openF24CheckinDetail(page, "ja", testInfo, 30);
    await f24Button(page).click();
    await expect(f24Button(page)).toHaveText(F24_TEXTS.ja.done);
    await page.evaluate(() => window.scrollTo(0, 0));
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "checkin-detail-after-320-ja.jpg"), type: "jpeg", quality: 70 });
  });
});

test.describe("pc f24 checkin", () => {
  test.use({ viewport: DEVICES.desktop.viewport, deviceScaleFactor: DEVICES.desktop.deviceScaleFactor });

  test("checkin-detail-pc-ja.jpg @f24", async ({ page }) => {
    await loginF24Legacy(page, "ja");
    await open(page, `/izakayas/${F24_THREE}`, { locale: "ja", colorScheme: "dark" });
    await waitForHydration(page);
    await expect(page.getByTestId("checkin")).toContainText("来店 3回");
    await page.evaluate(() => window.scrollTo(0, 0));
    await settleF9(page);
    await page.screenshot({ path: join(OUT_DIR, "checkin-detail-pc-ja.jpg"), type: "jpeg", quality: 70 });
  });
});

// ---- チェックインの、ログインしていないときのシート（@checkin-login）----

for (const device of ["phone", "desktop"] as const) {
  test.describe(`${device} checkin login sheet`, () => {
    test.use({ viewport: DEVICES[device].viewport, deviceScaleFactor: DEVICES[device].deviceScaleFactor });

    const file = `checkin-login-sheet-${device === "phone" ? "sp" : "pc"}-ja.jpg`;
    test(`${file} @checkin-login`, async ({ page }) => {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
      await open(page, `/izakayas/${F24_TARGET}`, { locale: "ja", colorScheme: "dark" });
      await waitForHydration(page);
      await page.getByTestId("checkin").getByRole("button", { name: F24_TEXTS.ja.button, exact: true }).click();
      await expect(page.getByRole("dialog", { name: "ログインが必要です", exact: true })).toBeVisible();
      await settleF9(page);
      await page.screenshot({ path: join(OUT_DIR, file), type: "jpeg", quality: 70 });
    });
  });
}

// ---- 居酒屋の詳細のパソコンの形（@pc-detail。差分台帳 C-056。2026-12-25 Nao が案C を選んだ）----
// 暗い配色だけ。合成データ（pnpm db:reset の後）と偽の Google だけ。店は合成のクチコミのある REVIEW_SHOP_MIXED。
// ログイン中は合成の旧ユーザー（LEGACY_GOOGLE_SUB。読むだけ）。パソコンは全体（fullPage）、スマホ（390）は今のままであることを見る全体。8枚:
// - pc-detail-<1280|1440|1024>-ja.jpg、pc-detail-1280-en.jpg: ログイン中
// - pc-detail-1280-logged-out-ja.jpg: ログインしていない（ボタン3つ・ハート無し）
// - pc-detail-1023-ja.jpg: 境目のすぐ下（タブレットの形のまま）
// - pc-detail-sp-ja.jpg、pc-detail-sp-logged-out-ja.jpg: スマホ（390×844、DPR 2）
//   PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @pc-detail

async function openPcDetail(page: Page, locale: Locale, loggedIn: boolean): Promise<void> {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
  if (loggedIn) {
    await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    await open(page, "/", { locale, colorScheme: "dark" });
    await loginViaNav(page, locale);
  }
  await open(page, `/izakayas/${REVIEW_SHOP_MIXED}`, { locale, colorScheme: "dark" });
  await waitForHydration(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await settleF9(page);
}

test.describe("pc detail layout", () => {
  for (const [locale, width] of [
    ["ja", 1280],
    ["ja", 1440],
    ["ja", 1024],
    ["en", 1280],
    ["ja", 1023],
  ] as const) {
    const file = `pc-detail-${width}-${locale}.jpg`;
    test(`${file} @pc-detail`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openPcDetail(page, locale, true);
      await page.screenshot({ path: join(OUT_DIR, file), type: "jpeg", quality: 70, fullPage: true });
    });
  }

  test("pc-detail-1280-logged-out-ja.jpg @pc-detail", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openPcDetail(page, "ja", false);
    await page.screenshot({ path: join(OUT_DIR, "pc-detail-1280-logged-out-ja.jpg"), type: "jpeg", quality: 70, fullPage: true });
  });
});

test.describe("sp detail layout unchanged", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  for (const loggedIn of [true, false]) {
    const file = loggedIn ? "pc-detail-sp-ja.jpg" : "pc-detail-sp-logged-out-ja.jpg";
    test(`${file} @pc-detail`, async ({ page }) => {
      await openPcDetail(page, "ja", loggedIn);
      await page.screenshot({ path: join(OUT_DIR, file), type: "jpeg", quality: 70, fullPage: true });
    });
  }
});

// ---- F25（@f25）----

const F25_TEXTS = {
  ja: { field: "おぢに聞くこと", send: "送る", lead: "なんでも聞いてネ。おぢが載せてる店から探すヨ😉", finished: "この相談はここまでだヨ。また聞いてネ😊" },
  en: { field: "Your question", send: "Send", lead: "Ask me anything. I'll look through the shops on this site 😉", finished: "That's all for this chat. Ask me again anytime 😊" },
} as const;

/** 新しい人でログインし、居酒屋一覧で入口を開く */
async function openF25Entry(page: Page, locale: Locale, testInfo: Parameters<typeof uniqueGoogleSub>[0]) {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
  await page.emulateMedia({ colorScheme: "dark" });
  await loginAsNewPerson(page, testInfo, locale);
  return openOjiEntry(page, locale);
}

/** 入口から「自由に聞く」を開く */
async function openF25Free(page: Page, locale: Locale, testInfo: Parameters<typeof uniqueGoogleSub>[0]) {
  const sheet = await openF25Entry(page, locale, testInfo);
  await ojiEntryButton(sheet, locale, "free").click();
  await expect(sheet.getByText(F25_TEXTS[locale].lead, { exact: true })).toBeVisible();
  return sheet;
}

/** 質問を送り、n 往復目が出るまで待つ */
async function askF25(sheet: ReturnType<typeof ojiSheet>, locale: Locale, question: string, turn: number): Promise<void> {
  await sheet.getByLabel(F25_TEXTS[locale].field).fill(question);
  await sheet.getByRole("button", { name: F25_TEXTS[locale].send, exact: true }).click();
  await expect(sheet.locator(`[data-oji-free-turn="${turn}"]`)).toBeVisible();
  // 待つ間の一言（おぢの絵つきの status）が消えるまで（カードの中にもほかの status があるので、絵で見分ける）
  await expect(sheet.locator('[role="status"]:has(img[src="/images/oji.png"])')).toHaveCount(0);
}

/** 答えの往復をシートの上の方に寄せて撮る */
async function shootF25(page: Page, sheet: ReturnType<typeof ojiSheet>, file: string, turn?: number): Promise<void> {
  if (turn !== undefined) await sheet.locator(`[data-oji-free-turn="${turn}"]`).evaluate((el) => el.scrollIntoView({ block: "start" }));
  await settleF9(page);
  await waitForAnimations(page);
  await page.screenshot({ path: join(OUT_DIR, file), type: "jpeg", quality: 70 });
}

test.describe("sp f25 oji free", () => {
  test.use({ viewport: DEVICES.phone.viewport, deviceScaleFactor: DEVICES.phone.deviceScaleFactor });

  test("oji-entry-sp-ja.jpg @f25", async ({ page }, testInfo) => {
    await openF25Entry(page, "ja", testInfo);
    await settleF9(page);
    await waitForAnimations(page);
    await page.screenshot({ path: join(OUT_DIR, "oji-entry-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  test("oji-free-start-sp-ja.jpg @f25", async ({ page }, testInfo) => {
    await openF25Free(page, "ja", testInfo);
    await settleF9(page);
    await waitForAnimations(page);
    await page.screenshot({ path: join(OUT_DIR, "oji-free-start-sp-ja.jpg"), type: "jpeg", quality: 70 });
  });

  for (const locale of ["ja", "en"] as const) {
    test(`oji-free-answer-sp-${locale}.jpg @f25`, async ({ page }, testInfo) => {
      const sheet = await openF25Free(page, locale, testInfo);
      await askF25(sheet, locale, locale === "ja" ? "静かに飲める店ある？" : "Any quiet place to drink?", 1);
      await shootF25(page, sheet, `oji-free-answer-sp-${locale}.jpg`, 1);
    });
  }

  test("oji-free-finished-sp-ja.jpg @f25", async ({ page }, testInfo) => {
    const sheet = await openF25Free(page, "ja", testInfo);
    for (const turn of [1, 2, 3]) await askF25(sheet, "ja", `合成の質問 ${turn}`, turn);
    await expect(sheet.getByText(F25_TEXTS.ja.finished, { exact: true })).toBeVisible();
    await sheet.getByText(F25_TEXTS.ja.finished, { exact: true }).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shootF25(page, sheet, "oji-free-finished-sp-ja.jpg");
  });

  test("oji-free-maps-sp-ja.jpg @f25", async ({ page }, testInfo) => {
    const sheet = await openF25Free(page, "ja", testInfo);
    const name = SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === 1)!.name;
    await askF25(sheet, "ja", `${name}って何時まで開いてる？`, 1);
    await expect(sheet.locator("[data-oji-sources]")).toBeVisible();
    await shootF25(page, sheet, "oji-free-maps-sp-ja.jpg", 1);
  });
});

test.describe("pc f25 oji free", () => {
  test.use({ viewport: DEVICES.desktop.viewport, deviceScaleFactor: DEVICES.desktop.deviceScaleFactor });

  test("oji-free-answer-pc-ja.jpg @f25", async ({ page }, testInfo) => {
    const sheet = await openF25Free(page, "ja", testInfo);
    await askF25(sheet, "ja", "静かに飲める店ある？", 1);
    await shootF25(page, sheet, "oji-free-answer-pc-ja.jpg", 1);
  });
});
