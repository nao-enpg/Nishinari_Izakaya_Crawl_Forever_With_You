# 移行の道具（工程計画 P2・F2）

旧 DB（Rails 版、Koyeb の PostgreSQL）のデータを、新しい DB（D1）に移すための道具。
スクリプトは Node でそのまま動く TypeScript（型の注釈を取り除いて実行する機能を使う。ビルドは要らない）。このリポジトリは Node 26.14 以降を指定している（スクリプト自体は 22.18 以降で動く）。

設計と理由は `specs/002-data-migration/`（research.md の S-02〜S-05・S-08、contracts/ の `migrate-import.md`・`izakaya-places-table.md`）。

## 流れ

| 段階 | コマンド | 出力（すべて `.migration/` の下） | いつ |
| --- | --- | --- | --- |
| 1. 旧 DB から書き出し、移行データを作る | `pnpm migrate:local` | `legacy-export/*.csv`・`dataset.json`（**個人データを含む**）、`dataset-report.json`（件数だけ） | T17 の前と P7 の前 |
| 2. 店に place_id を付ける | `pnpm migrate:places` | `izakaya-places.csv`（店の確認のテーブル。個人データを含まない） | 1 の後。新しい店を足したとき |
| 3. D1 に取り込む | `pnpm migrate:import <local\|staging\|production> --data --places` | 取り込みの SQL（`import-<対象>.sql`）と wrangler の出力（`logs/`）。成功したら消すか聞かれる | T17（staging）と P7（本番） |
| 4. 片付け | （手で消す） | | 使い終わったら |

- `.migration/` は git が無視する。個人データを含むファイルは、ここ（またはリポジトリの外）にだけ置き、使い終わったら消す。道具は、git で管理される場所には書き出さない（止まる）。
- **実行するのは Nao の PC**（2026-12-04 決定。個人データを手元から出さない）。要るのは Git と Node（26.14 以降）と pnpm だけで、Windows の PowerShell・Mac・Linux のどれでも同じコマンドで動く（psql は要らない）。このリポジトリは public なので、GitHub Actions では動かさない。
- 画面に出るのは件数・番号・合否・理由だけ。**画面の内容と店の確認のテーブルは Claude に渡してよい**。`legacy-export/`・`dataset.json`・`import-*.sql`・`logs/` はメールアドレスや名前を含みうるので、人に渡さない。
- テイクアウトの保存済みリストとの突き合わせ（`match-takeout.ts`）は、2026-12-06 にやめた（今のテイクアウトに書き出す機能が無い。research.md S-08）。

## 準備（最初の1回だけ）

**Windows**（PowerShell。スタートメニューから「Windows PowerShell」を開く。「管理者として実行」ではなく普通に開く）

1. Node を入れる。途中で「このアプリがデバイスに変更を加えることを許可しますか」と出たら「はい」。

   ```powershell
   winget install -e --id OpenJS.NodeJS.LTS
   ```

