"use strict";
/* Keeper: aplikacja nad notatkami (backend: ig_web.py, API bez zmian). */
const CAT={ai:"#8b5cf6",trading:"#22c55e",przepis:"#f59e0b",biznes:"#3b82f6",dziennik:"#ec4899",inne:"#9ca3af"};
const col=c=>CAT[c]||"#9ca3af";
const esc=t=>String(t??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=id=>document.getElementById(id);
const TYP={instagram:"Instagram",youtube:"YouTube",www:"WWW",pdf:"PDF",zrzut:"Zrzut",obraz:"Zrzut"};
let S={notes:[],queue:[],log:[],used:0,limit:0},cat="",who="",sig="",view="lib",openId=null,G=null;

/* ---------- dane ---------- */
async function load(){
 try{S=await (await fetch("/api/state",{cache:"no-store"})).json()}catch(e){return}
 status();
 const s2=S.notes.map(n=>n.id+n.tag+n.tagi.join()+(mine(n)?1:0)).join("|");
 if(s2!==sig){sig=s2;renderLib();if(G||view==="map")buildGraph()}
 if(view==="queue")renderQueue();
}
const body=n=>n.text.replace(/^---[\s\S]*?---\s*/,"").split(/\n## Moje/)[0];
const moje=n=>{const p=n.text.split(/\n## Moje/);return p.length>1?p[1].trim():""};
const mine=n=>n.autor==="ja"||!!moje(n);
const byId=id=>S.notes.find(n=>n.id===id);
const typName=n=>TYP[n.typ]||n.typ||(n.autor==="ja"?"Notatka":"");

/* ---------- status, ostrzezenia ---------- */
function status(){
 const w=S.pauza?"Przetwarzanie wstrzymane: brak środków na koncie API Anthropic lub zły klucz. Zadania czekają w kolejce i ruszą same po uzupełnieniu."
  :(S.key===false?"Brak ANTHROPIC_API_KEY na serwerze. Nowe wpisy zapiszą się bez tytułu, kategorii i tekstu ze slajdów.":"");
 $("warn").hidden=!w;$("warn").textContent=w;
 for(const id of ["qbadge","qbadge2"]){$(id).hidden=!S.queue.length;$(id).textContent=S.queue.length}
 const a=S.api||{wywolania:0};
 $("railStat").innerHTML=`${S.notes.length} notatek<br>Instagram dziś ${S.used}/${S.limit}<br>API dziś: ${a.wywolania} wywołań`;
}

/* ---------- biblioteka ---------- */
function thumbHtml(n,cls){
 if(n.media.thumb)return `<img src="${esc(n.media.thumb)}" loading="lazy" alt="">`;
 if(n.media.yt)return `<img src="https://i.ytimg.com/vi/${esc(n.media.yt)}/mqdefault.jpg" loading="lazy" alt="">`;
 const ex=body(n).replace(/^#.*$/gm,"").replace(/\[\[[\w-]+\]\]|\*\*|https?:\/\/\S+/g,"").replace(/\s+/g," ").trim().slice(0,220);
 return `<div class="ph" style="border-color:${col(n.tag)};background:color-mix(in srgb,${col(n.tag)} 14%,var(--bg2))">${esc(ex)}</div>`;
}
function renderLib(){
 const cats={};S.notes.forEach(n=>{if(n.tag)cats[n.tag]=(cats[n.tag]||0)+1});
 $("cats").innerHTML=`<span class="chip ${cat?"":"on"}" data-cat="">Wszystko <small>${S.notes.length}</small></span>`+
  Object.keys(cats).sort().map(c=>`<span class="chip ${c===cat?"on":""}" data-cat="${esc(c)}"><i style="background:${col(c)}"></i>${esc(c)} <small>${cats[c]}</small></span>`).join("");
 const q=$("q").value.trim().toLowerCase();
 const shown=S.notes.filter(n=>(!cat||n.tag===cat)&&(!who||(who==="moje")===mine(n))&&(!q||n.text.toLowerCase().includes(q)));
 $("count").textContent=shown.length===S.notes.length?`${shown.length} notatek`:`${shown.length} z ${S.notes.length}`;
 $("grid").innerHTML=shown.map(n=>`<div class="card" data-open="${esc(n.id)}"><div class="thumb">${thumbHtml(n)}${typName(n)?`<span class="typ">${esc(typName(n))}</span>`:""}${mine(n)?`<span class="mine">moje</span>`:""}</div>
  <div class="tx"><b>${esc(n.tytul)}</b><small><span class="dot" style="background:${col(n.tag)}"></span>${esc([n.tag,n.data].filter(Boolean).join(" · "))}</small></div></div>`).join("")
  ||`<p class="empty">${S.notes.length?"Nic nie pasuje do filtrów.":"Pusto. Dodaj pierwszy link przyciskiem +."}</p>`;
}

/* ---------- notatka ---------- */
const inl=t=>esc(t).replace(/\[\[([\w-]+)\]\]/g,(m,id)=>{const x=byId(id);return `<a href="#/n/${id}">${x?esc(x.tytul):id+" (w kolejce)"}</a>`})
 .replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/(https?:\/\/[^\s<]+)/g,u=>`<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
function md(t){let h="",ul=false,para=[];
 const fl=()=>{if(para.length){h+="<p>"+para.map(inl).join("\n")+"</p>";para=[]}};
 for(const l of t.split("\n")){let m;
  if((m=l.match(/^(#{1,3}) (.*)/))){fl();if(ul){h+="</ul>";ul=false}const k=Math.min(m[1].length+1,3);h+=`<h${k}>${inl(m[2])}</h${k}>`}
  else if((m=l.match(/^[-*] (.*)/))){fl();if(!ul){h+="<ul>";ul=true}h+="<li>"+inl(m[1])+"</li>"}
  else if(!l.trim()){fl();if(ul){h+="</ul>";ul=false}}
  else{if(ul){h+="</ul>";ul=false}para.push(l)}}
 fl();if(ul)h+="</ul>";return h}
function renderNote(id){
 const n=byId(id);openId=id;
 if(!n){$("note").innerHTML=`<p class="empty">Tej notatki jeszcze nie ma (może czeka w kolejce).</p>`;$("side").innerHTML="";return}
 let b=body(n).replace(/^# .*\n?/,"");
 $("nTitle").textContent=n.tytul;
 const src=$("nSrc");src.hidden=!/^https?:/.test(n.url);if(!src.hidden)src.href=n.url;
 $("note").innerHTML=`<div class="meta"><span class="chip" data-cat="${esc(n.tag)}"><i style="background:${col(n.tag)}"></i>${esc(n.tag||"bez kategorii")}</span>`+
  [typName(n),n.autor,n.ocena,n.data].filter(Boolean).map(x=>`<span>${esc(x)}</span>`).join("")+
  (/^https?:/.test(n.url)?`<a href="${esc(n.url)}" target="_blank" rel="noopener">źródło ↗</a>`:(n.plik?`<span>plik: ${esc(n.plik.slice(0,40))}</span>`:""))+
  (n.sha?`<span class="sha" title="SHA-256 treści źródłowej: ${esc(n.sha)}${n.sha_raw?" | SHA-256 pliku: "+esc(n.sha_raw):""}">sha ${esc(n.sha.slice(0,8))}</span>`:"")+`</div>`+
  `<h1>${esc(n.tytul)}</h1>`+md(b)+
  `<div class="my"><h2>Moje</h2><textarea id="my" placeholder="Co z tym zrobić, gdzie wykorzystać">${esc(moje(n))}</textarea><div class="row"><button class="btn" data-act="savemy">Zapisz</button></div></div>`;
 let mh="";
 if(n.media.video)mh=`<video controls preload="metadata" playsinline ${n.media.thumb?`poster="${esc(n.media.thumb)}"`:""} src="${esc(n.media.video)}" style="max-height:78vh"></video>`;
 else if(n.media.yt)mh=`<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${esc(n.media.yt)}" allowfullscreen loading="lazy"></iframe></div>`;
 else if(n.media.photos.length)mh=`<div class="${n.media.photos.length>1?"ph2":""}">${n.media.photos.map(p=>`<a href="${esc(p)}" target="_blank"><img src="${esc(p)}" loading="lazy" alt=""></a>`).join("")}</div>`;
 const rel=S.notes.filter(x=>x.id!==id).map(x=>({n:x,sh:x.tagi.filter(t=>n.tagi.includes(t))})).filter(r=>r.sh.length).sort((a,b)=>b.sh.length-a.sh.length).slice(0,8);
 $("side").innerHTML=(mh?`<div class="media"><h3>Podgląd</h3>${mh}</div>`:"")+
  `<h3>Tagi</h3><div class="chips">${n.tagi.map(t=>`<span class="chip" data-tag="${esc(t)}">#${esc(t)}</span>`).join("")||"<small>brak</small>"}</div>`+
  `<h3>Powiązane</h3>`+(rel.map(r=>`<a class="rel" href="#/n/${esc(r.n.id)}">${r.n.media.thumb?`<img src="${esc(r.n.media.thumb)}" loading="lazy" alt="">`:`<div class="rph" style="background:${col(r.n.tag)}"></div>`}<span>${esc(r.n.tytul)}<small>${esc(r.sh.map(t=>"#"+t).join(" "))}</small></span></a>`).join("")||"<small>brak powiązań</small>");
 window.scrollTo(0,0);
}
async function saveMy(){
 const id=openId,text=$("my").value;
 await fetch("/api/my",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,text})});
 toast("Zapisano");await load();
}

/* ---------- kolejka ---------- */
function renderQueue(){
 const a=S.api||{wywolania:0,in:0,out:0,wg:{}};
 $("stats").innerHTML=[[S.queue.length,"czeka w kolejce"],[`${S.used}/${S.limit}`,"Instagram dziś (limit)"],[a.wywolania,"wywołań API dziś"],
  [`${Math.round(a.in/1000)}k / ${Math.round(a.out/1000)}k`,"tokeny wej. / wyj."]].map(([b,s])=>`<div class="stat"><b>${esc(b)}</b><small>${esc(s)}</small></div>`).join("");
 $("qlist").innerHTML=S.queue.map(u=>`<li>${u.startsWith("file:")?"Zrzut ekranu":esc(u)}</li>`).join("")||`<li class="none">Pusto. Wszystko przetworzone.</li>`;
 $("qlog").innerHTML=S.log.slice(-20).reverse().map(x=>`<li><small>${esc(x.ts)}</small><span>${esc(x.status)}</span></li>`).join("")||`<li class="none">Brak wpisów.</li>`;
}

/* ---------- routing ---------- */
function route(){
 const h=location.hash.replace(/^#\/?/,""),p=h.split("/");
 view=p[0]==="n"?"note":p[0]==="mapa"?"map":p[0]==="kolejka"?"queue":"lib";
 for(const v of ["lib","note","map","queue"])$("v-"+v).hidden=v!==view;
 document.body.classList.toggle("map",view==="map");
 document.querySelectorAll("[data-view]").forEach(a=>a.classList.toggle("on",a.dataset.view===(view==="note"?"lib":view)));
 if(view==="note")renderNote(decodeURIComponent(p[1]||""));
 if(view==="queue")renderQueue();
 if(view==="map"){if(!G)buildGraph();dirty=true;loop()}
 if(view==="lib"&&libScroll!=null){const y=libScroll;libScroll=null;requestAnimationFrame(()=>window.scrollTo(0,y))}
}
let libScroll=null;
addEventListener("hashchange",route);
addEventListener("scroll",()=>{if(view==="note")$("nTitle").classList.toggle("show",scrollY>120)},{passive:true});

/* ---------- arkusz Dodaj ---------- */
let files=[];
const URL_RE=/https?:\/\/[^\s<>()\]]+/g;
function openSheet(text){$("sheet").hidden=false;if(text!=null)$("in").value=text;detect();setTimeout(()=>$("in").focus(),50)}
function closeSheet(){$("sheet").hidden=true}
function mode(){const t=$("in").value.trim(),urls=t.match(URL_RE)||[],rest=t.replace(URL_RE,"").trim();
 if(!t&&files.length)return {m:"img",n:files.length};
 if(urls.length&&!rest&&!files.length)return {m:"links",n:urls.length};
 if(t)return {m:"note",n:urls.length};
 return {m:""}}
function detect(){const d=mode(),go=$("go");
 const lab={img:[`${d.n} zrzut${d.n>1?"y":""}, każdy osobna notatka`,`Wgraj ${d.n>1?d.n+" zrzuty":"zrzut"}`],
  links:[`${d.n} link${d.n>1?"i":""} do kolejki`,`Dodaj do kolejki`],
  note:[`notatka${d.n?`, ${d.n} link${d.n>1?"i":""} jako źródła`:""}${files.length?`, ${files.length} zrzut${files.length>1?"y":""}`:""}`,"Zapisz notatkę"],"":["","Dodaj"]}[d.m];
 $("detect").textContent=lab[0];go.textContent=lab[1];go.disabled=!d.m;
 $("thumbs").innerHTML=files.map((f,i)=>`<div><img src="${f.u}" alt=""><button data-rm="${i}" aria-label="Usuń">×</button></div>`).join("");
}
function addFiles(list){for(const f of list)if(/^image\/(png|jpeg|webp)$/.test(f.type))files.push({f,u:URL.createObjectURL(f)});detect()}
async function upload(f){try{return await (await fetch("/api/upload?name="+encodeURIComponent(f.name||"wklejony.png"),{method:"POST",body:f})).json()}catch(e){return {status:"blad"}}}
async function submit(){
 const d=mode(),go=$("go");if(!d.m)return;go.disabled=true;go.textContent="Wysyłam…";
 try{
  if(d.m==="links"){await fetch("/add",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:"urls="+encodeURIComponent($("in").value)});toast(`Dodano ${d.n} do kolejki`)}
  else if(d.m==="img"){let ok=0,dup=0;for(const x of files){const j=await upload(x.f);if(j.status==="ok")ok++;else if(j.status==="juz jest")dup++}
   toast(`Wgrano ${ok}${dup?`, duplikaty ${dup}`:""}. Przetwarzanie w tle.`)}
  else{const obrazy=[];for(const x of files){const j=await upload(x.f);if(j.id)obrazy.push(j.id)}
   go.textContent="Claude porządkuje…";
   const r=await (await fetch("/api/new",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({text:$("in").value.trim(),title:$("ti").value,tagi:$("tg").value,kategoria:$("tc").value,obrazy,rozwin:$("tx").checked})})).json();
   toast("Notatka zapisana");if(r.id){await load();location.hash="#/n/"+r.id}}
  $("in").value=$("ti").value=$("tg").value="";$("tc").value="";files=[];closeSheet();load();
 }catch(e){toast("Błąd wysyłki. Spróbuj jeszcze raz.")}
 detect();
}
$("in").addEventListener("input",detect);
$("file").addEventListener("change",e=>{addFiles(e.target.files);e.target.value=""});
document.addEventListener("paste",e=>{const im=[...(e.clipboardData?.files||[])].filter(f=>f.type.startsWith("image/"));
 if(!im.length)return;e.preventDefault();if($("sheet").hidden)openSheet();addFiles(im)});
