// node scripts/test-lab-core.cjs : checks lab/lab-core.js on images whose true answer is known
const L = require('../lab/lab-core.js'), A = require('node:assert');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const noise = a => (rnd() + rnd() + rnd() - 1.5) * a;
function img(n, share, fg, bg, nz = 25, light = [0.55, 1.2]) {   // light: shade .. sun
  const px = new Uint8ClampedArray(n * 4); let k = 0;
  for (let i = 0; i < n; i++) { const f = rnd() < share, c = f ? fg : bg, s = light[0] + rnd() * (light[1] - light[0]); k += f;
    for (let j = 0; j < 3; j++) px[i * 4 + j] = c[j] * s + noise(nz); px[i * 4 + 3] = 255; }
  return { px, truth: k / n };
}
// noise 6: the app averages about 2x2 camera pixels into one before measuring
const LEAF = [80, 125, 50], SOIL = [135, 105, 80], BLACK_SOIL = [70, 62, 56], SKY = [205, 220, 240], DARK = [45, 60, 30];
let worst = 0;
for (const soil of [SOIL, BLACK_SOIL]) for (const s of [0, .05, .3, .6, .9, 1]) {
  const { px, truth } = img(60000, s, LEAF, soil, 6), got = L.classify(px, 'green', L.greenThreshold(px)).share;
  worst = Math.max(worst, Math.abs(got - truth)); console.log('cover', soil === SOIL ? 'brown' : 'black', truth.toFixed(3), got.toFixed(3));
}
A(worst < .05, 'cover error ' + worst);
for (const g of [.03, .1, .3, .6]) {
  const { px, truth } = img(60000, g, SKY, DARK, 20, [.85, 1.05]), s = L.skyThreshold(px), got = L.classify(px, 'sky', s.t).share;
  A(s.separable); A(Math.abs(got - truth) < .01); console.log('sky', truth.toFixed(3), got.toFixed(3), 'LAI', L.lai(truth).lai.toFixed(2), L.lai(got).lai.toFixed(2));
}
A(!L.skyThreshold(img(20000, 1, SKY, DARK, 20, [.95, 1.05]).px).separable, 'plain sky must be refused');
A(!L.skyThreshold(img(20000, 0, SKY, DARK, 20, [.85, 1.05]).px).separable, 'solid canopy must be refused');
// random leaves of known LAI: gap = exp(-G·LAI/cos)
for (const x of [.5, 1, 3]) A(Math.abs(L.lai(Math.exp(-.5 * x / Math.cos(57.5 * Math.PI / 180))).lai - x) < 1e-9);
A(L.lai(0).saturated && L.lai(1).lai === 0 && L.lai(NaN) === null);
// height: plant of h at distance d seen from H
for (const [H, d, h] of [[1.5, 2, .4], [1.5, 2, 1.5], [1.5, 4, 3.2], [1.6, 10, 12]]) {
  const r = 180 / Math.PI, base = Math.atan2(d, H) * r, top = Math.atan2(d, H - h) * r, o = L.height(H, base, top);
  A(Math.abs(o.h - h) < 1e-9 && Math.abs(o.d - d) < 1e-9); console.log('height', h, '±' + o.err.toFixed(2));
}
A(L.height(1.5, 60, 50) === null && L.height(1.5, null, 90) === null);
A(L.tilt(0, 0) === 0 && Math.abs(L.tilt(90, 0) - 90) < 1e-9 && L.tilt(null, 0) === null);
console.log('all lab-core checks passed');
