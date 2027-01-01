// The application around the reused pages: the left menu, the switch between
// the inventory and the open page (the listing form or the practice website),
// and the small stylesheet that fits the inventory to its column.
//
// It works from the outside. A menu button presses the matching tab inside the
// inventory frame; the counts and the marked tab are read back from there. It
// never reaches into the listing form: a person clicks everything on it.

import { createLive } from './live.js';

const $ = (id) => document.getElementById(id);
const inventory = $('popupFrame');

const TITLES = { ready: 'Inventory', notReady: 'Inventory', otherStores: 'Inventory', review: 'Inventory', todo: 'To do', mine: 'My listings', pilot: 'Numbers', settings: 'Settings' };
const menuItemFor = (view) => (TITLES[view] === 'Inventory' ? 'ready' : view);
// Before the first scan the frame's To do view holds the start text ("click Scan website"); that is the empty Inventory screen here.
const scanned = () => !/^Scan /.test(inventory.contentDocument.getElementById('scan').textContent);

// The menu replaces the frame's title, Settings button and three of its tabs.
// The four that sort the lot (ready, not ready, other stores, needs a look)
// stay, as the filter row of the Inventory screen.
const FIT = `
  html, body { height: 100%; }
  body { width: 100%; max-height: none; font-size: 14px; }
  .brand .title, .brand .site, #settingsBtn { display: none; }
  .top { padding: 10px 16px; }
  .panel { padding: 12px 16px 20px; }
  .tabs { padding: 4px 12px 0; }
  .tabs [data-view="todo"], .tabs [data-view="mine"], .tabs [data-view="pilot"] { display: none; }
  body:not([data-screen="Inventory"]) .tabs { display: none; }
`;

let view = 'todo';
let observer = null;

// ---------- the two screens ----------