const drop=$("drop");
document.addEventListener("dragover",e=>{if([...e.dataTransfer.types].includes("Files")){e.preventDefault();if($("sheet").hidden)openSheet();drop.classList.add("over")}});
document.addEventListener("dragleave",e=>{if(!e.relatedTarget)drop.classList.remove("over")});
document.addEventListener("drop",e=>{e.preventDefault();drop.classList.remove("over");addFiles(e.dataTransfer.files)});
$("sheet").addEventListener("click",e=>{if(e.target.id==="sheet")closeSheet()});
addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("sheet").hidden)closeSheet();
 if((e.ctrlKey||e.metaKey)&&e.key==="Enter"&&!$("sheet").hidden)submit();
 if(e.key==="/"&&document.activeElement.tagName!=="TEXTAREA"&&document.activeElement.tagName!=="INPUT"){e.preventDefault();location.hash="#/";$("q").focus()}});

/* ---------- klik (delegacja) ---------- */
document.addEventListener("click",e=>{
 const t=e.target.closest("[data-act],[data-open],[data-cat],[data-tag],[data-who],[data-rm]");if(!t)return;
 if(t.dataset.open!=null){libScroll=scrollY;location.hash="#/n/"+encodeURIComponent(t.dataset.open);return}
 if(t.dataset.cat!=null){cat=cat===t.dataset.cat?"":t.dataset.cat;location.hash="#/";renderLib();return}
 if(t.dataset.tag!=null){$("q").value=t.dataset.tag;cat="";location.hash="#/";renderLib();return}
 if(t.dataset.who!=null){who=t.dataset.who;for(const b of $("who").children)b.classList.toggle("on",b===t);renderLib();return}
 if(t.dataset.rm!=null){files.splice(+t.dataset.rm,1);detect();return}
 const a=t.dataset.act;
 if(a==="add")openSheet();
 else if(a==="close")closeSheet();
 else if(a==="submit")submit();
 else if(a==="more"){$("more").hidden=!$("more").hidden}
 else if(a==="savemy")saveMy();
 else if(a==="back"){if(history.length>1&&document.referrer!==""||libScroll!=null)history.back();else location.hash="#/"}
 else if(a==="search"){e.preventDefault();location.hash="#/";setTimeout(()=>{$("q").focus();window.scrollTo(0,0)},0)}
});
$("q").addEventListener("input",renderLib);

