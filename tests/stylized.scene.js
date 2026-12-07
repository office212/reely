//@title The stylized people
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3, 3, 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// styles/_cast.js's stylized body (options.base: 'stylized': the Quaternius Universal Base Characters, CC0, through
// tools/stylized.py → assets/stylized/): the man and the woman in their own outfits, painted on by bone region, with the
// pack's hair set on the head bone; named outfits with patterns, a skirt and a mini dress hung as meshes, a beard, a tone,
// short sleeves, flat and relaxed hands and a headshot.
(function () {
  'use strict';
  const shot = (who, opts, size) => ({ bg: 'day', title: '', shot: { subject: { object: who, options: Object.assign({ base: 'stylized' }, opts) }, set: 'studio', light: 'studio', camera: { move: 'static', size: size || 'full' } } });
  Reel.video({ scenes: [
    shot('man', {}), shot('woman', {}),
    shot('man', { outfit: 'check', hair: 'buzz', beard: true }), shot('woman', { outfit: 'skirt', hair: 'bun', tone: 'brown' }),
    shot('man', { outfit: 'tee', tone: 'dark', hair: 'bald' }), shot('woman', { outfit: 'stripes', hair: 'short', seed: 2 }),
    shot('man', { hair: { style: 'short', color: 'blonde' } }, 'headshot'), shot('woman', { hair: { style: 'long', color: 'black' } }, 'headshot'),
    shot('woman', { outfit: { base: 'dress', skirt: 'mini', pattern: 'check' }, curl: 0 }),
  ] });
})();
