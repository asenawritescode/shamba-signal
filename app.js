// Shamba Signal frontend. Loaded as an ES module from index.html.
// County names and marker points come from data/counties.json (shared with server.mjs).

const countyData = await (await fetch('data/counties.json')).json();
// Tuple shape [name, lat, lon, synthetic risk class] keeps the map code below compact.
const counties = countyData.counties.map((c) => [c.name, c.lat, c.lon, c.synthetic_risk_class]);
const geo = Object.fromEntries(countyData.counties.map((c) => [c.name, [c.lat, c.lon]]));

const leafletMap = L.map('map', { scrollWheelZoom: false }).setView(geo.Makueni, 6);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(leafletMap);

// Debug handle for headless browser checks; not used by the app itself.
window.shambaDebug = { map: leafletMap };

let selected = 'Makueni';
let activeLayer = 'rain';
let markers = [];
let boundaryLayers = [];
let selectedBoundary = null;
let boundaryMode = false;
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
function countyIndexFor(name) {
  const key = normalizeCountyName(name);
  const canonical = boundaryAliases[key];
  return counties.findIndex(([n]) => (canonical ? n === canonical : normalizeCountyName(n) === key));
}

// SYNTHETIC: the risk class is a hardcoded placeholder from data/counties.json.
function riskFor(n) {
  return counties[countyIndexFor(n)]?.[3] || 'mid';
}
function riskColor(r) {
  return r === 'dry' ? '#edb28b' : r === 'mid' ? '#e8d88d' : '#d9e6c6';
}

function draw() {
  markers.forEach((m) => m.remove());
  markers = [];
  if (boundaryMode) return;
  counties.forEach(([n, , , r], i) => {
    const m = L.circleMarker(geo[n], {
      radius: n === selected ? 8 : 6,
      color: '#fff',
      weight: 2,
      fillColor: n === selected ? '#285c43' : riskColor(r),
      fillOpacity: 1,
    })
      .addTo(leafletMap)
      .bindTooltip(n + ' · synthetic indicator', { className: 'county-tip' });
    m.on('click', () => choose(n, r, i));
    markers.push(m);
  });
}
draw();

const boundaryStyle = (active) => ({
  weight: active ? 2.8 : 1.4,
  fillOpacity: active ? 0.9 : 0.58,
  color: active ? '#285c43' : '#ffffff',
});

// Vendored, pinned copy; provenance in data/boundaries/counties.source.json.
async function loadCountyBoundaries() {
  try {
    const res = await fetch('data/boundaries/counties.topojson');
    if (!res.ok) throw Error('boundary fetch failed');
    const topo = await res.json();
    const object = topo.objects[Object.keys(topo.objects)[0]];
    const geojson = topojson.feature(topo, object);
    const countyLayer = L.geoJSON(geojson, {
      style: (feature) => ({
        color: '#ffffff',
        weight: 1.4,
        fillColor: riskColor(riskFor(feature.properties?.name)),
        fillOpacity: 0.58,
      }),
      onEachFeature: (feature, layer) => {
        const countyIndex = countyIndexFor(feature.properties?.name);
        const countyName = countyIndex >= 0 ? counties[countyIndex][0] : feature.properties?.name || 'Kenya county';
        layer.options.className = 'county-shape';
        layer.bindTooltip(countyName);
        boundaryLayers.push(layer);
        layer.on('mouseover', () => {
          layer.setStyle(boundaryStyle(true));
          layer.bringToFront();
        });
        layer.on('mouseout', () => layer.setStyle(boundaryStyle(layer === selectedBoundary)));
        layer.on('click', () => {
          if (countyIndex >= 0) {
            selectedBoundary = layer;
            boundaryLayers.forEach((item) => item.getElement()?.classList.toggle('is-selected', item === layer));
            layer.setStyle(boundaryStyle(true));
            choose(countyName, counties[countyIndex][3], countyIndex);
          } else {
            console.warn('Boundary feature has no matching county in data/counties.json:', countyName);
          }
          leafletMap.fitBounds(layer.getBounds(), { padding: [25, 25] });
        });
      },
    }).addTo(leafletMap);
    boundaryMode = true;
    markers.forEach((m) => m.remove());
    markers = [];
    leafletMap.fitBounds(countyLayer.getBounds(), { padding: [24, 24] });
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
  const selectedPrompt = document.querySelector('[data-action="selected"]');
  if (selectedPrompt) selectedPrompt.textContent = 'Explain ' + n + ' outlook';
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
  activeLayer = v;
  toast('Showing ' + (v === 'rain' ? 'rainfall outlook' : v === 'heat' ? 'heat stress' : 'soil moisture') + ' · synthetic layer');
  markers.forEach((m, i) => {
    const r =
      v === 'rain'
        ? counties[i][3]
        : v === 'heat'
          ? i % 4 === 0 ? 'dry' : i % 3 === 0 ? 'mid' : 'low'
          : i % 5 === 0 ? 'dry' : i % 3 === 0 ? 'mid' : 'low';
    m.setStyle({ fillColor: counties[i][0] === selected ? '#285c43' : riskColor(r) });
  });
};

async function answer(q) {
  if (chatSending) return;
  chatSending = true;
  const m = document.getElementById('messages');
  const u = document.createElement('div');
  u.className = 'msg user';
  u.textContent = q;
  m.appendChild(u);
  const pending = document.createElement('div');
  pending.className = 'msg bot';
  pending.textContent = 'Checking the selected indicators…';
  m.appendChild(pending);
  const sendButton = document.getElementById('send');
  sendButton.disabled = true;
  m.scrollTop = m.scrollHeight;
  const rainfallText = document.getElementById('focus-rain').textContent;
  const rainfallNumber = Number(rainfallText.replace('%', '').replace('−', '-'));
  const context = {
    county: selected,
    layer: activeLayer,
    rainfallAnomaly: Number.isFinite(rainfallNumber) ? rainfallNumber : null,
    riskCategory: document.getElementById('focus-badge').textContent.toLowerCase().replaceAll(' ', ' '),
    heatRisk: document.getElementById('heat').textContent.toLowerCase(),
    confidence: Number.parseInt(document.getElementById('confidence').textContent, 10),
  };
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: q, county: selected, context, history: chatHistory.slice(-8) }),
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
    const meta = document.createElement('div');
    meta.className = 'recmeta';
    const sourceLabel = (data.sources || []).map((x) => x.name + ' · ' + x.type).join(' | ');
    meta.textContent = (data.fallback ? 'Provider unavailable; using mock reply · ' : '') + (sourceLabel || 'Synthetic demo context');
    pending.appendChild(meta);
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
      answer(b.dataset.action === 'selected' ? `Explain the ${activeLayer} outlook for ${selected}.` : b.dataset.q)),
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

