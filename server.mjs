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
const counties = ['Turkana','Marsabit','Mandera','Wajir','West Pokot','Samburu','Isiolo','Meru','Tharaka-Nithi','Embu','Kitui','Machakos','Makueni','Garissa','Tana River','Lamu','Kilifi','Mombasa','Kwale','Taita-Taveta','Kajiado','Nairobi','Kiambu','Murang’a','Nyeri','Kirinyaga','Nyandarua','Laikipia','Nakuru','Baringo','Elgeyo-Marakwet','Uasin Gishu','Trans Nzoia','Nandi','Bungoma','Kakamega','Vihiga','Busia','Siaya','Kisumu','Homa Bay','Migori','Kisii','Nyamira','Kericho','Bomet','Narok'];

function json(res, code, value) { res.writeHead(code, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}); res.end(JSON.stringify(value)); }
async function body(req) { let s=''; for await (const chunk of req) { s+=chunk; if(s.length>20000) throw new Error('Request too large'); } return JSON.parse(s || '{}'); }
function normalizedHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.slice(-8).flatMap(item => {
    if (!item || !['user','assistant'].includes(item.role) || typeof item.content !== 'string') return [];
    const content = item.content.trim().slice(0, 1200);
    return content ? [{role:item.role,content}] : [];
  });
}
function normalizedContext(payload, fallbackCounty) {
  const c = payload.context && typeof payload.context === 'object' ? payload.context : {};
  const county = counties.includes(c.county) ? c.county : fallbackCounty;
  const layer = ['rain','heat','soil'].includes(c.layer) ? c.layer : 'rain';
  const rainfall = c.rainfallAnomaly === null || c.rainfallAnomaly === undefined ? null : Number.isFinite(Number(c.rainfallAnomaly)) ? Math.max(-100, Math.min(100, Number(c.rainfallAnomaly))) : null;
  const confidence = c.confidence === null || c.confidence === undefined ? null : Number.isFinite(Number(c.confidence)) ? Math.max(0, Math.min(100, Number(c.confidence))) : null;
  const risk = ['dry spell watch','seasonal watch','lower risk'].includes(String(c.riskCategory).toLowerCase()) ? String(c.riskCategory).toLowerCase() : 'not available';
  const heat = ['high','moderate','low'].includes(String(c.heatRisk).toLowerCase()) ? String(c.heatRisk).toLowerCase() : 'not available';
  const suggestedAction = typeof c.suggestedAction === 'string' ? c.suggestedAction.trim().slice(0, 320) : '';
  return {
    county, regionType:'county', layer, rainfallAnomaly:rainfall, riskCategory:risk, heatRisk:heat,
    displayConfidence:confidence, suggestedAction,
    dataStatus:'synthetic sample values; not live observations or forecasts',
    period:'demo seasonal outlook; source period not connected',
    source:{name:'Shamba Signal synthetic demo indicators',type:'Synthetic sample data',period:'Demo period; source dates unavailable'},
  };
}
function normalizeCountyName(value) {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,'').replace(/-/g,' ').toLowerCase().replace(/\s+/g,' ').trim();
}
function countiesMentioned(message) {
  const text = normalizeCountyName(message);
  return counties.filter(county=>{
    const name = normalizeCountyName(county).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    return new RegExp(`(?:^|[^a-z])${name}(?:$|[^a-z])`).test(text);
  });
}
function insightFor(context) {
  if (context.layer === 'rain') return {
    label:'Rainfall outlook',
    value:context.rainfallAnomaly === null ? 'No numeric anomaly available' : `${context.rainfallAnomaly}% vs sample reference`,
    status:'Synthetic sample',
    evidence:[{label:'Risk tier',value:context.riskCategory},{label:'Heat stress',value:context.heatRisk}],
  };
  if (context.layer === 'heat') return {label:'Heat-stress risk',value:context.heatRisk,status:'Synthetic sample',evidence:[{label:'Risk tier',value:context.riskCategory}]};
  return {label:'Soil-moisture outlook',value:'No numeric soil-moisture reading connected',status:'Data gap',evidence:[{label:'Risk tier',value:context.riskCategory}]};
}
function actionItemsFor(context) {
  const items = [];
  if (context.suggestedAction) items.push({label:'Suggested next step',detail:context.suggestedAction});
  items.push({label:'Verify before acting',detail:'Check a current local forecast and field conditions. This prototype is not a verified agronomic advisory.'});
  return items;
}
function chatResult(reply, mode, context, extra = {}) {
  return {
    reply, mode, region:{name:context.county,type:'county'}, insight:insightFor(context),
    sources:[context.source], actionItems:actionItemsFor(context),
    workflow:[
      {step:'Use the selected region',status:'complete'},
      {step:'Check the displayed signal and provenance',status:'complete'},
      {step:'Offer a verification step',status:'complete'},
    ],
    ...extra,
  };
}
async function requestAI(system, messages, maxTokens) {
  const provider = (process.env.AI_PROVIDER || 'openai-compatible').toLowerCase();
  if (!process.env.AI_API_KEY || provider === 'mock') return null;
  const claude = provider === 'anthropic' || provider === 'claude';
  const endpoint = claude
    ? process.env.AI_BASE_URL || 'https://api.anthropic.com/v1/messages'
    : process.env.AI_BASE_URL || 'https://api.openai.com/v1/chat/completions';
  const headers = claude
    ? {'content-type':'application/json','x-api-key':process.env.AI_API_KEY,'anthropic-version':'2023-06-01'}
    : {'content-type':'application/json','authorization':`Bearer ${process.env.AI_API_KEY}`};
  const request = claude
    ? {model:process.env.AI_MODEL||'claude-sonnet-4-6',system,max_tokens:maxTokens,messages}
    : {model:process.env.AI_MODEL||'gpt-4o-mini',messages:[{role:'system',content:system},...messages],temperature:0.3,max_tokens:maxTokens};
  const response = await fetch(endpoint, {method:'POST',headers,body:JSON.stringify(request),signal:AbortSignal.timeout(25000)});
  if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
  const data = await response.json();
  const reply = claude
    ? data.content?.filter(part=>part.type==='text').map(part=>part.text).join('\n')
    : data.choices?.[0]?.message?.content;
  if (typeof reply !== 'string' || !reply.trim()) throw new Error('AI provider returned an empty response');
  return {reply:reply.trim(),mode:claude?'claude':'ai'};
}
function mockReply(message, context) {
  const q = message.toLowerCase();
  if (/compare counties|compare.*county/.test(q)) return `I only have the selected ${context.county} view in this chat request, so I can't make a supported county-to-county comparison. Select another county on the map or name one county in your question to move the map and inspect its sample indicators.`;
  if (/highest|which counties|dry.?spell|risk/.test(q)) return `I can explain the ${context.layer} signal for ${context.county}, but this prototype does not have a verified county comparison dataset. The displayed tiers are synthetic examples, not a current drought ranking. Check a trusted local forecast and field conditions before acting.`;
  if (/explain|rain|outlook|forecast|signal/.test(q)) {
    const metric = context.layer==='rain' ? `The selected ${context.county} card shows rainfall ${context.rainfallAnomaly===null?'without a numeric anomaly':`${context.rainfallAnomaly}% versus its sample reference`}.` : context.layer==='heat' ? `The selected ${context.county} card shows ${context.heatRisk} sample heat-stress risk.` : `The selected ${context.county} view is on the soil-moisture layer.`;
    return `${metric} The risk tier is ${context.riskCategory}. These are synthetic interface examples, not a measured forecast. County averages also miss farm-level soils, elevation, irrigation, and local rain. Check a trusted local source before acting.`;
  }
  return `For ${context.county}, I can explain the selected ${context.layer==='rain'?'rainfall':context.layer==='heat'?'heat-stress':'soil-moisture'} layer. The values shown are synthetic, so I can't use them to make a verified planting recommendation. Tell me the crop and decision you’re considering, and I can help identify what local information to check.`;
}
async function chat(payload) {
  const message = String(payload.message || '').trim();
  if (!message || message.length > 2000) return {error:'Enter a message under 2,000 characters.'};
  const county = counties.includes(payload.county) ? payload.county : 'Makueni';
  const context = normalizedContext({...payload,context:{...(payload.context||{}),county:payload.context?.county||county}},county);
  if (countiesMentioned(message).length > 1) {
    const reply = `I can only inspect ${context.county} in this chat turn. The prototype does not have a verified county comparison dataset; select or name one county at a time to inspect its sample signal.`;
    return chatResult(reply,'mock',context,{comparisonUnavailable:true});
  }
  const history = normalizedHistory(payload.history);
  const system = `${mkulimaPrompt}\n\nFor ordinary chat, answer naturally rather than using the advice JSON contract. Give a concise response to the user's question. Current validated map context: ${JSON.stringify(context)}. Conversation date is not supplied. The indicators are synthetic mock values, not live KADIC/KIAMIS records or verified forecasts; the displayed confidence is not calibrated. Never claim access to KADIC or KIAMIS. Do not invent measurements, dates, sources, forecasts, comparisons, causes, market data, or farm conditions. If data are insufficient, say what is missing and suggest one useful verification step.`;
  const messages = [...history,{role:'user',content:message}];
  try {
    const result = await requestAI(system,messages,400);
    if (result) return chatResult(result.reply,result.mode,context);
  } catch (err) { console.error('AI workflow fallback:',err.message); return chatResult(mockReply(message,context),'mock',context,{fallback:true,fallbackReason:'AI provider unavailable'}); }
  return chatResult(mockReply(message,context),'mock',context);
}
function parseAdvice(text) {
  try {
    const clean = String(text).trim().replace(/^```(?:json)?\s*|\s*```$/g,'');
    const value = JSON.parse(clean);
    const kinds = ['verify','prepare','monitor'];
    if (typeof value.summary !== 'string' || !value.summary.trim() || value.summary.length > 800) return null;
    if (!Array.isArray(value.actions) || value.actions.length < 1 || value.actions.length > 2) return null;
    if (value.actions.some(action => !action || typeof action.title !== 'string' || typeof action.detail !== 'string' || !kinds.includes(action.kind))) return null;
    if (typeof value.follow_up !== 'string' || typeof value.voice_script !== 'string' || typeof value.safety_notice !== 'string') return null;
    return {
      summary:value.summary.trim().slice(0,800),
      actions:value.actions.map(action=>({title:action.title.trim().slice(0,80),detail:action.detail.trim().slice(0,360),kind:action.kind})),
      follow_up:value.follow_up.trim().slice(0,240),
      voice_script:value.voice_script.trim().slice(0,500),
      safety_notice:value.safety_notice.trim().slice(0,300),
    };
  } catch { return null; }
}
function mockAdvice(context, question, language) {
  const insight = insightFor(context);
  const swahili = language === 'sw';
  const summary = swahili
    ? `Katika ${context.county}, ishara ya ${insight.label.toLowerCase()} inaonyesha ${insight.value}. Hizi ni data za mfano, si utabiri wa sasa au kipimo cha shamba.`
    : `${context.county}: ${insight.label.toLowerCase()} shown as ${insight.value}. These are synthetic demo indicators, not a live forecast or farm measurement.`;
  return {
    summary,
    actions:swahili ? [
      {title:'Thibitisha hali ya sasa',detail:'Angalia utabiri wa sasa kutoka chanzo cha kuaminika na uthibitishe hali ya shamba kabla ya kuamua kupanda au kuhamisha mifugo.',kind:'verify'},
      {title:'Omba ushauri wa eneo',detail:'Zungumza na afisa ugani wa kaunti kuhusu uamuzi wako; mwonekano huu hauna data ya udongo, maji au soko ya shamba lako.',kind:'verify'},
    ] : [
      {title:'Verify current conditions',detail:'Check a current forecast from a trusted source and confirm field conditions before deciding to plant or move livestock.',kind:'verify'},
      {title:'Ask for local guidance',detail:'Share the crop or livestock decision with a county extension officer; this view has no farm-level soil, water, or market data.',kind:'verify'},
    ],
    follow_up:question.trim() ? swahili ? 'Ni uamuzi gani kuhusu zao, mifugo au soko unaofikiria?' : 'Which crop, livestock, or market decision are you weighing?' : '',
    voice_script:swahili
      ? `Kwa ${context.county}, ishara hii ni data ya mfano tu, si utabiri wa sasa. Thibitisha hali kwa chanzo cha eneo lako kabla ya kuchukua hatua.`
      : `${context.county} shows a synthetic demo signal, not a current forecast. Please verify local conditions before acting.`,
    safety_notice:swahili
      ? 'Usifanye maamuzi ya kupanda, kutibu mifugo au kuuza kutokana na ishara hii ya mfano pekee.'
      : 'Do not make planting, livestock treatment, or selling decisions from this demo signal alone.',
  };
}
async function advice(payload) {
  const county = counties.includes(payload.county) ? payload.county : null;
  if (!county) return {error:'Unknown county.'};
  const context = normalizedContext(payload,county);
  const question = typeof payload.question === 'string' ? payload.question.trim().slice(0,1200) : '';
  const focus = typeof payload.focus === 'string' ? payload.focus.trim().slice(0,240) : '';
  const language = languages.includes(payload.language) ? payload.language : 'en';
  if (countiesMentioned(question).length > 1) {
    return {
      mode:'mock',region:{name:county,type:'county'},insight:insightFor(context),sources:[context.source],comparisonUnavailable:true,
      advice:{
        summary:`Only ${county} is selected in this chat. There is no verified county comparison dataset, so I cannot compare the named regions.`,
        actions:[{title:'Select one county',detail:'Name one county at a time to move the map and inspect its sample signal.',kind:'verify'}],
        follow_up:'Which single county would you like to inspect?',
        voice_script:`Only ${county} is selected. Please choose one county at a time; the map indicators are synthetic examples.`,
        safety_notice:'Do not use synthetic county indicators as a basis for planting, livestock, or market decisions.',
      },
      languageFallback:language!=='en',
      workflow:[{step:'Bind the selected county',status:'complete'},{step:'Check comparison data availability',status:'insufficient'}],
    };
  }
  const system = `${mkulimaPrompt}\n\nReturn only the specified JSON advice object. Requested language: ${language}. Validated selected map context: ${JSON.stringify(context)}. User's decision focus: ${focus || 'not supplied'}. Do not infer unavailable forecast, farm, water, livestock, market, or cost data from a county name or demo indicator.`;
  const messages = [...normalizedHistory(payload.history),{role:'user',content:question || `Give a safe next step for ${county}.`}];
  try {
    const result = await requestAI(system,messages,700);
    if (result) {
      const parsed = parseAdvice(result.reply);
      if (!parsed) throw new Error('AI provider returned invalid advice JSON');
      return {
        mode:result.mode,region:{name:county,type:'county'},insight:insightFor(context),
        sources:[context.source],advice:parsed,
        workflow:[{step:'Bind the selected county',status:'complete'},{step:'Check signal provenance and missing inputs',status:'complete'},{step:'Prepare a verification-first next step',status:'complete'}],
      };
    }
  } catch (err) { console.error('Advice workflow fallback:',err.message); }
  return {
    mode:'mock',region:{name:county,type:'county'},insight:insightFor(context),
    sources:[context.source],advice:mockAdvice(context,question,language),
    languageFallback:!['en','sw'].includes(language),
    workflow:[{step:'Bind the selected county',status:'complete'},{step:'Check signal provenance and missing inputs',status:'complete'},{step:'Prepare a verification-first next step',status:'complete'}],
  };
}
const server=http.createServer(async (req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET' && url.pathname==='/api/health') return json(res,200,{ok:true,chatMode:process.env.AI_API_KEY&&process.env.AI_PROVIDER!=='mock'?'ai':'mock'});
  if(req.method==='POST' && url.pathname==='/api/chat') { try { const result=await chat(await body(req)); return json(res,result.error?400:200,result); } catch(e) { return json(res,e.message==='Request too large'?413:400,{error:e.message==='Request too large'?e.message:'Invalid request body.'}); } }
  if(req.method==='POST' && url.pathname==='/api/advice') { try { const result=await advice(await body(req)); return json(res,result.error?400:200,result); } catch(e) { return json(res,e.message==='Request too large'?413:400,{error:e.message==='Request too large'?e.message:'Invalid request body.'}); } }
  if(req.method!=='GET' && req.method!=='HEAD') return json(res,405,{error:'Method not allowed'});
  const pathname=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
  const file=resolve(root,'.'+pathname);
  if(!file.startsWith(root+'/')) return json(res,403,{error:'Forbidden'});
  try { const data=await readFile(file); const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.kml':'application/vnd.google-earth.kml+xml'}; res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'}); res.end(req.method==='HEAD'?undefined:data); }
  catch { json(res,404,{error:'Not found'}); }
});
  server.listen(port,'0.0.0.0',()=>console.log(`Shamba Signal running at http://localhost:${port} (chat: ${process.env.AI_API_KEY&&process.env.AI_PROVIDER!=='mock'?(process.env.AI_PROVIDER||'openai-compatible'):'mock'})`));
