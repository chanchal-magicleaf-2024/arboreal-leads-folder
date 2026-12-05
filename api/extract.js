// Vercel serverless function. Set GEMINI_API_KEY in project environment variables.
const MODELS=['gemini-2.5-flash','gemini-2.0-flash','gemini-2.5-flash-lite'];
const P=`You read business visiting cards (English, Hindi Devanagari, or bilingual). Return ONLY JSON: {"readable":boolean,"name":"","phone":"","company":"","designation":"","email":"","altPhone":"","website":"","address":""}.
Rules: Transliterate Hindi text into English letters. Copy only text actually printed on the card. If the image is blank, blurry, or not a business card, return {"readable":false}. Never guess or invent a value; use "" when a field is absent. Keep phone numbers with country code if printed.`;
export default async function handler(req,res){
  if(req.method!=='POST')return res.status(405).end();
  const {image}=req.body||{};
  if(!image)return res.status(400).json({error:'no image'});
  for(const m of MODELS){
    try{
      const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,{
        method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
        body:JSON.stringify({contents:[{parts:[{text:P},{inline_data:{mime_type:'image/jpeg',data:image}}]}],
          generationConfig:{temperature:0,responseMimeType:'application/json'}})});
      if(!r.ok)continue;
      const j=await r.json();
      const d=JSON.parse(j.candidates?.[0]?.content?.parts?.[0]?.text||'{}');
      const keys=['name','phone','company','email','website'];
      if(d.readable===false||!keys.some(k=>String(d[k]||'').trim()))return res.status(422).json({error:'unreadable'});
      delete d.readable;return res.status(200).json(d);
    }catch(e){}
  }
  res.status(502).json({error:'ai unavailable'});
}
