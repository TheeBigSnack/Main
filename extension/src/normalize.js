// Helpers shared by every adapter's normaliser and by the modules that read
// the flat vehicle. The flat shape itself is src/vehicle.js (VEHICLE_FIELDS,
// re-exported here); each platform's record-to-vehicle code lives next to
// its adapter under extension/adapters/ (Dealer Inspire:
// adapters/dealerInspireNormalize.js). Nothing platform-specific lives here,
// and nothing learned from one lot either: the store names below are read
// from each website's own lot every time.

export { VEHICLE_FIELDS } from './vehicle.js';

// One amount as a number: "$24,995", "24995", "24,995.00", "$ 24,995", "-3".
// Text holding anything else is no number, so two amounts in one field ("$24,995
// $25,495", a was/now pair) are never run together into one ("2499525495"),
// and commas count only as thousands separators.
const ONE_AMOUNT = /^(-?)\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?$/;

// A date the website wrote as a calendar date: ISO (2026-09-21, with or
// without a time), month/day/year, or a month name with day and year. Any
// other text is no date. Date.parse reads "12" as December 2001 and
// "Stock 12" as a month in 2001, so a stock field that is not a date must not
// reach the days-on-lot count.
const CALENDAR_DATE = [/\d{4}-\d{2}-\d{2}/, /\b\d{1,2}\/\d{1,2}\/\d{4}\b/, /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}\b/i];
export function calendarDate(value) {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  return s && CALENDAR_DATE.some((re) => re.test(s)) && !Number.isNaN(Date.parse(s)) ? s : null;
}

export function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const m = value.trim().match(ONE_AMOUNT);
  if (!m) return null;
  return Number(m[1] + m[2].replace(/,/g, '') + (m[3] || ''));
}

// ---------- pre-owned signs any website can carry ----------

// schema.org's four OfferItemCondition values, the way websites write them
// for search engines: the full address (http or https, with or without www
// or a trailing slash), the "schema:" short form or the bare name.
const SCHEMA_CONDITIONS = new Map([
  ['newcondition', 'new'],
  ['usedcondition', 'used'],
  ['damagedcondition', 'damaged'],
  ['refurbishedcondition', 'refurbished'],
]);
const SCHEMA_CONDITION = /^(?:(?:https?:\/\/)?(?:www\.)?schema\.org\/|schema:)?([a-z]+condition)\/?$/i;

/**
 * What a schema.org itemCondition value says: 'used', 'new', 'damaged',
 * 'refurbished', or null for anything that is not one of those four values
 * (plain words such as "Used" are the website's own text, not a schema.org
 * value, and are read by classify.js readCondition instead).
 * @param {string|{'@id': string}|Array} value
 */
export function conditionFromSchemaOrg(value) {
  if (Array.isArray(value)) {
    for (const v of value) {
      const c = conditionFromSchemaOrg(v);
      if (c) return c;
    }
    return null;
  }
  const raw = value && typeof value === 'object' ? value['@id'] : value;
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(SCHEMA_CONDITION);
  return (m && SCHEMA_CONDITIONS.get(m[1].toLowerCase())) || null;
}

// The words a vehicle page address uses for its condition. "pre-owned"
// arrives split in two ("pre", "owned") and is joined back below.
const PATH_CONDITIONS = new Set(['used', 'preowned', 'certified', 'cpo', 'new', 'demo', 'loaner']);
// Words that may sit next to a condition word in a segment of its own
// ("/used-vehicles/", "/new-inventory/") without making it about something
// else. "new-arrivals" is not on the list: that page lists used cars too.
const SECTION_WORDS = new Set(['vehicles', 'vehicle', 'cars', 'car', 'trucks', 'truck', 'suvs', 'autos', 'inventory', 'for', 'sale']);
const MODEL_YEAR = /^(?:19|20)\d{2}$/;

function conditionWordsIn(words) {
  const out = [];
  for (let i = 0; i < words.length; i += 1) {
    if (words[i] === 'pre' && words[i + 1] === 'owned') {
      out.push('pre-owned');
      i += 1;
    } else if (PATH_CONDITIONS.has(words[i])) out.push(words[i]);
  }
  return out;
}