function toast(m){const t=$("toast");t.textContent=m;t.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove("show"),2600)}

/* ---------- mapa (graf notatek i tagów) ---------- */
let cv=$("map"),cx=cv.getContext("2d"),cam={x:0,y:0,k:1},hov=null,drag=null,pan=null,alpha=1,dirty=true,moved=0,looping=false;
const css=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function buildGraph(){
 const cnt={};S.notes.forEach(n=>n.tagi.forEach(t=>cnt[t]=(cnt[t]||0)+1));
 const nodes=[],idx={};
 S.notes.forEach((n,i)=>{const a=i*2.4,r=60+i*8,o={id:"n:"+n.id,type:"note",label:n.tytul,cat:n.tag,r:9,x:Math.cos(a)*r,y:Math.sin(a)*r,vx:0,vy:0,ref:n};idx[o.id]=o;nodes.push(o)});
 Object.keys(cnt).filter(t=>cnt[t]>=2).forEach((t,i)=>{const a=i*1.7+1,o={id:"t:"+t,type:"tag",label:t,r:4+Math.min(cnt[t],8),x:Math.cos(a)*30,y:Math.sin(a)*30,vx:0,vy:0};idx[o.id]=o;nodes.push(o)});
 const edges=[];S.notes.forEach(n=>n.tagi.forEach(t=>{const b=idx["t:"+t];if(b)edges.push([idx["n:"+n.id],b])}));
 const nb=new Map(nodes.map(n=>[n,new Set([n])]));edges.forEach(([a,b])=>{nb.get(a).add(b);nb.get(b).add(a)});
 const cats=[...new Set(S.notes.map(n=>n.tag||"inne"))],L=cats.length>1?260:0,asp=Math.min(2.2,Math.max(.6,innerHeight/innerWidth));
 G={nodes,edges,nb,anc:Object.fromEntries(cats.map((c,i)=>[c,{x:Math.cos(i/cats.length*6.283)*L,y:Math.sin(i/cats.length*6.283)*L*asp}]))};
 alpha=1;dirty=true;cam.auto=true;
 $("legend").innerHTML=cats.map(c=>`<span><i class="dot" style="background:${col(c)}"></i>${esc(c)}</span>`).join("");
 if(view==="map")loop()}
