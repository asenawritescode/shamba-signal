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

async function loadCountyBoundaries() {
  try {
    const res = await fetch('https://cdn.jsdelivr.net/gh/DebunkTech/kenya-map@main/data/counties.topojson');
    if (!res.ok) throw Error('boundary fetch failed');
    const topo = await res.json();
    const object = topo.objects[Object.keys(topo.objects)[0]];
    const geojson = topojson.feature(topo, object);
    L.geoJSON(geojson, {
      style: { color: '#668b75', weight: 1, fillColor: '#bdd9ca', fillOpacity: 0.2 },
      onEachFeature: (feature, layer) => {
        const props = feature.properties || {};
        const name = props.name || props.NAME || props.COUNTY_NAM || props.county || props.county_name || '';
        layer.bindTooltip(name || 'Kenya county');
        layer.on('click', () => {
          if (name)
            choose(
              name[0] + name.slice(1).toLowerCase(),
              'mid',
              Math.max(0, counties.findIndex((c) => c[0].toLowerCase() === name.toLowerCase())),
            );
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
  renderWardChart();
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

// Values transcribed from a user-provided screenshot; "share" definition unverified.
const wardData = [
  ['Mogotio', 5.67], ['Marigat', 5.52], ['Barwessa', 5.06], ['Lembus', 4.81], ['Mochongoi', 4.68],
  ['Kabarnet', 4.47], ['Mumberes Maji Mazuri', 4.39], ['Lembus Kwen', 4.24], ['Emining', 4.04],
  ['Saimoi Kipsaraman', 3.91], ['Ewalel Chapchap', 3.91], ['Kisanana', 3.82], ['Saimo Soi', 3.79],
  ['Kabartonjo', 3.62], ['Tenges', 3.56],
];
let activeWard = '';

function renderWardChart() {
  const box = document.getElementById('ward-chart');
  if (selected !== 'Baringo') {
    box.innerHTML =
      '<div style="font-size:9px;color:#829087;padding:10px 0">No ward-share values supplied for ' +
      selected +
      '. Load a sourced dataset before comparing wards.</div>';
    return;
  }
  box.innerHTML = wardData
    .map(
      ([n, v], i) =>
        `<button class="wardrow ${activeWard === n ? 'chosen' : ''}" data-ward="${n}" style="width:100%;display:grid;grid-template-columns:18px minmax(0,1fr) 42px;gap:5px;align-items:center;text-align:left;background:white;border:0;border-top:1px solid #edf0e9;padding:6px 2px;cursor:pointer;color:#294234;font:9px 'DM Sans'"><span style="color:#89958c">${i + 1}</span><span><b>${n}</b><i style="display:block;height:3px;background:#e6eee7;margin-top:4px"><i style="display:block;width:${(v / 5.67) * 100}%;height:3px;background:${activeWard === n ? '#d58743' : '#16835b'}"></i></i></span><span style="text-align:right;color:#718078">${v.toFixed(2)}%</span></button>`,
    )
    .join('');
  box.querySelectorAll('[data-ward]').forEach(
    (el) =>
      (el.onclick = () => {
        activeWard = el.dataset.ward;
        renderWardChart();
        leafletMap.setView([-0.45, 35.95], 9);
        toast(activeWard + ' selected · ward point approximate');
      }),
  );
}

renderWardChart();
draw();
loadCountyBoundaries();
