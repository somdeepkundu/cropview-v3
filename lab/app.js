/* CropView Lab: screens, camera, sensors, storage and export. Maths is in lab-core.js. */
'use strict';
const VERSION = '0.1.0', $ = id => document.getElementById(id), L = LabCore, F = FieldSensors;
const FOV_LONG = 65;                          // assumed view along the photo's long side, as in CropView

const MODES = {
  cover: { name: 'Cover', sub: 'from above', what: 'Green cover', kind: 'green', aim: 0, tol: 12, half: 15,
    how: 'Hold the phone flat, high above the crop, camera straight down.' },
  laid: { name: 'LAI', sub: 'crop, from above', what: 'Leaf area index', kind: 'green', aim: 57.5, tol: 5, half: 10,
    how: 'Look across the rows, not along them. Aim down until the number turns green. Only for green crops.' },
  laiu: { name: 'LAI', sub: 'trees, from below', what: 'Leaf area index', kind: 'sky', aim: 122.5, tol: 5, half: 10,
    how: 'Stand under the leaves and aim up. Best under even cloud or near sunset. Keep the sun out of the box.' },
  height: { name: 'Height', sub: 'two aims', what: 'Plant height',
    how: '' }
};
const S = { mode: 'cover', tilt: null, tiltAt: 0, buf: [], fix: null, fixAt: 0, stream: null, base: null, cur: null, recs: [] };

/* ── small helpers ── */
let tt; function toast(m) { const e = $('toast'); e.textContent = m; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3200); }
const remember = (k, v) => { try { if (v === undefined) return localStorage.getItem('cvlab-' + k); localStorage.setItem('cvlab-' + k, v); } catch (e) { return null; } };
const blobOf = (cv, type, q) => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('Could not save the image')), type, q));
const r2 = (v, n = 2) => v === null || v === undefined ? null : +v.toFixed(n);

/* ── storage: one record per reading, photos as Blobs ── */
const DB = new Promise((ok, no) => { const q = indexedDB.open('cropview-lab', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('readings', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
DB.catch(() => {});
async function db(mode, fn) { const d = await DB; return new Promise((ok, no) => { const t = d.transaction('readings', mode), q = fn(t.objectStore('readings'));
  t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); }

/* ── sensors ── */
const compass = F.createCompass({ onWarn: k => toast(k === 'denied' ? 'Motion sensors are blocked. Allow them in the browser settings.' : 'No tilt reading from this phone yet.') });
function onTilt(e) { const t = L.tilt(e.beta, e.gamma); if (t === null) return;      // hold nothing invented
  const now = performance.now(); S.tilt = t; S.tiltAt = now; S.buf.push([now, t]); while (S.buf.length && now - S.buf[0][0] > 500) S.buf.shift(); }
/* Median of the last half second; null if the sensor went quiet, 'moving' if not steady. */
function steadyTilt() { const now = performance.now();
  if (S.tilt === null || now - S.tiltAt > 1500) return null;
  const v = S.buf.filter(b => now - b[0] <= 500).map(b => b[1]); if (!v.length) return S.tilt;
  return Math.max(...v) - Math.min(...v) > 4 ? 'moving' : L.median(v); }
const gps = F.createGpsSmoother();
function startGps() { if (!navigator.geolocation) return;
  navigator.geolocation.watchPosition(p => { S.fix = gps.push(p.coords); S.fixAt = Date.now(); $('gps').textContent = 'GPS ±' + S.fix.acc.toFixed(0) + ' m'; },
    () => { $('gps').textContent = 'GPS off'; }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }); }
async function startCam() {
  try { if (S.stream) S.stream.getTracks().forEach(t => t.stop());
    S.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
    $('video').srcObject = S.stream; return true;
  } catch (e) { toast('Camera: ' + e.message); return false; } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.stream && S.stream.getVideoTracks()[0].readyState === 'ended') startCam(); });

$('go').onclick = async () => {
  compass.start();                                                                   // first, while the tap still counts
  addEventListener('deviceorientation', onTilt, true); addEventListener('deviceorientationabsolute', onTilt, true);
  startGps();
  if (await startCam()) { $('start').hidden = true; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }
};

/* ── screens ── */
$('modes').innerHTML = Object.entries(MODES).map(([k, m]) => `<button data-m="${k}">${m.name}<small>${m.sub}</small></button>`).join('');
$('modes').onclick = e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); };
function setMode(m) { S.mode = m; S.base = null; remember('mode', m);
  document.querySelectorAll('#modes button').forEach(b => { b.classList.toggle('on', b.dataset.m === m); b.setAttribute('aria-pressed', b.dataset.m === m); });
  const h = m === 'height'; $('box').hidden = h; $('cross').hidden = !h; $('h-wrap').hidden = !h; heightStep(); }
