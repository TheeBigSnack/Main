'use strict';
// The rules the Lot Current desktop window keeps, as plain functions so that
// test/desktop.test.js can check them in Node without starting Electron.
//
// Two sessions, two sets of rules:
//   the window     the application, the practice dealership and the practice
//                  listing form, all served by the app itself from 127.0.0.1.
//                  It requests nothing else, except, once a dealership website
//                  is connected, that website's photos to show them.
//   the website    a hidden page with the dealership's own used inventory,
//                  opened from the link a person typed (website.cjs), and the
//                  requests made for it. Never Facebook or another of Meta's
//                  servers, not even the ones a dealer's page itself calls,
//                  and never an address on this computer or its network.

// The app's own address: the loopback server the shell starts on a free port.
function appOrigin(port) {
  return `http://127.0.0.1:${port}`;
}

function parse(url) {
  try {
    return new URL(String(url));
  } catch (e) {
    return null;
  }
}

// May the window load this address? Only the app itself and about:blank.
function isAppUrl(url, origin) {
  const u = parse(url);
  if (!u) return false;
  if (u.protocol === 'about:' && u.pathname === 'blank') return true;
  return u.origin === origin;
}

// May the app make this request? The app's own server, and the inline data:
// and blob: resources its pages create. Every other address is refused.
function isAllowedRequest(url, origin) {
  const u = parse(url);
  if (!u) return false;
  if (u.protocol === 'data:' || u.protocol === 'blob:') return true;
  return u.origin === origin;
}

// The one permission the window grants: putting text on the clipboard, for the
// Copy buttons. Reading the clipboard, the camera, the microphone, location,
// notifications and the rest are refused.
function isAllowedPermission(permission) {
  return permission === 'clipboard-sanitized-write';
}

const META = /(^|\.)(facebook\.com|facebook\.net|fb\.com|fbcdn\.net|fbsbx\.com|messenger\.com|instagram\.com|cdninstagram\.com|meta\.com|whatsapp\.com|whatsapp\.net)$/i;
const isMetaHost = (host) => META.test(String(host || '').replace(/\.$/, ''));

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i;
// An address on this computer or its own network, by name or number: never a dealership.
function isPrivateHost(host) {
  const h = String(host || '').toLowerCase();
  if (LOOPBACK.test(h) || h === '0.0.0.0' || h.startsWith('[') || !h.includes('.') || /\.(local|internal|lan|home|localhost)$/.test(h)) return true;
  return /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]+$/.test(h);
}

// Any address the website's session may request. `testSite` is true only
// under the tests' own switch (LOT_CURRENT_TEST_SITE), whose mock dealerships
// run on this computer.
function isAllowedWebsiteRequest(url, { testSite = false } = {}) {
  const u = parse(url);
  if (!u) return false;
  if (u.protocol === 'data:' || u.protocol === 'blob:') return true;
  if (isMetaHost(u.hostname)) return false;
  if (testSite && LOOPBACK.test(u.hostname)) return true;
  return (u.protocol === 'https:' || u.protocol === 'wss:') && !isPrivateHost(u.hostname);
}

// A photo of the connected website, shown in the window.
function isAllowedPhoto(url, resourceType, options) {
  return resourceType === 'image' && isAllowedWebsiteRequest(url, options);
}

// The link a person typed or pasted, as an https address, or what is wrong with it.
function readLink(text, { testSite = false } = {}) {
  const typed = String(text || '').trim();
  if (!typed) return { ok: false, error: "Paste the link to your dealership's used inventory page." };
  const u = parse(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  if (!u || /\s/.test(typed) || !/^https?:$/.test(u.protocol)) return { ok: false, error: "That doesn't look like a website link. It should start with https://" };
  if (isMetaHost(u.hostname)) return { ok: false, error: "That's a Facebook link. Use your dealership's own website." };
  const local = testSite && LOOPBACK.test(u.hostname);
  if (!local && isPrivateHost(u.hostname)) return { ok: false, error: "That doesn't look like a dealership website." };
  if (!local) u.protocol = 'https:';
  u.username = '';
  u.password = '';
  u.hash = '';
  return { ok: true, url: u.href };
}

module.exports = { appOrigin, isAppUrl, isAllowedRequest, isAllowedPermission, isMetaHost, isPrivateHost, isAllowedWebsiteRequest, isAllowedPhoto, readLink };