2. PowerShell を閉じて開き直し、`node -v` で v26.14 以降が出ることを確かめる。
3. `npm` と `pnpm` を PowerShell から使えるようにする。Windows の初期設定（Restricted）では、どちらも「スクリプトの実行が無効」で止まる。
   自分のユーザーだけ、PC の中で作られたスクリプトの実行を許す設定にする（ダウンロードしたスクリプトは、署名が無ければ止まったまま）。

   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```

4. pnpm を入れる（版は `package.json` の `packageManager` と同じ）。

   ```powershell
   npm install -g pnpm@12.26.0
   ```

5. リポジトリを clone して、依存関係を入れる。

   ```powershell
   cd ~
   git clone https://github.com/nao-enpg/Nishinari_Izakaya_Crawl_Forever_With_You.git
   cd Nishinari_Izakaya_Crawl_Forever_With_You
   pnpm install
   ```

- 前から別のやり方で入れた古い pnpm があると、`pnpm install` で「`…\pnpm\.tools\pnpm\12.26.0\bin\..\node_modules\pnpm\pnpm` は、内部コマンドまたは外部コマンド…として認識されていません」と出て止まることがある（古い pnpm が 12.26.0 に自分で切り替えようとして失敗する。2026-12-06 に Nao の PC で起きた）。そのときは、`pnpm` の代わりに `npx pnpm@12.26.0` と打つ（例: `npx pnpm@12.26.0 install`、`npx pnpm@12.26.0 migrate:import staging --check`）。初めてのときは「Ok to proceed? (y)」と聞かれるので `y`。
- VS Code のターミナルで `node` が「認識されません」と出るときは、Node を入れる前から VS Code が開いていた。VS Code を全部のウィンドウで閉じて開き直す。

**Mac・Linux**: Node 26.14 以降と pnpm 12.26.0 を入れ、clone して `pnpm install` を実行する。

毎回、始める前にリポジトリのフォルダで次を流す。

```powershell
cd ~\New_Nishinari_Izakaya_Crawl   # 2026-12-26 より後に clone した PC では、Nishinari_Izakaya_Crawl_Forever_With_You
git pull
pnpm install
```

## 1. 旧 DB から書き出し、移行データを作る（`pnpm migrate:local`）

```powershell
pnpm migrate:local
```

- 旧 DB の接続文字列（Koyeb の画面にある `postgres://…`）は、実行中に聞かれる。貼り付けて（Ctrl+V か右クリック）Enter。何も表示されないが、受け付けている。画面にも履歴にも残らない。
- 旧 DB には、読み取り専用のトランザクションで接続する（`scripts/legacy-db/export.sql`。書き込みの文が入っていれば、接続する前に止まる）。TLS の証明書も確かめる。
- 出力: `.migration/legacy-export/`（旧 DB の書き出し）、`.migration/dataset.json`（移行データ）、`.migration/dataset-report.json`（件数・移さなかった行・新しい番号の振り始め。個人データを含まない）。
- 画面には、件数・直した行・移さなかった行・新しい番号の振り始め・確認が要ることを、番号だけで出す。

中で動くのは、次の2つ（個別に動かすこともできる）。

```sh
node scripts/legacy-db/export.ts .migration/legacy-export         # 環境変数 LEGACY_DATABASE_URL があればそれを使う
node scripts/migrate/build-dataset.ts --legacy .migration/legacy-export --out .migration/dataset.json
```

- 書き出さない列: Google 由来の列（formatted_address・lat・lng・photo_reference・image・opening_hours）、パスワードの列（crypted_password・salt）。
- 日時は UTC の ISO 8601、NULL は `\N`。`sequences.csv` には各テーブルのシーケンスの値が入る（新しい番号の振り始めに使う）。

変換の決まり（`lib/dataset.ts`。根拠は plan.md の P2、`docs/legacy/data.md`、差分台帳）

- 店・旅程表・ユーザー・お気に入り・旅程表の店の番号と、作成日時を引き継ぐ。
- 新しい番号は、旧番号の最大値とシーケンスの値の大きい方の続きから振る（欠番は再利用しない）。
- `authentications.uid`（Google アカウントの ID）を、ユーザーの `googleSub` にする。1人に複数あれば最初の1件だけを使う。
- メールアドレスは移行データに残るが、取り込みは読まない（D1 に入れない。C-018）。
- 店名とタグ名の前後の空白を除く。空の紹介文は NULL にする。旧 URL は `legacyUrl` として残し、CID を取り出す（どちらも place_id の照合にだけ使い、D1 には移さない。C-004）。
- タグの表示順は旧番号の順。
- タグの見出し（居酒屋一覧の「タグ」の欄でまとめる見出し。差分台帳 C-054）: 取り込みは、移行データか `tags.csv` のタグを入れた後に、見出しが空のタグのうち名前の分かるもの（`app/lib/tag-categories.ts` の `TAG_CATEGORY_SEED`）に見出しを入れる（マイグレーション 0006 と同じ文）。DB で見出しを変えたタグは上書きしない。`tags.csv` で足した新しいタグは「その他」に出る（見出しを付けるときは Claude に頼む。`TAG_CATEGORY_SEED` に名前を足すと、取り込みで見出しが入る。例: 「ロッカー」は店の特徴）。
- 旅程表の店の並び順は、`row_order` の順に 0, 1, 2… と振り直す。NULL は最後、同じ値と NULL どうしは番号順（現行と同じ）。
- 公開設定の NULL は非公開にする。
- お気に入りと、店とタグの組の重複は1件にまとめる（番号の小さい方を残す）。親の無い行は移さない。
- 値を変えずに移し、警告だけ出すもの: 旅程表名が空（D-015）、同じ店を同じ旅程表に重ねたもの（D-014）、同じ名前のタグ。

