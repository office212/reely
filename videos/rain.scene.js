//@title Why Does Rain Smell So Good?
//@bg #10131f
//@ui #ffffff
//@style realistic
//@palette ocean
//@music mood=calm key=F tempo=83 arp=on sub=on
//@fonts default
//@narration rain.narration.json
//@deliver whatsapp
//
// Made in the studio (`reely studio`) from concept 1 (transformation: one thing becomes another), score 71.
// thesis   “Why does rain smell so good?” — <A> turns into <B> in front of you, and that turn is the answer.
// rewind   the morph on the turn — <A> becomes <B> inside one cut, nobody can say when
// Every scene is a card: its title, what the narrator says (say), the background (bg) and what it shows (block).
(function () {
  'use strict';
  Reel.video({
    tension: 'rise-break-release',
    sound: { beds: [{ id: 'lift', synth: { type: 'swell', dur: 6 }, gain: 0.4, from: '6:0', to: '7:0.5' }], cues: [{ at: '7:0.4', fx: 'glassPing' }] },
    mix: { lanes: { music: [['1:0', -2.3], ['3:6.15', -5.3, 'ioSine'], ['4:6.34', -4.2, 'ioSine'], ['5:1.14', 1.2, 'ioSine'], ['5:3.14', 2, 'ioSine'], ['6:3.98', -1.1, 'ioSine'], ['7:5.73', 0.3, 'ioSine'], ['8:2.46', -4.3, 'ioSine'], ['10:6.37', -6, 'ioSine']], master: [['1:0', -0.9], ['3:6.15', -2.6, 'ioSine'], ['4:6.34', -2, 'ioSine'], ['5:3.14', 1.5, 'ioSine'], ['6:3.98', -0.3, 'ioSine'], ['7:5.73', 0.6, 'ioSine'], ['8:2.46', -2, 'ioSine'], ['10:6.37', -3, 'ioSine']] } },
    scenes: [
      // 1. Hook — Open on the question or image that makes “Why does rain smell so good” impossible to scroll past. One idea, big type, motion inside the first second.
      //    about 14 words · energy 0.7
      {
        bg: 'warm',
        title: { text: 'Why does rain *smell* so good?', at: 0 },
        say: 'You know that smell when the first rain hits a dry street after weeks of sun?',
        transition: { intro: false },
        shot: 'woman with her hair in a bun talking to camera on the street, portrait light, warm, 3/4 view, headshot, push-in',
        tension: 0.5,
      },
      // 2. Curiosity build — Widen the gap. Show what is strange, missing or contradictory — promise an answer, do not give it yet.
      //    about 15 words · energy 0.5
      {
        bg: 'warm',
        title: 'It has a *name*',
        say: 'It even has a name. Scientists call it petrichor, from the Greek words for stone and ichor, the golden blood that flowed in the veins of the gods.',
        shot: 'woman with her hair in a bun, talking, on the street, portrait light, warm, 3/4 view, headshot, push-in',
        tension: 0.4,
      },
      // 3. Explanation · set-up — The first plain fact. Name the thing and show it clearly, with nothing else competing for the eye.
      //    about 15 words · energy 0.4
      {
        bg: 'day',
        title: 'Made in the *soil*',
        say: 'Most of that smell is geosmin, a molecule made by tiny bacteria that live in the soil and wait out the dry weather.',
        block: { type: 'figure', object: 'molecule', label: 'geosmin', note: 'made by soil bacteria' },
        shot: 'on rock at golden hour, dust, drift, wide',
        tension: 0.2,
      },
      // 4. Explanation · mechanism — How it works: the single mechanism, one moving part at a time. Let the animation do the explaining.
      //    about 15 words · energy 0.5
      {
        bg: 'cool',
        title: 'A drop hits *dust*',
        say: 'When a raindrop lands on dry, dusty ground, it traps tiny bubbles of air underneath it. The bubbles rise through the drop and burst at the top, like the fizz in a glass.',
        block: { type: 'zoom', object: 'drop', detail: { object: 'molecule', count: 7, arrange: 'scatter', drift: true }, label: 'bubbles of scent', target: [0.6, 0.5], sourceLabel: 'one raindrop' },
        shot: 'on sand, overcast, mist, push-in, wide',
        tension: 0.3,
      },
      // 5. Explanation · proof — Show it happening. A demonstration, an example or a piece of evidence the viewer can see for themselves.
      //    about 15 words · energy 0.6
      {
        bg: 'cool',
        title: 'Then the *rain*!',
        say: 'Each burst throws a puff of geosmin into the air, and the wind carries it straight to your nose.',
        shot: 'woman with her hair in a bun talking to camera on the street, portrait light, cold, 3/4 view, rain starts at @burst, close, handheld',
        block: { type: 'pin', text: 'your nose', note: 'a geosmin detector', to: 'face', land: '@straight' },
        tension: 0.9,
      },
      // 6. Explanation · consequence — What that causes. The pieces click together and the energy climbs toward the turn.
      //    about 14 words · energy 0.7
      {
        bg: 'night',
        title: 'Your nose is *sharp*',
        say: 'And your nose is a superb detector. You can smell geosmin at about five parts per trillion. That is one drop in four swimming pools.',
        block: { type: 'counter', to: 5, unit: 'parts per trillion', label: 'enough to smell it' },
        shot: 'on the street at golden hour, turning to twilight at @detector, rain falling, static, wide',
        tension: 0.6,
      },
      // 7. Surprise turn — Break the pattern: the exception, the twist, the “but”. Change the palette, the sound and the pace all at once.
      //    about 13 words · energy 1.0
      {
        bg: 'night',
        title: 'Soft rain *wins*',
        say: 'Here is the twist. A gentle drizzle makes far more of these bubbles than a heavy storm does, which is why a soft, light rain often smells the strongest of all.',
        block: {
          type: 'comparison',
          left: { object: 'drop', params: { cycles: 2.5 }, label: 'gentle drizzle', note: 'many bubbles' },
          right: { object: 'cloud', params: { cycles: 7 }, label: 'heavy storm', note: 'few bubbles' },
          highlight: 'left',
          vs: 'vs',
        },
        shot: 'on water, storm, rain falling, mist, handheld, wide',
        tension: 0.75,
      },
      // 8. Reframe — Resolve the surprise into a deeper understanding of “Why does rain smell so good”. The viewer should feel smarter than a minute ago.
      //    about 15 words · energy 0.6
      {
        bg: 'soft',
        title: 'Why we *love* it',
        say: 'Some scientists think we love it because, for our ancestors, rain meant water, food and life.',
        shot: 'woman with her hair in a bun sitting on the sofa, talking to camera, living room, rembrandt light, warm, 3/4 view, medium, static',
        tension: 0.3,
      },
      // 9. Emotional payoff — Zoom out. Why this matters to a person, in the warmest and widest image of the video.
      //    about 13 words · energy 0.9
      {
        bg: 'night',
        title: '',
        say: 'So next time the sky turns grey, open a window and take one slow, deep breath.',
        shot: 'woman with her hair in a bun with a cup of coffee, talking to camera, living room, rembrandt light, the lamp switches on at @window, 3/4 view, medium, static',
        tension: 0.2,
      },
      // 10. Memorable closer — One line worth repeating. Call back to the hook, then let it be still.
      //    about 15 words · energy 0.4
      {
        bg: 'night',
        title: 'The earth *waking up*',
        say: 'That smell is the earth waking up after the dry days, and now you know exactly what you are breathing in.',
        shot: 'woman with her hair in a bun talking to camera on the street, rembrandt light, cold, breath vapour, the street lamps switch on at @waking, 3/4 view, close, static',
        tension: 0.15,
      },
    ],
    music: { form: 'auto' },
    voicescore: { follow: true },
    foley: 'auto',
  });
})();
