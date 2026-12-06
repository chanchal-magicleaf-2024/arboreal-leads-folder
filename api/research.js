// On-demand company intel with Google Search grounding: top 5 insights + pitch angles. Env: GEMINI_API_KEY, optional RESEARCH_MODEL.
// What Arboreal sells. Edit to keep recommendations accurate (same text is in profile.js and research.js).
const CATALOG=`Arboreal Bioinnovations (India, founded 2015) is an R&D-led, vertically integrated B2B specialty food-ingredient company that also owns the D2C brand Magicleaf. It serves food, beverage, nutraceutical and FMCG brands and helps them launch products quickly through application/formulation support.
What Arboreal supplies:
- Sweeteners and sugar reduction: stevia (Reb A, Reb M 95%, blends), plus other sugar substitutes such as erythritol. Used in beverages, dairy, ice cream, chocolate, confectionery, bakery, protein products.
- Next-generation proteins: yeast protein, an alternative to whey, soy and pea for protein bars, powders, beverages and plant-based foods.
- Cocoa ingredients: cocoa powder (natural and alkalised), cocoa mass, couverture chocolate, and cocoa alternatives.
- Functional fibres, and pectin.
- Also in the range or pipeline (confirm with the team before promising): collagen, creatine and other functional ingredients.
Typical buyers: protein bar/powder and sports-nutrition brands, beverage, dairy and ice-cream makers, bakery, chocolate and confectionery makers, nutraceutical and D2C health brands.`;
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
    if(!r.ok)return res.status(502).json({error:'http '+r.status,detail:(await r.text()).slice(0,300)});
    const t=(await r.json()).candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')||'';
    const m=t.match(/\{[\s\S]*\}/);if(!m)return res.status(502).json({error:'bad json'});
    const d=JSON.parse(m[0]);d.insights=(d.insights||[]).slice(0,5);
    return res.status(200).json(d);
  }catch(e){return res.status(502).json({error:String(e.message||e)})}
}