2026-12-04 の旧 DB の調査（`docs/legacy/db-survey.md`）では、重複・孤立・NULL の並び順は 0 件だった。

## 2. 店に place_id を付ける（`pnpm migrate:places`）

```powershell
pnpm migrate:places
```

- サーバー用の Places API キーを画面で聞かれる（staging の secret `PLACES_SERVER_KEY` と同じもの。T24）。表示しない・保存しない。環境変数 `PLACES_SERVER_KEY` があればそれを使う。
- 移行データの店ごとに、Google で place_id を探し、`確定` と `要確認: <理由>` に振り分けて、`.migration/izakaya-places.csv`（店の確認のテーブル）に書く。前のテーブルは `izakaya-places.csv.bak` に残す。
- もう一度動かすと、place_id が空の行だけを探し直す（Nao が書いた place_id と `なし` の行は探さない）。
- 画面には件数だけを出す。
- **旧番号の行の `タグ`・`紹介文` の写し（F12）**: 移行データがあるとき、旧番号の行の `タグ` に今のタグ（表示順に `、` で区切る）を、`紹介文` に今の紹介文を写す。写すのは、列ごとに、**その列の旧番号の行の欄がすべて空のときの最初の1回だけ**。写した後はテーブルがその2列の正になり、空の欄は取り込みで「変えない」の意味だけになる（`pnpm migrate:places` を流しても写り直らない）。列の欄を全部空にしたときだけ、次の `pnpm migrate:places` で写り直る。欄が1つでも書いてある列は写さず、「写さなかった列」と出す。
- **`dataset.json` を消す前に、最初の写しを流す**。写しは `dataset.json` を読むので、消した後は写せない（旧番号の行の欄は書いてあるまま残る）。P6 の移行のリハーサルの片付け（`docs/p6/migration-rehearsal.md` の 7）で消してしまったら、`pnpm migrate:local` で作り直す（旧 DB が要る）。

### テーブルを Excel で直す

1. `.migration/izakaya-places.csv` を Excel で開く（BOM 付きの UTF-8 なので、そのまま開ける）。
2. 直すところ（列の名前は変えない。順は変えてよい）:
   - **`要確認` の店の `place_id`**: `候補1のリンク`〜`候補3のリンク` と `旧の店のリンク` を開いて同じ店か確かめ、合う候補の place_id を `place_id` の欄に写す。どれでもなければ、Google マップで調べて書く。付けないと決めたら `なし`。空のままは「未定」（取り込みで変えない）。
   - **`非表示`**: 載せない店に `1`。**行は消さない**（消した店は、取り込みで「表示中の店がテーブルに無い」と止まる。旧番号の店の行を消してしまったら、`pnpm migrate:places` を流し直すと戻る）。
   - **新しい店**（旧サイトの停止の後に増えた店）: 行を足し、`番号` は空のまま、`店名`（必須）・`店のリンク`（Google マップの共有のリンク）・`紹介文`・`タグ`（今あるタグか `tags.csv` に書いたタグの名前を `、` で区切る）を書く。足したら、もう一度 `pnpm migrate:places` を流す（リンクから place_id を探す）。
   - **旧番号の店の `タグ`・`紹介文`（F12）**: 直したい店の欄だけを書き換える。空の欄は「変えない」。タグを全部外す・紹介文を消すときは `なし` と書く（下のテーブル）。
