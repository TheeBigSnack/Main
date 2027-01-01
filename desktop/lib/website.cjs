'use strict';
// The dealership's website: one hidden page, in a session of its own, that
// stands where the salesperson's browser tab stands for the extension. The
// extension's own readers run in it and nothing else does: a function is run
// only when its text is in the bundled readers (extension/adapters/,
// extension/src/scan.js). They read; they click nothing.
//
// It presents itself as what it is: no changed user agent, no waiting to look
// human, no way round a website that turns it away. A website that stops a
// visit to check who is there is shown to the person, who answers it or not;
// the app only waits (letPersonAnswer).

const fs = require('node:fs');
const path = require('node:path');
const guard = require('./guard.cjs');

const LOAD_MS = 45 * 1000;
const RUN_MS = 60 * 1000;
const FETCH_MS = 60 * 1000;
const SETTLE_MS = 8 * 1000; // a page that answers 403 while it checks a browser moves on by itself in a few seconds
const PERSON_MS = 3 * 60 * 1000;
const MAY_BE_A_CHECK = [401, 403, 429, 503];
const MAX_BYTES = 30 * 1024 * 1024;

const within = (ms, work, message) => {
  let timer;
  return Promise.race([work, new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(message)), ms); })]).finally(() => clearTimeout(timer));
};

