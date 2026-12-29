// トップ（`/`。FR-014、docs/legacy/screens.md S01、docs/legacy/source/static_pages/top.html.erb）。
// - 見出し「Welcome to DEEP OSAKA」は、どちらの言語でも英語（Q-007）。日本語の画面では、その部分の言語を英語と示す
// - フッターは無い（F9 から。2026-12-15 Nao が関門2で決めた。FR-021、C-031。スマホで見える範囲を広く取るため）。
//   お問い合わせ・利用規約・プライバシーポリシーへのリンクは、ログインの画面とマイページの一番下（app/components/legal-links.tsx）
// - F9（specs/009-design-refresh の contracts/screens.md の 3、research.md R-05、docs/design.md の 2・3・5・9、FR-010、tasks.md T023）から:
//   - 見出し（見出しの書体。弱い光の text-shadow）と説明、その下に入口のカード2枚（写真・名前・説明。説明の地はスマホとパソコンで違う。下の TopCard）。
//     写真は今までのビール（呑みに行く）と乾杯（呑み計画を立てる）（2026-12-15 Nao が関門2で「今まで使っていた画像をそのまま継続利用」と決めた。tasks.md T049）。
//     リンクの名前（aria-label。カードの見出しと同じ文言。D-007）と説明の読み上げ（aria-describedby）は今のまま。
//     フォーカスの輪は base の層の2色の輪（シアンの 2px の輪と、地の色に固めた 2px の隙間。research.md R-07、docs/design.md の 5）
// - スマホの幅（768px 未満）は、入口の2枚を横に並べる（差分台帳 C-046。2026-12-24 Nao が UI 改善案の3を「スマホ表示のみで、パソコンは今のまま」で採用）。
//   文言は C-044 の2行（2026-12-25 Nao の「文言も元に戻す」で C-046 の前に戻した）
// - 写真と文字の置き方（差分台帳 C-058。2026-12-29 Nao がモックを見て「見出しを1行にでいきましょう」「案B」「上に合わせる」）:
//   - 今のネオンの写真（public/images/top-*。CSS の背景 .bg-photo-top）を、ヘッダーのすぐ下から <main> の下の端まで敷く。スマホとタブレットの幅は、
//     さらに下のナビの裏（--nav-offset の分）まで伸ばし、最初の画面いっぱいに出す。写真の上に、下へいくほど地の色に近づく覆い（0 → 35% → 62% → 78%）をかける。
//     写真は飾りなので読み上げない。CSS の背景なので、写真が届く前に文字とカードが出る（F1 の SC-006・R-18）。写真が届く前と届かないときは暗い地
//   - 写真は、スマホの幅は真ん中に合わせ（箱が縦長なので左右だけが切れる）、768px 以上は上に合わせる（下だけが切れ、通天閣の上まで見える）
//   - スマホの幅: 見出しを1行（文字の大きさは 2rem か画面の幅の 6.4% の小さいほう）にし、入口の2枚が動かさずに最初の画面に全部入るところまで、
//     見出しと説明を上げる（<main> の高さは最初の画面の高さなので、見出しの前の空きを伸び縮みさせ、入口の下の余白を 0.75rem にする）。
//     背の高い画面では、写真の高さを画面の 65% にしていた頃の位置（写真の下の端から 9rem 上）より下へは下げない
//   - 768px 以上: 見出しの位置は今のまま（ヘッダーの下から「画面の高さの 70%〈20rem 以上〉− 9rem」）。入口の下の余白も今のまま
// - ホーム画面に追加の案内は置かない（2026-12-25 Nao「pwaの案内はマイページにもうあるので外す」。マイページの1行は残す。C-046）
import { useId } from "react";

import { LocaleLink } from "~/components/locale-link";
import { useLocale, useT } from "~/i18n";

