# Research: ホーム画面に追加（PWA）の導線とアイコン（F21）

**Spec**: [spec.md](spec.md) | **Date**: 2026-12-21

## 関門1で Nao が選ぶもの（S）

### S-01 service worker を入れるか

- **A（おすすめ）**: 入れない。manifest とアイコンだけ。
  - CSP（A-003）の `worker-src` を変えずに済む。一覧の HTML をキャッシュしない方針（P7 の C-3-2）とぶつかりようがない。オフラインの表示は今回の目的（簡単に登録できる導線）に要らない。
  - iPhone はもともと service worker なしでホーム画面に置ける。Android の Chrome も、メニューからの追加は service worker なしでできる（Chrome 108 以降のスマホ。Chrome の公式ブログ「Revisiting Chrome's installability criteria」）。
  - 弱み: Chrome が自分から追加の確認（`beforeinstallprompt`）を出すかは、版によって fetch の処理を持つ service worker を求めることがある。出ないときは、カードの「追加」で手順のシートを出す（FR-008）ので、導線は使える。実物は staging の Android で確かめる。
- **B**: 何もキャッシュしない最小の service worker（fetch をそのまま通す）を入れる。Android で確認が出やすくなる見込みがあるが、CSP の `worker-src` に `'self'` を足し、`/sw.js` の配り方とキャッシュのヘッダーを決め、登録の失敗と更新の扱いのテストが増える。

### S-02 パソコンにも導線を出すか

- **A（おすすめ）**: ブラウザが自分で追加の確認を出せるとき（パソコンの Chrome・Edge でイベントが来たとき）だけ出す。押すとその確認が出る。確認を出せないパソコン（Safari・Firefox）には出さない（手順がブラウザごとにばらばらで、スマホ優先の目的から外れるため）。
- **B**: パソコンには出さない（スマホとタブレットだけ）。

### S-03 ファビコン（ブラウザのタブの 16px の絵）

- **A（おすすめ）**: 今のジョッキのまま。16px では「西成泥酔」の4文字が読めない。
- **B**: アイコンC の文字を1文字（例:「泥」）にした 32px の絵に替える（Nao が字を決める）。

### S-04 アイコンC の作り方（小さい大きさで読めるように）

モック「PWA（ホーム画面に追加）の案」の「アイコンC の見え方」に、最初の案と直した案を実物の大きさ（60px・120px）で並べた。

- **A（おすすめ）**: 直した案。文字の塊を絵の幅の約 84%（ふつうの用途）に広げ、文字の芯を明るいシアン（光の色より明るく）、光のにじみを細くし、線を少し太くする。Android の切り抜き用は、塊を安全な円（直径 80%）に収まる約 56% にする。
- **B**: 最初の案のまま（文字の塊は約 46%、光は太い）。

## 調べたこと（R）

### R-01 manifest は静的なファイルにする

- `public/manifest.webmanifest` に置く。Worker を通らないので CPU を使わず、`public/_headers` のセキュリティヘッダーがそのまま付く。拡張子 `.webmanifest` は、Cloudflare の静的ファイルの配信で `application/manifest+json` で返る見込み（E2E で型を確かめる。`e2e/headers.spec.ts` の静的ファイルの型の表に足す）。
- 言語で中身を分けない（名前は両方の言語で「西成泥酔旅行」。D-007 の meta の site と同じ）。
- `id: "/"`・`start_url: "/"`・`scope: "/"`。`start_url` に計測のクエリは付けない（GA4 の数え方を変えないため）。言語は、開いた後に利用者が切り替える（今と同じく `?locale=` で保つ）。
- `display: "standalone"`。iPhone・iPad は standalone だけに対応する（minimal-ui はただのブックマークになる。web.dev「Installation」）。
- `theme_color`・`background_color` は `#07091a`（root.tsx の theme-color と同じ）。

### R-02 head に足すもの（`app/root.tsx` の links と Layout）

- `{ rel: "manifest", href: "/manifest.webmanifest", crossOrigin: "use-credentials" }`。manifest の取得は既定で Cookie を付けないので、Cloudflare Access の後ろの staging では取得がログインの画面へ回され、失敗する。`use-credentials` で Access の Cookie を付ける（本番では Cookie が無くても同じに取れる）。
- `apple-touch-icon` は URL（`/apple-touch-icon.png`）を変えずに絵だけ替える（今の head の E2E とヘッダーの E2E がそのまま通る）。
- `<meta name="apple-mobile-web-app-title" content="西成泥酔旅行">`。iPhone で追加するとき、名前の初期値が画面の題名（「居酒屋一覧 | 西成泥酔旅行」など）にならないように。
- `apple-mobile-web-app-status-bar-style` は付けない（既定のまま。今の theme-color と viewport-fit=cover で下のナビの余白が効く。F9 の R-03）。

### R-03 どの案内を出すかの判定（純粋な関数）