/**
 * The condition word in a vehicle page address, for any website:
 * "/inventory/used-2019-ram-1500-..." -> "used",
 * "/certified-pre-owned-2022-jeep-..." -> "certified pre-owned",
 * "/used/ram/1500/..." -> "used". A word counts in the segment that holds the
 * first model year, before that year, or as a segment of its own before it
 * ("used", "used-vehicles"). Nothing after the year is read, so
 * "used-2012-volkswagen-new-beetle" says used: "New Beetle" is a model. A
 * single-page site's route after "#/" is read like a path. Null when the
 * address says nothing.
 * @param {string} url
 */
export function conditionWordFromPath(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  let parsed;
  try {
    parsed = new URL(url.trim(), 'https://address.invalid/');
  } catch {
    return null;
  }
  const route = /^#!?\//.test(parsed.hash) ? parsed.hash.replace(/^#!?/, '') : '';
  const segments = (parsed.pathname + route).split('/').filter(Boolean);
  let section = null; // the last whole-segment condition before the year
  for (const segment of segments) {
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      // a stray % in the address: read the segment as it is
    }
    const words = decoded.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const yearAt = words.findIndex((w) => MODEL_YEAR.test(w));
    if (yearAt !== -1) {
      const before = conditionWordsIn(words.slice(0, yearAt));
      return before.length ? before.join(' ') : section;
    }
    const found = conditionWordsIn(words);
    const whole = found.length && words.every((w) => PATH_CONDITIONS.has(w) || SECTION_WORDS.has(w) || w === 'pre' || w === 'owned');
    if (whole) section = found.join(' ');
  }
  return section;
}

// The store names a lot's vehicles carry, once each and sorted: what the
// store choice offers and what shortLocation and matchStore judge by.
export function storeNames(vehicles) {
  const names = (vehicles || []).map((v) => v && v.location).filter((l) => typeof l === 'string' && l.trim());
  return [...new Set(names.map((l) => l.trim()))].sort();
}

// The ticked stores: the saved choice (settings.myStores) that a store list
// still names, in the list's order. Settings and the set-up's store step draw
// one box per listed store, so a saved store no box shows is not ticked, and a
// Save with the boxes drawn drops it (scanRunner.js keeps the saved stores the
// website lists in the same way). Names are compared trimmed, as storeNames
// trims them. The warnings that count the ticked stores read this list through
// warningStores.
export function tickedStores(saved, listed) {
  const trimmed = (list) => (Array.isArray(list) ? list : []).map((store) => String(store || '').trim());
  const chosen = trimmed(saved);
  return trimmed(listed).filter((store) => store && chosen.includes(store));
}

// The stores a role or name warning counts: the ticked ones, unless a car on the
// lot names no store. The description check reads a car's own store, so a car
// with no store name has no store's number among its facts, and such a lot keeps
// the warning whatever the boxes say. A lot with no list of cars at all (a set-up
// resumed from a read saved before the list was kept) is not known to be named,
// so it keeps the warning too, until its next read.
export function warningStores(vehicles, ticked) {
  if (!Array.isArray(vehicles)) return [];
  const unnamed = vehicles.some((car) => !(car && String(car.location || '').trim()));
  return unnamed ? [] : ticked;
}

// Brand words are only a fallback: with one store name to go on (a
// single-store website, or a record read on its own) there is nothing to
// compare it with, so the text after the last brand word is the best guess
// at the store's own part. "Smith Buick GMC" has nothing after its brands
// and keeps its full name.
const BRANDS =
  'Chrysler|Dodge|Jeep|Ram|Fiat|Alfa Romeo|Ford|Lincoln|Chevrolet|Buick|GMC|Cadillac|Toyota|Lexus|Honda|Acura|Nissan|Infiniti|Hyundai|Genesis|Kia|Subaru|Mazda|Volkswagen|Audi|BMW|Mercedes-Benz|Volvo';
const AFTER_BRANDS = new RegExp(`^.*\\b(?:${BRANDS})\\s+(.+)$`, 'i');
const LEADING_BRANDS = new RegExp(`^(?:(?:${BRANDS})\\b\\s*)+`, 'i');

