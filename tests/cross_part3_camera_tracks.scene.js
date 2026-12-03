//@title The Moon Pulls The Sea
//@bg #10131f
//@ui #ffffff
//@style halftone
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration cross_part3_camera_tracks.narration.json
//
// expect: ok
//
// The camera, tracks and an extension of the scene file's own, the way a producer uses them on day one — in halftone,
// whose panel border stays on the lens while the picture inside it moves. tests/browser/cross_part3_camera_tracks.py
// measures it.
//   moon      a track (under, depth 0.4) that crosses all four scenes on one path and never jumps at a cut; a star
//             follows it a quarter of a second behind; both move with the camera at the depth they sit at
//   tag       a hud label from '2:@rises' to '3:@falls', with a pop when it enters (no sfx list: it joins the score)
//   tideline  the scene file's own extension: an under hook that draws the sea's surface in the world (the camera moves
//             it), its height pulled up by where the moon is (Reel.tracks.state) — and a validate hook that fails the
//             build when the moon track is missing
//   scene 1   a push-in about the globe; scene 2 continues it over the cut (one gesture)
//   scene 3   keyframes that frame the figure on '@moves' and a shake on '@falls'
//   scene 4   a whip that lands on the wave (the shutter smears it)
// The manifest beside this file was written by `reely narrate tests/cross_part3_camera_tracks.scene.js --estimate`.
(function () {
  'use strict';
  // the scene file's own extension: the sea's surface, pulled up by the moon
  Reel.extend({
    id: 'tideline',
    about: 'the sea under the moon (cross_part3_camera_tracks)',
    validate(video) {
      return (video.tracks || []).some(t => t && t.id === 'moon') ? [] : ["tideline: the tide follows a track called 'moon' — add one to tracks"];
    },
    under(ctx, S) {
      const moon = Reel.tracks.state('moon', S.T),
        pull = moon.visible ? Reel.clamp((900 - moon.x) / 700) : 0, // the further the moon has travelled, the higher the sea
        y = 1350 - 60 * pull,
        pts = [];
      for (let x = 60; x <= 1020; x += 40) pts.push([x, y + 14 * Math.sin(x / 90 + S.T * 2)]);
      S.paint.stroke(ctx, pts, { color: Reel.rgba(S.ink, 0.6), width: 10 });
    },
  });
  Reel.video({
    scenes: [
      {
        bg: 'night',
        title: 'The moon *pulls*',
        say: 'The moon pulls on the sea.',
        camera: { move: 'push-in', amount: 0.1, origin: 'figure' },
        block: { type: 'figure', object: 'globe', label: 'the sea', at: '@moon-0.3' },
      },
      {
        bg: 'cool',
        title: 'Twice a *day*',
        say: 'Twice a day, the water rises.',
        camera: 'continue',
        block: { type: 'counter', to: 2, unit: 'high tides', label: 'every day', land: '@rises' },
      },
      {
        bg: 'night',
        title: 'Then it *falls*',
        say: 'Then the moon moves on, and the tide falls back.',
        camera: {
          keys: [['@start', { zoom: 1 }], ['@moves', { frame: 'figure', fill: 0.5 }, 'ioCubic'], ['@end', { frame: 'figure', fill: 0.5 }]],
          shake: [['@falls', 0.45, 0.5]],
        },
        block: { type: 'figure', object: 'drop', label: 'low tide', at: '@moon-0.2' },
      },
      {
        bg: 'cool',
        title: 'That is the *tide*',
        say: 'That rhythm is the tide.',
        camera: { move: 'whip', dir: 'left' },
        block: { type: 'figure', object: 'wave', params: { cycles: 3 }, label: 'the tide', at: 0, enter: 'none' },
      },
    ],
    tracks: [
      {
        id: 'moon',
        object: 'moon',
        layer: 'under',
        depth: 0.4,
        size: 140,
        keys: { x: [['@start', 880], ['@end', 220, 'linear']], y: [['@start', 640], ['3:@moves', 580, 'ioSine'], ['@end', 660, 'ioSine']] },
      },
      { id: 'glow', object: 'star', layer: 'under', depth: 0.4, size: 56, follow: { track: 'moon', lag: 0.25 }, keys: { x: 90, y: -70 } },
      {
        id: 'tag',
        text: 'high tide',
        layer: 'hud',
        from: '2:@rises',
        to: '3:@falls',
        size: 52,
        textStyle: { plate: true },
        keys: { x: 790, y: 560 },
        sfx: [{ at: 'enter', fx: 'pop', gain: 0.8 }],
      },
    ],
  });
})();
