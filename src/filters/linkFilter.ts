/**
 * Детектор ссылок в тексте. Две стратегии:
 *  1. Явные ссылки — со схемой http(s):// или с www. — ловим всегда.
 *  2. «Голые» домены (example.com, t.me/xyz) — только если TLD известный,
 *     иначе «file.txt» или «1.2.3» давали бы ложные срабатывания.
 *
 * Модуль чистый: без конфига, без БД, без логов.
 */
import { stripInvisible } from './wordMatcher.js';

/**
 * Популярные TLD. Сознательно включены «спамерские» зоны (.click, .top, …).
 * Сознательно ИСКЛЮЧЕНЫ TLD, совпадающие с популярными расширениями файлов
 * (py, sh, pl, …) — иначе «deploy.sh» ложно считалось бы ссылкой, а ссылки
 * на эти национальные зоны в чатах практически не встречаются.
 */
export const COMMON_TLDS: ReadonlySet<string> = new Set([
  // классика
  'com', 'net', 'org', 'info', 'biz', 'name', 'pro', 'mobi', 'tel', 'asia', 'cat', 'coop',
  'edu', 'gov', 'mil', 'int', 'xxx',
  // новые популярные gTLD
  'io', 'dev', 'app', 'ai', 'so', 'gg', 'tv', 'fm', 'cc', 'me', 'co', 'xyz', 'top',
  'site', 'online', 'website', 'space', 'tech', 'store', 'shop', 'club', 'fun', 'live',
  'news', 'today', 'world', 'life', 'email', 'chat', 'link', 'click', 'one', 'vip', 'win',
  'gift', 'free', 'crypto', 'nft', 'token', 'airdrop', 'money', 'cash', 'pay', 'bank',
  'loan', 'invest', 'trade', 'market', 'sale', 'deal', 'discount', 'promo', 'casino',
  'bet', 'bets', 'dating', 'sex', 'porn', 'adult', 'blog', 'cloud', 'digital', 'agency',
  'studio', 'design', 'media', 'social', 'network', 'host', 'domains', 'services',
  // национальные (основные)
  'us', 'uk', 'ca', 'au', 'nz', 'ie', 'de', 'fr', 'es', 'it', 'nl', 'se', 'no', 'dk', 'fi',
  'cz', 'sk', 'hu', 'ro', 'bg', 'gr', 'pt', 'be', 'ch', 'at', 'lu', 'li', 'eu',
  'ru', 'su', 'ua', 'by', 'kz', 'uz', 'kg', 'tj', 'tm', 'am', 'ge', 'az', 'tr', 'il',
  'ae', 'sa', 'qa', 'kw', 'bh', 'om', 'jo', 'lb', 'eg', 'ma', 'dz', 'tn', 'ng', 'za',
  'ke', 'gh', 'in', 'pk', 'bd', 'lk', 'np', 'mm', 'th', 'vn', 'kh', 'la', 'my', 'sg',
  'ph', 'id', 'tw', 'jp', 'kr', 'cn', 'hk', 'mo', 'mx', 'br', 'ar', 'cl', 'pe', 've',
  'uy', 'bo', 'ec', 'cr', 'pa', 'do', 'gt', 'cu',
  // кириллическая зона
  'рф',
]);

/** Ссылка с явной схемой или www. — безусловно ссылка. */
const EXPLICIT_URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'`»\])}]+/giu;

/**
 * «Голый» домен: метки из букв/цифр, TLD — буквенный или punycode.
 * Lookbehind не даёт сматчить кусок e-mail (user@mail.com) или
 * хвост уже пойманной явной ссылки (www.***example.com***).
 * Двоеточие перед доменом допустимо: «сайт:evil.com» — тоже ссылка.
 */
