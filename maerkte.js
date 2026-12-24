/* Märkte: wöchentliche Agrarpreise für Deutschland (EU-Kommission, Agri-food Data Portal).
   Daten: markt/preise.json – täglich per GitHub Action aktualisiert. */
(function(){
  let EN=null,MK=null,MS={g:"",auf:"",zr:365,ort:{},q:{}},VZ=null;
  try{MS.q=JSON.parse(localStorage.getItem("mp_mq")||"{}")||{};MS.ort=JSON.parse(localStorage.getItem("mp_mort")||"{}")||{}}catch(_){}
  const merk=()=>{try{localStorage.setItem("mp_mq",JSON.stringify(MS.q));localStorage.setItem("mp_mort",JSON.stringify(MS.ort))}catch(_){}};
  // Qualitäten einer Frucht auf einer Karte: Name → [Frucht, Qualität]
  const QUAL={"Brotweizen":["Weizen","Brotweizen"],"Futterweizen":["Weizen","Futterweizen"],"Braugerste":["Gerste","Braugerste"],"Futtergerste":["Gerste","Futtergerste"],
    "Brotroggen":["Roggen","Brotroggen"],"Futterroggen":["Roggen","Futterroggen"]};
  const QREIHE=["Brotweizen","Futterweizen","Futtergerste","Braugerste","Brotroggen","Futterroggen"];
  const FRUCHT=["Weizen","Gerste","Roggen","Triticale","Körnermais","Futterhafer"],FR=k=>{const i=FRUCHT.indexOf(k.split("|")[1]);return i<0?99:i};
  const fruchtVon=n=>QUAL[n]?QUAL[n][0]:n;
  const ALTFAV={"Getreide|Brotweizen":"Getreide|Weizen","Getreide|Futterweizen":"Getreide|Weizen","Getreide|Futtergerste":"Getreide|Gerste","Getreide|Braugerste":"Getreide|Gerste","Getreide|Brotroggen":"Getreide|Roggen","Getreide|Futterroggen":"Getreide|Roggen"};
  const FAV_STD=["vezg","Getreide|Weizen","Getreide|Gerste","Ölsaaten|Raps","Energie|Diesel"];
  const R=()=>[...(MK?MK.reihen:[]),...(EN?EN.reihen:[])];
  const dz=r=>r.e==="€/l"?3:2;
  const favs=()=>{try{const f=JSON.parse(localStorage.getItem("mp_mfav")||"null");return Array.isArray(f)?[...new Set(f.map(k=>ALTFAV[k]||k))]:FAV_STD}catch(_){return FAV_STD}};
  const istFav=k=>favs().includes(k);
  function favUm(k){const f=favs().filter(x=>x!==k);if(f.length===favs().length)f.push(k);try{localStorage.setItem("mp_mfav",JSON.stringify(f))}catch(_){}
    if(typeof S!=="undefined"&&S.db&&ICH&&ICH.uid)S.db.doc("nutzer/"+ICH.uid).update({marktFav:f}).catch(()=>{});MarktRender()}
  const ORTE=["Würzburg","Mannheim","Köln","Bundesschnitt","Hamburg","Bremen","München"];
  const rang=r=>{const i=ORTE.findIndex(o=>r.ort.startsWith(o));return (i<0?50:i)+(/ab Lager/.test(r.ort)?0:20)};
  function produkte(liste){const m=new Map();for(const r of liste){const k=r.g+"|"+fruchtVon(r.n);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
    return [...m.entries()].map(([k,alle])=>{
      const qs=[...new Set(alle.map(r=>r.n))].sort((a,b)=>QREIHE.indexOf(a)-QREIHE.indexOf(b));
      const q=qs.includes(MS.q[k])?MS.q[k]:qs[0];
      const rs=alle.filter(r=>r.n===q).sort((a,b)=>rang(a)-rang(b));
      const w=rs.find(r=>r.ort===MS.ort[k])||rs.find(r=>r.id===MS.ort[k])||rs[0];return {k,rs,r:w,qs,q}}).sort((a,b)=>FR(a.k)-FR(b.k))}
  let vzAbo=null;
  function vzStart(){if(vzAbo||typeof S==='undefined'||!S.db||!ICH||!(ICH.hof||(ICH.status==='aktiv'&&darf('markt'))))return;vzAbo=S.db.doc('meta/markt').onSnapshot(d=>{VZ=(d.exists&&d.data())||{};if(VIEW==='markt')MarktRender()},()=>{})}
  const darfVz=()=>typeof darf==="function"&&darf("markt",true);
  const e=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fz=(v,d=2)=>Number(v).toLocaleString("de-DE",{minimumFractionDigits:d,maximumFractionDigits:d});
  const dat=s=>{const [y,m,d]=s.split("-");return `${+d}.${+m}.${y.slice(2)}`};
  const UNSER=/weizen|gerste|raps|ackerbohne|kas|kalkammon/i;

  function laden(){
    try{const j=JSON.parse(localStorage.getItem("mp_energie")||"null");if(j&&j.reihen)EN=j}catch(_){}
    fetch("markt/energie.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(j=>{if(!j||!j.reihen)return;EN=j;
      try{localStorage.setItem("mp_energie",JSON.stringify(j))}catch(_){}if(typeof VIEW!=="undefined"&&VIEW==="markt")MarktRender()}).catch(()=>{});
    try{const j=JSON.parse(localStorage.getItem("mp_markt")||"null");if(j&&j.reihen)MK=j}catch(_){}
    fetch("markt/preise.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(j=>{if(!j||!j.reihen)return;MK=j;
      try{localStorage.setItem("mp_markt",JSON.stringify(j))}catch(_){}if(typeof VIEW!=="undefined"&&VIEW==="markt")MarktRender()}).catch(()=>{});
  }
  const letzt=r=>r.p[r.p.length-1],vor=r=>r.p[r.p.length-2];
  const aend=r=>{const a=letzt(r)[1],b=vor(r)[1];return b?((a-b)/b*100):0};
  const jahrVorher=r=>{const l=letzt(r)[0],z=new Date(new Date(l)-365*864e5).toISOString().slice(0,10);let best=null;for(const p of r.p){if(p[0]<=z)best=p}return best};

  function spark(r,w=120,h=34){
    const grenze=new Date(new Date(letzt(r)[0])-365*864e5).toISOString().slice(0,10),p=r.p.filter(x=>x[0]>=grenze);if(p.length<2)return"";
    const ys=p.map(x=>x[1]),mn=Math.min(...ys),mx=Math.max(...ys),sp=mx-mn||1;
    const pts=p.map((x,i)=>`${(i/(p.length-1)*w).toFixed(1)},${(h-3-(x[1]-mn)/sp*(h-6)).toFixed(1)}`).join(" ");
    const auf=p[p.length-1][1]>=p[0][1];
    return `<svg class="mkspark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${auf?"#3f8f3a":"#c0392b"}" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>`;
  }

  function grosseKurve(r){
    const l=letzt(r)[0],grenze=MS.zr?new Date(new Date(l)-MS.zr*864e5).toISOString().slice(0,10):"",p=r.p.filter(x=>x[0]>=grenze);if(p.length<2)return"<p class='mkleer'>Zu wenig Werte.</p>";
    const W=640,H=260,L=62,B=30,T=12,ys=p.map(x=>x[1]);let mn=Math.min(...ys),mx=Math.max(...ys);const pad=(mx-mn)*.08||1;mn-=pad;mx+=pad;
    const t0=+new Date(p[0][0]),t1=+new Date(p[p.length-1][0]),X=d=>L+(+new Date(d)-t0)/((t1-t0)||1)*(W-L-6),Y=v=>T+(1-(v-mn)/(mx-mn))*(H-T-B);
    const ticks=[0,.25,.5,.75,1].map(f=>mn+(mx-mn)*f);
    let schrittG=0;const mon=[];{const d=new Date(p[0][0]);d.setDate(1);d.setMonth(d.getMonth()+1);const tage=(t1-t0)/864e5,schritt=tage<=120?1:tage<=400?2:tage<=1100?4:12;schrittG=schritt;if(schritt===12&&d.getMonth()!==0)d.setMonth(12);
      while(+d<=t1){mon.push(new Date(d));d.setMonth(d.getMonth()+schritt)}}
    const pts=p.map(x=>`${X(x[0]).toFixed(1)},${Y(x[1]).toFixed(1)}`).join(" ");
    const minP=p.reduce((a,b)=>b[1]<a[1]?b:a),maxP=p.reduce((a,b)=>b[1]>a[1]?b:a);
    return `<svg class="mkchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Preisverlauf ${e(r.n)}">
      ${ticks.map(v=>`<line x1="${L}" x2="${W-4}" y1="${Y(v)}" y2="${Y(v)}" class="mkgrid"/><text x="${L-6}" y="${Y(v)+4}" text-anchor="end" class="mkax">${fz(v,mx-mn<5?2:0)}</text>`).join("")}
      ${mon.map(d=>`<text x="${X(d.toISOString().slice(0,10))}" y="${H-4}" text-anchor="middle" class="mkax">${schrittG===12?d.getFullYear():d.toLocaleDateString("de-DE",{month:"short"})+(d.getMonth()===0?" "+String(d.getFullYear()).slice(2):"")}</text>`).join("")}
      <polyline points="${pts}" fill="none" stroke="var(--accent,#2f6b2a)" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="${X(p[p.length-1][0])}" cy="${Y(p[p.length-1][1])}" r="4" fill="var(--accent,#2f6b2a)"/>
    </svg>
    <div class="mkminmax"><span>Tief ${fz(minP[1],dz(r))} (${dat(minP[0])})</span><span>Hoch ${fz(maxP[1],dz(r))} (${dat(maxP[0])})</span></div>`;
  }

  function karte(pr){
    const r=pr.r,a=aend(r),jv=jahrVorher(r),ja=jv?(letzt(r)[1]-jv[1])/jv[1]*100:null,auf=MS.auf===pr.k;
    const pf=x=>`<span class="${x>0.05?"mkup":x<-0.05?"mkdn":"mkeq"}">${x>0.05?"▲":x<-0.05?"▼":"■"} ${fz(Math.abs(x),1)} %</span>`;
    return `<article class="mk${auf?" auf":""}${istFav(pr.k)?" unser":""}" data-mk="${e(pr.k)}">
      <div class="mkkopf mitfav"><button class="mkfav${istFav(pr.k)?" on":""}" data-mkfav="${e(pr.k)}" aria-label="Favorit">${istFav(pr.k)?"★":"☆"}</button><div><b>${e(r.n)}</b><small>${e(r.ort)}${pr.rs.length>1?` · +${pr.rs.length-1} Orte`:""}</small></div>${spark(r)}
      <div class="mkwert"><b>${fz(letzt(r)[1],dz(r))}</b><small>${e(r.e)}</small></div></div>
      <div class="mkzeile"><span>${pf(a)} ${r.takt?"zum Vorhalbjahr":"zur Vorwoche"}</span>${ja!==null?`<span>${pf(ja)} zum Vorjahr</span>`:""}<span class="mkdat">${r.takt?(()=>{const [y,m]=letzt(r)[0].split("-");return `${m==="01"?"1.":"2."} Halbjahr ${y}`})():`Woche ab ${dat(letzt(r)[0])}`}</span></div>
      ${pr.qs&&pr.qs.length>1?`<div class="mkzr mkqual">${pr.qs.map(q=>`<button class="chip${q===pr.q?" on":""}" data-mkq="${e(q)}">${e(q)}</button>`).join("")}</div>`:""}
      ${auf&&pr.rs.length>1?`<div class="mkzr mkorte">${pr.rs.map(x=>`<button class="chip${x.id===r.id?" on":""}" data-mkort="${e(x.id)}">${e(x.ort)} <small>${fz(letzt(x)[1],x.e.includes("kg")?2:0)}</small></button>`).join("")}</div>`:""}${auf?`<div class="mkzr">${[[90,"3 Mon."],[365,"1 Jahr"],[0,"alles"]].map(([z,t])=>`<button class="chip${MS.zr===z?" on":""}" data-mkzr="${z}">${t}</button>`).join("")}</div>${grosseKurve(r)}`:""}
    </article>`;
  }

  function vezgKarte(feld="vezg",titel="VEZG-Schweinepreis",unter="Vereinigungspreis Schlachtschweine",einheit="€/kg SG",eingabe=true){
    const L=((VZ&&VZ[feld])||[]).slice().sort((a,b)=>a.d.localeCompare(b.d));const l=L[L.length-1],v=L[L.length-2];
    if(!l&&!eingabe)return"";const df=l&&v?l.p-v.p:null,auto=l&&/automatisch/.test(l.von||"");
    return `<article class="mk unser mkvz"><div class="mkkopf mitfav"><button class="mkfav${istFav(feld)?" on":""}" data-mkfav="${feld}" aria-label="Favorit">${istFav(feld)?"★":"☆"}</button><div><b>${titel}</b><small>${unter}${auto?" · automatisch von vezg.de":l?" · von Hand eingetragen":""}</small></div>${L.length>1?spark({p:L.map(x=>[x.d,x.p])}):'<span></span>'}
      <div class="mkwert"><b>${l?fz(l.p):'–'}</b><small>${einheit}</small></div></div>
      <div class="mkzeile">${l?`<span>${df===null?'':`<span class="${df>0?'mkup':df<0?'mkdn':'mkeq'}">${df>0?'▲ +':df<0?'▼ ':'■ ±'}${fz(df)} €</span> zur Vorwoche`}</span><span class="mkdat">gilt ab ${dat(l.d)}</span>`:'<span>Noch kein Preis da. Die VEZG veröffentlicht ihn jeden Mittwoch.</span>'}</div>
      ${eingabe&&darfVz()?`<details class="vzhand"><summary>Von Hand eintragen</summary><div class="vzform"><input id="vz_p" type="number" step="0.01" min="0.5" max="5" inputmode="decimal" placeholder="z. B. 1,32"><input id="vz_d" type="date" value="${new Date().toISOString().slice(0,10)}"><button class="primary" data-mkvz="neu">Eintragen</button></div></details>`:''}</article>`}
  const vezgAlle=()=>vezgKarte()+vezgKarte("vezgFerkel","VEZG-Ferkelpreis","Vereinigungspreis Ferkel","€/Ferkel",false)+vezgKarte("vezgSauen","VEZG-Sauenpreis","Sauenbasispreis ab Hof","€/kg SG",false);

  function MarktRender(){
    const v=document.getElementById("vMarkt");if(!v||typeof VIEW!=="undefined"&&VIEW!=="markt")return;vzStart();
    if(!MK){v.innerHTML=`<div class="sechead"><h2>Märkte</h2></div><p class="mkleer">Preise werden geladen …</p>`;return}
    const gr=["Schweine",...new Set(R().map(r=>r.g).filter(g=>g!=="Schweine"))];
    const L=R().filter(r=>r.g!=="Schweine").filter(r=>!MS.g||MS.g==="fav"||r.g===MS.g);
    const t=document.getElementById("tally"),tl=document.getElementById("tallyLbl");
    if(t){if(tl)tl.hidden=true;const f=re=>MK.reihen.filter(r=>re.test(r.n)).sort((a,b)=>rang(a)-rang(b))[0];const vz=((VZ&&VZ.vezg)||[]).slice().sort((a,b)=>a.d.localeCompare(b.d)).pop();
      const k=[f(/brotweizen|^weizen/i)||f(/weizen/i),f(/^raps$/i)||f(/raps/i)].filter(Boolean);const sw=vz?`<div><b>${fz(vz.p)}</b><span>VEZG €/kg</span></div>`:'';
      t.innerHTML=sw+k.map(r=>`<div><b>${fz(letzt(r)[1],0)}</b><span>${e(r.n)} ${e(r.e)}</span></div>`).join("")}
    v.innerHTML=`<div class="sechead"><h2>Märkte</h2><span class="mkstand">Stand ${new Date(MK.stand).toLocaleDateString("de-DE")}</span></div>
      <div class="nzfilter"><button class="chip${!MS.g?" on":""}" data-mkg="">Alle</button><button class="chip${MS.g==="fav"?" on":""}" data-mkg="fav">★ Favoriten</button>${gr.map(g=>`<button class="chip${MS.g===g?" on":""}" data-mkg="${e(g)}">${e(g)}</button>`).join("")}</div>
      ${(()=>{const F=favs(),P=produkte(L),vz=[["vezg",vezgKarte()],["vezgFerkel",vezgKarte("vezgFerkel","VEZG-Ferkelpreis","Vereinigungspreis Ferkel","€/Ferkel",false)],["vezgSauen",vezgKarte("vezgSauen","VEZG-Sauenpreis","Sauenbasispreis ab Hof","€/kg SG",false)]];
        if(MS.g==="fav"){const h=[...vz.filter(([k])=>F.includes(k)).map(x=>x[1]),...P.filter(p=>F.includes(p.k)).map(karte)].join("");return h||'<p class="mkleer">Noch keine Favoriten. Tippe bei einem Preis auf ☆.</p>'}
        const zeigVz=!MS.g||MS.g==="Schweine";
        if(MS.g==="Schweine")return vz.map(x=>x[1]).join("");
        const favP=P.filter(p=>F.includes(p.k)),rest=P.filter(p=>!F.includes(p.k));
        return (zeigVz?vz.filter(([k])=>F.includes(k)).map(x=>x[1]).join(""):"")+favP.map(karte).join("")+(zeigVz?vz.filter(([k])=>!F.includes(k)).map(x=>x[1]).join(""):"")+rest.map(karte).join("")||'<p class="mkleer">Keine Preise in dieser Gruppe.</p>'})()}
      <p class="mkquelle">Wöchentliche Durchschnittspreise für Deutschland, gemeldet an die EU-Kommission. Quelle: <a href="${e(MK.quelleUrl)}" target="_blank" rel="noopener">${e(MK.quelle)}</a>. Die Werte kommen mit einigen Tagen bis Wochen Verzögerung und sind Richtwerte – kein Angebot eures Händlers.</p>${EN?`<p class="mkquelle">Diesel, Heizöl und Autogas: wöchentliche Durchschnittspreise für Deutschland inkl. Steuern (Tankstelle bzw. Heizöl-Lieferung), ohne Agrardiesel-Erstattung. Erdgas: Durchschnittspreis für Haushalte (Verbrauch ca. 5.600–56.000 kWh im Jahr) inkl. Steuern und Grundpreis-Anteil, nur halbjährlich veröffentlicht. Quelle: <a href="${e(EN.quelleUrl)}" target="_blank" rel="noopener">${e(EN.quelle)}</a>.</p>`:""}`;
  }

  document.addEventListener("click",ev=>{
    const root=document.getElementById("vMarkt");if(!root||!ev.composedPath().includes(root))return;
    const fv=ev.target.closest("[data-mkfav]");if(fv){ev.stopPropagation();favUm(fv.dataset.mkfav);return}
    const g=ev.target.closest("[data-mkg]");if(g){MS.g=g.dataset.mkg;MarktRender();return}
    const q=ev.target.closest("[data-mkq]");if(q){const card=q.closest("[data-mk]");MS.q[card.dataset.mk]=q.dataset.mkq;merk();MarktRender();return}
    const o=ev.target.closest("[data-mkort]");if(o){const card=o.closest("[data-mk]"),r=R().find(x=>x.id===o.dataset.mkort);MS.ort[card.dataset.mk]=r?r.ort:o.dataset.mkort;merk();MarktRender();return}
    const z=ev.target.closest("[data-mkzr]");if(z){MS.zr=+z.dataset.mkzr;MarktRender();return}
    if(ev.target.closest('.vzform')){const b=ev.target.closest("[data-mkvz]");if(b){const p=parseFloat(String(document.getElementById('vz_p').value).replace(',','.')),d=document.getElementById('vz_d').value;
      if(!(p>0.5&&p<5)||!d){toast('Bitte Preis in €/kg (z. B. 1,32) und Datum angeben.');return}
      const L=((VZ&&VZ.vezg)||[]).filter(x=>x.d!==d);L.push({d,p:Math.round(p*100)/100,von:(typeof meinName==='function'&&meinName())||ICH.name||''});
      S.db.doc('meta/markt').set({vezg:L.sort((a,b)=>a.d.localeCompare(b.d)).slice(-160)},{merge:true}).then(()=>toast('VEZG-Preis gespeichert.')).catch(err=>toast('Ging nicht: '+(err.code||err.message)))}return}
    const k=ev.target.closest("[data-mk]");if(k&&!ev.target.closest("a")){MS.auf=MS.auf===k.dataset.mk?"":k.dataset.mk;MarktRender()}
  });
  window.MarktRender=MarktRender;laden();
})();
