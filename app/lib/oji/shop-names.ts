// 質問の中の、載せている店の店名を探す（specs/025-oji-rag の research.md S-02）。純粋な関数。必ず資料に入れる店（retrieval.ts）と、
// Google マップで調べる店（maps-decision.ts）で使う。
// - 登録どおりの店名: 文の中にそのまま入っていれば、聞き方を問わず、その店（3文字未満の店名は比べない）
// - 略した店名（2026-12-27 Nao）: 店名を空白と記号で分け、業種・地域・本店などの一般的な言葉を外した残り。取り違えないように、
//   前後が言葉の切れ目で、店のことを聞く言葉（何時・定休日など）があり、店選びの質問（「〜な店ある？」）でないときだけ
// - 長い店名の中に含まれる短い店名は数えない。同じ略し方の店が3店を超えたら、絞れないので数えない

type Shop = { id: number; name: string };

/** 書き方をそろえる（NFKC・英字は小文字・「立ち飲み」「立ち呑み」「立呑み」を同じに） */
function canon(text: string): string {
  return text.normalize("NFKC").toLowerCase().replaceAll("飲", "呑").replaceAll("立ち呑", "立呑");
}

/** 店名の突き合わせの形（NFKC・空白を除く・英字は小文字） */
export function nameKey(text: string): string {
  return text.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
}

const SEPARATOR = /[\s\p{P}\p{S}]/u;
const SEPARATORS = /[\s\p{P}\p{S}]+/gu;

/** 登録どおりの店名を比べる短さの下限（文字） */
const NAME_MIN_LENGTH = 3;
/** 略した店名を比べる短さの下限（文字。ひらがなだけの名前は3文字から） */
const ALIAS_MIN_LENGTH = 2;
/** 同じ略し方の店がこの数を超えたら、どの店か絞れない */
const ALIAS_SHOPS_MAX = 3;

/** 一般的な言葉（これだけでは店を指さない。canon の形。長いものから外す） */
const GENERIC_WORDS = [
  ...["西成", "新世界", "通天閣", "ジャンジャン横丁", "大阪", "親子", "open"],
  ...["大衆酒場", "大衆立呑", "大衆", "昭和", "酒場", "酒処", "酒房", "酒店", "酒", "居酒屋", "鉄板居酒屋", "呑み処", "呑処", "のみや", "バー", "bar", "バル", "スタンド"],
  ...["屋台", "屋台立呑み処", "立呑み処", "立呑み", "立呑", "立ち食い", "食堂", "酒場食堂", "お食事処", "食事処", "レストラン", "キッチン", "ダイニング", "ごはん屋", "グルメ"],
  ...["喫茶", "喫茶店", "カフェ", "cafe", "珈琲", "珈琲館", "珈琲専科", "コーヒー", "コーヒーショップ", "コーヒーハウス", "甘党", "カラオケ", "karaoke"],
  ...["ホルモン", "元祖ホルモン", "本家ホルモン", "元祖", "本家", "焼肉", "焼肉ホルモン", "ホルモン鍋", "カルビ", "鉄板焼", "鉄板焼ホルモン", "鉄板", "串かつ", "串カツ", "串焼き", "串焼き屋台"],
  ...["焼鳥", "やきとり", "備長炭火やきとり", "どて焼", "どて焼き", "おでん", "お好み焼き", "お好み焼", "たこ焼き", "たこ焼", "いか焼き", "いか焼きたこ焼き", "すき焼", "すき焼き", "鍋"],
  ...["寿司", "寿し", "すし", "鮨", "うどん", "うどん店", "手打うどん", "そば", "うどんそば", "ラーメン", "らーめん", "家系らーめん", "つけ麺", "らーめんつけ麺", "中華", "中華料理", "中華家庭料理", "和洋食", "餃子", "カレー", "curry", "rice"],
  ...["本店", "支店", "花園店", "新世界店", "直売所", "店", "浴場", "温泉", "銭湯"],
]
  .map(canon)
  .sort((a, b) => b.length - a.length);