export default function Home() {
  const t = useT();
  const locale = useLocale();
  return (
    // 画面の高さいっぱい（ヘッダーとスマホの下のナビとおぢのボタンの分を引く）。下のナビとボタンの分の空きは <body> の下の余白（root.tsx）が持つ。
    // 写真の層（-z-10）を <main> の中に閉じ込めるため isolate にする
    // ヘッダーの下の知らせ（FlashArea）が出ている間は、その高さ（--header-flash-height。flash-area.tsx が書く）も引く（知らせが出ても入口の2枚がナビに隠れない。PR #132 のレビュー）。
    // 文字の後ろの影（下の見出しと説明）は画面の幅いっぱいに広げるので、横にはみ出す分（スクロールバーの幅）を切る
    <main className="relative isolate flex min-h-[calc(100svh-3.5rem-var(--nav-offset)-var(--oji-button-space,0px)-var(--header-flash-height,0px))] flex-col overflow-x-clip">
      {/*
        今のネオンの写真（飾り。C-058）。<main> の上の端（ヘッダーのすぐ下）から下の端まで、スマホとタブレットの幅は下のナビの裏（--nav-offset）まで伸ばす。
        スマホの幅は真ん中に合わせ、768px 以上は上に合わせる（2026-12-29 Nao「上に合わせる」）。届く前と届かないときは暗い地。
        高精細の画面ではスマホの幅でも 2560 幅の写真を使う（bg-photo-top-sharp。app/app.css。2026-12-29 Nao「大きい写真にする」）
      */}
      <div
        aria-hidden="true"
        className="bg-photo-top bg-photo-top-sharp pointer-events-none absolute inset-x-0 top-0 bottom-[calc(var(--nav-offset)*-1)] -z-10 bg-background bg-cover bg-center md:bg-top"
      >
        {/*
          覆い（2026-12-29 Nao「案B」）: 上は写真のまま、下へいくほど地の色に近づける（35% の所で 35%、65% の所で 62%、下の端で 78%）。
          見出しと説明はこの覆いの上（スマホの 390×701 で、文字の後ろのいちばん明るい所との比が見出し 3.9:1・説明 5.4:1。モックでの見積もり）
        */}
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent,color-mix(in_oklab,var(--background)_35%,transparent)_35%,color-mix(in_oklab,var(--background)_62%,transparent)_65%,color-mix(in_oklab,var(--background)_78%,transparent))]" />
      </div>
      {/*
        見出しの前の空き（C-058）。スマホの幅は伸び縮みして、入口の2枚を最初の画面の下（下のナビの上 0.75rem）に置く。
        ただし「画面の高さの 65%〈20rem 以上〉− 9rem」より大きくしない（背の高い画面で文字が下がりすぎない）。
        768px 以上は「画面の高さの 70%〈20rem 以上〉− 9rem」で固定（今の位置のまま）
      */}
      <div aria-hidden="true" className="max-h-[calc(max(20rem,65svh)-9rem)] min-h-0 flex-1 md:h-[calc(max(20rem,70svh)-9rem)] md:max-h-none md:flex-none" />
      {/*
        見出しと説明。文字が伸びたとき（横向き・200% の拡大）は、見出しの前の空きが縮み、それでも足りなければ <main> が下へ伸びる
      */}
      <div className="relative isolate mx-auto flex w-full max-w-4xl flex-col items-center gap-3 px-4 text-center md:gap-4">
        {/*
          文字の後ろの柔らかい影（飾り。PR #132 のレビュー）。覆いの濃さは写真の高さに対する位置で決まり、背の低い画面や横向きでは文字が覆いの薄い所に来るので、
          文字に付けて伸ばす。画面の幅いっぱいで、見出しの上 3rem で写真から薄く始まり、文字の後ろは地の色の 45%、説明の下 1rem で消える。
          下の覆いと重なるので、文字の後ろは覆いの濃さに関わらず 45% 以上（モックでの見積もりで、iPhone SE の 375×550 でも見出し約 7.6:1・説明約 8.5:1）
        */}
        <span
          aria-hidden="true"
          data-testid="top-text-shade"
          className="pointer-events-none absolute -top-12 -bottom-4 left-1/2 -z-10 w-screen -translate-x-1/2 bg-[linear-gradient(to_bottom,transparent,color-mix(in_oklab,var(--background)_45%,transparent)_3rem,color-mix(in_oklab,var(--background)_45%,transparent)_calc(100%-1rem),transparent)]"
        />
        <h1
          lang={locale === "ja" ? "en" : undefined}
          // スマホの幅は1行（C-058）。幅 320px でも1行に収まる大きさ（2rem か画面の幅の 6.4% の小さいほう）。
          // 文字を大きくする設定（ルートの文字の大きさ）にも付いていくよう、1.25rem より小さくしない（大きくしたときは2行に折れてよい。PR #132 のレビュー）
          className="text-[max(1.25rem,min(2rem,6.4vw))] leading-tight text-foreground [text-shadow:var(--glow-soft)] md:text-[2.75rem]"
        >
          {t.static_pages.top.welcome}
        </h1>
        {/* 説明の \n は改行にする（white-space: pre-line。日本語は「最高の居酒屋情報を提供します」の前で2行。C-044） */}
        <p className="max-w-2xl text-base leading-relaxed whitespace-pre-line text-foreground md:text-lg">{t.static_pages.top.description}</p>
      </div>
      {/* 入口の2枚は、どの幅でも横に2枚（スマホも横に並べる。C-046）。スマホの幅の下の余白は 0.75rem（最初の画面に入れる。C-058） */}
      <div className="mx-auto grid w-full max-w-3xl grid-cols-2 gap-3 px-4 pt-4 pb-3 md:pt-8 md:pb-10">
        <TopCard
          to="/izakayas"
          photoClassName="bg-photo-beer"
          title={t.static_pages.top.izakaya}
          description={t.static_pages.top.izakaya_description}
        />
        <TopCard
          to="/plans"
          photoClassName="bg-photo-cheers"
          title={t.static_pages.top.plan}
          description={t.static_pages.top.plan_description}
        />
      </div>
    </main>
  );
}

