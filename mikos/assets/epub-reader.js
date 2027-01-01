/* Read a verified EPUB in the browser without uploading it or expanding it on the server.
   Strict ZIP limits, local resources only, and a scriptless sandboxed reading frame. */
'use strict';
(() => {
  const MAX_FILE = 80 * 1024 * 1024;
  const MAX_ENTRY = 32 * 1024 * 1024;
  const MAX_TOTAL = 256 * 1024 * 1024;
  const MAX_COUNT = 4096;
  const utf = new TextDecoder('utf-8', {fatal:true});
  const bad = () => { throw Error('Invalid or unsupported EPUB'); };
  const same = (a,b) => a.length===b.length && a.every((v,i)=>v===b[i]);
  function safeName(n) {
    return typeof n==='string' && n.length>0 && !n.startsWith('/') &&
      !/[\\\\\x00-\x1f\x7f]/.test(n) && !n.split('/').some(s=>s==='.'||s==='..'||!s);
  }
  function crc32(bytes) {
    let c=0xffffffff;
    for(const v of bytes){c^=v;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
    return (c^0xffffffff)>>>0;
  }
  function zip(bytes) {
    if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>MAX_FILE)bad();
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
    let e=-1;
    for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--){
      if(u32(p)===0x06054b50&&p+22+u16(p+20)===bytes.length){e=p;break;}
    }
    if(e<0||u16(e+4)!==0||u16(e+6)!==0||u16(e+8)!==u16(e+10))bad();
    const count=u16(e+10),cdSize=u32(e+12),cd=u32(e+16);
    if(!count||count>MAX_COUNT||cd+cdSize!==e)bad();
    let p=cd,total=0;const entries=new Map(),ranges=[];
    for(let i=0;i<count;i++){
      if(p+46>e||u32(p)!==0x02014b50)bad();
      const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),packed=u32(p+20),unpacked=u32(p+24);
      const nl=u16(p+28),xl=u16(p+30),cl=u16(p+32),disk=u16(p+34),off=u32(p+42),end=p+46+nl+xl+cl;
      if(end>e||flags&1||flags&64||disk!==0||![0,8].includes(method)||unpacked>MAX_ENTRY||total+unpacked>MAX_TOTAL)bad();
      const nameBytes=bytes.subarray(p+46,p+46+nl);
      const name=utf.decode(nameBytes);p=end;
      const directory=name.endsWith('/');
      const clean=directory?name.slice(0,-1):name;
      if(!safeName(clean)||entries.has(clean)||off+30>cd||u32(off)!==0x04034b50||u16(off+6)!==flags||u16(off+8)!==method)bad();
      const ln=u16(off+26),lx=u16(off+28),start=off+30+ln+lx,stop=start+packed;
      if(start>cd||stop>cd||!same(nameBytes,bytes.subarray(off+30,off+30+ln))||
         (method===0&&packed!==unpacked))bad();
      ranges.push([off,stop]);total+=unpacked;
      entries.set(clean,{directory,start,stop,method,unpacked,crc});
    }
    if(p!==e)bad();
    ranges.sort((a,b)=>a[0]-b[0]);
    if(ranges.some((a,i)=>i>0&&a[0]<ranges[i-1][1]))bad();
    async function read(name){
      const z=entries.get(name);if(!z||z.directory)bad();
      const part=bytes.subarray(z.start,z.stop);let out;
      if(z.method===0)out=part;
      else{
        if(typeof DecompressionStream!=='function')bad();
        const reader=new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        out=new Uint8Array(z.unpacked);let pos=0;
        try{while(true){const {done,value}=await reader.read();if(done)break;if(pos+value.length>out.length)bad();
          out.set(value,pos);pos+=value.length;}if(pos!==out.length)bad();
        }catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
      }
      if(out.length!==z.unpacked||crc32(out)!==z.crc)bad();
      return out;
    }
    return {read,text:async name=>utf.decode(await read(name)),has:name=>entries.has(name)&&!entries.get(name).directory};
  }
  function path(base,ref) {
    if(typeof ref!=='string'||!ref||/^[a-z][a-z0-9+.-]*:/i.test(ref)||ref.startsWith('/')||ref.includes('?')||ref.includes('\\'))bad();
    const raw=decodeURIComponent(ref.split('#')[0]);
    if(!raw||raw.startsWith('/')||/[\\\\\x00-\x1f\x7f]/.test(raw))bad();
    const parts=base.split('/').slice(0,-1);
    for(const s of raw.split('/')){if(!s||s==='.')continue;if(s==='..'){if(!parts.length)bad();parts.pop();}else parts.push(s);}
    const result=parts.join('/');if(!safeName(result))bad();return result;
  }
  const raster = new Map([['image/jpeg','image/jpeg'],['image/png','image/png'],['image/gif','image/gif'],
    ['image/webp','image/webp'],['image/avif','image/avif'],['image/svg+xml','image/svg+xml'],
    ['font/woff','font/woff'],['font/woff2','font/woff2'],['font/ttf','font/ttf'],['font/otf','font/otf'],
    ['application/font-woff','font/woff'],['application/x-font-ttf','font/ttf'],['application/vnd.ms-opentype','font/otf']]);
  const htmlType = new Set(['application/xhtml+xml','text/html']);
  function xml(text){
    if(/<!DOCTYPE/i.test(text))bad();
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)bad();return doc;
  }
  const elements=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
  const first=(node,name)=>elements(node,name)[0];
  function dataURL(mime,bytes){
    let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return 'data:'+mime+';base64,'+btoa(s);
  }
  // Numeric geometry is an observation, not an editorial correction.
  const dim=n=>Number.isSafeInteger(n)&&n>=64&&n<=8192;
  function viewportSize(content){
    if(typeof content!=='string')return null;
    const values={};
    for(const token of content.split(/[,;]/)){
      const m=/^\s*(width|height)\s*=\s*(\d+)\s*$/i.exec(token);
      if(m){const key=m[1].toLowerCase(),n=Number(m[2]);if(key in values||!dim(n))return null;values[key]=n;}
    }
    return dim(values.width)&&dim(values.height)?{width:values.width,height:values.height}:null;
  }
  function pixelBox(css){
    if(typeof css!=='string')return null;
    const clean=css.replace(/\/\*[\s\S]*?\*\//g,'');
    const w=[...clean.matchAll(/(?:^|;)\s*width\s*:\s*(\d+)px\s*(?:!important\s*)?(?=;|$)/gi)];
    const h=[...clean.matchAll(/(?:^|;)\s*height\s*:\s*(\d+)px\s*(?:!important\s*)?(?=;|$)/gi)];
    if(!w.length||!h.length)return null;
    const width=Number(w.at(-1)[1]),height=Number(h.at(-1)[1]);
    return dim(width)&&dim(height)?{width,height}:null;
  }
  function pageGeometry(viewport,styles,bodyStyle='',rootStyle='',fixed=false){
    const declared=viewportSize(viewport);
    const boxes=[];
    for(const style of styles||[]){
      if(typeof style!=='string')continue;
      // Recognize the specific explicit common-canvas declarations in V6.
      for(const m of style.matchAll(/(?:^|[}])\s*(?:html\s*,\s*body|body\s*,\s*html)\s*\{([^{}]+)\}/gi)){
        const box=pixelBox(m[1]);if(box)boxes.push(box);
      }
    }
    for(const value of [rootStyle,bodyStyle]){const box=pixelBox(value);if(box)boxes.push(box);}
    if(!declared&&!fixed)return null;
    if(!declared&&!boxes.length)return {status:'missing',width:null,height:null,declared:null,canvas:null};
    const dims=[...(declared?[declared]:[]),...boxes];
    const width=Math.max(...dims.map(x=>x.width)),height=Math.max(...dims.map(x=>x.height));
    const canvas=boxes.length?{width:Math.max(...boxes.map(x=>x.width)),height:Math.max(...boxes.map(x=>x.height))}:null;
    const conflict=dims.some(x=>x.width!==width||x.height!==height);
    return {status:!declared?'missing_viewport':conflict?'conflict':'declared',width,height,declared,canvas};
  }
  function fitCanvas(geometry,availableWidth){
    if(!geometry||!dim(geometry.width)||!dim(geometry.height)||!Number.isFinite(availableWidth)||availableWidth<1)return null;
    const scale=Math.min(1,availableWidth/geometry.width);
    return {scale,visualWidth:geometry.width*scale,visualHeight:geometry.height*scale,left:(availableWidth-geometry.width*scale)/2};
  }
  async function sha256(bytes){
    if(!globalThis.crypto?.subtle)bad();
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function fetchBytes(url,expected){
    if(!Number.isInteger(expected)||expected<1||expected>MAX_FILE)bad();
    if(new URL(url,location.href).origin!==location.origin)bad();
    const response=await fetch(url,{credentials:'same-origin',redirect:'error'});
    if(!response.ok)bad();
    const r=response.body?.getReader();if(!r)bad();
    const out=new Uint8Array(expected);let n=0;
    try{while(true){const {done,value}=await r.read();if(done)break;if(n+value.length>expected)bad();out.set(value,n);n+=value.length;}
      if(n!==expected)bad();
    }catch(e){await r.cancel().catch(()=>{});throw e;}finally{r.releaseLock();}
    return out;
  }
  const CSP="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; object-src 'none'; frame-src 'none'; media-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'";
  async function openBytes(bytes,expect){
    if(bytes.length!==expect.bytes||await sha256(bytes)!==expect.sha256)bad();
    try{return await parseVerified(bytes,expect.sha256);}
    catch(error){error.integrityVerified=true;throw error;}
  }
  // The web reader already presents the illustrations. Suppress only the
  // standalone EPUB navigation prompt, never prose, image data or alt text.
  function originalPagePrompt(value){
    return /^ver p[aá]gina ilustrada original[.…)»›→↗:]*$/i.test(
      value.normalize('NFC').replace(/[\u200b\u00ad]/g,'').replace(/\s+/g,' ').trim().replace(/\s+([.…)»›→↗:])/g,'$1')
    );
  }
  function cleanPagePrompts(body){
    const labels=new Set(['a','p','span','div','summary','figcaption','small','strong','em','button','li']);
    function visit(parent){
      for(const node of Array.from(parent.childNodes)){
        if(node.nodeType===3){
          if(originalPagePrompt(node.nodeValue))node.remove();
          continue;
        }
        if(node.nodeType!==1)continue;
        const tag=node.localName.toLowerCase();
        if(['script','style','svg','math','pre','code','img','image'].includes(tag))continue;
        if(labels.has(tag)&&originalPagePrompt(node.textContent)){
          if(tag==='summary'&&parent.localName==='details'){
            parent.replaceWith(...Array.from(parent.childNodes));
          }
          if(!node.querySelector('img,image,svg,picture,math')){
            node.remove();
            continue;
          }
        }
        visit(node);
      }
    }
    visit(body);
  }
  // Reviewed facsimiles and flattened index pages belong to these exact editions.
  const editions = {
    "82231b3835020bb40478b0c68bdb4f8ad696de2d01c36b091c8d796f9ef04764": {
      "family": "EPUB/p039.xhtml",
      "images": {
        "EPUB/img/page-002.jpg": "Guarda verde oscuro con líneas doradas que ondulan de lado a lado.",
        "EPUB/img/page-006.jpg": "Sofía se agacha junto a unas piedras y una margarita blanca.",
        "EPUB/img/page-008.jpg": "Bajo una enorme margarita, Sofía se encuentra frente a un erizo.",
        "EPUB/img/page-010.jpg": "Sofía se inclina hacia una luz dorada entre las raíces de un árbol.",
        "EPUB/img/page-012.jpg": "Sofía y una luz dorada se asoman desde orillas opuestas del agua.",
        "EPUB/img/page-014.jpg": "Sofía trepa por un tronco junto a un caracol.",
        "EPUB/img/page-018.jpg": "Dos luces brillan entre las raíces mientras Sofía observa el sendero.",
        "EPUB/img/page-020.jpg": "Sofía se sienta con las rodillas recogidas al pie de un árbol bajo la lluvia.",
        "EPUB/img/page-021.jpg": "La lluvia cae sobre un claro con charcos, flores y un hongo.",
        "EPUB/img/page-022.jpg": "Sofía observa un pequeño destello blanco junto a una hoja caída.",
        "EPUB/img/page-024.jpg": "Desde debajo de un hongo, Sofía mira una luz cobijada por una hoja.",
        "EPUB/img/page-026.jpg": "Sofía levanta una hoja grande y descubre un resplandor debajo.",
        "EPUB/img/page-028.jpg": "Sofía avanza con los brazos abiertos por un tronco caído.",
        "EPUB/img/page-030.jpg": "Sofía acerca la mano a un punto luminoso al pie de un árbol.",
        "EPUB/img/page-032.jpg": "En casa, Sofía dibuja en un cuaderno abierto junto a la ventana.",
        "EPUB/img/page-036.jpg": "Página de descanso color crema.",
        "EPUB/img/page-037.jpg": "Guarda verde con finas líneas onduladas."
      }
    },
    "e06754a07d3e48561b5bd171530af34e2bc8fdd912249ace7788f6db36542644": {
      "family": "EPUB/p054.xhtml",
      "images": {
        "EPUB/img/page-002.jpg": "Guarda verde con finas líneas onduladas.",
        "EPUB/img/page-007.jpg": "Con su mochila a la espalda, Sofía despliega un mapa junto a las raíces de un árbol.",
        "EPUB/img/page-014.jpg": "Sofía estudia un mapa en una biblioteca circular construida dentro de un árbol.",
        "EPUB/img/page-016.jpg": "Entre pequeñas casas, Sofía observa una maceta junto a una ardilla y un robot.",
        "EPUB/img/page-021.jpg": "Sofía mira un hilo dorado que se curva junto a una puerta azul entre las raíces.",
        "EPUB/img/page-026.jpg": "Una tortuga y Sofía se miran junto a una pasarela sobre el arroyo.",
        "EPUB/img/page-028.jpg": "Un puente de madera cruza el arroyo cerca de una casa entre raíces.",
        "EPUB/img/page-029.jpg": "Senderos sinuosos unen las casas de una aldea en una ladera verde.",
        "EPUB/img/page-030.jpg": "Varios conejos y una ardilla se reúnen junto al agua.",
        "EPUB/img/page-035.jpg": "Un castor con delantal trabaja frente a un banco de herramientas.",
        "EPUB/img/page-040.jpg": "De noche, Sofía lee en la cama a la luz de una lámpara.",
        "EPUB/img/page-043.jpg": "Sofía estudia un mapa junto a un puente de madera y una tortuga.",
        "EPUB/img/page-046.jpg": "Sofía abre un cuaderno en un banco junto a una ardilla.",
        "EPUB/img/page-051.jpg": "Página de descanso color crema.",
        "EPUB/img/page-052.jpg": "Guarda verde oscuro con líneas doradas onduladas."
      }
    },
    "a16eddcd9e8d47a139ccb727448fbc15dde712055f428ebe7c9b2e170d16934b": {
      "family": "EPUB/p075.xhtml",
      "images": {
        "EPUB/img/page-002.jpg": "Guarda azul oscuro.",
        "EPUB/img/page-034.jpg": "Una joven con mochila cruza una azotea mojada, con la ciudad al fondo.",
        "EPUB/img/page-035.jpg": "El cielo se refleja en los charcos junto a un largo muro iluminado.",
        "EPUB/img/page-072.jpg": "Una línea dorada une puntos sobre una cuadrícula azul ondulada.",
        "EPUB/img/page-073.jpg": "Guarda azul oscuro."
      }
    },
    "10a32ac46ae44986d9d1ed24db1db4d74a1ff0ab8f89ca6a97c0412586af71b0": {
      "family": "EPUB/p031.xhtml",
      "images": {
        "EPUB/img/page-002.jpg": "Portadilla azul oscuro con letras blancas y un recuadro de líneas finas.",
        "EPUB/img/page-003.jpg": "Tres estudiantes construyen una maqueta de cartón sobre una mesa llena de materiales.",
        "EPUB/img/page-004.jpg": "Índice en dos columnas con números de capítulo en naranja.",
        "EPUB/img/page-006.jpg": "Un cuaderno con bocetos da paso a una conversación en el aula y el pasillo.",
        "EPUB/img/page-007.jpg": "Tres estudiantes prueban la distribución de edificios y caminos sobre una mesa.",
        "EPUB/img/page-008.jpg": "Sofía consulta una pantalla con varias propuestas y conversa con sus compañeros.",
        "EPUB/img/page-009.jpg": "El equipo examina un plano junto a la maqueta y discute cómo organizar el trabajo.",
        "EPUB/img/page-010.jpg": "Sofía observa una pantalla y recorre un pasillo iluminado.",
        "EPUB/img/page-011.jpg": "Sofía se detiene con un libro en la mano ante una habitación iluminada.",
        "EPUB/img/page-012.jpg": "Al otro lado de la abertura, una mujer trabaja de noche en una mesa junto a la ventana.",
        "EPUB/img/page-013.png": "Los compañeros conversan alrededor de la mesa y guardan materiales en una caja.",
        "EPUB/img/page-014.jpg": "Sofía consulta una tableta y selecciona una opción en la pantalla.",
        "EPUB/img/page-015.jpg": "Dos compañeros conversan frente a una pequeña estructura de madera.",
        "EPUB/img/page-016.png": "El equipo señala espacios libres entre las piezas de la maqueta.",
        "EPUB/img/page-019.jpg": "Los estudiantes recorren una exposición de maquetas entre otros visitantes.",
        "EPUB/img/page-020.jpg": "Varias manos examinan una estructura de cartón y una pequeña pieza suelta.",
        "EPUB/img/page-021.jpg": "Los visitantes se inclinan sobre la maqueta y cambian las piezas de lugar.",
        "EPUB/img/page-024.jpg": "Los estudiantes observan la presentación de los resultados entre el público.",
        "EPUB/img/page-025.jpg": "El equipo recoge la maqueta y guarda las piezas en una caja.",
        "EPUB/img/page-026.jpg": "Una mujer y los estudiantes se reúnen alrededor de varios planos en una biblioteca.",
        "EPUB/img/page-030.jpg": "Contraportada de fondo verde oscuro con texto blanco en la parte superior."
      }
    }
  };
  function destination(pages,member,href){
    try{
      const file=path(member,href);
      return pages.findIndex(page=>page.file===file);
    }catch{return -1;}
  }
  function indexActions(offset,start){
    const family=['Índice de familia',start],back=['Anterior',start+offset-1],
          next=['Siguiente',start+offset+1],read=['Continuar al libro',0];
    return [[['Ver catálogo de la colección',start+1],read],
            [family,next],[family,next,back],[family,back,read]][offset];
  }
  async function parseVerified(bytes,digest){
    const edition=editions[digest];
    const z=zip(bytes);
    if((await z.text('mimetype'))!=='application/epub+zip')bad();
    const container=xml(await z.text('META-INF/container.xml'));
    const root=first(container,'rootfile');if(!root)bad();
    const opf=path('',root.getAttribute('full-path'));
    const packageDoc=xml(await z.text(opf));
    const manifest=first(packageDoc,'manifest'),spine=first(packageDoc,'spine');
    const fixed=elements(packageDoc,'meta').some(m=>m.getAttribute('property')==='rendition:layout'&&m.textContent.trim()==='pre-paginated');
    if(!manifest||!spine)bad();
    const byId=new Map(),byPath=new Map();
    for(const item of elements(manifest,'item')){
      const id=item.getAttribute('id'),href=item.getAttribute('href'),type=item.getAttribute('media-type');
      if(!id||!href||!type||byId.has(id))bad();
      const file=path(opf,href);
      if(!z.has(file))bad();
      const m={id,file,type,properties:item.getAttribute('properties')||''};
      byId.set(id,m);byPath.set(file,m);
    }
    const pages=[];
    for(const item of elements(spine,'itemref')){
      // Skip supplemental spine items in the reflowable reading sequence.
      if(!fixed && item.getAttribute('linear')==='no')continue;
      const m=byId.get(item.getAttribute('idref'));if(!m||!htmlType.has(m.type))bad();
      const spread=/(?:^|[\/_.-])(?:dob|doble|spread|panorama)(?:[\/_.-]|$)/i.test(m.file)||m.id==='doble-continua';
      pages.push({file:m.file,title:'',spread});
    }
    if(!pages.length||pages.length>2000)bad();
    const nav=[...byId.values()].find(x=>x.properties.split(/\s+/).includes('nav'));
    if(nav&&htmlType.has(nav.type)){
      try{const d=new DOMParser().parseFromString(await z.text(nav.file),'text/html'),labels=new Map();
        for(const a of elements(d,'a')){
          const h=a.getAttribute('href'),title=a.textContent.trim();
          if(h&&title&&!originalPagePrompt(title)){try{const p=path(nav.file,h);if(!labels.has(p))labels.set(p,title);}catch{}}
        }
        for(const p of pages)p.title=labels.get(p.file)||'';
      }catch{}
    }
    const cache=new Map();
    async function resource(base,ref,kind='any'){
      if(typeof ref!=='string'||!ref)bad();
      if(ref.startsWith('data:')){
        const match=/^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(ref);
        if(!match||!raster.has(match[1])||ref.length>MAX_ENTRY*1.4||(kind==='image'&&!match[1].startsWith('image/')))bad();
        return ref;
      }
      const file=path(base,ref),m=byPath.get(file),mime=m&&raster.get(m.type);
      if(!mime||(kind==='image'&&!mime.startsWith('image/')))bad();
      if(!cache.has(file))cache.set(file,dataURL(mime,await z.read(file)));
      return cache.get(file);
    }
    async function css(text,base,depth=0,seen=new Set()){
      if(depth>4||/<\/style/i.test(text))bad();
      // Imports must be local manifest stylesheets. Other external requests are never allowed.
      const imports=[...text.matchAll(/@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])(.*?)\3)\s*([^;]*);/gi)];
      for(const m of imports){
        const ref=m[2]||m[4],media=(m[5]||'').trim();const f=path(base,ref);
        if(seen.has(f)||byPath.get(f)?.type!=='text/css')bad();
        const nested=await css(await z.text(f),f,depth+1,new Set([...seen,f]));
        text=text.replace(m[0],media?'@media '+media+'{'+nested+'}':nested);
      }
      if(/@import\b/i.test(text))bad();
      const urls=[...text.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)];
      for(const m of urls){
        const ref=m[2].trim();
        if(ref.startsWith('#'))continue;
        const value=await resource(base,ref);text=text.replace(m[0],'url("'+value+'")');
      }
      return text;
    }
    // Resolve links only inside the already verified book. An illustration
    // may be a manifest image or a separate non-linear XHTML page.
    // Keep image descriptions available to assistive technology in both views.
    const captionStyle='figure:has(img,svg) figcaption{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important;border:0!important}';
    async function inlineOriginals(doc,body,member){
      const seen=new Set();
      for(const a of elements(body,'a')){
        if(!originalPagePrompt(a.textContent)||elements(a,'img').length||elements(a,'image').length)continue;
        const href=a.getAttribute('href');
        if(!href||href.startsWith('#'))continue;
        try{
          const target=path(member,href),entry=byPath.get(target);
          if(!entry||target===member)continue;
          let file=target,alt='';
          if(htmlType.has(entry.type)){
            const source=xml((await z.text(target)).replace(/<!DOCTYPE\s+html\s*>/i,''));
            const content=first(source,'body');
            if(!content)continue;
            const matches=[...elements(content,'img'),...elements(content,'image')];
            if(matches.length!==1)continue;
            const image=matches[0];
            file=path(target,image.getAttribute('src')||image.getAttribute('href')||image.getAttribute('xlink:href'));
            alt=image.getAttribute('alt')||image.getAttribute('aria-label')||'';
          }
          if(!raster.get(byPath.get(file)?.type)?.startsWith('image/')||seen.has(file))continue;
          const existing=[...elements(body,'img'),...elements(body,'image')].some(img=>{
            try{return path(member,img.getAttribute('src')||img.getAttribute('href')||img.getAttribute('xlink:href'))===file;}
            catch{return false;}
          });
          if(existing)continue;
          const img=doc.createElementNS('http://www.w3.org/1999/xhtml','img');
          const ref='../'.repeat(member.split('/').length-1)+file.split('/').map(encodeURIComponent).join('/');
          img.setAttribute('src',ref);
          img.setAttribute('alt',alt||'');
          a.replaceWith(img);
          seen.add(file);
        }catch{/* A missing optional companion must not block the text. */}
      }
      cleanPagePrompts(body);
      if(edition)for(const img of elements(body,'img')){
        if(!img.getAttribute('alt')?.startsWith('Facsímil'))continue;
        const description=edition.images[path(member,img.getAttribute('src'))];
        if(description)img.setAttribute('alt',description);
      }
    }
    async function renderPage(index,options={}){
      if(!Number.isInteger(index)||index<0||index>=pages.length)bad();
      // Retain only this page's resource cache, bounding long-book memory.
      cache.clear();
      const member=pages[index].file;
      const d=new DOMParser().parseFromString(await z.text(member),'text/html');
      await inlineOriginals(d,d.body,member);
      d.querySelectorAll('script,iframe,frame,frameset,object,embed,base,form,input,select,button,textarea,video,audio,source,track,portal,animate,set,animateTransform,animateMotion,foreignObject,meta[http-equiv],meta[name="referrer"]').forEach(x=>x.remove());
      for(const link of [...d.querySelectorAll('link')]){
        if((link.getAttribute('rel')||'').toLowerCase()==='stylesheet'){
          const f=path(member,link.getAttribute('href'));
          if(byPath.get(f)?.type!=='text/css')bad();
          const style=d.createElement('style');style.textContent=await css(await z.text(f),f,0,new Set([f]));link.replaceWith(style);
        }else link.remove();
      }
      for(const style of [...d.querySelectorAll('style')])style.textContent=await css(style.textContent,member);
      for(const el of [...d.querySelectorAll('*')]){
        for(const at of [...el.attributes]){
          const n=at.name.toLowerCase();
          if(n.startsWith('on')||['srcset','ping','action','formaction','background','poster','manifest','srcdoc','integrity','crossorigin','autofocus','contenteditable'].includes(n))el.removeAttribute(at.name);
        }
        if(el.hasAttribute('style'))el.setAttribute('style',await css(el.getAttribute('style'),member));
        if(el.hasAttribute('src')){
          if(el.localName==='img')el.setAttribute('src',await resource(member,el.getAttribute('src'),'image'));
          else el.removeAttribute('src');
        }
        for(const at of ['href','xlink:href'])if(el.hasAttribute(at)){
          const ref=el.getAttribute(at);
          if(el.localName==='image')el.setAttribute(at,await resource(member,ref,'image'));
          else if(!ref.startsWith('#'))el.removeAttribute(at);
        }
      }
      const viewport=d.querySelector('meta[name="viewport"]')?.getAttribute('content')||'';
      const geometry=fixed?pageGeometry(viewport,[...d.querySelectorAll('style')].map(x=>x.textContent),d.body.getAttribute('style'),d.documentElement.getAttribute('style'),true):null;
      if(!fixed){
        const scale=Number.isFinite(options.textScale)?Math.min(160,Math.max(80,options.textScale)):100;
        const responsive=d.createElement('style');
        responsive.textContent='html{font-size:100%!important;background:white!important}'+
          'body{box-sizing:border-box!important;width:auto!important;max-width:72ch!important;margin:0 auto!important;padding:clamp(12px,3vw,32px)!important;font-size:'+scale+'%!important;line-height:1.6!important;overflow-wrap:break-word!important}'+
          'img,svg,video{max-width:100%!important;height:auto!important}'+
          'table{max-width:100%!important;display:block;overflow-x:auto}'+
          'pre{white-space:pre-wrap;overflow-wrap:anywhere}';
        d.head.append(responsive);
      }
      const captions=d.createElement('style');
      captions.textContent=captionStyle;
      d.head.append(captions);
      const csp=d.createElement('meta');csp.httpEquiv='Content-Security-Policy';csp.content=CSP;d.head.prepend(csp);
      const fallback=d.createElement('style');fallback.textContent=geometry?.width?'html{background:white;color:#111}':'html{background:white;color:#111} body{overflow-wrap:break-word} img{max-width:100%;height:auto}';
      d.head.insertBefore(fallback,csp.nextSibling);
      return {html:'<!doctype html>'+d.documentElement.outerHTML,geometry};
    }
    // Rebuild semantic content only. Never attach publisher markup, attributes
    // or CSS to the host page. Images still come from the verified archive.
    async function directPage(index,{textScale=100,onNavigate}={}){
      if(fixed||!Number.isInteger(index)||!pages[index])bad();
      const member=pages[index].file;
      const doc=xml((await z.text(member)).replace(/<!DOCTYPE\s+html\s*>/i,''));
      const body=first(doc,'body');
      if(!body)bad();
      await inlineOriginals(doc,body,member);
      const host=document.createElement('article');
      host.className='direct-page';
      host.tabIndex=0;
      host.lang=doc.documentElement.getAttribute('lang')||'es';
      const root=host.attachShadow({mode:'closed'});
      const style=document.createElement('style');
      style.textContent=`
        :host{color:#182f32;background:#f6f2e9;text-align:left}
        article{box-sizing:border-box;max-width:42em;margin:auto;padding:1em 5% 2em;
          font-family:Georgia,serif;line-height:1.58;overflow-wrap:anywhere}
        h1,h2,h3{color:#365c43;font-weight:normal;line-height:1.2;margin:.45em 0 .75em}
        h1{font-size:1.72em}h2{font-size:1.35em}p{margin:0 0 .85em}
        button.jump{font:inherit;color:#174f48;background:white;text-decoration:underline;
          text-align:left;border:0;padding:.35em;cursor:pointer;overflow-wrap:anywhere}
        button.jump:focus-visible{outline:3px solid #174f48}
        figure{margin:1em 0}small{font: .9em/1.45 sans-serif}
        ${captionStyle}
        img{display:block;max-width:100%;height:auto;margin:0 auto;object-fit:contain}
        table,pre{display:block;overflow:auto}ol,ul{padding-left:1.5em}
        li{margin-bottom:.55em}blockquote{margin:1em}`;
      const article=document.createElement('article');
      article.style.fontSize=Math.max(80,Math.min(160,textScale))+'%';
      root.append(style,article);
      const tags=new Set('section div span h1 h2 h3 h4 h5 h6 p strong b em i u s small sup sub br hr ol ul li dl dt dd blockquote figure figcaption table thead tbody tr th td caption pre code ruby rt rp'.split(' '));
      const skip=new Set('script style template noscript iframe object embed audio video form link meta'.split(' '));
      let images=0,illustration,marked=pages[index].spread;
      const start=edition?pages.findIndex(page=>page.file===edition.family):-1;
      const actions=start>=0&&onNavigate?indexActions(index-start,start):null;
      function jump(to){
        const control=document.createElement('button');
        control.className='jump';
        control.type='button';
        control.addEventListener('click',event=>{
          event.stopPropagation();
          onNavigate(to);
        });
        return control;
      }
      async function copy(source,target){
        for(const child of source.childNodes){
          if(child.nodeType===3){
            let value=child.nodeValue;
            if(actions){
              const suffix=actions.map(([label])=>label).join(' ');
              const normalized=value.replace(/[·\s]+/g,' ').trim();
              if(normalized.endsWith(suffix))value=value.slice(0,value.lastIndexOf(actions[0][0]));
            }
            target.append(value);
            continue;
          }
          if(child.nodeType!==1)continue;
          const tag=child.localName.toLowerCase();
          if(skip.has(tag))continue;
          if(tag==='img'||tag==='image'){
            const ref=child.getAttribute('src')||child.getAttribute('href')||child.getAttribute('xlink:href');
            marked ||= /(?:^|[\/_.-])(?:dob|doble|spread|panorama)(?:[\/_.-]|$)/i.test(ref);
            const img=document.createElement('img');
            img.alt=child.getAttribute('alt')||'';
            const src=await resource(member,ref,'image');
            if(!/^data:image\/(jpeg|png|gif|webp|avif);base64,/i.test(src))bad();
            img.src=src;
            await img.decode();
            target.append(img);
            illustration=img;
            images++;
            continue;
          }
          if(tag==='a'&&onNavigate){
            const to=destination(pages,member,child.getAttribute('href'));
            if(to>=0){
              const control=jump(to);
              control.textContent=child.textContent.trim()||pages[to].title||String(to+1);
              target.append(control);
              continue;
            }
          }
          if(!tags.has(tag)){await copy(child,target);continue;}
          const node=document.createElement(tag);
          target.append(node);
          await copy(child,node);
        }
      }
      cache.clear();
      await copy(body,article);
      if(actions)for(const [label,to] of actions){
        const control=jump(to);
        control.textContent=label;
        article.append(control);
      }
      if(!images&&!article.textContent.trim())bad();
      if(images===1&&(!article.textContent.trim()||/^(?:mikos|(?:ilustración |página )?doble(?: central| página| continua)?|double spread|centerfold)$/i.test(article.textContent.trim()))&&
         (marked||illustration.naturalWidth>=1.25*illustration.naturalHeight)){
        host.className='direct-page spread-page';
        host.tabIndex=-1;
        const button=document.createElement('button');
        button.type='button';
        const label=document.createElement('span');
        pages[index].spread=true;
        const book=document.createElement('div');
        book.className='book';
        book.style.maxWidth=(80*illustration.naturalWidth/illustration.naturalHeight)+'dvh';
        for(const side of ['left','right']){
          const leaf=document.createElement('div');
          leaf.className=side;
          const img=side==='left'?illustration:illustration.cloneNode(false);
          if(side==='right'){img.alt='';img.setAttribute('aria-hidden','true');}
          img.draggable=false;
          leaf.append(img);
          book.append(leaf);
        }
        button.append(book,label);
        article.replaceChildren(button);
        style.textContent+=`
          article{max-width:none;padding:0;margin:0}
          button{display:block;width:100%;padding:0;border:0;cursor:zoom-in;background:#102025;color:white}
          button:focus-visible{outline:3px solid #14d8c3;outline-offset:-4px}
           .book{display:grid;grid-template-columns:1fr 1fr;margin:auto;position:relative}
          .book div{min-width:0;overflow:hidden}
          .book img{width:200%;max-width:none;height:auto}
          .right img{transform:translateX(-50%)}
          .book:after{content:"";position:absolute;inset:0 47%;pointer-events:none;
            background:linear-gradient(90deg,transparent,#180f0826 48%,#180f0840 50%,#fff1 53%,transparent)}
          button span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}`;
        host.spreadView={button,label,image:illustration};
      }
      return host;
    }
    return {pages,directPage,renderPage,render:async index=>(await renderPage(index)).html};
  }
  async function open(url,expected){return openBytes(await fetchBytes(url,expected.bytes),expected);}
  const api={open,openBytes,zip,path,sha256,MAX_FILE,pageGeometry,fitCanvas};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else globalThis.MikosEPUB=api;
})();