function heightStep() { const h = S.mode === 'height';
  $('how').textContent = !h ? MODES[S.mode].how : S.base === null
    ? 'Step 1 of 2. Stand back about as far as the plant is tall. Put the cross on the base of the plant.'
    : 'Step 2 of 2. Keep the phone in the same place and tilt it up. Put the cross on the top of the plant.';
  $('shoot').textContent = !h ? 'Measure' : S.base === null ? 'Mark base' : 'Mark top'; }
$('camh').value = remember('camh') || 1.5; $('camh').onchange = () => remember('camh', $('camh').value);

(function draw() { requestAnimationFrame(draw);
  const m = MODES[S.mode], v = $('video'), live = S.tilt !== null && performance.now() - S.tiltAt < 1500, lv = $('level');
  $('deg').textContent = live ? Math.round(S.tilt) + '°' : '–°';
  if (!live) { lv.className = 'bad'; $('aim').textContent = 'no tilt signal'; }
  else if (S.mode === 'height') { lv.className = 'ok'; $('aim').textContent = S.base === null ? 'aim at the base' : 'aim at the top'; }
  else { const d = m.aim - S.tilt, ok = Math.abs(d) <= m.tol; lv.className = ok ? 'ok' : '';
    $('aim').textContent = ok ? 'hold steady' : (d > 0 ? 'tilt up' : 'tilt down') + ' to ' + Math.round(m.aim) + '°'; }
  if (m.half && v.videoWidth) { const k = Math.max(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight), s = 2 * boxHalf(v.videoWidth, v.videoHeight) * k + 'px';
    if ($('box').style.width !== s) $('box').style.width = $('box').style.height = s; }
})();
const boxHalf = (w, h) => Math.min(L.halfPx(Math.max(w, h), MODES[S.mode].half, FOV_LONG), Math.min(w, h) / 2);

/* ── measuring ── */
$('shoot').onclick = () => {
  const v = $('video'), m = MODES[S.mode], t = steadyTilt();
  if (!v.videoWidth) return toast('The camera is not ready yet.');
  if (t === null) return toast('No tilt signal. Close and reopen the page, and allow motion sensors.');
  if (t === 'moving') return toast('Hold the phone still, then tap again.');
  if (S.mode === 'height') return shootHeight(t);
  if (Math.abs(t - m.aim) > m.tol) return toast(`Tilt is ${Math.round(t)}°. Bring it to about ${Math.round(m.aim)}° first.`);
  const half = boxHalf(v.videoWidth, v.videoHeight), n = Math.min(480, Math.round(half * 2)), crop = document.createElement('canvas');
  crop.width = crop.height = n;
  const c = crop.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high';
  const photo = grab(v);
  c.drawImage(photo, v.videoWidth / 2 - half, v.videoHeight / 2 - half, half * 2, half * 2, 0, 0, n, n);
  const px = c.getImageData(0, 0, n, n).data; let thr;
  if (m.kind === 'sky') { const s = L.skyThreshold(px); if (!s.separable) return toast('Sky and leaves look too alike here. Make sure both are in the box, away from the sun.'); thr = s.t; }
  else thr = L.greenThreshold(px);
  S.cur = { ...common(t), photo, crop, px, kind: m.kind, auto: thr, thr };
  const r = $('thr'); if (m.kind === 'sky') { r.min = 20; r.max = 250; r.step = 1; } else { r.min = -0.05; r.max = 0.4; r.step = 0.005; } r.value = thr;
  apply(); openResult();
};
function grab(v) { const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); return c; }
function common(t) { const h = compass.state, fresh = S.fix && Date.now() - S.fixAt < 20000;
  return { mode: S.mode, time: new Date().toISOString(), tilt: t, heading: h.signal === 'OK' ? h.heading : null, headingSrc: h.src,
    lat: fresh ? S.fix.lat : null, lon: fresh ? S.fix.lon : null, acc: fresh ? S.fix.acc : null }; }