/**
 * 入口のカード（写真・名前・説明）。リンクの名前（aria-label）はカードの見出しと同じ文言（現行の aria-label の直書きを訳語に。D-007）、
 * 説明は aria-describedby で読み上げる。
 * - 写真は CSS の背景（app/app.css の .bg-photo-beer・.bg-photo-cheers）。写真が届く前に文字が出て、届く前と届かないときは --card の暗い地
 * - 名前（見出しの書体）と説明は --photo-foreground で、写真が白でも黒でも読める地の上に載せる
 *   - スマホの幅（横に2枚。C-046、UI 改善案の3）: 角丸の箱を置かず、名前と説明の後ろから上へ 3rem まで写真を地の色へぼかし（文字の上の端から下は地の色の 80% 以上）、その上に置く。
 *     余白と文字を少し小さくする（文字は 13px より小さくしない。docs/design.md の 3）。最小の高さは 160px
 *   - パソコンの幅: 今のまま、写真の下側の半透明の暗い地（--photo-scrim。角 12px）の箱の上（比は test/node/contrast.test.ts の「写真の上の文字」）。最小の高さは 224px
 * - 角 20px と --border の線（docs/design.md の 4・5）。光と影は付けない（2）。指したときは線をシアンにし、動きを減らす設定でなければ少し上へ動かす
 * - フォーカスの輪は base の層の :focus-visible のまま（輪の隙間を地の色に固めるので、写真の明るさに左右されない）。transition は transform だけにし、輪を動かさない
 */
function TopCard(props: { to: string; photoClassName: string; title: string; description: string }) {
  const descriptionId = useId();
  return (
    <LocaleLink
      to={props.to}
      aria-label={props.title}
      aria-describedby={descriptionId}
      // 写真のクラス（bg-photo-*）は cn に通さず、そのままつなぐ。cn（tailwind-merge と同じ合わせ方）は bg-photo-* を地の色のクラスと
      // みなし、後ろの bg-card とぶつかるとして写真のほうを落とす（写真が出なくなる。e2e/top.spec.ts）。bg-card は写真が届く前と届かないときの地
      className={`${props.photoClassName} relative flex min-h-40 flex-col justify-end overflow-hidden rounded-[20px] border bg-card bg-cover bg-center p-3 text-photo-foreground hover:border-primary motion-safe:transition-transform motion-safe:hover:-translate-y-0.5 md:min-h-56 md:p-4`}
    >
      <div className="relative isolate md:rounded-lg md:bg-photo-scrim md:p-4">
        {/*
          スマホの幅だけ: 名前と説明の後ろから上へ 3rem まで、写真を地の色へぼかす（飾り。読み上げない）。パソコンの幅は箱の地。
          文字の上の端から下は地の色の 80% 以上で、上の 3rem で写真へ薄れていく。ぼかしが文字に付いて伸びるので、英語のように名前と説明が
          何行にも折れて文字がカードの上のほうまで来ても、文字の後ろは濃いまま（PR #117 のレビュー）。カードの外へはみ出す分は overflow-hidden で切る
        */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-3 -top-12 -bottom-3 -z-10 bg-[linear-gradient(to_bottom,transparent,color-mix(in_oklab,var(--background)_80%,transparent)_3rem,color-mix(in_oklab,var(--background)_95%,transparent))] md:hidden"
        />
        <h2 className="text-base leading-snug md:text-xl">{props.title}</h2>
        <p id={descriptionId} className="mt-1 text-[13px] leading-normal md:text-base">
          {props.description}
        </p>
      </div>
    </LocaleLink>
  );
}
