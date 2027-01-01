'use strict';
(() => {
  const es = document.documentElement.lang === 'es';
  const t = (a,b) => es ? a : b;
  const $ = id => document.getElementById(id);
  const base = new URL(es ? './' : '../../biblioteca/', location.href);
  const heading = $('reader-title'), status = $('catalogue-status'), grid = $('book-grid');
  const search = $('book-search'), family = $('book-family'), empty = $('library-empty');
  const params = new URLSearchParams(location.search);
  const id = params.get('book');
  const idPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
  const releaseBase='https://github.com/brushedholdsnz/brushedholdsnz.github.io/releases/download/mikos-library-adaptable-v6/';
  function releaseAsset(b,e){
    const stem=b.title.normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    const expected=releaseBase+stem+'-'+b.id.toUpperCase()+'-adaptable.epub';
    if(e.download_url!==expected && e.download_url!==releaseBase+b.id+'-adaptable.epub')throw Error('Invalid release asset');
    return expected;
  }
  const assetPath = /^(?:[a-zA-Z0-9._-]+\/)*[a-zA-Z0-9._-]+$/;
  function asset(book, file) {
    if (typeof file !== 'string' || !assetPath.test(file) ||
        file.split('/').some(x => x === '.' || x === '..')) throw Error('Invalid path');
    return new URL('books/' + book + '/' + file, base).href;
  }
  function validGroup(b) {
    if (!b || typeof b.id !== 'string' || !idPattern.test(b.id) || typeof b.title !== 'string' || !b.title.trim() ||
        typeof b.language !== 'string' || !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(b.language) ||
        typeof b.family !== 'string' || !b.family.trim() || !Array.isArray(b.editions) || !b.editions.length || b.editions.length>2) return false;
    const variants=new Set();
    try {
      if(b.cover)asset(b.id,b.cover);
      if(b.audio){
        const a=b.audio, e=b.editions.find(x=>x.id==='adaptable');
        if(!e||typeof e.web_file!=='string'||a.file!==e.web_file.replace('-adaptable.epub','-audiolibro.m4a')||
          !Number.isSafeInteger(a.bytes)||a.bytes<1||!Number.isSafeInteger(a.duration_seconds)||a.duration_seconds<1||
          !/^[0-9a-f]{64}$/.test(a.sha256)||a.language!=='es-MX'||a.voice!=='Paulina')return false;
        asset(b.id,a.file);
      }
      if(b.audio_natural){
        const a=b.audio_natural, eleven=a.model==='Eleven v4',
          inworld=a.model==='Inworld TTS-2', mixed=a.model==='Eleven v4 + Inworld TTS-2';
        const suffix=eleven?'-elevenlabs.m4a':'-inworld.m4a';
        if(!b.audio||(!eleven&&!inworld&&!mixed)||a.file!==b.audio.file.replace('-audiolibro.m4a',suffix)||
          !Number.isSafeInteger(a.bytes)||a.bytes<1||!Number.isSafeInteger(a.duration_seconds)||a.duration_seconds<1||
          !/^[0-9a-f]{64}$/.test(a.sha256)||!(eleven?a.language==='es-419':a.language==='es-MX')||
          !['Kate 2','Brian CM','Izael','Camilo','Arturo','Bruno','Daniela','Fernanda','Camilo + Arturo'].includes(a.voice))return false;
        asset(b.id,a.file);
      }
      for(const e of b.editions) {
        if(!e || !['adaptable','fixed'].includes(e.id) || variants.has(e.id) || e.publication!=='authorized' ||
           typeof e.edition!=='string'||!e.edition.trim()||
           !Number.isSafeInteger(e.bytes)||e.bytes<1||e.bytes>80*1024*1024||typeof e.sha256!=='string'||!/^[0-9a-f]{64}$/.test(e.sha256))return false;
        if(e.id==='fixed'){
          if(e.reader!=='epub'||e.download!=='fixed.epub')return false;
          asset(b.id,e.download);
        }else{
          if(!['download','reflowable'].includes(e.reader)||e.edition!=='V6')return false;
          const url=releaseAsset(b,e);
          if(e.reader==='reflowable' && (typeof e.web_file!=='string'||e.web_file!==new URL(url).pathname.split('/').pop()))return false;
          if(e.reader==='reflowable')asset(b.id,e.web_file);
        }
        variants.add(e.id);
      }
      return true;
    } catch {return false;}
  }
  const editionLabel=e=>e.id==='adaptable'?t('Adaptable','Reflowable'):t('Página fija','Fixed layout');
  const families = {
    'sofia': t('Saga de Sofía','Sofía saga'),
    'coral': t('Universo coral','Coral universe'),
    'philosophy': t('Filosofía y existencia','Philosophy and existence'),
    'society': t('Sociedad y economía','Society and economics'),
    'science': t('Ciencia y tecnología','Science and technology')
  };
  const label = x => families[x] || x;
  const fmtSize = bytes => new Intl.NumberFormat(es?'es':'en',{maximumFractionDigits:1}).format(bytes/1048576)+' MB';
  const language = code => {
    try { return new Intl.DisplayNames([es?'es':'en'],{type:'language'}).of(code); }
    catch { return code; }
  };
  function el(tag, cls, value) {
    const node = document.createElement(tag);
    if(cls) node.className=cls;
    if(value !== undefined) node.textContent=value;
    return node;
  }
  function card(b) {
    const a=el('article','book-card');
    if(b.cover) {
      const img=el('img','book-cover'); img.src=asset(b.id,b.cover); img.alt=''; img.loading='lazy'; a.append(img);
    } else {
      const p=el('div','book-placeholder'); const img=el('img');
      img.src=new URL('../assets/MIkos-Simbolo-Paper.svg',base).href; img.alt=''; p.append(img); a.append(p);
    }
    const detail=el('div','book-detail');
    const title=el('h3',null,b.title); title.lang=b.language; detail.append(title);
    detail.append(el('p',null,label(b.family)+' · '+(b.editions?'':b.edition+' · ')+language(b.language)));
    if(typeof b.description === 'string' && b.description.trim()) {
      const p=el('p',null,b.description); p.lang=b.language; detail.append(p);
    }
    // Reading and downloading are separate affordances and separate approvals.
    for(const e of [...b.editions].sort((x,y)=>x.id==='fixed'?-1:y.id==='fixed'?1:0)){
      const label=editionLabel(e);
      const variant=el('div','book-edition');
      variant.append(el('p',null,label+' · '+e.edition));
      const actions=el('div','book-actions');
      if(e.id==='fixed'){
        const read=el('a',null,t('Leer en línea','Read online'));
        read.href='?book='+encodeURIComponent(b.id)+'&edition=fixed';
        read.setAttribute('aria-label',t('Leer en línea: ','Read online: ')+b.title+' · '+label);
        actions.append(read);
      }else{
        const download=el('a',null,t('Descargar EPUB adaptable · ','Download reflowable EPUB · ')+fmtSize(e.bytes));
        if(e.reader==='reflowable'){
          const read=el('a',null,t('Leer en línea','Read online'));
          read.href='?book='+encodeURIComponent(b.id)+'&edition=adaptable';
          read.setAttribute('aria-label',t('Leer en línea: ','Read online: ')+b.title);
          actions.append(read);
        }
        download.href=e.reader==='reflowable'?asset(b.id,e.web_file):releaseAsset(b,e);
        download.download=new URL(download.href).pathname.split('/').pop();
        download.setAttribute('aria-label',t('Descargar EPUB adaptable: ','Download reflowable EPUB: ')+b.title);
        actions.append(download);
      }
      if(b.audio&&e.id==='adaptable'){
        const listen=el('a',null,t('Escuchar audiolibro','Listen to audiobook'));
        listen.href='?book='+encodeURIComponent(b.id)+'&edition=audio';
        listen.setAttribute('aria-label',t('Escuchar audiolibro: ','Listen to audiobook: ')+b.title);
        actions.append(listen);
      }
      variant.append(actions);detail.append(variant);
    }
    a.append(detail);return a;
  }
  function catalogue(books) {
    if(!books.length) {
      status.textContent=t('No hay ediciones disponibles por ahora.','No editions are available yet.');
      empty.hidden=false; return;
    }
    $('catalogue-tools').hidden=false;
    for(const f of [...new Set(books.map(b=>b.family))]) {
      const option=el('option',null,label(f)); option.value=f; family.append(option);
    }
    function render() {
      const norm=v=>v.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase();
      const query=norm(search.value.trim());
      const matches=books.filter(b=>(!family.value||family.value===b.family)&&
        norm(b.title+' '+(b.description||'')+' '+label(b.family)).includes(query));
      grid.replaceChildren(...matches.map(card));
      status.textContent=t(matches.length+' '+(matches.length===1?'libro disponible':'libros disponibles'),
        matches.length+' '+(matches.length===1?'book available':'books available'));
      if(!matches.length) status.textContent=t('No se encontraron libros con esos filtros.','No books match these filters.');
    }
    search.addEventListener('input',render); family.addEventListener('change',render); render();
  }
  function audioReader(b){
    $('catalogue').hidden=true;$('reader').hidden=false;
    $('reader-title').textContent=b.title;$('reader-title').lang=b.language;
    document.title=b.title+' · '+t('Audiolibro MIKOS','MIKOS Audiobook');
    const player=$('audio-player'), download=$('audio-download');
    $('reader-toolbar').hidden=true;$('reading-stage').hidden=true;$('reader-status').hidden=true;$('reader-download').hidden=true;
    $('audio-panel').hidden=false;
    const info=$('audio-info');
    function useAudio(natural){
      const a=natural?b.audio_natural:b.audio, url=asset(b.id,a.file);
      $('reader-meta').textContent=t('Audiolibro','Audiobook')+' · '+Math.round(a.duration_seconds/60)+' min · '+a.voice;
      player.src=url;download.href=url;download.download=a.file;
      info.textContent=natural?(a.model==='Eleven v4'?t('Español latinoamericano · Narración sintética ElevenLabs','Latin American Spanish · ElevenLabs synthetic narration'):t('Español de México · Narración sintética · '+a.model,'Mexican Spanish · Synthetic narration · '+a.model)):t('Español de México · Narración sintética Paulina','Mexican Spanish · Paulina synthetic narration');
    }
    if(b.audio_natural){
      const label=el('label',null,t('Voz de narración ','Narration voice ')), select=el('select');
      for(const [value,title] of [['natural',(b.audio_natural.model==='Eleven v4'?'ElevenLabs':'Inworld')+' · '+b.audio_natural.voice],['paulina','Paulina']]){
        const option=el('option',null,title);option.value=value;select.append(option);
      }
      label.append(select);info.before(label);
      select.addEventListener('change',()=>useAudio(select.value==='natural'));
    }
    useAudio(!!b.audio_natural);
    player.addEventListener('error',()=>{$('audio-status').textContent=t('No se pudo reproducir el audio. Puedes descargarlo.','Audio could not be played. You can download it.');});
    const p=new URLSearchParams({book:b.id,edition:'audio'});
    document.querySelector('.language').href=document.querySelector('.language').href.split('?')[0]+'?'+p.toString();
  }
  async function directReader(b,e) {
    $('catalogue').hidden=true;$('reader').hidden=false;
    heading.textContent=b.title;heading.lang=b.language;
    document.title=b.title+' · '+t('Biblioteca MIKOS','MIKOS Library');
    $('reader-meta').textContent=editionLabel(e)+' · '+e.edition+' · '+language(b.language);
    const reflow=e.id==='adaptable'&&e.reader==='reflowable';
    const url=asset(b.id,reflow?e.web_file:e.download);
    // Reading and downloading use the same verified reflowable file.
    const download=$('reader-download'),adapt=b.editions.find(x=>x.id==='adaptable');
    download.hidden=!adapt;
    if(adapt){download.href=adapt.reader==='reflowable'?asset(b.id,adapt.web_file):releaseAsset(b,adapt);download.download=new URL(download.href).pathname.split('/').pop();}
    const select=$('chapter-select'),prev=$('chapter-prev'),next=$('chapter-next'),stage=$('reading-stage');
    let frame=$('reading-frame');
    frame.setAttribute('sandbox','');frame.hidden=true;select.disabled=true;prev.disabled=true;next.disabled=true;
    const sizeControls=$('text-size-controls'),smaller=$('text-smaller'),larger=$('text-larger');
    sizeControls.hidden=!reflow;
    let textScale=100;
    const message=$('reader-status');message.textContent=reflow?t('Verificando y abriendo el EPUB adaptable…','Verifying and opening the reflowable EPUB…'):t('Verificando y abriendo el EPUB de página fija…','Verifying and opening the fixed-layout EPUB…');
    let geometry=null;
    function resize(){
      const fit=globalThis.MikosEPUB.fitCanvas(geometry,stage.clientWidth);
      stage.classList.toggle('fixed-canvas',!!fit);
      if(fit){
        frame.style.width=geometry.width+'px';frame.style.height=geometry.height+'px';
        frame.style.left=fit.left+'px';frame.style.transform='scale('+fit.scale+')';
        stage.style.height=fit.visualHeight+'px';
      }else{
        for(const k of ['width','height','left','transform'])frame.style[k]='';
        stage.style.height='';
      }
    }
    if(typeof ResizeObserver==='function'){const ro=new ResizeObserver(resize);ro.observe(stage);}
    else globalThis.addEventListener?.('resize',resize);
    let opened;
    try{opened=await globalThis.MikosEPUB.open(url,e);}
    catch(error){
      if(error.integrityVerified===true)message.textContent=t('El EPUB coincide con el registro, pero no pudo abrirse.','The EPUB matches the register but could not be opened.');
      else message.textContent=t('No se pudo verificar el EPUB.','The EPUB could not be verified.');
      return;
    }
    opened.pages.forEach((c,i)=>{const o=el('option',null,(i+1)+(c.spread?t(' · Doble página',' · Two-page spread'):c.title?' · '+c.title:''));o.value=String(i);select.append(o);});
    select.disabled=false;
    let n=0;
    window.addEventListener('pageshow',event=>{if(event.persisted)show(0);});
    let seq=0, displayed=null, timer;
    function position(i,last=i){
      n=i;end=last;
      select.value=String(i);
      prev.disabled=i===0;
      next.disabled=last===opened.pages.length-1;
    }
    function remember(){
      const query='?'+new URLSearchParams({book:b.id,edition:e.id});
      const languageLink=document.querySelector('.language');
      if(languageLink)languageLink.href=languageLink.href.split('?')[0]+query;
      // History writes are optional and may be throttled during rapid taps.
      clearTimeout(timer);
      timer=setTimeout(()=>{
        try{history.replaceState(null,'',query);}catch{/* Keep reading. */}
      },350);
    }
    // A separate sandbox keeps the current page readable until the new one loads.
    const frameTemplate=frame.cloneNode(false);
    let cancelLoad=null;
    function loadPage(html){
      const candidate=frameTemplate.cloneNode(false);
      candidate.removeAttribute('id');
      candidate.removeAttribute('srcdoc');
      candidate.hidden=false;
      candidate.className='preparing-page';
      candidate.setAttribute('aria-hidden','true');
      candidate.inert=true;
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>cancel(),12000);
        function cleanup(){
          clearTimeout(timer);
          candidate.onload=candidate.onerror=null;
          cancelLoad=null;
        }
        function cancel(){
          cleanup();
          candidate.remove();
          reject(new Error('Page load interrupted'));
        }
        cancelLoad=cancel;
        candidate.onerror=cancel;
        candidate.onload=()=>{cleanup();resolve(candidate);};
        candidate.srcdoc=html;
        stage.append(candidate);
      });
    }
    function expandSpread(source){
      const dialog=el('dialog','spread-dialog');
      dialog.setAttribute('aria-label',t('Doble página','Two-page spread'));
      const bar=el('div','spread-bar'), viewport=el('div','spread-viewport');
      const zoom=el('button','reader-button','2×'),close=el('button','reader-button',t('Cerrar','Close'));
      const image=source.cloneNode(false);
      image.draggable=false;
      zoom.type=close.type='button';
      viewport.tabIndex=0;
      viewport.append(image);
      bar.append(zoom,close);
      dialog.append(bar,viewport);
      document.body.append(dialog);
      let enlarged=false;
      function fit(){
        const width=viewport.clientWidth,height=viewport.clientHeight;
        const scale=Math.min(width/source.naturalWidth,height/source.naturalHeight)*(enlarged?2:1);
        image.style.width=source.naturalWidth*scale+'px';
        image.style.height=source.naturalHeight*scale+'px';
        viewport.scrollLeft=Math.max(0,(viewport.scrollWidth-width)/2);
        viewport.scrollTop=Math.max(0,(viewport.scrollHeight-height)/2);
        zoom.textContent=enlarged?t('Ajustar','Fit'):'2×';
        zoom.setAttribute('aria-label',enlarged?t('Ver imagen completa','Fit image'):t('Ampliar al doble','Zoom to 200%'));
        image.style.cursor=enlarged?'zoom-out':'zoom-in';
      }
      function toggle(){enlarged=!enlarged;fit();}
      zoom.addEventListener('click',toggle);
      image.addEventListener('click',toggle);
      close.addEventListener('click',()=>dialog.close());
      dialog.addEventListener('close',()=>{
        window.removeEventListener('resize',fit);
        dialog.remove();
      },{once:true});
      dialog.showModal();
      window.addEventListener('resize',fit);
      fit();
    }
    // Use one click event for mouse and touch. Keep drags and text selection independent.
    let press=null;
    stage.addEventListener('pointerdown',event=>{
      press={x:event.clientX,y:event.clientY,top:frame.scrollTop,time:event.timeStamp};
    },true);
    function pageTap(event){
      if(event.detail===0||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const start=press;
      press=null;
      if(start&&(Math.hypot(event.clientX-start.x,event.clientY-start.y)>10||
         event.timeStamp-start.time>500||frame.scrollTop!==start.top))return;
      if(window.getSelection()?.isCollapsed===false)return;
      const bounds=frame.getBoundingClientRect();
      const x=(event.clientX-bounds.left)/bounds.width;
      if(x<0||x>1)return;
      if(frame.spreadView&&x>=0.25&&x<=0.75){expandSpread(frame.spreadView.image);return;}
      turn(x<0.5?-1:1);
    }
    stage.addEventListener('click',event=>{
      if((event.target===frame||frame.classList.contains('facing'))&&!frame.spreadView)pageTap(event);
    });
    // Original-layout documents are sandboxed. Host controls sit at the margins.
    const edgeButtons=[-1,1].map(step=>{
      const edge=el('button','turn-edge '+(step<0?'turn-left':'turn-right'),step<0?'‹':'›');
      edge.type='button';
      edge.hidden=true;
      edge.setAttribute('aria-label',step<0?t('Anterior','Previous'):t('Siguiente','Next'));
      edge.addEventListener('click',()=>turn(step));
      stage.append(edge);
      return edge;
    });
    const canReadDirect=reflow&&typeof opened.directPage==='function';
    let direct=canReadDirect, paired=false, end=n;
    const views=el('div','reading-views');
    views.setAttribute('role','group');
    views.setAttribute('aria-label',t('Vista de lectura','Reading view'));
    const choices=[t('Página sencilla','Single page'),t('Doble página','Facing pages')].map((label,index)=>{
      const button=el('button','reader-button',label);
      button.type='button';
      button.addEventListener('click',()=>{
        paired=index===1;
        direct=true;
        labelMode();
        markChoice();
        show(n);
      });
      views.append(button);
      return button;
    });
    function markChoice(){
      choices.forEach((button,k)=>button.setAttribute('aria-pressed',String(direct&&paired===!!k)));
    }
    const previousStart=new Map();
    function turn(step){
      if(step>0)show(end+1);
      else if(direct&&paired&&previousStart.has(n))show(previousStart.get(n));
      else show(n-1,true);
    }
    if(canReadDirect){
      markChoice();
      $('reader-toolbar').before(views);
    }
    const mode=el('button','reader-button');
    function labelMode(){
      mode.textContent=direct?t('Ver diseño original','View original layout'):t('Lectura simple','Simple reading');
    }
    if(canReadDirect){
      mode.type='button';
      labelMode();
      sizeControls.append(mode);
      mode.addEventListener('click',()=>{direct=!direct;markChoice();labelMode();show(n);});
    }
    async function bounded(work,ms){
      let timer;
      try{return await Promise.race([work,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(new Error('Page timeout')),ms);
      })]);}finally{clearTimeout(timer);}
    }
    let displayedEnd=null,pending=Promise.resolve();
    function followLink(to){show(to,false,true);}
    function show(i,backward=false,fromLink=false){
      if(!Number.isInteger(i)||i<0||i>=opened.pages.length)return;
      const current=++seq;
      cancelLoad?.();
      n=end=i;
      if(displayed!==null)select.value=String(displayed);
      prev.disabled=i===0;
      next.disabled=i===opened.pages.length-1;
      message.textContent=t('Cargando página ','Loading page ')+(i+1)+'…';
      pending=pending.catch(()=>{}).then(async()=>{
        if(current!==seq)return;
        try{
          let candidate,layout=null;
          if(canReadDirect){
            try{candidate=await bounded(opened.directPage(i,{textScale,onNavigate:followLink}),8000);}
            catch{
              if(current!==seq)return;
              // Preserve original layout for unsupported EPUB markup.
            }
          }
          if(current!==seq)return;
          let last=i;
          if(candidate&&!candidate.spreadView&&!direct)candidate=null;
          if(candidate&&!candidate.spreadView&&paired&&i>0){
            const j=i+(backward?-1:1);
            if(j>0&&j<opened.pages.length&&!opened.pages[j].spread){
              let other;
              try{other=await bounded(opened.directPage(j,{textScale,onNavigate:followLink}),8000);}catch{/* Leave it for the next turn. */}
              if(current!==seq)return;
              if(other&&!other.spreadView){
                const book=el('div','direct-page facing');
                book.append(...(backward?[other,candidate]:[candidate,other]));
                candidate=book;
                last=Math.max(i,j);i=Math.min(i,j);
              }
            }
          }
          if(!candidate){
            const page=await bounded(opened.renderPage(i,{textScale}),12000);
            if(current!==seq)return;
            candidate=await loadPage(page.html);
            layout=page.geometry;
          }else{
            if(candidate.spreadView){
              const {button,label,image}=candidate.spreadView;
              label.textContent=t('Doble página · Ampliar','Two-page spread · Enlarge');
              button.addEventListener('click',event=>{
                event.stopPropagation();
                if(event.detail===0||event.target===label)expandSpread(image);
                else pageTap(event);
              });
            }
            stage.append(candidate);
          }
          if(current!==seq){candidate.remove();return;}
          frame.remove();
          frame=candidate;
          frame.inert=false;
          frame.removeAttribute('aria-hidden');
          frame.classList?.remove('preparing-page');
          frame.id='reading-frame';
          geometry=layout;
          frame.hidden=false;
          resize();
          const embedded=frame.localName==='iframe';
          edgeButtons[0].hidden=!embedded||i===0;
          edgeButtons[1].hidden=!embedded||i===opened.pages.length-1;
          mode.disabled=!!frame.spreadView;
          if(direct&&paired)previousStart.set(last+1,i);
          displayed=i;displayedEnd=last;
          markChoice();
          position(i,last);
          if(fromLink){
            frame.tabIndex=-1;
            frame.focus({preventScroll:true});
            frame.scrollIntoView({block:'nearest'});
          }
          if(i===0)remember();
          const warning=geometry&&geometry.status!=='declared'?t(' · Geometría de origen pendiente de revisión.',' · Source geometry pending review.'):'';
          message.textContent=(frame.spreadView?t('Doble página · ','Two-page spread · '):t('Página o capítulo ','Page or chapter '))+(i+1)+(last>i?'–'+(last+1):'')+' / '+opened.pages.length+warning;
        }catch{
          if(current!==seq)return;
          if(displayed!==null)position(displayed,displayedEnd);
          message.textContent=t('No se pudo mostrar la página ','Could not display page ')+(i+1)+'. ';
          const retry=el('button','reader-button',t('Reintentar','Retry'));
          retry.type='button';
          retry.addEventListener('click',()=>show(i));
          message.append(retry);
        }
      });
    }
    if(reflow){
      const adjust=delta=>{textScale=Math.max(80,Math.min(160,textScale+delta));smaller.disabled=textScale===80;larger.disabled=textScale===160;$('text-size-value').textContent=textScale+'%';show(n);};
      smaller.addEventListener('click',()=>adjust(-10));larger.addEventListener('click',()=>adjust(10));
    }
    prev.addEventListener('click',()=>turn(-1));next.addEventListener('click',()=>turn(1));select.addEventListener('change',()=>show(Number(select.value)));show(n);
  }
  (async()=>{
    try{
      const r=await fetch(new URL('catalog.json',base),{credentials:'same-origin'});
      if(!r.ok)throw Error('Catalog unavailable');
      const data=await r.json();
      // Legacy empty catalogs are harmless; populated legacy catalogs are ambiguous and rejected.
      if(!Array.isArray(data.books)||!(data.schema===3||([1,2].includes(data.schema)&&data.books.length===0)))throw Error('Invalid catalog');
      const ids=new Set(),books=[];
      for(const b of data.books){if(!validGroup(b)||ids.has(b.id))throw Error('Invalid catalog entry');ids.add(b.id);books.push(b);}
      if(id!==null){
        const match=books.find(b=>b.id===id),requested=params.get('edition');
        const fixed=match?.editions.find(e=>e.id==='fixed');
        const adaptable=match?.editions.find(e=>e.id==='adaptable'&&e.reader==='reflowable');
        const ed=requested==='adaptable'?adaptable:requested==='fixed'?fixed:requested===null?(adaptable||fixed):null;
        if(requested==='audio'&&match?.audio)audioReader(match);
        else if(ed)await directReader(match,ed);
        else if(match){
          catalogue([match]);
          status.textContent=t('La lectura en línea no está disponible para esta edición.','Online reading is unavailable for this edition.');
        }else status.textContent=t('Esta edición no está disponible.','This edition is not available.');
      }else catalogue(books);
    }catch{
      status.textContent=t('No se pudo cargar el catálogo. Inténtalo de nuevo más tarde.','The catalog could not be loaded. Please try again later.');
    }
  })();
})();

