// Shamba Signal frontend. Loaded as an ES module from index.html.
// County names and marker points come from data/counties.json (shared with server.mjs).

const countyData = await (await fetch('data/counties.json')).json();
const counties = countyData.counties.map((c) => [c.name, c.synthetic_risk_class]);
const geo = Object.fromEntries(countyData.counties.map((c) => [c.name, [c.lat, c.lon]]));

const leafletMap = L.map('map', { scrollWheelZoom: false }).setView(geo.Makueni, 6);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(leafletMap);

// Debug handle for headless browser checks; not used by the app itself.
window.shambaDebug = { map: leafletMap };

let selected = 'Makueni';
let markers = [];

const riskColour = (r) => (r === 'dry' ? '#edb28b' : r === 'mid' ? '#e8d88d' : '#d9e6c6');

function draw() {
  markers.forEach((m) => m.remove());
  markers = [];
  counties.forEach(([n, r], i) => {
    const m = L.circleMarker(geo[n], {
      radius: n === selected ? 8 : 6,
      color: '#fff',
      weight: 2,
      fillColor: n === selected ? '#285c43' : riskColour(r),
      fillOpacity: 1,
    })
      .addTo(leafletMap)
      .bindTooltip(n + ' · synthetic indicator', { className: 'county-tip' });
    m.on('click', () => choose(n, r, i));
    markers.push(m);
  });
}
draw();

// Boundary names are matched to data/counties.json ignoring case, spacing and punctuation.
const normName = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '');
const boundaryAliases = { elegeyomarakwet: 'Elgeyo-Marakwet' }; // upstream spelling
function countyIndexFor(boundaryName) {
  const key = normName(boundaryName);
  const canonical = boundaryAliases[key];
  return counties.findIndex(([n]) => (canonical ? n === canonical : normName(n) === key));
}

// Vendored, pinned copy; provenance in data/boundaries/counties.source.json.
async function loadCountyBoundaries() {
  try {
    const res = await fetch('data/boundaries/counties.topojson');
    if (!res.ok) throw Error('boundary fetch failed');
    const topo = await res.json();
    const object = topo.objects[Object.keys(topo.objects)[0]];
    const geojson = topojson.feature(topo, object);
    L.geoJSON(geojson, {
      style: { color: '#668b75', weight: 1, fillColor: '#bdd9ca', fillOpacity: 0.2 },
      onEachFeature: (feature, layer) => {
        const i = countyIndexFor(feature.properties?.name || '');
        const name = i >= 0 ? counties[i][0] : feature.properties?.name || 'Kenya county';
        layer.bindTooltip(name);
        layer.on('click', () => {
          if (i >= 0) choose(counties[i][0], counties[i][1], i);
          else console.warn('Boundary feature has no matching county in data/counties.json:', name);
          leafletMap.fitBounds(layer.getBounds(), { padding: [25, 25] });
        });
      },
    }).addTo(leafletMap);
    toast('County boundaries loaded');
  } catch (e) {
    console.warn('County boundary layer unavailable; showing approximate county markers', e);
    toast('Boundary service unavailable · approximate markers shown');
  }
}

setTimeout(() => leafletMap.invalidateSize(), 100);

document.getElementById('kmlFile').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const xml = new DOMParser().parseFromString(await f.text(), 'text/xml');
    if (xml.querySelector('parsererror')) throw Error('Invalid KML file');
    const gj = toGeoJSON.kml(xml);
    const layer = L.geoJSON(gj, {
      style: { color: '#285c43', weight: 2, fillColor: '#c8e47b', fillOpacity: 0.22 },
      onEachFeature: (feature, lyr) => {
        const name = feature.properties?.name || feature.properties?.Name || 'KML feature';
        lyr.bindTooltip(name);
        lyr.on('click', () => {
          document.getElementById('focus-name').textContent = name;
          document.getElementById('focus-badge').textContent = 'KML FEATURE';
          document.getElementById('suggestion').textContent =
            'Boundary loaded from ' + f.name + '. Climate indicators remain synthetic demo values.';
          toast(name + ' selected from KML');
        });
      },
    }).addTo(leafletMap);
    if (layer.getLayers().length) leafletMap.fitBounds(layer.getBounds(), { padding: [18, 18] });
    toast('KML loaded: ' + f.name);
  } catch (err) {
    toast('Could not read KML: ' + err.message);
  }
  e.target.value = '';
};

