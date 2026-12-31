// Listing upkeep in the side panel: a To do item (a sold car to take down, a
// price to update) opens the salesperson's own listing, the new price is put
// into the edit form's Price box as soon as it appears, and the item is
// marked done when the page shows the change (or when the person says so).
// The person clicks Edit, Update, Mark as sold or Delete; Lot Current never does.
//
// A price update reads the car on the website again first (ctx.priceNow, the
// same read and check a post makes at post time) and fills the price the
// website shows now, on the basis the listing was posted at (recorded with
// the price on a listing that carries none); a car the read
// can't find, one the website marks sold or sale-pending, no longer calls
// pre-owned or whose details need a look, one with no price, or one whose
// price is back to the listed one stops with the reason and nothing is filled.
//
// Two guards, because the tab is an ordinary tab the person can move around
// in (and for a car with no saved link it opens on Marketplace's list of all
// their listings):
//   - nothing is filled or ticked off unless the page is this car's listing
//     (onListing): its id in the address when the listing's id is known; with
//     no saved link, never on the Your listings page, and elsewhere only a
//     page that shows every word of the car's name as a whole word and the
//     price it was listed at (or the new price), and also its VIN when
//     another car posted or taken down lately has a name like this car's
//     (namesakesOf: two such units at one price look alike otherwise). Such
//     a page that is a listing gives the id, which is what counts from then
//     on. A car with neither a link nor a listed price is never matched: the
//     person uses I updated it / I took it down;
//   - a sold/removed sign counts only if it appeared after the page was first
//     read, so a page that already says "sold" somewhere waits for the person.

import { markPriceUpdated, markTakenDown } from './src/rescan.js';
import { fillPriceInPage, readListingInPage } from './facebook/fillForm.js';
import { LISTING_SIGNS } from './facebook/listingSigns.js';
import { listingLink } from './facebook/detectPost.js';
import { resolveFlag, updatePilot } from './src/pilot.js';
import { siteKeys } from './src/storageKeys.js';
import { noteTakenDown, takenDownList } from './src/takenDown.js';
import { updateKey, storageErrorText } from './src/storage.js';
import { accountsConfigured } from './src/accountConfig.js';
import { loadSession } from './src/account.js';

export const up = {
  active: false,
  origin: null, vin: null, kind: null, price: null, listingUrl: '', name: '', listedPrice: null,
  why: '', // a take-down's reason (src/rescan.js): 'not-pre-owned' is a car not sold, so its listing is deleted
  listingId: '', // the listing's id, from its saved link or from this car's own listing page once opened (onListing)
  tabId: null, status: 'idle', // idle | checking | stopped | opening | open-failed | waiting | filled | done | gone | finding (the next To do item is being looked for)
  scanPrice: null, // a price update: the price the last scan found, when the website shows another one now
  basis: null, // a price update: the basis the read worked the price out on, kept on a listing that carries none (markPriceUpdated)
  note: '', filledShown: '', seen: null, error: '', fills: 0, stuck: false, boxShows: '',
  names: null, // the last scan's cars by VIN, read once for a take-down recorded without its name (namesakesNow)
  baseline: null, // { url, sold, unavailable } from the first read of the current page
  offTarget: false, // the tab is showing some other page
  hasNext: false, // done: another To do item follows (ctx.nextItem), so Open next To do item is offered
};
let poller = null;
let starts = 0; // the To do item being opened: a later one (or Not now) wins over a read still under way
let finishes = 0; // each finish asks the next-item question; an answer to an earlier finish of the same item is not written
const MAX_FILLS = 4; // a form that is still loading can overwrite the price once or twice

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (n) => (typeof n === 'number' && Number.isFinite(n) ? '$' + Math.round(n).toLocaleString('en-US') : '—');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the item is done, or the next To do item is being looked for: a listing read or an opening answered now sets nothing on
// the panel, and a wait that ends starts no poll
const over = () => up.status === 'done' || up.status === 'finding';