function apply() { const c = S.cur, n = c.crop.width, res = L.classify(c.px, c.kind, c.thr); c.share = res.share;
  if (c.mode === 'cover') { c.value = res.share * 100; c.sat = false; $('r-val').textContent = c.value.toFixed(0) + ' %'; $('r-sub').textContent = 'green cover'; }
  else { c.gap = c.kind === 'sky' ? res.share : 1 - res.share; const o = L.lai(c.gap, c.kind === 'sky' ? 180 - c.tilt : c.tilt); c.value = o.lai; c.sat = o.saturated;
    $('r-val').textContent = 'LAI ' + (o.saturated ? 'over ' : '') + o.lai.toFixed(1);
    $('r-sub').textContent = o.saturated ? 'too dense to measure further' : (c.gap * 100).toFixed(0) + ' % gaps'; }
  const cv = $('r-img'); cv.width = n * 2 + 8; cv.height = n; const x = cv.getContext('2d'); x.drawImage(c.crop, 0, 0);
  const im = x.createImageData(n, n), on = c.kind === 'sky' ? [80, 170, 255] : [74, 222, 128];
  for (let i = 0; i < res.mask.length; i++) { const j = i * 4, a = res.mask[i], g = (c.px[j] + c.px[j + 1] + c.px[j + 2]) / 3 * .45; for (let k = 0; k < 3; k++) im.data[j + k] = a ? on[k] : g; im.data[j + 3] = 255; }
  x.putImageData(im, n + 8, 0);
  $('r-check').textContent = c.kind === 'sky' ? 'Blue should cover the sky and nothing else.' : 'Bright green should cover the leaves and nothing else.'; }
$('thr').oninput = () => { S.cur.thr = +$('thr').value; apply(); };

function shootHeight(t) { const H = +$('camh').value;
  if (!(H >= 0.2 && H <= 10)) return toast('Enter the camera height, 0.2 to 10 m.');
  if (S.base === null) { if (t < 5 || t > 85) return toast('The base is too close or too far. Aim between 5° and 85°.'); S.base = t; return heightStep(); }
  const o = L.height(H, S.base, t);
  if (!o) return toast('The top must be higher than the base. Aim again.');
  if (o.h <= 0) return toast('That gives a height below zero. Start again from the base.');
  const p = grab($('video')); S.cur = { ...common(t), photo: p, value: o.h, err: o.err, dist: o.d, camH: H, base: S.base, sat: false };
  $('r-val').textContent = o.h.toFixed(2) + ' m'; $('r-sub').textContent = `± ${o.err.toFixed(2)} m · plant ${o.d.toFixed(1)} m away · flat ground assumed`;
  const cv = $('r-img'), k = 640 / Math.max(p.width, p.height); cv.width = p.width * k; cv.height = p.height * k; const x = cv.getContext('2d');
  x.drawImage(p, 0, 0, cv.width, cv.height); x.strokeStyle = '#22d3ee'; x.lineWidth = 2; x.beginPath(); x.moveTo(cv.width / 2 - 20, cv.height / 2); x.lineTo(cv.width / 2 + 20, cv.height / 2); x.moveTo(cv.width / 2, cv.height / 2 - 20); x.lineTo(cv.width / 2, cv.height / 2 + 20); x.stroke();
  openResult(); }

