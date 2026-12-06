// Fast quick-profile (no web search): boilerplate, relevance score and potential requirement. Env: GEMINI_API_KEY, optional PROFILE_MODEL.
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
  const {company,name,designation,website,email,address}=req.body||{};
  if(!company)return res.status(400).json({error:'no company'});
  const key=pick(process.env.GEMINI_API_KEY);if(!key)return res.status(500).json({error:'no key'});
  const prompt=`You help an ingredient sales rep at a trade show. ${CATALOG}
A visitor gave their card: company "${company}"${website?`, website ${website}`:''}${email?`, email ${email}`:''}${address?`, location ${address}`:''}; contact title: ${designation||'unknown'}.
Using only what you reliably know about this company plus clues from its name, domain and the contact's title, produce a quick profile. If you do not recognise the company, say so, infer cautiously from the name/domain only, and set confidence to "low". Never invent facts, launches, numbers or clients.
Reply ONLY with JSON: {"boilerplate":"1-2 sentences: what the company does","relevance_score":1-10 integer (fit with Arboreal's range, 10 = very strong),"relevance_reason":"max 14 words","potential_requirements":[{"product":"one of: Sweeteners, Yeast protein, Protein, Cocoa ingredients, Fibre, Collagen, Creatine, Other","why":"max 14 words"}],"confidence":"high|medium|low"} with at most 3 potential_requirements.`;
  try{
    const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.PROFILE_MODEL||'gemini-flash-lite-latest'}:generateContent`,{
      method:'POST',signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/json','x-goog-api-key':key},
      body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.2,responseMimeType:'application/json'}})});
    if(!r.ok)return res.status(502).json({error:'http '+r.status,detail:(await r.text()).slice(0,300)});
    const t=(await r.json()).candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')||'';
    const m=t.match(/\{[\s\S]*\}/);if(!m)return res.status(502).json({error:'bad json'});
    const d=JSON.parse(m[0]);
    return res.status(200).json({boilerplate:d.boilerplate||'',score:Number(d.relevance_score)||0,reason:d.relevance_reason||'',requirements:d.potential_requirements||[],confidence:d.confidence||'low'});
  }catch(e){return res.status(502).json({error:String(e.message||e)})}
}
