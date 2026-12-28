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
  const assetPath = /^(?:[a-zA-Z0-9._-]+\/)*[a-zA-Z0-9._-]+$/;
  function asset(book, file) {
    if (typeof file !== 'string' || !assetPath.test(file) ||
        file.split('/').some(x => x === '.' || x === '..')) throw Error('Invalid path');
    return new URL('books/' + book + '/' + file, base).href;
  }
  function validBook(b) {
    if (!b || typeof b.id !== 'string' || !idPattern.test(b.id) || b.publication !== 'authorized' ||
        typeof b.title !== 'string' || !b.title.trim() ||
        typeof b.edition !== 'string' || !b.edition.trim() ||
        typeof b.language !== 'string' || !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(b.language) ||
        typeof b.family !== 'string' || !b.family.trim() ||
        !Number.isSafeInteger(b.bytes) || b.bytes <= 0 ||
        !/^[0-9a-f]{64}$/.test(b.sha256) ||
        typeof b.download !== 'string' || !b.download.endsWith('.epub') ||
        !Array.isArray(b.chapters) || !b.chapters.length) return false;
    try {
      asset(b.id,b.download);
      if (b.cover) asset(b.id,b.cover);
      for(const c of b.chapters) {
        if(!c || typeof c.title !== 'string' || !c.title.trim() ||
           typeof c.file !== 'string' || !c.file.endsWith('.html')) return false;
        asset(b.id,c.file);
      }
      return true;
    } catch { return false; }
  }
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
    detail.append(el('p',null,label(b.family)+' · '+b.edition+' · '+language(b.language)));
    if(typeof b.description === 'string' && b.description.trim()) {
      const p=el('p',null,b.description); p.lang=b.language; detail.append(p);
    }
    const actions=el('div','book-actions');
    const read=el('a',null,t('Leer en línea','Read online')); read.href='?book='+encodeURIComponent(b.id);
    read.setAttribute('aria-label',t('Leer en línea: ','Read online: ')+b.title);
    const download=el('a',null,t('Descargar EPUB · ','Download EPUB · ')+fmtSize(b.bytes));
    download.href=asset(b.id,b.download); download.download=b.download.split('/').pop();
    download.setAttribute('aria-label',t('Descargar EPUB: ','Download EPUB: ')+b.title);
    actions.append(read,download); detail.append(actions); a.append(detail); return a;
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
  function reader(b) {
    $('catalogue').hidden=true; $('reader').hidden=false;
    heading.textContent=b.title; heading.lang=b.language;
    document.title=b.title+' · '+t('Biblioteca MIKOS','MIKOS Library');
    $('reader-meta').textContent=b.edition+' · '+language(b.language);
    $('reader-download').href=asset(b.id,b.download); $('reader-download').download=b.download.split('/').pop();
    const select=$('chapter-select'), prev=$('chapter-prev'), next=$('chapter-next'), frame=$('reading-frame');
    b.chapters.forEach((c,i)=> {const o=el('option',null,(i+1)+' · '+c.title);o.value=String(i);select.append(o);});
    let n=Number(params.get('chapter')||0);
    if(!Number.isSafeInteger(n)||n<0||n>=b.chapters.length)n=0;
    let seq=0;
    async function show(i) {
      if(i<0||i>=b.chapters.length)return;
      const current=++seq; n=i; select.value=String(i);
      prev.disabled=i===0;next.disabled=i===b.chapters.length-1;
      const p=new URLSearchParams({book:b.id,chapter:String(i)});
      history.replaceState(null,'','?'+p.toString());
      document.querySelector('.language').href=document.querySelector('.language').href.split('?')[0]+'?'+p.toString();
      const src=asset(b.id,b.chapters[i].file);
      $('reader-status').textContent=t('Cargando página…','Loading page…');frame.hidden=true;
      try{
        const r=await fetch(src,{method:'HEAD',credentials:'same-origin'});
        if(current!==seq)return;
        if(!r.ok)throw Error('Not found');
        frame.src=src; frame.hidden=false;
        $('reader-status').textContent=t('Página o capítulo ','Page or chapter ')+(i+1)+' / '+b.chapters.length;
      }catch{
        if(current!==seq)return;
        $('reader-status').textContent=t('No se pudo cargar el contenido. Puedes descargar el EPUB.','The content could not be loaded. You can download the EPUB.');
      }
    }
    prev.addEventListener('click',()=>show(n-1)); next.addEventListener('click',()=>show(n+1));
    select.addEventListener('change',()=>show(Number(select.value)));show(n);
  }
  (async()=>{
    try{
      const r=await fetch(new URL('catalog.json',base),{credentials:'same-origin'});
      if(!r.ok)throw Error('Catalog unavailable');
      const data=await r.json();
      if(data.schema!==1||!Array.isArray(data.books))throw Error('Invalid catalog');
      const ids=new Set(),books=[];
      for(const b of data.books) { if(!validBook(b)||ids.has(b.id))throw Error('Invalid catalog entry');ids.add(b.id);books.push(b); }
      if(id!==null){
        const match=books.find(b=>b.id===id);
        if(match)reader(match);
        else status.textContent=t('Esta edición no está disponible.','This edition is not available.');
      } else catalogue(books);
    }catch{
      status.textContent=t('No se pudo cargar el catálogo. Inténtalo de nuevo más tarde.','The catalog could not be loaded. Please try again later.');
    }
  })();
})();