const tabs = () => [...document.querySelectorAll('#tabstrip [data-tab]')];
const frameOf = (tab) => document.querySelector(`iframe[data-tab-id="${tab.dataset.tab}"]`);
// The dealership's website, not a listing page: the practice one, or the first tab, which stands for the connected one.
function isPractice(tab) {
  if (tab.dataset.tab === '1') return true;
  try { return /\/site(-standard)?\//.test(frameOf(tab).contentWindow.location.pathname); } catch (e) { return false; }
}
const activeTab = () => tabs().find((t) => t.classList.contains('active'));

function show(screen) {
  if (screen === 'ready') { $('menuViews').querySelector('[data-go="ready"]').click(); return; }
  document.body.dataset.screen = screen;
  draw();
}
const live = createLive({ show });

function draw() {
  const onPage = document.body.dataset.screen === 'page';
  const onEngine = document.body.dataset.screen === 'engine';
  const active = activeTab();
  const website = Boolean(active && isPractice(active));
  const heading = onEngine ? 'Website' : onPage ? (website ? 'Practice website' : 'Practice listing form') : TITLES[view];
  $('screenTitle').textContent = heading;
  $('screenSub').textContent = onEngine ? (live.connected ? siteName() : 'The one your cars come from.') : onPage && !website ? 'Check it, then click the button yourself.' : siteName();
  for (const b of document.querySelectorAll('[data-go]')) mark(b, !onPage && !onEngine && b.dataset.go === menuItemFor(view));
  mark($('goEngine'), onEngine);
  mark($('goWebsite'), onPage && website);
  mark($('goListing'), onPage && !website);
  $('goListing').disabled = !tabs().some((t) => !isPractice(t));
}

function mark(button, on) {
  if (on) button.setAttribute('aria-current', 'page');
  else button.removeAttribute('aria-current');
}

// The name the scan read from the website; before a scan the frame only has the server's address, which means nothing to a person.
function siteName() {
  const name = inventory.contentDocument?.getElementById('site')?.textContent || '';
  if (live.connected) return live.name;
  const known = /[a-z]/i.test(name) && !/^https?:|^localhost\b|^Open your/.test(name);
  return known ? name : $('siteChoice').selectedOptions[0].textContent.replace(/ \(.*/, '');
}

function openTab(wanted) {
  const tab = tabs().filter(wanted).pop();
  if (!tab) return;
  tab.click();
  show('page');
}

$('goEngine').addEventListener('click', () => { live.draw(); show('engine'); });
$('goWebsite').addEventListener('click', () => openTab(isPractice));
$('goListing').addEventListener('click', () => openTab((t) => !isPractice(t)));
$('lotSyncButton').addEventListener('click', () => show('inventory'));

// A listing form opening takes the main space; the last one closing gives it back.
let shownTab = '';
new MutationObserver(() => {
  const active = activeTab();
  const id = active ? active.dataset.tab : '';
  if (id !== shownTab) {
    shownTab = id;
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (Number(id) > 1) document.body.dataset.screen = 'page';
    else if (tabs().length === 1 && document.body.dataset.screen === 'page') document.body.dataset.screen = 'inventory';
  }
  draw();
}).observe($('tabstrip'), { childList: true });

// ---------- the menu and the inventory frame ----------

$('menuViews').addEventListener('click', (ev) => {
  const go = ev.target.closest('[data-go]')?.dataset.go;
  const doc = inventory.contentDocument;
  if (!go || !document.body.dataset.wired) return;
  if (go === 'settings') {
    if (view !== 'settings') doc.getElementById('settingsBtn').click(); // the button toggles
  } else {
    doc.querySelector(`button[data-view="${go === 'ready' && !scanned() ? 'todo' : go}"]`)?.click();
  }
  show('inventory');
});

function readFrame() {
  const doc = inventory.contentDocument;
  const settings = doc.getElementById('settingsBtn').getAttribute('aria-pressed') === 'true';
  view = settings ? 'settings' : doc.querySelector('.tabs [aria-selected="true"]')?.dataset.view || view;
  if (view === 'todo' && !scanned()) view = 'ready';
  doc.body.dataset.screen = scanned() ? TITLES[view] : 'start';
  for (const n of document.querySelectorAll('[data-count]')) {
    const count = doc.querySelector(`.tabs [data-view="${n.dataset.count}"] .count`);
    n.textContent = count ? count.textContent : '';
    n.classList.toggle('hot', Boolean(count && count.classList.contains('hot')));
  }
  draw();
}

// Links in the reused pages open a new browser tab. Here a page of the
// practice set opens in the main space; anything else is on the internet,
// which this version never reaches, so it says so.
function openLinks(frame) {
  frame.contentDocument.addEventListener('click', (ev) => {
    const link = ev.target.closest('a[target="_blank"]');
    if (!link) return;
    ev.preventDefault();
    const local = new URL(link.href).origin === location.origin;
    $('linkNote').hidden = true;
    if (!local && live.connected) {
      // a car's page opens in the person's own browser; the app opens no other website
      live.openLink(link.href).then((opened) => {
        $('linkNote').hidden = opened;
        $('linkNote').textContent = "That page is not on your dealership's website, so it was not opened.";
      });
    } else if (local) {
      frame.contentWindow.chrome.tabs.create({ url: link.href });
      show('page');
    } else {
      $('linkNote').hidden = false;
      $('linkNote').textContent = 'That page is on the internet. This practice version works offline, so it was not opened.';
    }
  });
}

function wire() {
  const doc = inventory.contentDocument;
  const style = doc.createElement('style');
  style.textContent = FIT;
  doc.head.appendChild(style);
  if (observer) observer.disconnect();
  observer = new MutationObserver(readFrame);
  observer.observe(doc.getElementById('tabs'), { childList: true });
  observer.observe(doc.getElementById('settingsBtn'), { attributes: true, attributeFilter: ['aria-pressed'] });
  observer.observe(doc.getElementById('site'), { childList: true });
  openLinks(inventory);
  openLinks($('panelFrame'));
  $('linkNote').hidden = true;
  document.body.dataset.wired = 'true';
  if (document.body.dataset.screen === 'page') document.body.dataset.screen = 'inventory';
  readFrame();
}

// demo.js sets data-ready once its frames are loaded, and empties it while Reset reloads them.
function onReady() {
  if (document.body.dataset.ready) wire();
  else delete document.body.dataset.wired;
}
const wired = new Promise((ok) => {
  const seen = new MutationObserver(() => { if (document.body.dataset.wired) { seen.disconnect(); ok(); } });
  seen.observe(document.body, { attributes: true, attributeFilter: ['data-wired'] });
});
wired.then(() => live.resume()).catch((e) => console.error(e));
new MutationObserver(onReady).observe(document.body, { attributes: true, attributeFilter: ['data-ready'] });
onReady();

// ---------- Practice controls: a menu that closes like one ----------

const practice = $('practice');
const closePractice = () => { practice.open = false; };
practice.querySelector('.sheet').addEventListener('click', (ev) => { if (ev.target.closest('button')) closePractice(); });
$('siteChoice').addEventListener('change', closePractice);
document.addEventListener('pointerdown', (ev) => { if (!practice.contains(ev.target)) closePractice(); });
window.addEventListener('blur', closePractice); // a click inside a frame
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || !practice.open) return;
  closePractice();
  practice.querySelector('summary').focus();
});
