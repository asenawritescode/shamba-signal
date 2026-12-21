// Shamba Signal frontend. County polygons are vendored; forecasts come from Open-Meteo.

const { counties } = await (await fetch('data/counties.json')).json();
document.getElementById('dashboard-date').textContent = `KENYA  /  ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date()).toUpperCase()}`;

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
let activeLayer = 'rain';
let chatHistory = [];
let chatSending = false;

const chatLanguage = document.getElementById('chat-language');
const savedChatLanguage = localStorage.getItem('shamba-chat-language');
if (savedChatLanguage && [...chatLanguage.options].some((option) => option.value === savedChatLanguage)) {
  chatLanguage.value = savedChatLanguage;
}
chatLanguage.addEventListener('change', () => localStorage.setItem('shamba-chat-language', chatLanguage.value));

const valueChainSectors = [
  { title: 'Crops & horticulture', link: 'Rain timing and high temperatures may help frame checks on sowing, transplanting, field access and crop-stage stress.', gaps: 'Crop and planting stage, field rainfall, soil moisture, variety, irrigation and KMD seasonal baseline.', next: 'Check the crop stage and soil at the plot, then confirm timing with the county extension calendar.' },
  { title: 'Livestock & pastoralism', link: 'Rain and heat forecasts can prompt checks on pasture, water-point access, animal shade and watering routines; this forecast cannot measure animal heat stress.', gaps: 'Herd locations and counts, pasture condition, water-point status, breed, age, health and movement routes.', next: 'Confirm water-point and pasture conditions with herders or county livestock officers before moving stock.' },
  { title: 'Fisheries & aquaculture', link: 'Rain forecasts can prompt checks for pond overflow or runoff; air temperature is not water temperature and does not describe lake or river conditions.', gaps: 'Water level, flow, water temperature and quality, species, pond infrastructure, catch and landing-site data.', next: 'Check pond or landing-site conditions and current county fisheries guidance before stocking or harvesting.' },
  { title: 'Beekeeping', link: 'Rain and temperature forecasts can help beekeepers plan apiary visits and inspect forage conditions; they do not measure flowering or colony health.', gaps: 'Apiary locations, flowering calendars, forage, hive condition, colony health and local wind or humidity.', next: 'Check forage and hive conditions locally before moving colonies or changing harvest plans.' },
  { title: 'Forestry & agroforestry', link: 'Rain and temperature may inform field checks for seedling establishment and water stress; this forecast does not establish vegetation or fire conditions.', gaps: 'Tree species, planting dates, soil moisture, vegetation condition, fuel load, wind and fire observations.', next: 'Inspect planting sites and local vegetation; use official fire and forest advisories for operational decisions.' },
  { title: 'Water & irrigation', link: 'Forecast rainfall can be compared with irrigation needs, but it does not show how much water is stored or available.', gaps: 'Soil moisture, reservoir and dam levels, groundwater, abstraction, irrigation schedules and water allocations.', next: 'Check storage, soil and allocation records before adjusting irrigation.' },
  { title: 'Post-harvest, storage & logistics', link: 'Rain and high temperatures may prompt drying, storage and road-access checks; this forecast does not measure humidity, roads or harvested volumes.', gaps: 'Harvest dates and volume, humidity, storage capacity, cold-chain status, road conditions and transport availability.', next: 'Confirm harvest readiness, drying space and route conditions with the local operator.' },
  { title: 'Food processing', link: 'Weather may affect raw-material arrivals and water or cooling needs, but this county-point forecast cannot show plant-level disruption.', gaps: 'Facility locations, production schedules, water and power reliability, input stocks and supplier routes.', next: 'Check facility water, power, inventory and supplier updates before revising production.' },
  { title: 'Markets & agricultural inputs', link: 'Rain and heat may influence delivery timing and field access; they do not tell us prices, demand or stock availability.', gaps: 'Market prices and volumes, input inventories, road access, delivery schedules and trader or buyer data.', next: 'Confirm prices, stock and transport directly with the market or supplier before committing.' },
];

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
  const locations = counties.map((name) => ({ name }));
  const status = document.getElementById('data-status');
  status.textContent = '●  LOADING OPEN FORECAST DATA';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch('/api/weather', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locations }) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Forecast unavailable');
      result.locations.forEach((forecast) => forecastByCounty.set(forecast.name, forecast));
      status.textContent = `●  OPEN-METEO FORECAST · ${result.fetchedAt.slice(0, 10)}`;
      document.getElementById('stat-coverage').textContent = `${forecastByCounty.size} / 47`;
      document.getElementById('stat-updated').textContent = `7-day model forecast · ${new Date(result.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      document.getElementById('map-legend').textContent = 'Open-Meteo forecast · county bounding-box centres · lower to higher';
      boundaryLayers.forEach((layer) => layer.setStyle(boundaryStyle(layer === selectedBoundary, layer.countyName)));
      if (selected) renderSelectedForecast(selected);
      updateChatWelcome();
      return;
    } catch (error) {
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
  status.textContent = '●  PUBLIC FORECAST UNAVAILABLE';
  document.getElementById('map-legend').textContent = 'Forecast unavailable · county boundaries remain available';
  document.getElementById('stat-updated').textContent = 'Could not retrieve Open-Meteo data';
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
    renderValueChains(name);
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
  note.textContent = `${name}: ${total.toFixed(1)} mm forecast precipitation${maxTemp === null ? '' : ` and ${maxTemp.toFixed(1)}°C maximum temperature`} from ${daily.time[0]} through ${daily.time.at(-1)}. Forecast at an approximate county bounding-box centre; not a county average or farm measurement.`;
  renderValueChains(name);
}

function renderValueChains(name = selected) {
  const grid = document.getElementById('value-chain-grid');
  const status = document.getElementById('sector-evidence-status');
  if (!grid || !status) return;
  const forecast = name ? forecastByCounty.get(name) : null;
  const daily = forecast?.daily;
  const rainfall = daily ? daily.precipitationMm.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0) : null;
  const temperatures = daily?.maxTemperatureC.filter(Number.isFinite) || [];
  const maxTemperature = temperatures.length ? Math.max(...temperatures) : null;
  const chances = daily?.precipitationProbabilityPct.filter(Number.isFinite) || [];
  const peakChance = chances.length ? Math.max(...chances) : null;
  const evidence = daily
    ? `${rainfall.toFixed(1)} mm forecast rain · ${maxTemperature === null ? 'temperature unavailable' : `${maxTemperature.toFixed(1)}°C forecast max`} · ${peakChance === null ? 'rain chance unavailable' : `${peakChance}% peak rain chance`} · ${daily.time[0]}–${daily.time.at(-1)}. Approximate county bounding-box centre.`
    : name ? `No forecast values are available for ${name} right now.` : 'Select a county to load a forecast. No sector-level readings are connected.';
  status.textContent = daily ? `${name} · public forecast loaded` : name ? `${name} · forecast unavailable` : 'Select a county';
  grid.replaceChildren();
  for (const sector of valueChainSectors) {
    const details = document.createElement('details');
    details.className = 'value-chain-card';
    const summary = document.createElement('summary');
    const title = document.createElement('span');
    title.textContent = sector.title;
    const badge = document.createElement('span');
    badge.className = 'sector-badge';
    badge.textContent = daily ? 'WEATHER CONTEXT' : 'DATA GAP';
    summary.append(title, badge);
    const body = document.createElement('div');
    body.className = 'sector-detail';
    const rows = [
      ['Potential pathway', sector.link],
      ['Current evidence', evidence],
      ['Needed to assess impact', sector.gaps],
      ['Next local check', sector.next],
    ];
    for (const [label, text] of rows) {
      const row = document.createElement('div');
      row.className = 'sector-row';
      const heading = document.createElement('strong');
      heading.textContent = label;
      const detail = document.createElement('span');
      detail.textContent = text;
      row.append(heading, detail);
      body.append(row);
    }
    const ask = document.createElement('button');
    ask.className = 'sector-ask';
    ask.type = 'button';
    ask.textContent = 'Ask Shamba about this sector';
    ask.disabled = !name;
    ask.addEventListener('click', () => answer(`How might the available weather forecast affect ${sector.title} in ${name}? What should I verify?`));
    body.append(ask);
    details.append(summary, body);
    grid.append(details);
  }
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

function chatForecastSnapshot() {
  const forecasts = [...forecastByCounty.entries()].map(([name, forecast]) => ({ name, forecast })).filter(({ forecast }) => forecast?.daily?.time?.length);
  if (!forecasts.length) return null;
  const rain = forecasts.map(({ forecast }) => forecast.daily.precipitationMm.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0));
  const heat = forecasts.flatMap(({ forecast }) => forecast.daily.maxTemperatureC.filter(Number.isFinite));
  const dates = forecasts[0].forecast.daily.time;
  return { count: forecasts.length, start: dates[0], end: dates.at(-1), rainMin: Math.min(...rain), rainMax: Math.max(...rain), heatMin: Math.min(...heat), heatMax: Math.max(...heat) };
}

function updateChatWelcome() {
  const welcome = document.getElementById('chat-welcome');
  if (!welcome) return;
  const tag = welcome.querySelector('.tag');
  const snapshot = chatForecastSnapshot();
  welcome.replaceChildren(tag);
  welcome.append(document.createTextNode(snapshot
    ? `The dashboard has ${snapshot.count} county forecasts for ${snapshot.start} to ${snapshot.end}. Ask about rain, heat, or what is changing; name a county for exact local context.`
    : 'The dashboard is still loading the public forecast. You can ask a question now, and name a county when you want exact local context.'));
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

function appendInlineMarkdown(parent, source) {
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) parent.append(document.createTextNode(source.slice(cursor, index)));
    const token = match[0];
    let node;
    if (token.startsWith('**')) {
      node = document.createElement('strong');
      node.textContent = token.slice(2, -2);
    } else if (token.startsWith('*')) {
      node = document.createElement('em');
      node.textContent = token.slice(1, -1);
    } else if (token.startsWith('`')) {
      node = document.createElement('code');
      node.textContent = token.slice(1, -1);
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      let url = null;
      try { if (linkMatch) url = new URL(linkMatch[2]); } catch { /* Keep malformed URLs as plain text. */ }
      if (url && ['https:', 'http:'].includes(url.protocol)) {
        node = document.createElement('a');
        node.textContent = linkMatch[1];
        node.href = url.href;
        node.target = '_blank';
        node.rel = 'noopener noreferrer';
      } else {
        node = document.createTextNode(token);
      }
    }
    parent.append(node);
    cursor = index + token.length;
  }
  if (cursor < source.length) parent.append(document.createTextNode(source.slice(cursor)));
}