// The listing id from a saved listing link, using the map's pattern.
export function listingIdFrom(url, pattern) {
  if (!url) return '';
  try {
    const m = new RegExp(pattern).exec(url);
    return (m && m[1]) || '';
  } catch (e) {
    return '';
  }
}

function stopPolling() {
  if (poller) clearInterval(poller);
  poller = null;
}

// A saved link that is not a listing's own address (Your listings, saved by
// an older version or another computer) counts as no link: the person is told
// to open the listing, instead of being sent to a page with no word about it.
export async function startUpkeep(req, ctx) {
  stopPolling();
  const run = ++starts;
  Object.assign(up, { active: true, origin: req.origin, vin: String(req.vin || '').toUpperCase(), kind: req.kind, why: String(req.why || ''), price: req.price || null, scanPrice: null, basis: null, listingUrl: listingLink(req.listingUrl, ctx.map()), name: req.name || req.vin, listedPrice: req.listedPrice || null, listingId: '', tabId: null, status: req.kind === 'price' ? 'checking' : 'opening', note: '', filledShown: '', seen: null, error: '', fills: 0, names: null, baseline: null, offTarget: false, stuck: false, boxShows: '', hasNext: false });
  ctx.render();
  if (up.kind === 'price') {
    let now;
    try {
      now = typeof ctx.priceNow === 'function' ? await ctx.priceNow(req) : { ok: false, message: "Lot Current couldn't check this car's price on the website." };
    } catch (e) {
      now = { ok: false, message: "Lot Current couldn't check this car's price on the website just now: " + ((e && e.message) || e) };
    }
    if (run !== starts || !up.active) return; // another item, or Not now, meanwhile
    const stop = priceStop(now);
    if (stop) {
      up.status = 'stopped';
      up.note = stop;
      ctx.render();
      return;
    }
    if (now.price !== up.price) up.scanPrice = up.price;
    up.price = now.price;
    up.basis = now.basis || null;
    up.status = 'opening';
    ctx.render();
  }
  const map = ctx.map();
  const url = up.listingUrl || map.yourListingsUrl;
  try {
    const tab = await chrome.tabs.create({ url, active: true });
    if (run !== starts || !up.active || over()) return; // another item, Not now, or the item finished, meanwhile: the tab stays as it is
    up.tabId = tab.id;
  } catch (e) {
    if (run !== starts || !up.active || over()) return; // the failure is about an item that is no longer shown
    up.error = "Couldn't open the listing: " + ((e && e.message) || e);
    up.status = 'open-failed'; // no tab, so nothing to wait for: the person opens the listing by hand
    ctx.render();
    return;
  }
  up.status = 'waiting';
  up.note = up.listingUrl ? '' : `No link to this car's own listing was saved, so this is Marketplace's Your listings page: open the listing for ${up.name} there.`;
  ctx.render();
  await sleep(1500);
  if (run !== starts || !up.active || over()) return; // closed, or finished, meanwhile: no poll starts on it
  poller = setInterval(() => poll(ctx).catch(() => {}), 1500);
}

// Why a price update stops before anything is filled, from the read of the
// car on the website (ctx.priceNow: { ok, price } or { ok: false, message });
// '' to go on with that price.
export function priceStop(now) {
  if (!now || !now.ok) return `${String((now && now.message) || "Lot Current couldn't check this car's price on the website.").trim()} Nothing was filled.`;
  if (!(typeof now.price === 'number' && now.price > 0)) return "The website shows no price for this car right now, so there is no price to fill. Nothing was filled.";
  if (up.listedPrice && now.price === up.listedPrice) return `The website shows ${money(now.price)} again, the price your listing already has, so there is nothing to change on Facebook. Nothing was filled; the next scan clears this item.`;
  return '';
}

