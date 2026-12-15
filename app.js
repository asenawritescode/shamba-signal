// Shamba Signal frontend. County polygons are vendored; forecasts come from Open-Meteo.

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
const forecastByCounty = new Map();
const pointByCounty = new Map();
let activeLayer = 'rain';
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

const boundaryStyle = (active, countyName = null) => ({
  color: active ? '#285c43' : '#ffffff',
  weight: active ? 2.8 : 1.4,
  fillColor: layerColor(countyName),
  fillOpacity: active ? 0.82 : 0.72,
});

function layerValue(forecast) {
  if (!forecast?.daily) return null;
  if (activeLayer === 'heat') {
    const values = forecast.daily.maxTemperatureC.filter(Number.isFinite);
    return values.length ? Math.max(...values) : null;
  }
  return forecast.daily.precipitationMm.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
}
function layerColor(name) {
  if (!name) return '#d6dfd8';
  const value = layerValue(forecastByCounty.get(name));
  if (!Number.isFinite(value)) return '#d6dfd8';
  const values = [...forecastByCounty.values()].map(layerValue).filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return '#d6dfd8';
  const fraction = values.length < 2 ? .5 : Math.max(0, Math.min(1, (value - values[0]) / (values.at(-1) - values[0] || 1)));
  return activeLayer === 'heat'
    ? (fraction < .33 ? '#d9e8d5' : fraction < .66 ? '#f0d99a' : '#e8aa82')
    : (fraction < .33 ? '#f0d99a' : fraction < .66 ? '#a9d3bd' : '#5caa89');
}

function selectBoundary(layer) {
  selectedBoundary = layer;
  boundaryLayers.forEach((item) => {
    const active = item === layer;
    item.getElement()?.classList.toggle('is-selected', active);
    item.setStyle(boundaryStyle(active, item.countyName));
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
      style: (feature) => boundaryStyle(false, countyNameFor(feature.properties?.name)),
      onEachFeature: (feature, layer) => {
        const name = countyNameFor(feature.properties?.name);
        layer.countyName = name;
        if (name) {
          const center = layer.getBounds().getCenter();
          pointByCounty.set(name, { name, lat: center.lat, lon: center.lng });
        }
        layer.options.className = 'county-shape';
        layer.bindTooltip(name || feature.properties?.name || 'Kenya county');
        boundaryLayers.push(layer);
        layer.on('mouseover', () => {
          layer.setStyle(boundaryStyle(true, layer.countyName));
          layer.bringToFront();
        });
        layer.on('mouseout', () => layer.setStyle(boundaryStyle(layer === selectedBoundary, layer.countyName)));
        layer.on('click', () => {
          if (!name) return console.warn('Boundary feature has no matching county in data/counties.json:', feature.properties);
          selectBoundary(layer);
          choose(name);
          leafletMap.fitBounds(layer.getBounds(), { padding: [25, 25] });
        });
      },
    }).addTo(leafletMap);
    leafletMap.fitBounds(countyLayer.getBounds(), { padding: [24, 24] });
    await loadForecasts();
  } catch (e) {
    console.warn('County boundary layer unavailable', e);
    toast('County boundaries could not be loaded');
  }
}

setTimeout(() => leafletMap.invalidateSize(), 100);

async function loadForecasts() {
  const locations = [...pointByCounty.values()];
  const status = document.getElementById('data-status');
  status.textContent = '●  LOADING OPEN FORECAST DATA';
  try {
    const response = await fetch('/api/weather', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locations }) });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Forecast unavailable');
    result.locations.forEach((forecast) => forecastByCounty.set(forecast.name, forecast));
    status.textContent = `●  OPEN-METEO FORECAST · ${result.fetchedAt.slice(0, 10)}`;
    document.getElementById('stat-coverage').textContent = `${forecastByCounty.size} / 47`;
    document.getElementById('stat-updated').textContent = `7-day model forecast · ${new Date(result.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    document.getElementById('map-legend').textContent = 'Open-Meteo forecast · representative points · lower to higher';
    boundaryLayers.forEach((layer) => layer.setStyle(boundaryStyle(layer === selectedBoundary, layer.countyName)));
    if (selected) renderSelectedForecast(selected);
  } catch (error) {
    status.textContent = '●  PUBLIC FORECAST UNAVAILABLE';
    document.getElementById('map-legend').textContent = 'Forecast unavailable · county boundaries remain available';
    document.getElementById('stat-updated').textContent = 'Could not retrieve Open-Meteo data';
  }
}

function renderSelectedForecast(name) {
  const forecast = forecastByCounty.get(name);
  const badge = document.getElementById('focus-badge');
  const note = document.getElementById('focus-note');
  const rain = document.getElementById('stat-rain');
  const temp = document.getElementById('stat-temp');
  if (!forecast?.daily) {
    badge.textContent = 'FORECAST UNAVAILABLE';
    note.textContent = `A public forecast could not be retrieved for ${name}. No values or recommendations are shown.`;
    rain.textContent = temp.textContent = '—';
    return;
  }
  const daily = forecast.daily;
  const total = daily.precipitationMm.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
  const highs = daily.maxTemperatureC.filter(Number.isFinite);
  const peakChance = daily.precipitationProbabilityPct.filter(Number.isFinite);
  const maxTemp = highs.length ? Math.max(...highs) : null;
  rain.textContent = `${total.toFixed(1)} mm`;
  temp.textContent = maxTemp === null ? '—' : `${maxTemp.toFixed(1)}°C`;
  document.getElementById('stat-rain-note').textContent = `${daily.time[0]}–${daily.time.at(-1)} · model forecast`;
  document.getElementById('stat-temp-note').textContent = `Peak rain chance ${peakChance.length ? `${Math.max(...peakChance)}%` : 'unavailable'}`;
  badge.textContent = 'MODEL FORECAST';
  note.textContent = `${name}: ${total.toFixed(1)} mm forecast precipitation${maxTemp === null ? '' : ` and ${maxTemp.toFixed(1)}°C maximum temperature`} from ${daily.time[0]} through ${daily.time.at(-1)}. Forecast at an approximate point derived from the county boundary; not a county average or farm measurement.`;
}

function choose(name) {
  selected = name;
  const selectedPrompt = document.querySelector('[data-action="selected"]');
  if (selectedPrompt) selectedPrompt.textContent = 'What data is there for ' + name + '?';
  document.getElementById('focus-name').textContent = name;
  renderSelectedForecast(name);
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
      body: JSON.stringify({ message: q, county: selected, location: pointByCounty.get(selected), history: chatHistory.slice(-8) }),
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

document.getElementById('layer').addEventListener('change', (event) => {
  activeLayer = event.target.value === 'heat' ? 'heat' : 'rain';
  boundaryLayers.forEach((layer) => layer.setStyle(boundaryStyle(layer === selectedBoundary, layer.countyName)));
  document.getElementById('map-legend').textContent = activeLayer === 'rain'
    ? '7-day precipitation total · Open-Meteo · representative points · lower to higher'
    : '7-day maximum temperature · Open-Meteo · representative points · lower to higher';
  if (selected) renderSelectedForecast(selected);
});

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