3. 「名前を付けて保存」で、ファイルの種類を **「CSV UTF-8（コンマ区切り）」** にして保存する。
4. **保存したら Excel を閉じる**。開いたままだと、`pnpm migrate:places` がテーブルを書けずに止まる（Windows のファイルのロック）。

`タグ` と `紹介文` の欄の意味は、旧番号の行と新しい店の行で違う（`紹介文` の `なし` に気をつける）。

| 欄 | 旧番号の行（`番号` がある） | 新しい店の行（`番号` が空） |
| --- | --- | --- |
| `タグ` が空 | 変えない | 全部外す |
| `タグ` に名前 | その名前のとおりにそろえる | その名前のとおりにそろえる |
| `タグ` が `なし` | 全部外す | 「知らないタグの名前」で止まる |
| `紹介文` が空（空白だけも） | 変えない | 紹介文を空にする |
| `紹介文` に文 | 改行と前後の空白をそろえて、今の紹介文と違えば書く（更新日時が取り込みの時刻になる） | そのまま書く |
| `紹介文` が `なし` | 紹介文を消す | 「なし」という文の紹介文になる |

- **Excel が値を変えることがある**: 先頭が `=`・`+`・`-`・`@` の文を式として読む、`1-2` のような文を日付にする、など。保存する前に欄を見直す。取り込みの前の見込み（下の「3. D1 に取り込む」）の変わる行の番号に、触っていない行が出たら取り込まない。
- **新しいタグを足す（`.migration/tags.csv`。F12）**: Excel で新しいブックを作り、A1 に `名前` と書き、A2 から下に足すタグの名前を1行に1つ書いて、`.migration/tags.csv` に「CSV UTF-8（コンマ区切り）」で保存する（ほかの列はメモで、読まない）。名前は 20 文字まで、`、`・`・`・`|` と改行を含まない、`なし` でない。取り込み（`--places`）は、DB に無い名前だけを表示順の最後へ足し、同じ取り込みで店の行に付けられる。DB のタグと表記だけ違う名前（全角と半角、大文字と小文字、空白）は止まる。ファイルから名前を消しても DB のタグは消えない。タグの名前の変更・削除・並べ替えはできない。
- DB のタグを消す・名前を変える（Claude に頼む）ときは、**先に `tags.csv` からその名前を消す**（残っていると、次の取り込みで足し直される）。
- 足したタグをおぢの題材に効かせるときは、Nao が `app/lib/oji/oji-topics.md` の「関わるタグ」に足す（文書を直したら `pnpm test`）。足さなくても、店のタグとしておぢの材料には入る。

### テーブルを手元のページで直す（Excel の代わり）

`scripts/migrate/sheet-editor.html` は、店の確認のテーブルと `tags.csv` を直すための、手元用のページ（1つのファイルだけ。サーバーも `pnpm install` も要らない）。Excel のように値を変えてしまうことが無く、旧番号の店のタグ・紹介文の「変えない（空）」と「なし」を選べ、保存の前に取り込みと同じ決まりで確かめる。

