//@title The Ascent
//@bg #232846
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=tense key=D tempo=120 arp=off sub=on lock=off
//@durations 16
//@loop on
//@texture static
//@deliver whatsapp
//
// Thesis: enough is always one more flight up — the door at the head of the stairs, marked ENOUGH, opens onto the
// same stairs, and the climb (picture) and the tone (sound) rise for ever without arriving.
//
// One scene under a video-level droste. The doorway is the frame: a 9:16 rect, so every level is exactly self-similar.
// The flight starts at the frame's bottom-left corner, which the droste maps onto the doorway's bottom-left corner: the
// stairs run on through the door into the next flight, level after level, with no landing. zoom: 2 flies two levels
// through the door over the 16 s loop (8 s a flight, 4 bars at 120 BPM); the Shepard bed rises two octaves over the same
// span and closes on itself; the score swells into each doorway and a chime marks the threshold. The style's own world
// (drifting confetti and clouds) does not close over 16 s, so the scene paints its own: everything still except what
// turns a whole number of times over the loop.
(function () {
  'use strict';
  const DOOR = [560, 780, 270, 480]; // x, y, w, h — 9:16: s = 1/4 a level
  const STEPS = 10;
  const SKY = '#232846',
    TOWER = '#4a3566'; // dark: whatever the zoom carries up behind the title stays dark
  Reel.video({
    droste: { frame: DOOR, depth: 5, zoom: 2, sound: { gain: 0.55, partials: 10, base: 20 } },
    // the score swells toward each door and falls back as the next flight opens (twice a loop, closing on itself);
    // the Shepard bed breathes with it, 6 dB — the rise in pitch is the bed's and never stops, the hope is the score's
    mix: {
      music: 0.6,
      lanes: {
        music: [[0, -15], [7.3, 2, 'inQuad'], [8, -15, 'outQuad'], [15.3, 2, 'inQuad'], [16, -15, 'outQuad']],
        bed: [[0, -6], [7.3, 0, 'inQuad'], [8, -6, 'outQuad'], [15.3, 0, 'inQuad'], [16, -6, 'outQuad']],
      },
    },
    sfx: [
      { at: 7.85, fx: 'chime', gain: 0.5 },
      { at: 15.85, fx: 'chime', gain: 0.5 },
    ],
    scenes: [
      {
        bg: 'night',
        decor: false,
        title: { text: 'Enough is one more *flight*', at: 0 },
        draw(ctx, S) {
          const [dx, dy, dw, dh] = DOOR;
          const sill = dy + dh;
          const fill = (p, color, seed) => S.paint.fill(ctx, p, { color, seed });
          // the night: our own sky, so the world closes over the loop
          ctx.fillStyle = SKY;
          ctx.fillRect(0, 0, S.W, S.H);
          const stars = S.rng('stars');
          for (let i = 0; i < 26; i++) {
            const x = stars.range(30, 1050),
              y = stars.range(40, 1150),
              tw = 0.55 + 0.45 * Math.sin(2 * Math.PI * (S.cycle(1 + (i % 3)) + stars.range(0, 1)));
            S.paint.dot(ctx, x, y, 3 + 2 * tw, { color: Reel.rgba('#f6e7c1', 0.35 + 0.5 * tw), seed: 40 + i });
          }
          fill(Reel.pts.moon(230, 700, 92, 0.35, 40), '#f6e7c1', 1);
          fill(Reel.pts.hill(-90, 1170, 1330, 60, 1500, 7, 14), '#343c6b', 3);
          fill(Reel.pts.hill(-90, 1170, 1560, 50, 1500, 11, 14), '#2c3460', 4);
          // the tower the door stands in
          fill(Reel.pts.rect(dx - 90, dy - 110, dw + 180, S.H - dy + 160), TOWER, 5);
          // the plaque under the sill: below the zoom's fixed point, so it sinks out of the frame and never passes the title
          fill(Reel.pts.rect(dx + 10, sill + 46, dw - 20, 74), '#fffaf2', 6);
          S.text(ctx, 'ENOUGH', dx + dw / 2, sill + 83, { size: 48, align: 'center', maxWidth: dw - 40, color: SKY });
          // the door frame (the droste paints the next flight inside it)
          fill(Reel.pts.rect(dx - 24, dy - 24, dw + 48, dh + 24), S.pal.list[0], 7);
          // the flight: from the frame's corner (0, H) up to the sill — the droste's image of that corner
          const run = dx / STEPS,
            rise = (S.H - sill) / STEPS;
          const flight = [[-40, S.H + 40]];
          for (let i = 0; i < STEPS; i++) flight.push([i * run, S.H - i * rise], [i * run, S.H - (i + 1) * rise]);
          flight.push([dx, sill], [dx, S.H + 40]);
          fill(flight, S.pal.list[2], 8);
          for (let i = 0; i < STEPS; i++) fill(Reel.pts.rect(i * run - 4, S.H - (i + 1) * rise - 6, run + 8, 14), '#fffaf2', 10 + i);
          S.mark('figure', 60, sill, dx - 60, 1500 - sill);
          // the climber, mid-stride for ever: back foot on the ninth step, front foot on the top one, a hand out to
          // the door — breathing in and out once a bar (8 bars over the loop)
          const br = Math.sin(2 * Math.PI * S.cycle(8));
          const ink = S.pal.list[5];
          const back = [dx - run * 1.5, sill + rise],
            front = [dx - run * 0.45, sill],
            hip = [dx - run - 4, sill - 92 + br * 3],
            knee = [front[0] + 2, sill - 52 + br * 2];
          const sh = [hip[0] + 14, hip[1] - 84 + br * 4];
          S.paint.stroke(ctx, [hip, [back[0] + 10, back[1] - 46], back], { color: ink, width: 15 });
          S.paint.stroke(ctx, [hip, knee, front], { color: ink, width: 15 });
          fill(Reel.pts.roundRect(hip[0] - 18, sh[1] - 12, 40, hip[1] - sh[1] + 22, 18), ink, 20);
          S.paint.stroke(ctx, [sh, [sh[0] + 40, sh[1] + 26], [sh[0] + 74, sh[1] + 8 + br * 6]], { color: ink, width: 12 });
          S.paint.dot(ctx, sh[0] + 6, sh[1] - 34, 24, { color: ink, seed: 21 });
          S.mark('figure', hip[0] - 50, sh[1] - 60, 160, back[1] - sh[1] + 60);
        },
      },
    ],
  });
})();
