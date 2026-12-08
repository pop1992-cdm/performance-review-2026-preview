'use strict';
(() => {
  const form=document.getElementById('login-form'),password=document.getElementById('password'),button=document.getElementById('unlock'),status=document.getElementById('login-status');
  const panel=document.getElementById('login-panel'),bar=document.getElementById('session-bar'),frame=document.getElementById('preview-frame');
  const encoder=new TextEncoder();let session=null,registration=null;
  const unbase64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  async function openEncrypted(bytes,key,aad,compression){
    const raw=new Uint8Array(bytes),plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12),additionalData:encoder.encode(aad)},key,raw.slice(12));
    if(compression==='gzip')return await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return plain;
  }
  async function worker(){
    registration=await navigator.serviceWorker.register('sw.js',{scope:'./',updateViaCache:'none'});
    await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('worker-not-ready')),12000);navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timer);resolve();},{once:true});});
    return registration.active||navigator.serviceWorker.controller;
  }
  async function sendSession(target){
    if(!session)return;
    await new Promise((resolve,reject)=>{const channel=new MessageChannel(),timer=setTimeout(()=>reject(new Error('worker-timeout')),10000);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();e.data?.ok?resolve():reject(new Error('worker-configuration'));};target.postMessage({type:'UNLOCK',...session},[channel.port2]);});
  }
  function lock(){
    if(session)(registration?.active||navigator.serviceWorker.controller)?.postMessage({type:'LOCK',sessionId:session.sessionId});
    session=null;frame.src='about:blank';frame.hidden=true;bar.hidden=true;panel.hidden=false;status.textContent='';password.value='';password.focus();
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(button.disabled)return;button.disabled=true;button.textContent='驗證中…';status.textContent='';
    try{
      if(!crypto.subtle||!('serviceWorker' in navigator))throw new Error('unsupported-browser');
      const config=await fetch('config.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('configuration');return r.json();});
      const material=await crypto.subtle.importKey('raw',encoder.encode(password.value),'PBKDF2',false,['deriveKey']);
      const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:unbase64(config.salt),iterations:config.iterations},material,{name:'AES-GCM',length:256},false,['decrypt']);
      const encrypted=await fetch(config.manifest,{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('manifest');return r.arrayBuffer();});
      const manifest=JSON.parse(new TextDecoder().decode(await openEncrypted(encrypted,key,'manifest-v1','gzip')));
      if(!manifest.files?.['index.html'])throw new Error('invalid-manifest');
      session={sessionId:Array.from(crypto.getRandomValues(new Uint8Array(20)),b=>b.toString(16).padStart(2,'0')).join(''),key,manifest};
      await sendSession(await worker());password.value='';panel.hidden=true;bar.hidden=false;frame.hidden=false;frame.src=new URL('view/'+session.sessionId+'/index.html',location.href).href;
    }catch(error){
      session=null;status.textContent=error.name==='OperationError'?'密碼不正確，請確認後再試。':'無法載入預覽，請使用新版瀏覽器並重新整理後再試。';password.focus();
    }finally{button.disabled=false;button.textContent='開啟預覽 →';}
  });
  document.getElementById('show-password').addEventListener('change',event=>{password.type=event.target.checked?'text':'password';});
  document.getElementById('logout').addEventListener('click',lock);
  navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='REQUEST_UNLOCK'&&session?.sessionId===event.data.sessionId)sendSession(event.source).catch(()=>{});});
  setInterval(()=>{if(session&&(registration?.active||navigator.serviceWorker.controller))sendSession(registration?.active||navigator.serviceWorker.controller).catch(()=>{});},20000);
  window.addEventListener('pagehide',()=>{if(session)(registration?.active||navigator.serviceWorker.controller)?.postMessage({type:'LOCK',sessionId:session.sessionId});});
})();
