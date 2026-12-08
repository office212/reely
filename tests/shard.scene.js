//@title Four Shards
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 2.5, 3, 2.5, 2.5
//
// expect: ok
//
// The fixture of `reely render --shard K/N` and `--merge` (tests/browser/shard.py): four cheap scenes of unequal length,
// rendered once on one machine and once as two shards whose scene caches are merged — the two files must be the same
// bytes. `reely shard plan tests/shard.scene.js --n 2` deals the 3 s scene and one 2.5 s scene to each shard.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'One *star*', block: { type: 'figure', object: 'star', label: 'shard one', at: 0.4 } },
      { bg: 'cool', title: 'One *drop*', block: { type: 'figure', object: 'drop', label: 'the longest', badge: '!', badgeAt: 1.4, at: 0.4 } },
      { bg: 'night', title: 'One *moon*', block: { type: 'figure', object: 'moon', label: 'and a note', note: 'shard two', at: 0.4 } },
      { bg: 'warm', title: 'One *sun*', block: { type: 'figure', object: 'sun', label: 'the last', at: 0.4 } },
    ],
  });
})();
