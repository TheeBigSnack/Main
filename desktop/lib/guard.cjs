'use strict';
// The rules the Lot Current desktop window keeps, as plain functions so that
// test/desktop.test.js can check them in Node without starting Electron.
//
// The window shows the sandbox: the practice dealership, the sample
// Marketplace form and the extension's own pages, all served by the app itself
// from 127.0.0.1. Nothing in it should reach Facebook, a dealer's website or
// the account server, so every request that is not to the app's own address
// (or to an inline data:/blob: resource) is refused.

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

module.exports = { appOrigin, isAppUrl, isAllowedRequest, isAllowedPermission };
