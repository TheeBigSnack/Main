// The reused pages were written for a Chrome extension: they say "popup",
// "side panel", "Chrome's toolbar" and "this browser". In the desktop app
// those are the inventory, the post panel, the left menu and this app.
//
// bundle.mjs applies this list to the bundled copies only; extension/ and
// demo/ are never edited. Each entry is a phrase long enough to be a sentence
// a person reads, never a lone word, because the same words are also code.
// What they promise has to be true here too, for both kinds of website: a
// connected one is rescanned every 3 hours and saved (ui/live.js); the
// practice dealership is rescanned only from Practice controls and forgotten
// on closing. No permission prompt is ever shown.
// A phrase that is no longer in its file fails the bundle, so a later change
// to the extension cannot slip past this list.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const WORDING = {
  'demo/demo.js': [
    ['Now click Rescan website in the popup.', 'Now click Rescan website in the inventory.'],
    ['<small>a desktop notification, as Chrome would show it</small>', '<small>a desktop notification</small>'],
    ['Asking the service worker to rescan the website in the background…', 'Rescanning the website in the background…'],
    ['on your listings (the badge on the icon shows it).', 'on your listings (To do in the left menu shows it).'],
  ],
  'demo/marketplace/selling.html': [
    ['Post a car from the Lot Current side panel; you click Publish on the form.', 'Post a car from the Lot Current post panel; you click Publish on the form.'],
  ],
  'extension/popup.js': [
    ['Start with the <b>Ready to post</b> tab.', 'Start with <b>Inventory</b> in the left menu.'],
    ["Or just click <b>Scan website</b> on your dealership's used inventory page.", "To start, click <b>Scan website</b>. Lot Current reads the dealership's used cars and sorts out the ones ready to post."],
    ['Pre-fill the Marketplace form in the side panel. You click Publish.', 'Pre-fill the Marketplace form in the post panel. You click Publish.'],
    ['Pick up where you left off in the side panel.', 'Pick up where you left off in the post panel.'],
    ['Set-up runs in the side panel: your store', 'Set-up runs in the post panel: your store'],
    ["'rescan from the side panel'", "'rescan from the post panel'"],
    ['Pre-fills them one at a time in the side panel; you click Publish on each.', 'Pre-fills them one at a time in the post panel; you click Publish on each.'],
    ['data-action="continueQueue">Continue in the side panel</button>', 'data-action="continueQueue">Continue in the post panel</button>'],
    ['as a queue: the side panel pre-fills each form', 'as a queue: the post panel pre-fills each form'],
    ['The numbers your dealership sees, kept in this browser per website', 'The numbers your dealership sees, kept in this app per website'],
    ['The numbers start with the first post through the side panel.', 'The numbers start with the first post through the post panel.'],
    ["Copy the side panel's report when it happens", "Copy the post panel's report when it happens"],
    ["is also kept in Chrome's sync storage under your own Google account, so it follows you to other computers.", 'is also kept as a profile in this app.'],
    ['your Chrome version and time zone', 'your app engine version and time zone'],
    ['Follows you to any computer you sign in to Chrome on.', 'Kept with your profile in this app.'],
    ['the side panel shows them so you can change them on the form', 'the post panel shows them so you can change them on the form'],
    ['Not ticked yet for this website: the side panel shows them before your first post', 'Not ticked yet for this website: the post panel shows them before your first post'],
    ['Rescan this website every 3 hours while Chrome is open, and show the to-do count on the icon', 'Rescan this website every 3 hours while this app is open, and show the to-do count in the left menu (the practice dealership is rescanned only from Practice controls)'],
    ['>Chrome allows the automatic check only for https sites', '>The automatic check works only for https sites'],
    ['in the background (Chrome will ask).', 'in the background.'],
    ['in the background: granted. Lot Current then re-reads the website', 'in the background: granted. An automatic rescan re-reads the website'],
    ['Scans and your posted list are kept in this browser, separately for each website.', 'The scans and posted list of a connected website are saved on this computer; those of the practice dealership last until you close the app.'],
    ['`Continue in the side panel: ${entry.name}`', '`Continue in the post panel: ${entry.name}`'],
    ['Open the Lot Current side panel (Chrome menu → Side panel) to continue posting this car.', 'Continue posting this car in the post panel on the right.'],
    ['Open the Lot Current side panel (Chrome menu → Side panel) to work through the queue.', 'Work through the queue in the post panel on the right.'],
    [': continue in the side panel.`', ': continue in the post panel.`'],
    ['`Continue in the side panel: ${item.name}`', '`Continue in the post panel: ${item.name}`'],
    ["'Open the Lot Current side panel (Chrome menu → Side panel) to continue.'", "'Continue in the post panel on the right.'"],
    ["'Continue in the side panel.'", "'Continue in the post panel.'"],
    ['Open the Lot Current side panel (Chrome menu → Side panel) to continue set-up.', 'Continue set-up in the post panel on the right.'],
    [' The side panel shows the rules before your first post until you tick them.', ' The post panel shows the rules before your first post until you tick them.'],
    ["Couldn't ask Chrome for permission: ", "Couldn't ask for permission: "],
    ['Automatic rescans are on: every 3 hours while Chrome is open.', 'Automatic rescans are on: a connected website every 3 hours while this app is open, the practice dealership only from Practice controls.'],
    ["Your synced profile was removed from Chrome\\'s sync storage.", 'Your saved profile was removed.'],
    ["Couldn't reach Chrome's sync storage: ", "Couldn't reach the profile storage: "],
    ['`Chrome: ${chromeVersion()}`', '`App engine: ${chromeVersion()}`'],
  ],
  'extension/sidepanel.js': [
    // the practice website is served by the app itself, so its host is a bare local address: these say "the website" instead
    ["can't read ${hostOf(state.origin)} from the side panel", "can't read the website from the side panel"],
    ['Allow reading ${esc(hostOf(state.origin))}</button>', 'Allow reading the website</button>'],
    ['`${host} no longer lists this car, so its price was not updated.', '`The website no longer lists this car, so its price was not updated.'],
    ['Lot Current reads this car on ${host} again before it fills a new price', 'Lot Current reads this car on the website again before it fills a new price', 2],
    ['`Reading ${host}…`', "'Reading the website…'"],
    ['`Rescanned ${host}: ', '`Rescanned the website: '],
    ["Click the Lot Current icon in Chrome's toolbar, then Settings, and type it in Dealership name", 'Click Settings in the left menu, and type it in Dealership name'],
    ["`Chrome will ask to let Lot Current download this car's photos from", "`Lot Current needs your permission to download this car's photos from"],
    ["Couldn't ask Chrome for permission: ", "Couldn't ask for permission: ", 3],
    ['Its listing is under My listings in the popup.', 'Its listing is under My listings in the left menu.'],
    ['The queue was stopped from the popup. Posted cars stay recorded.', 'The queue was stopped from the inventory. Posted cars stay recorded.'],
    ['Posted cars are under <b>My listings</b> in the popup;', 'Posted cars are under <b>My listings</b> in the left menu;'],
    ["error: 'not allowed in Chrome'", "error: 'not allowed'"],
    ["from the side panel. Open the website's used inventory page and scan or post from the popup there instead.", "from the post panel. Open the website's used inventory page and scan or post from the inventory instead."],
    ["markWhere: ' in the popup'", "markWhere: ' in the inventory'"],
    ["Open your dealership's used inventory page, click the Lot Current icon and click <b>Scan website</b>. The cars ready to post then show here and on the popup's <b>Ready to post</b> tab;", 'Click <b>Scan website</b> in the inventory. The cars ready to post then show here and under <b>Ready to post</b> in the inventory;'],
    ['Chrome asks for permission to reach vpic.nhtsa.dot.gov the first time.', 'It works only with a connected website.'],
    ["Click the Lot Current icon in Chrome's toolbar, then Settings, and turn it on.", 'Click Settings in the left menu, and turn it on.'],
    ["It's now under <b>My listings</b> in the popup,", "It's now under <b>My listings</b> in the left menu,"],
    ["and Chrome hasn't let it read ${host} from here. Open ${host}'s used inventory page, then click Open & update price in the popup there.", "and it isn't allowed to read it from here. Click Open & update price under To do."],
    // this one is code: it turns a re-check message, reworded in vehicleDetails.js below, into upkeep's own words
    ['/click Post( again| in the popup)?/g', '/click Post( again| in the inventory)?/g'],
    ["'click Open & update price in the popup'", "'click Open & update price under To do'"],
    ["is already open from the side panel in another Chrome window, so no second form opens here. Finish it there; opening the side panel in that window brings the post back.", 'is already open in another window, so no second form opens here. Finish it there.'],
    ['is already being posted from the side panel in another Chrome window, so no second form opens here. Finish or stop it there, or close the side panel in that window, then try again here.', 'is already being posted in another window, so no second form opens here. Finish or stop it there, then try again here.'],
    ["is open from the side panel in another Chrome window. One post from a website goes at a time, so none starts here: finish that one there first (opening the side panel in that window brings it back).", 'is open in another window. One post from a website goes at a time, so none starts here: finish that one there first.'],
    ['is being posted from the side panel in another Chrome window. One post from a website goes at a time, so none starts here: finish or stop that one there, or close the side panel in that window, then try again here.', 'is being posted in another window. One post from a website goes at a time, so none starts here: finish or stop that one there, then try again here.'],
    ['attention: see To do in the popup.', 'attention: see To do in the left menu.'],
    ['The queue was stopped from the popup. Finish or skip this car;', 'The queue was stopped from the inventory. Finish or skip this car;'],
  ],
  'extension/wizard.js': [
    ['>Chrome allows the automatic check only for https sites, so this site is checked by hand. The Scan button in the popup still works.', '>The automatic check works only for https sites, so this site is checked by hand. The Scan button in the inventory still works.'],
    ['so automatic rescans stay off for it. The Scan button in the popup still works by hand.', 'so automatic rescans stay off for it. The Scan button in the inventory still works by hand.'],
    ['Or skip: the Scan button in the popup still works by hand.', 'Or skip: the Scan button in the inventory still works by hand.'],
    ['Every 3 hours while Chrome is open, Lot Current can re-read the website and put your to-do count on its toolbar icon:', 'Every 3 hours while this app is open, Lot Current can re-read a connected website and put your to-do count in the left menu:'],
    ["' Chrome will ask.'", "''"],
    ['Automatic rescans are on; the icon shows your to-do count.', 'Automatic rescans are allowed; the left menu shows your to-do count.'],
    ["Couldn't ask Chrome for permission: ", "Couldn't ask for permission: "],
    ['The popup offers Set up Lot Current again until it is finished;', 'The inventory offers Set up Lot Current again until it is finished;'],
  ],
  'extension/background.js': [
    ['Chrome allows automatic rescans only for https websites', 'Automatic rescans work only for https websites'],
    ['Scan it from the popup first.', 'Scan it from the inventory first.'],
    ['This website has not been scanned from the popup yet.', 'This website has not been scanned from the inventory yet.'],
  ],
  'extension/src/wizardSteps.js': [
    ['the Marketplace form you open, keeps its data in your browser,', 'the Marketplace form you open, keeps its data in this app,'],
    ["Chrome didn't allow automatic rescans, so they stay off.", 'Automatic rescans were not allowed, so they stay off.'],
    ['or Skip for now; the Scan button in the popup still works.', 'or Skip for now; the Scan button in the inventory still works.'],
  ],
  'extension/src/queue.js': [['on the Ready tab of the popup, so the daily cap', 'on the Ready tab of the inventory, so the daily cap']],
  'extension/src/panelList.js': [
    ['`Chrome will ask to let Lot Current read', '`Lot Current needs your permission to read'],
    ['from the side panel (the same permission automatic rescans use).', 'from the post panel (the same permission automatic rescans use).'],
  ],
  'extension/src/queueHold.js': [['from a server Chrome has not been allowed to read yet; Chrome asks when the form opens.', 'from a server Lot Current has not been allowed to read yet; that is settled when the form opens.']],
  'extension/src/pilot.js': [['rescans happen every 3 hours while Chrome is open.', 'rescans happen every 3 hours while this app is open.']],
  'extension/src/storage.js': [
    ["Couldn't save: Chrome's storage for Lot Current is full.", "Couldn't save: Lot Current's storage is full."],
    ["Chrome's storage for Lot Current is ${percent}% full.", "Lot Current's storage is ${percent}% full."],
  ],
  'extension/src/accountFlow.js': [["kept on this computer (Chrome's storage refused it)", "kept on this computer (the app's storage refused it)"]],
  'extension/src/vehicleDetails.js': [
    ["Lot Current hasn't read ${host} on this computer yet", "Lot Current hasn't read the website on this computer yet"],
    ["Lot Current can't read ${host} any more", "Lot Current can't read the website any more"],
    ['To re-check this car on ${host} from here', 'To re-check this car on the website from here'],
    ['Click Allow reading ${host}, or', 'Click Allow reading the website, or'],
    ["Open the website's used inventory page, click Scan website in the popup, then post this car from the popup there.", 'Click Scan website in the inventory, then post this car from there.'],
    ['Open its used inventory page, click Scan website in the popup, then try again.', 'Click Scan website in the inventory, then try again.'],
    ['Open its used inventory page and click Scan website in the popup.', 'Click Scan website in the inventory.'],
    ['from here, Chrome has to let Lot Current read', 'from here, you have to let Lot Current read'],
    ["or open the website's used inventory page and click Post in the popup.", 'or click Post in the inventory.'],
    ['open its used inventory page and click Post in the popup.', 'click Post in the inventory.'],
  ],
  'extension/src/notSaved.js': [
    ['the post changed there after this side panel showed it', 'the post changed there after this post panel showed it'],
    ["Marketplace form is open from the side panel in another Chrome window, and ${changed}. Finish the post there; opening the side panel in that window brings it back.", 'Marketplace form is open in another window, and ${changed}. Finish the post there.'],
    ['is being posted from the side panel in another Chrome window, and', 'is being posted in another window, and'],
    ['this side panel leaves its copy of', 'this post panel leaves its copy of'],
    ["Marketplace form is open from the side panel in another Chrome window. ${oneAtATime} Finish that post there first; opening the side panel in that window brings it back.", 'Marketplace form is open in another window. ${oneAtATime} Finish that post there first.'],
    ['is being posted from the side panel in another Chrome window. ${oneAtATime}', 'is being posted in another window. ${oneAtATime}'],
    ['The text from this side panel is below', 'The text from this post panel is below'],
  ],
  'extension/adapters/schemaOrg.js': [['(Scan website in the popup, or Read the website in set-up)', '(Scan website in the inventory, or Read the website in set-up)']],
};

// Replaces every listed phrase in one file's text. Each entry is [find,
// replacement, times]; `times` is 1 unless given. A different number of
// matches throws, naming the file and the phrase.
export function applyWording(file, source, entries = WORDING[file] || []) {
  let out = source;
  for (const [find, replacement, times = 1] of entries) {
    const parts = out.split(find);
    if (parts.length - 1 !== times) {
      throw new Error(`desktop/scripts/wording.mjs: expected ${times} of this phrase in ${file}, found ${parts.length - 1}: "${find}"`);
    }
    out = parts.join(replacement);
  }
  return out;
}

export async function rewordBundle(outDir) {
  for (const file of Object.keys(WORDING)) {
    const path = join(outDir, file);
    await writeFile(path, applyWording(file, await readFile(path, 'utf8')));
  }
}
