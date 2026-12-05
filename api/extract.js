// Vercel serverless function. Env vars (all optional; missing providers are skipped):
// GEMINI_API_KEY (comma-separate several keys from different Google projects to multiply free quota),
// GROQ_API_KEY (also comma-separable), NVIDIA_API_KEY + NVIDIA_MODEL.
// Model IDs can be overridden with GEMINI_FAST_MODEL, GEMINI_MODEL, GROQ_MODEL (providers retire models often).
// Order is fastest-first: Gemini Flash-Lite -> Groq -> Gemini Flash -> NVIDIA. Each call times out in 9s.
const P=`You read business visiting cards (English, Hindi Devanagari, or bilingual). Return ONLY JSON: {"readable":boolean,"name":"","phone":"","company":"","designation":"","email":"","altPhone":"","website":"","address":""}.
Rules: Transliterate Hindi text into English letters. Copy only text actually printed on the card. If the image is blank, blurry, or not a business card, return {"readable":false}. Never guess or invent a value; use "" when a field is absent. Keep phone numbers with country code if printed.`;
const KEYS=['name','phone','company','email','website'];
const parse=t=>{const m=String(t||'').match(/\{[\s\S]*\}/);return m?JSON.parse(m[0]):null};
const good=d=>d&&d.readable!==false&&KEYS.some(k=>String(d[k]||'').trim());
const pick=v=>{const a=String(v||'').split(',').map(s=>s.trim()).filter(Boolean);return a.length?a[Math.floor(Math.random()*a.length)]:null};
const T=()=>AbortSignal.timeout(9000);

const gemini=model=>async img=>{
  const key=pick(process.env.GEMINI_API_KEY);if(!key)throw new Error('no key');
  const cfg={temperature:0,responseMimeType:'application/json'};
  const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
    method:'POST',signal:T(),headers:{'Content-Type':'application/json','x-goog-api-key':key},
    body:JSON.stringify({contents:[{parts:[{text:P},{inline_data:{mime_type:'image/jpeg',data:img}}]}],generationConfig:cfg})});
  if(!r.ok)throw new Error('http '+r.status);
  const d=parse((await r.json()).candidates?.[0]?.content?.parts?.[0]?.text);
  if(!d)throw new Error('bad json');return d;
};
const openai=(url,keys,model,json)=>async img=>{
  const key=pick(keys);if(!key||!model)throw new Error('no key');
  const r=await fetch(url,{method:'POST',signal:T(),headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
    body:JSON.stringify({model,temperature:0,max_tokens:500,...(json?{response_format:{type:'json_object'}}:{}),
      messages:[{role:'user',content:[{type:'text',text:P},{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+img}}]}]})});
  if(!r.ok)throw new Error('http '+r.status);
  const d=parse((await r.json()).choices?.[0]?.message?.content);
  if(!d)throw new Error('bad json');return d;
};

export default async function handler(req,res){
  if(req.method!=='POST')return res.status(405).end();
  const {image}=req.body||{};
  if(!image)return res.status(400).json({error:'no image'});
  const e=process.env;
  const providers=[
    e.GEMINI_API_KEY&&Object.assign(gemini(e.GEMINI_FAST_MODEL||'gemini-flash-lite-latest'),{n:'gemini-flash-lite'}),
    e.GROQ_API_KEY&&Object.assign(openai('https://api.groq.com/openai/v1/chat/completions',e.GROQ_API_KEY,e.GROQ_MODEL||'qwen/qwen3.8-27b',true),{n:'groq'}),
    e.GEMINI_API_KEY&&Object.assign(gemini(e.GEMINI_MODEL||'gemini-flash-latest'),{n:'gemini-flash'}),
    (e.NVIDIA_API_KEY&&e.NVIDIA_MODEL)&&Object.assign(openai('https://integrate.api.nvidia.com/v1/chat/completions',e.NVIDIA_API_KEY,e.NVIDIA_MODEL,false),{n:'nvidia'}),
  ].filter(Boolean);
  const tried=[];
  for(const p of providers){
    try{
      const d=await p(image);
      if(!good(d))return res.status(422).json({error:'unreadable'});
      delete d.readable;
      return res.status(200).json(d);
    }catch(err){tried.push(p.n+': '+err.message)}
  }
  res.status(502).json({error:'ai unavailable',configured:providers.length,tried});
}