function step(){const N=G.nodes;
 for(let i=0;i<N.length;i++)for(let j=i+1;j<N.length;j++){
  let dx=N[j].x-N[i].x,dy=N[j].y-N[i].y;const d2=dx*dx+dy*dy+.01,d=Math.sqrt(d2);
  const f=(N[i].type==="tag"||N[j].type==="tag"?3000:6000)/d2*alpha;dx/=d;dy/=d;
  N[i].vx-=dx*f;N[i].vy-=dy*f;N[j].vx+=dx*f;N[j].vy+=dy*f}
 for(const [a,b] of G.edges){let dx=b.x-a.x,dy=b.y-a.y;const d=Math.sqrt(dx*dx+dy*dy)+.01,f=(d-150)*.03*alpha;dx/=d;dy/=d;a.vx+=dx*f;a.vy+=dy*f;b.vx-=dx*f;b.vy-=dy*f}
 for(const n of N){const a=n.type==="note"?G.anc[n.cat||"inne"]:null,ax=a?a.x:0,ay=a?a.y:0,g=a?.03:.006;n.vx-=(n.x-ax)*g*alpha;n.vy-=(n.y-ay)*g*alpha;n.vx*=.78;n.vy*=.78;if(n!==drag){n.x+=n.vx;n.y+=n.vy}}
 alpha*=.985}
