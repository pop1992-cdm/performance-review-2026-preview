'use strict';
const sessions=new Map(),waiting=new Map(),encoder=new TextEncoder();
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
  const message=event.data;
  if(message?.type==='UNLOCK'&&typeof message.sessionId==='string'&&message.key&&message.manifest?.files){
    sessions.set(message.sessionId,{key:message.key,manifest:message.manifest});
    for(const resolve of waiting.get(message.sessionId)||[])resolve();waiting.delete(message.sessionId);
    event.ports[0]?.postMessage({ok:true});
  }else if(message?.type==='LOCK')sessions.delete(message.sessionId);
});
async function available(sessionId){
  if(sessions.has(sessionId))return true;
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const ready=new Promise(resolve=>{const list=waiting.get(sessionId)||[];list.push(resolve);waiting.set(sessionId,list);setTimeout(resolve,4000);});
  clients.filter(client=>client.url.startsWith(self.registration.scope)&&!client.url.includes('/view/')).forEach(client=>client.postMessage({type:'REQUEST_UNLOCK',sessionId}));
  await ready;return sessions.has(sessionId);
}
async function serve(url){
  const scope=new URL(self.registration.scope),relative=url.pathname.slice(scope.pathname.length+'view/'.length),parts=relative.split('/'),sessionId=parts.shift();
  if(!await available(sessionId))return new Response('請回到預覽首頁輸入密碼。',{status:401,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
  const itemPath=parts.map(p=>decodeURIComponent(p)).join('/'),session=sessions.get(sessionId),record=session.manifest.files[itemPath];
  if(!record)return new Response('找不到這份資料。',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
  try{
    const response=await fetch(new URL(record.file,self.registration.scope),{cache:'force-cache'});if(!response.ok)throw new Error('asset');
    const bytes=new Uint8Array(await response.arrayBuffer());
    let body;
    if(record.public)body=bytes;
    else{
      body=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:encoder.encode(itemPath)},session.key,bytes.slice(12));
      if(record.compression==='gzip')body=new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip'));
    }
    return new Response(body,{headers:{'Content-Type':record.mime,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
  }catch{return new Response('無法讀取這份資料，請回到預覽首頁重新登入。',{status:401,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});}
}
self.addEventListener('fetch',event=>{const url=new URL(event.request.url),scope=new URL(self.registration.scope);if(url.origin===scope.origin&&url.pathname.startsWith(scope.pathname+'view/'))event.respondWith(serve(url));});