/** 一般的な言葉だけでできているか（「西成ホルモン」など） */
function isGeneric(form: string): boolean {
  return form === "" || GENERIC_WORDS.some((word) => form.startsWith(word) && isGeneric(form.slice(word.length)));
}
/** 店の枝分かれの言葉（後ろに付くもの） */
const BRANCH = /(?:本店|支店|\d+号店)$/u;

/** 場所を指す名前なので、略した店名を作らない店 */
const NO_ALIAS = /公衆トイレ/u;

/** 前後の一般的な言葉を1つずつ外した形（外すと空になるものは外さない） */
function trimmed(token: string): string[] {
  const forms = [token];
  const base = token.replace(BRANCH, "");
  if (base !== "" && base !== token) forms.push(base);
  for (const form of [...forms]) {
    const head = GENERIC_WORDS.find((word) => form.length > word.length && form.startsWith(word));
    const rest = head === undefined ? form : form.slice(head.length);
    if (head !== undefined) forms.push(rest);
    for (const target of new Set([form, rest])) {
      const tail = GENERIC_WORDS.find((word) => target.length > word.length && target.endsWith(word));
      if (tail !== undefined) forms.push(target.slice(0, -tail.length));
    }
  }
  return forms;
}

/** 作った候補（店名だけから決まるので、isolate のメモリに持ち、往復ごとに作り直さない） */
const aliasCache = new Map<string, ReadonlySet<string>>();
const ALIAS_CACHE_MAX = 2_000;

/** 略した店名の候補（canon の形。空白と記号は除く） */
function aliasesOf(name: string): ReadonlySet<string> {
  const cached = aliasCache.get(name);
  if (cached !== undefined) return cached;
  if (aliasCache.size >= ALIAS_CACHE_MAX) aliasCache.clear();
  const aliases = buildAliases(name);
  aliasCache.set(name, aliases);
  return aliases;
}

function buildAliases(name: string): Set<string> {
  const text = canon(name);
  const aliases = new Set<string>();
  if (NO_ALIAS.test(text)) return aliases;
  // 空白・かっこで分けた続きの組み合わせ（「&」「・」は名前の一部とみなして分けない）
  const tokens = text.split(/[\s()【】[\]「」]+/u).flatMap((token) => token.replace(SEPARATORS, "") || []);
  for (let from = 0; from < tokens.length; from += 1) {
    for (let to = from + 1; to <= tokens.length; to += 1) {
      const run = tokens.slice(from, to);
      const whole = run.join("");
      for (const form of run.length === 1 ? trimmed(run[0]!) : [whole]) {
        // 一般的な言葉・枝分かれだけのものと、助詞で始まる・終わる切れ端（「の穴」「俺の」）は、店を指さない
        if (isGeneric(form.replace(BRANCH, "")) || (form !== whole && /^[のと]|[のと]$/u.test(form))) continue;
        const length = Array.from(form).length;
        if (length < ALIAS_MIN_LENGTH || (length < NAME_MIN_LENGTH && /^[\p{Script=Hiragana}ー]+$/u.test(form))) continue;
        aliases.add(form);
      }
    }
  }
  return aliases;
}

/** 店のことを聞く言葉 */
const ASKS_ABOUT_SHOP =
  /何時|何曜|いつ|営業|定休|休み|やすみ|休業|開い|空い|あいて|開く|閉|しまる|やって|どこ|場所|住所|電話|予約|どんな|どう|評判|人気|有名|値段|いくら|混|並|カード|paypay|現金|禁煙|喫煙|タバコ|たばこ|メニュー|open|clos|hour|time|when|where|phone|reserv|address/u;