`app/lib/pwa/install-guide.ts` の `decideInstallGuide(input)` が、`"hidden" | "prompt" | "ios" | "android"` を返す。

- 入力: `userAgent`、`maxTouchPoints`、`standalone`（`matchMedia("(display-mode: standalone)")` か `navigator.standalone`）、`hasPrompt`（追加の確認のイベントを持っているか）。
- `standalone` なら `hidden`。アプリ内ブラウザ（`isInAppBrowser`。A-002 と同じ一覧）なら `hidden`。
- `hasPrompt` なら `prompt`。
- iPhone・iPod・iPad（UA に `iPhone`・`iPad`・`iPod`。または `Macintosh` で `maxTouchPoints > 1` の iPadOS）なら `ios`。iPhone の Chrome なども `ios`（iOS 16.4 以降、共有から追加できる）。
- `Android` なら `android`。
- それ以外（パソコン）は `hidden`（S-02 の A）。
- サーバーでは呼ばない。カードは画面が動き出してから出す（描画の食い違いを作らない。A-002 の判定と同じ考え方）。

### R-04 追加の確認のイベントを取り逃がさない

- `beforeinstallprompt` は、画面が動き出す（hydration）前に来ることがある。`app/lib/pwa/install-prompt.ts` を root から読み込み、モジュールを評価した時点で `window` に聞き耳を立てて、イベントを `preventDefault()` して持っておく（ブラウザの小さな帯は出さず、カードから出す）。`appinstalled` が来たら捨て、カードに知らせる。
- 部品は、この小さな置き場（購読の関数を持つ）を `useSyncExternalStore` で読む。
- `prompt()` は1回しか使えない。使った後は持っているイベントを捨て、次に押されたときは手順のシート（`android`）を出す。
- インラインのスクリプトは足さない（CSP の nonce を増やさない）。

### R-05 カードとシート

- カード: `app/components/install-guide-card.tsx`。地 `--card`、線 `--border`、角 12px、中の余白 16px、説明（13〜16px）と「追加」（今の `Button`。主なボタンの地のシアン）。光は付けない（docs/design.md の 2）。
- シート: 今の `app/components/ui/sheet.tsx`（radix の Dialog。下から出る）。見出し、手順の `<ol>`、注意の一文（iPhone だけ）、「閉じる」。閉じるとボタンにフォーカスが戻る（Radix の決まり）。
- 手順（2026-12-28 に今のブラウザの画面に合わせた。Nao「実装に進む」）:
  - iPhone・iPad の Safari（iOS 27）: Apple の iPhone ユーザガイド（Safari でブックマークする／ホーム画面に追加）は「ページメニューボタン →『共有』（タブの表示が『下』『上』なら共有ボタン）→『ホーム画面に追加』（無ければ下へスクロール）→『追加』」。コンパクト表示の下のバーは左から「戻る・ページメニュー・検索欄・再読み込み・その他」（同ガイドの Safari でブラウズする）。ページメニューの絵が ≡ であることは Apple の文に無く、技術記事（salao.jp 2026-10-15）に合わせた。iOS 26 から追加したサイトは既定で「ウェブアプリとして開く」（WebKit の Safari 26.0 の記事）。
  - iPhone・iPad の Chrome: Google の Chrome ヘルプ（ウェブアプリを使う・iPhone と iPad）は「アドレスバーの右の『共有』→『ホーム画面に追加』→『追加』」。UA の `CriOS/` で見分ける（ほかの iOS のブラウザは Safari の手順のまま）。
  - Android の Chrome: Google の Chrome ヘルプ（同・Android）は「アドレスバーの右の『︙』→『インストールしてショートカットを作成』→『インストール』」。古い版の「ホーム画面に追加」「アプリをインストール」は書かない。
  - ほかのブラウザ（PR #131 のレビュー）: iOS は Safari（UA に `Version/` と `Safari/`、ほかのブラウザの印〈`FxiOS/`・`EdgiOS/`・`OPiOS/`・`OPT/`・`GSA/`・`YaBrowser/`・`DuckDuckGo/`・`Focus/`〉が無い）と Chrome（`CriOS/`）だけに画面どおりの手順を出し、ほかは「共有ボタン →『ホーム画面に追加』→『追加』」。Android は Chrome（`Chrome/` があり、`SamsungBrowser/`・`EdgA/`・`OPR/` などの印が無い）だけに画面どおりの手順を出し、ほかは「メニュー →『ホーム画面に追加』か『アプリをインストール』→『追加』か『インストール』」。どちらも図を付けない。印の無い Chrome 系（Brave など）は見分けられない。
  - 図（`app/components/install-guide-figures.tsx`）は、押すところをシアンの枠で囲んだ簡単な絵。読み上げない（aria-hidden）。押せる要素を置かない。
