# Making Lot Current a standalone Windows application

**Status, later the same evening:** steps 1 to 6 are done and step 7 runs in CI on Windows (the `desktop` job). HANDOFF.md section 0 has the current state; the rest of this file is the plan as it was written.

Written 2026-12-30 (evening, New York time) when Brandon stopped the build and asked for these instructions. It assumes you know nothing about the earlier work. Follow the steps in order.

## 1. The goal

Brandon's words: "build it into an actual interfacing app, rather than a web extension", and "a self contained program". He also said not to worry about Base44, so do not use it.

Finished means all of these:

- One Windows .exe. A person double-clicks it and Lot Current opens in its own window.
- It needs no Chrome, no extension, no Node, no terminal and no separate server.
- It looks like an application: navigation, an inventory list, a post panel and the listing form. No pretend browser, address bar, toolbar icon or popup.
- The practice dealership and practice listing form are inside it, so Brandon can record a two-minute demo.
- The Chrome extension still works and is not deleted.

## 2. Where it stands

- Repository: https://github.com/TheeBigSnack/Main. Branch: `claude/project-thread-uym4cz`, made from the default branch `claude/fervent-fermi-exkhz9` at `6ad38d1`.
- Last code commit: `2a7ad8a`. The commit after it adds this file. No pull request is open and nothing is merged.

**Works, checked on Linux with a virtual display:**

- `desktop/main.cjs` opens an Electron window titled Lot Current and serves the bundled practice site itself.
- The window refuses every request outside the app. `desktop/lib/guard.cjs` holds the rule.
- The whole practice walk (`demo/drive.mjs`) passes inside the window: scan, post, the person's Publish, day 2, price update, sold car.
- electron-builder made a 110 MB portable .exe on Linux. It was labelled 0.6.0; the version was then corrected to 0.5.0 and the file was not rebuilt. It is not in git and was not kept, so build it again.

**Half done:**

- The interface. The window still shows the test-drive page: a pretend browser with a popup and side panel. This is the main work left (step 4).
- `npm test` gives 2158 tests, 2155 pass and 3 fail. Step 2 fixes them.
- The .exe has the default Electron icon.

**Not tested:** the .exe has never been opened on Windows. Nor has the window at smaller screen sizes or with Windows display scaling.

**Limits of this version, to say plainly to Brandon:** it runs on the practice dealership only, it cannot read a real dealer website, and it forgets everything when closed. Section 6 covers those.

## 3. Rules that never change

- A person publishes every post. The software never clicks Publish, Update, Delete or Mark as sold.
- No detection evasion. Never touch a real Facebook account. Use the practice form only; showing the real Facebook inside the app is Brandon's decision, so ask first.
- Facts and prices come only from the dealer's website. The dealership is always named.
- No claim of any Meta or Facebook affiliation or approval.
- No real dealer's name, town or fee in shipped code. No secrets in git.
- Ask Brandon before spending money (including a code-signing certificate), adding a paid service, widening permissions, or anything outward-facing. Leave the production Supabase project alone.
- Before any merge, a separate reviewer of the kind the project instructions name must read the diff, rerun the tests and check these rules. Merge only when Brandon asks.

## 4. The steps

### Step 1. Get the code running

You need Git and Node 22 or newer. Run:

```
git clone https://github.com/TheeBigSnack/Main
cd Main
git checkout claude/project-thread-uym4cz
npm ci
cd desktop
npm ci
cd ..
```

Then open the window:

```
npm --prefix desktop run bundle
npm --prefix desktop start
```

Expected: a window titled Lot Current showing the sample dealership.

- If it says Electron failed to install, run `node desktop/node_modules/electron/install.js`, then try again. This was needed once here.
- On Linux as root, start it with `cd desktop && xvfb-run -a npx electron --no-sandbox .` instead.

### Step 2. Make the unit tests pass

Run `npm test`. Expected now: 3 failures. Fix them:

