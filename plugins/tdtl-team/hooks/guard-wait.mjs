// Хук PreToolUse (T-2158, T-2188): роль Дедала не ждёт одной командой дольше 4 минут, дважды подряд и больше трёх раз за час.
// Память (кэш) субагента живёт 5 минут; после паузы дольше весь его разговор оплачивается заново.
// Отказ — только субагентам ролей (agent_type), только Bash не в фоне: timeout больше 240000 или лишнее ожидание.
// Подряд — потому что несколько ожиданий одним ответом идут друг за другом, и память протухает, хотя каждое короткое.
// Ведущая сессия, люди и остальные агенты — без изменений: у ведущей память живёт час.
// Читает JSON со stdin. Счёт ожиданий — пустые метки в папке временных файлов, своя у каждого agent_id; удаляет только их.
// Не видит: wait без видимого sleep, docker logs -f и docker wait, ssh, pg_sleep и time.sleep, паузы в файлах, записанных раньше, несколько коротких sleep.
// Сети и внешних команд нет. Сбой разбора или папки — пропускает (код 0).
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LIMIT = 240000;
const HOUR = 3600000;
const PER_HOUR = 3;
const ROLES = /^(?:tdtl-team:)?(?:spec-tests|dev-executor|dev-tester|reviewer)$/;

export function waitRule(data) {
  if (data?.tool_name !== "Bash" || !ROLES.test(String(data?.agent_type ?? ""))) return null;
  const input = data.tool_input ?? {};
  if (input.run_in_background === true || !(Number(input.timeout) > LIMIT)) return null;
  return "Одной командой роль ждёт не дольше 4 минут (timeout до 240000): память живёт 5 минут, потом весь разговор оплачивается заново. " +
    "Запусти прогон в фоне (run_in_background) с выводом в файл и смотри итог короткими проверками, по одной за ответ. " +
    "Прогон дольше пяти минут — верни команду ведущей сессии (dedal-dev, refs/ceiling.md, «Ожидание»).";
}

// Разбор команды: не полный bash, а ровно столько, чтобы отличить исполняемое от текста в кавычках, комментариях и записываемых файлах.
const LOOPS = new Set(["for", "while", "until", "select"]);
const OPEN = new Set([...LOOPS, "if", "case", "{"]);
const CLOSE = new Set(["done", "fi", "esac", "}"]);
const PASS = new Set(["then", "else", "elif", "do", "!", "time"]);

