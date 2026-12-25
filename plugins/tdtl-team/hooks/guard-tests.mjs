// Хук PreToolUse (T-1140 п.14): не даёт править готовый замок тестов и добавлять .skip/.only в тесты.
// Читает JSON со stdin. Только чтение git (rev-parse, cat-file); сеть и запись файлов не используются.
// Действует только в tradelab-app, tl-pm-demo и tradelab-orda (владелец TDTL-projects): репозиторий определяется чтением .git/config, без запуска команд.
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync, readFileSync, statSync } from "node:fs";
import { resolve, dirname, relative, join, basename } from "node:path";

function git(cwd, args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  return r.error ? { status: 1, stdout: "" } : r;
}

// Репозиторий файла: настоящий путь (симлинки раскрыты), вверх до .git (каталог или файл worktree), любой url в config (remote, субмодуль).
function inScope(start) {
  try {
    let dir = start;
    while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir);
    dir = realpathSync(dir);
    for (;;) {
      const g = join(dir, ".git");
      if (existsSync(g)) {
        let gitdir = g;
        if (statSync(g).isFile()) {
          const m = /^gitdir:\s*(.+)$/m.exec(readFileSync(g, "utf8"));
          if (!m) return false;
          gitdir = resolve(dir, m[1].trim());
          const cd = join(gitdir, "commondir");
          if (existsSync(cd)) gitdir = resolve(gitdir, readFileSync(cd, "utf8").trim());
        }
        const cfg = readFileSync(join(gitdir, "config"), "utf8");
        return /^\s*url\s*=\s*\S*[\/:]TDTL-projects\/(tradelab-app|tl-pm-demo|tradelab-orda)(\.git)?\/?\s*$/im.test(cfg);
      }
      const up = dirname(dir);
      if (up === dir) return false;
      dir = up;
    }
  } catch {
    return false;
  }
}

function deny(text) {
  process.stderr.write(text + "\n");
  process.exit(2);
}

let data;
try {
  let raw = "";
  for await (const c of process.stdin) raw += c;
  data = JSON.parse(raw);
} catch {
  process.exit(0);
}

try {
  const tool = data?.tool_name;
  if (!["Edit", "Write", "MultiEdit"].includes(tool)) process.exit(0);
  const input = data.tool_input || {};
  if (typeof input.file_path !== "string" || !input.file_path) process.exit(0);
  const cwd = typeof data.cwd === "string" && data.cwd ? data.cwd : process.cwd();
  const file = resolve(cwd, input.file_path);
  if (!inScope(dirname(file))) process.exit(0);
  const posix = file.split("\\").join("/");

  // (1) замок тестов, уже лежащий в HEAD
  if (/(^|\/)specs\/T-\d+\/tests[^/]*\.lock$/.test(posix)) {
    let dir = dirname(file);
    while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir);
    if (existsSync(dir)) {
      const real = realpathSync(dir);
      const top = git(real, ["rev-parse", "--show-toplevel"]);
      if (top.status === 0 && top.stdout.trim()) {
        const root = realpathSync(top.stdout.trim());
        const rest = relative(dir, file);
        const rel = relative(root, join(real, rest)).split("\\").join("/");
        if (!rel.startsWith("..") && git(root, ["cat-file", "-e", `HEAD:${rel}`]).status === 0) {
          deny(
            `Нельзя править замок тестов ${rel}: он уже закоммичен, тесты под замком не меняют. ` +
              `Что делать: тест неверен или задача невыполнима - остановитесь по навыку и задайте вопрос; ` +
              `правка проверок идёт через проверяющего (новый замок tests-N.lock — по правилам линии).`
          );
        }
      }
    }
  }

  // (2) .skip / .only в тестовом файле
  const name = basename(file);
  const isCode = /\.(js|ts|mjs|cjs|jsx|tsx)$/.test(name);
  const isTest =
    /\.(test|spec)\.[^.]+$/.test(name) ||
    /_test\.(ts|js|mjs)$/.test(name) ||
    /^test_.*\.(mjs|js)$/.test(name) ||
    /(^|\/)(e2e|tests)\//.test(posix);
  if (isCode && isTest) {
    const pairs = [];
    if (tool === "Write") {
      let before = "";
      try { before = existsSync(file) ? readFileSync(file, "utf8") : ""; } catch { before = ""; }
      pairs.push([before, input.content]);
    } else if (tool === "Edit") pairs.push([input.old_string, input.new_string]);
    else if (Array.isArray(input.edits)) for (const e of input.edits) pairs.push([e?.old_string, e?.new_string]);
    // Вызов в начале строки (не строка-пример): .only( — всегда; .skip( — без условия:
    // первым аргументом строка с названием или пусто. test.skip(условие, причина) — можно (стоп-список tradelab-app, T-0604).
    const only = /^\s*(?:[\w$]+\.)+only\s*\(/gm;
    const skip = /^\s*(?:[\w$]+\.)+skip\s*\(\s*(?:['"`)]|(?![\s\S]))/gm;
    const n = (s, re) => (typeof s === "string" ? (s.match(re) || []).length : 0);
    const grew = (o, x) => n(x, only) > n(o, only) || n(x, skip) > n(o, skip);
    for (const [o, x] of pairs) {
      if (grew(o, x)) {
        deny(
          `Нельзя добавлять .skip или .only в тест ${name}: так тест отключается или сужается, и проверка слабеет. ` +
            `Что делать: если тест мешает - остановитесь по навыку и задайте вопрос; ` +
            `правка проверок идёт через проверяющего.`
        );
      }
    }
  }
} catch {
  process.exit(0);
}
process.exit(0);
