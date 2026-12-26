import {supabaseUrl,supabaseAnonKey} from '../src/studio/public-config.js'
let running=false
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const fail=(status,msg)=>res.status(status).send(msg)
 if(req.method!=='POST')return fail(405,'Použij POST.')
 const token=req.headers.authorization
 if(!/^Bearer [\w.-]+$/.test(token||''))return fail(401,'Přihlas se do AutoVýkupu.')
 if(req.headers['content-type']!=='application/octet-stream')return fail(415,'Očekávám JPEG.')
 try{
 const auth=await fetch((process.env.VITE_SUPABASE_URL||supabaseUrl)+'/auth/v1/user',{headers:{authorization:token,apikey:process.env.VITE_SUPABASE_ANON_KEY||supabaseAnonKey},signal:AbortSignal.timeout(9000)})
 if(!auth.ok)return fail(401,'Platnost přihlášení vypršela.')
 const user=await auth.json()
 if(!user.id||user.is_anonymous||!user.email_confirmed_at)return fail(403,'Je nutný potvrzený účet.')
 }catch{return fail(503,'Nelze ověřit účet.')}
 if(running)return fail(429,'Server je vytížený, zkus to znovu za chvíli.')
 running=true
 try{
 let bytes=req.body
 if(!Buffer.isBuffer(bytes)){
 const chunks=[]
 for await(const part of req)chunks.push(part)
 bytes=Buffer.concat(chunks)
 }
 if(bytes.length>4000000||bytes[0]!==255||bytes[1]!==216)return fail(400,'Neplatný nebo příliš velký JPEG.')
 const options=JSON.parse(req.headers['x-settings']||'{}')
 const {default:processPhoto}=await import('../src/studio/engine.cjs')
 const out=await processPhoto(bytes,options)
 res.setHeader('Content-Type','image/jpeg')
 res.setHeader('X-Plates',String(out.plates))
 return res.status(200).send(out.result)
 }catch(e){console.error('Studio:',e.code||e.name);return fail(422,'Zpracování se nezdařilo. Vyzkoušej snímek celého vozu.')}
 finally{running=false}
}
