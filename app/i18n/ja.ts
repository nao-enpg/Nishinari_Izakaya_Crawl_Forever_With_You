// 日本語の訳語（正）。キーは現行の訳語のキー（docs/legacy/source/locales/views.ja.yml）を引き継ぐ。
// 識別子に使えない文字は _ にする。現行の直書きを訳語にしたもの（D-007）と、新しい文言は、使う場所のキーの下に足す。
// 使わないキーは置かない（FR-013。test/i18n.test.ts が確かめる）。
export const ja = {
  layouts: {
    application: {
      title: "西成泥酔旅行",
    },
  },
  // ページの説明（<meta name="description"> と og:description。D-022。新しい文言。2026-12-05 に Nao が承認）
  meta: {
    description: "大阪・西成で飲み歩きを楽しむための居酒屋情報サイト。行きたい居酒屋を探して、はしご酒の計画を立てられます。",
  },
  static_pages: {
    top: {
      welcome: "Welcome to DEEP OSAKA", // 現行の直書き。どちらの言語でも英語のまま（Q-007）
      // 「最高の居酒屋情報を提供します」の前で行を分ける（\n。トップの <p> が white-space: pre-line で改行にする。C-044。2026-12-23 Nao）。
      // C-046 で一度「何ができるか」を言う文に替えたが、2026-12-25 Nao の「文言も元に戻す」で、説明と入口のカードの説明をこの文言に戻した
      description: "大阪西成で飲み歩きするあなたに\n最高の居酒屋情報を提供します",
      izakaya: "呑みに行く", // カードの見出しと、リンクの aria-label（現行の直書き。D-007）に使う
      izakaya_description: "行きたい居酒屋を検索できます",
      plan: "呑み計画を立てる", // カードの見出しと、リンクの aria-label（現行の直書き。D-007）に使う
      plan_description: "最高の飲み歩き計画を作れます",
    },
    contact: {
      contact_form: "お問い合わせ",
      e_mail: "メールアドレス", // 現行のキーは e-mail
      msg: "お問い合わせ内容",
      submit: "送信",
      email_placeholder: "example@mail.co.jp", // 現行の直書き（D-007）
    },
  },
  header: {
    title: "西成泥酔旅行",
    login: "Googleログイン",
    mypage: "マイページ",
    logout: "ログアウト",
    locale_ja: "JP", // 現行の直書き（D-007）
    locale_en: "EN", // 現行の直書き（D-007）
    // 言語の切り替えの枠の読み上げの名前（F22。specs/022-header-buttons の research.md の文言の案）
    locale_label: "言語",
  },
  // 画面の下のナビとヘッダーのナビ（F9 の新しい文言。案で、関門2で Nao が承認する。specs/009-design-refresh の data-model.md の 3、tasks.md T014）。
  // ログイン中の4つ目「マイページ」は header.mypage を使う
  nav: {
    label: "メイン",
    home: "ホーム",
    search: "さがす",
    plans: "旅程表",
    login: "ログイン",
  },
  // /login の画面の文言（新しい文言。2026-12-07 に Nao が承認。tasks.md T059）
  login: {
    heading: "ログイン",
    description: "Googleアカウントでログインします。旧サイトでGoogleログインを使っていた方は、そのまま引き継げます。",
    // 説明の下の、規約とプライバシーポリシーへの同意の一文（Issue #23。差分台帳 A-007。リンクは画面の一番下の LegalLinks）
    consent: "ログインすると、下の利用規約とプライバシーポリシーに同意したものとします。",
    noscript: "ログインにはJavaScriptが必要です。JavaScriptを有効にして、ページを読み込み直してください。",
  },
  // /login の画面の紹介のスライド（F9 の新しい文言。案で、関門2で Nao が承認する。specs/009-design-refresh の data-model.md の 3・4、tasks.md T028）。
  // 各枚の見出し（*.title）は data-model.md の案。説明（*.body）と絵の中の文字（illustration.*）は実装のときに作った案。
  // 絵の中の店名と旅程表の名前は架空のもの（実在の店・合成データの店の名前を使わない。店名は明らかに作り物と分かる名前。T039 のレビュー）。`{n}`・`{total}` は fillMessage で埋める
  login_intro: {
    label: "ログインするとできること",
    // 横の並び（スクロールする欄。tabindex="0"）の名前。section の名前（label）と別の言葉にする（T039 のレビュー）
    track: "スライドの一覧（左右の矢印のキーで移ります）",
    carousel: "スライドショー",
    slide: "スライド",
    slide_n: "{n} / {total}",
    prev: "前へ",
    next: "次へ",
    favorites: {
      title: "気になる店をお気に入りに",
      body: "店のハートを押すと、お気に入りに入ります。あとで見返せます。",
    },
    plans: {
      title: "呑み歩きの旅程表を作って並べる",
      body: "行きたい店を旅程表に入れて、回る順に並べ替えられます。",
    },
    // 3枚目（Issue #74。2026-12-20。F9 の「公開して X で共有」から替えた。文言は案で、PR で Nao が承認する）
    oji: {
      title: "西成おぢに相談",
      body: "おぢの質問に答えると、今の気分に合う店をすすめてくれます。",
    },
    // 4枚目（F24。specs/024-izakaya-checkins の research.md の「文言の案」。2026-12-25 関門1で Nao が承認）
    checkin: {
      title: "お店でチェックイン",
      body: "お店の近くでチェックインすると、来店した回数があなたのカードに残ります。",
    },
    mypage: {
      title: "マイページでまとめて見る",
      body: "お気に入りに入れた店を、マイページでまとめて見られます。",
    },
    illustration: {
      shop_1: "立ち呑み みほん",
      shop_2: "串かつ ためし",
      shop_3: "おでん サンプル",
      plan_name: "西成はしご酒",
    },
  },
  // アプリ内ブラウザの案内（新しい文言。2026-12-07 に Nao が承認。URL をコピーするボタンは付けない。tasks.md T070。契約: contracts/screens.md）
  in_app_browser: {
    message: "このアプリの中のブラウザでは、Googleでログインできません。SafariやChromeなどの外部のブラウザで開き直してください。",
  },
  // マイページ（/profile）と名前の編集の画面（/profile/edit）の文言（data-model.md の 5。name_label は新しい文言で、2026-12-07 に Nao が承認。tasks.md T072）
  profiles: {
    profile: "プロフィール",
    edit_name: "名前を編集",
    name_label: "名前",
    // 名前の欄の下の決まりの説明（JavaScript が無いとき。F7 の research.md R-09。案。関門2で Nao が承認する）
    name_hint: "必須・50 文字まで",
    show: {
      favorite_izakaya: "お気に入り居酒屋",
    },
    edit: {
      submit: "更新",
    },
  },
  // 居酒屋の画面の文言（data-model.md の 5。F4。tasks.md T021。キーは出そろっている）
  izakayas: {
    index: {
      // 一覧の上の操作（F20。specs/020-izakaya-list-toolbar の research.md の文言の案。2026-12-20 Nao 承認）。`{n}`・`{name}` は fillMessage で埋める
      name_label: "店名でさがす",
      tags: "タグ",
      tags_selected: "{n}つ選択中",
      // タグの欄の見出し（差分台帳 C-054。キーは app/lib/tag-categories.ts の TAG_CATEGORY_KEYS と「その他」）
      tag_categories: {
        area: "エリア",
        style: "呑み方",
        time: "呑む時間",
        food: "料理",
        mood: "店の特徴",
        other: "その他",
      },
      nearby: "近くの10件",
      map: "地図",
      result_count: "{n}件",
      nearby_count: "現在地から近い10件",
      remove_condition: "{name}を外す",
      clear_all: "すべて解除",
      search: "検索",
      // 旅程表のプルダウン（一覧の上に1つ。差分台帳 C-024）と、各カードの追加のボタン（現行の訳語。ログイン中で旅程表があるときだけ出る）
      select_plan: "旅程表を選択",
      add_izakaya: "追加",
      // 段階表示（F8。specs/008-izakaya-list-more の data-model.md の 5。2026-12-12 Nao 承認）。`{n}`・`{total}`・`{shown}` は fillMessage で埋める
      show_more: "次の10件を表示",
      show_remaining: "残りの{n}件を表示",
      shown_count: "{total}件中{shown}件を表示",
    },
    show: {
      google_map: "Google Mapで見る",
      // 旅程表に追加の枠（F15。specs/015-detail-add-to-plan の research.md R-06。関門2で Nao が承認する案）。F23 から旅程表追加のシートの見出しと案内
      add_to_plan: "旅程表に追加",
      no_plans: "旅程表を作ると、この店を旅程表に追加できます。",
      // 丸いボタンの列（F23。specs/023-izakaya-reviews の research.md の「文言の案」。関門1で Nao が承認）。`{n}` は fillMessage で埋める
      actions: "この店の操作",
      action_add_to_plan: "旅程表追加",
      action_directions: "経路検索",
      action_youtube: "動画検索",
      action_reviews: "クチコミ {n}",
      opens_new_tab: "（新しいタブで開きます）",
      sheet_close: "閉じる",
    },
    photo_alt: "居酒屋の写真",
    // ハートのボタンの名前（S-06。入っていてもいなくても同じ。入っているかは aria-pressed で伝える）
    favorite: "お気に入り",
  },
  // 旅程表の画面の文言（specs/005-plans の data-model.md の 5、tasks.md T013・T022。現行の訳語は docs/legacy/source/locales/ から。
  // 新しい文言〈untitled・form.*・show.unavailable・show.position など〉は、2026-12-12 の関門2で Nao が承認。キーは出そろっている）
  plans: {
    untitled: "名前なし",
    // 削除の確認（画面の中の確認の取り消しのボタン。Issue #85。差分台帳 C-022）
    confirm_cancel: "キャンセル",
    index: {
      create_plan: "旅程表を作成",
      create_plan_login: "旅程表を作成(Googleログイン)",
      // 持ち主のカードの「…」の読み上げの名前（F22。specs/022-header-buttons の research.md の文言の案。`{name}` は旅程表の名前か「名前なし」）
      actions: "{name}の操作",
      edit: "編集",
      delete: "削除",
      confirm_delete: "削除しますか？",
      // 旅程表一覧の分け方とカードの店の数（改善点の洗い出しの 9。2026-12-24 Nao「対応する」）。`{n}` は fillMessage で埋める
      mine_heading: "自分の旅程表",
      others_heading: "みんなの旅程表",
      item_count: "{n}店",
    },
    new: {
      submit: "作成",
      back: "戻る",
    },
    edit: {
      submit: "更新",
      back: "戻る",
    },
    form: {
      name_hint: "必須・50 文字まで",
      description_hint: "500 文字まで",
    },
    show: {
      add_izakaya: "居酒屋を追加",
      // お気に入りから追加のボタンとシート（持ち主だけ。改善点の洗い出しの 10。差分台帳 A-011）。ボタンは「居酒屋を追加」と横に並べるので短い語（390px の幅で2つが1行に入る）。`{n}` は fillMessage で埋める
      add_from_favorites: "お気に入りから",
      favorites_sheet_title: "お気に入りから追加",
      favorites_sheet_close: "閉じる",
      favorites_empty: "お気に入りの店がありません。居酒屋の一覧や詳細でハートを押すと、ここから旅程表に足せます。",
      favorites_empty_link: "居酒屋一覧へ",
      favorites_submit: "{n}店を追加",
      favorites_in_plan: "追加済み",
      // 公開の状態（持ち主だけに出す。UI 改善案の5。2026-12-24 Nao 採用）。状態の語と、それで何が起きるかの1行
      public_true: "公開中",
      public_true_note: "旅程表の一覧で、ほかの人も見られます",
      public_false: "非公開",
      public_false_note: "自分だけが見られます",
      // 共有のボタン（改善点の洗い出しの 7 の (1)。2026-12-24 Nao「1だけ対応」）。share_message は共有の本文の「<旅程表名> 」の後
      share: "共有",
      share_message: "を企画しました！ #西成泥酔旅行",
      // コピーもできなかったときに出す、リンクの欄の名前（PR #110 のレビュー）
      share_link_label: "旅程表のリンク",
      // 店のカードの「ここへ行く」（改善点の洗い出しの 5 の (1)。2026-12-24 Nao「1だけ対応」。Google マップの徒歩の経路を新しいタブで開く）
      go_here: "ここへ行く",
      opens_new_tab: "（新しいタブで開きます）",
      unavailable: "今は見られない店",
      delete: "削除",
      confirm_delete: "削除しますか？",
      move_up: "上へ",
      move_down: "下へ",
      // 並べ替えの説明（持ち主だけに出す。dnd-kit の screenReaderInstructions.draggable にも使う。Q-010）
      description: "カードをつかんで、行きたい順に動かせます（スマホは長押し）",
      // 動かした後の読み上げの知らせ（`{name}`・`{n}` は fillMessage で埋める）
      moved: "{name}を {n} 番目に動かしました",
      // 旅程表の店の位置（読み上げの名前だけに使う。`{n}` は fillMessage で埋める）
      position: "{n} 番目",
    },
  },
  // モデルの属性名（現行の activerecord の訳語。フォームの欄のラベル）
  activerecord: {
    attributes: {
      plan: {
        name: "旅程タイトル",
        public: "他の人に公開する",
        description: "旅程の説明",
      },
    },
  },
  // 今のフッターのリンクの訳語。F9 からフッターは無く、ログインの画面とマイページの一番下のリンク（app/components/legal-links.tsx）で使う
  // （FR-021、C-031。©・X の共有のタグと alt は使わなくなったので外した）
  footer: {
    contact: "お問い合わせ",
    terms_of_use: "利用規約",
    privacy_policy: "プライバシーポリシー",
  },
  // ログインの画面とマイページの一番下の、3つのリンクの並びの名前（<nav> の aria-label。新しい文言。案。F9 の FR-021）
  legal_links: {
    label: "サイトの情報",
  },
  // エラーページ（C-013・Q-006。新しい文言。2026-12-05 に Nao が承認）。404 と 405 は not_found、それ以外は server_error
  errors: {
    not_found: {
      title: "ページが見つかりません",
      body: "お探しのページは、移動または削除されたか、URL が間違っている可能性があります。",
    },
    // 本文は、画面の下の帯のサーバーの失敗の文（flash.messages.action_server_failure）と同じ形（F7 の R-11。案。関門2で Nao が承認する）
    server_error: {
      title: "エラーが発生しました",
      body: "サーバーで問題が起きました。時間を置いて、もう一度お試しください。",
    },
    // ブラウザの中で画面を移るときに通信が切れた（F7 の R-11。状態コードの数字は出さない。案。関門2で Nao が承認する）。
    // 本文は、帯の通信の失敗の文（flash.messages.action_network_failure）と同じ
    network_error: {
      title: "ページを開けませんでした",
      body: "通信がつながりませんでした。電波の良い所で、もう一度お試しください。",
    },
    back_to_top: "トップへ戻る",
  },
  flash: {
    // フラッシュの種類の読み上げの名前（D-020。新しい文言。2026-12-05 に Nao が承認）
    types: {
      success: "成功",
      danger: "エラー",
      notice: "お知らせ",
      alert: "注意",
    },
    // 操作ごとの文言。使う機能（F3 以降）が足す。キーは現行の訳語のキーの `.` を `_` に替えた名前（F3 の data-model.md の 4）
    messages: {
      oauth_login_success: "Googleアカウントでログインしました",
      user_sessions_logout_success: "ログアウトしました",
      profiles_update_success: "プロフィールを更新しました",
      favorites_not_found: "お気に入りが見つかりませんでした",
      geolocation_unsupported: "このブラウザは位置情報に対応していません",
      geolocation_failed: "現在地を取得できませんでした。位置情報の利用を許可してください",
      plans_create_success: "旅程表を作成しました",
      plans_update_success: "更新しました",
      plans_destroy_success: "削除しました",
      plans_public_false: "この旅程表は非公開です",
      plans_reorder_danger: "並び順を保存できませんでした。元の順に戻しました。",
      izakaya_plans_create_success: "旅程表に追加しました。",
      // お気に入りから旅程表に追加した（改善点の洗い出しの 10。差分台帳 A-011）
      plans_add_favorites_success: "お気に入りの店を旅程表に追加しました。",
      izakaya_plans_create_failure: "追加に失敗しました。",
      // 店の追加で旅程表を選んでいない（一覧の旅程表を選ぶ欄の下に出す。ヘッダーの下には出さない。F7 の research.md S-02 の A・R-08。案）
      izakaya_plans_plan_required: "追加する旅程表を選んでください。",
      izakaya_plans_destroy_success: "旅程表から削除しました。",
      // F14（specs/014-in-page-actions の research.md R-03。案。関門2で Nao が承認する）: ほかの画面で消えたものを外そうとしたとき
      izakaya_plans_destroy_not_found: "この店は、すでに旅程表にありません。",
      plans_destroy_not_found: "この旅程表は、すでにありません。",
      // F7 の帯の知らせ（specs/007-error-notices の data-model.md の 5。案。関門2で Nao が承認する）
      action_network_failure: "通信がつながりませんでした。電波の良い所で、もう一度お試しください。",
      action_server_failure: "サーバーで問題が起きました。時間を置いて、もう一度お試しください。",
      session_expired: "ログインが切れました。もう一度ログインしてください。",
      plans_reorder_conflict: "ほかの画面で並び順が変わっていたため、今の並び順を表示しました。",
      // 旅程表の共有のボタンで、共有のシートが無い端末のリンクのコピー（改善点の洗い出しの 7 の (1)）
      plans_link_copied: "リンクをコピーしました。",
      plans_link_copy_failure: "リンクをコピーできませんでした。出したリンクを選んでコピーしてください。",
      map_load_failure: "地図を読み込めませんでした。",
      // クチコミ（F23。specs/023-izakaya-reviews の research.md の「文言の案」。関門1で Nao が承認）。書く・消すの結果（data-model.md の 5）
      izakaya_reviews_create_success: "クチコミを投稿しました。",
      izakaya_reviews_limited: "今日はもう書けません（1日10件まで）。明日またどうぞ。",
      izakaya_reviews_create_failure: "投稿できませんでした。",
      izakaya_reviews_destroy_success: "クチコミを削除しました。",
      izakaya_reviews_destroy_not_found: "このクチコミはすでにありません。",
      // チェックイン（F24。specs/024-izakaya-checkins の research.md の「文言の案」。2026-12-25 関門1で Nao が承認）。`{distance}` は「約230m」の形
      izakaya_checkins_success: "チェックインしました",
      izakaya_checkins_already: "今日はチェックイン済みです",
      izakaya_checkins_far: "お店から{distance}離れています（100m 以内でチェックインできます）",
      izakaya_checkins_denied: "位置情報の利用が許可されていないため、チェックインできません。ブラウザの設定で許可してください。",
      izakaya_checkins_unavailable: "現在地を確かめられませんでした。電波のよい所で、もう一度お試しください。",
      izakaya_checkins_unsupported: "このブラウザでは現在地を使えないため、チェックインできません。",
      izakaya_checkins_limited: "今日のチェックインは上限（30店）に達しました",
      izakaya_checkins_unavailable_shop: "この店には今はチェックインできません",
      izakaya_checkins_failure: "チェックインできませんでした。もう一度お試しください。",
    },
  },
  // 欄の下の理由（F7。specs/007-error-notices の data-model.md の 3・5。案。関門2で Nao が承認する）。
  // fieldErrorKey（app/lib/field-errors.ts）が返すキーで引く。`{max}` は上限の数（fillMessage で埋める）
  field_errors: {
    name_blank: "名前を入力してください",
    name_too_long: "名前は {max} 文字までです",
    plan_name_blank: "旅程タイトルを入力してください",
    plan_name_too_long: "旅程タイトルは {max} 文字までです",
    plan_description_too_long: "旅程の説明は {max} 文字までです",
    contact_email_blank: "メールアドレスを入力してください",
    contact_message_blank: "お問い合わせ内容を入力してください",
    // クチコミの本文（F23。research.md の「文言の案」。関門1で Nao が承認）
    review_body_blank: "クチコミを入力してください。",
    review_body_too_long: "{max}文字以内で入力してください。",
  },
  // 残りの文字数（F7。research.md R-09。案）。`{n}`・`{max}` は fillMessage で埋める
  char_count: {
    remaining: "残り {n} 文字",
    over: "{n} 文字多いです",
    limit_reached: "{max} 文字までです",
  },
  // 画面の下の帯（F7。research.md R-01・R-05。案）
  action_notice: {
    close: "閉じる",
    login: "ログイン",
    // 追加の成功の帯の、足した旅程表へのリンク（F14。S-01 の A。案）
    view_plan: "旅程表を見る",
  },
  // 西成おぢに相談（F10。specs/010-oji-consult の contracts/screens.md、tasks.md T026。案で、関門2で Nao が承認する）。
  // おぢの文（あいさつ・質問・選択肢・理由）は Gemini が作るので、ここには置かない。`{n}`・`{total}` は fillMessage で埋める
  oji: {
    button: {
      label: "西成おぢに相談",
    },
    // おまかせの選択肢（F11。specs/011-oji-variety の research.md R-06、FR-004。2026-12-17 Nao 承認）。おまかせの問で、サーバーが選択肢の最後に足す
    omakaseChoice: "おぢにおまかせ",
    // おぢのきまぐれ（F11 US5。specs/011-oji-variety の contracts/screens.md、research.md R-15、FR-019。2026-12-17 Nao 承認）。1問目の選択肢の下のボタン
    pick: {
      button: "おぢのきまぐれ",
    },
    // ほかの店も（F11 US6。specs/011-oji-variety の contracts/screens.md、research.md R-15、FR-020。2026-12-17 Nao 承認）。おすすめの最後の回の下のボタン、
    // 「ほかの店も」の回の見出し（`{n}` は回の番号。fillMessage で埋める）、残りの店が無いときの決まった文、失敗の知らせ（前のおすすめは残す）
    others: {
      button: "ほかの店も",
      round_heading: "ほかのおすすめ その{n}",
      exhausted: "おぢがすすめられる店は、もう全部出したヨ。",
      failed: "ほかの店を探せませんでした。前のおすすめは残っています。",
    },
    sheet: {
      title: "西成おぢに相談",
      close: "閉じる",
      // 待つ間の一言（F11 US4。specs/011-oji-variety の research.md R-14、FR-017。2026-12-17 Nao 承認）。考え中に入るたびに1つ選ぶ。en と同じ数にする
      thinkingPhrases: [
        "おぢが考え中…",
        "おぢが、店の一覧をめくってるヨ…",
        "おぢが、腕を組んで考えてるヨ…",
        "おぢが、うーんと、うなってるヨ…",
        "おぢが、思い出してるトコ…",
        "おぢが、メモを見返してるヨ…",
      ],
      // 何問目か（見える文字は「1/3」、読み上げは「3問中1問目」）
      progress: "{n}/{total}",
      progress_label: "{total}問中{n}問目",
      recommended_heading: "おぢのおすすめ",
      // おすすめの店ごとの、店の詳細へのリンク（US2。FR-010）と、旅程表が無い人への案内の文（FR-011。リンクの文字は plans.index.create_plan）
      show_detail: "詳細を見る",
      no_plans: "旅程表を作ると、おすすめの店を旅程表に追加できます。",
      // おすすめの後に新しい相談を始めるボタン（US3。FR-013。回数に数える）
      retry: "もう一度相談する",
      // ログインしていない・ログインが切れたときの案内（US4。FR-014）と、ログインの画面へ進むボタンの文字（Issue #67。2026-12-20 Nao 承認）
      login_required: "Googleアカウントでログインすると、おぢに相談できます。",
      login_button: "ログイン画面に進む",
      // 失敗の知らせ（US4。FR-015・FR-019、contracts/http.md の 1。F7 の決まり: 理由が分かる言葉）。`{limit}` は1人1日の回数（fillMessage で埋める）
      errors: {
        limited_user: "今日はもう店じまいだヨ。おぢへの相談は1人1日{limit}回までです。",
        limited_site: "今日はおぢへの相談が多すぎて、おぢは休んでいます。",
        resting: "おぢは今、休んでいます。時間を置いてから、また相談してください。",
        no_izakayas: "今は、おぢがすすめられる店がありません。",
        timeout: "おぢが考えるのに時間がかかりすぎました。もう一度相談してください。",
        failed: "おぢがうまく答えられませんでした。もう一度相談してください。",
        network: "通信がつながりませんでした。電波の良い所で、もう一度相談してください。",
      },
      // 上限の知らせの「いつからまた使えるか」（日本時間）。`{time}` は retry_time で作る。retry_time の `{m}`・`{mon}`・`{d}`・`{h}`・`{mm}` は
      // 月の数・月の短い名前（Intl）・日・時・分（2桁）
      retry_at: "{time}（日本時間）から、また相談できます。",
      retry_time: "{m}月{d}日 {h}:{mm}",
    },
    // 相談の入口（F25。specs/025-oji-rag の research.md の文言の案。2026-12-27 関門1で Nao が承認）
    entry: {
      lead: "どうやって相談するカナ？😊",
      pick_label: "3問で選ぶ",
      pick_note: "おぢの質問に答えて選ぶヨ",
      free_label: "自由に聞く",
      free_note: "行きたい店や、気になる店のことを書いてネ",
    },
    // 自由に聞く（F25。同じ文言の案。`{n}` は fillMessage で埋める）
    free: {
      lead: "なんでも聞いてネ。おぢが載せてる店から探すヨ😉",
      field_label: "おぢに聞くこと",
      placeholder: "例: 静かに飲める立ち飲みある？",
      send: "送る",
      count: "{n}/{max}",
      turns_left: "このおぢにはあと{n}回聞けます",
      finished: "この相談はここまでだヨ。また聞いてネ😊",
      new_chat: "新しく相談する",
      invalid: "1〜200文字で書いてください",
      expired: "この相談は時間がたったので、新しく相談してください",
      conflict: "送れなかったかもしれません。新しく相談してください",
      // Google マップで調べた往復の、おぢの吹き出しの一言（往復ごとに1つ。Google マップの文章とは別の吹き出しに出す）
      maps_leads: [
        "Google マップで、調べてきたヨ😎👍 下を、見てネ🍺",
        "おぢ、調べものも、得意なんだヨ😎🔍 下に、書いてあるヨ👍",
        "よし、調べてきたヨ😃🍺 下の、案内を、見てネ👍 ナンチャッテ、Google マップの、おかげだヨ😅💦",
      ],
      sources_lead: "Google マップの案内",
    },
  },
  // クチコミ（F23。specs/023-izakaya-reviews の research.md の「文言の案」。関門1で Nao が承認）。`{n}` は fillMessage で埋める。キーは使う Phase で足す
  izakaya_reviews: {
    heading: "クチコミ",
    count: "{n}件",
    empty: "まだクチコミはありません",
    more: "もっと見る",
    // 50 件を超えるとき（S-02 の A）。`{n}` は出している件数の上限（50）
    capped: "新しい{n}件を表示しています",
    login_prompt: "ログインするとクチコミを書けます",
    anonymous: "匿名",
    // 本人のクチコミの印
    mine: "自分",
    // 自分のクチコミの「…」の読み上げの名前（US5。見えない文字）。`{date}` は日付
    actions: "{date}の自分のクチコミの操作",
    // 削除の確認の題（US5。「削除」「キャンセル」は今の plans.index.delete・plans.confirm_cancel）
    confirm_delete: "このクチコミを削除しますか？",
    write: "書く",
    // 書くシート（US4）。`{name}` は今の名前
    form: {
      title: "クチコミを書く",
      body: "クチコミ",
      body_hint: "必須・200文字まで",
      display: "名前の出し方",
      display_named: "ユーザー名で出す（{name}）",
      display_anonymous: "匿名で出す",
      anonymous_note: "匿名で出すと、ほかの人には名前もアカウントも分かりません。",
      name_kept_note: "名前はマイページで変えられます。投稿したクチコミの名前は、投稿したときのまま残ります。",
      submit: "投稿する",
    },
  },
  // チェックイン（F24。specs/024-izakaya-checkins の research.md の「文言の案」。2026-12-25 関門1で Nao が承認）
  izakaya_checkins: {
    button: "チェックイン",
    checking: "現在地を確かめています…",
    // その日もう済み（S-01 の A。押せないボタンの文）
    done_today: "今日はチェックイン済み",
    // 座標の無い店のボタンの下の添え書き
    no_location: "この店は位置を確かめられないため、今はチェックインできません",
    // 詳細のボタンの下。`{n}` は回数、`{date}` は「12月24日」の形
    visits_detail: "来店 {n}回・最終来店 {date}",
    visits_detail_one: "来店 {n}回・最終来店 {date}",
    // カード（一覧・マイページ）
    visits_card: "来店 {n}回",
    // 遠いときの帯の距離（10m 単位で切り上げ。1,000m 以上は km）
    distance_m: "約{m}m",
    distance_km: "約{km}km",
    // ログインしていないときに押したシート（2026-12-25 Nao。差分台帳 A-012。ボタンの文字はおぢの未ログインの案内と同じ。「閉じる」は詳細のシートの izakayas.show.sheet_close を使う）
    login_title: "ログインが必要です",
    login_text: "Googleアカウントでログインすると、お店でチェックインできます。来店した回数を記録できます。",
    login_button: "ログイン画面に進む",
  },
  // ホーム画面に追加（F21。specs/021-pwa-install の FR-006〜FR-010。文案は関門2で Nao が承認）
  pwa_install: {
    // マイページの一番下の1行（C-046。トップには出さない）。region の名前とボタンの名前は同じ
    label: "ホーム画面に追加",
    text: "ホーム画面に置くと、アプリのようにすぐ開けます。",
    button: "ホーム画面に追加",
    // 手順のシート。手順は iOS 27 と今の Chrome の画面に合わせた（2026-12-28 Nao「実装に進む」。案C）。
    // 出典: Apple の iPhone ユーザガイド（Safari のブックマークとホーム画面への追加）、Google の Chrome ヘルプ（ウェブアプリを使う。iPhone・Android）
    title: "ホーム画面に追加する",
    // iPhone・iPad の Safari（ページメニューの「共有」から）
    ios_step1: "アドレス欄の左のページメニューボタン（≡）を押して、「共有」を選びます。",
    ios_step1_note: "タブの表示を「下」か「上」にしているときは、共有ボタン（四角から上向きの矢印）を押します。",
    ios_step2: "「ホーム画面に追加」を選びます。",
    ios_step2_note: "見当たらないときは、下へスクロールします。",
    ios_step3: "「ウェブアプリとして開く」をオンのまま、「追加」を押します。",
    // iPhone・iPad の Chrome（アドレスバーの右の共有ボタンから）。2つ目の手順と注意は Safari と同じ ios_step2・ios_step2_note を使う
    ios_chrome_step1: "アドレスバーの右の共有ボタン（四角から上向きの矢印）を押します。",
    ios_chrome_step3: "右上の「追加」を押します。",
    // iPhone・iPad のほかのブラウザ（Edge・Firefox・Google アプリなど）。画面がブラウザごとに違うので、どれにも合う言い方にして図を付けない（PR #131 のレビュー）。
    // 2つ目の手順と注意は ios_step2・ios_step2_note を使う
    ios_other_step1: "画面の共有ボタン（四角から上向きの矢印）を押します。",
    ios_other_step3: "「追加」を押します。",
    // iPhone・iPad の手順の下の一文（どのブラウザでも同じ）
    ios_note: "ホーム画面から開くと、最初の1回だけもう一度ログインします。",
    // Android の Chrome（メニュー〈︙〉から）
    android_step1: "Chrome のアドレスバーの右のメニュー（︙）を押します。",
    android_step1_note: "アドレスバーを画面の下に置いているときは、下の「︙」です。",
    android_step2: "「インストールしてショートカットを作成」を選びます。",
    android_step3: "出てきた確認で「インストール」を押します。",
    // Android のほかのブラウザ（Samsung Internet・Firefox など）。どれにも合う言い方にして図を付けない（PR #131 のレビュー）
    android_other_step1: "ブラウザのメニュー（︙ か ≡）を押します。",
    android_other_step2: "「ホーム画面に追加」か「アプリをインストール」を選びます。",
    android_other_step3: "出てきた確認で「追加」か「インストール」を押します。",
    // 手順の図の中の名前（図は読み上げない。ブラウザの画面の言葉に合わせる）
    fig_share: "共有",
    fig_add_home: "ホーム画面に追加",
    fig_web_app: "ウェブアプリとして開く",
    fig_add: "追加",
    fig_install_menu: "インストールしてショートカットを作成",
    fig_install: "インストール",
    close: "閉じる",
  },
  // 店までの歩く距離と、地図のピンの札（改善1・2・8 の(1)。差分台帳 A-009・C-047。2026-12-24 Nao）。`{m}`・`{km}`・`{min}` は fillMessage で埋める
  distance: {
    walk_m: "約{m}m・徒歩{min}分",
    walk_km: "約{km}km・徒歩{min}分",
    map_here: "現在地",
    map_details: "詳細",
    map_route: "経路（徒歩）",
    map_close: "閉じる",
  },
} as const;