// What the listing reader is told about this car's listing: its id when
// known, else its name and the prices that identify it.
const knownId = (map) => up.listingId || listingIdFrom(up.listingUrl, map.listingUrlPattern);
const expectFor = (map) => ({ id: knownId(map), name: up.name, prices: [up.listedPrice, up.price].filter((p) => typeof p === 'number' && p > 0), vin: up.vin });

// The words of a car's name as the listing reader compares them.
const nameWords = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase().split(' ').map((t) => t.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')).filter(Boolean);

// Whether a listing of a car named `theirs` (words) can show every word of
// this car's name: every word of one name is in the other, either way round.
// A second 2021 Jeep Grand Cherokee Laredo, a Wrangler Unlimited Sport for a
// Wrangler Sport, and a Ram 1500 Classic for a Ram 1500 Classic 4x4 (whose
// 4x4 that listing's description or details may well show) all do. A car
// with no name is not counted.
const nameLike = (mine, theirs) => theirs.length > 0 && (mine.every((w) => theirs.includes(w)) || theirs.every((w) => mine.includes(w)));

// How many other cars have a name like this car's (nameLike): a listing of
// one of them can show this car's name too, and perhaps the same price. The
// cars are every entry of the posted list, colleagues' too (sync merges
// theirs into it), and the posts taken off it lately (`takenDown`, the
// take-down record, src/takenDown.js: such a listing may still be on
// Facebook), each car once. A take-down recorded without its name takes it
// from `names` (the last scan's cars by VIN) when the website still lists it.
export function namesakesOf(posted, vin, name, { takenDown = null, names = null } = {}) {
  const mine = nameWords(name);
  if (mine.length < 2) return 0;
  const own = String(vin || '').toUpperCase();
  const known = (v) => (names && typeof names === 'object' && names[v] && names[v].name) || '';
  const others = new Map(); // VIN -> name
  for (const [v, p] of Object.entries(posted && typeof posted === 'object' ? posted : {})) {
    if (p && typeof p === 'object') others.set(String(v).toUpperCase(), p.name || known(v));
  }
  for (const t of takenDownList(takenDown)) if (!others.get(t.vin)) others.set(t.vin, t.name || known(t.vin));
  return [...others].filter(([v, n]) => v !== own && nameLike(mine, nameWords(n))).length;
}

// The same, from what is stored now; null when the posted list can't be read
// (onListing then asks for the VIN, as if there were one). The last scan is
// read only for a take-down recorded before names were kept, once per item.
export async function namesakesNow() {
  // The answer and its names belong to the car shown when this read started. Its fields and the run are read here,
  // before the first await, because another To do item may start while the reads below wait.
  const run = starts;
  const { vin, name, origin, names: known } = up;
  try {
    const k = siteKeys(origin);
    const got = await chrome.storage.local.get([k.posted, k.takenDown]);
    let names = known;
    if (!known && takenDownList(got[k.takenDown]).some((t) => !t.name)) {
      const snap = (await chrome.storage.local.get(k.snapshot))[k.snapshot];
      names = (snap && snap.vehicles) || {};
      // a read for an item the panel has moved on from keeps its names to itself
      if (run === starts) up.names = names;
    }
    return namesakesOf(got[k.posted], vin, name, { takenDown: got[k.takenDown], names });
  } catch (e) {
    return null;
  }
}

// The page of an address, without its query, for comparing two addresses.
function pageOf(url) {
  try {
    const u = new URL(String(url || ''));
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch (e) {
    return '';
  }
}

// Whether what the reader saw is this car's listing. With the listing's id
// known, only its id in the address counts: a listing of another car with
// the same name never does. Without it, never the Your listings page (every
// listing's name is on it), and elsewhere every word of the name as a whole
// word plus the price it was listed at (or the new price); and when other
// posted cars carry this name too (namesakes, null when unknown), this car's
// VIN on the page as well. A car with no listed price and no id is never
// matched.
export function onListing(seen, { id = '', yourListingsUrl = '', namesakes = 0 } = {}) {
  if (!seen) return false;
  // a known id must be in the address, and the page must still be this car: its VIN, or its name and price when no namesake shares the name
  if (id && !seen.matchesId) return false;
  if (!id && yourListingsUrl && pageOf(seen.url) === pageOf(yourListingsUrl)) return false;
  if (namesakes !== 0 && !seen.matchesVin) return false;
  if (id && seen.matchesVin) return true;
  return Boolean(seen.matchesName && seen.matchesPrice);
}

// Whether a take-down's listing page says it is gone: Marketplace shows "isn't available" on the listing's own address
// and no name. That is a hint only. A page can say this for other reasons (a block, an error, a page still loading), so
// it never finishes the item: the person confirms with I took it down. Only a known id counts.
const REMOVED_NOTE = "This page says the listing isn't available. If you deleted it or marked it sold, click I took it down; if it is still listed, reload the page.";
export function removedOwnListing(seen, id) {
  return Boolean(id && seen && seen.matchesId && seen.unavailable && !seen.matchesName);
}

// What the poll says when it cannot read the listing tab (executeScript failed): a tab that has moved off Marketplace
// is said so, since Lot Current reads a listing only on a Marketplace page; a tab on Marketplace is read again on the
// next tick (''). Chrome hides a tab's address outside the Marketplace permission, so with no address the words say
// it may have moved.
export function unreadTabNote(url, name) {
  if (!url) return `The listing tab may have moved off Facebook Marketplace, so Lot Current can't read the listing for ${name} right now. Open that listing on Marketplace again and it continues.`;
  if (/^https:\/\/www\.facebook\.com\/marketplace\//.test(url)) return '';
  return `The listing tab isn't on Facebook Marketplace any more, so Lot Current can't read the listing for ${name}. Open that listing again and it continues.`;
}

// Every 1.5 s: read the tab; for a price update, fill the box when it shows
// up on this car's edit form (again if the loading form overwrites it); for
// either kind, notice when this car's page shows the change.
let polling = false;
async function poll(ctx) {
  if (!up.active || !up.tabId) return stopPolling();
  if (polling) return;
  polling = true;
  // an item started, or Not now pressed, while this read is in flight: what it answers is not the current item's
  const run = starts;
  const stale = () => run !== starts || !up.active;
  try {
    const map = ctx.map();
    let seen;
    try {
      const [inj] = await chrome.scripting.executeScript({ target: { tabId: up.tabId }, func: readListingInPage, args: [map, LISTING_SIGNS, expectFor(map)] });
      seen = inj && inj.result;
    } catch (e) {
      if (stale()) return;
      // the tab closed, or is on a page Lot Current may not read (outside /marketplace/)
      let tab = null;
      try { tab = await chrome.tabs.get(up.tabId); } catch (gone) { if (stale()) return; up.status = 'gone'; stopPolling(); ctx.render(); return; }
      // a finished item, or one whose next item is being looked for, keeps its panel: an unreadable tab is not written on it
      if (stale() || over()) return;
      const note = unreadTabNote(tab && tab.url, up.name);
      if (note && (!up.offTarget || up.note !== note)) {
        up.offTarget = true;
        up.note = note;
        ctx.render();
      }
      return;
    }
    if (stale() || !seen || over()) return;
    const id = knownId(map);
    const namesakes = id ? 0 : await namesakesNow();
    if (stale() || over()) return; // an item started, or finished, while the posted list was read: this read is not its
    up.seen = seen;
    const onTarget = onListing(seen, { id, yourListingsUrl: map.yourListingsUrl, namesakes });
    // the car's own listing page, found by its name and price: its id is what counts from now on
    if (onTarget && !id) up.listingId = listingIdFrom(seen.url, map.listingUrlPattern);
    if (!up.baseline || up.baseline.url !== seen.url) {
      // first read of this page: what it says now is the starting point, not a change
      up.baseline = { url: seen.url, sold: seen.sold, unavailable: seen.unavailable };
      if (up.status === 'filled' && up.kind === 'price' && !onTarget) up.status = 'waiting'; // moved to another page after the fill
    }
    // a take-down whose listing Marketplace shows as removed gets a note that asks the person to confirm it; it is never finished here
    const removed = !onTarget && up.kind === 'takeDown' && removedOwnListing(seen, id);
    const note = onTarget ? '' : removed ? REMOVED_NOTE : offTargetNote(id, seen, namesakes);
    if (up.offTarget !== !onTarget || (!onTarget && up.note !== note)) {
      up.offTarget = !onTarget;
      up.note = note;
      ctx.render();
    }
    if (!onTarget) return;
    if (up.kind === 'price') {
      const want = String(Math.round(up.price));
      const boxHasIt = seen.hasPriceBox && seen.priceBoxValue.replace(/\D/g, '') === want;
      if (boxHasIt && (up.status === 'waiting' || up.stuck)) {
        // the person typed the price into the box by hand, so it is filled: Update closes the item, and a stuck banner clears
        up.status = 'filled';
        up.filledShown = seen.priceBoxValue;
        up.note = '';
        up.stuck = false;
        ctx.render();
      }
      if (seen.hasPriceBox && !boxHasIt && up.fills < MAX_FILLS && (up.status === 'waiting' || up.status === 'filled')) {
        up.fills += 1;
        const [inj] = await chrome.scripting.executeScript({ target: { tabId: up.tabId }, func: fillPriceInPage, args: [map, up.price] });
        if (stale() || over()) return; // an item started, or finished, during the fill: this result is not written on the item shown now
        const r = inj && inj.result;
        if (r && r.ok) {
          up.status = 'filled';
          up.filledShown = r.shown;
          up.note = '';
          up.stuck = false;
        } else if (r && r.reason) {
          up.note = r.reason;
        }
        ctx.render();
        return;
      }
      if (seen.hasPriceBox && !boxHasIt && up.fills >= MAX_FILLS && !up.stuck && (up.status === 'waiting' || up.status === 'filled')) {
        // the form keeps another price after the last fill: say so, and stop filling
        up.stuck = true;
        up.boxShows = seen.priceBoxValue;
        ctx.render();
        return;
      }
      if (up.status === 'filled' && !seen.hasPriceBox && seen.prices.includes(want)) return finish(ctx, 'detected'); // saved: the listing page shows the new price
    } else if (up.kind === 'takeDown') {
      // a removed page does not show this car's name; a live page that says "isn't available" in its text still does
      const changed = (seen.sold && !up.baseline.sold) || (seen.unavailable && !seen.matchesName && !up.baseline.unavailable);
      if (changed) return finish(ctx, 'detected');
    }
  } finally {
    polling = false;
  }
}

// The diff without this car's items in the given lists; undefined when no
// diff is stored, so nothing is written.
function dropFromDiff(diff, lists, vin) {
  if (!diff || typeof diff !== 'object') return undefined;
  const next = { ...diff };
  for (const list of lists) if (Array.isArray(next[list])) next[list] = next[list].filter((x) => x.vin !== vin);
  return next;
}

async function finish(ctx, how) {
  stopPolling();
  // A To do item started while the writes below wait must not change which car they write: the run and the car's
  // fields are read here, before the first await.
  const run = starts;
  const { vin, origin, kind, basis, price: amount } = up;
  // The posted list, the item's flag in the pilot numbers and the diff are
  // changed from what is stored now, each under its key's lock
  // (src/storage.js): the popup and the worker write them too. A write that
  // fails (the quota) leaves the item open, with the reason shown, so "I
  // updated it" can be clicked again once there is room. The flag closes
  // before the item leaves the diff: a fix on the posted list with its flag
  // left open would be lost at the next sync (the sync function files no
  // item for an open flag the listing already shows, and mergeFlags drops
  // that flag, src/sync.js), so the item would be in neither the numbers nor
  // the manager view.
  const k = siteKeys(origin);
  const price = kind === 'price';
  try {
    // a post taken down is kept in the take-down record first
    // (src/takenDown.js; the daily cap counts it from the day's log, or from
    // this record for a post the log never had); this item came from the
    // scan (sold, gone or sale pending), so the website no longer listed the
    // car as ready
    if (!price) {
      const entry = ((await chrome.storage.local.get(k.posted))[k.posted] || {})[vin];
      if (entry && entry.mine !== false) await updateKey(k.takenDown, (log) => noteTakenDown(log, { vin, postedAt: entry.postedAt, stillListed: false, listedBefore: entry.listedBefore === true, name: entry.name }));
    }
    await updateKey(k.posted, (posted) => (price ? markPriceUpdated(posted || {}, vin, amount, undefined, basis) : markTakenDown(posted || {}, vin)));
    // pilot numbers: how long the item stayed open, and whether Lot Current
    // saw the change itself; a take-down closes the car's price item too, as
    // it leaves the diff with it (the popup's Taken down does the same), so
    // no price item stays open for a car that is down
    await updatePilot(origin, (p) => resolveFlag(p, vin, price ? 'price' : null, { how }));
    await updateKey(k.diff, (diff) => dropFromDiff(diff, price ? ['priceUpdates'] : ['takeDown', 'priceUpdates', 'needsALook'], vin));
  } catch (e) {
    // the error is written and drawn only while the panel still shows this car, and not once the item is done or its next
    // item is being looked up: an earlier finish saved the record, and a repeat finish writes the same values again, with later time stamps
    if (run === starts && !over()) {
      up.error = storageErrorText(e);
      ctx.render();
    }
    return;
  }
  // The record is written. The badge and the sync below are about it, so they go out whichever item the panel shows by
  // now; the panel itself is written only while it still shows this car.
  chrome.runtime.sendMessage({ type: 'updateBadge' }).catch(() => {});
  // signed in: the worker syncs the change, so the manager view and colleagues see it now (fire and forget; Settings shows how it went)
  if (accountsConfigured() && (await loadSession(chrome.storage.local))) chrome.runtime.sendMessage({ type: 'syncNow', origin }).catch(() => {});
  // closed, or another To do item started, meanwhile: the record is written and the view is left alone. So is the panel while
  // Open next To do item looks up the next one (finding), when it was clicked during these writes.
  if (run !== starts || !up.active || up.status === 'finding') return;
  stopPolling(); // a poll that started while the writes were under way stops here, with the item done
  // an error drawn while the account was read (a repeat finish's failed write, or a tab that failed to open) goes with done:
  // the record was saved before that read, so the done panel shows none
  up.error = '';
  up.status = 'done';
  up.hasNext = false; // an answer an earlier finish of this item drew is not kept: the question below asks again
  up.note = how === 'detected' ? (price ? `The listing now shows ${money(amount)}.` : 'The listing shows it as sold or removed.') : 'Marked done.';
  ctx.render();
  // whether another To do item follows: the done banner is drawn already, and the button comes with the answer
  const ask = ++finishes;
  const more = await hasNextItem(ctx);
  if (ask !== finishes || run !== starts || !up.active || up.status !== 'done') return; // a later finish asked again, or closed, or another item started, meanwhile
  up.hasNext = more;
  if (more) ctx.render();
}

// Whether a To do item follows the one just finished: ctx.nextItem answers with
// the next item's request (sidepanel.js nextUpkeepRequest), or with nothing. A
// failure counts as nothing, so the done banner shows without the button.
async function hasNextItem(ctx) {
  try {
    return Boolean(await ctx.nextItem?.());
  } catch (e) {
    return false;
  }
}

// Open next To do item: the next item the To do tab offers opens. The status
// becomes finding before anything is awaited, so the button is gone and a second
// click starts nothing. A request starts that item, which checks a price first
// as any item does; none (or a failure) brings the done banner back without
// the button.
async function openNextItem(ctx) {
  if (up.status !== 'done' || !up.hasNext) return; // the button is not drawn then
  up.status = 'finding';
  ctx.render();
  const run = starts;
  let req = null;
  try {
    req = (await ctx.nextItem?.()) || null;
  } catch (e) {
    req = null; // a failure reads as no next item
  }
  if (run !== starts || !up.active || up.status !== 'finding') return; // Close, or another item, meanwhile
  if (req) {
    await startUpkeep(req, ctx);
    return;
  }
  up.status = 'done';
  up.hasNext = false;
  ctx.render();
}

// Said while the tab is not on this car's listing.
export function offTargetNote(id, seen, namesakes = 0) {
  const done = up.kind === 'price' ? 'I updated it' : 'I took it down';
  if (id) return `This tab isn't showing the listing for ${up.name}. Open that listing and Lot Current continues.`;
  if (!up.listedPrice) return `No listing link or listed price was saved for ${up.name}, so Lot Current can't tell which listing is its own and fills in or ticks off nothing. Do it on Facebook, then click ${done}.`;
  if (namesakes !== 0 && seen && seen.matchesName && seen.matchesPrice && !seen.matchesVin) {
    const why = namesakes === null ? `Lot Current couldn't read your posted cars to check whether another one is also a ${up.name}` : `Another car you posted or took down has a name like ${up.name}`;
    // what the reader saw is the page's text so far: the VIN line sits near the end of the description, before the price note and the sign-off, and the page may cut it short
    return `${why}, so a listing counts as this car's only when its page shows this car's VIN, ${up.vin}, and Lot Current couldn't find it in this page's text. Open this car's own listing (its description carries the VIN near the end, before the price note and the sign-off; if the description is cut short with See more, click it); if Lot Current still doesn't continue, do it on Facebook, then click ${done}.`;
  }
  const looksFor = namesakes !== 0 ? `its full name, ${money(up.listedPrice)} and its VIN, ${up.vin}` : `its full name and ${money(up.listedPrice)}`;
  return `This tab isn't showing the listing for ${up.name}. Open its own listing page (Lot Current looks for ${looksFor}) and Lot Current continues; if it doesn't, click ${done} when you are done.`;
}

export function endUpkeep() {
  stopPolling();
  starts += 1; // a read or an opening still under way stops there
  up.active = false;
  up.status = 'idle';
  up.hasNext = false;
}

export function upkeepHtml() {
  const title = up.kind === 'price' ? `Update the price: ${esc(up.name)}` : `Take down: ${esc(up.name)}`;
  const error = up.error ? `<div class="banner bad">${esc(up.error)}</div>` : '';
  const note = up.note && up.status !== 'stopped' && up.status !== 'finding' ? `<p class="hint" id="upkeepNote">${esc(up.note)}</p>` : '';
  // Facebook's saved-car alerts are for a price that goes down, so the line is said only then
  const saversLine = up.listedPrice && up.price < up.listedPrice ? ' Facebook can let people who saved this car know about the new price; Lot Current doesn\'t.' : '';
  let body = '';
  if (up.status === 'checking') body = `<p id="priceChecking">Checking this car's price on the website first…</p>`;
  else if (up.status === 'stopped') body = `<div class="banner warn" id="upkeepStopped">${esc(up.note)}</div>`;
  else if (up.status === 'opening') body = '<p>Opening your listing…</p>';
  else if (up.status === 'open-failed') {
    // the link above is drawn only with a saved listing link; without one the listing is in Your listings, under its name
    const where = up.listingUrl ? 'with the link above' : `from Your listings on Marketplace (${esc(up.name)} is there)`;
    body = `<p class="hint" id="upkeepOpenFailed">${up.kind === 'price' ? `Open the listing yourself, ${where}, and change the price there by hand. Then click <b>I updated it</b>.` : `Open the listing yourself, ${where}, and click Mark as sold or Delete there. Then click <b>I took it down</b>.`}</p>`;
  }
  else if (up.status === 'gone') body = '<div class="banner warn">The listing tab was closed. Did you finish?</div>';
  else if (up.status === 'done') body = `<div class="banner good" id="upkeepDone">Done. ${esc(up.note)}</div>`;
  else if (up.status === 'finding') body = '<p class="hint" id="upkeepFinding">Finding the next To do item…</p>';
  else if (up.kind === 'price') {
    body = up.stuck
      ? `<div class="banner warn" id="priceStuck">The Price box shows "${esc(up.boxShows)}", not ${money(up.price)}. Lot Current has filled it ${MAX_FILLS} times and the form keeps showing that price, so it has stopped filling. Type ${money(up.price)} in the Price box yourself, then click <b>Update</b>.</div>`
      : up.status === 'filled'
      ? `<div class="banner good" id="priceFilled">New price ${money(up.price)} is in the Price box (it shows "${esc(up.filledShown)}"). Now click <b>Update</b> on Facebook. Lot Current will notice when the listing shows the new price.${saversLine}</div>`
      : `<div class="banner info" id="priceWaiting">On Facebook, click <b>Edit listing</b>. As soon as the Price box appears on this car's form, Lot Current fills in <b>${money(up.price)}</b>${up.listedPrice ? ` (was ${money(up.listedPrice)})` : ''}, the price the website shows now: Lot Current read the car on the website again just before opening the listing${up.scanPrice ? ` (the last scan had found ${money(up.scanPrice)})` : ''}. Then you click <b>Update</b>.</div>`;
  } else {
    body = up.why === 'not-pre-owned'
      ? `<div class="banner info" id="takeDownWaiting">On Facebook, click <b>Delete</b> on this listing: the website no longer lists the car as pre-owned, and it was not sold, so do not mark it sold. Lot Current will notice and mark it done.</div>`
      : `<div class="banner info" id="takeDownWaiting">On Facebook, click <b>Mark as sold</b> (or <b>Delete</b>) on this listing. Lot Current will notice and mark it done.</div>`;
  }
  // Open next To do item leads when another item follows, with Close plain beside it
  const next = up.status === 'done' && up.hasNext ? `<button type="button" class="primary" id="upkeepNext">Open next To do item</button>` : '';
  const close = `<button type="button" class="${next ? 'plain' : 'primary'}" id="upkeepClose">Close</button>`;
  const buttons = up.status === 'done' || up.status === 'stopped' || up.status === 'finding'
    ? `${next}${close}`
    : up.status === 'checking'
    ? `<button type="button" class="plain" id="upkeepCancel">Not now</button>`
    : `<button type="button" class="primary" id="upkeepDoneBtn">${up.kind === 'price' ? 'I updated it' : 'I took it down'}</button><button type="button" class="plain" id="upkeepCancel">Not now</button>`;
  return `<section class="car"><div class="name">${title}</div><div class="facts">${esc(up.vin)}${up.listingUrl ? ` · <a href="${esc(up.listingUrl)}" target="_blank" rel="noopener">listing</a>` : ''}</div></section>
    ${error}${body}${note}
    <div class="actions">${buttons}</div>
    <p class="hint">Lot Current fills in the price and reads the page; you click Edit, Update, Mark as sold or Delete. It never clicks those for you.</p>`;
}

export async function handleUpkeepClick(id, ctx) {
  if (!up.active) return false;
  switch (id) {
    case 'upkeepDoneBtn':
      if (up.status === 'checking' || up.status === 'stopped') return true; // no price read to record (the button is not drawn then)
      await finish(ctx, 'manual');
      return true;
    case 'upkeepCancel':
    case 'upkeepClose':
      endUpkeep();
      ctx.onClose();
      return true;
    case 'upkeepNext':
      await openNextItem(ctx);
      return true;
    default:
      return false;
  }
}
