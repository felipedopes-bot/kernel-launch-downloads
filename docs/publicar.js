"use strict";
const REPO="felipedopes-bot/kernel-launch-downloads";
const FEED="https://raw.githubusercontent.com/"+REPO+"/main/release.json";
const $=id=>document.getElementById(id);
let loaded=false;
async function refresh(){
  $("refresh").disabled=true;
  try{
    const r=await fetch(FEED+"?t="+Date.now(),{cache:"no-store"});
    if(!r.ok)throw Error("Falha na consulta");
    const current=(await r.json()).release;
    $("current-name").textContent=current?.name||"Nenhum APK publicado";
    $("current-version").textContent=current?.version||"—";
    $("current-package").textContent=current?.package||"—";
    const build=$("current-build");
    if(build)build.textContent=current?.sha256?.slice(0,12)||"—";
    $("current-size").textContent=current?((current.size/1048576).toFixed(2).replace(".",",")+" MB"):"—";
    $("current-status").textContent=current?"Disponível no Launcher":"Aguardando primeiro APK";
    if(!loaded&&current?.name&&!$("app-name").value)$("app-name").value=current.name;
    loaded=true;
  }catch(e){
    $("current-status").textContent="Não foi possível consultar";
  }finally{$("refresh").disabled=false;}
}
$("publish-form").addEventListener("submit",event=>{
  event.preventDefault();
  const title=$("app-name").value.trim();
  if(!title){$("message").textContent="Informe o nome do aplicativo.";return;}
  const url=new URL("https://github.com/"+REPO+"/releases/new");
  url.searchParams.set("tag","app-v"+Date.now().toString(36));
  url.searchParams.set("target","main");
  url.searchParams.set("title",title);
  url.searchParams.set("body",$("notes").value.trim());
  location.assign(url.toString());
});
$("refresh").addEventListener("click",refresh);
window.addEventListener("pageshow",()=>refresh());
refresh();
