// On-demand company intel with live web search: top 5 insights + pitch angles.
// Env: GEMINI_API_KEY (comma-separated keys are tried in turn on quota errors), optional RESEARCH_MODEL,
// TAVILY_API_KEY and/or EXA_API_KEY (optional, comma-separated ok): free path = search results + company website (Jina Reader) + a normal model.
// optional GROQ_API_KEY as a fallback (Groq browser search, model openai/gpt-oss-120b).
// What Arboreal sells. Edit to keep recommendations accurate (same text is in profile.js).
const CATALOG=`Arboreal Bioinnovations (India, founded 2015) is an R&D-led, vertically integrated B2B specialty food-ingredient company that also owns the D2C brand Magicleaf. It serves food, beverage, nutraceutical and FMCG brands and helps them launch products quickly through application/formulation support.
What Arboreal supplies:
- Sweeteners and sugar reduction: stevia (Reb A, Reb M 95%, blends), plus other sugar substitutes such as erythritol. Used in beverages, dairy, ice cream, chocolate, confectionery, bakery, protein products.
- Next-generation proteins: yeast protein, an alternative to whey, soy and pea for protein bars, powders, beverages and plant-based foods.
- Cocoa ingredients: cocoa powder (natural and alkalised), cocoa mass, couverture chocolate, and cocoa alternatives.
- Functional fibres, and pectin.
- Also in the range or pipeline (confirm with the team before promising): collagen, creatine and other functional ingredients.
Typical buyers: protein bar/powder and sports-nutrition brands, beverage, dairy and ice-cream makers, bakery, chocolate and confectionery makers, nutraceutical and D2C health brands.`;
const keys=v=>String(v||'').split(',').map(s=>s.trim()).filter(Boolean).sort(()=>Math.random()-.5);
const parse=t=>{const m=String(t||'').match(/\{[\s\S]*\}/);if(!m)throw new Error('bad json');const d=JSON.parse(m[0]);d.insights=(d.insights||[]).slice(0,5);return d};
const tavily=async q=>{
  for(const key of keys(process.env.TAVILY_API_KEY)){
    try{
      const r=await fetch('https://api.tavily.com/search',{method:'POST',signal:AbortSignal.timeout(9000),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        body:JSON.stringify({query:`${q} company news products launch funding expansion`,search_depth:'basic',max_results:8})});
      if(!r.ok)continue;
      return ((await r.json()).results||[]).map(x=>({title:x.title,url:x.url,text:x.content}));
    }catch(e){}
  }
  return [];
};
const exaSearch=async q=>{
  for(const key of keys(process.env.EXA_API_KEY)){
    try{
      const r=await fetch('https://api.exa.ai/search',{method:'POST',signal:AbortSignal.timeout(9000),
        headers:{'Content-Type':'application/json','x-api-key':key},
        body:JSON.stringify({query:`${q} latest news, product launches and funding`,numResults:6,contents:{text:{maxCharacters:600}}})});
      if(!r.ok)continue;
      return ((await r.json()).results||[]).map(x=>({title:x.title,url:x.url,text:x.text}));
    }catch(e){}
  }
  return [];
};
const siteText=async w=>{ // company's own website via the free Jina Reader (no key)
  if(!w)return '';
  try{
    const full=/^https?:/i.test(w)?w:'https://'+w;
    const r=await fetch('https://r.jina.ai/'+full,{signal:AbortSignal.timeout(7000),headers:{Accept:'text/plain'}});
    return r.ok?(await r.text()).replace(/\s+/g,' ').slice(0,2500):'';
  }catch(e){return ''}
};
const gather=async(company,website,address)=>{
  const q=`${company} ${address||''}`.trim();
  const [tv,ex,site]=await Promise.all([tavily(q),exaSearch(q),siteText(website)]);
  const seen=new Set(),u=[...tv,...ex].filter(x=>x.url&&!seen.has(x.url)&&seen.add(x.url)).slice(0,10);
  const text=(site?`COMPANY WEBSITE (${website}):\n${site}\n\n`:'')+'WEB RESULTS:\n'+u.map(x=>`- ${x.title}: ${String(x.text||'').slice(0,450)} (${x.url})`).join('\n');
  return {text,sources:u.slice(0,5).map(x=>x.url),n:u.length+(site?1:0)};
};
const summarise=async(company,designation,sn)=>{
  const p=`You are a B2B sales research assistant. ${CATALOG}
Company: "${company}". Contact role: ${designation||'unknown'} (use the job title only).
Web snippets (your ONLY source of facts):
${sn}

From ONLY these snippets, pick up to 5 of the most useful, recent and specific insights for an ingredient sales rep (launches, brands, funding, expansion, sourcing, sugar-reduction or protein moves). For each, give a concrete pitch angle using ONLY what Arboreal supplies, e.g. "Recently launched protein bars: pitch yeast protein as a whey/pea alternative".
Rules: never add facts that are not in the snippets. If the snippets are about a different company or are not useful, return an empty insights list and confidence "low".
Reply ONLY with JSON: {"insights":[{"insight":"short fact","pitch":"short pitch angle"}],"relationship_tips":["2 short tips to build a lasting relationship with this company"],"confidence":"high|medium|low"}`;
  for(const gk of keys(process.env.GEMINI_API_KEY)){
    try{
      const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.PROFILE_MODEL||'gemini-flash-lite-latest'}:generateContent`,{
        method:'POST',signal:AbortSignal.timeout(14000),headers:{'Content-Type':'application/json','x-goog-api-key':gk},
        body:JSON.stringify({contents:[{parts:[{text:p}]}],generationConfig:{temperature:0.2,responseMimeType:'application/json'}})});
      if(!r.ok)continue;
      return parse((await r.json()).candidates?.[0]?.content?.parts?.map(x=>x.text||'').join(''));
    }catch(e){}
  }
  for(const qk of keys(process.env.GROQ_API_KEY).slice(0,1)){
    try{
      const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',signal:AbortSignal.timeout(14000),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+qk},
        body:JSON.stringify({model:process.env.GROQ_MODEL||'qwen/qwen3.8-27b',temperature:0.2,response_format:{type:'json_object'},messages:[{role:'user',content:p}]})});
      if(!r.ok)continue;
      return parse((await r.json()).choices?.[0]?.message?.content);
    }catch(e){}
  }
  return null;
};
export default async function handler(req,res){
  if(req.method!=='POST')return res.status(405).end();
  const {company,name,designation,website,address}=req.body||{};
  if(!company)return res.status(400).json({error:'no company'});
  const prompt=`You are a B2B sales research assistant. ${CATALOG}
Research this company with web search: "${company}"${website?` (website: ${website})`:''}${address?` (location hint: ${address})`:''}. Our contact: ${designation||'role unknown'} (use the job title only; do not research the person).
Find the 5 most useful, recent and specific insights for an ingredient sales rep (new product launches, brands, expansions, funding, sourcing or sugar-reduction/protein moves, certifications). For each, give a concrete pitch angle using ONLY what Arboreal supplies, e.g. "Recently launched protein bars: pitch yeast protein as a whey/pea alternative".
Rules: state only facts you actually found; never invent launches or numbers. If you find fewer than 5 solid insights, return fewer and say so. If the company cannot be identified, return an empty insights list and confidence "low".
Reply ONLY with JSON: {"insights":[{"insight":"short fact","pitch":"short pitch angle"}],"relationship_tips":["2 short tips to build a lasting relationship with this company"],"confidence":"high|medium|low"}`;
  const errs=[],t0=Date.now(),left=()=>55000-(Date.now()-t0);
  const model=process.env.RESEARCH_MODEL||'gemini-flash-latest';
  if(process.env.TAVILY_API_KEY||process.env.EXA_API_KEY){ // free path: search APIs + company site + a normal model
    try{
      const g=await gather(company,website,address);
      if(g.n){const d=await summarise(company,designation,g.text);if(d){d.sources=g.sources;return res.status(200).json(d)}errs.push('summariser failed')}
      else errs.push('no search results')
    }catch(e){errs.push('gather '+(e.message||e))}
  }
  for(const key of keys(process.env.GEMINI_API_KEY)){
    if(left()<6000)break;
    try{
      const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
        method:'POST',signal:AbortSignal.timeout(Math.min(30000,left())),headers:{'Content-Type':'application/json','x-goog-api-key':key},
        body:JSON.stringify({contents:[{parts:[{text:prompt}]}],tools:[{google_search:{}}],generationConfig:{temperature:0.2}})});
      if(!r.ok){errs.push('gemini http '+r.status);continue}
      const t=(await r.json()).candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')||'';
      return res.status(200).json(parse(t));
    }catch(e){errs.push('gemini '+(e.message||e))}
  }
  for(const key of keys(process.env.GROQ_API_KEY).slice(0,1)){
    if(left()<6000){errs.push('out of time');break}
    try{
      const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',signal:AbortSignal.timeout(Math.min(25000,left())),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        body:JSON.stringify({model:'openai/gpt-oss-120b',temperature:0.2,tools:[{type:'browser_search'}],messages:[{role:'user',content:prompt}]})});
      if(!r.ok){errs.push('groq http '+r.status+' '+(await r.text()).slice(0,200));continue}
      return res.status(200).json(parse((await r.json()).choices?.[0]?.message?.content));
    }catch(e){errs.push('groq '+(e.message||e))}
  }
  res.status(502).json({error:'research unavailable',tried:errs});
}
