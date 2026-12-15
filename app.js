// Shamba Signal frontend. Loaded as an ES module from index.html.
// No climate values are shown until real data sources are connected: the map shows
// county outlines only, and the county card says plainly that no data is available.

const { counties } = await (await fetch('data/counties.json')).json();

// Initial view is roughly Kenya; it is refit to the boundary file once that loads.
const leafletMap = L.map('map', { scrollWheelZoom: false }).setView([0.2, 37.9], 6);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(leafletMap);

// Debug handle for headless browser checks; not used by the app itself.
window.shambaDebug = { map: leafletMap };

let selected = null;
let boundaryLayers = [];
let selectedBoundary = null;
let chatHistory = [];
let chatSending = false;

// County names from boundaries, chat text and the list are compared ignoring case, accents and punctuation.
const normalizeCountyName = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, '')
    .replace(/-/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const boundaryAliases = { 'elegeyo marakwet': 'Elgeyo-Marakwet' }; // upstream spelling in counties.topojson
function countyNameFor(name) {
  const key = normalizeCountyName(name);
  return boundaryAliases[key] || counties.find((n) => normalizeCountyName(n) === key) || null;
}

const boundaryStyle = (active) => ({
  color: active ? '#285c43' : '#ffffff',
  weight: active ? 2.8 : 1.4,
  fillColor: active ? '#9fc3ad' : '#d6dfd8',
  fillOpacity: active ? 0.75 : 0.45,
});

function selectBoundary(layer) {
  selectedBoundary = layer;
  boundaryLayers.forEach((item) => {
    const active = item === layer;
    item.getElement()?.classList.toggle('is-selected', active);
    item.setStyle(boundaryStyle(active));
  });
}

// Vendored, pinned copy; provenance in data/boundaries/counties.source.json.
async function loadCountyBoundaries() {
  try {
    const res = await fetch('data/boundaries/counties.topojson');
    if (!res.ok) throw Error('boundary file returned ' + res.status);
    const topo = await res.json();
    const geojson = topojson.feature(topo, topo.objects[Object.keys(topo.objects)[0]]);
    const countyLayer = L.geoJSON(geojson, {
      style: () => boundaryStyle(false),
      onEachFeature: (feature, layer) => {
        const name = countyNameFor(feature.properties?.name);
        layer.options.className = 'county-shape';
        layer.bindTooltip(name || feature.properties?.name || 'Kenya county');
        boundaryLayers.push(layer);
        layer.on('mouseover', () => {
          layer.setStyle(boundaryStyle(true));
          layer.bringToFront();
        });
        layer.on('mouseout', () => layer.setStyle(boundaryStyle(layer === selectedBoundary)));
        layer.on('click', () => {
          if (!name) return console.warn('Boundary feature has no matching county in data/counties.json:', feature.properties);
          selectBoundary(layer);
          choose(name);
          leafletMap.fitBounds(layer.getBounds(), { padding: [25, 25] });
        });
      },
    }).addTo(leafletMap);
    leafletMap.fitBounds(countyLayer.getBounds(), { padding: [24, 24] });
  } catch (e) {
    console.warn('County boundary layer unavailable', e);
    toast('County boundaries could not be loaded');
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
          document.getElementById('focus-note').textContent =
            'Shape loaded from ' + f.name + '. No climate data is connected for it.';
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

function choose(name) {
  selected = name;
  const selectedPrompt = document.querySelector('[data-action="selected"]');
  if (selectedPrompt) selectedPrompt.textContent = 'What data is there for ' + name + '?';
  document.getElementById('focus-name').textContent = name;
  document.getElementById('focus-badge').textContent = 'NO DATA YET';
  document.getElementById('focus-note').textContent =
    'Rainfall, soil and forecast indicators for ' + name + ' are not connected yet, so no values or recommendations are shown.';
  toast(name + ' selected');
}

function toast(t) {
  const e = document.getElementById('toast');
  e.textContent = t;
  e.classList.add('show');
  setTimeout(() => e.classList.remove('show'), 1500);
}

// Chat: a county named in the message moves the map to it before asking.
function countyMentioned(message) {
  const text = normalizeCountyName(message);
  const hits = counties.filter((name) => {
    const normalized = normalizeCountyName(name);
    return new RegExp('(?:^|[^a-z])' + normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[^a-z])').test(text);
  });
  return hits.length === 1 ? hits[0] : null;
}
function focusCounty(name) {
  choose(name);
  const shape = boundaryLayers.find((layer) => normalizeCountyName(layer.getTooltip()?.getContent()) === normalizeCountyName(name));
  if (shape) {
    selectBoundary(shape);
    leafletMap.flyToBounds(shape.getBounds(), { padding: [25, 25], duration: 0.8 });
  }
}

function workflowRow(label, value) {
  const row = document.createElement('div');
  row.className = 'workflow-row';
  const title = document.createElement('span');
  title.className = 'workflow-label';
  title.textContent = label;
  const detail = document.createElement('span');
  detail.className = 'workflow-value';
  detail.textContent = value;
  row.append(title, detail);
  return row;
}
function appendWorkflowCard(message, data) {
  if (!data.region && !data.insight && !data.actionItems) return;
  const card = document.createElement('div');
  card.className = 'workflow-card';
  if (data.region?.name) {
    const region = document.createElement('div');
    region.className = 'workflow-region';
    const label = document.createElement('span');
    label.textContent = 'Selected region · ' + data.region.name;
    const focus = document.createElement('button');
    focus.className = 'workflow-focus';
    focus.type = 'button';
    focus.textContent = 'Focus map';
    focus.onclick = () => focusCounty(data.region.name);
    region.append(label, focus);
    card.append(region);
  }
  if (data.insight) card.append(workflowRow(data.insight.label || 'Data', data.insight.value || 'Not available'));
  const source = (data.sources || []).map((item) => [item.name, item.type, item.period].filter(Boolean).join(' · ')).join(' | ');
  card.append(workflowRow('Data source', source || 'None connected yet'));
  for (const item of data.actionItems || []) card.append(workflowRow(item.label || 'Next step', item.detail || ''));
  message.append(card);
}

async function answer(q) {
  if (chatSending) return;
  const mentioned = countyMentioned(q);
  if (mentioned) focusCounty(mentioned);
  chatSending = true;
  const m = document.getElementById('messages');
  const u = document.createElement('div');
  u.className = 'msg user';
  u.textContent = q;
  m.appendChild(u);
  const pending = document.createElement('div');
  pending.className = 'msg bot';
  pending.textContent = 'Checking what data is available…';
  m.appendChild(pending);
  const sendButton = document.getElementById('send');
  sendButton.disabled = true;
  m.scrollTop = m.scrollHeight;
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: q, county: selected, history: chatHistory.slice(-8) }),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Chat request failed');
    pending.replaceChildren();
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = 'SHAMBA · ' + (data.mode === 'claude' ? 'CLAUDE' : data.mode === 'ai' ? 'AI' : 'MOCK') + ' WORKFLOW';
    pending.appendChild(tag);
    const text = document.createElement('span');
    text.textContent = data.reply;
    pending.appendChild(text);
    if (data.fallback) {
      const meta = document.createElement('div');
      meta.className = 'recmeta';
      meta.textContent = 'AI provider unavailable; canned reply';
      pending.appendChild(meta);
    }
    appendWorkflowCard(pending, data);
    chatHistory.push({ role: 'user', content: q }, { role: 'assistant', content: data.reply });
    chatHistory = chatHistory.slice(-8);
  } catch (e) {
    pending.textContent = e.message || 'Could not reach chat service. Check connection and retry.';
  } finally {
    chatSending = false;
    sendButton.disabled = false;
    m.scrollTop = m.scrollHeight;
  }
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
document.querySelectorAll('.quick button').forEach(
  (b) =>
    (b.onclick = () =>
      answer(
        b.dataset.action === 'selected'
          ? selected
            ? `What data is available for ${selected}?`
            : 'What data is available?'
          : b.dataset.q,
      )),
);

loadCountyBoundaries();

// Chat drawer (medium and small screens).
const shell = document.querySelector('.shell');
const openChat = document.getElementById('open-chat');
const closeChat = document.getElementById('close-chat');
const chatInput = document.getElementById('prompt');
openChat.onclick = () => {
  shell.classList.add('chat-open');
  openChat.setAttribute('aria-expanded', 'true');
  chatInput.focus();
};
closeChat.onclick = () => {
  shell.classList.remove('chat-open');
  openChat.setAttribute('aria-expanded', 'false');
  openChat.focus();
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    shell.classList.remove('chat-open');
    openChat.setAttribute('aria-expanded', 'false');
  }
});
