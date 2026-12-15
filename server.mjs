import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, extname } from 'node:path';

async function loadEnv() {
  if (!existsSync('.env')) return;
  for (const line of (await readFile('.env', 'utf8')).split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
await loadEnv();
const port = Number(process.env.PORT || 8000);
const root = process.cwd();
const counties = JSON.parse(await readFile(resolve(root, 'data/counties.json'), 'utf8')).counties;
const shambaPrompt = await readFile(resolve(root, 'prompts/shamba-signal.md'), 'utf8');
const countyPoints = await loadCountyPoints();
const forecastCache = new Map();
function json(res, code, value) { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(value)); }
async function body(req) { let value = ''; for await (const chunk of req) { value += chunk; if (value.length > 20000) throw new Error('Request too large'); } return JSON.parse(value || '{}'); }
function normalizeName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/-/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
}
async function loadCountyPoints() {
  const topology = JSON.parse(await readFile(resolve(root, 'data/boundaries/counties.topojson'), 'utf8'));
  const [scaleLon, scaleLat] = topology.transform.scale;
  const [translateLon, translateLat] = topology.transform.translate;
  const decodedArcs = topology.arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => {
      x += dx; y += dy;
      return [x * scaleLon + translateLon, y * scaleLat + translateLat];
    });
  });
  const geometries = Object.values(topology.objects).flatMap((object) => object.geometries || []);
  const points = new Map();
  for (const geometry of geometries) {
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    const visit = (value) => {
      if (Array.isArray(value)) { value.forEach(visit); return; }
      const arc = decodedArcs[value >= 0 ? value : ~value];
      if (!arc) return;
      for (const [lon, lat] of arc) {
        minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
        minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
      }
    };
    visit(geometry.arcs);
    const sourceName = normalizeName(geometry.properties?.name).replace(/^elegeyo marakwet$/, 'elgeyo marakwet');
    const county = counties.find((name) => normalizeName(name) === sourceName);
    if (county && Number.isFinite(minLon)) points.set(county, { lat: (minLat + maxLat) / 2, lon: (minLon + maxLon) / 2 });
  }
  if (points.size !== counties.length) throw new Error(`County geometry lookup returned ${points.size} of ${counties.length} counties`);
  return points;
}
async function getForecast(locations) {
  const key = locations.map(({ name, lat, lon }) => `${name}:${lat.toFixed(3)},${lon.toFixed(3)}`).sort().join('|');
  const cached = forecastCache.get(key);
  if (cached && cached.until > Date.now()) return cached.value;
  const query = new URLSearchParams({
    latitude: locations.map((location) => location.lat.toFixed(4)).join(','),
    longitude: locations.map((location) => location.lon.toFixed(4)).join(','),
    daily: 'precipitation_sum,temperature_2m_max,precipitation_probability_max',
    forecast_days: '7', timezone: 'Africa/Nairobi',
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}`);
  const raw = await response.json();
  const rows = Array.isArray(raw) ? raw : [raw];
  const value = rows.map((data, index) => ({
    name: locations[index]?.name,
    latitude: data.latitude,
    longitude: data.longitude,
    timezone: data.timezone,
    daily: data.daily ? {
      time: data.daily.time || [],
      precipitationMm: data.daily.precipitation_sum || [],
      maxTemperatureC: data.daily.temperature_2m_max || [],
      precipitationProbabilityPct: data.daily.precipitation_probability_max || [],
    } : null,
  }));
  forecastCache.set(key, { value, until: Date.now() + 15 * 60 * 1000 });
  return value;
}
function history(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-8).flatMap((item) => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string' ? [{ role: item.role, content: item.content.trim().slice(0, 1200) }] : []);
}
function forecastInsight(forecast) {
  const daily = forecast?.daily;
  if (!daily?.time?.length) return { label: '7-day forecast', value: 'Unavailable', status: 'Data gap' };
  const total = daily.precipitationMm.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
  const highs = daily.maxTemperatureC.filter(Number.isFinite);
  const rainChance = daily.precipitationProbabilityPct.filter(Number.isFinite);
  return {
    label: '7-day forecast',
    value: `${total.toFixed(1)} mm rain · ${highs.length ? Math.max(...highs).toFixed(1) : '—'}°C max · ${rainChance.length ? Math.max(...rainChance) : '—'}% peak rain chance`,
    status: 'Open-Meteo model forecast',
    evidence: [{ label: 'Forecast dates', value: `${daily.time[0]} to ${daily.time.at(-1)}` }],
  };
}
function mockReply(message, county, forecast) {
  const insight = forecastInsight(forecast);
  if (insight.status === 'Data gap') return `I could not retrieve the public forecast for ${county || 'that location'} just now. No current weather values are available to support a recommendation.`;
  if (/compare/i.test(message)) return 'I only have the selected county forecast in this request, so I cannot make a county comparison.';
  if (/soil|moisture|market|price|farmer|farm record|historical|last season|last year|observation|warning|alert/i.test(message)) return `I don't have connected soil, farm, market, historical or official warning data for ${county}. The available source is a seven-day weather model forecast for an approximate county point. Check KMD and local extension services for verified local information.`;
  return `${county}: the Open-Meteo model forecast for ${forecast.daily.time[0]} to ${forecast.daily.time.at(-1)} totals ${forecastInsight(forecast).value.split(' · ')[0]}. This forecast is for an approximate county bounding-box centre, not a county average or farm measurement. Check local conditions and KMD updates before acting.`;
}
async function aiReply(message, county, forecast, turns) {
  if (!process.env.AI_API_KEY || (process.env.AI_PROVIDER || '').toLowerCase() === 'mock') return null;
  const provider = (process.env.AI_PROVIDER || 'openai-compatible').toLowerCase();
  const claude = provider === 'anthropic' || provider === 'claude';
  const endpoint = claude ? process.env.AI_BASE_URL || 'https://api.anthropic.com/v1/messages' : process.env.AI_BASE_URL || 'https://api.openai.com/v1/chat/completions';
  const headers = claude ? { 'content-type': 'application/json', 'x-api-key': process.env.AI_API_KEY, 'anthropic-version': '2023-06-01' } : { 'content-type': 'application/json', authorization: `Bearer ${process.env.AI_API_KEY}` };
  const system = `${shambaPrompt}\n\nSelected county context (JSON): ${JSON.stringify({ county, source: 'Open-Meteo Forecast API', forecast })}`;
  const messages = [...turns, { role: 'user', content: message }];
  const request = claude ? { model: process.env.AI_MODEL || 'claude-sonnet-4-6', system, max_tokens: 450, messages } : { model: process.env.AI_MODEL || 'gpt-4o-mini', messages: [{ role: 'system', content: system }, ...messages], temperature: 0.2, max_tokens: 450 };
  const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(request), signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
  const data = await response.json();
  const reply = claude ? data.content?.filter((part) => part.type === 'text').map((part) => part.text).join('\n') : data.choices?.[0]?.message?.content;
  if (!reply?.trim()) throw new Error('AI provider returned an empty response');
  const countyPattern = county.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const checkedReply = reply.trim().replace(
    new RegExp(`\\b(?:(?:a|one)\\s+)?(?:(?:single|representative)\\s+)*point\\s+(?:within|inside|in)\\s+(?:the\\s+)?${countyPattern}\\s+county\\b`, 'gi'),
    `an approximate point based on the ${county} county bounding-box centre (it may fall outside the county polygon)`,
  );
  return { reply: checkedReply, mode: claude ? 'claude' : 'ai' };
}
async function chat(payload) {
  const message = String(payload.message || '').trim();
  if (!message || message.length > 2000) return { error: 'Enter a message under 2,000 characters.' };
  const county = counties.includes(payload.county) ? payload.county : null;
  if (!county || !countyPoints.has(county)) return { error: 'Select a county on the map before asking for weather context.' };
  let forecast = null;
  try { forecast = (await getForecast([{ ...countyPoints.get(county), name: county }]))[0]; } catch (error) { console.error('Forecast request failed:', error.message); }
  const insight = forecastInsight(forecast);
  const source = forecast ? [{ name: 'Open-Meteo Forecast API', type: '7-day model forecast', period: `${forecast.daily.time[0]} to ${forecast.daily.time.at(-1)}`, url: 'https://open-meteo.com/en/docs' }] : [];
  const actionItems = [
    { label: 'Next step', detail: 'Check the Kenya Meteorological Department forecast and confirm conditions with a local extension officer before making a farm decision.' },
    { label: 'Not connected', detail: 'Soil moisture, historical observations, official warnings, farm records, markets, and KADIC/KIAMIS data are unavailable here.' },
  ];
  try {
    const ai = await aiReply(message, county, forecast, history(payload.history));
    return { reply: ai?.reply || mockReply(message, county, forecast), mode: ai?.mode || 'mock', region: { name: county, type: 'county' }, insight, sources: source, actionItems, forecast, missingData: ['Soil moisture', 'Historical observations', 'Official warnings', 'Farm records', 'Markets', 'KADIC/KIAMIS'], ...(ai ? {} : { fallback: true }) };
  } catch (error) {
    console.error('AI workflow fallback:', error.message);
    return { reply: mockReply(message, county, forecast), mode: 'mock', region: { name: county, type: 'county' }, insight, sources: source, actionItems, forecast, missingData: ['Soil moisture', 'Historical observations', 'Official warnings', 'Farm records', 'Markets', 'KADIC/KIAMIS'], fallback: true };
  }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true, chatMode: process.env.AI_API_KEY ? (process.env.AI_PROVIDER || 'openai-compatible') : 'mock', weatherSource: 'Open-Meteo Forecast API' });
  if (req.method === 'POST' && url.pathname === '/api/weather') {
    try {
      const payload = await body(req);
      const names = Array.isArray(payload.locations) ? payload.locations.map((item) => typeof item === 'string' ? item : item?.name) : [];
      if (names.length < 1 || names.length > 47 || !names.every((name) => counties.includes(name) && countyPoints.has(name))) return json(res, 400, { error: 'Provide 1 to 47 valid county names.' });
      const locations = names.map((name) => ({ name, ...countyPoints.get(name) }));
      return json(res, 200, { source: 'Open-Meteo Forecast API', attribution: 'Weather data by Open-Meteo.com, licensed CC BY 4.0', fetchedAt: new Date().toISOString(), locations: await getForecast(locations) });
    } catch (error) { return json(res, error.message === 'Request too large' ? 413 : 502, { error: error.message === 'Request too large' ? error.message : 'Public forecast is temporarily unavailable.' }); }
  }
  if (req.method === 'POST' && url.pathname === '/api/chat') {
    try { const result = await chat(await body(req)); return json(res, result.error ? 400 : 200, result); }
    catch (error) { return json(res, error.message === 'Request too large' ? 413 : 400, { error: error.message === 'Request too large' ? error.message : 'Invalid request body.' }); }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed' });
  const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = resolve(root, '.' + pathname);
  if (!file.startsWith(root + '/')) return json(res, 403, { error: 'Forbidden' });
  try { const data = await readFile(file); const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' }; res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }); res.end(req.method === 'HEAD' ? undefined : data); }
  catch { json(res, 404, { error: 'Not found' }); }
});
server.listen(port, '0.0.0.0', () => console.log(`Shamba Signal running at http://localhost:${port} (chat: ${process.env.AI_API_KEY ? process.env.AI_PROVIDER || 'openai-compatible' : 'mock'})`));
