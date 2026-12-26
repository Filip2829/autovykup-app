// OpenCV Zoo YuNet license plate model. Multi-scale BGR tiles and box suppression.
const ort=require('onnxruntime-node'), sharp=require('sharp')
const priors=[]
for(const [k,sizes] of [[10,16,24],[32,48],[64,96],[128,192,256]].entries()){
 const step=8<<k
 for(let y=0;y<Math.floor(240/step);y++)for(let x=0;x<Math.floor(320/step);x++)for(const size of sizes)priors.push([(x+.5)*step,(y+.5)*step,size])
}
module.exports=async function detect(net,file){
 const found=[]
 for(const scale of [1,2,3]){
 const W=320*scale,H=240*scale
 const rgb=await sharp(file).removeAlpha().resize(W,H,{fit:'fill'}).raw().toBuffer()
 for(let top of scale===1?[0]:[H/2-120,H-240])for(let left=0;left<=W-320;left+=160){
 const n=320*240,a=new Float32Array(3*n)
 for(let i=0;i<n;i++){const j=3*((top+Math.floor(i/320))*W+left+i%320);a[i]=rgb[j+2];a[n+i]=rgb[j+1];a[2*n+i]=rgb[j]}
 const {loc,conf,iou}=await net.run({input:new ort.Tensor('float32',a,[1,3,240,320])})
 for(let i=0;i<priors.length;i++){
 const score=Math.sqrt(conf.data[2*i+1]*Math.max(0,Math.min(1,iou.data[i])))
 if(score<.55)continue
 const [x,y,z]=priors[i], d=loc.data
 const xs=[4,6,10,12].map(t=>x+d[14*i+t]*.1*z),ys=[5,7,11,13].map(t=>y+d[14*i+t]*.1*z)
 const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys)
 if(w<13||w/h<.85||h<5||w/h>6)continue
 found.push({x:(left+Math.min(...xs)+w/2)/W,y:(top+Math.min(...ys)+h/2)/H,w:w/W*1.28,h:h/H*1.46,score})
 }
 }}
 const keep=[]
 for(const b of found.sort((a,b)=>b.score-a.score))if(!keep.some(t=>Math.abs(t.x-b.x)<t.w*.6&&Math.abs(t.y-b.y)<t.h*.6))keep.push(b)
 return keep
}