// Chat actions use the same selected county and boundary layer as map clicks.
const answerWithSelectedRegion = answer;
function countyMentioned(message) {
  const text = normalizeCountyName(message);
  const hits = counties
    .map((row) => row[0])
    .filter((name) => {
      const normalized = normalizeCountyName(name);
      return new RegExp('(?:^|[^a-z])' + normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[^a-z])').test(text);
    });
  return hits.length === 1 ? hits[0] : null;
}
function focusCountyFromChat(name) {
  const index = Math.max(0, countyIndexFor(name));
  choose(name, riskFor(name), index);
  const shape = boundaryLayers.find(
    (layer) => normalizeCountyName(layer.getTooltip()?.getContent()) === normalizeCountyName(name),
  );
  if (shape) {
    selectedBoundary = shape;
    boundaryLayers.forEach((layer) => {
      const active = layer === shape;
      layer.getElement()?.classList.toggle('is-selected', active);
      layer.setStyle(boundaryStyle(active));
    });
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

// Adds the displayed suggested action to every /api/chat request and keeps the
// parsed response so the workflow card can be drawn after the reply renders.
const fetchBeforeChatContext = window.fetch.bind(window);
let latestChatWorkflow = null;
window.fetch = async function (input, init = {}) {
  const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
  if (!url.endsWith('/api/chat') || typeof init.body !== 'string') return fetchBeforeChatContext(input, init);
  let payload;
  try {
    payload = JSON.parse(init.body);
  } catch {
    return fetchBeforeChatContext(input, init);
  }
  payload.context = { ...(payload.context || {}), suggestedAction: document.getElementById('suggestion').textContent };
  const response = await fetchBeforeChatContext(input, { ...init, body: JSON.stringify(payload) });
  const responseJson = response.json.bind(response);
  response.json = async () => {
    latestChatWorkflow = await responseJson();
    return latestChatWorkflow;
  };
  return response;
};

function appendWorkflowCard(message, data) {
  if (!data.region && !data.insight && !data.sources && !data.actionItems) return;
  const card = document.createElement('div');
  card.className = 'workflow-card';
  const region = document.createElement('div');
  region.className = 'workflow-region';
  const label = document.createElement('span');
  label.textContent = 'Selected region · ' + (data.region?.name || selected);
  const focus = document.createElement('button');
  focus.className = 'workflow-focus';
  focus.type = 'button';
  focus.textContent = 'Focus map';
  focus.onclick = () => focusCountyFromChat(data.region?.name || selected);
  region.append(label, focus);
  card.append(region);
  if (data.insight) card.append(workflowRow(data.insight.label || 'Signal', data.insight.value || 'No value available'));
  for (const item of data.insight?.evidence || []) card.append(workflowRow(item.label || 'Evidence', item.value || 'Not available'));
  const source = (data.sources || []).map((item) => [item.name, item.type, item.period].filter(Boolean).join(' · ')).join(' | ');
  if (source) card.append(workflowRow('Data source', source));
  for (const item of data.actionItems || []) {
    card.append(workflowRow(item.label || 'Next step', item.detail || ''));
  }
  if (data.region?.type === 'county') {
    const note = document.createElement('div');
    note.className = 'workflow-note';
    note.textContent = 'County-level sample signal · not live KADIC/KIAMIS data or a verified forecast.';
    card.append(note);
  }
  message.append(card);
}

answer = async function (q) {
  const county = countyMentioned(q);
  if (county) focusCountyFromChat(county);
  await answerWithSelectedRegion(q);
  const botMessages = document.querySelectorAll('#messages .msg.bot');
  const lastMessage = botMessages[botMessages.length - 1];
  if (lastMessage && latestChatWorkflow && !latestChatWorkflow.error) appendWorkflowCard(lastMessage, latestChatWorkflow);
};