function openResult() { $('r-adjust').hidden = S.cur.mode === 'height'; $('plot').value = remember('plot') || ''; $('ref').value = ''; $('note').value = ''; $('result').hidden = false; $('result').scrollTop = 0; }
function closeResult() { $('result').hidden = true; S.cur = null; S.base = null; heightStep(); }
$('discard').onclick = closeResult;
$('save').onclick = async () => { const c = S.cur; if (!c) return; $('save').disabled = true;
  try { const ref = $('ref').value.trim(), plot = $('plot').value.trim() || 'No plot name'; remember('plot', $('plot').value.trim());
    const rec = { id: 'LAB-' + Date.parse(c.time), time: c.time, plot, mode: c.mode, value: r2(c.value, 3), saturated: c.sat, err: r2(c.err ?? null, 3),
      share: r2(c.share ?? null, 4), gap: r2(c.gap ?? null, 4), auto: r2(c.auto ?? null, 4), thr: r2(c.thr ?? null, 4), tilt: r2(c.tilt, 1), base: r2(c.base ?? null, 1), dist: r2(c.dist ?? null), camH: c.camH ?? null,
      heading: r2(c.heading, 0), headingSrc: c.headingSrc, lat: c.lat, lon: c.lon, acc: r2(c.acc, 1), ref: ref === '' || !isFinite(+ref) ? null : +ref, note: $('note').value.trim(),
      photo: await blobOf(c.photo, 'image/jpeg', .88), mask: c.mode === 'height' ? null : await blobOf($('r-img'), 'image/png') };
    await db('readwrite', s => s.put(rec)); S.recs.push(rec); count(); closeResult(); toast('Saved to ' + plot);
  } catch (e) { toast('Not saved: ' + (e && e.message || e) + '. Free some space, then tap Save again.'); } finally { $('save').disabled = false; } };

/* ── list and export ── */
const count = () => { $('count').textContent = S.recs.length; };
const fmt = r => r.mode === 'cover' ? r.value.toFixed(0) + ' %' : r.mode === 'height' ? r.value.toFixed(2) + ' m' : (r.saturated ? 'over ' : '') + r.value.toFixed(2);
function groups() { const g = new Map(); S.recs.forEach(r => { const k = JSON.stringify([r.plot, r.mode]); (g.get(k) || g.set(k, []).get(k)).push(r); }); return [...g.values()]; }
function drawList() { $('groups').innerHTML = groups().map(rs => { const st = L.stats(rs.map(r => r.value)), m = MODES[rs[0].mode], r0 = rs[0];
    return `<div class="grp"><h2>${F.esc(r0.plot)}</h2><p>${m.what}${r0.mode.startsWith('lai') ? ' (' + m.sub + ')' : ''} · mean <b>${fmt({ ...r0, value: st.mean, saturated: rs.some(r => r.saturated) })}</b> from ${st.n}${st.sd !== null ? ' · spread (SD) ' + st.sd.toFixed(r0.mode === 'cover' ? 0 : 2) : ''}</p>` +
      rs.map(r => `<div class="rd"><span>${new Date(r.time).toLocaleString()} · ${fmt(r)}${r.ref !== null ? ' · ref ' + r.ref : ''}${r.note ? ' · ' + F.esc(r.note) : ''}</span><button data-del="${F.esc(r.id)}">Delete</button></div>`).join('') + '</div>'; }).join('') || '<p>No readings yet. Take 5 to 10 per plot and use the mean.</p>';
  $('export').disabled = $('clear').disabled = !S.recs.length; }
$('list-btn').onclick = () => { drawList(); $('list').hidden = false; }; $('list-x').onclick = () => { $('list').hidden = true; };
$('groups').onclick = async e => { const id = e.target.dataset.del; if (!id || !confirm('Delete this reading and its photo?')) return; await db('readwrite', s => s.delete(id)); S.recs = S.recs.filter(r => r.id !== id); count(); drawList(); };
$('clear').onclick = async () => { if (!confirm(`Delete all ${S.recs.length} readings and photos? Export first if you need them.`)) return; await db('readwrite', s => s.clear()); S.recs = []; count(); drawList(); };

