// Хук PreToolUse (T-2158): роль Дедала не ждёт одной командой дольше 4 минут.
// Память (кэш) субагента живёт 5 минут; после паузы дольше весь его разговор оплачивается заново.
// Отказ — только субагентам ролей (agent_type), только Bash не в фоне и только с timeout больше 240000.
// Ведущая сессия, люди и остальные агенты — без изменений: у ведущей память живёт час.
// Читает JSON со stdin. Сеть, файлы и внешние команды не используются. Сбой разбора — пропускает (код 0).
const LIMIT = 240000;
const ROLES = /^(?:tdtl-team:)?(?:spec-tests|dev-executor|dev-tester|reviewer)$/;

export function waitRule(data) {
  if (data?.tool_name !== "Bash" || !ROLES.test(String(data?.agent_type ?? ""))) return null;
  const input = data.tool_input ?? {};
  if (input.run_in_background === true || !(Number(input.timeout) > LIMIT)) return null;
  return "Одной командой роль ждёт не дольше 4 минут (timeout до 240000): память живёт 5 минут, потом весь разговор оплачивается заново. " +
    "Запусти прогон в фоне (run_in_background) с выводом в файл и смотри итог короткими проверками, по одной за ответ. " +
    "Прогон дольше пяти минут — верни команду ведущей сессии (dedal-dev, refs/ceiling.md, «Ожидание»).";
}

if (process.argv[1]?.endsWith("guard-wait.mjs")) {
  let why = null;
  try {
    let raw = "";
    for await (const c of process.stdin) raw += c;
    why = waitRule(JSON.parse(raw));
  } catch { /* пропускаем */ }
  if (why) {
    process.stderr.write(why + "\n");
    process.exitCode = 2;
  }
}
