// Хук PreToolUse (T-2158, T-2188): роль Дедала не ждёт одной командой дольше 4 минут, дважды подряд и больше трёх раз за час.
// Память (кэш) субагента живёт 5 минут; после паузы дольше весь его разговор оплачивается заново.
// Отказ — только субагентам ролей (agent_type), только Bash не в фоне: timeout больше 240000 или лишнее ожидание.
// Подряд — потому что несколько ожиданий одним ответом идут друг за другом, и память протухает, хотя каждое короткое.
// Ведущая сессия, люди и остальные агенты — без изменений: у ведущей память живёт час.
// Читает JSON со stdin. Счёт ожиданий — пустые метки в папке временных файлов, своя у каждого agent_id; удаляет только их.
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

/** Команда ждёт: sleep от 20 секунд или с переменной, цикл со sleep, слежение за файлом, процессом или прогоном. Текст, который пишут в файл, не в счёт. */
export function isWait(command) {
  const c = String(command ?? "").replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\s|$)/g, "$3\n");
  if (/\b(?:for|while|until)\b[\s\S]*\bsleep\s/.test(c) || /\bsleep\s+["']?\$/.test(c)) return true;
  if (/\btail\b[^|;&\n]*\s(?:-\w*[fF]\b|--follow|--pid)/.test(c) || /\bgh\s+run\s+watch\b/.test(c)) return true;
  return [...c.matchAll(/\bsleep\s+(\d+(?:\.\d+)?)([smhd]?)/g)].some(([, n, u]) => n * ({ m: 60, h: 3600, d: 86400 }[u] ?? 1) >= 20);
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
  const back = "Прогон дольше пяти минут роль не ждёт: запиши состояние в файл и верни «ПРОГОН: <файл>» ведущей сессии — " +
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
