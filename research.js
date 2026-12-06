// On-demand company intel with Google Search grounding: top 5 insights + pitch angles. Env: GEMINI_API_KEY, optional RESEARCH_MODEL.
import {CATALOG} from './_arboreal.js';
const pick=v=>{const a=String(v||'').split(',').map(s=>s.trim()).filter(Boolean);return a.length?a[Math.floor(Math.random()*a.length)]:null};
export default async function handler(req,res){
  if(req.method!=='POST')return res.status(405).end();
  const {company,name,designation,website,address}=req.body||{};
  if(!company)return res.status(400).json({error:'no company'});
  const key=pick(process.env.GEMINI_API_KEY);if(!key)return res.status(500).json({error:'no key'});
  const prompt=`You are a B2B sales research assistant. ${CATALOG}
Research this company with Google Search: "${company}"${website?` (website: ${website})`:''}${address?` (location hint: ${address})`:''}. Our contact: ${designation||'role unknown'} (use the job title only; do not research the person).
Find the 5 most useful, recent and specific insights for an ingredient sales rep (new product launches, brands, expansions, funding, sourcing or sugar-reduction/protein moves, certifications). For each, give a concrete pitch angle using ONLY what Arboreal supplies, e.g. "Recently launched protein bars: pitch yeast protein as a whey/pea alternative".
Rules: state only facts you actually found; never invent launches or numbers. If you find fewer than 5 solid insights, return fewer and say so. If the company cannot be identified, return an empty insights list and confidence "low".
Reply ONLY with JSON: {"insights":[{"insight":"short fact","pitch":"short pitch angle"}],"relationship_tips":["2 short tips to build a lasting relationship with this company"],"confidence":"high|medium|low"}`;
  try{
    const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.RESEARCH_MODEL||'gemini-flash-latest'}:generateContent`,{
      method:'POST',signal:AbortSignal.timeout(25000),headers:{'Content-Type':'application/json','x-goog-api-key':key},
      body:JSON.stringify({contents:[{parts:[{text:prompt}]}],tools:[{google_search:{}}],generationConfig:{temperature:0.2}})});
    if(!r.ok)return res.status(502).json({error:'http '+r.status});
    const t=(await r.json()).candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')||'';
    const m=t.match(/\{[\s\S]*\}/);if(!m)return res.status(502).json({error:'bad json'});
    const d=JSON.parse(m[0]);d.insights=(d.insights||[]).slice(0,5);
    return res.status(200).json(d);
  }catch(e){return res.status(502).json({error:String(e.message||e)})}
}
