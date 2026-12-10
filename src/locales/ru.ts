// Russian translation of TaskGuard's phrases (src/i18n.ts holds the English ones and the shape).

import type { Strings } from '../i18n'

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

export const ru: Strings = {
  status: {
    open: 'открыта',
    done: 'сделано',
    ask: 'ждёт ответа',
    block: 'не могу',
    drop: 'отменена',
    wait: 'ожидание',
    new: 'не сверена',
    checked: 'сверена',
    none: 'без задач',
  },
  noText: '[сообщение без текста: вложение — картинка или файл]',
  listEmpty: 'Список пуст.',
  mdTitle: session => `# TaskGuard — сессия ${session}`,
  notSplit: 'не разобрана',
  op: {
    needReqText: 'нужен текст сообщения в items',
    noRequestId: 'нет такого сообщения (нужен id вида R3)',
    needItems: 'нужен хотя бы один пункт в items',
    added: ids => `Добавлено: ${ids}`,
    needTaskId: 'нужен id задачи (T1 или T1,T2)',
    needNote: 'нужно пояснение в note',
    noTask: id => `нет задачи ${id}`,
    noSuchRequest: 'нет такого сообщения',
    hasTasks: 'у сообщения уже есть задачи — закрой их и сделай check',
    noTasks: 'задач нет — add или none',
    stillOpen: ids => `нельзя: открыты ${ids}`,
    none: id => `${id}: без задач`,
    checked: id => `${id}: сверено`,
    recorded: id => `Записано как ${id}`,
    unknown: 'неизвестная операция',
    errors: 'Ошибки:',
    ok: 'Готово.',
    badOps: 'нужен непустой массив ops',
    unknownOp: raw => `неизвестная операция: ${raw}`,
    failed: err => `TaskGuard: не получилось — ${err}`,
    resumed: (id, ids) => `${ids} ждал(и) ${id} — снова в работе: продолжай сейчас.`,
    waitOnSettled: (id, on) =>
      `${id} ждёт ${on}, а он уже закрыт — задача вернётся в работу, когда закончится следующий фоновый процесс. ` +
      'Если она ждёт конкретный фоновый процесс — укажи его номер в "on".',
  },
  reminder: (rid, tool, tails) =>
    [
      `[TaskGuard] Это сообщение пользователя записано как ${rid}.`,
      `ПЕРВЫМ делом, до работы, разбей ${rid} на задачи — по одной на КАЖДУЮ просьбу/пункт, включая мелкие, ` +
        '«заодно», «потом», «и ещё», условия и требования к результату.',
      `Инструмент ${tool}, в одном вызове — несколько операций:`,
      `  ops: [{ "op": "add", "id": "${rid}", "items": ["задача 1", "задача 2"] }]`,
      `Если поручений нет (вопрос, ответ «да/нет», болтовня): { "op": "none", "id": "${rid}", "note": "почему" }.`,
      'Если сообщение отменяет или меняет прежние задачи — drop/reopen их и добавь новые.',
      'Закрывать: done (что сделано и чем проверено) | ask (что нужно от пользователя) | block (почему не могу) | ' +
        'drop (кто отменил) — с "note"; несколько задач: "id": "T1,T2".',
      'Задача ждёт фоновый процесс или другую задачу — это не неудача: { "op": "wait", "id": "T#", ' +
        '"on": "<номер фонового процесса или T#>", "note": "чего ждёт" }. block — ТОЛЬКО при настоящей неудаче. ' +
        'Когда процесс или та задача закончится, TaskGuard сам вернёт ждущую задачу в работу.',
      'Пояснения видит пользователь в панели задач: пиши их коротко и простыми словами, без путей, команд и терминов. ' +
        'У ask — как действие для него («Пришли скриншот панели»), а не как заметку себе.',
      `В конце: перечитай дословный текст ${rid} и, если каждая часть закрыта (ask, wait и block считаются закрытыми), { "op": "check", "id": "${rid}" }. ` +
        'Ответ не закончится, пока что-то открыто или не сверено. «done» — только за реально сделанное и проверенное; ' +
        'не можешь — block с причиной, и скажи это пользователю.',
      ...(tails.length ? ['Хвосты с прошлых сообщений (не забыть; если это сообщение их решает — закрой):', ...tails.map(x => '  ' + x)] : []),
    ].join('\n'),
  resume: (tool, tails) =>
    `[TaskGuard] Незакрытое из списка задач этой сессии (не забыть):\n${tails.join('\n')}\n` +
    `Инструмент: ${tool} (op: add|done|ask|block|drop|reopen|none|check|list).`,
  stop: {
    tooEarly: '[TaskGuard] Рано заканчивать — не всё закрыто.',
    notSplitHead: 'Не разбиты на задачи (add … или none …):',
    openHead: 'Открытые задачи — доделай (done) или честно отметь ask/block/drop:',
    reviewHead:
      'Финальная сверка: перечитай дословный текст и найди, что упущено. Упущенное — add и сделай. Всё учтено — сразу check: ' +
      'задача, которая ждёт ответа (ask), фоновый процесс (wait) или не может быть сделана (block), здесь считается ' +
      'закрытой; она останется в списке и вернётся со следующим сообщением или когда процесс закончится, ' +
      'так что не повторяй вопрос и не жди вслух:',
    verbatim: (rid, text) => `  ${rid} дословно: «${text}»`,
    toolLine: tool => `Инструмент: ${tool} (op: add|done|ask|block|drop|none|check).`,
    waitingHead: 'TaskGuard — ждут вас / не сделаны:',
    releasedHead: '⚠ TaskGuard: агент закончил ответ, не закрыв пункты:',
    leftNotSplit: (id, text) => `${id} не разобрана: ${text}`,
    leftOpen: (id, text) => `${id} открыта: ${text}`,
    leftUnchecked: (id, text) => `${id} не сверена: ${text}`,
  },
  background: {
    finished: (ids, statuses, resumed, still, tool) =>
      [
        `[TaskGuard] Фоновая работа закончилась: ${ids}${statuses ? ` (${statuses})` : ''}.`,
        ...(resumed.length
          ? ['Эти задачи её ждали и снова в работе — продолжи их сейчас по порядку и закрой:', ...resumed.map(x => '  ' + x)]
          : []),
        ...(still.length ? ['Всё ещё ждут (не трогай, если это завершение их не касается):', ...still.map(x => '  ' + x)] : []),
        `Если фоновая работа упала — отметь зависевшее от неё block с причиной. Инструмент: ${tool}.`,
      ].join('\n'),
    staleHead: 'Эти задачи ждали фоновую работу, которая уже не идёт, — они снова в работе, продолжи их:',
    noticeHead: 'TaskGuard — ждут фоновую работу:',
  },
  answer: {
    label: { form: 'ответ в форме с вопросами', refusal: 'отказ от действия с пояснением', plan: 'план, одобренный с правками' },
    note: text => ` (заметка: ${text})`,
    noteOnly: (q, text) => `«${q}» — заметка: ${text}`,
    own: text => `свой ответ: ${text}`,
    reminder: (rid, label, tool, tails) =>
      [
        `[TaskGuard] Пользователь ответил не сообщением, а иначе (${label}). Это тоже его слова — записано как ${rid}.`,
        `Сейчас же, через инструмент ${tool}:`,
        `  • выдели из ответа НОВЫЕ требования и условия: { "op": "add", "id": "${rid}", "items": [ … ] };`,
        '  • обнови затронутые задачи: закрой ask, на которые это ответ (done), верни в работу то, что ответ меняет (reopen), ' +
          'отмени ставшее ненужным (drop) — с понятным пояснением;',
        `  • если нового требования нет, а ответ только выбрал вариант: { "op": "none", "id": "${rid}", "note": "что выбрано" }.`,
        `В конце сверь дословный текст ${rid} и сделай { "op": "check", "id": "${rid}" }.`,
        ...(tails.length ? ['Незакрытое до этого ответа (проверь, что из этого он решает или меняет):', ...tails.map(x => '  ' + x)] : []),
      ].join('\n'),
  },
  ui: {
    title: 'Задачи сессии',
    word: { done: 'сделано', open: 'в работе', ask: 'ждёт тебя', block: 'не получилось', drop: 'отменено', wait: 'ожидание' },
    reqState: {
      unparsed: 'не разобрано',
      working: 'в работе',
      waiting: 'ждёт тебя',
      pending: 'ожидание',
      review: 'на сверке',
      done: 'готово',
      none: 'вопрос · ответил',
    },
    band: {
      tasks: 'Задачи',
      allDone: 'всё выполнено',
      waiting: n => plural(n, 'ждёт тебя', 'ждут тебя', 'ждут тебя'),
      failed: 'не вышло',
      inWork: 'в работе',
      pending: 'ожидание',
      now: text => `сейчас: ${text}`,
      list: 'Список ›',
      ringAlt: (done, total) => `сделано ${done} из ${total}`,
    },
    pane: {
      empty: 'В этой сессии задач пока нет.',
      emptyHint: 'Каждое твоё сообщение попадёт сюда и разобьётся на задачи.',
      emptyAlt: 'пусто',
      needYou: 'Нужно от тебя',
      failed: 'Не получилось',
      progress: 'Выполнено',
      progressText: (done, total) => `${done} из ${total}`,
      inWorkN: n => `○ в работе ${n}`,
      waitingN: n => `? ждут тебя ${n}`,
      failedN: n => `✕ не вышло ${n}`,
      pendingN: n => `◷ ожидание ${n}`,
      doneN: n => `✓ сделано ${n}`,
      now: 'Сейчас',
      done: 'Готово',
      notSplit: 'Ещё не разбито на задачи',
      question: 'вопрос',
    },
  },
  cmd: {
    tgDescription: 'TaskGuard: панель со списком задач этой сессии',
    taskguardDescription: 'TaskGuard: status | list | on | off | migrate | purge yes',
    help: [
      '/tg — панель со списком задач этой сессии',
      '/taskguard status — версия, где лежат данные, что открыто',
      '/taskguard list — весь список этой сессии текстом',
      '/taskguard off | on — выключить / включить TaskGuard во всех сессиях',
      '/taskguard migrate — убрать старые хуки версии на Python из settings.json и перенести её данные',
      '/taskguard purge yes — удалить все данные TaskGuard (необратимо)',
    ].join('\n'),
    opened: 'Открыл список задач.',
    notOpened: reason => `Список задач не открылся: ${reason}`,
    status: (version, state, dir, reqs, tasks, open) =>
      `TaskGuard ${version}: ${state}\nДанные: ${dir}\nЭта сессия: ${reqs} сообщ., ${tasks} задач, не закрыто: ${open}`,
    stateOn: 'включён',
    stateOff: 'выключен',
    stateLegacy: 'ждёт /taskguard migrate (работают старые хуки)',
    off: 'TaskGuard выключен во всех сессиях. Включить: /taskguard on',
    on: 'TaskGuard включён.',
    removed: what => `Убрал из settings.json: ${what}.`,
    noLegacy: 'Старых хуков в settings.json нет.',
    backup: path => `Резервная копия настроек: ${path}`,
    imported: n => `Перенёс списки задач ${n} ${plural(n, 'сессии', 'сессий', 'сессий')}.`,
    nothingToImport: 'Новых данных для переноса нет.',
    oldFolder: 'Старую папку с данными версии на Python я не трогал — её можно удалить вручную.',
    purgeAsk: 'Это удалит все списки задач TaskGuard без возможности восстановить. Подтвердите: /taskguard purge yes',
    purged: n => `Удалил данные TaskGuard: ${n} ${plural(n, 'файл', 'файла', 'файлов')}.`,
    failed: err => `TaskGuard: не получилось — ${err}`,
    hookRemoved: event => `хук ${event}`,
    viewPathRemoved: 'путь к старому моду taskguard-view',
  },
  notice: {
    imported: n => `TaskGuard: перенёс списки задач ${n} ${plural(n, 'сессии', 'сессий', 'сессий')} из старой версии.`,
    updated: (from, to) => `TaskGuard обновлён: ${from} → ${to}.`,
    legacy:
      'TaskGuard: в settings.json остались хуки старой версии на Python. Пока они там, мод не дублирует их работу. ' +
      'Выполните /taskguard migrate, чтобы убрать их (сделаю резервную копию настроек).',
  },
}