function afterBrands(name) {
  const m = name.match(AFTER_BRANDS);
  return m ? m[1].replace(LEADING_BRANDS, '').trim() : '';
}

// How many leading words every name in the list shares, whole words only:
// "Smith Ford" and "Smith Fiat" share one word ("Smith"), not "Smith F".
function sharedWords(names) {
  const words = names.map((n) => n.split(/\s+/));
  let k = 0;
  while (words.every((w) => w.length > k && w[k].toLowerCase() === words[0][k].toLowerCase())) k += 1;
  return k;
}

/**
 * A store's own part of its name, for labels: "<Group> <brands> Cranberry"
 * -> "Cranberry". Read per website: given the lot's store names
 * (storeNames(vehicles)), the words they all share are the group and brand
 * part and what differs per store is its short name. Brand words are the
 * fallback when there is one store or the names share no prefix. Never
 * empty: a name with nothing to strip is returned whole.
 * @param {string} location  the store name the website gives a car
 * @param {string[]} [allLocations]  every store name on this lot
 */
export function shortLocation(location, allLocations = null) {
  if (!location) return '';
  const name = String(location).trim();
  const lot = [...new Set([name, ...(allLocations || [])].filter((l) => typeof l === 'string' && l.trim()).map((l) => l.trim()))];
  let own = '';
  if (lot.length > 1) own = name.split(/\s+/).slice(sharedWords(lot)).join(' ');
  // the store's own part may still open with its brand ("Ford Dayton" beside "Chevrolet Dayton")
  own = afterBrands(own) || own || afterBrands(name);
  own = own.replace(/^(?:of|at|in)\s+/i, '').trim(); // "Smith Chevrolet of Dayton" -> "Dayton"
  return own || name;
}

// Letters and digits only, lower case, so "Example Motors - Springfield",
// "EXAMPLE MOTORS SPRINGFIELD" and the host examplemotorsspringfield.com all
// compare on the same footing.
const compact = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// A part this short ("GMC", "Kia") sits inside too many other words to count as found.
const MIN_PART = 4;
const within = (hay, part) => Boolean(hay && part && part.length >= MIN_PART && hay.includes(part));

/**
 * The store to tick for a website that has no settings yet, or null when
 * none stands out (then nothing is ticked and a person picks). Each rule is
 * tried over every store and counts only when exactly one store fits, so a
 * group name that every store carries never ticks them all:
 *   1. the store's name is the website's own name (og:site_name);
 *   2. the website's name, page title or host contains the store's name, or
 *      the store's name contains the website's name;
 *   3. the store's own part (shortLocation over this lot) is the town in the
 *      website's structured-data address, or sits in its name or host.
 * @param {{ name?, title?, host?, address? }} site  from src/scan.js probeSiteInPage
 * @param {string[]} locations  the lot's store names (storeNames(vehicles))
 */
export function matchStore(site, locations) {
  const m = storeMatchRule(site, locations);
  return m ? m.store : null;
}

// The store matchStore picks, and the rule that picked it: 'name' (the store's name is the website's name), 'site'
// (the website's name, page title or host is in the store's name, or the store's name in the website's name), or
// 'town' (the store's own part is the website's town, or sits in its name or host). Null when no one rule picks one store.
export function storeMatchRule(site, locations) {
  const stores = [...new Set((locations || []).filter((l) => typeof l === 'string' && l.trim()))];
  if (!site || !stores.length) return null;
  const name = compact(site.name);
  const title = compact(site.title);
  const host = compact(site.host);
  const city = compact(site.address && site.address.city);
  const rules = [
    (st) => Boolean(name) && compact(st) === name,
    (st) => [name, title, host].some((t) => within(t, compact(st))) || within(compact(st), name),
    (st) => { const own = compact(shortLocation(st, stores)); return (Boolean(city) && own === city) || within(name, own) || within(host, own); },
  ];
  const RULES = ['name', 'site', 'town'];
  for (const [i, rule] of rules.entries()) {
    const hits = stores.filter(rule);
    if (hits.length === 1) return { store: hits[0], rule: RULES[i] };
  }
  return null;
}
