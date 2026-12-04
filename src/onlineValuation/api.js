import { supabase } from '../supabase.js';
import { valuationScope } from './valuationScope.js';
export async function valuationApi(action, payload = {}, { isTest = import.meta.env.MODE === 'valuation-test' } = {}) {
 const { functionName } = valuationScope(isTest);
 const { data, error } = await supabase.functions.invoke(functionName, { body: { action, ...payload } });
 if (error) {
  let detail;
  try { detail = await error.context.json(); } catch { /* Network error has no response. */ }
  throw Object.assign(new Error(detail?.error || error.message), { code: detail?.code });
 }
 if (data?.error) throw new Error(data.error);
 return data;
}
export async function listSubmittedValuationRequests({ isTest = import.meta.env.MODE === 'valuation-test' } = {}) {
 const { data, error } = await supabase.from('valuation_requests')
  .select('id,number,submitted_at,brand:data->>brand,model:data->>model')
  .eq('is_test', isTest)
  .not('submitted_at', 'is', null)
  .order('submitted_at', { ascending: false })
  .order('id', { ascending: false })
  .limit(50);
 if (error) throw error;
 return data;
}

export async function optimizePhoto(file, { document: isDocument = false } = {}) {
 const formats = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
 const hasFileType = file.type && file.type !== 'application/octet-stream';
 const allowed = hasFileType ? formats.includes(file.type) : /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
 if (!allowed || file.size > 20000000) throw new Error('Vyberte fotografii JPEG, PNG, WebP nebo HEIC do 20 MB.');
 const canvas = document.createElement('canvas');
 const image = await decodePhoto(file);
 try {
  const width = image.source.naturalWidth ?? image.source.width;
  const height = image.source.naturalHeight ?? image.source.height;
  if (width * height > 60000000) throw new Error('Fotografie má příliš vysoké rozlišení.');
  if (isDocument && Math.min(width, height) < 600) {
   throw new Error('Fotografie technického průkazu je příliš malá. Vyfoťte jej znovu zblízka a ostře.');
  }
  const ratio = Math.min(1, (isDocument ? 2400 : 1800) / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  canvas.getContext('2d').drawImage(image.source, 0, 0, canvas.width, canvas.height);
 } finally {
  image.release();
 }
 let blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',isDocument ? 0.9 : 0.82));
 if (isDocument && blob?.size > 3145728) {
  blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',0.82));
 }
 if (!blob || blob.size > 3145728) throw new Error('Fotografii se nepodařilo zmenšit pod 3 MB.');
 return { blob, base64: await new Promise((resolve,reject) => { const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob); }) };
}

async function decodePhoto(file) {
 try {
  const bitmap = await createImageBitmap(file);
  return { source: bitmap, release: () => bitmap.close() };
 } catch {
  const url = URL.createObjectURL(file);
  try {
   const image = new Image();
   image.src = url;
   await image.decode();
   return { source: image, release: () => URL.revokeObjectURL(url) };
  } catch {
   URL.revokeObjectURL(url);
   throw new Error('Fotografii se nepodařilo otevřít. Pokud je ve formátu HEIC, vyberte kopii v JPEG.');
  }
 }
}
export async function loadRequest(id, { isTest = import.meta.env.MODE === 'valuation-test' } = {}) {
 const tables = ['valuation_requests','valuation_photos','valuation_notes','valuation_events','valuation_mail'];
 const results = await Promise.all(tables.map((table,index) => {let q=supabase.from(table).select('*'); return index===0?q.eq('id',id).eq('is_test',isTest).single():q.eq('request_id',id).order('created_at',{ascending:false});}));
 for(const r of results) if(r.error) throw new Error(r.error.message);
 const [request, photos, notes, events, mail] = results.map(r=>r.data);
 const signed = await Promise.all(photos.filter(p=>!p.removed).map(async p => {const {data,error}=await supabase.storage.from('valuation-photos').createSignedUrl(p.path,600);return {...p,url:error?null:data.signedUrl};}));
 return { ...request, photos:signed, notes, events, mail };
}
