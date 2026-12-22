import profiles from '../data/profiles.json';
import { I } from '../data/icons.js';
import { tours, tourBy } from '../data/tours.js';
import { $, appear } from './ui.js';
const fmt = (n, d = 1) => n.toLocaleString('de-DE', { maximumFractionDigits: d });
const url = (id) =>
  $('[data-plan="' + id + '"]')
    .closest('article')
    .querySelector('.picture').href;
// Tourenrechner
const course = $('#course'),
  other = $('#other'),
  pace = $('#pace'),
  distance = $('#distance'),
  breaks = $('#breaks'),
  startTime = $('#start-time');
const opt = (t) => `<option value="${t.id}">${t.name} · ${fmt(t.km, 2)} km</option>`;
const imported = $('#track'),
  gpxMsg = $('#gpx-msg');
let localTrack = null,
  planText = '',
  fileRun = 0;
function choices() {
  course.innerHTML =
    tours.map(opt).join('') +
    '<option value="free">Eigene Distanz</option>' +
    (localTrack ? '<option value="gpx">Eigene GPX-Strecke</option>' : '');
}
function setCompare() {
  const old = other.value;
  const same = tours.find((t) => t.id !== course.value && t.sport === tourBy(course.value)?.sport);
  other.innerHTML =
    tours
      .filter((t) => t.id !== course.value)
      .map(opt)
      .join('') + (localTrack && course.value !== 'gpx' ? opt(localTrack) : '');
  if (same) other.value = same.id;
  else if ([...other.options].some((o) => o.value === old)) other.value = old;
  else if (course.value === 'muenchen') other.value = 'tannheim';
}
const clock = (n) => [Math.floor((n % 1440) / 60), n % 60].map((n) => String(n).padStart(2, '0')).join(':');
const duration = (mins) =>
  [mins >= 60 ? Math.floor(mins / 60) + ' h' : '', mins % 60 || !mins ? (mins % 60) + ' min' : '']
    .filter(Boolean)
    .join(' ');