1. エクスプローラーで `scripts\migrate\sheet-editor.html` を右クリック →「プログラムから開く」→ **Chrome か Edge**（ほかのブラウザは、保存がダウンロードになる）。
2. 「izakaya-places.csv を開く」で `.migration\izakaya-places.csv` を選ぶ。タグを足すときは、「tags.csv（足すタグ）」のタブで `.migration\tags.csv` を開く（まだ無ければ「新しく作る」→「別の名前で保存」で `.migration\tags.csv` に保存する）。両方を開いておくと、`tags.csv` の名前を店のタグとして選べる。
3. 直す。
   - 旧番号の店: `place_id`（要確認の店は「place_id に写す」で候補を写せる。「地図で見る」は Google マップを新しいタブで開く）、`非表示`、`紹介文` と `タグ`（「変えない（空）」「なし」「書く／指定する」を選ぶ）。旧番号の店の行は消せない（載せないなら非表示）。
   - 新しい店: 「＋ 新しい店を足す」で行を足し、店名と店のリンク（Google マップの共有のリンク）、紹介文、タグを書く。新しい店の行は消せる。
   - 上の絞り込みで、店名か番号、要確認・place_id が空・変更あり・問題あり の行だけを出せる。
4. 「上書き保存」（Ctrl+S）。初めての保存のときに、ブラウザが「ファイルの編集を許可する？」と聞くので許可する。直すところ（赤）があると保存しない（行の番号と理由が出る）。注意（黄。知らないタグの名前、place_id の無い新しい店など）は保存できる。開いた後にファイルが書き換えられていたら（`pnpm migrate:places` を流したなど）、上書きの前に聞く。
5. いつもどおり流す（新しい店を足したら、先に `pnpm migrate:places`）。

```powershell
pnpm migrate:import staging --check     # 見込み（変わる行の番号）を見る。触っていない行が出たら取り込まない
pnpm migrate:import staging --places
```

