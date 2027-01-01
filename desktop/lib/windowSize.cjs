'use strict';
// How big the window opens, from the space the screen has left beside the
// taskbar, in the same scaled pixels Electron uses. A 1920 x 1080 screen at
// 125 % scaling has only 1536 x 824 of them, so a fixed 1600 x 1000 window
// would hang off the edge.

const WANTED = { width: 1600, height: 1000 };
const SMALLEST = { width: 1100, height: 640 }; // the layout still works at this size (desktop/ui/app.css)

function windowSize(workArea) {
  const fit = (side) => Math.min(WANTED[side], workArea[side]);
  const width = fit('width');
  const height = fit('height');
  return { width, height, minWidth: Math.min(SMALLEST.width, width), minHeight: Math.min(SMALLEST.height, height) };
}

module.exports = { windowSize };