const BARE_DOMAIN_RE =
  /(?<![\p{L}\p{N}@_./-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+(?:\p{L}{2,24}|xn--[\p{L}\p{N}-]{2,59})(?::[0-9]{1,5})?(?:[/?#][^\s<>"'`»\])}]*)?/giu;

/** Вытащить хост из URL-строки: режем схему, путь, userinfo и порт. */
export function extractHost(url: string): string | null {
  let s = url.trim().toLowerCase();
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, ''); // схема
  // Обратный слэш браузеры трактуют как прямой: у «https://evil.com\@github.com» хост — evil.com.
  const slashAt = s.search(/[/\\?#]/);
  if (slashAt !== -1) s = s.slice(0, slashAt); // путь/query/fragment
  const at = s.lastIndexOf('@');
  if (at !== -1) s = s.slice(at + 1); // userinfo
  const colonAt = s.indexOf(':');
  if (colonAt !== -1) s = s.slice(0, colonAt); // порт
  s = s.replace(/\.+$/, ''); // финальная точка
  return s === '' ? null : s;
}

/** Нормализация хоста/домена: lowercase, без www., без финальной точки. */
export function normalizeDomain(host: string): string {
  let h = host.trim().toLowerCase().replace(/\.+$/, '');
  while (h.startsWith('www.')) h = h.slice(4);
  return h;
}

/**
 * Домен для белого списка из ввода админа: принимает и «github.com», и целую ссылку.
 * null — если это не домен. Голый TLD («com») тоже отклоняем: он разрешил бы всю зону.
 */
export function parseWhitelistDomain(input: string): string | null {
  const host = extractHost(input);
  if (host === null || host.length > 253) return null;
  const domain = normalizeDomain(host);
  return /^(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}\p{N}-]+$/u.test(domain) ? domain : null;
}

/**
 * Разрешён ли хост белым списком. Поддомены разрешённого домена тоже разрешены:
 * whitelist example.com пропускает cdn.example.com.
 */
export function isHostAllowed(host: string, whitelist: ReadonlySet<string>): boolean {
  const h = normalizeDomain(host);
  if (h === '') return true;
  const labels = h.split('.');
  for (let i = 0; i < labels.length; i++) {
    if (whitelist.has(normalizeDomain(labels.slice(i).join('.')))) return true;
  }
  return false;
}

export interface LinkAnalysis {
  hasLinks: boolean;
  /** Все обнаруженные хосты (нормализованные). */
  hosts: string[];
  /** Хосты, которых нет в белом списке. */
  violatingHosts: string[];
}

function collectMatches(re: RegExp, text: string): string[] {
  re.lastIndex = 0;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push(m[0]);
    if (m.index === re.lastIndex) re.lastIndex++; // защита от пустого матча
  }
  return out;
}

/** Полный разбор текста: какие ссылки есть и какие из них нарушают белый список. */
export function analyzeLinks(text: string, whitelist: ReadonlySet<string>): LinkAnalysis {
  if (!text) return { hasLinks: false, hosts: [], violatingHosts: [] };
  const hosts = new Set<string>();

  // Проверяем и исходный текст, и очищенный от невидимых символов и юникод-точек
  // («evil<ZWSP>.com», «evil。com»): каждый вариант может раскрыть свою ссылку.
  const cleaned = stripInvisible(text).replace(/[。．｡]/g, '.');
  for (const variant of new Set([text, cleaned])) {
    for (const raw of collectMatches(EXPLICIT_URL_RE, variant)) {
      const h = extractHost(raw);
      if (h) hosts.add(normalizeDomain(h));
    }
    for (const raw of collectMatches(BARE_DOMAIN_RE, variant)) {
      const h = extractHost(raw);
      if (!h) continue;
      const norm = normalizeDomain(h);
      const tld = norm.split('.').pop() ?? '';
      if (COMMON_TLDS.has(tld) || tld.startsWith('xn--')) hosts.add(norm);
    }
  }

  const list = [...hosts];
  const violatingHosts = list.filter((h) => !isHostAllowed(h, whitelist));
  return { hasLinks: list.length > 0, hosts: list, violatingHosts };
}
