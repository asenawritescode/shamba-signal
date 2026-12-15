import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, extname } from 'node:path';

async function loadEnv() {
  if (!existsSync('.env')) return;
  for (const line of (await readFile('.env', 'utf8')).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
await loadEnv();
const port = Number(process.env.PORT || 8000);
const root = process.cwd();
const mkulimaPrompt = await readFile(new URL('./prompts/mkulima-gemma.md', import.meta.url), 'utf8');
const languages = ['en','sw','ki_kam','so'];
const urgencies = ['LOW','ACT_WITHIN_48H','CRITICAL'];
const categories = ['WATER_ENGINEERING','CROP_OR_HERD_HEALTH','HARVEST_MARKET'];
const counties = ['Turkana','Marsabit','Mandera','Wajir','West Pokot','Samburu','Isiolo','Meru','Tharaka-Nithi','Embu','Kitui','Machakos','Makueni','Garissa','Tana River','Lamu','Kilifi','Mombasa','Kwale','Taita-Taveta','Kajiado','Nairobi','Kiambu','Murang’a','Nyeri','Kirinyaga','Nyandarua','Laikipia','Nakuru','Baringo','Elgeyo-Marakwet','Uasin Gishu','Trans Nzoia','Nandi','Bungoma','Kakamega','Vihiga','Busia','Siaya','Kisumu','Homa Bay','Migori','Kisii','Nyamira','Kericho','Bomet','Narok'];

function json(res, code, value) { res.writeHead(code, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}); res.end(JSON.stringify(value)); }
async function body(req) { let s=''; for await (const chunk of req) { s+=chunk; if(s.length>20000) throw new Error('Request too large'); } return JSON.parse(s || '{}'); }
function mockReply(message, county='Makueni', signal=null) {
  const q = message.toLowerCase();
  if (/highest|which counties/.test(q)) return 'The demo highlights Turkana, Mandera, Wajir, Makueni, Garissa, and Tana River for elevated dry-spell concern. These are synthetic examples, not live observations.';
  if (!signal && /explain|rain|outlook|forecast/.test(q)) return 'The map shows synthetic rainfall signals compared with a seasonal reference. County-scale information can miss farm-level soil, elevation, irrigation, and microclimate differences. Check a trusted local forecast before acting.';
  if (signal) {
    const asal = ['Turkana','Marsabit','Mandera','Wajir','Garissa','Tana River','Isiolo','Samburu'].includes(county);
    const lead = `${county} (synthetic demo signal: rain ${signal.rain_vs_avg_pct}% vs average, ${signal.risk_label}, heat stress ${signal.heat_stress}).`;
    if (signal.risk === 'dry') return `${lead} ${asal ? 'Plan water pans and pasture use early, and consider selling some livestock before the dry spell deepens.' : 'Hold off planting until rain is confirmed, stagger sowing, and mulch to keep moisture.'} Not agronomic advice; check a trusted local forecast.`;
    if (signal.risk === 'mid') return `${lead} Watch the forecast, prepare drainage furrows and water storage, and plant in stages. Not agronomic advice.`;
    return `${lead} Conditions look comparatively favourable in the demo data, but confirm soil moisture and the local forecast before planting. Not agronomic advice.`;
  }
  return `For ${county}, the prototype suggests checking for locally confirmed rainfall before planting and considering staggered planting to spread weather risk. This is a mock response based on synthetic demo data, not agronomic advice.`;
}
async function chat(payload) {
  const message = String(payload.message || '').trim();
  if (!message || message.length > 2000) return {error:'Enter a message under 2,000 characters.'};
  const county = counties.includes(payload.county) ? payload.county : 'Makueni';
  const s = payload.signal || {};
  const risks = {dry:'dry spell watch', mid:'seasonal watch', low:'lower risk'};
  const signal = risks[s.risk] && Number.isFinite(Number(s.rain_vs_avg_pct)) ? {risk:s.risk, risk_label:risks[s.risk], rain_vs_avg_pct:Math.round(Number(s.rain_vs_avg_pct)), heat_stress:['High','Moderate'].includes(s.heat_stress)?s.heat_stress:'Moderate'} : null;
  const signalText = signal ? ` Synthetic demo indicators for ${county}: rainfall ${signal.rain_vs_avg_pct}% vs seasonal average, status "${signal.risk_label}", heat stress ${signal.heat_stress}. Tailor advice to this county's conditions (e.g. arid/semi-arid vs highland) and cite these figures only as synthetic demo values.` : '';
  const system = `You are Shamba Signal, a cautious climate decision-support demo for Kenyan agriculture. Give concise, practical explanations. Current UI context: selected county=${county};${signalText} All displayed climate indicators are synthetic mock values, not live KADIC/KIAMIS or forecast data. Never claim dashboard access, invent observed facts, or present output as verified agronomic advice. Explain data limitations and suggest local validation. If asked about risk, make clear that demo values are synthetic.`;
  const provider = (process.env.AI_PROVIDER || 'openai-compatible').toLowerCase();
  if (process.env.AI_API_KEY) {
    try {
      let endpoint, headers, request;
      if (provider === 'anthropic' || provider === 'claude') {
        endpoint = process.env.AI_BASE_URL || 'https://api.anthropic.com/v1/messages';
        headers = {'content-type':'application/json','x-api-key':process.env.AI_API_KEY,'anthropic-version':'2023-06-01'};
        request = {model:process.env.AI_MODEL||'claude-sonnet-4-6',system,max_tokens:400,messages:[{role:'user',content:message}]};
      } else {
        endpoint = process.env.AI_BASE_URL || 'https://api.openai.com/v1/chat/completions';
        headers = {'content-type':'application/json','authorization':`Bearer ${process.env.AI_API_KEY}`};
        request = {model:process.env.AI_MODEL||'gpt-4o-mini',messages:[{role:'system',content:system},{role:'user',content:message}],temperature:0.3,max_tokens:350};
      }
      const response = await fetch(endpoint, {method:'POST',headers,body:JSON.stringify(request),signal:AbortSignal.timeout(25000)});
      if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
      const data=await response.json();
      const reply=provider==='anthropic'||provider==='claude'
        ? data.content?.filter(part=>part.type==='text').map(part=>part.text).join('\n')
        : data.choices?.[0]?.message?.content;
      if (!reply) throw new Error('AI provider returned an empty response');
      return {reply,mode:provider==='anthropic'||provider==='claude'?'claude':'ai'};
    } catch (err) { console.error('AI workflow fallback:',err.message); return {reply:mockReply(message,county,signal)+' (AI provider unavailable; mock response.)',mode:'mock'}; }
  }
  return {reply:mockReply(message,county,signal),mode:'mock'};
}

function callerConfig(system, content, maxTokens) {
  const provider = (process.env.AI_PROVIDER || 'openai-compatible').toLowerCase();
  const claude = provider === 'anthropic' || provider === 'claude';
  if (claude) return {claude, endpoint:process.env.AI_BASE_URL||'https://api.anthropic.com/v1/messages', headers:{'content-type':'application/json','x-api-key':process.env.AI_API_KEY,'anthropic-version':'2023-06-01'}, request:{model:process.env.AI_MODEL||'claude-sonnet-4-6',system,max_tokens:maxTokens,messages:[{role:'user',content}]}};
  return {claude, endpoint:process.env.AI_BASE_URL||'https://api.openai.com/v1/chat/completions', headers:{'content-type':'application/json','authorization':`Bearer ${process.env.AI_API_KEY}`}, request:{model:process.env.AI_MODEL||'gpt-4o-mini',messages:[{role:'system',content:system},{role:'user',content}],temperature:0.3,max_tokens:maxTokens}};
}
// Validates model output against the Mkulima Gemma JSON contract; returns null if malformed.
function parseAdvice(text) {
  try {
    const a = JSON.parse(String(text).trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    const strs = ['climate_signal_summary','water_budget_summary','voice_tts_script','market_timing_tip','safety_notice'];
    if (!urgencies.includes(a.urgency_level) || strs.some(k => typeof a[k] !== 'string' || !a[k])) return null;
    if (!Array.isArray(a.action_steps) || !a.action_steps.length) return null;
    if (a.action_steps.some(x => !categories.includes(x.category) || !x.title || !x.instruction || typeof x.estimated_cost_kes !== 'string')) return null;
    return a;
  } catch { return null; }
}
function mockAdvice(county, lang, w) {
  const wet = w.rainfall_mm >= 50, hot = w.max_temp_c >= 35;
  const urgency = wet || hot ? 'ACT_WITHIN_48H' : 'LOW';
  const say = {
    en:`Prototype advice for ${county}. Please check your local forecast and prepare your water channels and storage in the next two days.`,
    sw:`Ushauri wa majaribio kwa ${county}. Tafadhali angalia utabiri wa eneo lako na uandae mifereji na hifadhi ya maji siku mbili zijazo.`,
  };
  return {
    urgency_level: urgency,
    climate_signal_summary: `Mock outlook for ${county}: rain ${w.rainfall_mm ?? 'unknown'} mm, high ${w.max_temp_c ?? 'unknown'} °C (supplied values, not a verified forecast).`,
    water_budget_summary: 'Aim to store as much runoff as you can in tanks, jerrycans, or a silt-trapped water pan before the week starts.',
    voice_tts_script: say[lang] || say.en,
    action_steps: [
      {category:'WATER_ENGINEERING', title:'Dig drainage furrows', instruction:'Dig a 20cm furrow around the field edge to guide runoff, and add contour bunds on slopes.', estimated_cost_kes:'KES 0 (farm labor)'},
      {category:'CROP_OR_HERD_HEALTH', title:'Mulch to hold moisture', instruction:'Cover bare soil around crops with dry grass or crop residue to slow evaporation.', estimated_cost_kes:'KES 0'},
      {category:'HARVEST_MARKET', title:'Talk to local buyers', instruction:'Tell nearby buyers what you expect to harvest so you can agree on timing early.', estimated_cost_kes:'KES 0'},
    ],
    market_timing_tip: 'Mock tip: list expected harvest early so buyers can plan, and avoid selling in a rush at glut time. No market prices were provided.',
    safety_notice: 'This is a mock response; confirm any disease symptoms or chemical or veterinary inputs with your local agro-vet, vet officer, or county extension officer.',
  };
}
async function advice(payload) {
  const county = counties.includes(payload.county) ? payload.county : null;
  if (!county) return {error:'Unknown county.'};
  const lang = languages.includes(payload.language) ? payload.language : 'en';
  const num = v => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v))) ? undefined : Number(v);
  const w = {rainfall_mm:num(payload.rainfall_mm), max_temp_c:num(payload.max_temp_c), soil_moisture:String(payload.soil_moisture||'').slice(0,60)||undefined};
  const focus = String(payload.focus || '').slice(0,300);
  const context = `County: ${county}\nLanguage: ${lang}\n7-day rainfall (mm): ${w.rainfall_mm ?? 'not provided'}\nMax temperature (°C): ${w.max_temp_c ?? 'not provided'}\nSoil moisture: ${w.soil_moisture ?? 'not provided'}\nFarmer focus (crop/livestock/market): ${focus || 'not provided'}\nNote: these values come from the prototype UI and may be synthetic; no market prices are provided.`;
  if (process.env.AI_API_KEY) {
    try {
      const {claude, endpoint, headers, request} = callerConfig(mkulimaPrompt, context, 900);
      const response = await fetch(endpoint, {method:'POST',headers,body:JSON.stringify(request),signal:AbortSignal.timeout(25000)});
      if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
      const data = await response.json();
      const text = claude ? data.content?.filter(p=>p.type==='text').map(p=>p.text).join('\n') : data.choices?.[0]?.message?.content;
      const parsed = parseAdvice(text);
      if (!parsed) throw new Error('AI provider returned invalid advice JSON');
      return {advice:parsed, mode:claude?'claude':'ai'};
    } catch (err) { console.error('Advice workflow fallback:', err.message); }
  }
  return {advice:mockAdvice(county, lang, w), mode:'mock'};
}
const server=http.createServer(async (req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET' && url.pathname==='/api/health') return json(res,200,{ok:true,chatMode:process.env.AI_API_KEY?'ai':'mock'});
  if(req.method==='POST' && url.pathname==='/api/chat') { try { const result=await chat(await body(req)); return json(res,result.error?400:200,result); } catch(e) { return json(res,e.message==='Request too large'?413:400,{error:e.message==='Request too large'?e.message:'Invalid request body.'}); } }
  if(req.method==='POST' && url.pathname==='/api/advice') { try { const result=await advice(await body(req)); return json(res,result.error?400:200,result); } catch(e) { return json(res,e.message==='Request too large'?413:400,{error:e.message==='Request too large'?e.message:'Invalid request body.'}); } }
  if(req.method!=='GET' && req.method!=='HEAD') return json(res,405,{error:'Method not allowed'});
  const pathname=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
  const file=resolve(root,'.'+pathname);
  if(!file.startsWith(root+'/')) return json(res,403,{error:'Forbidden'});
  try { const data=await readFile(file); const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.kml':'application/vnd.google-earth.kml+xml'}; res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'}); res.end(req.method==='HEAD'?undefined:data); }
  catch { json(res,404,{error:'Not found'}); }
});
  server.listen(port,'0.0.0.0',()=>console.log(`Shamba Signal running at http://localhost:${port} (chat: ${process.env.AI_API_KEY?(process.env.AI_PROVIDER||'openai-compatible'):'mock'})`));
