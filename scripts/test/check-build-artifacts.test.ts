// ビルドの出力の検査（scripts/check-build-artifacts.ts）のテスト（specs/003-auth-mypage の contracts/test-login.md の「ビルドの出力の検査」と「テスト」、
// research.md R-21、FR-028・FR-029、tasks.md T040）。一時のディレクトリにビルドの出力の見本を置き、検査を本当に流す。
// F4 で、Google の偽の読み込み口（app/lib/google/maps-loader.e2e.ts）の目印の値も、同じ扱いで確かめる（specs/004-izakaya の research.md R-15、tasks.md T011）。
// F10 で、Gemini の差し替え（app/lib/oji/gemini-client.e2e.server.ts）の目印の値と、ブラウザ向けの出力の Gemini の参照を確かめる
// （specs/010-oji-consult の contracts/gemini.md の 5、tasks.md T012）。

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPT = join(ROOT, "scripts/check-build-artifacts.ts");

/** 目印の値を置く3つのファイル（共有のモジュールにしない。共有のコードに置くと staging・本番のビルドに入るため） */
const MARKER_FILES = ["scripts/check-build-artifacts.ts", "app/routes/e2e-login.ts", "app/lib/auth/firebase-client.e2e.ts"];
const MARKER_PATTERN = /const E2E_TEST_LOGIN_MARKER = "([^"]+)";/;

/** Google の偽の読み込み口の目印の値を置く2つのファイル（同じ理由で、共有のモジュールにしない） */
const GOOGLE_MARKER_FILES = ["scripts/check-build-artifacts.ts", "app/lib/google/maps-loader.e2e.ts"];
const GOOGLE_MARKER_PATTERN = /const FAKE_GOOGLE_MAPS_MARKER = "([^"]+)";/;

/** Gemini の差し替えの目印の値を置く2つのファイル（同じ理由で、共有のモジュールにしない） */
// F11 で、相談の始めに選ぶものの差し替え（app/lib/oji/variety.e2e.server.ts）も同じ値を使う（specs/011-oji-variety の data-model.md の 6）
// F25 で、埋め込みの差し替え（app/lib/oji/embedding-client.e2e.server.ts）も同じ値を使う（specs/025-oji-rag の research.md R-17）
const OJI_MARKER_FILES = [
  "scripts/check-build-artifacts.ts",
  "app/lib/oji/gemini-client.e2e.server.ts",
  "app/lib/oji/variety.e2e.server.ts",
  "app/lib/oji/embedding-client.e2e.server.ts",
];
const OJI_MARKER_PATTERN = /const OJI_GEMINI_E2E_STUB_MARKER = "([^"]+)";/;

function markerIn(path: string, pattern: RegExp = MARKER_PATTERN): string | undefined {
  return pattern.exec(readFileSync(join(ROOT, path), "utf8"))?.[1];
}

const MARKER = markerIn("scripts/check-build-artifacts.ts") ?? "e2e-test-login-marker-missing";
const GOOGLE_MARKER = markerIn("scripts/check-build-artifacts.ts", GOOGLE_MARKER_PATTERN) ?? "google-marker-missing";
const OJI_MARKER = markerIn("scripts/check-build-artifacts.ts", OJI_MARKER_PATTERN) ?? "oji-marker-missing";
const ROUTE = "__e2e/login";
/**
 * 本物の相談の始めに選ぶもの（app/lib/oji/variety.ts の planVariety）だけにある文（F11。specs/011-oji-variety の data-model.md の 6、tasks.md T021）。
 * E2E のビルドのサーバーの出力（.map 以外）に有ってはいけない。値は検査のスクリプトから読み、variety.ts にあって variety.e2e.server.ts に無いことも確かめる
 */
const REAL_VARIETY_PATTERN = /const OJI_REAL_VARIETY_TEXT = "([^"]+)";/;
const REAL_VARIETY_TEXT = markerIn("scripts/check-build-artifacts.ts", REAL_VARIETY_PATTERN) ?? "real-variety-text-missing";
/** Gemini の宛先と、キーの名前（ブラウザ向けの出力に有ってはいけない） */
const GEMINI_HOST = "generativelanguage.googleapis.com";
const GEMINI_KEY_NAME = "GEMINI_API_KEY";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** ファイルの一覧（出力のディレクトリからの相対パス → 中身）で出力のディレクトリを作る */
function makeBuild(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "check-build-artifacts-test-"));
  dirs.push(dir);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  return dir;
}