1. "nothing people can see still says the old name": `desktop/scripts/check.mjs` sets the variable `LOTSYNC_DESKTOP`. Rename it to `LOT_CURRENT_DESKTOP` there and in `demo/drive.mjs` (its comment and the `process.env` line).
2. "README's unit-test count": change 2152 on line 109 of `README.md` to the number `npm test` reports, and do the same in section F of START HERE in `HANDOFF.md`. Repeat this whenever you add a test.
3. The release test fails only because of the first two.

Also in `test/desktop.test.js`, replace the real dealer's address (used twice) with `https://www.example.com/used-vehicles/`, and the made-up Supabase address with `https://example.supabase.co/`.

Expected: 0 failures. If another test fails, read its message; most of them say what to change.

### Step 3. Understand what you are reusing

Do not rewrite the posting logic. It holds the pre-owned check, the price check, the daily cap and the description checks.

| File | What it gives the app |
|---|---|
| `extension/popup.html` and `popup.js` | The inventory: scan, To do, Ready to post, My listings, Numbers, Settings |
| `extension/sidepanel.html` and `sidepanel.js` | The post panel: re-check, photos, description, fill the form, record the post, price updates |
| `extension/background.js` | Background rescans and photo downloads |
| `demo/chrome-shim.js` | Stands in for the Chrome features those files call |
| `demo/demo.js` | Loads those pages into frames and runs the practice website, day 2 and Reset |
| `demo/site/`, `demo/site-standard/`, `demo/marketplace/` | The practice dealerships and listing form |
| `demo/serve.mjs` | The small server the app runs inside itself |

The plan is a new page that arranges these parts as an application. `demo/demo.js` finds everything by element id, so a new page with the same ids works without changing it.

### Step 4. Build the interface

This design has not been tried yet. Build it in this order and look at the window after each part.

**4a. Add the page.** Create `desktop/ui/app.html`, `desktop/ui/app.css` and `desktop/ui/app.js`.

- In `app.html`, include every element id that `demo/index.html` has, because `demo/demo.js` uses them. Load the same four scripts in the same order, then `app.js` as a module. Use `app.css` instead of `demo.css`.
- Change `desktop/scripts/bundle.mjs` to copy those three files into `build/app/demo/` after the two folders. They must sit there because `demo.js` works out its paths from the page's own address.
- Change `desktop/main.cjs` so `startSandboxServer` returns the address ending `/demo/app.html`.

Expected: the window opens the new page and a scan works. If the page is blank, press Ctrl+Shift+I and read the console; a missing id shows up as an error about `null`.

**4b. Lay it out** in four areas:

| Area | Holds | Notes |
|---|---|---|
| Left navigation, about 200 px | Lot Current, then Inventory, To do, My listings, Numbers, Settings, with counts | New buttons in `app.js` |
| Inventory, the main column | The popup frame, always visible | Override its `hidden` attribute in `app.css`: `display: block` |
| Post panel, about 400 px | The side panel frame | Same frame as today |
| Listing form or website | The page area with the tabs | Give it a plain heading such as "Practice listing form". Hide the address bar visually |

At 1600 by 1000 all four do not fit side by side. Let the inventory and the listing area share the main space: show the inventory by default, switch to the listing area when a listing tab opens, and add a "Back to inventory" button.

Put Day 2, Run the automatic rescan and Reset in a small "Practice controls" menu. Keep the line saying this is sample data and not Facebook visible at all times. Leave out the "How to try it" box.

**4c. Connect the navigation.** Each button in `app.js` clicks the matching tab inside the inventory frame: `button[data-view="..."]`. The ids are in `extension/popup.js` near line 360. Settings clicks `#settingsBtn`. Wait for `document.body.dataset.ready` before touching the frame, and connect again after Reset, which reloads it. Copy the counts from the frame's `.count` elements with a MutationObserver.

**4d. Fit the inventory to its column.** `extension/popup.css` fixes the body at 720 px wide. From `app.js`, add a small stylesheet to the frame that sets the width to 100% and hides the frame's own title and tab row. Do not edit `popup.css`; the extension needs it. Keep the Scan button reachable.

**4e. Fix the wording.** The reused pages say "popup", "side panel", "Chrome's toolbar" and "this browser". In the app these should say "inventory", "post panel", "the left menu" and "this app".