function size(){const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;
 if(cv.width!==Math.round(r.width*d)||cv.height!==Math.round(r.height*d)){cv.width=Math.round(r.width*d);cv.height=Math.round(r.height*d);cx.setTransform(d,0,0,d,0,0);dirty=true}
 return [r.width,r.height]}
const sx=n=>cam.x+n.x*cam.k,sy=n=>cam.y+n.y*cam.k;
function fit(){const [W,H]=size(),N=G.nodes;if(!N.length)return;
 const x0=Math.min(...N.map(n=>n.x)),x1=Math.max(...N.map(n=>n.x)),y0=Math.min(...N.map(n=>n.y)),y1=Math.max(...N.map(n=>n.y));
 const m=W<700?40:220,k=Math.min((W-m)/Math.max(x1-x0,1),(H-m)/Math.max(y1-y0,1),4.5);
 cam.k=k;cam.x=W/2-(x0+x1)/2*k;cam.y=H/2-(y0+y1)/2*k;cam.set=true;dirty=true}
function draw(){const [W,H]=size();if(!cam.set){cam.x=W/2;cam.y=H/2;cam.k=Math.min(W,H)/700;cam.set=true}
 cx.clearRect(0,0,W,H);if(!G)return;
 const fg=css("--fg"),mut=css("--mut"),line=css("--line"),acc=css("--acc"),near=hov?G.nb.get(hov):null;
 cx.lineWidth=1;
 for(const [a,b] of G.edges){const on=near&&near.has(a)&&near.has(b);cx.strokeStyle=on?acc:line;cx.globalAlpha=near&&!on?.25:1;
  cx.beginPath();cx.moveTo(sx(a),sy(a));cx.lineTo(sx(b),sy(b));cx.stroke()}
 cx.globalAlpha=1;cx.textAlign="center";const lab=[];
 for(const n of G.nodes){const dim=near&&!near.has(n),r=Math.max(n.r*cam.k,n.type==="note"?5:3);
  cx.globalAlpha=dim?.25:1;cx.fillStyle=n.type==="note"?col(n.cat):mut;
  cx.beginPath();cx.arc(sx(n),sy(n),r+(n===hov?2:0),0,7);cx.fill();
  if(n===hov||(near&&near.has(n))||(n.type==="note"?cam.k>1.6:(n.r>=7||cam.k>1.1)))lab.push([n,r,dim])}
 lab.sort((a,b)=>(b[0]===hov)-(a[0]===hov)||(near?(near.has(b[0])-near.has(a[0])):0)||(b[0].type==="tag")-(a[0].type==="tag")||b[0].r-a[0].r);
 const box=[];for(const [n,r,dim] of lab){const t=n.label.length>34?n.label.slice(0,33)+"…":n.label;cx.font=(n.type==="note"?"13px":"12px")+" system-ui";
  const w=cx.measureText(t).width,x=sx(n)-w/2,y=sy(n)+r+3,b=[x-3,y,x+w+3,y+15];
  if(box.some(o=>b[0]<o[2]&&b[2]>o[0]&&b[1]<o[3]&&b[3]>o[1]))continue;box.push(b);
  cx.globalAlpha=dim?.25:1;cx.fillStyle=n.type==="note"?fg:mut;cx.fillText(t,sx(n),y+11)}
 cx.globalAlpha=1;dirty=false}