/** Список простых команд: слова, вывод в файлы, текст на входе, глубина цикла, в фоне ли. */
function parse(src, at = { i: 0 }, level = 0) {
  const cmds = [], groups = [], heredocs = [];
  let loop = 0, start = 0, word = null, want = null, cmd;
  const fresh = (from) => (cmd = { words: [], out: [], input: null, subs: [], from });
  const put = (s) => (word = (word ?? "") + s);
  const endWord = () => {
    if (word === null) return;
    if (want === "out") cmd.out.push(word);
    else if (want === "text") cmd.input = word;
    else if (want === "here") heredocs.push({ cmd, end: word });
    else if (want !== "skip") cmd.words.push(word);
    word = want = null;
  };
  const endCmd = (piped) => {
    endWord();
    const w = cmd.words;
    let k = 0;
    for (; k < w.length && (OPEN.has(w[k]) || CLOSE.has(w[k]) || PASS.has(w[k])); k++) {
      if (LOOPS.has(w[k])) loop++;
      if (w[k] === "done") loop = Math.max(0, loop - 1);
      if (OPEN.has(w[k])) groups.push(start), start = cmds.length;
      if (CLOSE.has(w[k])) start = groups.pop() ?? start;
      if (["for", "select", "case"].includes(w[k])) k = w.length;
    }
    cmd.words = w.slice(k);
    cmd.loop = loop;
    cmds.push(cmd);
    fresh(piped ? cmd : null);
  };
  const sub = () => {
    if (level < 20) cmd.subs.push(parse(src, at, level + 1));
    else at.i = src.length;
    put("$");
  };
  const until = (s, from) => { const e = src.indexOf(s, from); return e < 0 ? src.length : e; };
  const dollar = () => {
    const n = src[at.i + 1];
    if (src.startsWith("$((", at.i)) { at.i = until("))", at.i) + 2; put("$"); }
    else if (n === "(") { at.i += 2; sub(); }
    else if (n === "{") { at.i = until("}", at.i) + 1; put("$"); }
    else { at.i++; put("$"); }
  };
  const tick = () => {
    const e = until("`", at.i + 1);
    cmd.subs.push(level < 20 ? parse(src.slice(at.i + 1, e), { i: 0 }, level + 1) : []);
    at.i = e + 1;
    put("$");
  };
  fresh(null);
  while (at.i < src.length) {
    const c = src[at.i], n = src[at.i + 1];
    if (c === "\\") { if (n !== "\n") put(n ?? ""); at.i += 2; }
    else if (c === "'" || (c === "$" && n === "'")) {
      const from = at.i + (c === "$" ? 2 : 1), e = until("'", from);
      put(src.slice(from, e)); at.i = e + 1;
    } else if (c === '"') {
      put(""); at.i++;
      while (at.i < src.length && src[at.i] !== '"') {
        if (src[at.i] === "\\") { put(src[at.i + 1] ?? ""); at.i += 2; }
        else if (src[at.i] === "$") dollar();
        else if (src[at.i] === "`") tick();
        else put(src[at.i++]);
      }
      at.i++;
    } else if (c === "$") dollar();
    else if (c === "`") tick();
    else if (c === "#" && word === null) at.i = until("\n", at.i);
    else if (c === " " || c === "\t" || c === "\r") { endWord(); at.i++; }
    else if (c === "<" || c === ">" || (c === "&" && n === ">")) {
      if (word !== null && /^\d+$/.test(word)) word = null;
      endWord();
      const op = src.slice(at.i, at.i + 4).match(/^(?:<<<|<<-|<<|<&|<>|<\(|<|&>>|&>|>>|>&|>\||>\(|>)/)[0];
      at.i += op.length;
      if (op.endsWith("(")) sub();
      else want = op === "<<<" ? "text" : op.startsWith("<<") ? "here" : op[0] === "<" ? "skip" : "out";
    } else if (c === "\n") {
      endWord(); at.i++;
      for (const h of heredocs.splice(0)) {
        const lines = [];
        while (at.i < src.length) {
          const e = until("\n", at.i), line = src.slice(at.i, e);
          at.i = e + 1;
          if (line.trim() === h.end) break;
          lines.push(line);
        }
        h.cmd.input = lines.join("\n");
      }
      endCmd(); start = cmds.length;
    } else if (c === ";") { endCmd(); start = cmds.length; at.i++; }
    else if (c === "&" && n === "&") { endCmd(); at.i += 2; }
    else if (c === "&") {
      endCmd(); at.i++;
      for (let k = start; k < cmds.length; k++) cmds[k].bg = true;
      start = cmds.length;
    } else if (c === "|") { const or = n === "|"; endCmd(!or); at.i += or || n === "&" ? 2 : 1; }
    else if (c === "(") { endCmd(); groups.push(start); start = cmds.length; at.i++; }
    else if (c === ")") {
      endCmd(); at.i++;
      if (!groups.length && level) return cmds;
      start = groups.pop() ?? start;
    } else { put(c); at.i++; }
  }
  endCmd();
  return cmds;
}

const WRAP = new Set(["env", "command", "exec", "nice", "nohup", "setsid", "stdbuf", "sudo", "time", "timeout", "xargs"]);
const WORDS = /\b(?:sleep|tail|watch)\b/;
const SHELL = /^(?:ba|z|da)?sh$/;
const base = (w) => w.slice(w.lastIndexOf("/") + 1);
const file = (w) => w.replace(/^\.\//, "");

/** Слова команды без присваиваний и обёрток (env, nice, timeout 230 …). */
function bare(words) {
  let k = 0;
  for (;;) {
    while (/^\w+=/.test(words[k] ?? "")) k++;
    const wrap = base(words[k] ?? "");
    if (!WRAP.has(wrap)) return words.slice(k);
    for (k++; words[k]?.startsWith("-"); k++) if (/^-[ksnuIP]$/.test(words[k])) k++;
    if (wrap === "timeout") k++;
  }
}

/** Что команда печатает, если это видно из текста: cat с текстом на входе, echo, printf. */
function prints(cmd) {
  const [name, ...args] = bare(cmd.words);
  if (name === "echo" || name === "printf") return args.join(" ").replace(/\\n/g, "\n");
  if (name === "cat" || name === "tee") return cmd.input ?? (cmd.from ? prints(cmd.from) : null);
  return null;
}

function waits(cmds, files, loop, depth) {
  const joined = cmds.some((c) => c.words[0] === "wait" && !c.bg);
  const run = (text, l) => text != null && WORDS.test(text) && depth < 5 && (files.runs = (files.runs ?? 0) + 1) < 100 && waits(parse(text), files, l, depth + 1);
  for (const cmd of cmds) {
    const [first = "", ...args] = bare(cmd.words), name = base(first), l = loop + cmd.loop;
    const text = prints(cmd);
    if (text !== null && WORDS.test(text)) for (const f of new Set([...cmd.out, ...(name === "tee" ? args : [])])) files.set(file(f), `${files.get(file(f)) ?? ""}\n${text}`);
    if (cmd.bg && !joined) continue;
    if (cmd.subs.some((s) => waits(s, files, l, depth))) return true;
    if (name === "sleep" && args.length) {
      const sec = args.reduce((s, a) => { const m = a.match(/^(\d*\.?\d+)([smhd]?)$/); return s + (m ? m[1] * ({ m: 60, h: 3600, d: 86400 }[m[2]] ?? 1) : 60); }, 0);
      if (l > 0 || sec >= 20) return true;
    }
    if (name === "tail" && args.some((a) => /^-\w*[fF]|^--(?:follow|pid)/.test(a))) return true;
    if (name === "gh" && (args.includes("--watch") || (args.includes("run") && args.includes("watch")))) return true;
    if (name === "eval" && run(args.join(" "), l)) return true;
    if ((first === "source" || first === ".") && run(files.get(file(args[0] ?? "")), l)) return true;
    if (files.has(file(first)) && run(files.get(file(first)), l)) return true;
    if (SHELL.test(name)) {
      let k = 0, inline = false, check = false;
      for (; /^[-+]./.test(args[k] ?? ""); k++) {
        if (/^-\w*c/.test(args[k])) inline = true;
        if (/^-\w*n/.test(args[k])) check = true;
        if (/^[-+]\w*[oO]$/.test(args[k])) k++;
      }
      const body = inline ? args[k] : args[k] === undefined || args[k] === "-" ? cmd.input ?? (cmd.from && prints(cmd.from)) : files.get(file(args[k]));
      if (!check && run(body, l)) return true;
    }
  }
  return false;
}

/** Команда ждёт: sleep от 20 секунд или с переменной, sleep в цикле, слежение за файлом, процессом или прогоном — в том числе внутри bash -c, bash <<E и файла, записанного и запущенного той же командой. В фоне (&) — не ждёт. */
export function isWait(command) {
  const c = String(command ?? "");
  return WORDS.test(c) && waits(parse(c), new Map(), 0, 0);
}

/** Считает ожидания агента. Метка «last» заводится одним действием (wx): два хука сразу её не поделят. */
export function queueRule(data, now = Date.now()) {
  if (data?.tool_name !== "Bash" || !ROLES.test(String(data?.agent_type ?? "")) || !data.agent_id) return null;
  const input = data.tool_input ?? {};
  const dir = join(tmpdir(), "tdtl-guard-wait", String(data.agent_id).replace(/[^\w-]/g, "_"));
  const last = join(dir, "last");
  if (input.run_in_background === true || !isWait(input.command)) {
    rmSync(last, { force: true });
    return null;
  }
  mkdirSync(dir, { recursive: true });
  const fresh = (f) => now - statSync(join(dir, f)).mtimeMs < HOUR;
  const used = readdirSync(dir).filter((f) => f.startsWith("w-") && fresh(f)).length;
  const back = "Ждёшь старта сервера — запусти его в фоне и проверь короткой командой. Прогон дольше пяти минут роль не ждёт: запиши состояние в файл и верни «ПРОГОН: <файл>» ведущей сессии — " +
    "запустит и дождётся она или CI (dedal-dev, refs/packet.md, «Прогон дольше пяти минут»).";
  if (used >= PER_HOUR) return `Роль уже ждала ${PER_HOUR} раза за час. ${back}`;
  try {
    writeFileSync(last, "", { flag: "wx" });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    if (fresh("last")) return `Два ожидания подряд: память живёт 5 минут и за это время протухнет. Сначала посмотри вывод короткой командой Bash. ${back}`;
    writeFileSync(last, "");
  }
  writeFileSync(join(dir, `w-${now}-${process.pid}`), "");
  return null;
}

if (process.argv[1]?.endsWith("guard-wait.mjs")) {
  let why = null;
  try {
    let raw = "";
    for await (const c of process.stdin) raw += c;
    const data = JSON.parse(raw);
    why = waitRule(data) ?? queueRule(data);
  } catch { /* пропускаем */ }
  if (why) {
    process.stderr.write(why + "\n");
    process.exitCode = 2;
  }
}