// The text of every reader that may run in the page.
function readerSources(appFolder) {
  const adapters = path.join(appFolder, 'extension', 'adapters');
  const files = fs.readdirSync(adapters).filter((f) => f.endsWith('.js')).map((f) => path.join(adapters, f));
  files.push(path.join(appFolder, 'extension', 'src', 'scan.js'));
  return files.map((f) => fs.readFileSync(f, 'utf8'));
}
function isReader(source, sources) {
  const text = String(source || '');
  return /^(async\s+)?function\s+(probe\w*InPage|searchInPage)\s*\(/.test(text) && sources.some((s) => s.includes(text));
}

// Run in the page when the link is a home page: the address of the used
// inventory it links to, on the same website, or ''.
function findUsedPage() {
  const found = [];
  for (const a of document.querySelectorAll('a[href]')) {
    let u;
    try { u = new URL(a.href); } catch (e) { continue; }
    if (u.origin !== location.origin || u.pathname === '/' || !/used|pre-?owned/i.test(u.pathname)) continue;
    if (/special|financ|blog|sell|trade|certified|under|new/i.test(u.pathname)) continue;
    found.push(u.origin + u.pathname);
  }
  return found.sort((x, y) => x.length - y.length)[0] || '';
}

function whyItFailed(error) {
  const code = String((error && (error.code || error.message)) || error);
  if (/ERR_NAME_NOT_RESOLVED/.test(code)) return 'No website answers at that address. Check the link for a typo.';
  if (/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/.test(code)) return 'This computer is not connected to the internet.';
  if (/ERR_CONNECTION|ERR_TIMED_OUT|ERR_EMPTY_RESPONSE|ERR_ADDRESS_UNREACHABLE/.test(code)) return 'The website is not answering right now.';
  if (/ERR_CERT|ERR_SSL/.test(code)) return "The website's security certificate is not valid, so it was not opened.";
  if (/ERR_BLOCKED_BY_CLIENT/.test(code)) return 'That link leads somewhere Lot Current does not go.';
  return `The website could not be opened (${code.replace(/^Error:\s*/, '').slice(0, 120)}).`;
}

function whyTurnedAway(status) {
  if (status === 404) return "The website has no page at that link. Open your used inventory page and copy its link.";
  if (status === 401 || status === 403 || status === 429) return `The website turned Lot Current away (${status}). Some websites refuse apps like this one; ask whoever runs the website to allow it.`;
  return `The website answered with an error (${status}). Try again later.`;
}

/**
 * @param {object} deps  { BrowserWindow, session, appFolder, testSite }
 */
function createWebsite({ BrowserWindow, session, appFolder, testSite = false }) {
  const sources = readerSources(appFolder);
  const options = { testSite };
  let win = null;
  let current = ''; // the page's address once it opened
  let status = 0;
  let ses = null;

  function siteSession() {
    if (ses) return ses;
    ses = session.fromPartition('persist:website');
    ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', (event) => event.preventDefault());
    ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !guard.isAllowedWebsiteRequest(details.url, options) }));
    return ses;
  }

  function newWindow() {
    siteSession();
    win = new BrowserWindow({
      show: false,
      autoHideMenuBar: true,
      width: 1366,
      height: 900,
      webPreferences: { partition: 'persist:website', contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, backgroundThrottling: false },
    });
    const wc = win.webContents;
    wc.setAudioMuted(true);
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-prevent-unload', (event) => event.preventDefault());
    wc.on('did-navigate', (_event, _url, code) => { status = code; });
    win.on('closed', () => { win = null; });
  }

  async function load(url) {
    if (!win) newWindow();
    status = 0;
    const wc = win.webContents;
    let shown = false;
    const onDom = () => { shown = true; };
    wc.on('dom-ready', onDom);
    try {
      await within(LOAD_MS, wc.loadURL(url), 'slow');
    } catch (e) {
      // a page whose own script moved it on, or one still fetching its last pictures, is there to be read
      if (!(shown && (e.message === 'slow' || /ERR_ABORTED/.test(String(e.code || e.message))))) {
        throw new Error(e.message === 'slow' ? 'The website took too long to answer. Try again.' : whyItFailed(e));
      }
    } finally {
      if (win) wc.off('dom-ready', onDom);
    }
    if (MAY_BE_A_CHECK.includes(status)) await answered(SETTLE_MS);
    if (status >= 400) throw Object.assign(new Error(whyTurnedAway(status)), { person: MAY_BE_A_CHECK.includes(status) });
    current = wc.getURL();
  }

  // Waits for the page to move on to one that is not an error, or the time or the window to run out.
  async function answered(ms) {
    for (let waited = 0; waited < ms && win && !(status > 0 && status < 400); waited += 250) await new Promise((ok) => setTimeout(ok, 250));
    if (win && status > 0 && status < 400) await new Promise((ok) => setTimeout(ok, 1500)); // its own scripts
  }

  async function opened() {
    if (new URL(current).pathname === '/') {
      const used = await win.webContents.executeJavaScript(`(${findUsedPage})()`);
      if (used) await load(used);
    }
    return { ok: true, url: current, origin: new URL(current).origin };
  }
  const refused = (e) => ({ ok: false, error: String((e && e.message) || e), person: Boolean(e && e.person) });

  // The website stopped the visit: its page is shown, and the person deals with it. Nothing is clicked or filled in for them.
  async function letPersonAnswer() {
    if (!win) return { ok: false, error: 'No website is open.' };
    const was = status;
    win.show();
    await answered(PERSON_MS);
    const good = win && status > 0 && status < 400;
    if (win) win.hide();
    if (!good) return { ok: false, error: whyTurnedAway(was) };
    try {
      current = win.webContents.getURL();
      return await opened();
    } catch (e) {
      return refused(e);
    }
  }

  async function open(link) {
    const read = guard.readLink(link, options);
    if (!read.ok) return read;
    try {
      await load(read.url);
      return await opened();
    } catch (e) {
      return refused(e);
    }
  }

  async function run(source, args) {
    if (!isReader(source, sources)) throw new Error('Only the bundled readers run on the website.');
    if (!current) throw new Error('No website is open.');
    if (!win || win.webContents.isCrashed()) { // the page went away since: open it again
      if (win) win.destroy();
      win = null;
      await load(current);
    }
    const list = (Array.isArray(args) ? args : []).map((a) => (a === undefined ? 'undefined' : JSON.stringify(a))).join(',');
    return within(RUN_MS, win.webContents.executeJavaScript(`(${source})(${list})`), 'the website did not answer in time');
  }

  async function request(url, init = {}) {
    const method = String(init.method || 'GET').toUpperCase();
    if (!['GET', 'HEAD', 'POST'].includes(method)) return { ok: false, error: `${method} is not used on a website.` };
    if (!guard.isAllowedWebsiteRequest(url, options) || !/^https?:/.test(url)) return { ok: false, error: 'That address is not allowed.' };
    try {
      const work = async () => {
        const res = await siteSession().fetch(url, { method, headers: init.headers || {}, ...(method === 'POST' && init.body ? { body: init.body } : {}), credentials: init.credentials === 'omit' ? 'omit' : 'include' });
        if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('the answer is too large');
        const body = await res.arrayBuffer();
        if (body.byteLength > MAX_BYTES) throw new Error('the answer is too large');
        const type = res.headers.get('content-type');
        return { ok: true, status: res.status, url: res.url || url, headers: type ? { 'content-type': type } : {}, body };
      };
      return await within(FETCH_MS, work(), 'no answer in time');
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  function close() {
    if (win) win.destroy();
    win = null;
    current = '';
  }

  // Disconnect: what the website itself left on this computer goes too.
  async function forget() {
    close();
    await siteSession().clearStorageData();
    await siteSession().clearCache();
  }

  return { open, forget, letPersonAnswer, run, request, close, get url() { return current; } };
}

module.exports = { createWebsite, isReader, readerSources, whyItFailed, whyTurnedAway };
