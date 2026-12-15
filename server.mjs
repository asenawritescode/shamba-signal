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
const counties = ['Turkana','Marsabit','Mandera','Wajir','West Pokot','Samburu','Isiolo','Meru','Tharaka-Nithi','Embu','Kitui','Machakos','Makueni','Garissa','Tana River','Lamu','Kilifi','Mombasa','Kwale','Taita-Taveta','Kajiado','Nairobi','Kiambu','Murang’a','Nyeri','Kirinyaga','Nyandarua','Laikipia','Nakuru','Baringo','Elgeyo-Marakwet','Uasin Gishu','Trans Nzoia','Nandi','Bungoma','Kakamega','Vihiga','Busia','Siaya','Kisumu','Homa Bay','Migori','Kisii','Nyamira','Kericho','Bomet','Narok'];

function json(res, code, value) { res.writeHead(code, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}); res.end(JSON.stringify(value)); }
async function body(req) { let s=''; for await (const chunk of req) { s+=chunk; if(s.length>20000) throw new Error('Request too large'); } return JSON.parse(s || '{}'); }
function mockReply(message, county='Makueni') {
  const q = message.toLowerCase();
  if (/highest|which counties|dry.?spell|risk/.test(q)) return 'The demo highlights Turkana, Mandera, Wajir, Makueni, Garissa, and Tana River for elevated dry-spell concern. These are synthetic examples, not live observations.';
  if (/explain|rain|outlook|forecast/.test(q)) return 'The map shows synthetic rainfall signals compared with a seasonal reference. County-scale information can miss farm-level soil, elevation, irrigation, and microclimate differences. Check a trusted local forecast before acting.';
  return `For ${county}, the prototype suggests checking for locally confirmed rainfall before planting and considering staggered planting to spread weather risk. This is a mock response based on synthetic demo data, not agronomic advice.`;
}
async function chat(payload) {
  const message = String(payload.message || '').trim();
  if (!message || message.length > 2000) return {error:'Enter a message under 2,000 characters.'};
  const county = counties.includes(payload.county) ? payload.county : 'Makueni';
  const system = `You are Shamba Signal, a cautious climate decision-support demo for Kenyan agriculture. Give concise, practical explanations. Current UI context: selected county=${county}; all displayed climate indicators are synthetic mock values, not live KADIC/KIAMIS or forecast data. Never claim dashboard access, invent observed facts, or present output as verified agronomic advice. Explain data limitations and suggest local validation. If asked about risk, make clear that demo values are synthetic.`;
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
    } catch (err) { console.error('AI workflow fallback:',err.message); return {reply:mockReply(message,county)+' (AI provider unavailable; mock response.)',mode:'mock'}; }
  }
  return {reply:mockReply(message,county),mode:'mock'};
}
const server=http.createServer(async (req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET' && url.pathname==='/api/health') return json(res,200,{ok:true,chatMode:process.env.AI_API_KEY?'ai':'mock'});
  if(req.method==='POST' && url.pathname==='/api/chat') { try { const result=await chat(await body(req)); return json(res,result.error?400:200,result); } catch(e) { return json(res,e.message==='Request too large'?413:400,{error:e.message==='Request too large'?e.message:'Invalid request body.'}); } }
  if(req.method!=='GET' && req.method!=='HEAD') return json(res,405,{error:'Method not allowed'});
  const pathname=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
  const file=resolve(root,'.'+pathname);
  if(!file.startsWith(root+'/')) return json(res,403,{error:'Forbidden'});
  try { const data=await readFile(file); const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.kml':'application/vnd.google-earth.kml+xml'}; res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'}); res.end(req.method==='HEAD'?undefined:data); }
  catch { json(res,404,{error:'Not found'}); }
});
  server.listen(port,'0.0.0.0',()=>console.log(`Shamba Signal running at http://localhost:${port} (chat: ${process.env.AI_API_KEY?(process.env.AI_PROVIDER||'openai-compatible'):'mock'})`));