// SYNTHETIC: every value below is derived from the list index or the hardcoded risk class.
function choose(n, r, i) {
  selected = n;
  draw();
  if (geo[n]) leafletMap.panTo(geo[n]);
  const delta = 8 + ((i * 7) % 29);
  const conf = 61 + ((i * 11) % 34);
  document.getElementById('focus-name').textContent = n;
  document.getElementById('focus-rain').textContent = '−' + delta + '%';
  document.getElementById('focus-badge').textContent =
    r === 'dry' ? 'DRY SPELL WATCH' : r === 'mid' ? 'SEASONAL WATCH' : 'LOWER RISK';
  document.getElementById('confidence').textContent = conf + '%';
  document.getElementById('confidence-bar').style.width = conf + '%';
  document.getElementById('heat').textContent = r === 'dry' ? 'High' : 'Moderate';
  document.getElementById('heat-bar').style.width = (r === 'dry' ? 76 : r === 'mid' ? 55 : 33) + '%';
  document.getElementById('suggestion').textContent =
    r === 'dry'
      ? 'Consider staggered planting after the next confirmed rainfall. Check local forecast before sowing.'
      : 'Review local forecast and soil moisture before planting; sample conditions appear comparatively favorable.';
  toast(n + ' selected · synthetic sample');
}

function toast(t) {
  const e = document.getElementById('toast');
  e.textContent = t;
  e.classList.add('show');
  setTimeout(() => e.classList.remove('show'), 1500);
}

// SYNTHETIC: heat and soil layers are index-modulo patterns, not data.
document.getElementById('layer').onchange = (e) => {
  const v = e.target.value;
  toast('Showing ' + (v === 'rain' ? 'rainfall outlook' : v === 'heat' ? 'heat stress' : 'soil moisture') + ' · synthetic layer');
  markers.forEach((m, i) => {
    const r =
      v === 'rain'
        ? counties[i][1]
        : v === 'heat'
          ? i % 4 === 0 ? 'dry' : i % 3 === 0 ? 'mid' : 'low'
          : i % 5 === 0 ? 'dry' : i % 3 === 0 ? 'mid' : 'low';
    m.setStyle({ fillColor: counties[i][0] === selected ? '#285c43' : riskColour(r) });
  });
};

async function answer(q) {
  const m = document.getElementById('messages');
  const u = document.createElement('div');
  u.className = 'msg user';
  u.textContent = q;
  m.appendChild(u);
  const pending = document.createElement('div');
  pending.className = 'msg bot';
  pending.textContent = 'Thinking…';
  m.appendChild(pending);
  m.scrollTop = m.scrollHeight;
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: q, county: selected }),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Chat request failed');
    pending.innerHTML =
      '<span class="tag">SHAMBA · ' +
      (data.mode === 'claude' ? 'CLAUDE WORKFLOW' : data.mode === 'ai' ? 'AI WORKFLOW' : 'MOCK WORKFLOW') +
      '</span>';
    const text = document.createElement('span');
    text.textContent = data.reply;
    pending.appendChild(text);
    const meta = document.createElement('div');
    meta.className = 'recmeta';
    meta.textContent =
      data.mode === 'claude'
        ? 'Claude response · synthetic map data; validate locally'
        : data.mode === 'ai'
          ? 'AI response · synthetic map data; validate locally'
          : 'Mock workflow · synthetic demo data';
    pending.appendChild(meta);
  } catch (e) {
    pending.textContent = 'Chat server unavailable. Start the app with npm start and try again.';
  }
  m.scrollTop = m.scrollHeight;
}

document.getElementById('send').onclick = () => {
  const p = document.getElementById('prompt');
  const q = p.value.trim();
  if (q) {
    answer(q);
    p.value = '';
  }
};
document.getElementById('prompt').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    document.getElementById('send').click();
  }
};
document.querySelectorAll('.quick button').forEach((b) => (b.onclick = () => answer(b.dataset.q)));

loadCountyBoundaries();