- トップ: 入口のカードの並び（`grid`）の後、同じ幅（`max-w-3xl`）で。マイページ: `<LegalLinks />` の直前、幅 `max-w-md`。
- JavaScript が動く前・無いときは何も描かない（空の要素も置かない。レイアウトの空きを作らない）。出たときに下にずれるのは、カードより下にある要素（トップは無し、マイページはサイトの情報へのリンクだけ）だけ。

### R-06 アイコンの作り方

- 道具: Python 3、Pillow 13.0.0、RocknRoll One（Google Fonts。OFL。リポジトリに入れない）。`public/images/README.md` の今までのやり方どおり、作るときに1回だけ流し、スクリプトと設定を README に書く。
- 作るファイル: `public/icons/icon-192.png`・`public/icons/icon-512.png`（ふつう）、`public/icons/icon-maskable-512.png`（切り抜き用）、`public/apple-touch-icon.png`（180px。ふつうの絵を縮める。今のジョッキを置き換える）。
- 絵の決まり（S-04 の A）: 地 #07091a、文字の芯 #9be6f7 前後（光より明るい）、光 #4cc9e8 のにじみ。2×2 の塊の幅はふつう 約 84%、切り抜き用 約 56%。
- 古いジョッキの apple-touch-icon の作り方は README に履歴として残す。

### R-07 テストの作り方

- 単体（Vitest）: `decideInstallGuide` の組み合わせ。manifest の JSON を読んで FR-001 の値と、書いたアイコンのファイルがあり PNG の大きさが合うこと（`test/node/` の Node のテスト）。
- E2E（Playwright。CI の Chromium）:
  - head: どの画面にも manifest（`crossorigin="use-credentials"`）・apple-touch-icon・apple-mobile-web-app-title（`e2e/head-and-analytics.spec.ts` に足す）。
  - 配信: `/manifest.webmanifest` の型と中身、アイコンの型（`e2e/headers.spec.ts` の静的ファイルの表に足す）。
  - iPhone の UA（Safari の iPhone の UA と 390×844）: トップとマイページにカード、押すと手順のシート、閉じるとフォーカスが戻る（ja・en）。
  - Android の UA で、イベント無し: 押すと Android の手順。
  - Chromium で偽の `beforeinstallprompt`（`prompt` と `userChoice` を持つ `Event` を `page.evaluate` で送る）: 押すと `prompt` が1回呼ばれ、`appinstalled` を送るとカードが消える。
  - ホーム画面から開いた形（`addInitScript` で `matchMedia("(display-mode: standalone)")` を真にする）とアプリ内ブラウザの UA ではカードが出ない。JavaScript を止めると出ない。
  - service worker が登録されていない（`navigator.serviceWorker.getRegistrations()` が空）。
- 撮影: `e2e/screenshots.spec.ts` に `@f21`（トップとマイページのカード、iPhone と Android のシート。スマホの幅 × ja・en）。

### R-08 staging での確かめ（マージの後）

- Nao の iPhone: Safari で開いてカード → 手順のとおり追加 → アイコンと名前の見え方 → 開いてブラウザの枠が無い・暗い・下のナビの余白 → ログイン（初回はし直し。Google の往復が戻るか）。
- Android（あれば）: カードの「追加」で Chrome の確認が出るか、出ないときは手順。

### R-09 CI の回し方（Nao の言葉「CIは許可制にしてください。無料枠がなくなる。」）

- GitHub Actions の CI（E2E を含む）と撮影は、流す前に毎回 Nao の許可を取る。PR を見せる前に1回にまとめる。
- この作業環境には Chromium が無いので、E2E は CI だけで流れる。型チェックと単体テストは、手元に依存を入れれば流せる（`pnpm install`。関門1で Nao に許可を聞く）。

## コードの独立したレビュー（2026-12-21。サブエージェント。高 1・中 2・低 4）

- 高-1: Trigger を使わず open で開け閉めするシートは、Radix が閉じた後に戻す先を持たず、フォーカスが body に落ちる → `onCloseAutoFocus` でボタンへ自分で戻すようにした。
- 中-2: パソコンは確認を1回使うとカードが消える（手順が無いため）→ spec の Edge Cases に書き、E2E で確かめるようにした。
- 中-3: 確認（prompt）が失敗したときに何も出ない → 失敗したら手順のシートへ進むようにした。
- 低-4: 「出ない」を確かめる E2E が、カードが出る前の再描画で通ってしまうことがある → 確かめる前に2こま待つようにした。
- 低-7: シートの overflow のクラスが2つ残る → `overflow-auto` で置き換えた。
- 低-5・6（ほかの E2E への影響、head・型・CSP・読み込み・hydration・アイコンの安全域）: 問題なし。
- converge: spec の FR-001〜FR-011・SC-001〜SC-005 と今のコードとテストを照らし、残りは無い（SC-003・SC-004 は関門2の見本とマージの後の staging）。