- Do it in `desktop/scripts/bundle.mjs`, on the copied files only, with a list of exact sentences and their replacements.
- Make the bundle fail if a listed sentence is not found, so a later extension change cannot slip past.
- Start with what the demo shows. To find the rest, search `extension/` for `popup`, `side panel`, `toolbar` and `Chrome`.
- Never replace single words across a whole file: they are also in code.

**4f. Check it by hand.** Scan, open a car, see its facts and photos, open the form, click Publish yourself, record it, post a second car, Day 2, rescan, update the price, mark the sold car. Expected: no screen shows a browser, an address or the word extension.

### Step 5. Test it

1. Add tests to `test/desktop.test.js`: `app.html` has every id `demo/index.html` has; the bundle contains the three new files; each wording replacement is found; `app.js` contains no code that clicks Publish, Update, Delete or Mark as sold.
2. `demo/drive.mjs` checks for the words "side panel" in places. When it runs in the app, accept the new wording there. Do not loosen any other check, above all the counts of who clicked Publish.
3. Run `npm test`. Expected: 0 failures.
4. Run `npm run test:desktop`. On Linux: `xvfb-run -a -s "-screen 0 1920x1080x24" npm run test:desktop`. Expected last line: `Desktop checks passed.` If the walk fails, look at `demo/screenshots/drive-failure.png`.
5. Run `npm run test:demo` and `npm run test:e2e`. Expected: all pass, which shows the extension still works. If no browser is found, set `LOTSYNC_CHROME` to a Chrome or Chromium program.

### Step 6. Build the .exe

1. Icon: draw `site/favicon.svg` at 256 by 256 as `desktop/icon.png` (`scripts/favicons.mjs` shows how to draw it). In `desktop/electron-builder.json`, add `"icon": "icon.png"` inside `win`, and replace `"signAndEditExecutable": false` with `"signExecutable": false`. Update the packaging test. This is untried; if the build then fails on Linux, put the old setting back or build on Windows.
2. Build:

```
cd desktop
npm run dist:win
```

Expected: `desktop/dist/LotCurrent-0.5.0-windows-x64.exe`, about 110 MB. The first build downloads its tools from GitHub.

### Step 7. Open it on Windows

1. Copy the .exe to a Windows 10 or 11 computer. A computer without Node or Chrome is the best test.
2. Double-click it. The first start can take several seconds because it unpacks itself.
3. It is not signed, so Windows may show "Windows protected your PC". Click More info, then Run anyway. Removing that warning needs a paid certificate; ask Brandon first.
4. Do the walk in 4f with the internet off. Expected: everything works.
5. Try it at 1920 by 1080 with 125% scaling. `desktop/main.cjs` sets a minimum of 1280 by 800; lower it if the window does not fit.

If nothing opens, run the .exe from a Command Prompt to see the error, and check whether antivirus software blocked it. Do not call the app finished until this step has passed on real Windows.

### Step 8. Finish

1. Update `CHANGELOG.md` (Unreleased), `README.md` and `HANDOFF.md`.
2. Update the recording steps in `/mnt/project-files/launch/demo/two-minute-recording.md`: opening the .exe replaces the clone, `npm install` and browser steps.
3. Open a pull request into `claude/fervent-fermi-exkhz9`, have it reviewed as section 3 says, and fix what the review finds.
4. Give Brandon the .exe and the recording steps.

## 5. Why Electron

It runs the existing code nearly unchanged, brings its own browser engine so Chrome is not needed, and builds a Windows file from Linux. The cost is size, about 110 MB.

## 6. After the demo

Separate projects, not needed for the video:

- **Remember data after closing.** `demo/chrome-shim.js` keeps storage in memory. Save it to a file in Electron's `userData` folder.
- **Read a real dealer website.** Open it in an Electron `WebContentsView`, run the existing readers from `extension/adapters/` in it, and allow only that one address in `desktop/lib/guard.cjs`.
- **Real Marketplace posting.** Needs Brandon's decision first (section 3).
