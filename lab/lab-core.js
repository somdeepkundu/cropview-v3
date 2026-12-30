/* CropView Lab: canopy measurements from a phone photo. Pure functions, browser + Node.
 *
 * COVER   share of green pixels, camera straight down.
 * LAI     Beer-Lambert at a view angle of 57.5° from vertical, where the leaf
 *         projection G is close to 0.5 whatever the leaf angles are:
 *           LAI = -ln(gap) · cos(57.5°) / 0.5  =  -1.075 · ln(gap)
 *         "Effective" LAI: leaves are assumed randomly spread, so clumped or row
 *         canopies read low. Looking down it sees green area only; looking up it
 *         also counts stems and branches.
 * HEIGHT  two tilts from one standing point (tilt from nadir, 90° = horizon):
 *           d = H·tan(base)      h = H - d / tan(top)
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.LabCore = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const D = Math.PI / 180;
  const LAI_ANGLE = 57.5, LAI_K = Math.cos(LAI_ANGLE * D) / 0.5;
  const MIN_GAP = 0.01;                    // below 1 % gap a photo can't tell LAI 5 from LAI 8

  /* Unrounded tilt from nadir; null on a missing reading, never a made-up number. */
  function tilt(beta, gamma) {
    if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return null;
    return Math.acos(Math.min(1, Math.max(-1, Math.cos(beta * D) * Math.cos(gamma * D)))) / D;
  }

  /* Otsu split of a 256-bin histogram: threshold bin and the two class means. */
  function otsu(hist) {
    let n = 0, sum = 0;
    for (let i = 0; i < 256; i++) { n += hist[i]; sum += i * hist[i]; }
    let w = 0, s = 0, best = -1, from = 0, to = 0, lo = 0, hi = 0;
    for (let i = 0; i < 255; i++) {
      w += hist[i]; s += i * hist[i];
      if (!w || w === n) continue;
      const m0 = s / w, m1 = (sum - s) / (n - w), v = w * (n - w) * (m0 - m1) ** 2;
      // an empty valley gives equal scores over many bins: take its middle
      if (v > best * (1 + 1e-12)) { best = v; from = to = i; lo = m0; hi = m1; }
      else if (v >= best * (1 - 1e-12)) to = i;
    }
    return { bin: (from + to) / 2, lo, hi };
  }

  /* Excess green 2g-r-b on chromatic coordinates, -1..2, so brightness cancels. */
  const exg = (r, g, b) => { const s = r + g + b; return s < 30 ? 0 : (2 * g - r - b) / s; };
  const X0 = -0.5, XW = 1.5;               // ExG range covered by the histogram

  /* Threshold for green. Otsu always splits in two, so on a full canopy it would
     call half of the leaves "soil", and on bare soil half of the soil "green".
     Keeping it between 0.05 and 0.15 stops both. */
  function greenThreshold(px) {
    const h = new Float64Array(256);
    for (let i = 0; i < px.length; i += 4) {
      const x = (exg(px[i], px[i + 1], px[i + 2]) - X0) / XW;
      h[Math.min(255, Math.max(0, Math.floor(x * 256)))]++;
    }
    const o = otsu(h);
    // Both halves nearly the same green: one surface plus camera noise, nothing to split.
    if ((o.hi - o.lo) / 256 * XW < 0.12) return 0.10;
    return Math.min(0.15, Math.max(0.05, X0 + XW * (o.bin + 1) / 256));
  }
  /* Threshold for sky (blue channel: leaves absorb blue, sky does not).
     separable=false means the frame has no clear sky/leaf contrast. */
  function skyThreshold(px) {
    const h = new Float64Array(256);
    for (let i = 0; i < px.length; i += 4) h[px[i + 2]]++;
    const o = otsu(h);
    return { t: Math.min(230, Math.max(60, o.bin + 1)), separable: o.hi - o.lo >= 50 };
  }
  /* kind 'green' or 'sky' → { share, mask } where mask=1 is a green / sky pixel. */
  function classify(px, kind, t) {
    const n = px.length / 4, mask = new Uint8Array(n);
    let c = 0;
    for (let i = 0; i < n; i++) {
      const j = i * 4, hit = kind === 'sky' ? px[j + 2] >= t : exg(px[j], px[j + 1], px[j + 2]) >= t;
      if (hit) { mask[i] = 1; c++; }
    }
    return { share: n ? c / n : null, mask };
  }

  /* angle = view angle from the vertical, at the centre of the photo */
  function lai(gap, angle = LAI_ANGLE) {
    if (!Number.isFinite(gap) || gap < 0 || gap > 1) return null;
    const k = Math.cos(angle * D) / 0.5, saturated = gap < MIN_GAP;
    return { lai: Math.max(0, -Math.log(Math.max(gap, MIN_GAP)) * k), saturated };
  }

  /* ± is for errDeg in each tilt and errH metres in the camera height. */
  function height(H, base, top, errDeg = 1, errH = 0.05) {
    if (![H, base, top].every(Number.isFinite) || H <= 0) return null;
    if (base < 5 || base > 85 || top <= base || top > 170) return null;
    const f = (h, b, t) => h - h * Math.tan(b * D) / Math.tan(t * D);
    const h = f(H, base, top);
    const e = Math.hypot(f(H, base + errDeg, top) - h, f(H, base, top + errDeg) - h, f(H + errH, base, top) - h);
    return { h, d: H * Math.tan(base * D), err: e };
  }

  /* Half-width in pixels of a view of ±deg around the photo centre (pinhole). */
  const halfPx = (longSide, deg, fovLong = 65) => longSide / 2 / Math.tan(fovLong / 2 * D) * Math.tan(deg * D);

  function stats(v) {
    const n = v.length; if (!n) return null;
    const mean = v.reduce((a, b) => a + b, 0) / n;
    return { n, mean, sd: n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null };
  }
  const median = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  return { LAI_ANGLE, LAI_K, MIN_GAP, tilt, otsu, exg, greenThreshold, skyThreshold, classify, lai, height, halfPx, stats, median };
});