/** 店選びの質問（名前が出ていても、その店のことを聞いているとはみなさない） */
const LOOKS_FOR_SHOPS = /(?:店|ところ|とこ|場所)(?:って|は|、)?(?:ある|ない|あり|教えて|知ら|おすすめ|探し)|みたいな|みたいに|近くで|近くに/u;
/** 略した店名の後ろに来てよい言葉 */
const AFTER_ALIAS = /^(?:$|[\s\p{P}\p{S}]|は|って|の|が|を|に|で|と|も|さん|何|いつ|どこ|営業|定休|今日|明日|今|予約)/u;
/** 名前だけを聞く形（「〇〇は？」） */
const NAME_ONLY = /^(?:さん)?(?:は|って)?[\s\p{P}\p{S}]*$/u;
/** 前の字が同じ種類の字でも、言葉の切れ目とみなす字 */
const PARTICLES = /[のはがをにでともや]/u;

const SCRIPTS = [/\p{Script=Han}/u, /[\p{Script=Katakana}ー]/u, /\p{Script=Hiragana}/u, /[a-z0-9]/u];
const scriptOf = (char: string) => SCRIPTS.findIndex((script) => script.test(char));

/** 略した店名の前が、言葉の切れ目か（地域や業種の言葉のすぐ後ろも切れ目） */
function startsWord(before: string, alias: string): boolean {
  const last = Array.from(before).at(-1);
  if (last === undefined || SEPARATOR.test(last)) return true;
  if (GENERIC_WORDS.some((word) => word.length >= 2 && before.endsWith(word))) return true;
  return scriptOf(last) !== scriptOf(Array.from(alias)[0]!) || PARTICLES.test(last);
}

type Match = { id: number; from: number; to: number; full: boolean };

/** 文の中に店名（登録どおりか、略したもの）が入っている店の番号（店の番号の小さい順） */
export function shopsNamedIn(text: string, shops: readonly Shop[]): number[] {
  const source = canon(text);
  // 空白と記号を除いた文と、その字が元の文のどこにあるか
  let packed = "";
  const origin: number[] = [];
  for (let index = 0; index < source.length; index += 1) {
    if (SEPARATOR.test(source[index]!)) continue;
    packed += source[index];
    origin.push(index);
  }
  if (packed === "") return [];

  const matches: Match[] = [];
  const find = (id: number, key: string, full: boolean, accepts: (from: number, to: number) => boolean): boolean => {
    let found = false;
    for (let at = packed.indexOf(key); at !== -1; at = packed.indexOf(key, at + 1)) {
      const to = at + key.length;
      if (!accepts(origin[at]!, origin[to - 1]! + 1)) continue;
      matches.push({ id, from: at, to, full });
      found = true;
    }
    return found;
  };

  const asksAbout = ASKS_ABOUT_SHOP.test(source);
  const usesAliases = !LOOKS_FOR_SHOPS.test(source);
  const byAlias = new Map<string, number[]>();
  for (const shop of shops) {
    const full = canon(shop.name).replace(SEPARATORS, "");
    if (Array.from(full).length >= NAME_MIN_LENGTH && find(shop.id, full, true, () => true)) continue;
    if (!usesAliases) continue;
    for (const alias of aliasesOf(shop.name)) if (packed.includes(alias)) byAlias.set(alias, [...(byAlias.get(alias) ?? []), shop.id]);
  }
  for (const [alias, ids] of byAlias) {
    if (ids.length > ALIAS_SHOPS_MAX) continue;
    for (const id of ids) {
      find(id, alias, false, (from, to) => {
        const after = source.slice(to);
        return startsWord(source.slice(0, from), alias) && AFTER_ALIAS.test(after) && (asksAbout || NAME_ONLY.test(after));
      });
    }
  }

  // もっと長い店名の一部か、同じところに登録どおりの店名があるものは数えない
  const covered = (inner: Match) =>
    matches.some((outer) => {
      if (outer.from > inner.from || inner.to > outer.to) return false;
      const longer = outer.to - outer.from > inner.to - inner.from;
      return longer || (outer.full && !inner.full);
    });
  return [...new Set(matches.filter((match) => !covered(match)).map((match) => match.id))].sort((a, b) => a - b);
}
