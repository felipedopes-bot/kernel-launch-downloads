"use strict";
const OWNER="felipedopes-bot",REPO=OWNER+"/kernel-launch-downloads",API="https://api.github.com/repos/"+REPO,FEED="https://raw.githubusercontent.com/"+REPO+"/main/release.json";
const $=id=>document.getElementById(id);
const el={login:$("login"),loginSection:$("login-section"),token:$("token"),connect:$("connect"),loginMessage:$("login-message"),dashboard:$("dashboard"),logout:$("logout"),file:$("apk"),form:$("publish-form"),publish:$("publish"),message:$("publish-message"),link:$("release-link"),name:$("app-name"),notes:$("notes"),progress:$("progress"),progressBox:$("progress-box"),phase:$("phase"),percent:$("percent")};
let authorization="",current=null,selected=null,meta=null,busy=false,scanId=0,feedReady=false;
function message(node,value,kind=""){node.className="message"+(kind?" "+kind:"");node.textContent=value;}
function formatSize(bytes){return (bytes/1048576).toFixed(2).replace(".",",")+" MB";}
function canPublish(){el.publish.disabled=busy||!authorization||!feedReady||!selected||!meta||!el.name.value.trim();}
function setBusy(value){busy=value;el.file.disabled=value;el.name.disabled=value;el.notes.disabled=value;el.logout.disabled=value;$("refresh").disabled=value;canPublish();}
function phase(text,percent){el.progressBox.hidden=false;el.phase.textContent=text;el.percent.textContent=percent==null?"":percent+"%";if(percent==null)el.progress.removeAttribute("value");else el.progress.value=percent;}
async function api(url,method="GET",body){
  if(!url.startsWith("https://api.github.com/"))throw new Error("Destino não autorizado.");
  const headers={"Accept":"application/vnd.github+json","Authorization":"Bearer "+authorization};
  if(body!==undefined)headers["Content-Type"]="application/json";
  const response=await fetch(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
  let json={};try{json=await response.json();}catch{}
  if(!response.ok){
    if(response.status===401)throw new Error("Token inválido ou expirado.");
    const detail=typeof json.message==="string"?json.message.replace(/github_pat_[A-Za-z0-9_]+/g,"[token ocultado]").slice(0,350):"solicitação não concluída";
    const operation=method==="POST"&&url.endsWith("/releases")?"Criar publicação":method==="PATCH"?"Confirmar publicação":method==="GET"?"Consultar GitHub":"Operação";
    if(response.status===403||response.status===429){
      const remaining=response.headers?.get("x-ratelimit-remaining");
      const retry=response.headers?.get("retry-after");
      const requestId=response.headers?.get("x-github-request-id");
      const rate=remaining==="0"||response.status===429||/rate limit/i.test(detail);
      const hint=rate?"Limite de requisições atingido. Aguarde antes de tentar novamente.":"O GitHub recusou a operação. Confira a mensagem original.";
      throw new Error(operation+" ("+response.status+"): "+hint+" GitHub: "+detail+(retry?" Aguarde "+retry+" segundos.":"")+(requestId?" ID: "+requestId:""));
    }
    throw new Error(operation+" ("+response.status+"): "+detail+".");
  }
  return json;
}
function render(r){
  $("current-name").textContent=r?.name||"Nenhum APK publicado";
  $("current-status").textContent=r?"Publicado":"Aguardando primeiro APK";
  $("current-version").textContent=r?.version||"—";
  $("current-package").textContent=r?.package||"—";
  $("current-size").textContent=r?formatSize(r.size):"—";
  if(r&&!el.name.value)el.name.value=r.name;
}
async function refresh(quiet=false){
  try{
    const response=await fetch(FEED+"?t="+Date.now(),{cache:"no-store"});
    if(!response.ok)throw new Error();
    current=(await response.json()).release;feedReady=true;render(current);canPublish();return true;
  }catch{
    feedReady=false;canPublish();$("current-status").textContent="Não foi possível consultar";
    if(!quiet)message(el.message,"Não foi possível consultar a versão atual. Tente novamente.","error");
    return false;
  }
}
el.login.addEventListener("submit",async event=>{
  event.preventDefault();
  const supplied=el.token.value.trim();
  if(!supplied.startsWith("github_pat_")){message(el.loginMessage,"Use um token fine-grained, restrito ao repositório.","error");return;}
  authorization=supplied;el.token.value="";el.connect.disabled=true;message(el.loginMessage,"Verificando acesso…");
  try{
    const user=await api("https://api.github.com/user");
    if(user.login?.toLowerCase()!==OWNER.toLowerCase())throw new Error("Esta conta não é a administradora do KERNEL LAUNCH.");
    const repo=await api(API);
    if(repo.full_name?.toLowerCase()!==REPO.toLowerCase()||repo.permissions?.push===false)throw new Error("Sem autorização de escrita no repositório.");
    $("connected").textContent="Administrador conectado";
    el.loginSection.hidden=true;el.dashboard.hidden=false;el.logout.hidden=false;
    await refresh();
  }catch(e){authorization="";message(el.loginMessage,e.message||"Não foi possível conectar.","error");}
  finally{el.connect.disabled=false;}
});
el.logout.addEventListener("click",()=>{if(busy)return;authorization="";location.reload();});
$("refresh").addEventListener("click",()=>refresh());
el.name.addEventListener("input",canPublish);
function validate(){
  if(!meta)throw new Error("Selecione um APK válido.");
  if(current&&meta.package!==current.package)throw new Error("O APK deve manter o mesmo pacote: "+current.package);
  if(current&&BigInt(meta.versionCode)<=BigInt(current.versionCode))throw new Error("O código de versão precisa ser maior que "+current.versionCode+".");
}
async function choose(file){
  const id=++scanId;selected=null;meta=null;el.link.hidden=true;el.progressBox.hidden=true;$("metadata").hidden=true;canPublish();
  if(!file)return;
  $("drop-title").textContent=file.name;$("drop-detail").textContent=formatSize(file.size)+" · Lendo versão…";
  message(el.message,"");
  try{
    if(!file.name.toLowerCase().endsWith(".apk"))throw new Error("Selecione um arquivo .apk.");
    const result=await readApk(file);if(id!==scanId)return;
    selected=file;meta=result;validate();
    $("apk-version").textContent=result.version;$("apk-code").textContent=String(result.versionCode);$("apk-package").textContent=result.package;
    $("metadata").hidden=false;$("drop-detail").textContent=formatSize(file.size)+" · APK identificado";
    if(!el.name.value)el.name.value=current?.name||result.package;
    message(el.message,"Arquivo pronto para publicação.","success");
  }catch(e){if(id!==scanId)return;meta=null;selected=null;$("drop-detail").textContent="Selecione outro APK";message(el.message,e.message||"Não foi possível ler o APK.","error");}
  canPublish();
}
el.file.addEventListener("change",()=>choose(el.file.files[0]));
const drop=$("drop-area");
for(const name of ["dragenter","dragover"]){drop.addEventListener(name,e=>{e.preventDefault();if(!busy)drop.classList.add("drag");});}
drop.addEventListener("dragleave",()=>drop.classList.remove("drag"));
drop.addEventListener("drop",e=>{e.preventDefault();drop.classList.remove("drag");if(!busy)choose(e.dataTransfer.files[0]);});
function draftEditUrl(release){
  const prefix="https://github.com/"+REPO+"/releases/tag/";
  const url=release?.html_url;
  if(typeof url==="string"&&url.startsWith(prefix)){
    const id=url.slice(prefix.length);
    if(/^[A-Za-z0-9._-]+$/.test(id))return "https://github.com/"+REPO+"/releases/edit/"+encodeURIComponent(id);
  }
  return "https://github.com/"+REPO+"/releases";
}
function uploadAsset(release,file){
  const base=release.upload_url?.split("{")[0];
  const expected="https://uploads.github.com/repos/"+REPO+"/releases/"+release.id+"/assets";
  if(base!==expected)throw new Error("Endereço de upload não autorizado.");
  return new Promise((resolve,reject)=>{
    const request=new XMLHttpRequest();
    request.open("POST",base+"?name=application.apk");
    request.setRequestHeader("Authorization","Bearer "+authorization);
    request.setRequestHeader("Accept","application/vnd.github+json");
    request.setRequestHeader("Content-Type","application/octet-stream");
    request.upload.onprogress=e=>phase("Enviando APK",e.lengthComputable?Math.min(99,Math.round(e.loaded/e.total*100)):null);
    request.onload=()=>{let data={};try{data=JSON.parse(request.responseText);}catch{}
      if(request.status===201&&data.name==="application.apk"&&data.state==="uploaded"&&data.size===file.size)resolve(data);
      else {const detail=typeof data.message==="string"?data.message.replace(/github_pat_[A-Za-z0-9_]+/g,"[token ocultado]").slice(0,350):"O envio não foi confirmado.";reject(new Error("Enviar APK ("+request.status+"): "+detail));}
    };
    request.onerror=()=>reject(new Error("O navegador não concluiu o envio do arquivo."));
    request.ontimeout=()=>reject(new Error("O envio excedeu o tempo limite."));
    request.timeout=15*60*1000;
    request.send(file);
  });
}
el.form.addEventListener("submit",async event=>{
  event.preventDefault();
  if(el.publish.disabled)return;
  setBusy(true);el.link.hidden=true;message(el.message,"");
  let draft=null,tag=null,released=false;
  try{
    phase("Verificando versão atual",null);
    if(!await refresh(true))throw new Error("Não foi possível consultar a versão atual.");
    validate();
    const file=selected,expectedCode=meta.versionCode,name=el.name.value.trim(),notes=el.notes.value.trim();
    if(!name||name.length>100)throw new Error("Informe um nome de até 100 caracteres.");
    tag="app-v"+expectedCode+"-"+Date.now().toString(36);
    phase("Criando publicação",null);
    draft=await api(API+"/releases","POST",{tag_name:tag,target_commitish:"main",name,body:notes,draft:true,prerelease:false});
    if(!Number.isInteger(draft.id))throw new Error("O GitHub não confirmou o rascunho.");
    phase("Enviando APK",0);
    await uploadAsset(draft,file);
    phase("Publicando e iniciando validação",null);
    const result=await api(API+"/releases/"+draft.id,"PATCH",{draft:false,prerelease:false});
    if(result.draft!==false||result.tag_name!==tag)throw new Error("O GitHub não confirmou a publicação.");
    released=true;
    el.link.href="https://github.com/"+REPO+"/releases/tag/"+encodeURIComponent(tag);el.link.textContent="Ver publicação no GitHub";el.link.hidden=false;
    phase("Enviado. Aguardando validação",100);
    message(el.message,"APK publicado no GitHub. O Launcher só oferecerá a versão após a validação automática da assinatura e do pacote.","warning");
    const until=Date.now()+90000;
    while(Date.now()<until){
      await new Promise(resolve=>setTimeout(resolve,6000));
      if(await refresh(true)&&current?.download?.includes("/"+tag+"/")&&current.versionCode===expectedCode){
        phase("Atualização disponível",100);message(el.message,"Publicação concluída! O APK já está disponível no KERNEL LAUNCH.","success");
        selected=null;meta=null;el.file.value="";$("metadata").hidden=true;$("drop-title").textContent="Selecionar APK";$("drop-detail").textContent="Toque para escolher ou arraste o arquivo";break;
      }
    }
    if(selected)message(el.message,"APK enviado. A validação ainda não foi confirmada. Acompanhe na aba Actions do GitHub; o Launcher usará a versão anterior até concluir.","warning");
  }catch(e){
    const error=e.message||"Não foi possível publicar.";
    if(draft&&!released){
      message(el.message,error+" O rascunho já existe. Abra o link abaixo, anexe somente o APK original na seção de arquivos e publique. O Launcher validará a assinatura, o pacote e a versão automaticamente.","warning");
      el.link.href=draftEditUrl(draft);el.link.textContent="Concluir envio no GitHub";el.link.hidden=false;
    }else message(el.message,error,"error");
    el.progressBox.hidden=true;
  }finally{setBusy(false);}
});
