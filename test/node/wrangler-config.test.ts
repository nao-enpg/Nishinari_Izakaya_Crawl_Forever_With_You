// wrangler.jsonc の約束（specs/001-foundation/research.md の R-07・S-03・S-04・S-07）を確かめる。
// - 計測の測定 ID は本番と e2e だけ（staging と手元の操作を本番の数字に混ぜない）
// - APP_ENV は環境ごとに決まった値
// - Cloudflare の自動の要求のログ（invocation logs）は、すべての環境で切る（憲法 III）
// - e2e は手元の D1 を使い、デプロイの対象にしない

import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, printParseErrorCode, type ParseError } from "jsonc-parser";
import { afterEach, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

interface D1Binding {
  binding: string;
  database_name: string;
  database_id: string;
  migrations_dir?: string;
}

interface EnvConfig {
  name?: string;
  vars?: Record<string, string>;
  observability?: { enabled?: boolean; logs?: { invocation_logs?: boolean } };
  d1_databases?: D1Binding[];
  triggers?: { crons?: string[] };
}

interface WranglerConfig extends EnvConfig {
  env?: Record<string, EnvConfig>;
}

function readWranglerConfig(): WranglerConfig {
  const text = readFileSync(`${ROOT}wrangler.jsonc`, "utf8");
  const errors: ParseError[] = [];
  const config = parse(text, errors, { allowTrailingComma: true }) as WranglerConfig;
  expect(errors.map((e) => printParseErrorCode(e.error))).toEqual([]);
  return config;
}

const config = readWranglerConfig();

function envConfig(name: string): EnvConfig {
  if (name === "local") return config;
  const env = config.env?.[name];
  if (!env) throw new Error(`wrangler.jsonc に env.${name} が無い`);
  return env;
}

const ENVIRONMENTS = ["local", "e2e", "staging", "production"] as const;

describe("wrangler.jsonc の環境ごとの値", () => {
  it("環境は手元（最上位）・e2e・staging・production の4つ", () => {
    expect(Object.keys(config.env ?? {}).sort()).toEqual(["e2e", "production", "staging"]);
  });

  it.each(ENVIRONMENTS)("%s の APP_ENV は環境の名前", (name) => {
    expect(envConfig(name).vars?.APP_ENV).toBe(name);
  });

  it("GA_MEASUREMENT_ID は production（本物）と e2e（偽物）だけにある", () => {
    expect(envConfig("production").vars?.GA_MEASUREMENT_ID).toBe("G-9MPR30BKGN");
    expect(envConfig("e2e").vars?.GA_MEASUREMENT_ID).toBe("G-E2ETEST000");
    expect(envConfig("local").vars).not.toHaveProperty("GA_MEASUREMENT_ID");
    expect(envConfig("staging").vars).not.toHaveProperty("GA_MEASUREMENT_ID");
  });

  it.each(ENVIRONMENTS)("%s では Worker のログを残し、自動の要求のログ（invocation logs）を切る", (name) => {
    const observability = envConfig(name).observability;
    expect(observability?.enabled).toBe(true);
    expect(observability?.logs?.invocation_logs).toBe(false);
  });

  it("e2e は手元（最上位）と同じ D1 を使う（wrangler は d1_databases を引き継がない）", () => {
    expect(envConfig("e2e").d1_databases).toEqual(config.d1_databases);
  });

  it("e2e の Worker の名前は staging・production と違う", () => {
    const e2eName = envConfig("e2e").name;
    expect(e2eName).toBeTruthy();
    expect(e2eName).not.toBe(envConfig("staging").name);
    expect(e2eName).not.toBe(envConfig("production").name);
  });
});

// Firebase の設定の置き場（specs/003-auth-mypage の research.md S-03、data-model.md の 8）。
// - プロジェクト ID と認証ドメインは公開してよい値なので vars に置く（staging・e2e・production。production は P7 の A-2 で足した）
// - API キーは Workers の secret にする。wrangler.jsonc には書かない（e2e の合成の値だけを置く）
describe("Firebase の設定（vars と secret の置き場）", () => {
  it("staging の vars に FIREBASE_PROJECT_ID と FIREBASE_AUTH_DOMAIN があり、FIREBASE_API_KEY は無い（secret）", () => {
    const vars = envConfig("staging").vars;
    expect(vars?.FIREBASE_PROJECT_ID).toBeTruthy();
    expect(vars?.FIREBASE_AUTH_DOMAIN).toBeTruthy();
    expect(vars).not.toHaveProperty("FIREBASE_API_KEY");
  });

  it("production の vars の Firebase の設定は、staging と別の本番用のプロジェクトで、FIREBASE_API_KEY は無い（secret）", () => {
    const vars = envConfig("production").vars;
    expect(vars?.FIREBASE_PROJECT_ID).toBe("nishinari-prod");
    expect(vars?.FIREBASE_AUTH_DOMAIN).toBe("nishinari-prod.firebaseapp.com");
    expect(vars?.FIREBASE_PROJECT_ID).not.toBe(envConfig("staging").vars?.FIREBASE_PROJECT_ID);
    expect(vars).not.toHaveProperty("FIREBASE_API_KEY");
  });

  it("手元（最上位）の vars には Firebase の設定を3つとも置かない", () => {
    const vars = envConfig("local").vars ?? {};
    expect(vars).not.toHaveProperty("FIREBASE_PROJECT_ID");
    expect(vars).not.toHaveProperty("FIREBASE_AUTH_DOMAIN");
    expect(vars).not.toHaveProperty("FIREBASE_API_KEY");
  });

  it("e2e の vars の Firebase の設定3つは、合成の値", () => {
    const vars = envConfig("e2e").vars;
    expect(vars?.FIREBASE_PROJECT_ID).toBe("e2e-dummy");
    expect(vars?.FIREBASE_AUTH_DOMAIN).toBe("e2e-dummy.invalid");
    expect(vars?.FIREBASE_API_KEY).toBeTruthy();
    expect(vars?.FIREBASE_API_KEY).not.toMatch(/^AIza/);
  });

  it("wrangler.jsonc のどこにも、API キーの形（AIza に英数字が続く文字列）が無い", () => {
    const text = readFileSync(`${ROOT}wrangler.jsonc`, "utf8");
    expect(text).not.toMatch(/AIza[0-9A-Za-z_-]/);
  });
});

// Maps の設定の置き場（specs/004-izakaya の research.md S-07、data-model.md の 6）。
// - ブラウザ用キー（MAPS_BROWSER_KEY）は Workers の secret。wrangler.jsonc には書かない（e2e の合成の値だけを置く）
// - Map ID（MAPS_MAP_ID）は秘密ではないので vars に置く。手元（最上位）は Google の開発用の値、e2e は合成の値
// - staging の MAPS_MAP_ID は、Nao が Google Cloud で作った値（tasks.md T067）。production も Nao が作った本番用の値（P7 の A-2 で足した）
describe("Maps の設定（vars と secret の置き場）", () => {
  it("手元（最上位）の vars の MAPS_MAP_ID は Google の開発用の値 DEMO_MAP_ID", () => {
    expect(envConfig("local").vars?.MAPS_MAP_ID).toBe("DEMO_MAP_ID");
  });

  it.each(["local", "staging", "production"])("%s の vars に MAPS_BROWSER_KEY は無い（secret）", (name) => {
    expect(envConfig(name).vars ?? {}).not.toHaveProperty("MAPS_BROWSER_KEY");
  });

  it("e2e の vars の Maps の設定2つは、合成の値", () => {
    const vars = envConfig("e2e").vars;
    expect(vars?.MAPS_BROWSER_KEY).toBe("e2e-dummy-maps-key");
    expect(vars?.MAPS_MAP_ID).toBe("e2e-dummy-map-id");
  });

  it("staging の vars の MAPS_MAP_ID は、Google Cloud で作った値（開発用の値でも合成の値でもない）", () => {
    const mapId = envConfig("staging").vars?.MAPS_MAP_ID;
    expect(mapId).toMatch(/^[0-9a-f]{16,}$/);
  });

  it("production の vars の MAPS_MAP_ID は、Google Cloud で作った本番用の値（staging と別）", () => {
    const mapId = envConfig("production").vars?.MAPS_MAP_ID;
    expect(mapId).toMatch(/^[0-9a-f]{16,}$/);
    expect(mapId).not.toBe(envConfig("staging").vars?.MAPS_MAP_ID);
  });
});

// Gemini の設定の置き場（specs/010-oji-consult の research.md S-07、tasks.md T011・T018）。
// - モデルの名前 GEMINI_MODEL は秘密ではないので vars に置く。vars は環境に引き継がれないので、4か所すべてに書く
// - API キー GEMINI_API_KEY は Workers の secret（手元は .dev.vars、staging と本番はマージの後に Nao が入れる）。wrangler.jsonc のどこにも書かない
describe("Gemini の設定（vars と secret の置き場）", () => {
  it.each(ENVIRONMENTS)("%s の vars の GEMINI_MODEL は gemini-3.5-flash-lite", (name) => {
    expect(envConfig(name).vars?.GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
  });

  it.each(ENVIRONMENTS)("%s の vars に GEMINI_API_KEY は無い（secret）", (name) => {
    expect(envConfig(name).vars ?? {}).not.toHaveProperty("GEMINI_API_KEY");
  });

  // F25（specs/025-oji-rag の S-05、tasks.md T043）: 「自由に聞く」の考える量は staging だけで切り替える。本番・手元・E2E には置かない（low）
  it("staging の vars の GEMINI_THINKING_LEVEL は low。ほかの環境には置かない", () => {
    expect(envConfig("staging").vars?.GEMINI_THINKING_LEVEL).toBe("low");
    for (const name of ENVIRONMENTS.filter((environment) => environment !== "staging")) {
      expect(envConfig(name).vars ?? {}, name).not.toHaveProperty("GEMINI_THINKING_LEVEL");
    }
  });

  it("wrangler.jsonc のどこにも、GEMINI_API_KEY の値が無い（名前を書くのはコメントだけ）", () => {
    const text = readFileSync(`${ROOT}wrangler.jsonc`, "utf8");
    expect(text).not.toMatch(/"GEMINI_API_KEY"\s*:/);
  });
});

describe("scripts/deploy.sh", () => {
  const script = readFileSync(`${ROOT}scripts/deploy.sh`, "utf8");

  it("受け付けるのは staging と production だけ（e2e は出さない）", () => {
    const accepted = script.match(/^\s*([a-z| ]+)\)\s*;;\s*$/m)?.[1];
    expect(accepted?.split("|").map((s) => s.trim())).toEqual(["staging", "production"]);
    expect(script).toContain("使い方: $0 staging|production");
  });

  // specs/002-data-migration の contracts/checks-and-seed.md「デプロイの後の参照の確かめ」、research.md S-01
  it("D1 のマイグレーションの後、Worker のデプロイの前に、遠隔の D1 で PRAGMA foreign_key_check を流す", () => {
    // 先頭の説明の行に当たらないように、実際のコマンドの形で探す
    const apply = script.indexOf('pnpm exec wrangler d1 migrations apply DB --env "$target" --remote');
    const check = script.indexOf(
      'pnpm exec wrangler d1 execute DB --env "$target" --remote --json --command "PRAGMA foreign_key_check"',
    );
    const deploy = script.indexOf('pnpm exec wrangler deploy --env "$target"');
    expect(apply).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(apply);
    expect(deploy).toBeGreaterThan(check);
  });

  // specs/003-auth-mypage の contracts/test-login.md の「検査の置き場」、tasks.md T041・T047
  it("1/4 のビルドの直後、2/4 のマイグレーションの前に、pnpm check:build（ビルドの出力の検査）を流す。node で直に呼ばない", () => {
    const build = script.indexOf('\nCLOUDFLARE_ENV="$target" pnpm build\n');
    const check = script.indexOf("\npnpm check:build\n");
    const migrate = script.indexOf('pnpm exec wrangler d1 migrations apply DB --env "$target" --remote');
    expect(build).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(build);
    expect(migrate).toBeGreaterThan(check);
    expect(script).not.toContain("node scripts/check-build-artifacts.ts");
  });

  // pnpm を偽物に替えて、本当に deploy.sh を流す（ビルドも wrangler も動かない）。bash が要るので Windows では流さない
  describe.skipIf(process.platform === "win32")("参照の確かめの結果で、デプロイを続けるか止まるか", () => {
    const dirs: string[] = [];
    afterEach(() => {
      for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
    });

    function deployWith(fkJson: string, failOn?: string): { status: number | null; output: string; calls: string[] } {
      const dir = mkdtempSync(join(tmpdir(), "deploy-test-"));
      dirs.push(dir);
      const log = join(dir, "calls.log");
      writeFileSync(
        join(dir, "pnpm"),
        [
          "#!/usr/bin/env bash",
          'echo "$*" >> "$FAKE_PNPM_LOG"',
          'case "$*" in *"d1 execute"*) printf "%s" "$FAKE_FK_JSON" ;; esac',
          'if [ -n "${FAKE_PNPM_FAIL_ON:-}" ] && [ "$*" = "$FAKE_PNPM_FAIL_ON" ]; then exit 1; fi',
          "",
        ].join("\n"),
      );
      chmodSync(join(dir, "pnpm"), 0o755);
      writeFileSync(log, "");
      const r = spawnSync("bash", [`${ROOT}scripts/deploy.sh`, "staging"], {
        cwd: ROOT,
        encoding: "utf8",
        env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH ?? ""}`, FAKE_PNPM_LOG: log, FAKE_FK_JSON: fkJson, FAKE_PNPM_FAIL_ON: failOn ?? "" },
      });
      return {
        status: r.status,
        output: `${r.stdout}\n${r.stderr}`,
        calls: readFileSync(log, "utf8").split("\n").filter(Boolean),
      };
    }

    it("ビルドの直後、マイグレーションの前に pnpm check:build を流す", () => {
      const r = deployWith(JSON.stringify([{ results: [], success: true, meta: {} }]));
      expect(r.status).toBe(0);
      const index = (prefix: string) => r.calls.findIndex((c) => c.startsWith(prefix));
      expect(index("build")).toBeGreaterThan(-1);
      expect(index("check:build")).toBe(index("build") + 1);
      expect(index("exec wrangler d1 migrations apply")).toBeGreaterThan(index("check:build"));
    });

    it("pnpm check:build が失敗したら、マイグレーションもデプロイもせずに止まる", () => {
      const r = deployWith(JSON.stringify([{ results: [], success: true, meta: {} }]), "check:build");
      expect(r.status).not.toBe(0);
      expect(r.calls.some((c) => c.startsWith("exec wrangler d1"))).toBe(false);
      expect(r.calls.some((c) => c.startsWith("exec wrangler deploy"))).toBe(false);
    });

    it("違反が無ければ、Worker をデプロイする", () => {
      const r = deployWith(JSON.stringify([{ results: [], success: true, meta: {} }]));
      expect(r.status).toBe(0);
      expect(r.calls.some((c) => c.startsWith("exec wrangler deploy --env staging"))).toBe(true);
    });

    it("違反が1行でもあれば、テーブルの名前と行の番号だけを出して止まり、Worker をデプロイしない", () => {
      const r = deployWith(
        JSON.stringify([{ results: [{ table: "plan_items", rowid: 7, parent: "plans", fkid: 0 }], success: true, meta: {} }]),
      );
      expect(r.status).not.toBe(0);
      expect(r.output).toContain("plan_items の行 7");
      expect(r.calls.some((c) => c.startsWith("exec wrangler deploy"))).toBe(false);
    });

    it("結果を読めなければ止まり、Worker をデプロイしない", () => {
      const r = deployWith("not json");
      expect(r.status).not.toBe(0);
      expect(r.calls.some((c) => c.startsWith("exec wrangler deploy"))).toBe(false);
    });
  });
});

describe("座標の定期の更新の Cron（specs/002-data-migration の research.md R-09・S-06、FR-034）", () => {
  it.each(["staging", "production"])("%s だけに、毎時 23 分の Cron を置く", (name) => {
    expect(envConfig(name).triggers?.crons).toEqual(["23 * * * *"]);
  });

  it.each(["local", "e2e"])("%s には Cron を置かない（テストと /cdn-cgi/local/scheduled から呼ぶ）", (name) => {
    expect(envConfig(name).triggers?.crons ?? []).toEqual([]);
  });
});
