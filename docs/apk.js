/* Lightweight ZIP and Android binary XML metadata reader; no code is executed. */
(function (root) {
  "use strict";
  const MAX_MANIFEST=4*1024*1024;
  const read=(blob,start,end)=>blob.slice(start,end).arrayBuffer();
  const view=buffer=>new DataView(buffer);
  const u16=(v,i)=>v.getUint16(i,true),u32=(v,i)=>v.getUint32(i,true);
  const decoder=new TextDecoder();
  function error(message){throw new Error(message);}
  async function readManifest(blob){
    const tailStart=Math.max(0,blob.size-65557),tail=await read(blob,tailStart,blob.size),t=view(tail);
    let e=-1;
    for(let i=t.byteLength-22;i>=0;i--)if(u32(t,i)===0x06054b50&&i+22+u16(t,i+20)===t.byteLength){e=i;break;}
    if(e<0)error("O arquivo não é um APK/ZIP válido.");
    if(u16(t,e+4)||u16(t,e+6))error("Arquivos ZIP divididos não são compatíveis.");
    const count=u16(t,e+10),size=u32(t,e+12),offset=u32(t,e+16);
    if(count===65535||size===0xffffffff||offset===0xffffffff||size>32*1024*1024||offset+size>blob.size)error("Estrutura ZIP não compatível.");
    const cd=view(await read(blob,offset,offset+size));let pos=0,entry=null;
    for(let i=0;i<count;i++){
      if(pos+46>cd.byteLength||u32(cd,pos)!==0x02014b50)error("Diretório ZIP inválido.");
      const n=u16(cd,pos+28),x=u16(cd,pos+30),c=u16(cd,pos+32);
      if(pos+46+n+x+c>cd.byteLength)error("Diretório ZIP inválido.");
      const name=decoder.decode(new Uint8Array(cd.buffer,pos+46,n));
      if(name==="AndroidManifest.xml"){
        if(entry)error("Manifesto duplicado.");
        entry={method:u16(cd,pos+10),flags:u16(cd,pos+8),size:u32(cd,pos+24),compressed:u32(cd,pos+20),offset:u32(cd,pos+42)};
      }
      pos+=46+n+x+c;
    }
    if(!entry||!entry.size||entry.size>MAX_MANIFEST||entry.compressed>MAX_MANIFEST||entry.flags&1)error("Manifesto Android ausente ou inválido.");
    if(entry.offset+30>blob.size)error("Ficheiro ZIP truncado.");
    const h=view(await read(blob,entry.offset,entry.offset+30));
    if(u32(h,0)!==0x04034b50||u16(h,8)!==entry.method)error("Registro ZIP inválido.");
    const start=entry.offset+30+u16(h,26)+u16(h,28);
    if(start+entry.compressed>blob.size)error("Arquivo incompleto.");
    const bytes=blob.slice(start,start+entry.compressed);
    if(entry.method===0){const data=await bytes.arrayBuffer();if(data.byteLength!==entry.size)error("Manifesto truncado.");return data;}
    if(entry.method!==8||typeof DecompressionStream==='undefined')error("Compactação não compatível com este navegador.");
    const reader=bytes.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const chunks=[];let length=0;
    try{
      while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>MAX_MANIFEST)error("Manifesto muito grande.");chunks.push(value);}
    }finally{await reader.cancel().catch(()=>{});}
    if(length!==entry.size)error("Manifesto truncado.");
    const result=new Uint8Array(length);let at=0;for(const c of chunks){result.set(c,at);at+=c.length;}return result.buffer;
  }
  function parseManifest(data){
    const v=view(data),bytes=new Uint8Array(data);
    if(data.byteLength<8||u16(v,0)!==3||u32(v,4)>data.byteLength)error("Manifesto Android inválido.");
    const end=u32(v,4);let pos=u16(v,2),strings=[];
    const str=n=>n<strings.length?strings[n]:"";
    function poolString(offset,stop,utf8){
      let n;
      if(utf8){
        const getlen=()=>{if(offset>=stop)error("Texto inválido.");const a=bytes[offset++];return a&128?((a&127)<<8)|bytes[offset++]:a;};
        getlen();n=getlen();
      }else{
        let a=u16(v,offset);offset+=2;if(a&32768){a=((a&32767)<<16)|u16(v,offset);offset+=2;}n=a*2;
      }
      if(n<0||offset+n>stop)error("Texto inválido.");
      return new TextDecoder(utf8?"utf-8":"utf-16le").decode(bytes.subarray(offset,offset+n));
    }
    while(pos+8<=end){
      const kind=u16(v,pos),header=u16(v,pos+2),size=u32(v,pos+4),stop=pos+size;
      if(header<8||size<header||stop>end)error("Manifesto Android inválido.");
      if(kind===1){
        if(header<28)error("Tabela de textos inválida.");
        const count=u32(v,pos+8),flags=u32(v,pos+16),start=u32(v,pos+20);
        if(count>100000||pos+header+count*4>stop)error("Tabela de textos inválida.");
        strings=[];
        for(let i=0;i<count;i++){
          const offset=pos+start+u32(v,pos+header+4*i);if(offset<pos||offset>=stop)error("Texto inválido.");
          strings.push(poolString(offset,stop,!!(flags&256)));
        }
      }else if(kind===0x102&&header>=16){
        const node=pos+header;
        if(node+20>stop)error("Elemento inválido.");
        if(str(u32(v,node+4))==="manifest"){
          const start=u16(v,node+8),step=u16(v,node+10),count=u16(v,node+12),first=node+start;
          if(start<20||step<20||first+count*step>stop)error("Atributos inválidos.");
          const attrs={};
          for(let i=0;i<count;i++){
            const a=first+i*step,key=str(u32(v,a+4)),raw=u32(v,a+8),dtype=bytes[a+15],val=u32(v,a+16);
            attrs[key]=dtype===3?str(val):[0x10,0x11,0x12].includes(dtype)?val:raw!==0xffffffff?str(raw):null;
          }
          if(attrs.split||attrs.isFeatureSplit)error("Selecione um APK completo, não um APK dividido.");
          const code=(BigInt(attrs.versionCodeMajor||0)<<32n)|BigInt(attrs.versionCode||0);
          const pkg=attrs.package;
          if(code<1n||code>BigInt(Number.MAX_SAFE_INTEGER)||!pkg||!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(pkg)||pkg==="com.kernellaunch.app")error("Pacote ou versão não compatível. Escolha o APK que será distribuído, não o Launcher.");
          return {package:pkg,versionCode:Number(code),version:String(attrs.versionName||code)};
        }
      }
      pos=stop;
    }
    error("Manifesto Android não encontrado.");
  }
  async function readApk(blob){if(!blob||blob.size<22||blob.size>500*1024*1024)error("Escolha um APK completo de até 500 MB.");return parseManifest(await readManifest(blob));}
  root.readApk=readApk;
  if(typeof module!=="undefined")module.exports={readApk,parseManifest,readManifest};
})(typeof window!=="undefined"?window:globalThis);