function run(args: string[]): { status: number | null; output: string } {
  const r = spawnSync("node", [SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: r.status, output: `${r.stdout}\n${r.stderr}` };
}

/** E2E のビルドの設定の見本（F13。wrangler.json の vars の形） */
const LIST_SEED_CONFIG = '{"vars":{"APP_ENV":"e2e","LIST_SEED_FOR_TEST":"12345"}}';

const CLEAN = {
  "client/assets/app-abc.js": "export const a = 1;\n",
  "client/index.html": "<html></html>\n",
  "server/index.js": "export default {};\n",
};

describe("既定（staging・本番・手元のビルドの向き）", () => {
  it("目印の値も __e2e/login も無ければ 0", () => {
    const r = run([makeBuild(CLEAN)]);
    expect(r.status).toBe(0);
  });

  it.each([".js", ".mjs", ".html", ".json", ".map", ".css", ".txt"])("%s のファイルに目印の値があれば 1（ファイルの名前と文字列の種類を出す）", (ext) => {
    const name = `client/assets/x${ext}`;
    const r = run([makeBuild({ ...CLEAN, [name]: `前${MARKER}後` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain(name);
    expect(r.output).toContain("目印の値");
  });

  it("目印の値は、.map にあっても 1", () => {
    const r = run([makeBuild({ ...CLEAN, "server/index.js.map": `{"sourcesContent":["${MARKER}"]}` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("server/index.js.map");
  });

  it.each([".js", ".mjs", ".html", ".json", ".map", ".css", ".txt"])(
    "%s のファイルに Google の偽物の目印の値があれば 1（ファイルの名前と文字列の種類を出す）",
    (ext) => {
      const name = `client/assets/g${ext}`;
      const r = run([makeBuild({ ...CLEAN, [name]: `前${GOOGLE_MARKER}後` })]);
      expect(r.status).toBe(1);
      expect(r.output).toContain(name);
      expect(r.output).toContain("Google の偽物の目印の値");
    },
  );

  it("Google の偽物の目印の値は、.map（ソースマップ）にあっても 1", () => {
    const r = run([makeBuild({ ...CLEAN, "client/assets/app.js.map": `{"sourcesContent":["${GOOGLE_MARKER}"]}` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("client/assets/app.js.map");
  });

  it(".map 以外のファイルに __e2e/login があれば 1", () => {
    const r = run([makeBuild({ ...CLEAN, "server/index.js": `route("${ROUTE}")` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("server/index.js");
    expect(r.output).toContain(ROUTE);
  });

  it(".map にだけ __e2e/login があれば 0（サーバーのソースマップにはコメントごとソースが入るため）", () => {
    const r = run([makeBuild({ ...CLEAN, "server/index.js.map": `{"sourcesContent":["// ${ROUTE}"]}` })]);
    expect(r.status).toBe(0);
  });

  it("文字のファイルの拡張子でないもの（.png など）は読まない", () => {
    const r = run([makeBuild({ ...CLEAN, "client/images/a.png": `${MARKER} ${ROUTE}` })]);
    expect(r.status).toBe(0);
  });

  it("入れ子のディレクトリの中も探す", () => {
    const r = run([makeBuild({ ...CLEAN, "client/assets/deep/er/x.css": MARKER })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("client/assets/deep/er/x.css");
  });
});

describe("--expect-present（E2E のビルドの向き）", () => {
  /** F3 の2つと Google の目印の3つがそろった E2E のビルドの見本 */
  const E2E_BUILD = {
    ...CLEAN,
    "client/assets/e2e.js": MARKER,
    "client/assets/google.js": GOOGLE_MARKER,
    "server/index.js": `route("${ROUTE}")`,
    "server/assets/oji.js": OJI_MARKER,
    "server/wrangler.json": LIST_SEED_CONFIG,
  };

  it("目印の値・Google の偽物の目印の値・__e2e/login（.map 以外）・Gemini の差し替えの目印の値の4つがそろえば 0", () => {
    const r = run(["--expect-present", makeBuild(E2E_BUILD)]);
    expect(r.status).toBe(0);
  });

  it("目印の値は .map にだけあっても、あるものとして数える（Google の偽物の目印の値も同じ）", () => {
    const r = run([
      "--expect-present",
      makeBuild({
        ...CLEAN,
        "client/assets/e2e.js.map": `${MARKER} ${GOOGLE_MARKER}`,
        "server/index.js": `route("${ROUTE}")`,
        "server/assets/oji.js": OJI_MARKER,
        "server/wrangler.json": LIST_SEED_CONFIG,
      }),
    ]);
    expect(r.status).toBe(0);
  });

  it("目印の値と Google の偽物の目印の値だけで __e2e/login が無ければ 1（何が無いかを出す）", () => {
    const r = run(["--expect-present", makeBuild({ ...CLEAN, "client/assets/e2e.js": MARKER, "client/assets/google.js": GOOGLE_MARKER })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain(ROUTE);
  });

  it("__e2e/login が .map にだけあっても、無いものとして 1", () => {
    const r = run([
      "--expect-present",
      makeBuild({ ...CLEAN, "client/assets/e2e.js": MARKER, "client/assets/google.js": GOOGLE_MARKER, "server/index.js.map": ROUTE }),
    ]);
    expect(r.status).toBe(1);
  });

  it("__e2e/login と Google の偽物の目印の値だけで目印の値が無ければ 1（何が無いかを出す）", () => {
    const r = run(["--expect-present", makeBuild({ ...CLEAN, "client/assets/google.js": GOOGLE_MARKER, "server/index.js": ROUTE })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("目印の値");
  });

  it("F3 の2つがそろっていても、Google の偽物の目印の値が無ければ 1（何が無いかを出す）", () => {
    const r = run(["--expect-present", makeBuild({ ...CLEAN, "client/assets/e2e.js": MARKER, "server/index.js": `route("${ROUTE}")` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("Google の偽物の目印の値");
  });

  it("どちらも無ければ 1", () => {
    const r = run(["--expect-present", makeBuild(CLEAN)]);
    expect(r.status).toBe(1);
  });
});

describe("出力のディレクトリ", () => {
  it("無ければ 2（ビルドを忘れて素通りしない）", () => {
    expect(run([join(tmpdir(), "check-build-artifacts-no-such-dir")]).status).toBe(2);
    expect(run(["--expect-present", join(tmpdir(), "check-build-artifacts-no-such-dir")]).status).toBe(2);
  });

  it("空なら 2", () => {
    expect(run([makeBuild({})]).status).toBe(2);
  });
});

describe("出力", () => {
  it("ファイルの名前とどの文字列かだけを出し、ファイルの中身を出さない", () => {
    const secret = "合成の秘密の文字列-9d3f";
    const r = run([makeBuild({ ...CLEAN, "server/index.js": `${secret} ${MARKER} ${ROUTE} ${secret}` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("server/index.js");
    expect(r.output).not.toContain(secret);
    // 目印の値そのものも出さない（どの文字列かは、名前で言う）
    expect(r.output).not.toContain(MARKER);
  });

  it("Google の偽物の目印の値そのものも出さない", () => {
    const r = run([makeBuild({ ...CLEAN, "server/index.js": `${GOOGLE_MARKER} x` })]);
    expect(r.status).toBe(1);
    expect(r.output).not.toContain(GOOGLE_MARKER);
    const present = run(["--expect-present", makeBuild(CLEAN)]);
    expect(present.output).not.toContain(GOOGLE_MARKER);
  });
});

describe("目印の値", () => {
  it("形は e2e-test-login-marker- と 16 桁の16進", () => {
    expect(MARKER).toMatch(/^e2e-test-login-marker-[0-9a-f]{16}$/);
  });

  it.each(MARKER_FILES)("%s に、同じ値が文字のまま書いてある", (path) => {
    expect(markerIn(path)).toBe(MARKER);
  });
});

describe("Google の偽物の目印の値", () => {
  it("形は大文字と下線だけで、E2E_ で始まる（値そのものは、2つのファイル以外に書かない）", () => {
    expect(GOOGLE_MARKER).toMatch(/^E2E_[A-Z0-9_]+$/);
  });

  it.each(GOOGLE_MARKER_FILES)("%s に、同じ値が文字のまま書いてある", (path) => {
    expect(markerIn(path, GOOGLE_MARKER_PATTERN)).toBe(GOOGLE_MARKER);
  });

  it("ほかの共有のコード（app/・workers/）のファイルには、書いてない", () => {
    const found: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(path);
        else if (entry.isFile() && /\.(ts|tsx|css)$/.test(entry.name) && !GOOGLE_MARKER_FILES.includes(path)) {
          if (readFileSync(join(ROOT, path), "utf8").includes(GOOGLE_MARKER)) found.push(path);
        }
      }
    };
    walk("app");
    walk("workers");
    expect(found).toEqual([]);
  });
});

describe("Gemini の差し替えと参照（F10。contracts/gemini.md の 5）", () => {
  const E2E_BUILD = {
    ...CLEAN,
    "client/assets/e2e.js": MARKER,
    "client/assets/google.js": GOOGLE_MARKER,
    "server/index.js": `route("${ROUTE}")`,
    "server/assets/oji.js": OJI_MARKER,
    "server/wrangler.json": LIST_SEED_CONFIG,
  };

  it.each([".js", ".map"])("既定: 差し替えの目印の値が %s のファイルにあれば 1（ファイルの名前と文字列の種類を出す）", (ext) => {
    const name = `server/assets/oji${ext}`;
    const r = run([makeBuild({ ...CLEAN, [name]: `前${OJI_MARKER}後` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain(name);
    expect(r.output).toContain("Gemini の差し替えの目印の値");
    expect(r.output).not.toContain(OJI_MARKER);
  });

  it("--expect-present: 差し替えの目印の値が無ければ 1（何が無いかを出す）", () => {
    const { "server/assets/oji.js": _omitted, ...withoutOji } = E2E_BUILD;
    const r = run(["--expect-present", makeBuild(withoutOji)]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("Gemini の差し替えの目印の値");
  });

  it.each([GEMINI_HOST, GEMINI_KEY_NAME])("既定: build/client の下に %s があれば 1", (text) => {
    const r = run([makeBuild({ ...CLEAN, "client/assets/app-x.js": `fetch("${text}")` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("client/assets/app-x.js");
  });

  it.each([GEMINI_HOST, GEMINI_KEY_NAME])("--expect-present: build/client の下に %s があれば 1（ほかがそろっていても）", (text) => {
    const r = run(["--expect-present", makeBuild({ ...E2E_BUILD, "client/assets/app-x.js": `x("${text}")` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("client/assets/app-x.js");
  });

  it("既定: build/server の下に Gemini の宛先とキーの名前があるのは良い（本物の呼び出しはサーバーにある）", () => {
    const r = run([makeBuild({ ...CLEAN, "server/assets/gemini.js": `fetch("https://${GEMINI_HOST}/v1beta"); env.${GEMINI_KEY_NAME}` })]);
    expect(r.status).toBe(0);
  });

  it("--expect-present: build/server の下に Gemini の宛先があれば 1（本物の呼び出しのモジュールが入っている）", () => {
    const r = run(["--expect-present", makeBuild({ ...E2E_BUILD, "server/assets/gemini.js": `fetch("https://${GEMINI_HOST}/v1beta")` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("server/assets/gemini.js");
  });

  it("--expect-present: build/server の .map にだけ Gemini の宛先があるのは良い（サーバーのソースマップにはコメントごとソースが入るため）", () => {
    const r = run(["--expect-present", makeBuild({ ...E2E_BUILD, "server/index.js.map": `{"sourcesContent":["// ${GEMINI_HOST}"]}` })]);
    expect(r.status).toBe(0);
  });

  it("--expect-present: build/server のキーの名前は良い（差し替えも設定を受けるため）", () => {
    const r = run(["--expect-present", makeBuild({ ...E2E_BUILD, "server/assets/route.js": `env.${GEMINI_KEY_NAME}` })]);
    expect(r.status).toBe(0);
  });

  it("出力に、ファイルの中身を出さない", () => {
    const secret = "合成の秘密の文字列-oji";
    const r = run([makeBuild({ ...CLEAN, "client/assets/app-x.js": `${secret} ${GEMINI_HOST} ${secret}` })]);
    expect(r.status).toBe(1);
    expect(r.output).not.toContain(secret);
  });
});

describe("本物の相談の始めに選ぶもの（F11。E2E のビルドには入らない）", () => {
  const E2E_BUILD = {
    ...CLEAN,
    "client/assets/e2e.js": MARKER,
    "client/assets/google.js": GOOGLE_MARKER,
    "server/index.js": `route("${ROUTE}")`,
    "server/assets/oji.js": OJI_MARKER,
    "server/wrangler.json": LIST_SEED_CONFIG,
  };

  it("--expect-present: build/server の .map 以外に本物の選び方の文があれば 1（ファイルの名前を出す）", () => {
    const r = run(["--expect-present", makeBuild({ ...E2E_BUILD, "server/assets/variety.js": `throw new Error("${REAL_VARIETY_TEXT}")` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("server/assets/variety.js");
    expect(r.output).toContain("本物の相談の始めに選ぶもの");
  });

  it("--expect-present: build/server の .map にだけあるのは良い（サーバーのソースマップにはコメントごとソースが入るため）", () => {
    const r = run(["--expect-present", makeBuild({ ...E2E_BUILD, "server/index.js.map": `{"sourcesContent":["${REAL_VARIETY_TEXT}"]}` })]);
    expect(r.status).toBe(0);
  });

  it("既定: build/server の下にあるのは良い（staging・本番は本物の選び方を使う）", () => {
    const r = run([makeBuild({ ...CLEAN, "server/assets/variety.js": `throw new Error("${REAL_VARIETY_TEXT}")` })]);
    expect(r.status).toBe(0);
  });

  it("文は app/lib/oji/variety.ts にあり、app/lib/oji/variety.e2e.server.ts には無い（検査が素通りしないように）", () => {
    expect(REAL_VARIETY_TEXT).not.toBe("real-variety-text-missing");
    expect(readFileSync(join(ROOT, "app/lib/oji/variety.ts"), "utf8")).toContain(`"${REAL_VARIETY_TEXT}"`);
    expect(readFileSync(join(ROOT, "app/lib/oji/variety.e2e.server.ts"), "utf8")).not.toContain(REAL_VARIETY_TEXT);
  });
});

describe("Gemini の差し替えの目印の値", () => {
  it("値は __oji_gemini_e2e_stub__", () => {
    expect(OJI_MARKER).toBe("__oji_gemini_e2e_stub__");
  });

  it.each(OJI_MARKER_FILES)("%s に、同じ値が文字のまま書いてある", (path) => {
    expect(markerIn(path, OJI_MARKER_PATTERN)).toBe(OJI_MARKER);
  });
});

describe("一覧の決まった種（F13。research.md S-01、tasks.md T023）", () => {
  it("既定: .json の vars に LIST_SEED_FOR_TEST の値があれば 1（ファイルの名前を出す）", () => {
    const r = run([makeBuild({ ...CLEAN, "server/wrangler.json": LIST_SEED_CONFIG })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("server/wrangler.json");
  });

  it("既定: コードが名前を読むだけ（値の設定が無い）なら 0", () => {
    const r = run([makeBuild({ ...CLEAN, "server/assets/list.js": 'const seed = env.LIST_SEED_FOR_TEST; const names = ["LIST_SEED_FOR_TEST","list"];' })]);
    expect(r.status).toBe(0);
  });

  it("--expect-present: 決まった種の設定が無ければ 1（何が無いかを出す）", () => {
    const r = run([
      "--expect-present",
      makeBuild({ ...CLEAN, "client/assets/e2e.js": MARKER, "client/assets/google.js": GOOGLE_MARKER, "server/index.js": `route("${ROUTE}")`, "server/assets/oji.js": OJI_MARKER }),
    ]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("一覧の決まった種の設定");
  });
});
