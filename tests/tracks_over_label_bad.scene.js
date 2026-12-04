//@title Tracks Over Labels
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3
//
// expect: layout-error the over track 'moon' covers the figure label “low tide”
// expect: layout-error the hud track 'sun' covers the title
//
// A track is painted on top of what its layer is above: an over track above the blocks and their labels, a hud track
// above the title too. When its figure lands on a label the label is struck through, and the layout QA must say so and
// name the track — not stay silent because a track is "only decoration".
//   moon   an over track that sits on the figure label "low tide" for the whole of scene 1
//   sun    a hud track that covers the title of scene 2
//   earth  an under track behind the same label: painted beneath the blocks, so it never covers anything (contrast
//          judges the label over it) — it must not be reported
//   halo   an under track behind the title of scene 1: scenery, like the background — no title collision either
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'The *tide*', block: { type: 'figure', object: 'drop', label: 'low tide', at: 0 } },
      { bg: 'cool', title: 'The *sun*', block: { type: 'figure', object: 'wave', label: 'high tide', at: 0 } },
    ],
    tracks: [
      { id: 'earth', object: 'globe', layer: 'under', size: 220, from: '1:0', to: '2:0', enter: 'none', keys: { x: 540, y: 1190 } },
      { id: 'halo', object: 'sun', layer: 'under', size: 200, from: '1:0', to: '2:0', enter: 'none', keys: { x: 540, y: 330 } },
      { id: 'moon', object: 'moon', layer: 'over', size: 150, from: '1:0', to: '2:0', enter: 'none', keys: { x: 540, y: 1190 } },
      { id: 'sun', object: 'sun', layer: 'hud', size: 170, from: '2:0', enter: 'none', keys: { x: 540, y: 330 } },
    ],
  });
})();