function renderAssistantMarkdown(container, source) {
  const lines = String(source || '').replace(/\r/g, '').split('\n');
  const splitTableRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
  const isTableDivider = (line) => /^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim());
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line || /^(-{3,}|\*{3,}|_{3,})$/.test(line)) { index++; continue; }
    // Render Markdown tables as real, labelled tables instead of flattening their
    // pipes and rows into one hard-to-read paragraph in the chat bubble.
    if (line.includes('|') && lines[index + 1] && isTableDivider(lines[index + 1])) {
      const headers = splitTableRow(line);
      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const headerRow = document.createElement('tr');
      headers.forEach((label) => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = label;
        headerRow.append(th);
      });
      thead.append(headerRow);
      table.append(thead);
      const tbody = document.createElement('tbody');
      index += 2;
      while (index < lines.length && lines[index].trim().includes('|')) {
        const cells = splitTableRow(lines[index]);
        if (cells.length === headers.length) {
          const row = document.createElement('tr');
          cells.forEach((value, cellIndex) => {
            const td = document.createElement('td');
            td.dataset.label = headers[cellIndex];
            td.textContent = value;
            row.append(td);
          });
          tbody.append(row);
        }
        index++;
      }
      table.append(tbody);
      const wrap = document.createElement('div');
      wrap.className = 'assistant-table-wrap';
      wrap.append(table);
      container.append(wrap);
      continue;
    }
    const heading = line.match(/^#{1,4}\s+(.+)$/);
    if (heading) {
      const h = document.createElement('h4');
      appendInlineMarkdown(h, heading[1]);
      container.append(h);
      index++;
      continue;
    }
    const listItem = line.match(/^(?:[-*]\s+|\d+[.)]\s+)(.+)$/);
    if (listItem) {
      const ordered = /^\d+[.)]\s+/.test(line);
      const list = document.createElement(ordered ? 'ol' : 'ul');
      while (index < lines.length) {
        const item = lines[index].trim().match(ordered ? /^\d+[.)]\s+(.+)$/ : /^[-*]\s+(.+)$/);
        if (!item) break;
        const li = document.createElement('li');
        appendInlineMarkdown(li, item[1]);
        list.append(li);
        index++;
      }
      container.append(list);
      continue;
    }
    const paragraph = document.createElement('p');
    const chunks = [];
    while (index < lines.length) {
      const current = lines[index].trim();
      if (!current || /^#{1,4}\s+/.test(current) || /^(-{3,}|\*{3,}|_{3,})$/.test(current) || /^(?:[-*]\s+|\d+[.)]\s+)/.test(current)) break;
      chunks.push(current);
      index++;
    }
    appendInlineMarkdown(paragraph, chunks.join(' '));
    container.append(paragraph);
  }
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
  card.append(workflowRow('Spatial scale', 'Seven-day model forecast at an approximate county bounding-box centre; it may fall outside the county polygon and is not a county average.'));
  const sources = data.sources || [];
  if (sources.length) {
    const sourceSection = document.createElement('section');
    sourceSection.className = 'workflow-sources';
    const heading = document.createElement('div');
    heading.className = 'workflow-label';
    heading.textContent = 'Sources and evidence';
    const list = document.createElement('ul');
    list.className = 'workflow-source-list';
    for (const item of sources) {
      const entry = document.createElement('li');
      entry.className = 'workflow-source';
      const title = document.createElement(item.url ? 'a' : 'span');
      title.className = 'workflow-source-title';
      title.textContent = item.name || 'Data source';
      if (item.url) {
        try {
          const url = new URL(item.url);
          if (['https:', 'http:'].includes(url.protocol)) {
            title.href = url.href;
            title.target = '_blank';
            title.rel = 'noopener noreferrer';
          } else title.replaceWith(document.createTextNode(item.name || 'Data source'));
        } catch { title.replaceWith(document.createTextNode(item.name || 'Data source')); }
      }
      entry.append(title);
      const detail = [item.type, item.period].filter(Boolean).join(' · ');
      if (detail) {
        const meta = document.createElement('span');
        meta.className = 'workflow-source-meta';
        meta.textContent = detail;
        entry.append(meta);
      }
      if (item.citation) {
        const citation = document.createElement('span');
        citation.className = 'workflow-source-citation';
        citation.textContent = item.citation;
        entry.append(citation);
      }
      if (item.excerpt) {
        const excerpt = document.createElement('blockquote');
        excerpt.className = 'workflow-source-excerpt';
        excerpt.textContent = item.excerpt;
        entry.append(excerpt);
      }
      if (item.license) {
        const license = document.createElement('span');
        license.className = 'workflow-source-meta';
        license.textContent = `Reuse: ${item.license}`;
        entry.append(license);
      }
      list.append(entry);
    }
    sourceSection.append(heading, list);
    card.append(sourceSection);
  } else card.append(workflowRow('Data source', 'None connected yet'));
  for (const item of data.actionItems || []) {
    if (item.label === 'Next step') continue; // The plain-language paragraph is shown above the card.
    card.append(workflowRow(item.label || 'Next step', item.detail || ''));
  }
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
      body: JSON.stringify({ message: q, county: selected, language: chatLanguage.value, history: chatHistory.slice(-8) }),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Chat request failed');
    pending.replaceChildren();
    const tag = document.createElement('span');
    tag.className = 'tag';
    const languageLabel = chatLanguage.selectedOptions[0]?.textContent || 'English';
    tag.textContent = 'SHAMBA · ' + (data.mode === 'claude' ? 'CLAUDE' : data.mode === 'ai' ? 'AI' : 'MOCK') + ` · ${languageLabel.toUpperCase()}`;
    pending.appendChild(tag);
    const text = document.createElement('div');
    text.className = 'assistant-response';
    renderAssistantMarkdown(text, data.reply);
    pending.appendChild(text);
    const nextStep = chatLanguage.value === 'en' ? (data.actionItems || []).find((item) => item.label === 'Next step')?.detail : null;
    if (nextStep) {
      const nextParagraph = document.createElement('p');
      nextParagraph.className = 'next-step-paragraph';
      const label = document.createElement('strong');
      label.textContent = 'What you can do next: ';
      nextParagraph.append(label, document.createTextNode(nextStep));
      pending.appendChild(nextParagraph);
    }
    if (data.fallback) {
      const meta = document.createElement('div');
      meta.className = 'recmeta';
      meta.textContent = data.languageFallback
        ? 'AI provider unavailable; showing the English fallback. Select a local language when AI is connected.'
        : 'AI provider unavailable; source-grounded fallback';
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

renderValueChains();
loadCountyBoundaries();
updateChatWelcome();

document.getElementById('layer').addEventListener('change', (event) => {
  activeLayer = event.target.value === 'heat' ? 'heat' : 'rain';
  boundaryLayers.forEach((layer) => layer.setStyle(boundaryStyle(layer === selectedBoundary, layer.countyName)));
  document.getElementById('map-legend').textContent = activeLayer === 'rain'
    ? '7-day precipitation total · Open-Meteo · county bounding-box centres · lower to higher'
    : '7-day maximum temperature · Open-Meteo · county bounding-box centres · lower to higher';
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