- 保存の形は道具と同じ（BOM 付きの UTF-8、CRLF、列の順と知らない列はそのまま）。直していないファイルは、開いて保存しても同じ中身になる。
- このページはネットにつながらない（外の部品もフォントも読まない）。開くのは自分で選んだ CSV だけで、見出しが合わないファイル（`legacy-export\` の CSV など）は中身を見せずに断る。
- ページの確かめは、ファイルだけで分かるもの。DB のタグにあるか・表記だけ違うかなどは、いつもどおり取り込みが確かめる。
- Excel で開いたままだと保存できない。Excel を閉じてから保存し直す。
- 念のため「控えをダウンロード」で、開いたときの中身をダウンロードフォルダに残せる。

列の意味と、道具の振る舞いの細かいところは `specs/002-data-migration/contracts/izakaya-places-table.md` と、F12 で変わったところは `specs/012-place-sheet-tags/contracts/places-table.md`。テーブルと `tags.csv` は個人データを含まないので、迷ったら Claude に渡して相談してよい。

## 3. D1 に取り込む（`pnpm migrate:import`）

| 対象 | 書く先 |
| --- | --- |
| `local` | 手元で試す D1（`.migration/local-d1`。道具がマイグレーションも当てる。`pnpm dev` の D1 とは別） |
| `staging` | staging の D1（対象の名前を打ち直して確かめる） |
| `production` | 本番の D1（P7 で使う。同上） |

- 何を取り込むかを指定する: `--data`（移行データ）、`--places`（店の確認のテーブル）。両方を付けると、1つのまとまりで両方を取り込む。
- ファイル全体が1つのまとまりで当たるので、途中で止まっても何も書かれていない。原因を直して、同じコマンドを流し直せばよい。
- 取り込みの後に、件数と組を移行データ・テーブルと突き合わせて、テーブルごとに「一致・不一致」を出す。
- 止まった理由と、すること: `specs/002-data-migration/contracts/migrate-import.md` の「止まる理由」（F12 で変わったところは `specs/012-place-sheet-tags/contracts/migrate-import.md`）。
- `--places` のとき、`.migration/tags.csv` があれば読む（入力の2行目に名前の数か「無い」が出る）。
- **取り込みの見込み（F12）**: `--check` は、店の確認のテーブルがあって DB の印が `migration` なら、何も書かずに、タグと紹介文の変わる数（足すタグ・タグが変わる店と足す組・外す組・紹介文が変わる店）と、変わる行の番号（テーブルの行の番号と店の番号）を出す。`--places` も、旧番号の行のタグ・紹介文か `tags.csv` の名前があるときは、当てる前に同じ見込みを出す。見込みはタグと紹介文だけで、取り込み全体が通るかは言わない（知らないタグの名前などの検査は、取り込みが止めて行の番号を出す）。

### おぢの店のベクトル（F25。`--places` の最後と `--embeddings`）

西成おぢの「自由に聞く」が店を探すための、店ごとの検索用のベクトル（Gemini の埋め込み）を、取り込みの最後に作る（`specs/025-oji-rag` の research.md S-06 の B・R-18）。

- `--places` で取り込みが成功したら、最後に、紹介・タグ・店名が変わった店とベクトルの無い店だけを作る。
- `--embeddings` だけを付けると、取り込みをせずに全店を作り直す。本番に F25 をデプロイした後に1回流す（`pnpm migrate:import production --embeddings`）。`--places --embeddings` なら、取り込みの後に全店を作り直す。
- Gemini の API キーは、環境変数 `GEMINI_API_KEY` で渡す（Places のサーバー用キーと同じく、リポジトリと `.migration/` に置かない）。PowerShell なら、流す前に `$env:GEMINI_API_KEY = "<キー>"`。
- キーが無い・埋め込みや書き込みに失敗したときは、その段を飛ばして1行で知らせ、取り込みは成功のまま。取りこぼしは毎時の定期処理が1回20件ずつ作る。
- 画面に出るのは店の数と合否だけ（店名・紹介・ベクトル・キーは出さない）。クチコミのベクトルはここでは作らない（書いたときと毎時の定期処理で作る）。

### Cloudflare の API トークンを作る（T23。staging・production に書くとき）

D1 の編集だけができる、期限つきのトークンを作る（`wrangler login` は使わない。アカウントのほぼ全部を触れるトークンが PC に残るため。research.md S-03）。

1. Cloudflare のダッシュボードで、「アカウントの管理」→「Account API Tokens」→「トークンを作成する」（アカウントの持ち物のトークン。デプロイのトークン `nishinari-deploy` と同じ種類で、2026-12-06 の staging の取り込みで動いた。右上の人のアイコン →「プロフィール」→「API トークン」でも動く）。デプロイのトークンは権限が広いので使い回さない。
2. 「カスタムトークンを作成する」の「始める」を押す。
3. 名前: 例「D1 移行（staging）」。
4. 権限: 「アカウント」・「D1」・「編集」の1行だけ。
5. アカウントリソース: 「含む」・Nao のアカウント（この欄が無ければ、そのままでよい）。
6. TTL（有効期限）: 取り込みの日から数日後まで（P7 では作り直す）。
7. 「概要に進む」→「トークンを作成する」。表示されたトークンは、その画面でしか見られない。**チャットにも、ファイルにも貼らない**（使うときは、取り込みの道具が画面で聞く）。
8. アカウント ID は、ダッシュボードの「Workers & Pages」の右側（または、アカウントのホーム）にある。秘密ではないが、リポジトリには書かない。

取り込みの道具は、トークンとアカウント ID を画面で聞く（トークンは表示しない）。環境変数 `CLOUDFLARE_API_TOKEN`・`CLOUDFLARE_ACCOUNT_ID` があればそれを使う。どちらも wrangler にだけ渡し、ファイルに書かない。権限が足りないと出たら、画面の内容を Claude に渡す（足りない権限の名前を wrangler が出す）。

> **`--data` だけを流すと、テーブルで外したタグの組が移行データから戻る**（`--data` は移行データの組を足すだけ）。テーブルでタグを直したら、`--data` と `--places` は一緒に流す。公開の後は `--data` を使わない。

### 流す順（staging。T17）

```powershell
pnpm migrate:import staging --check                                    # 何も書かずに、接続と読めることを確かめる
pnpm migrate:import staging --data --places --rehearse-failure         # 失敗の練習（最初に1回）。わざと失敗し、件数が前と同じことを確かめる
pnpm migrate:import staging --data --places                            # 取り込む
```

- `--places` のテーブルが途中でも、取り込んでよい（`--data` だけでもよい）。テーブルを直したら、後から `--places` だけで反映できる。
- 公開の後に店を足す・非表示を変える・タグと紹介文を直す・タグを足すときは、`--check` で見込みを見てから `--places` だけを流す（移行データは使わない）。
- 新しい店の `place_id` を選び直すと、前の店の行が無くなるので、取り込みは「表示中の店がテーブルに無い」で止まり、前の店の番号を出す。前の店を非表示にしてよければ、`--places --hide-missing` で流し直す（消さずに非表示にする。旅程表やお気に入りに入っていても壊れない）。
- 時々 `pnpm migrate:import <対象> --check` を流すと、place_id の確認で問題のある店（Google に無い・ほかの店とぶつかる）の数と番号が出る。
- 手元で試すときは、合成の移行データ（`node scripts/seed/write-synthetic-dataset.ts`。実データがあるときは止まる）で `pnpm migrate:import local --data` を流す。

### 流す順（本番。P7）

本番の D1 への最初の取り込みも、staging と同じ順で、対象を `production` にして流す（本番の Worker とマイグレーションを main から出した後）。

1. 移行データは、staging に入れたときの手元の `.migration/dataset.json` をそのまま使う（旧 DB〈Koyeb〉にはつながない。2026-12-20 Nao。旧サイトは止まっていて旧 DB は変わらない）。`dataset.json` が無いときは `node scripts/migrate/build-dataset.ts --legacy .migration/legacy-export --out .migration/dataset.json` で手元の書き出しから作り直す
2. 店の確認のテーブルは、staging で使ったもの（`.migration/izakaya-places.csv`）をそのまま使う。直したら `pnpm migrate:places` を流し直す。
   - 最初の写しの後に、旧 DB の紹介文かタグが変わっていたら、テーブルのその列（`紹介文` か `タグ`）の欄を全部空にしてから `pnpm migrate:places` を流し、写し直す（欄が1つでも書いてある列は写り直らない）。
3. トークンを作り直す（上の「Cloudflare の API トークンを作る」。staging のものは期限が切れているはず）。
4. 次を順に流す。どれも、確かめのために対象の名前（`production`）を打ち直す。

```powershell
pnpm migrate:import production --check                                    # 何も書かずに確かめる。DB の印は「なし」、行は 0 件のはず
pnpm migrate:import production --data --places --rehearse-failure         # 失敗の練習（1回）
pnpm migrate:import production --data --places                            # 取り込む。突き合わせがすべて「一致」になること
```

- `--check` か取り込みが「印の無い DB に行がある」で止まったら、取り込みの前に本番でログインした・試しに書いた行がある。何も書かれていないので、Claude に相談する。
- 取り込んだ後は、下の「4. 片付け」をする（`dataset-report.json` も、P7 の突き合わせが済んだら消してよい）。
- 公開の後に店を足す・非表示を変えるときは、`pnpm migrate:import production --places` だけを使う（`specs/002-data-migration/quickstart.md` の 7）。

## 4. 片付け

使い終わった `.migration/` のファイルを消す。`--check` だけを流した後も、`logs/` を消す（見込みの問い合わせの出力に、店の紹介文とタグの名前が入る）。

| 消すもの | 残してよいもの |
| --- | --- |
| `legacy-export/`・`dataset.json`（メールアドレスを含む。**P7 の本番の取り込みと突き合わせが済むまで消さない**。旧 DB にはもうつながないので、本番はこの手元のファイルで取り込む。消す前に、`pnpm migrate:places` の最初の写しを済ませる）、`import-*.sql`・`logs/`（名前などを含みうる）、`local-d1/` | `dataset-report.json`（P7 の突き合わせで使う。件数だけで、個人データを含まない。P7 まで残してよい）、`izakaya-places.csv` と `.bak`（店を足すときに使う。個人データを含まない）、`tags.csv`（タグを足すときに使う。個人データを含まない） |

## うまくいかないとき

| 画面のメッセージ | すること |
| --- | --- |
| 「このシステムではスクリプトの実行が無効になっている」 | 準備の 3 |
| `node` や `pnpm` が「認識されません」 | PowerShell を開き直す。だめなら準備の 1・4 をやり直す |
| `pnpm install` で「`…\.tools\pnpm\12.26.0\…\pnpm` は…認識されていません」 | 古い pnpm が入っている。`pnpm` の代わりに `npx pnpm@12.26.0` と打つ（準備の 5 の後の注意） |
| 「先に pnpm install を実行してください」 | リポジトリのフォルダで `pnpm install` |
| `password authentication failed` | 接続文字列のコピー間違い。Koyeb の画面からコピーし直す |
| `self-signed certificate`、`unable to verify` などの証明書のエラー | 接続文字列の末尾に `&sslmode=no-verify`（`?` が無ければ `?sslmode=no-verify`）を付けて貼り直す。暗号化はしたまま、証明書の確認だけを省く（旧 DB の調査で使った psql と同じ） |
| `timeout`、`ECONNREFUSED` など | Koyeb の画面で、DB が動いているか確かめる |
| 「Excel でテーブルを閉じてから、もう一度動かしてください」 | Excel を閉じてから流し直す（テーブルは変わっていない） |
| 「CSV UTF-8 で保存し直す」 | Excel で「CSV UTF-8（コンマ区切り）」を選んで保存し直す |
| キーが拒まれた | Google Cloud で、サーバー用キーの API の制限（Places API (New)）と課金を確かめる |
| 権限が無い・届かない（取り込み） | トークンの権限（D1 の編集）、アカウント ID、トークンの期限を確かめる |
| 「表示中の店がテーブルに無い」（取り込み） | 出た番号の店の行を消していないか確かめる（旧番号の店は `pnpm migrate:places` で戻る。載せないなら非表示に `1`）。新しい店の place_id を選び直したときなど、非表示にしてよいなら `--hide-missing` を付けて流し直す |
| 「移行データの店の行が無い」（取り込みの書く前の確かめ） | 同上。`pnpm migrate:places` を流し直すと、消した旧番号の行が戻る |
| 「新しい店の place_id が既にある店と同じ」（取り込み） | 載っている新しい店の行の `place_id` は、最初に選んだ ID のままにする（定期の処理が DB の ID を置き換えても、テーブルは直さない）。ほかの店と同じ店なら、その行を消す |
| 「選び直した place_id がほかの店と同じ」（取り込み） | 出た行の place_id を直す。テーブルから消して非表示にした新しい店の ID を、旧番号の店に付けたいときは、Claude に相談する |
| 「合成の移行データなので、… には取り込まない」 | `.migration/dataset.json` が手元で試す合成データになっている。`pnpm migrate:local` で作り直す |

どれにも当たらなければ、画面の内容を Claude に貼る。接続文字列・トークン・キーは画面に出ないが、エラーの文にホスト名や DB のユーザー名が入ることがあるので、貼る前にその部分を `***` に置き換える。

## テスト

```sh
pnpm test:scripts                                  # 移行データ・place_id の付与・取り込みの道具（合成データ。CI でも動く）
pnpm test                                          # 上に加えて、取り込みの SQL を手元の D1 に当てるテスト（workerd）
TEST_DATABASE_URL='postgres://…/postgres' scripts/legacy-db/test-export.sh   # export.sql と export.ts（手元の PostgreSQL。CI でも動く）
```

- `test/fixtures/legacy-export/` は、合成データ（`scripts/legacy-db/fixture.sql`。実データではない）を `export.sql` で書き出したもの。`export.sql` か `fixture.sql` を変えたら、`UPDATE=1` を付けて `test-export.sh` を実行し、作り直す。
- テストは実データを使わない（Google への問い合わせは差し替える）。