function loop(){if(looping)return;looping=true;
 (function f(){if(view!=="map"){looping=false;return}
  if(alpha>.01&&G){step();dirty=true;if(cam.auto!==false&&alpha<.5){fit();if(alpha<.02)cam.auto=false}}
  if(dirty)draw();requestAnimationFrame(f)})()}
function hit(e){const r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;let best=null,bd=1e9;
 for(const n of G.nodes){const d=Math.hypot(sx(n)-px,sy(n)-py);if(d<Math.max(n.r*cam.k,6)+5&&d<bd){best=n;bd=d}}return best}
function down(e){if(!G)return;cam.auto=false;const n=hit(e);moved=0;if(n){drag=n;alpha=Math.max(alpha,.25)}else pan={x:e.clientX,y:e.clientY,cx:cam.x,cy:cam.y};cv.style.cursor="grabbing"}
function move(e,isTouch){if(view!=="map"||!G)return;
 if(drag){const r=cv.getBoundingClientRect();drag.x=(e.clientX-r.left-cam.x)/cam.k;drag.y=(e.clientY-r.top-cam.y)/cam.k;drag.vx=drag.vy=0;moved++;dirty=true}
 else if(pan){cam.x=pan.cx+e.clientX-pan.x;cam.y=pan.cy+e.clientY-pan.y;moved++;dirty=true}
 else if(!isTouch){const h=e.target===cv?hit(e):null;if(h!==hov){hov=h;dirty=true;cv.style.cursor=h?"pointer":"grab"}}}