const UNIT = { cover: 'percent', laid: 'm2/m2', laiu: 'm2/m2', height: 'm' }, NAME = { cover: 'green_cover', laid: 'lai_from_above', laiu: 'lai_from_below', height: 'plant_height' };
const COLS = [
  ['id', r => r.id, 'reading id, also the photo name'], ['time_utc', r => r.time, 'when the photo was taken'], ['plot', r => r.plot, 'plot name as typed'],
  ['measurement', r => NAME[r.mode], 'green_cover, lai_from_above, lai_from_below or plant_height'], ['value', r => r.value, 'result'], ['unit', r => UNIT[r.mode], 'unit of value and reference_value'],
  ['reference_value', r => r.ref, 'value typed from another instrument; empty = none'], ['saturated', r => r.saturated, 'true = gap under 1 %, so the real LAI is at least this value'],
  ['error_estimate_m', r => r.err, 'height only: effect of 1 degree in each aim and 5 cm in camera height'], ['green_or_sky_share', r => r.share, 'share of the box marked green (from above) or sky (from below), 0-1'],
  ['gap_fraction', r => r.gap, 'LAI only, 0-1'], ['threshold_auto', r => r.auto, 'ExG threshold (green) or blue level 0-255 (sky) found by the app'], ['threshold_used', r => r.thr, 'after any change by the user'],
  ['tilt_deg_from_nadir', r => r.tilt, '0 = straight down, 90 = horizon, 180 = straight up; height: aim at the top'], ['base_tilt_deg', r => r.base, 'height only: aim at the base'],
  ['distance_m', r => r.dist, 'height only: distance to the plant'], ['camera_height_m', r => r.camH, 'height only, typed by the user'], ['heading_deg', r => r.heading, 'camera direction from north; empty = compass not reliable'],
  ['lat', r => r.lat, 'phone position; empty = no recent GPS'], ['lon', r => r.lon, 'phone position'], ['gps_accuracy_m', r => r.acc, 'GPS accuracy'], ['note', r => r.note, 'note as typed'] ];
$('export').onclick = async () => { const b = $('export'); b.disabled = true; b.textContent = 'Preparing…';
  try { const z = new JSZip(), opt = { compression: 'STORE' };
    z.file('readings.csv', [COLS.map(c => c[0]).join(','), ...S.recs.map(r => COLS.map(c => F.csvCell(c[1](r))).join(','))].join('\n'), { compression: 'DEFLATE' });
    z.file('readings.geojson', JSON.stringify({ type: 'FeatureCollection', features: S.recs.map(r => ({ type: 'Feature', geometry: r.lat === null ? null : { type: 'Point', coordinates: [r.lon, r.lat] }, properties: Object.fromEntries(COLS.map(c => [c[0], c[1](r)])) })) }, null, 1));
    S.recs.forEach(r => { z.file(`photos/${r.id}.jpg`, r.photo, opt); if (r.mask) z.file(`checks/${r.id}.png`, r.mask, opt); });
    z.file('README.txt', ['CropView Lab ' + VERSION + ' (trial, values not yet field-checked)', 'Exported ' + new Date().toISOString(), 'Phone: ' + navigator.userAgent, '',
      'photos/  full photo of each reading', 'checks/  measured box beside the green or sky pixels that were counted', '', 'Columns in readings.csv', ...COLS.map(c => '  ' + c[0] + ': ' + c[2]), '',
      'Method', '  Green: excess green (2g-r-b)/(r+g+b) with an Otsu threshold kept between 0.05 and 0.15.', '  Sky: blue channel with an Otsu threshold.',
      '  LAI = -ln(gap) * cos(view angle) / 0.5, near 57.5 degrees from vertical.', '  Effective LAI: leaves assumed randomly spread, so row crops and clumped canopies read low.', '  From above it counts green leaves only. From below it also counts stems and branches.',
      '  Height = H - H*tan(base)/tan(top), flat ground, upright plant.', `  The measured box assumes a ${FOV_LONG} degree view along the photo's long side.`, '', 'Somdeep Kundu, RuDRA Lab, C-TARA, IIT Bombay. MIT License.'].join('\n'));
    const blob = await z.generateAsync({ type: 'blob' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'CropViewLab_' + new Date().toISOString().slice(0, 10) + '.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast('ZIP ready');
  } catch (e) { toast('Export failed: ' + e.message); } finally { b.disabled = false; b.textContent = 'Export ZIP'; } };

setMode(MODES[remember('mode')] ? remember('mode') : 'cover');
db('readonly', s => s.getAll()).then(r => { S.recs = r; count(); }).catch(() => toast('This browser window cannot store readings. Leave private mode.'));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
