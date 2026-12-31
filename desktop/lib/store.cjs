'use strict';
// What the app remembers between starts, in one JSON file in the person's own
// application folder: the website link, Lot Current's lists for it (settings,
// the last scan, posted cars) and the practice listings. The practice
// dealership is never saved. Written to a second file first, so a crash
// halfway leaves the last good copy.

const fs = require('node:fs');
const path = require('node:path');

function createStore(folder) {
  const file = path.join(folder, 'lot-current.json');
  return {
    file,
    read() {
      try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        return data && typeof data === 'object' && typeof data.url === 'string' ? data : null;
      } catch (e) {
        return null; // none yet, or not readable: the app asks for the link again
      }
    },
    write(data) {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(file + '.new', JSON.stringify(data));
      fs.renameSync(file + '.new', file);
    },
    clear() {
      fs.rmSync(file, { force: true });
    },
  };
}

module.exports = { createStore };