function calculate() {
  const km = course.value === 'gpx' && localTrack ? localTrack.km : distance.valueAsNumber,
    rest = breaks.valueAsNumber,
    speed = Number(pace.value);
  const valid =
    startTime.value &&
    Number.isFinite(rest) &&
    Number.isFinite(km) &&
    km >= 0.01 &&
    km <= 20000 &&
    breaks.validity.valid;
  const time = Math.round((km / speed) * 60),
    total = time + rest;
  const [h, m] = startTime.value.split(':').map(Number);
  const arrival = h * 60 + m + total,
    days = Math.floor(arrival / 1440);
  const extra = days > 0 ? '+' + days + (days === 1 ? ' Tag' : ' Tage') : '';
  const second = other.value === 'gpx' ? localTrack : tourBy(other.value);
  if ($('#point')) $('#point').oninput();
  $('#speed').textContent = fmt(speed) + ' km/h · ' + durationPace(speed);
  pace.setAttribute('aria-valuetext', fmt(speed) + ' Kilometer pro Stunde');
  $('#download').disabled = !valid;
  if (!valid) {
    $('#summary').innerHTML =
      '<p>Bitte gib eine Strecke von 0,01 bis 20.000 km, eine Startzeit und 0 bis 1.440 ganze Pausenminuten ein.</p>';
    $('#difference').textContent = '';
    planText = '';
    return;
  }
  $('#summary').innerHTML =
    `<strong>${clock(arrival)}</strong><b>Uhr ${extra}</b><p>${duration(time)} in Bewegung · ${duration(total)} gesamt</p>`;
  const delta = Math.round((second.km / speed) * 60) - time;
  $('#difference').textContent =
    duration(total + delta) +
    ' gesamt · ' +
    (!delta ? 'gleich lang' : duration(Math.abs(delta)) + (delta > 0 ? ' länger' : ' kürzer'));
  const label =
    course.value === 'gpx' ? localTrack.file : course.selectedOptions[0].textContent.split(' · ')[0];
  planText = [
    label,
    fmt(km, 2) + ' km bei durchschnittlich ' + fmt(speed) + ' km/h',
    'Start um ' + startTime.value + ' Uhr',
    duration(time) + ' in Bewegung',
    duration(rest) + ' Pause',
    duration(total) + ' insgesamt',
    'Ankunft ca. ' + clock(arrival) + ' Uhr ' + extra,
    '',
    second.name + ' im Vergleich',
    $('#difference').textContent,
    '',
    'Reine Zeitrechnung ohne automatische Berücksichtigung von Steigung und Wetter.',
    tourBy(course.value) ? url(course.value) : 'matthias-kuhn.at',
  ].join('\n');
}
function durationPace(speed) {
  let n = Math.round(3600 / speed);
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0') + ' min/km';
}
export function chooseRoute(id) {
  course.value = id;
  const t = tourBy(id);
  const track = id === 'gpx' ? localTrack : t && profiles[id] ? recordedTrack(t) : null;
  imported.hidden = !track;
  imported.replaceChildren();
  if (track) showTrack(track);
  $('#profile-link').hidden = !track;
  distance.readOnly = id !== 'free';
  if (t) {
    distance.value = t.km;
    pace.value = t.speed;
    breaks.value = t.rest;
    $('#story-ref').innerHTML =
      `<span>${t.tip}</span>` +
      (t.standalone ? '' : `<a class="inline" href="${url(id)}">Zum Bericht ${I('right')}</a>`);
  } else if (id === 'gpx' && localTrack) {
    distance.value = localTrack.km.toFixed(2);
    $('#story-ref').textContent =
      'Die Strecke wird nur in diesem Tab verarbeitet. Beim Neuladen wird sie entfernt.';
  } else {
    distance.value = 20;
    $('#story-ref').textContent = 'Du kannst die Strecke, das Tempo und die Pausen frei wählen.';
  }
  setCompare();
  calculate();
  appear($('#summary'));
}
course.onchange = () => {
  chooseRoute(course.value);
  if (course.value === 'free') {
    distance.focus();
    distance.select();
  }
};
[pace, breaks, distance, startTime, other].forEach((el) => el.addEventListener('input', calculate));
other.onchange = calculate;
$('#download').onclick = () => {
  if (!planText) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([planText], { type: 'text/plain;charset=utf-8' }));
  link.download = 'mein-zeitplan.txt';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
};
// Strecken aus GPX-Dateien werden ausschließlich im aktuellen Tab verarbeitet.
const rad = Math.PI / 180;
function separation(a, b) {
  const s =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, s)));
}
function parseGPX(raw, name) {
  if (!raw || /<!DOCTYPE|<!ENTITY/i.test(raw))
    throw Error('Bitte wähle eine GPX-Datei ohne externe Definitionen.');
  const xml = new DOMParser().parseFromString(raw, 'application/xml');
  if (xml.documentElement.localName !== 'gpx' || xml.querySelector('parsererror'))
    throw Error('Die Datei ist kein lesbares GPX-Dokument.');
  const elements = (root, key) => Array.from(root.getElementsByTagNameNS('*', key));
  let groups = elements(xml, 'trkseg')
    .map((seg) => elements(seg, 'trkpt'))
    .filter((x) => x.length > 1);
  if (!groups.length)
    groups = elements(xml, 'rte')
      .map((r) => elements(r, 'rtept'))
      .filter((x) => x.length > 1);
  const count = groups.reduce((n, g) => n + g.length, 0);
  if (!count) throw Error('In der Datei fehlt ein Track oder eine Route mit mindestens zwei Punkten.');
  if (count > 75000)
    throw Error('Dieser Track hat mehr als 75.000 Punkte. Bitte wähle eine kürzere Strecke.');
  let km = 0,
    up = 0,
    down = 0,
    hasElev = true,
    min = Infinity,
    max = -Infinity,
    xmin = Infinity,
    xmax = -Infinity,
    ymin = Infinity,
    ymax = -Infinity;
  const points = [];
  for (const seg of groups) {
    let prev = null;
    for (const node of seg) {
      const latS = node.getAttribute('lat')?.trim(),
        lonS = node.getAttribute('lon')?.trim();
      const lat = Number(latS),
        lon = Number(lonS);
      if (!latS || !lonS || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))
        throw Error('Ein Streckenpunkt enthält ungültige Koordinaten.');
      const val = elements(node, 'ele')[0]?.textContent.trim();
      const ele = val ? Number(val) : NaN;
      if (!Number.isFinite(ele) || Math.abs(ele) > 20000) hasElev = false;
      const p = { lat, lon, ele, move: !prev };
      if (prev) {
        km += separation(prev, p);
        if (hasElev) {
          up += Math.max(0, ele - prev.ele);
          down += Math.max(0, prev.ele - ele);
        }
      }
      if (hasElev) {
        min = Math.min(min, ele);
        max = Math.max(max, ele);
      }
      const origin = points[0] || p;
      p.x = (((lon - origin.lon + 540) % 360) - 180) * Math.cos(origin.lat * rad);
      p.y = origin.lat - lat;
      p.dist = km;
      xmin = Math.min(xmin, p.x);
      xmax = Math.max(xmax, p.x);
      ymin = Math.min(ymin, p.y);
      ymax = Math.max(ymax, p.y);
      points.push(p);
      prev = p;
    }
  }
  if (km < 0.01 || km > 20000)
    throw Error('Die Tracklänge liegt außerhalb des Bereichs von 0,01 bis 20.000 km.');
  const scale = Math.min(416 / Math.max(1e-8, xmax - xmin), 200 / Math.max(1e-8, ymax - ymin));
  points.forEach((p) => {
    p.mx = 222 + (p.x - (xmin + xmax) / 2) * scale;
    p.my = 112 + (p.y - (ymin + ymax) / 2) * scale;
    p.px = 12 + (p.dist / km) * 420;
    p.py = hasElev ? 104 + (max === min ? 0 : 85 - (170 * (p.ele - min)) / (max - min)) : 105;
  });
  return {
    id: 'gpx',
    name: 'Eigene GPX-Strecke',
    file: name,
    km,
    up,
    down,
    hasElev,
    points,
    min,
    max,
    segments: groups.length,
  };
}
// Only canvas positions, relative distance and rounded heights are public.
// Each visible fragment starts a new path, including in the elevation chart.
function recordedTrack(tour) {
  const segments = profiles[tour.id];
  const points = segments.flatMap((line) =>
    line.map(([mx, my, fraction, ele], i) => ({
      mx, my, ele, move: i === 0,
      dist: (tour.km * fraction) / 1000,
      px: 12 + (420 * fraction) / 1000,
    })),
  );
  const heights = points.map((p) => p.ele);
  const min = Math.min(...heights);
  const max = Math.max(...heights);
  for (const p of points) p.py = 189 - (170 * (p.ele - min)) / Math.max(1, max - min);
  return { ...tour, file: tour.name, hasElev: true, min, max, points, segments: segments.length };
}
function trackSVG(t, profile = false) {
  const key = profile ? 'profile' : 'map',
    x = profile ? 'px' : 'mx',
    y = profile ? 'py' : 'my';
  const pts = t.points.filter(
    (p, i, arr) => p.move || i % Math.ceil(arr.length / 3200) === 0 || !arr[i + 1] || arr[i + 1].move,
  );
  const segments = [];
  for (const p of pts) {
    if (p.move) segments.push([]);
    segments.at(-1).push(p);
  }
  let path = '', area = '';
  for (const line of segments) {
    const d = 'M' + line.map((p) => p[x].toFixed(2) + ' ' + p[y].toFixed(2)).join('L');
    path += d;
    if (profile) area += d + 'L' + line.at(-1)[x] + ' 205H' + line[0][x] + 'Z';
  }
  const last = pts.at(-1);
  return `<svg aria-label="${profile ? 'Höhenprofil' : 'Streckenverlauf'}" role="img" viewBox="0 0 444 224">
 <path d="M12 13H432M12 61H432M12 109H432M12 157H432M12 205H432" stroke="#28516a" fill="none"/>
 ${area ? `<path d="${area}" fill="#64c8f3" opacity=".14"/>` : ''}
 <path d="${path}" pathLength="1" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" fill="none"/>
 ${t.id === 'gpx' ? `<circle r="5" cx="${last[x]}" cy="${last[y]}" fill="#081d2e" stroke="white" stroke-width="2"/>` : ''}
 <circle id="${key}-marker" r="7" stroke="white" fill="#1e6f98" stroke-width="3"/></svg>`;
}
function showTrack(t) {
  const local = t.id === 'gpx';
  const note = local
    ? 'Streckenskizze ohne Kartenbasis. Entfernungen zwischen aufgezeichneten Punkten, Höhenmeter aus ungeglätteten Messwerten.'
    : 'Start, Ziel und einzelne Abschnitte sind ausgeblendet. Die Zeit gilt für die gesamte Strecke. Kilometer und Höhen sind Näherungswerte.';
  imported.innerHTML = `<div><h3></h3><small id="track-info"></small>${trackSVG(t)}</div>
 <div><h3>Höhenprofil</h3>${t.hasElev ? trackSVG(t, true) : '<p>Keine vollständigen Höhendaten im Track.</p>'}
 <input type="range" min="0" max="${t.points.length - 1}" value="0" step="1" id="point" aria-label="Position auf der Strecke">
 <output id="where" for="point"></output></div>
 <small class="track-note">${note}</small>
 ${local ? `<button id="forget" class="inline">${I('x')} GPX entfernen</button>` : ''}`;
  $('h3', imported).textContent = t.file;
  $('#track-info').textContent = local
    ? fmt(t.km, 2) + ' km · ' + t.segments + (t.segments === 1 ? ' Abschnitt' : ' Abschnitte') +
      (t.hasElev ? ' · ' + fmt(t.up, 0) + ' m bergauf · ' + fmt(t.down, 0) + ' m bergab' : '')
    : fmt(t.km) + ' km gesamt · ' + fmt(t.min) + '–' + fmt(t.max) + ' m im Ausschnitt';
  const pos = $('#point');
  pos.oninput = () => {
    const p = t.points[Number(pos.value)];
    for (const [key, x, y] of [
      ['map', 'mx', 'my'],
      ['profile', 'px', 'py'],
    ]) {
      const dot = $('#' + key + '-marker');
      if (dot) {
        dot.setAttribute('cx', p[x]);
        dot.setAttribute('cy', p[y]);
      }
    }
    $('#where').textContent =
      fmt(p.dist, local ? 2 : 1) +
      ' km' +
      (t.hasElev ? ' · ' + fmt(p.ele, 0) + ' m Höhe' : '') +
      ' · ' +
      duration(Math.round((60 * p.dist) / Number(pace.value))) +
      ' in Bewegung';
    pos.setAttribute('aria-valuetext', $('#where').textContent);
  };
  pos.oninput();
  const profile = $('#profile-marker')?.ownerSVGElement;
  if (profile) {
    profile.classList.add('profile');
    const selectAt = (event) => {
      const matrix = profile.getScreenCTM();
      if (!matrix) return;
      const x = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()).x;
      let lo = 0,
        hi = t.points.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (t.points[mid].px < x) lo = mid + 1;
        else hi = mid;
      }
      if (lo > 0 && x - t.points[lo - 1].px < t.points[lo].px - x) lo--;
      pos.value = lo;
      pos.oninput();
    };
    profile.onpointerdown = selectAt;
    profile.onpointermove = (event) => {
      if (event.pointerType === 'mouse' || event.buttons === 1) selectAt(event);
    };
  }
  if (!local) return;
  $('#forget').onclick = () => {
    fileRun++;
    localTrack = null;
    imported.replaceChildren();
    choices();
    chooseRoute('free');
    gpxMsg.hidden = true;
    course.focus();
  };
}
$('#import').onclick = () => $('#gpx').click();
$('#gpx').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  const run = ++fileRun;
  gpxMsg.hidden = false;
  gpxMsg.textContent = 'Strecke wird gelesen …';
  try {
    if (file.size > 8 * 1024 * 1024) throw Error('Bitte wähle eine GPX-Datei mit maximal 8 MB.');
    const raw = await file.text();
    if (run !== fileRun) return;
    const t = parseGPX(raw, file.name);
    localTrack = t;
    choices();
    chooseRoute('gpx');
    gpxMsg.hidden = true;
    imported.scrollIntoView({ block: 'start' });
  } catch (err) {
    gpxMsg.textContent = err.message;
    gpxMsg.hidden = false;
    gpxMsg.scrollIntoView({ block: 'nearest' });
  }
};
$('.topo').innerHTML = Array.from({ length: 34 }, (_, i) => {
  const r = 65 + i * 20;
  const d = Array.from({ length: 181 }, (_, j) => {
    const a = (j * Math.PI) / 90,
      f =
        r *
        (1 + 0.12 * Math.sin(3 * a + r / 480) + 0.085 * Math.cos(5 * a) + 0.02 * Math.sin(9 * a + r / 120));
    return (
      (j ? 'L' : 'M') +
      (1260 + f * Math.cos(a) * 1.12).toFixed(1) +
      ' ' +
      (382 + f * Math.sin(a) - 0.36 * f * Math.cos(a)).toFixed(1)
    );
  }).join('');
  return '<path d="' + d + 'Z"/>';
}).join('');

choices();
const initial = new URLSearchParams(location.search).get('tour');
chooseRoute(tourBy(initial) ? initial : 'muenchen');
