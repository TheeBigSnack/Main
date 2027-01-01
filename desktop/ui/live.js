// The Website screen: the link that starts the app on a real dealership.
//
// A person pastes the link and presses Start it up. The app opens that
// website in a hidden page (desktop/lib/website.cjs), the extension's readers
// are tried on it, and the inventory frame's own Scan button does the first
// scan, all while the key turns. From then on the extension's own 3-hour alarm rescans it, for as long
// as the app is open; a check that came due while it was closed runs at the
// next start. Everything is saved on this computer, and a later start shows the
// saved lot at once and opens the website behind it.

import { ADAPTERS, adapterById, unsupportedSiteMessage } from '../extension/adapters/index.js';
import { probeSiteInPage } from '../extension/src/scan.js';
import { siteKeys, SITES_KEY } from '../extension/src/storageKeys.js';
import { RESCAN_ALARM, RESCAN_PERIOD_MINUTES, latestOf, originsFor } from '../extension/src/rescanSchedule.js';
import { createIgnition } from './ignition.js';

const $ = (id) => document.getElementById(id);
const PERIOD_MS = RESCAN_PERIOD_MINUTES * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000; // one more try after a check that failed: a laptop often wakes before its Wi-Fi does
// The website refused, or Lot Current has no permission or settings for it: asking again soon changes nothing.
const NO_SOONER = /\b(401|403|429)\b|permission|no settings/i;
const SESSION = 'lotSyncSandbox.'; // the practice listings' keys (demo/marketplace/marketplace.js)
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function createLive({ show }) {
  const app = window.lotCurrentDesktop || null;
  const engine = createIgnition($('scene'));
  let site = null; // { url, origin, name } while a website is connected
  let busy = false;
  let saveTimer = null;
  // Opening the website: a promise of { ok, error?, person? }. The readers wait for it; the screen doesn't.
  let opening = null;
  let triedAt = 0;
  let offline = ''; // why the website did not open, while the saved lot is shown

  const hub = () => window.__lotSyncHub;
  const stored = (key) => hub().storageGet('local', key)[key];
  const entry = () => (site && (stored(SITES_KEY) || {})[site.origin]) || null;

  function say(text, bad = false) {
    $('engineState').textContent = text;
    $('engineState').classList.toggle('bad', bad);
  }

  // ---------- saving ----------

  function sessionItems() {
    const out = {};
    try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(SESSION)) out[key] = sessionStorage.getItem(key); } catch (e) { /* none */ }
    return out;
  }
  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!site || busy) return; // a first scan that fails leaves nothing behind, and nothing half-read replaces what is saved
    const storage = { local: hub().storageGet('local', null), sync: hub().storageGet('sync', null) };
    delete storage.local.devOverrides; // the practice form's address, new at every start
    app.save({ version: 1, url: site.url, appOrigin: location.origin, storage, session: sessionItems() }).catch((e) => console.error(e));
  }
  const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(saveNow, 400); };
  window.addEventListener('pagehide', saveNow);

  // ---------- connecting ----------

  // The readers, tried as a scan tries them. A page that fills itself in after loading gets a few seconds.
  async function findReader() {
    const page = await app.run(probeSiteInPage.toString(), []);
    for (let i = 0; i < 12; i += 1) {
      for (const adapter of ADAPTERS) {
        const service = await app.run(adapter.probeInPage.toString(), []);
        if (service) return { adapter, service, page };
      }
      await wait(1000);
    }
    throw new Error(unsupportedSiteMessage());
  }

  async function openSite(link, { person = false } = {}) {
    triedAt = Date.now();
    let opened = await app.open(link);
    if (!opened.ok && opened.person && person) {
      say("The website wants to check who's visiting. Its page is open in another window: answer what it asks, or close that window if it says you're blocked.");
      opened = await app.letPersonAnswer();
    }
    if (opened.ok && site && opened.origin !== site.origin) {
      opened = { ok: false, moved: true, error: `The website now sends visitors to ${new URL(opened.url).host}. Disconnect it here, then connect the new address.` };
    }
    offline = opened.ok ? '' : opened.error;
    return opened;
  }

  // Shows a website in the application's pages, with what is saved for it.
  async function use(adapter, service, saved) {
    await window.__lotSyncSandbox.use({
      label: site.name,
      url: site.url,
      origin: site.origin,
      remote: {
        run: async (source, args) => {
          const opened = await opening;
          if (!opened.ok) throw new Error(opened.error);
          return app.run(source, args);
        },
        fetch: (url, init) => app.fetch(url, init),
        saved,
        changed: saveSoon,
        notify: (o) => app.notify(o.title, o.message),
      },
    });
    document.body.dataset.live = 'true';
    $('banner').textContent = `Real inventory from ${site.name}. The listing form is a practice copy: nothing is posted to Facebook.`;
    // Giving the link is the permission to read that website; a car's photo servers are still asked for in the post panel.
    hub().permissionsRequest({ origins: originsFor({ origin: site.origin, adapter: adapter.PLATFORM.id }, adapter.origins(service)) });
  }

  async function connect(link, name, role) {
    opening = openSite(link, { person: true });
    const opened = await opening;
    if (!opened.ok) throw new Error(opened.error);
    const { adapter, service, page } = await findReader();
    site = { url: opened.url, origin: opened.origin, name: (page && page.name) || new URL(opened.url).host.replace(/^www\./, '') };
    await use(adapter, service, fresh(site.origin, name, role));
  }

  // What the extension's storage starts from on a new website. The posting rules are not ticked here: the post panel shows them before the first post.
  function fresh(origin, name, title) {
    return {
      storage: {
        local: {
          [siteKeys(origin).settings]: { salesperson: { name, title }, autoRescan: true, notify: true },
          [siteKeys(origin).wizardDone]: { skipped: true, at: new Date().toISOString() },
        },
      },
      session: {},
    };
  }

  // The inventory frame's own Scan button, and what came of it.
  async function scan() {
    const before = (stored(siteKeys(site.origin).snapshot) || {}).takenAt || null;
    const doc = $('popupFrame').contentDocument;
    const button = doc.getElementById('scan');
    button.click();
    await wait(200);
    while (button.disabled) await wait(200);
    await wait(200);
    const after = (stored(siteKeys(site.origin).snapshot) || {}).takenAt || null;
    if (!after || after === before) {
      const why = doc.getElementById('status').textContent.trim();
      if (!after || why) throw new Error(why || 'The website could not be read. Try again.');
    }
  }

  async function start(ev) {
    ev.preventDefault();
    if (busy) return;
    const name = $('yourName').value.trim();
    const role = $('yourRole').value.trim();
    if (!app) { say('Connecting a website works in the installed app.', true); return; }
    if (!$('siteLink').value.trim()) { say("Paste the link to your dealership's used inventory page.", true); $('siteLink').focus(); return; }
    if (!name || !role) { say('Add your name and role: every description is signed with them.', true); $(name ? 'yourRole' : 'yourName').focus(); return; }
    const link = $('siteLink').value;
    setBusy(true);
    say('Starting up…');
    // the website is opened and read while the key turns; the starter cranks for as long as that takes
    const work = connect(link, name, role).then(() => {
      say(`Connected to ${site.name}. Reading the cars…`);
      return scan();
    });
    work.catch(() => {}); // awaited below, once the key is turned
    await engine.turnKey();
    try {
      await work;
      await engine.catches();
      realign();
      setBusy(false);
      saveNow();
    } catch (e) {
      await stop({ keepLink: true });
      await engine.stalls();
      say(String((e && e.message) || e), true);
    } finally {
      setBusy(false);
      draw();
    }
  }

  // Back to the practice dealership, with nothing kept.
  async function stop({ keepLink = false, signOut = false } = {}) {
    const was = site;
    site = null;
    clearTimeout(saveTimer);
    saveTimer = null;
    await app.forget({ signOut });
    offline = '';
    delete document.body.dataset.live;
    $('banner').textContent = PRACTICE_BANNER;
    if (was) await window.__lotSyncSandbox.use('service');
    if (!keepLink) $('siteLink').value = '';
  }
  const PRACTICE_BANNER = $('banner').textContent;

  // ---------- the 3-hour check ----------

  // The next check is three hours after the last one, whoever asked for it.
  function realign() {
    const info = entry();
    const last = info && latestOf(info.lastAttempt, info.lastScan);
    const alarm = hub().alarms.get(RESCAN_ALARM);
    if (last && alarm) hub().alarms.set(RESCAN_ALARM, { ...alarm, scheduledTime: Date.parse(last) + PERIOD_MS });
  }

  // A failed check is tried once more after ten minutes; if that fails too, the next one is three hours on.
  let retriedAt = 0;
  function retryTime() {
    const info = entry();
    if (!info || !info.auto || !info.lastError || !info.lastAttempt || NO_SOONER.test(info.lastError)) return null;
    const failedAt = Date.parse(info.lastAttempt);
    return failedAt - retriedAt < RETRY_MS * 3 ? null : failedAt + RETRY_MS;
  }

  let refused = false;
  async function reopen(options) {
    opening = openSite(site.url, options);
    const opened = await opening;
    refused = Boolean(opened.person || opened.moved);
    draw();
    return opened;
  }

  let checkedAt = null;
  function tick() {
    if (!site || busy) return;
    const info = entry();
    const last = info && latestOf(info.lastAttempt, info.lastScan);
    if (last !== checkedAt) { checkedAt = last; realign(); }
    // a website that did not open is tried again every ten minutes, unless it turned the app away
    if (offline && !refused && Date.now() - triedAt >= RETRY_MS) reopen();
    const again = retryTime();
    const alarm = hub().alarms.get(RESCAN_ALARM);
    if (again && Date.now() >= again && !(alarm && alarm.scheduledTime <= Date.now())) {
      retriedAt = Date.now();
      hub().sendMessage(null, { type: 'rescanNow', origin: site.origin, reason: 'alarm' });
    } else {
      hub().fireDueAlarms();
    }
    draw();
  }
  setInterval(tick, 5000);

  // ---------- drawing ----------

  function setBusy(on) {
    busy = on;
    for (const el of $('linkForm').elements) el.disabled = on;
    for (const id of ['checkNow', 'changeSite']) $(id).disabled = on;
  }

  const clock = (iso) => {
    const d = new Date(iso);
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? `Today, ${time}` : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
  };
  function until(ms) {
    const min = Math.max(0, Math.round(ms / 60000));
    if (min < 1) return 'any moment now';
    return min < 60 ? `in ${min} min` : `in ${Math.floor(min / 60)} h ${min % 60} min`;
  }

  function draw() {
    const snapshot = site && !busy ? stored(siteKeys(site.origin).snapshot) : null;
    $('linkForm').hidden = Boolean(snapshot);
    $('running').hidden = !snapshot;
    $('lamp').hidden = !snapshot;
    if (!snapshot) { $('offNote').hidden = true; return; }
    const info = entry() || {};
    const cars = Object.values(snapshot.vehicles || {});
    const failed = info.lastError || '';
    engine.gauges({ cars: cars.length, ready: Number($('menuViews').querySelector('[data-count="ready"]').textContent) || 0, auto: Boolean(info.auto) });
    // a read that stopped before the end of the list says so here too, not only under To do
    const part = snapshot.complete === false;
    const partWhy = part ? ((stored(siteKeys(site.origin).diff) || {}).warnings || [])[0] || 'The website did not give the whole list.' : '';
    say(offline ? "Your website didn't open. This is your lot from the last check." : failed ? 'Running, but the last check failed.' : part ? 'Running, but only part of your lot loaded.' : "It's running. Your lot is loaded.");
    engine.light('lampLink', !offline);
    $('lamp').classList.toggle('bad', Boolean(offline || failed || part));
    $('runSite').textContent = site.name;
    $('runLast').textContent = clock(latestOf(info.lastScan, snapshot.takenAt));
    const alarm = hub().alarms.get(RESCAN_ALARM);
    $('runNext').textContent = !info.auto ? 'Off (turn it on in Settings)' : alarm ? until((retryTime() || alarm.scheduledTime) - Date.now()) : '';
    $('offNote').hidden = !offline;
    $('offNote').textContent = offline ? `Your website didn't open, so this is your lot from the last check (${$('runLast').textContent}). See Website.` : '';
    $('runNote').hidden = !(offline || failed || part);
    $('runNote').textContent = offline ? `${offline} ${refused ? 'Press Check the website now to try again.' : 'It tries again by itself in a few minutes, or press Check the website now.'}` : failed ? `${failed} It tries again at the next check.` : partWhy;
  }

  // ---------- the buttons ----------

  $('linkForm').addEventListener('submit', start);
  $('usePractice').addEventListener('click', () => show('inventory'));
  $('seeInventory').addEventListener('click', () => show('ready'));
  $('changeSite').addEventListener('click', () => { $('confirmOff').hidden = false; $('offNo').focus(); });
  $('offNo').addEventListener('click', () => { $('confirmOff').hidden = true; });
  $('offYes').addEventListener('click', async () => {
    $('confirmOff').hidden = true;
    setBusy(true);
    await stop({ signOut: true });
    engine.set('off');
    setBusy(false);
    draw();
    say('Paste your link, then turn the key.');
  });
  $('checkNow').addEventListener('click', async () => {
    setBusy(true);
    $('checkNow').textContent = 'Checking…';
    let failed = '';
    try {
      if (offline) {
        const opened = await reopen({ person: true });
        if (!opened.ok) throw new Error(opened.error);
      }
      await scan();
    } catch (e) { failed = String((e && e.message) || e); }
    $('checkNow').textContent = 'Check the website now';
    setBusy(false);
    realign();
    saveNow();
    draw();
    show('engine');
    if (failed && !offline) { $('runNote').hidden = false; $('runNote').textContent = failed; }
  });

  // ---------- at the start ----------

  // A website connected before: its saved lot is shown at once, and the website
  // opens behind it. A post re-reads its car first, so an old list is never
  // what a listing is filled from. The practice listings' addresses carry this
  // start's address.
  async function resume() {
    if (!app) return;
    const text = await app.saved();
    if (!text || !text.url) return;
    const saved = text.appOrigin ? JSON.parse(JSON.stringify(text).replaceAll(text.appOrigin, location.origin)) : text;
    $('siteLink').value = saved.url;
    const origin = new URL(saved.url).origin;
    const info = ((((saved.storage || {}).local || {})[SITES_KEY]) || {})[origin];
    const adapter = info && adapterById(info.adapter);
    if (!adapter || !info.service) return; // nothing was ever read from it: the link is there to start again
    setBusy(true);
    site = { url: saved.url, origin, name: info.name || new URL(saved.url).host.replace(/^www\./, '') };
    const opened = reopen();
    await use(adapter, info.service, { storage: saved.storage, session: saved.session });
    engine.set('on');
    setBusy(false);
    realign();
    draw();
    show('ready');
    await opened;
    tick(); // a check that came due while the app was closed
  }

  say('Paste your link, then turn the key.');
  return {
    resume,
    draw,
    get connected() { return Boolean(site); },
    get name() { return site ? site.name : ''; },
    get busy() { return busy; },
    openLink: (url) => (app && site ? app.openLink(url) : Promise.resolve(false)),
  };
}