function up(){if(drag&&moved<4){if(drag.type==="note")location.hash="#/n/"+encodeURIComponent(drag.ref.id);else{$("q").value=drag.label;cat="";location.hash="#/";renderLib()}}
 drag=null;pan=null;cv.style.cursor=hov?"pointer":"grab"}
cv.addEventListener("mousedown",down);addEventListener("mousemove",e=>move(e));addEventListener("mouseup",up);
cv.addEventListener("wheel",e=>{e.preventDefault();cam.auto=false;const r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top,k=Math.min(4,Math.max(.25,cam.k*(e.deltaY<0?1.12:.89)));
 cam.x=px-(px-cam.x)*k/cam.k;cam.y=py-(py-cam.y)*k/cam.k;cam.k=k;dirty=true},{passive:false});
addEventListener("resize",()=>{dirty=true});
let tp=null;const tpt=e=>[...e.touches].map(t=>({clientX:t.clientX,clientY:t.clientY,target:cv}));
cv.addEventListener("touchstart",e=>{if(!G)return;e.preventDefault();const t=tpt(e);cam.auto=false;
 if(t.length===2){tp={d:Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY),k:cam.k,cx:cam.x,cy:cam.y,mx:(t[0].clientX+t[1].clientX)/2,my:(t[0].clientY+t[1].clientY)/2};drag=null;pan=null}
 else{tp=null;hov=hit(t[0]);dirty=true;down(t[0])}},{passive:false});
cv.addEventListener("touchmove",e=>{if(!G)return;e.preventDefault();const t=tpt(e);
 if(tp&&t.length===2){const r=cv.getBoundingClientRect(),d=Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY),k=Math.min(4,Math.max(.25,tp.k*d/tp.d)),px=tp.mx-r.left,py=tp.my-r.top;
  cam.x=px-(px-tp.cx)*k/tp.k;cam.y=py-(py-tp.cy)*k/tp.k;cam.k=k;dirty=true}
 else if(t.length===1)move(t[0],true)},{passive:false});
cv.addEventListener("touchend",e=>{e.preventDefault();if(e.touches.length===0){tp=null;up()}},{passive:false});

/* miniatura nie zaladowala sie (np. YouTube offline): zostaw tlo */
document.addEventListener("error",e=>{if(e.target.tagName==="IMG"&&e.target.closest(".thumb,.rel"))e.target.style.visibility="hidden"},true);

/* ---------- start ---------- */
(function share(){ // Android: "Udostępnij -> Keeper" otwiera arkusz z linkiem
 const p=new URLSearchParams(location.search),t=[p.get("title"),p.get("text"),p.get("url")].filter(Boolean);
 if(!t.length)return;history.replaceState(null,"","/"+location.hash);
 const txt=[...new Set(t)].join("\n");const only=(txt.match(URL_RE)||[]);
 openSheet(only.length&&txt.replace(URL_RE,"").trim().length<80?only.join("\n"):txt)})();
route();load();setInterval(load,10000);
if("serviceWorker" in navigator&&isSecureContext)navigator.serviceWorker.register("/sw.js").catch(()=>{});
