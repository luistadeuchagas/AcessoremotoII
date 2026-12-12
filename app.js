const $=id=>document.getElementById(id);
let peer,conn,call,localStream,micStream,authorized=false,lastPing=0;
async function cryptoKey(){let raw=localStorage.getItem('arbk');if(!raw){const k=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);raw=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw',k))));localStorage.setItem('arbk',raw)}return crypto.subtle.importKey('raw',Uint8Array.from(atob(raw),c=>c.charCodeAt(0)),'AES-GCM',false,['encrypt','decrypt'])}
async function saveFixedPass(p){if(!p){localStorage.removeItem('arbfixed');return}const iv=crypto.getRandomValues(new Uint8Array(12));const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},await cryptoKey(),new TextEncoder().encode(p));localStorage.setItem('arbfixed',JSON.stringify({iv:btoa(String.fromCharCode(...iv)),ct:btoa(String.fromCharCode(...new Uint8Array(ct)))}))}
async function loadFixedPass(){try{const s=JSON.parse(localStorage.getItem('arbfixed'));if(!s)return'';const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(atob(s.iv),c=>c.charCodeAt(0))},await cryptoKey(),Uint8Array.from(atob(s.ct),c=>c.charCodeAt(0)));return new TextDecoder().decode(pt)}catch(e){return''}}
const genPass=()=>Math.random().toString(36).slice(2,8).toUpperCase();
$('tempPass').textContent=genPass();
$('newPass').onclick=()=>$('tempPass').textContent=genPass();
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{document.querySelectorAll('nav button,.tab').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('tab-'+b.dataset.tab).classList.add('active')});
function log(el,t){$(el).textContent+=t+'\n'}
function resetToStart(){authorized=false;if(call)call.close();if(localStream)localStream.getTracks().forEach(t=>t.stop());$('remoteVideo').srcObject=null;$('screenEmpty').style.display='block';$('savedStatus').textContent='Offline';setState('aguardando conexão');document.querySelector('[data-tab=info]').click()}
function setState(s){$('state').textContent=s;$('status').textContent=s}
function qualityConstraints(){const q=$('quality').value;const h=q==='480'?480:720;return{video:{width:{ideal:h===720?1280:854},height:{ideal:h},frameRate:{ideal:30,max:30}},audio:true}}
async function tuneSender(pc){try{const sender=pc.getSenders().find(s=>s.track&&s.track.kind==='video');if(!sender)return;const p=sender.getParameters();p.encodings=p.encodings||[{}];p.encodings[0].maxBitrate=$('quality').value==='480'?900000:2500000;p.encodings[0].maxFramerate=30;p.degradationPreference='maintain-framerate';await sender.setParameters(p)}catch(e){}}
function setupConn(c){conn=c;c.on('open',()=>{setState('conectado');$('savedStatus').textContent='Online';startPing()});c.on('data',onData);c.on('close',resetToStart)}
function onData(d){
 if(d.type==='auth-request'){const okPass=d.pass===$('tempPass').textContent||($('unattended').checked&&window._fixedPass&&d.pass===window._fixedPass);
  const ok=okPass&&($('unattended').checked||confirm('Autorizar acesso remoto deste computador?'));
  authorized=ok;conn.send({type:'auth-result',ok});setState(ok?'acesso autorizado':'acesso negado');if(ok)shareScreen();}
 if(d.type==='auth-result'){authorized=d.ok;setState(d.ok?'autorizado — aguardando tela':'senha recusada');if(d.ok)document.querySelector('[data-tab=screen]').click()}
 if(d.type==='folder-request'){if(authorized&&window._localFiles)conn.send({type:'folder-list',files:window._localFiles.map(f=>f.webkitRelativePath||f.name)})}
 if(d.type==='folder-list'){$('remoteList').textContent=d.files.length?d.files.join('\n'):'Outro PC ainda não abriu uma pasta.'}
 if(d.type==='bye'){resetToStart();if(conn)conn.close()}
 if(d.type==='chat')log('chatLog','Outro PC: '+d.text);
 if(d.type==='ping')conn.send({type:'pong',t:d.t});
 if(d.type==='pong'){$('ping').textContent=Math.round(performance.now()-d.t)+' ms';adaptQuality(performance.now()-d.t)}
 if(d.type==='file-start'){window._rx={name:d.name,size:d.size,chunks:[],got:0};log('transferLog','Recebendo '+d.name)}
 if(d.type==='file-chunk'&&window._rx){window._rx.chunks.push(d.data);window._rx.got+=d.data.byteLength||d.data.length||0;log('transferLog','Recebendo… '+Math.round(window._rx.got/window._rx.size*100)+'%')}
 if(d.type==='file-end'&&window._rx){const blob=new Blob(window._rx.chunks);const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=window._rx.name;a.click();log('transferLog','Arquivo recebido: '+window._rx.name);window._rx=null}
}
function adaptQuality(ping){if($('quality').value!=='auto')return;$('qNow').textContent=ping>180?'480p (estabilizador)':'720p';$('rate').textContent=ping>180?'~0,9 Mbps':'~2,5 Mbps'}
function startPing(){setInterval(()=>{if(conn&&conn.open)conn.send({type:'ping',t:performance.now()})},2000)}
async function shareScreen(){try{localStream=await navigator.mediaDevices.getDisplayMedia(qualityConstraints());if(conn&&conn.peer){call=peer.call(conn.peer,localStream);tuneSender(call.peerConnection)}setState('compartilhando tela')}catch(e){alert('Não foi possível compartilhar a tela: '+e.message)}}
peer=new Peer(undefined,{debug:1});
peer.on('open',id=>{$('myId').textContent=id;setState('pronto para conexão autorizada')});
peer.on('connection',setupConn);
peer.on('call',c=>{if(!authorized&&!confirm('Receber tela/áudio deste computador?'))return;c.answer();call=c;c.on('stream',s=>{$('remoteVideo').srcObject=s;$('screenEmpty').style.display='none';document.querySelector('[data-tab=screen]').click()})});
peer.on('error',e=>setState('erro: '+e.type));
$('connectBtn').onclick=()=>{const id=$('remoteId').value.trim();if(!id)return alert('Digite o código do outro PC');localStorage.setItem('arbSavedCode',id);$('savedCode').textContent=id;setupConn(peer.connect(id,{reliable:true}));conn.on('open',()=>conn.send({type:'auth-request',pass:$('remotePass').value.trim().toUpperCase()}))};
$('disconnectBtn').onclick=()=>{if(conn&&conn.open)conn.send({type:'bye'});setTimeout(()=>{if(conn)conn.close();resetToStart()},150)};
$('shareBtn').onclick=shareScreen;
$('stopShareBtn').onclick=()=>{if(localStream)localStream.getTracks().forEach(t=>t.stop());setState('compartilhamento parado')};
$('chatSend').onclick=()=>{const t=$('chatInput').value.trim();if(t&&conn&&conn.open){conn.send({type:'chat',text:t});log('chatLog','Você: '+t);$('chatInput').value=''}};
$('pttBtn').addEventListener('pointerdown',async()=>{micStream=await navigator.mediaDevices.getUserMedia({audio:true});$('pttState').textContent='falando…';if(conn&&conn.peer)peer.call(conn.peer,micStream)});
$('pttBtn').addEventListener('pointerup',()=>{if(micStream)micStream.getTracks().forEach(t=>t.stop());$('pttState').textContent='mudo'});
$('sendFiles').onclick=async()=>{if(!conn||!conn.open||!authorized)return alert('Conecte e aguarde autorização primeiro');for(const f of $('fileInput').files){conn.send({type:'file-start',name:f.name,size:f.size});const buf=await f.arrayBuffer();const chunk=64*1024;for(let i=0;i<buf.byteLength;i+=chunk){conn.send({type:'file-chunk',data:buf.slice(i,i+chunk)});log('transferLog','Enviando '+f.name+' '+Math.round(Math.min(i+chunk,buf.byteLength)/buf.byteLength*100)+'%');await new Promise(r=>setTimeout(r,5))}conn.send({type:'file-end'});log('transferLog','Enviado: '+f.name)}};

$('pickLocal').onclick=()=>$('localDir').click();
$('localDir').onchange=e=>{window._localFiles=[...e.target.files];$('localList').textContent=window._localFiles.map(f=>f.webkitRelativePath||f.name).join('\n')||'Pasta vazia.';if(conn&&conn.open&&authorized)conn.send({type:'folder-list',files:window._localFiles.map(f=>f.webkitRelativePath||f.name)})};
$('askRemote').onclick=()=>{if(!conn||!conn.open)return alert('Conecte primeiro');conn.send({type:'folder-request'});$('remoteList').textContent='Pedindo pastas do outro PC…'};

loadFixedPass().then(p=>{window._fixedPass=p;if(p)$('fixedPass').placeholder='Senha fixa salva e criptografada ✓'});
$('fixedPass').addEventListener('change',async e=>{window._fixedPass=e.target.value;await saveFixedPass(e.target.value);e.target.value='';e.target.placeholder='Senha fixa salva e criptografada ✓';alert('Senha do acesso não supervisionado salva criptografada.')});

const saved=localStorage.getItem('arbSavedCode');if(saved){$('savedCode').textContent=saved;$('remoteId').value=saved;$('savedStatus').textContent='Offline'}
