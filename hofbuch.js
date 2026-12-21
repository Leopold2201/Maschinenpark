/* Hofbuch: Wissensbuch mit Auflagen, Erklärungen, Kontakten und Druckvorlagen.
   Inhalt kommt aus hofbuch.json (offline aus dem letzten Stand). */
(function(){
  let HB=null,ST={k:"",a:"",q:""};
  const HOF={name:"Hof Teigeler",adr:"Brückenweg 9, 34599 Neuental-Waltersbrück"};
  const e=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const md=t=>e(t).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>");
  const datum=s=>{const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(s||"");return m?`${+m[3]}.${+m[2]}.${m[1]}`:s||""};

  function laden(){
    try{const j=JSON.parse(localStorage.getItem("mp_hofbuch")||"null");if(j&&j.kapitel)HB=j}catch(_){}
    fetch("hofbuch.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(j=>{if(!j||!j.kapitel)return;HB=j;
      try{localStorage.setItem("mp_hofbuch",JSON.stringify(j))}catch(_){}if(typeof VIEW!=="undefined"&&VIEW==="hofbuch")HofbuchRender()}).catch(()=>{});
  }

  const alleArtikel=()=>HB?HB.kapitel.flatMap(k=>k.artikel.map(a=>({...a,kap:k}))):[];
  const treffer=(a,q)=>{const t=(a.t+" "+(a.uns||"")+" "+(a.p||[]).join(" ")+" "+a.kap.t).toLowerCase();return q.split(/\s+/).filter(Boolean).every(w=>t.includes(w))};
  const frName=id=>{const f=(typeof FRISTEN!=="undefined"?FRISTEN:[]).find(x=>x.id===id);if(!f)return"";
    const d=`${f.d}.${f.m}.`+(f.m2?`–${f.d2}.${f.m2}.`:"")+(f.y?f.y:"");return `${d} ${f.t}`};
  const vorlage=id=>HB&&HB.vorlagen.find(v=>v.id===id);

  function artikelHtml(a){
    const fr=(a.frist||[]).map(frName).filter(Boolean),vl=(a.vorlage||[]).map(vorlage).filter(Boolean);
    return `<article class="hbart" id="hb-${e(a.id)}">
      <h3>${e(a.t)}</h3>
      ${a.uns?`<div class="hbuns"><b>Für uns:</b> ${md(a.uns)}</div>`:""}
      <ul class="hbp">${(a.p||[]).map(p=>`<li>${md(p)}</li>`).join("")}</ul>
      ${fr.length?`<div class="hbfr"><b>Im Kalender:</b> ${fr.map(t=>`<span>${e(t)}</span>`).join("")} <button class="hblink" data-hb="kal">Kalender öffnen ›</button></div>`:""}
      ${vl.length?`<div class="hbvl">${vl.map(v=>`<button data-hbdruck="${e(v.id)}">🖨️ ${e(v.t)}</button>`).join("")}</div>`:""}
      ${(a.q||[]).length?`<details class="hbq"><summary>Quellen (${a.q.length})</summary><ul>${a.q.map(([t,u])=>`<li><a href="${e(u)}" target="_blank" rel="noopener">${e(t)}</a></li>`).join("")}</ul></details>`:""}
    </article>`;
  }

  function HofbuchRender(){
    const v=document.getElementById("vHofbuch");if(!v||v.hidden&&VIEW!=="hofbuch")return;
    if(!HB){v.innerHTML=`<div class="sechead"><h2>Hofbuch</h2></div><p class="hbleer">Wird geladen …</p>`;return}
    const q=ST.q.trim().toLowerCase();
    let inhalt="";
    if(q){
      const r=alleArtikel().filter(a=>treffer(a,q)),vr=HB.vorlagen.filter(x=>(x.t+" "+x.g+" "+x.h).toLowerCase().includes(q));
      inhalt=`<p class="hbinfo">${r.length+vr.length} Treffer für „${e(ST.q)}“</p>`+r.map(a=>`<div class="hbkapt">${e(a.kap.i)} ${e(a.kap.t)}</div>`+artikelHtml(a)).join("")
        +(vr.length?`<h3 class="hsub">Vorlagen</h3><div class="hbvlist">${vr.map(vlKarte).join("")}</div>`:"");
    }else if(ST.k==="vorlagen"){
      inhalt=`<button class="hbzur" data-hbk="">‹ Übersicht</button><h3 class="hsub">🖨️ Vorlagen zum Ausdrucken</h3>
        <p class="hbinfo">Mit Hofadresse vorausgefüllt. Tippen öffnet die Druckansicht – dort auch „Als PDF speichern“.</p>
        <div class="hbvlist">${HB.vorlagen.map(vlKarte).join("")}</div>`;
    }else if(ST.k){
      const k=HB.kapitel.find(x=>x.id===ST.k);
      inhalt=k?`<button class="hbzur" data-hbk="">‹ Übersicht</button><h3 class="hsub">${e(k.i)} ${e(k.t)}</h3>
        <div class="hbtoc">${k.artikel.map(a=>`<a href="#hb-${e(a.id)}" data-hba="${e(a.id)}">${e(a.t)}</a>`).join("")}</div>
        ${k.artikel.map(artikelHtml).join("")}`:"";
    }else{
      inhalt=`<div class="hbgrid">${HB.kapitel.map(k=>`<button class="hbkap" data-hbk="${e(k.id)}"><span class="hbi">${e(k.i)}</span><b>${e(k.t)}</b><small>${e(k.kurz)}</small><em>${k.artikel.length} Themen</em></button>`).join("")}
        <button class="hbkap" data-hbk="vorlagen"><span class="hbi">🖨️</span><b>Vorlagen</b><small>Kontrollbücher, Register und Nachweise zum Ausdrucken.</small><em>${HB.vorlagen.length} Vorlagen</em></button>
        <button class="hbkap" data-hb="kal"><span class="hbi">📅</span><b>Fristen</b><small>Alle Termine und Sperrzeiten stehen im Hof-Kalender.</small><em>zum Kalender</em></button></div>`;
    }
    const t=document.getElementById("tally"),tl=document.getElementById("tallyLbl");
    if(t){if(tl)tl.hidden=true;t.innerHTML=`<div><b>${alleArtikel().length}</b><span>Themen</span></div><div><b>${HB.vorlagen.length}</b><span>Vorlagen</span></div><div><b>${e(datum(HB.stand).replace(/\.\d{4}$/,"."))}</b><span>Stand</span></div>`}
    const fokus=document.activeElement&&document.activeElement.id==="hbq",pos=fokus?document.activeElement.selectionStart:0;
    v.innerHTML=`<div class="sechead"><h2>Hofbuch</h2></div>
      <input id="hbq" class="hbsuche" type="search" placeholder="Suchen, z. B. Gülle, Anhänger, Mindestlohn …" value="${e(ST.q)}" autocomplete="off">
      ${inhalt}
      <p class="hbstand">Stand ${e(datum(HB.stand))} · ${e(HB.region)}<br>${e(HB.hinweis)}</p>`;
    if(fokus){const i=document.getElementById("hbq");i.focus();try{i.setSelectionRange(pos,pos)}catch(_){}}
    if(ST.a){const el=document.getElementById("hb-"+ST.a);ST.a="";if(el)setTimeout(()=>el.scrollIntoView({behavior:"smooth",block:"start"}),30)}
  }
  const vlKarte=v=>`<button class="hbvk" data-hbdruck="${e(v.id)}"><b>${e(v.t)}</b><small>${e(v.g)}</small><span>${e(v.h)}</span></button>`;

  /* Druckansicht */
  function drucken(id){
    const v=vorlage(id);if(!v)return;
    let d=document.getElementById("hbdruck");if(!d){d=document.createElement("div");d.id="hbdruck";document.body.appendChild(d)}
    const kopf=v.kopf.map(k=>`<div class="dk"><span>${e(k)}:</span><i></i></div>`).join("");
    const tab=v.sp.length?`<table><thead><tr>${v.sp.map(s=>`<th>${e(s)}</th>`).join("")}</tr></thead><tbody>${Array.from({length:v.z},()=>`<tr>${v.sp.map(()=>"<td></td>").join("")}</tr>`).join("")}</tbody></table>`:"";
    d.className=v.quer?"quer":"";
    d.innerHTML=`<div class="dkopf"><div><b>${e(v.t)}</b><small>${e(v.g)}</small></div><div class="dhof">${e(HOF.name)}<br>${e(HOF.adr)}</div></div>
      ${kopf?`<div class="dfelder">${kopf}</div>`:""}${tab}
      ${v.unterschrift?`<div class="dfelder"><div class="dk"><span>Ort, Datum, Unterschrift Abgeber:</span><i></i></div><div class="dk"><span>Übernommen (Unterschrift Empfänger):</span><i></i></div></div>`:""}
      <p class="dhinweis">${e(v.h)}</p><p class="dfuss">Seite ____ · erstellt mit der Maschinenpark-App</p>`;
    let st=document.getElementById("hbdruckstil");if(!st){st=document.createElement("style");st.id="hbdruckstil";document.head.appendChild(st)}
    st.textContent=`@page{size:A4 ${v.quer?"landscape":"portrait"};margin:12mm}`;
    document.body.classList.add("hbdrucken");
    const aus=()=>{document.body.classList.remove("hbdrucken");removeEventListener("afterprint",aus)};
    addEventListener("afterprint",aus);
    setTimeout(()=>{window.print();setTimeout(aus,1500)},60);
  }

  document.addEventListener("click",ev=>{
    const root=document.getElementById("vHofbuch");if(!root||!ev.composedPath().includes(root))return;
    const t=ev.target.closest("[data-hbk],[data-hb],[data-hbdruck],[data-hba]");if(!t)return;
    if(t.dataset.hbdruck){ev.preventDefault();drucken(t.dataset.hbdruck);return}
    if(t.dataset.hba){ev.preventDefault();const el=document.getElementById("hb-"+t.dataset.hba);if(el)el.scrollIntoView({behavior:"smooth",block:"start"});return}
    if(t.dataset.hb==="kal"){VIEW="kalender";if(typeof merkeView==="function")merkeView();scrollTo(0,0);if(typeof navRechte==="function")navRechte();render();return}
    if("hbk" in t.dataset){ST.k=t.dataset.hbk;ST.q="";HofbuchRender();scrollTo(0,root.offsetTop-60)}
  });
  document.addEventListener("input",ev=>{if(ev.target.id==="hbq"){ST.q=ev.target.value;HofbuchRender()}});

  window.HofbuchRender=HofbuchRender;
  laden();
})();
