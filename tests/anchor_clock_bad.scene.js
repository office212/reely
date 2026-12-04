//@title Clock Times
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3
//
// expect: build-error sfx[0]: cannot read the time "2:00" — "00" is written like a clock's seconds, but 'N:…' is scene N and the seconds into it: for the start of scene 2 write '2:0' or '2:@start'; for 2 min 0 s on the video's timeline write seconds: 120
// expect: build-error "1:05" — "05" is written like a clock's seconds, and scene 1 lasts only 3 s
// expect: build-error "3:10" — scene 3 lasts 3 s, so 10 s into it is past its end
// expect: build-error "9:00" — there is no scene 9 (the video has 3 scenes, counted from 1), and "00" is written like a clock's seconds
//
// A time on the video's timeline written like a clock — '2:00', '1:05' — could be minutes:seconds or scene 2 at 0 s:
// the two readings are far apart, so the build refuses it and gives both spellings. The same parser reads every global
// time: an sfx without `scene`, a track's from / to, the video-level camera (and `reely preview --at`).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'One', block: { type: 'figure', object: 'sun', label: 'one' } },
      { bg: 'cool', title: 'Two', block: { type: 'figure', object: 'moon', label: 'two' } },
      { bg: 'day', title: 'Three', block: { type: 'figure', object: 'star', label: 'three' } },
    ],
    sfx: [{ at: '2:00', fx: 'pop' }, { at: '2:0.5', fx: 'pop' }],
    tracks: [{ id: 'dot', object: 'star', size: 90, from: '1:05', to: '3:@end', keys: { x: 540, y: 1250 } }],
    camera: [['3:10', { zoom: 1 }], ['9:00', { zoom: 1.2 }]],
  });
})();
