import { stem, tokenize } from './textNormalize.js';

/**
 * NLU-парсер админских команд на естественном языке («!bot включи антиссылки»).
 * Полностью локальный: словарь синонимов + правила. Чистый модуль.
 *
 * Словари перечисляют ЕСТЕСТВЕННЫЕ формы слов; при загрузке каждая форма
 * дополняется своим стемом (stem()), поэтому причуды грубого стеммера
 * («приветствия» → «приветств») не ломают матчинг.
 */

export type NluIntent =
  | { kind: 'toggle'; feature: 'antilink' | 'antispam' | 'welcome'; value: boolean }
  | { kind: 'addword'; word: string }
  | { kind: 'delword'; word: string }
  | { kind: 'mute'; minutes: number | null } // null — без указания длительности
  | { kind: 'unmute' }
  | { kind: 'stats' }
  | { kind: 'help' }
  | { kind: 'unknown'; text: string };

/** Словарь из списка естественных форм: каждая хранится и как есть, и как стем. */
function dict(raw: string[]): Set<string> {
  const set = new Set<string>();
  for (const form of raw) {
    for (const token of tokenize(form)) {
      set.add(token);
      set.add(stem(token));
    }
  }
  return set;
}

const FEATURE_RULES: { feature: 'antilink' | 'antispam' | 'welcome'; dict: Set<string> }[] = [
  { feature: 'antilink', dict: dict(['антилинк', 'антиссылки', 'анти-ссылки', 'ссылки', 'линки']) },
  { feature: 'antispam', dict: dict(['антиспам', 'спам', 'флуд', 'флуд-контроль']) },
  { feature: 'welcome', dict: dict(['приветствия', 'приветствие', 'велком']) },
];

const ON_DICT = dict(['включи', 'включить', 'вруби', 'активируй', 'запусти', 'поставь', 'установи', 'вкл', 'on']);
const OFF_DICT = dict(['выключи', 'выключить', 'выруби', 'отключи', 'деактивируй', 'останови', 'убери', 'выкл', 'off']);

const ADD_RAW = ['добавь', 'добавить', 'внеси', 'запиши'];
const DEL_RAW = ['удали', 'удалить', 'убери', 'вычеркни'];
const WORD_HINT_RAW = ['стоп', 'стоп-слово', 'слово', 'слова', 'мат', 'ругательства', 'брань'];

const ADD_DICT = dict(ADD_RAW);
const DEL_DICT = dict(DEL_RAW);
const WORD_HINT_DICT = dict(WORD_HINT_RAW);

const MUTE_DICT = dict(['мут', 'замуть', 'замутить', 'закрой', 'заткни', 'тишина', 'мьют']);
const UNMUTE_DICT = dict(['размуть', 'размутить', 'открой', 'разблокируй', 'сними', 'анмут']);

const STATS_DICT = dict(['статистика', 'стата', 'отчёт', 'сводка']);
const HELP_DICT = dict(['помощь', 'помоги', 'команды', 'справка', 'хелп', 'умеешь']);

/** Предлоги — не считаем их словом-мишенью для addword/delword. */
const PREPOSITIONS = new Set(['в', 'во', 'на', 'из', 'к', 'с', 'по', 'за', 'от', 'до', 'для', 'у', 'о', 'об']);

/** Служебные слова — не считаем их словом-мишенью для addword/delword. */
const STOP_FOR_TARGET = dict([...ADD_RAW, ...DEL_RAW, ...WORD_HINT_RAW]);

/**
 * Совпадение с набором: точное по токену или стему; для длинных (≥5)
 * словарных форм — ещё и по префиксу («статистик» ловит «статистику»,
 * но «анти» не ловит «антиспам»).
 */
function hasAny(tokens: string[], stems: string[], set: Set<string>): boolean {
  for (const s of set) {
    const prefixable = s.length >= 5;
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      const stm = stems[i]!;
      if (tok === s || stm === s) return true;
      if (prefixable && (tok.startsWith(s) || stm.startsWith(s))) return true;
    }
  }
  return false;
}

/**
 * Разобрать фразу после «!bot». Никогда не бросает: непонятное → { kind: 'unknown' }.
 */
export function parseNlu(phrase: string): NluIntent {
  const tokens = tokenize(phrase);
  if (tokens.length === 0) return { kind: 'unknown', text: phrase };
  const stems = tokens.map(stem);

  // --- toggle: <действие> + <фича> в любом порядке ---
  const feature = FEATURE_RULES.find((r) => hasAny(tokens, stems, r.dict));
  const wantOn = hasAny(tokens, stems, ON_DICT);
  const wantOff = hasAny(tokens, stems, OFF_DICT);
  if (feature && (wantOn || wantOff)) {
    // Противоречие («включи выключи …») → выключаем: это безопаснее.
    return { kind: 'toggle', feature: feature.feature, value: wantOn && !wantOff };
  }

  // --- стоп-слова ---
  const isAdd = hasAny(tokens, stems, ADD_DICT);
  const isDel = hasAny(tokens, stems, DEL_DICT);
  const mentionsWord = hasAny(tokens, stems, WORD_HINT_DICT);
  if ((isAdd || isDel) && (mentionsWord || tokens.length >= 2)) {
    // Слово-мишень: первый содержательный токен (не служебное слово, не предлог).
    const content = tokens.filter(
      (t, i) => !STOP_FOR_TARGET.has(t) && !STOP_FOR_TARGET.has(stems[i]!) && !PREPOSITIONS.has(t),
    );
    const word = content[0];
    if (word) {
      return { kind: isDel && !isAdd ? 'delword' : 'addword', word };
    }
  }

  // --- мьют (снятие проверяем раньше постановки: «размуть» пересекается с «муть») ---
  if (hasAny(tokens, stems, UNMUTE_DICT) || (wantOff && hasAny(tokens, stems, MUTE_DICT))) {
    return { kind: 'unmute' };
  }
  if (hasAny(tokens, stems, MUTE_DICT)) {
    const numToken = tokens.find((t) => /^\d+$/.test(t));
    return { kind: 'mute', minutes: numToken ? Number.parseInt(numToken, 10) : null };
  }

  // --- статистика / помощь ---
  if (hasAny(tokens, stems, STATS_DICT)) return { kind: 'stats' };
  if (hasAny(tokens, stems, HELP_DICT)) return { kind: 'help' };

  return { kind: 'unknown', text: phrase };
}
