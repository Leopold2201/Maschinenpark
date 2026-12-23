/* Wetter – Modul der Maschinenpark-App: Werte der eigenen Wetterstation im Garten.
   Daten: Firestore „wetter“ (eine Messung alle 5 Minuten, geschrieben vom Zimmer-ESP32)
   und „wetterTage/{JJJJ-MM-TT}“ (Tageswerte: Regen, Tiefst-/Höchsttemperatur, stärkste Böe).
   Felder einer Messung: zeit, t (°C), rf (%), p (hPa), wind (km/h, Mittel), boe (km/h), ri (Grad), regen (mm im Zeitraum).
   Sichtbar nur mit dem Recht „Wetter“ (Admins immer); der gemeinsame Hof-Login sieht es nicht.
   Neue Nutzer haben es zunächst aus – freischalten unter „Benutzer & Rechte“.
   Regenradar: DWD-WMS „Niederschlagsradar“ (1 km, 5 Min., inkl. 2-Std.-Vorhersage) über OSM.
   Vorhersage: Open-Meteo (DWD-Modelle ICON-D2/ICON-EU, „icon_seamless“) für den Standort der Station, alle 30 Min. neu geladen. */
const darfWetter=()=>{if(ICH.hof)return false;if(ICH.admin)return true;return ["lesen","schreiben"].includes((ICH.rechte||{}).wetter||"aus")};
let WetterStart=()=>()=>{},WetterRender=()=>{},WetterTally=()=>{};
(()=>{
const R0=document.getElementById('vWetter');
if(!R0)return;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=d=>new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const addDays=(s,n)=>{const d=new Date(s+'T12:00');d.setDate(d.getDate()+n);return iso(d)};
const zahl=(n,st=1)=>n==null||isNaN(n)?'–':Number(n).toLocaleString('de-DE',{minimumFractionDigits:st,maximumFractionDigits:st});
const uhr=ms=>new Date(ms).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});
const datum=s=>new Date(s+'T12:00').toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit'});
const RICHT=['N','NNO','NO','ONO','O','OSO','SO','SSO','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const richtung=g=>g==null||isNaN(g)?'–':RICHT[Math.round(((g%360)+360)%360/22.5)%16];
const lsGet=k=>{try{return localStorage.getItem(k)||''}catch(_){return ''}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,v)}catch(_){}};

let MESS=[],LETZT=null,TAGE={},READY=false,FEHLER='';
/* Standort der Station im Garten (Waltersbrück) – für die Vorhersage */
const LAT=50.9967,LON=9.2106;
const PROG_URL=`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&models=icon_seamless&timezone=Europe%2FBerlin&timeformat=unixtime&past_days=7&forecast_days=7`
  +'&hourly=temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m'
  +'&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max';
let PROG=null,PROG_FEHLER='',progLaedt=false,SPH=-1;
try{const x=JSON.parse(localStorage.getItem('wt_prog')||'null');if(x&&x.std&&x.tag)PROG=x}catch(_){}
/* Rohdaten von Open-Meteo in Stunden- und Tageslisten umbauen */
function progAufbereiten(j){
  const h=j.hourly||{},d=j.daily||{};
  const std=(h.time||[]).map((t,i)=>({ms:t*1000,t:h.temperature_2m?.[i],rf:h.relative_humidity_2m?.[i],regen:h.precipitation?.[i],pr:h.precipitation_probability?.[i],wind:h.wind_speed_10m?.[i],boe:h.wind_gusts_10m?.[i]}));
  const tag=(d.time||[]).map((t,i)=>({d:iso(new Date(t*1000+12*36e5)),code:d.weather_code?.[i],tMax:d.temperature_2m_max?.[i],tMin:d.temperature_2m_min?.[i],regen:d.precipitation_sum?.[i],pr:d.precipitation_probability_max?.[i],wind:d.wind_speed_10m_max?.[i],boe:d.wind_gusts_10m_max?.[i]}));
  return{zeit:Date.now(),std,tag};
}
function holePrognose(erzwingen){
  if(progLaedt||!darfWetter())return;
  if(!erzwingen&&PROG&&Date.now()-PROG.zeit<30*6e4)return;
  progLaedt=true;
  fetch(PROG_URL).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(j=>{
    PROG=progAufbereiten(j);PROG_FEHLER='';
    try{localStorage.setItem('wt_prog',JSON.stringify(PROG))}catch(_){}
  }).catch(()=>{PROG_FEHLER='Vorhersage konnte nicht geladen werden'+(PROG?' – angezeigt wird der Stand von '+new Date(PROG.zeit).toLocaleString('de-DE',{weekday:'short',hour:'2-digit',minute:'2-digit'})+' Uhr.':' (kein Internet?).')})
  .finally(()=>{progLaedt=false;if(VIEW==='wetter')render()});
}
let SEIT=lsGet('wt_seit')||(new Date().getFullYear()+'-01-01');
let BEREICH=lsGet('wt_ber')==='7'?'7':'24';

const ms=x=>x&&x.zeit&&x.zeit.toMillis?x.zeit.toMillis():(x&&x.zeit instanceof Date?x.zeit.getTime():0);
const holeDoc=d=>{const x=d.data();return{...x,ms:ms(x)}};

WetterStart=()=>{
  if(!darfWetter()||!S.db)return()=>{};
  const db=S.db,un=[];
  MESS=[];LETZT=null;TAGE={};READY=false;FEHLER='';
  const fail=e=>{FEHLER=e&&e.code==='permission-denied'?'Kein Zugriff auf die Wetterdaten – die Firestore-Regeln für „wetter“ fehlen noch.':'Wetterdaten konnten nicht geladen werden.';READY=true;render()};
  /* Messungen der letzten 7 Tage (288 pro Tag). Damit nicht bei jedem Öffnen ~2000 Dokumente gelesen werden
     (Firestore-Tageskontingent!), liegen sie im Gerät zwischengespeichert; geladen wird nur, was neu dazukam. */
  const ab=Date.now()-7*864e5;
  let C={};try{const j=JSON.parse(localStorage.getItem('wt_mess')||'null');if(j&&j.v===2)j.d.forEach(x=>{if(x.ms>=ab)C[x.id]=x})}catch(_){}
  const sortiert=()=>Object.values(C).filter(x=>x.ms>=Date.now()-7*864e5).sort((a,b)=>a.ms-b.ms);
  MESS=sortiert();if(MESS.length){READY=true}
  const seit=MESS.length?MESS[MESS.length-1].ms-10*6e4:ab;
  let speichernT=0;const speichern=()=>{clearTimeout(speichernT);speichernT=setTimeout(()=>{try{localStorage.setItem('wt_mess',JSON.stringify({v:2,d:MESS}))}catch(_){}},1500)};
  un.push(db.collection('wetter').where('zeit','>=',new Date(seit)).orderBy('zeit').onSnapshot(s=>{
    s.docChanges().forEach(c=>{if(c.type==='removed')delete C[c.doc.id]});
    s.docs.forEach(d=>{const x=holeDoc(d);delete x.zeit;x.id=d.id;C[d.id]=x});MESS=sortiert();READY=true;FEHLER='';speichern();render()},fail));
  /* Letzte Messung auch dann, wenn die Station länger nichts geschickt hat */
  un.push(db.collection('wetter').orderBy('zeit','desc').limit(1).onSnapshot(s=>{LETZT=s.empty?null:holeDoc(s.docs[0]);render()},()=>{}));
  /* Tageswerte seit Anfang des Vorjahres – für Regensummen */
  const von=(new Date().getFullYear()-1)+'-01-01';
  /* Tageswerte ebenfalls zwischengespeichert; neu geladen werden nur die letzten 3 Tage */
  try{const j=JSON.parse(localStorage.getItem('wt_tage2')||'null');if(j)Object.keys(j).forEach(k=>{if(k>=von)TAGE[k]=j[k]})}catch(_){}
  const bekannt=Object.keys(TAGE).sort(),abTag=bekannt.length?(()=>{const d=new Date(bekannt[bekannt.length-1]+'T12:00');d.setDate(d.getDate()-2);return d.toISOString().slice(0,10)})():von;
  un.push(db.collection('wetterTage').where(firebase.firestore.FieldPath.documentId(),'>=',abTag).onSnapshot(s=>{s.docs.forEach(d=>TAGE[d.id]=d.data());try{localStorage.setItem('wt_tage2',JSON.stringify(TAGE))}catch(_){}render()},()=>{}));
  /* nach dem Aufräumen (Admin) gelöschte Messungen/Tage auch hier im Gerät entfernen */
  PUTZ_LOKAL=(ids,tage)=>{ids.forEach(i=>delete C[i]);MESS=sortiert();speichern();tage.forEach(([k,v])=>{if(v)TAGE[k]=v;else delete TAGE[k]});try{localStorage.setItem('wt_tage2',JSON.stringify(TAGE))}catch(_){}render()};
  REGEN0_LOKAL=(ids,tag)=>{ids.forEach(i=>{if(C[i])C[i].regen=0});MESS=sortiert();speichern();if(TAGE[tag])TAGE[tag]={...TAGE[tag],regen:0};try{localStorage.setItem('wt_tage2',JSON.stringify(TAGE))}catch(_){}render()};
  holePrognose();holeRadarPunkt();
  const tick=setInterval(()=>{if(VIEW==='wetter'){holePrognose();holeRadarPunkt();render()}},60000);
  return()=>{un.forEach(f=>{try{f()}catch(_){}});clearInterval(tick);radarStop();MESS=[];LETZT=null;TAGE={};READY=false};
};

/* ── Auswertung ── */
const letzte=()=>{const m=MESS.length?MESS[MESS.length-1]:null;if(!m)return LETZT;if(!LETZT)return m;return LETZT.ms>m.ms?LETZT:m};
const imZeitraum=(von,bis)=>MESS.filter(m=>m.ms>=von&&m.ms<=bis);
const summe=(a,f)=>a.reduce((s,x)=>s+(+x[f]||0),0);
const mittel=(a,f)=>{const v=a.map(x=>x[f]).filter(v=>v!=null&&!isNaN(v));return v.length?v.reduce((s,x)=>s+ +x,0)/v.length:null};
const regenTage=(von,bis)=>{let s=0,n=0;for(const[k,v]of Object.entries(TAGE))if(k>=von&&k<=bis){s+=+v.regen||0;n++}return{s,n}};
const regenHeute=()=>{const h=iso(new Date());if(TAGE[h]&&TAGE[h].regen!=null)return +TAGE[h].regen;const t0=new Date(h+'T00:00').getTime();return summe(MESS.filter(m=>m.ms>=t0),'regen')};
function druckTrend(l){
  if(!l||l.p==null)return null;
  const ziel=l.ms-3*36e5;let best=null;
  for(const m of MESS){if(m.p==null)continue;if(!best||Math.abs(m.ms-ziel)<Math.abs(best.ms-ziel))best=m}
  if(!best||Math.abs(best.ms-ziel)>45*6e4)return null;
  const d=l.p-best.p;
  if(d<=-3)return{d,txt:'stark fallend – Wetterumschwung möglich',pf:'↓↓'};
  if(d<=-1)return{d,txt:'fallend',pf:'↘'};
  if(d>=3)return{d,txt:'stark steigend',pf:'↑↑'};
  if(d>=1)return{d,txt:'steigend',pf:'↗'};
  return{d,txt:'gleichbleibend',pf:'→'};
}
/* Spritzwetter: Richtwerte, keine Freigabe */
function spritz(l){
  if(!l)return null;
  const jetzt=l.ms,kurz=imZeitraum(jetzt-15*6e4,jetzt);
  const wind=mittel(kurz.length?kurz:[l],'wind'),boe=Math.max(...(kurz.length?kurz:[l]).map(m=>+m.boe||0));
  const regen1h=summe(imZeitraum(jetzt-36e5,jetzt),'regen');
  const gruende=[];let stufe=0;
  if(wind!=null&&wind>18){stufe=2;gruende.push(`zu windig: ${zahl(wind/3.6,1)} m/s (über 5 m/s)`)}
  else if(wind!=null&&wind>11){stufe=Math.max(stufe,1);gruende.push(`windig: ${zahl(wind/3.6,1)} m/s – abdriftmindernde Düsen`)}
  if(boe>29){stufe=Math.max(stufe,1);gruende.push(`Böen bis ${zahl(boe,0)} km/h`)}
  if(regen1h>0){stufe=Math.max(stufe,1);gruende.push(`Regen in der letzten Stunde: ${zahl(regen1h,1)} mm`)}
  if(l.t!=null&&l.t>25){stufe=Math.max(stufe,1);gruende.push(`warm: ${zahl(l.t,1)} °C – Verdunstung`)}
  if(l.rf!=null&&l.rf<50){stufe=Math.max(stufe,1);gruende.push(`trockene Luft: ${zahl(l.rf,0)} %`)}
  if(l.t!=null&&l.t<1){stufe=Math.max(stufe,1);gruende.push(`Frost/kalt: ${zahl(l.t,1)} °C`)}
  return{stufe,gruende,wind};
}

/* Spritzwetter für eine Vorhersage-Stunde – dieselben Richtwerte wie oben, dazu Regen in den nächsten 2 Std. */
function spritzStunde(std,i){
  const x=std[i],g=[];let st=0;
  const nass=v=>(+v.regen||0)>=0.2;
  if(x.wind!=null&&x.wind>18){st=2;g.push(`Wind ${zahl(x.wind/3.6,1)} m/s`)}
  else if(x.wind!=null&&x.wind>11){st=1;g.push(`Wind ${zahl(x.wind/3.6,1)} m/s`)}
  if(nass(x)){st=2;g.push(`Regen ${zahl(x.regen,1)} mm`)}
  else{const n=std.slice(i+1,i+3).find(v=>nass(v)||(v.pr!=null&&v.pr>=60));if(n){st=Math.max(st,1);g.push(`Regen ab ${uhr(n.ms)} Uhr`)}}
  if(x.boe!=null&&x.boe>29){st=Math.max(st,1);g.push(`Böen ${zahl(x.boe,0)} km/h`)}
  if(x.t!=null&&x.t>25){st=Math.max(st,1);g.push(`${zahl(x.t,0)} °C`)}
  if(x.rf!=null&&x.rf<50){st=Math.max(st,1);g.push(`Luftfeuchte ${zahl(x.rf,0)} %`)}
  if(x.t!=null&&x.t<1){st=Math.max(st,1);g.push(`Frost ${zahl(x.t,1)} °C`)}
  return{st,g};
}
const WCODE=c=>c==null?['','']:c===0?['☀️','klar']:c===1?['🌤️','meist klar']:c===2?['⛅','wolkig']:c===3?['☁️','bedeckt']:c<=48?['🌫️','Nebel']:c<=57?['🌦️','Niesel']:c<=67?['🌧️',c>=66?'gefrierender Regen':'Regen']:c<=77?['🌨️','Schnee']:c<=82?['🌦️','Schauer']:c<=86?['🌨️','Schneeschauer']:['⛈️','Gewitter'];
const tagKurz=ms=>new Date(ms).toLocaleDateString('de-DE',{weekday:'short'}).replace('.','');
/* ── Vorhersage-Bereich ── */
function prognoseHtml(){
  let h=`<section class="wprog"><div class="sechead"><h3>Vorhersage</h3><span class="note">${PROG?'DWD-Modell, Stand '+uhr(PROG.zeit)+' Uhr':''}</span></div>`;
  if(PROG_FEHLER)h+=`<div class="wwarn">${esc(PROG_FEHLER)}</div>`;
  if(!PROG){return h+(PROG_FEHLER?'':`<div class="wempty">Vorhersage wird geladen…</div>`)+`</section>`}
  const jetzt=Date.now(),std=PROG.std,i0=std.findIndex(x=>x.ms+36e5>jetzt);
  if(i0>=0){
    /* Spritzfenster: 48 Stunden ab jetzt, eine Zeile pro Kalendertag */
    const bew=[];for(let i=i0;i<Math.min(std.length,i0+48);i++)bew.push({i,ms:std[i].ms,...spritzStunde(std,i)});
    const tage=[];for(const b of bew){const d=iso(new Date(b.ms));let t=tage.find(x=>x.d===d);if(!t){t={d,h:{}};tage.push(t)}t.h[new Date(b.ms).getHours()]=b}
    /* grüne Fenster ab 2 Stunden */
    const fenster=[];let start=null;
    bew.forEach((b,k)=>{if(b.st===0){if(start==null)start=k}if((b.st!==0||k===bew.length-1)&&start!=null){const e=b.st===0?k:k-1;if(e-start>=1)fenster.push([bew[start],bew[e]]);start=null}});
    const fTxt=fenster.slice(0,4).map(([a,b])=>`<b>${tagKurz(a.ms)} ${new Date(a.ms).getHours()}–${new Date(b.ms).getHours()+1} Uhr</b>`);
    const sel=bew.find(b=>b.i===SPH);
    h+=`<div class="wspf"><div class="wspf-kopf"><span>Spritzfenster nächste 48 Std.</span><span class="wleg2"><i class="s-ok"></i>gut <i class="s-warn"></i>Vorsicht <i class="s-bad"></i>nein</span></div>
      <p>${fTxt.length?'Gut geeignet: '+fTxt.join(', '):'In den nächsten 48 Stunden kein Zeitraum mit guten Bedingungen.'}</p>
      <div class="wspf-raster" role="grid" aria-label="Spritzwetter je Stunde">
      ${tage.map(t=>`<div class="wspf-tag">${esc(datum(t.d).split(',')[0])}</div><div class="wspf-std">${Array.from({length:24},(_,hh)=>{const b=t.h[hh];return b?`<button class="s-${['ok','warn','bad'][b.st]}${b.i===SPH?' sel':''}" data-sph="${b.i}" aria-label="${hh} Uhr: ${['gut','Vorsicht','nicht spritzen'][b.st]}${b.g.length?' – '+esc(b.g.join(', ')):''}"></button>`:'<span></span>'}).join('')}</div>`).join('')}
      <div></div><div class="wspf-ax">${[0,6,12,18].map(x=>`<span style="left:${x/24*100}%">${x}</span>`).join('')}</div>
      </div>
      <p class="wspf-info">${sel?`<b>${esc(new Date(sel.ms).toLocaleString('de-DE',{weekday:'short',hour:'2-digit'}).replace(/ Uhr$/,''))} Uhr:</b> ${sel.g.length?esc(sel.g.join(' · ')):'gute Bedingungen'}`:'Stunde antippen für Details.'}</p></div>`;
    /* Regen-Vorhersage 48 Std. */
    const von=std[i0].ms,bis=von+48*36e5,rp=std.filter(x=>x.ms>=von&&x.ms<bis).map(x=>({...x,ms:x.ms+18e5}));
    h+=`<div class="wcharts"><figure><figcaption>Regen nächste 48 Std. <small>mm pro Stunde</small></figcaption>${rp.some(x=>x.regen>0)?diagramm(rp,{titel:'Regen',einheit:'mm',von,bis,tickH:12,nullBasis:true,minSpanne:1,tipMitTag:true,reihen:[{f:'regen',cls:'br-r',art:'balken',breiteMs:36e5},{f:'pr',name:'Wahrscheinlichkeit',einheit:'%',st:0,nurTip:true}]}):`<div class="wempty">Kein Regen vorhergesagt.</div>`}</figure>
    <figure><figcaption>Wind nächste 48 Std. <small>km/h</small><span class="wleg"><i class="lg-w"></i>Mittel <i class="lg-b"></i>Böen</span></figcaption>${diagramm(std.filter(x=>x.ms>=von&&x.ms<=bis),{titel:'Wind',einheit:'km/h',von,bis,tickH:12,nullBasis:true,minSpanne:10,tipMitTag:true,lueckeMs:2*36e5,reihen:[{f:'boe',cls:'ln-b',name:'Böen',st:0},{f:'wind',cls:'ln-w',name:'Mittel',st:0}]})}</figure></div>`;
  }
  /* 7 Tage */
  const heute=iso(new Date()),tg=PROG.tag.filter(x=>x.d>=heute);
  if(tg.length)h+=`<div class="wtab"><table class="wtage"><thead><tr><th>Tag</th><th><span class="wwtxt">Wetter</span></th><th>°C</th><th>Regen</th><th>Wind <small>/ Böen</small></th></tr></thead><tbody>${tg.map(x=>{const w=WCODE(x.code);return `<tr><td>${x.d===heute?'Heute':esc(tagKurz(new Date(x.d+'T12:00').getTime())+' '+Number(x.d.slice(8))+'.')}</td><td title="${esc(w[1])}"><span aria-hidden="true">${w[0]}</span> <small class="wwtxt">${esc(w[1])}</small></td><td>${zahl(x.tMin,0)} / <b>${zahl(x.tMax,0)}</b></td><td>${zahl(x.regen,1)} mm${x.pr!=null?` <small>${zahl(x.pr,0)} %</small>`:''}</td><td>${zahl(x.wind,0)}<small> / ${zahl(x.boe,0)}</small></td></tr>`}).join('')}</tbody></table></div>`;
  h+=`<p class="note">Vorhersage: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, Daten des Deutschen Wetterdienstes (ICON-D2/ICON-EU) für den Standort der Station. Spritzfenster sind Richtwerte – Gebrauchsanleitung und Auflagen gehen vor.</p></section>`;
  return h;
}

/* ── Regenradar: DWD-Radarkomposit (RV-Produkt, 1 km, alle 5 Min.) inkl. 2-Std.-Vorhersage, als WMS über einer OSM-Karte ── */
const RADAR_WMS='https://maps.dwd.de/geoserver/dwd/wms',RADAR_CAP='https://maps.dwd.de/geoserver/dwd/Niederschlagsradar/wms?service=WMS&version=1.3.0&request=GetCapabilities';
const RD={el:null,map:null,lyr:[],ok:[],zeiten:[],ref:0,i:0,spiel:null,capZeit:0,sichtbar:false};
const rdZeit=ms=>new Date(ms).toISOString().replace(/\.\d+Z$/,'.000Z');
function radarEl(){
  if(RD.el)return RD.el;
  const el=document.createElement('section');el.className='wradar';
  el.innerHTML=`<div class="sechead"><h3>Regenradar</h3><span class="note wr-zeit"></span></div>
    <div class="wr-box"><div class="wr-map" aria-label="Regenradar-Karte"></div><button type="button" class="wr-heim" aria-label="Zurück zum Hof" title="Zurück zum Hof"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 10v9.5h4.5v-5.5h4v5.5h4.5V10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg></button><div class="wr-lade" hidden></div></div>
    <div class="wr-ctl"><button type="button" class="wr-play" aria-label="Abspielen">▶</button><input type="range" class="wr-slider" min="0" max="0" value="0" aria-label="Zeitpunkt"><span class="wr-lbl"></span></div>
    <div class="wr-leg"><span><i style="background:#3ee8e8"></i>leicht</span><span><i style="background:#14a13c"></i>mäßig</span><span><i style="background:#f2e600"></i>stark</span><span><i style="background:#f01e14"></i>sehr stark</span><span class="wr-hof"><i></i>Hof</span></div>
    <p class="note">Radar und 2-Std.-Vorhersage: <a href="https://www.dwd.de" target="_blank" rel="noopener">Deutscher Wetterdienst</a> · Karte © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></p>`;
  el.querySelector('.wr-play').addEventListener('click',()=>RD.spiel?radarStop():radarPlay());
  el.querySelector('.wr-slider').addEventListener('input',e=>{radarStop();radarZeige(+e.target.value)});
  el.querySelector('.wr-heim').addEventListener('click',radarHeim);
  return RD.el=el;
}
const radarHeim=()=>{if(!RD.map)return;const c=RD.map.getCenter();if(RD.map.getZoom()!==9||Math.abs(c.lat-LAT)>1e-4||Math.abs(c.lng-LON)>1e-4)RD.map.setView([LAT,LON],9,{animate:false})};
/* Ladeanzeige: wie viele Zeitpunkte schon komplett da sind */
function radarLadeInfo(){
  const n=RD.ok.filter(Boolean).length,box=RD.el&&RD.el.querySelector('.wr-lade');if(!box)return;
  box.hidden=n>=RD.lyr.length||!RD.lyr.length;box.textContent=`Radarbilder laden … ${n}/${RD.lyr.length}`;
}
function radarZeige(i){
  if(!RD.lyr.length||!RD.zeiten.length)return;
  RD.i=Math.max(0,Math.min(RD.lyr.length-1,i));
  RD.lyr.forEach((l,k)=>l&&l.setOpacity(k===RD.i?1:0));
  const t=RD.zeiten[RD.i],d=Math.round((t-RD.ref)/6e4),el=RD.el;
  el.querySelector('.wr-slider').value=RD.i;
  el.querySelector('.wr-lbl').innerHTML=`<b>${uhr(t)} Uhr</b> ${d===0?'· aktuell':d<0?`· vor ${-d} Min.`:`· <span class="wr-vor">Vorhersage +${d} Min.</span>`}${RD.ok[RD.i]?'':' <small class="wr-wart">lädt …</small>'}`;
}
function radarStop(){if(RD.spiel){clearTimeout(RD.spiel);RD.spiel=null}if(RD.el){const b=RD.el.querySelector('.wr-play');b.textContent='▶';b.setAttribute('aria-label','Abspielen')}}
/* Abspielen: zum nächsten Bild erst, wenn es fertig geladen ist – sonst hängt/flackert die Animation */
function radarPlay(){
  if(!RD.lyr.length)return;radarStop();
  const b=RD.el.querySelector('.wr-play');b.textContent='❚❚';b.setAttribute('aria-label','Anhalten');
  if(RD.i>=RD.lyr.length-1)radarZeige(0);
  const schritt=()=>{
    if(VIEW!=='wetter'||!document.body.contains(RD.el)){radarStop();return}
    const n=RD.i>=RD.lyr.length-1?0:RD.i+1;
    if(RD.ok[n]){radarZeige(n);RD.spiel=setTimeout(schritt,n===RD.lyr.length-1?1800:n===RD.zeiten.indexOf(RD.ref)?1200:650)}
    else RD.spiel=setTimeout(schritt,250);
  };
  RD.spiel=setTimeout(schritt,400);
}
/* Radarwerte genau am Hof (GetFeatureInfo als JSONP – braucht kein CORS):
   eine Abfrage liefert alle 5-Min.-Zeitpunkte von jetzt bis +2 Std. samt REFERENCE_TIME (= letztes echtes Radarbild).
   RV_ANALYSIS = Niederschlag in mm pro 5 Minuten. */
let jsonpNr=0;
function jsonp(url,ms=20000){return new Promise((res,rej)=>{
  const cb='wtJsonp'+(++jsonpNr),sc=document.createElement('script');let fertig=false;
  const ende=()=>{fertig=true;try{delete window[cb]}catch(_){window[cb]=undefined}sc.remove()};
  window[cb]=d=>{if(fertig)return;ende();res(d)};
  sc.onerror=()=>{if(fertig)return;ende();rej(new Error('jsonp'))};
  setTimeout(()=>{if(!fertig){ende();rej(new Error('timeout'))}},ms);
  sc.src=url+(url.includes('?')?'&':'?')+'format_options=callback:'+cb;document.head.appendChild(sc);
})}
const RP={zeit:0,ref:0,werte:[],fehler:false,laedt:false};
/* letzten Radarstand merken – so steht der Hinweis beim Öffnen sofort da und wird im Hintergrund aufgefrischt */
try{const x=JSON.parse(localStorage.getItem('wt_rp')||'null');if(x&&x.ref&&Array.isArray(x.werte)){RP.ref=x.ref;RP.werte=x.werte;RP.geholt=x.geholt||0}}catch(_){}
const RV_SCHWELLE=0.01;   /* mm in 5 Min. ≈ 0,1 mm/h – darunter zählt es nicht als Regen */
function holeRadarPunkt(erzwingen){
  if(RP.laedt||!darfWetter())return Promise.resolve(RP);
  if(!erzwingen&&Date.now()-RP.zeit<4*6e4)return Promise.resolve(RP);
  RP.laedt=true;
  const von=Math.floor((Date.now()-15*6e4)/3e5)*3e5,bis=von+2.5*36e5,d=0.005;
  const url=`${RADAR_WMS}?service=WMS&version=1.1.1&request=GetFeatureInfo&layers=dwd:Niederschlagsradar&query_layers=dwd:Niederschlagsradar&srs=EPSG:4326&bbox=${LON-d},${LAT-d},${LON+d},${LAT+d}&width=3&height=3&x=1&y=1&feature_count=100&time=${rdZeit(von)}/${rdZeit(bis)}`;
  /* erst JSONP, falls das scheitert direkt als JSON */
  const fehler=[];
  const perJson=()=>{const ab=new AbortController();setTimeout(()=>ab.abort(),20000);return fetch(url+'&info_format=application/json',{signal:ab.signal}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()})};
  return jsonp(url+'&info_format=text/javascript').catch(e=>{fehler.push('A:'+e.message);return perJson()}).then(j=>{
    const f=(j&&j.features)||[];if(!f.length)throw new Error('leer');
    RP.werte=f.map(x=>({t:Date.parse(x.properties.TIME),v:+x.properties.RV_ANALYSIS})).filter(x=>!isNaN(x.t)).sort((a,b)=>a.t-b.t);
    RP.ref=Date.parse(f[0].properties.REFERENCE_TIME)||0;RP.zeit=RP.geholt=Date.now();RP.fehler=false;
    try{localStorage.setItem('wt_rp',JSON.stringify({ref:RP.ref,werte:RP.werte,geholt:RP.geholt}))}catch(_){}
  }).catch(e=>{fehler.push('B:'+(e&&e.message||e));RP.fehler=fehler.join(' ');RP.zeit=Date.now()-3*6e4}).finally(()=>{RP.laedt=false;if(VIEW==='wetter')render()}).then(()=>RP);
}
const staerke=v=>{const mmh=v*12;return mmh<2.5?'leichter':mmh<10?'mäßiger':'starker'};
function regenHinweisHtml(){
  /* „jetzt“ = aktueller 5-Min.-Wert (bei gemerktem Stand ggf. schon ein Vorhersagewert); zu alter Stand wird nicht gezeigt */
  const basis=Math.max(RP.ref,Math.floor(Date.now()/3e5)*3e5-3e5);
  const w=RP.werte.filter(x=>x.t>=basis);
  if(!RP.ref||w.length<6)return RP.fehler?`<p class="note wrh-f">Regen-Hinweis: Radar gerade nicht erreichbar (${esc(RP.fehler)}) – neuer Versuch in 1 Min.</p>`:'';
  const nass=x=>x.v>=RV_SCHWELLE,jetzt=w[0],ende=w[w.length-1].t,minBis=t=>Math.max(0,Math.round((t-Date.now())/6e4));
  const hhmm=t=>uhr(t)+' Uhr';
  let cls='ok',icon='🌂',txt;
  if(nass(jetzt)){
    /* trocken = mindestens 2 Werte (10 Min.) hintereinander unter der Schwelle */
    let stopp=null;for(let k=1;k<w.length-1;k++)if(!nass(w[k])&&!nass(w[k+1])){stopp=w[k].t;break}
    const max=Math.max(...w.slice(0,stopp?w.findIndex(x=>x.t===stopp):w.length).map(x=>x.v));
    cls='warn';icon='☔';
    txt=`<b>Am Hof regnet es gerade</b> (${staerke(max)} Regen). `+(stopp?`Voraussichtlich trocken ab ca. ${hhmm(stopp)}.`:`Der Regen hält voraussichtlich mindestens bis ${hhmm(ende)} an.`);
  }else{
    const k=w.findIndex(nass);
    if(k<0){txt=`<b>Kein Regen am Hof</b> bis mindestens ${hhmm(ende)}.`}
    else{
      const ab=w[k].t,max=Math.max(...w.slice(k,k+6).map(x=>x.v)),m=minBis(ab);
      cls=m<=60?'warn':'ok';icon='🌦';
      txt=`<b>Regen am Hof ab ca. ${hhmm(ab)}</b>${m>0?` – in etwa ${m} Min.`:''} (${staerke(max)} Regen).`;
    }
  }
  return `<div class="wrh ${cls}"><span class="wrh-i" aria-hidden="true">${icon}</span><div>${txt}<small>Aus dem DWD-Regenradar für den Standort der Station, Stand ${hhmm(RP.ref)}.</small></div></div>`;
}
/* Zeitpunkte vom DWD holen (letztes Radarbild = REFERENCE_TIME); ohne Antwort selbst schätzen */
function radarZeiten(){
  if(RP.ref&&!RP.fehler&&Date.now()-RP.zeit<5*6e4){const e=RP.werte.length?RP.werte[RP.werte.length-1].t:RP.ref+120*6e4;return Promise.resolve({ref:RP.ref,ende:Math.min(e,RP.ref+120*6e4)})}
  const schaetze=()=>{const r=Math.floor((Date.now()-15*6e4)/3e5)*3e5;return{ref:r,ende:r+120*6e4}};
  const ab=new AbortController();setTimeout(()=>ab.abort(),6000);
  return fetch(RADAR_CAP,{signal:ab.signal}).then(r=>r.text()).then(x=>{
    const ref=(x.match(/name="REFERENCE_TIME"[^>]*default="([^"]+)"/)||[])[1],dim=(x.match(/name="time"[^>]*>([^<]+)</)||[])[1];
    const r=Date.parse(ref),e=dim?Date.parse(dim.split('/')[1]):NaN;
    return isNaN(r)?schaetze():{ref:r,ende:isNaN(e)?r+120*6e4:Math.min(e,r+120*6e4)};
  }).catch(schaetze);
}
/* Radar als WMS-Kacheln (wie ursprünglich – sieht am besten aus). Schneller: das aktuelle Bild lädt zuerst,
   die anderen Zeitpunkte erst danach nacheinander, damit sie sich nicht gegenseitig ausbremsen. */
let rdGen=0;
function radarBilder(){
  if(!RD.map||!RD.zeiten.length)return;
  const gen=++rdGen,z=RD.zeiten,alt=RD.lyr.slice(),start=RD.i>=0?RD.i:z.indexOf(RD.ref);
  const reihe=[start,...z.map((_,k)=>k).filter(k=>k!==start)];
  RD.ok=z.map(()=>false);RD.lyr=z.map(()=>null);
  let weg=false;const altWeg=()=>{if(!weg){weg=true;alt.forEach(l=>l&&l.remove())}};
  const lade=n=>{
    if(gen!==rdGen||n>=reihe.length)return;
    const k=reihe[n];let weiter=false;
    const l=L.tileLayer.wms(RADAR_WMS,{layers:'dwd:Niederschlagsradar',format:'image/png',transparent:true,version:'1.1.1',time:rdZeit(z[k]),exceptions:'application/vnd.ogc.se_blank',tileSize:512,opacity:k===RD.i?1:0,className:'wr-lyr',attribution:'',keepBuffer:1,updateWhenZooming:false});
    l.on('loading',()=>{if(gen!==rdGen)return;RD.ok[k]=false;radarLadeInfo();if(k===RD.i)radarZeige(RD.i)});
    l.on('load',()=>{if(gen!==rdGen)return;RD.ok[k]=true;if(n===0)altWeg();radarLadeInfo();if(k===RD.i)radarZeige(RD.i);if(!weiter){weiter=true;lade(n+1)}});
    setTimeout(()=>{if(!weiter&&gen===rdGen){weiter=true;lade(n+1)}},n===0?2500:1500);   /* nicht ewig auf ein langsames Bild warten */
    RD.lyr[k]=l;l.addTo(RD.map);
    if(n===0)setTimeout(altWeg,4000);
  };
  lade(0);radarLadeInfo();
}
const rdSchaetzRef=()=>Math.floor((Date.now()-10*6e4)/3e5)*3e5;
function radarSetzeZeiten(ref,ende){
  const z=[];for(let m=-60;m<=0;m+=15)z.push(ref+m*6e4);for(let m=30;ref+m*6e4<=ende;m+=30)z.push(ref+m*6e4);
  RD.ref=ref;RD.zeiten=z;RD.i=z.indexOf(ref);
  RD.el.querySelector('.wr-slider').max=z.length-1;
  RD.el.querySelector('.wr-zeit').textContent='Radar '+uhr(ref)+' Uhr';
}
function radarLaden(){
  if(!RD.map||!window.L)return;
  RD.capZeit=Date.now();
  /* sofort loslegen: gemerkter Radarstand oder geschätzte Zeit (DWD ist ca. 5–10 Min. hinterher) */
  const sofort=RP.ref&&Date.now()-RP.ref<20*6e4?RP.ref:rdSchaetzRef();
  if(!RD.lyr.length||sofort-RD.ref>=10*6e4){const warSpiel=!!RD.spiel;radarStop();radarSetzeZeiten(sofort,sofort+120*6e4);radarBilder();radarZeige(RD.i);if(warSpiel)radarPlay()}
  /* genaue Zeit vom DWD nachziehen – nur neu laden, wenn es ein deutlich neueres Radarbild gibt */
  holeRadarPunkt().then(radarZeiten).then(({ref,ende})=>{
    if(ref-RD.ref<10*6e4)return;
    const warSpiel=!!RD.spiel;radarStop();radarSetzeZeiten(ref,ende);radarBilder();radarZeige(RD.i);if(warSpiel)radarPlay();
  });
}
function radarStart(){
  const el=radarEl();
  if(RD.map){
    RD.map.invalidateSize();
    if(!RD.sichtbar){radarHeim();radarZeige(RD.zeiten.indexOf(RD.ref))}   /* beim Öffnen immer beim Hof und „aktuell“ starten */
    RD.sichtbar=true;
    if(Date.now()-RD.capZeit>5*6e4)radarLaden();
    return;
  }
  RD.sichtbar=true;
  if(RD.lade)return;RD.lade=true;
  const lib=typeof kartenLib==='function'?kartenLib():window.L?Promise.resolve():Promise.reject();
  lib.then(()=>{
    const box=el.querySelector('.wr-map');
    RD.map=L.map(box,{zoomControl:true,attributionControl:false,scrollWheelZoom:false,minZoom:6,maxZoom:18}).setView([LAT,LON],9);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,minZoom:6}).addTo(RD.map);
    L.circleMarker([LAT,LON],{radius:7,color:'#fff',weight:2.5,fillColor:'#c0392b',fillOpacity:1,interactive:false,pane:'markerPane'}).addTo(RD.map);
    RD.map.invalidateSize();
    radarLaden();
    setTimeout(()=>{RD.map.invalidateSize()},150);
  }).catch(()=>{el.querySelector('.wr-map').innerHTML='<div class="wempty">Karte konnte nicht geladen werden (kein Internet?).</div>'}).finally(()=>{RD.lade=false});
}
/* Seite ausgeben: Teil vor und nach dem Radar getrennt, damit die Karte beim Aktualisieren nicht neu aufgebaut wird */
const PLATZ='<div id="wRadarPlatz"></div>';
/* ── Admin: Testmessungen (z. B. vom Aufbau im Zimmer) löschen und Tageswerte neu rechnen ── */
let PUTZ_LOKAL=()=>{},PUTZ_LAEUFT=false,REGEN0_LOKAL=()=>{};
const zweistellig=n=>String(n).padStart(2,'0');
const lokalIso=d=>`${d.getFullYear()}-${zweistellig(d.getMonth()+1)}-${zweistellig(d.getDate())}T${zweistellig(d.getHours())}:${zweistellig(d.getMinutes())}`;
function putzVorschlag(){
  /* Vorschlag: kurz nach der letzten „Zimmer-Messung“ von heute (≥ 12 °C) */
  const h0=new Date();h0.setHours(0,0,0,0);
  const warm=MESS.filter(m=>m.ms>=h0.getTime()&&m.t!=null&&m.t>=12);
  const d=warm.length?new Date(warm[warm.length-1].ms+6e4):new Date();
  return lokalIso(d);
}
function putzHtml(){
  if(!ICH.admin)return '';
  return `<details class="wputz"><summary>Testmessungen löschen (nur Admin)</summary>
    <p>Löscht <b>alle Messungen vor</b> dem gewählten Zeitpunkt – z. B. die Tests im Zimmer – und berechnet die Tageswerte für diesen Tag neu. Ältere Tageswerte werden ebenfalls gelöscht.</p>
    <div class="wputz-zeile"><input type="datetime-local" id="wt_putz" value="${esc(putzVorschlag())}"><button type="button" class="btn" data-wputz>Löschen …</button></div>
    <p class="note" id="wt_putz_info">Im Temperatur-Diagramm siehst du, ab wann die Station draußen war.</p>
    <p><b>Nur Regen von heute auf 0</b> – z. B. wenn beim Montieren die Wippe gekippt ist. Temperatur und Wind bleiben.</p>
    <div class="wputz-zeile"><button type="button" class="btn" data-wregen0>Regen heute auf 0 …</button></div>
    <p class="note" id="wt_regen0_info">Erst etwa 5 Minuten nach dem letzten Kippen drücken – so lange sammelt der Zimmer-ESP32 noch.</p></details>`;
}
async function regenNull(){
  if(PUTZ_LAEUFT)return;
  const info=document.getElementById('wt_regen0_info'),sag=t=>{if(info)info.textContent=t};
  const db=S.db,h0=new Date();h0.setHours(0,0,0,0);const tag=lokalIso(h0).slice(0,10);
  try{
    PUTZ_LAEUFT=true;sag('Suche …');
    const docs=(await db.collection('wetter').where('zeit','>=',h0).get()).docs.filter(d=>+d.data().regen>0);
    const summe=Math.round(docs.reduce((a,d)=>a+(+d.data().regen||0),0)*10)/10;
    const tRef=db.collection('wetterTage').doc(tag),tDoc=await tRef.get();
    if(!docs.length&&!(tDoc.exists&&+tDoc.data().regen>0)){sag('Heute ist kein Regen gespeichert.');return}
    if(!confirm(`Regen von heute (${zahl(summe,1)} mm) auf 0 setzen?\n\nTemperatur und Wind bleiben erhalten.`)){sag('Abgebrochen.');return}
    sag('Setze zurück …');
    const refs=docs.map(d=>d.ref);
    for(let i=0;i<refs.length;i+=400){const b=db.batch();refs.slice(i,i+400).forEach(r=>b.update(r,{regen:0}));await b.commit()}
    if(tDoc.exists)await tRef.update({regen:0});
    REGEN0_LOKAL(docs.map(d=>d.id),tag);
    setTimeout(()=>{const i2=document.getElementById('wt_regen0_info');if(i2)i2.textContent=`Erledigt: Regen von heute steht wieder auf 0 mm.`},50);
  }catch(e){console.error(e);sag('Fehler: '+(e&&e.code==='permission-denied'?'keine Berechtigung.':(e&&e.message)||e))}
  finally{PUTZ_LAEUFT=false}
}
async function putzen(){
  if(PUTZ_LAEUFT)return;
  const inp=document.getElementById('wt_putz'),info=document.getElementById('wt_putz_info');
  if(!inp||!inp.value)return;
  const cut=new Date(inp.value);if(isNaN(cut))return;
  const db=S.db,tag=lokalIso(cut).slice(0,10);
  const sag=t=>{if(info)info.textContent=t};
  try{
    PUTZ_LAEUFT=true;sag('Zähle …');
    const alt=await db.collection('wetter').where('zeit','<',cut).get();
    const tageAlt=await db.collection('wetterTage').where(firebase.firestore.FieldPath.documentId(),'<',tag).get();
    const zeit=cut.toLocaleString('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    if(!alt.size&&!tageAlt.size){sag('Vor '+zeit+' Uhr gibt es keine Messungen.');return}
    if(!confirm(`${alt.size} Messung(en) vor ${zeit} Uhr${tageAlt.size?` und ${tageAlt.size} ältere Tageswerte`:''} endgültig löschen?\n\nDas lässt sich nicht rückgängig machen.`)){sag('Abgebrochen.');return}
    sag('Lösche …');
    const refs=[...alt.docs.map(d=>d.ref),...tageAlt.docs.map(d=>d.ref)];
    for(let i=0;i<refs.length;i+=400){const b=db.batch();refs.slice(i,i+400).forEach(r=>b.delete(r));await b.commit()}
    /* Tageswerte des Tages neu aus den verbliebenen Messungen */
    const tagEnde=new Date(cut);tagEnde.setHours(24,0,0,0);
    const rest=(await db.collection('wetter').where('zeit','>=',cut).where('zeit','<',tagEnde).get()).docs.map(d=>d.data());
    const tRef=db.collection('wetterTage').doc(tag);let neu=null;
    if(rest.length){
      const ts=rest.map(m=>m.t).filter(v=>v!=null&&!isNaN(v));
      neu={regen:Math.round(rest.reduce((a,m)=>a+(+m.regen||0),0)*10)/10,boeMax:Math.max(0,...rest.map(m=>+m.boe||0)),aktualisiert:firebase.firestore.FieldValue.serverTimestamp()};
      if(ts.length){neu.tMin=Math.min(...ts);neu.tMax=Math.max(...ts)}
      await tRef.set(neu);neu={...neu,aktualisiert:null};
    }else await tRef.delete();
    PUTZ_LOKAL(alt.docs.map(d=>d.id),[...tageAlt.docs.map(d=>[d.id,null]),[tag,neu]]);
    setTimeout(()=>{const i2=document.getElementById('wt_putz_info');if(i2)i2.textContent=`Erledigt: ${alt.size} Messung(en) gelöscht, Tageswerte für ${tag.split('-').reverse().join('.')} neu berechnet.`},50);
  }catch(e){console.error(e);sag('Fehler beim Löschen: '+(e&&e.code==='permission-denied'?'keine Berechtigung.':(e&&e.message)||e))}
  finally{PUTZ_LAEUFT=false}
}
let W_OBEN=null,W_UNTEN=null;
function zeige(h){
  /* Kopfzeile (Temperatur/Wind/Regen) mit aktualisieren – sonst bleibt dort nach dem Start ein „–“ stehen */
  try{WetterTally()}catch(_){}
  const [oben,unten]=h.includes(PLATZ)?h.split(PLATZ):[h,null];
  if(unten==null){R0.innerHTML=oben;W_OBEN=W_UNTEN=null;RD.sichtbar=false;radarStop();return}
  if(!W_OBEN||W_OBEN.parentNode!==R0||!RD.el||RD.el.parentNode!==R0){
    R0.innerHTML='';W_OBEN=document.createElement('div');W_UNTEN=document.createElement('div');W_OBEN.className=W_UNTEN.className='wteil';
    R0.append(W_OBEN,radarEl(),W_UNTEN);
  }
  W_OBEN.innerHTML=oben;W_UNTEN.innerHTML=unten;
  radarStart();
}

/* ── Diagramme: eine Messgröße pro Diagramm, Hover/Tippen zeigt den Wert ── */
const CH={};let chNr=0;
/* Breite einer Diagramm-Spalte in Pixeln – so bleibt die Schrift im SVG unverzerrt */
const spalteW=()=>{const cw=R0.clientWidth||640,cols=Math.max(1,Math.floor((cw+12)/292));return Math.round(Math.max(260,(cw-(cols-1)*12)/cols-22))};
function diagramm(pkte,opt){
  const id='wch'+(++chNr),W=spalteW(),H=opt.h||170,L=40,R=12,T=12,B=24;
  const xs0=opt.von,xs1=opt.bis,span=Math.max(1,xs1-xs0);
  const ys=pkte.flatMap(p=>opt.reihen.filter(r=>!r.nurTip).map(r=>p[r.f])).filter(v=>v!=null&&!isNaN(v));
  if(!ys.length)return `<div class="wempty">Noch keine Werte in diesem Zeitraum.</div>`;
  let y0=Math.min(...ys),y1=Math.max(...ys);
  if(opt.nullBasis)y0=0;
  if(y1-y0<(opt.minSpanne||2)){const m=(y0+y1)/2,h=(opt.minSpanne||2)/2;y0=opt.nullBasis?0:m-h;y1=opt.nullBasis?Math.max(y1,opt.minSpanne||2):m+h}
  const schritt=(()=>{const r=(y1-y0)/3,p=Math.pow(10,Math.floor(Math.log10(r))),n=r/p;return(n<=1?1:n<=2?2:n<=5?5:10)*p})();
  y0=Math.floor(y0/schritt)*schritt;y1=Math.ceil(y1/schritt)*schritt;
  const X=t=>L+(t-xs0)/span*(W-L-R),Y=v=>T+(1-(v-y0)/(y1-y0))*(H-T-B);
  let g='';
  for(let v=y0;v<=y1+1e-9;v+=schritt)g+=`<line class="gl" x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${L-6}" y="${Y(v)+4}" text-anchor="end">${zahl(v,schritt<1?1:0)}</text>`;
  const tick=opt.tickH*36e5,tzo=new Date(xs0).getTimezoneOffset()*6e4,start=Math.ceil((xs0-tzo)/tick)*tick+tzo;/* volle Ortszeit-Stunden */
  for(let t=start;t<=xs1;t+=tick){const d=new Date(t);const lab=opt.tickH>=24?d.toLocaleDateString('de-DE',{weekday:'short'}):String(d.getHours()).padStart(2,'0')+':00';g+=`<text class="ax" x="${X(t)}" y="${H-6}" text-anchor="middle">${lab}</text>`}
  let marks='';
  for(const r of opt.reihen){
    if(r.nurTip)continue;
    if(r.art==='balken'){
      const bw=Math.max(2,(W-L-R)*r.breiteMs/span-2);
      for(const p of pkte){const v=p[r.f];if(!v)continue;const x=X(p.ms)-bw/2,y=Y(v),h=Y(y0)-y;marks+=`<path class="${r.cls}" d="M${x},${Y(y0)}V${y+Math.min(4,h)}q0,-4 4,-4h${Math.max(0,bw-8)}q4,0 4,4V${Y(y0)}Z"/>`}
    }else{
      let d='',luecke=true,prev=null;
      for(const p of pkte){const v=p[r.f];if(v==null||isNaN(v)){luecke=true;continue}
        if(prev&&p.ms-prev>(opt.lueckeMs||20*6e4))luecke=true;
        d+=(luecke?'M':'L')+X(p.ms).toFixed(1)+','+Y(v).toFixed(1);luecke=false;prev=p.ms}
      marks+=`<path class="${r.cls}" d="${d}" fill="none"/>`;
    }
  }
  CH[id]={pkte,opt,X,Y,W,H,L,R};
  return `<div class="wchart" data-ch="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.titel)}">${g}${marks}<line class="xh" x1="0" x2="0" y1="${T}" y2="${H-B}" hidden/></svg><div class="wtip" hidden></div></div>`;
}
function zeigeTip(el,clientX){
  const c=CH[el.dataset.ch];if(!c||!c.pkte.length)return;
  const svg=el.querySelector('svg'),rc=svg.getBoundingClientRect();
  const vx=(clientX-rc.left)/rc.width*c.W;
  let best=null;for(const p of c.pkte){const dx=Math.abs(c.X(p.ms)-vx);if(!best||dx<best.dx)best={p,dx}}
  if(!best)return;
  const p=best.p,x=c.X(p.ms),xh=svg.querySelector('.xh');xh.removeAttribute('hidden');xh.setAttribute('x1',x);xh.setAttribute('x2',x);
  const tip=el.querySelector('.wtip');
  const zeit=c.opt.tipMitTag?new Date(p.ms).toLocaleString('de-DE',{weekday:'short',hour:'2-digit',minute:'2-digit'})+' Uhr':c.opt.tipTag?new Date(p.ms).toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit'}):(c.opt.tickH>=24?new Date(p.ms).toLocaleString('de-DE',{weekday:'short',hour:'2-digit',minute:'2-digit'}):uhr(p.ms)+' Uhr');
  tip.innerHTML=`<small>${esc(zeit)}</small>`+c.opt.reihen.map(r=>`<div>${esc(r.name||c.opt.titel)}: <b>${zahl(p[r.f],r.st??1)} ${esc(r.einheit||c.opt.einheit)}</b></div>`).join('');
  tip.hidden=false;const px=x/c.W*rc.width;tip.style.left=Math.min(Math.max(px-tip.offsetWidth/2,0),rc.width-tip.offsetWidth)+'px';
}
R0.addEventListener('pointermove',e=>{const el=e.target.closest('.wchart');if(el)zeigeTip(el,e.clientX)});
R0.addEventListener('pointerdown',e=>{const el=e.target.closest('.wchart');if(el)zeigeTip(el,e.clientX)});
R0.addEventListener('pointerleave',e=>{R0.querySelectorAll('.wtip').forEach(t=>t.hidden=true);R0.querySelectorAll('.xh').forEach(l=>l.setAttribute('hidden',''))},true);

/* Regen in Stunden- bzw. Tagesbalken zusammenfassen */
function regenBalken(von,bis,schrittMs){
  const out=[];for(let t=von;t<bis;t+=schrittMs){const s=summe(MESS.filter(m=>m.ms>=t&&m.ms<t+schrittMs),'regen');out.push({ms:t+schrittMs/2,regen:Math.round(s*10)/10})}return out;
}

/* ── Anzeige ── */
function kachel(titel,wert,einheit,unter,cls=''){return `<div class="wk ${cls}"><span class="label">${esc(titel)}</span><b>${wert}<small>${esc(einheit)}</small></b>${unter?`<small class="wu">${unter}</small>`:''}</div>`}
function render(){
  if(VIEW!=='wetter'){RD.sichtbar=false;radarStop();return}
  if(!darfWetter()){zeige('');return}
  R0.hidden=false;
  chNr=0;for(const k in CH)delete CH[k];
  const l=letzte(),jetzt=Date.now();
  let h=`<div class="sechead"><h2>Wetter am Hof</h2><span class="note wstand">${l?`Stand: ${uhr(l.ms)} Uhr${jetzt-l.ms>36e5*20?' ('+new Date(l.ms).toLocaleDateString('de-DE')+')':''}`:''}</span></div>`;
  if(FEHLER)h+=`<div class="wwarn">${esc(FEHLER)}</div>`;
  h+=regenHinweisHtml();
  if(!READY&&!FEHLER){zeige(h+`<div class="empty">Wetterdaten werden geladen…</div>`+PLATZ+prognoseHtml());return}
  if(!l){zeige(h+`<div class="empty">Noch keine Messwerte. Sobald die Wetterstation im Garten läuft, erscheinen hier Temperatur, Wind und Regen.</div>`+PLATZ+prognoseHtml());return}
  const alt=jetzt-l.ms;
  if(alt>20*6e4)h+=`<div class="wwarn"><b>Die Station meldet sich nicht.</b> Letzte Messung vor ${alt>36e5*2?zahl(alt/36e5,0)+' Stunden':Math.round(alt/6e4)+' Minuten'}. Strom und WLAN am Zimmer-ESP32 prüfen.</div>`;

  /* Aktuelle Werte */
  const tr=druckTrend(l),rh=regenHeute(),r1=summe(imZeitraum(l.ms-36e5,l.ms),'regen');
  const heute=iso(new Date()),tg=TAGE[heute]||{};
  h+=`<section class="wgrid">
    ${kachel('Temperatur',zahl(l.t,1),'°C',tg.tMin!=null?`heute ${zahl(tg.tMin,1)} bis ${zahl(tg.tMax,1)} °C`:'','wbig')}
    ${kachel('Luftfeuchte',zahl(l.rf,0),'%','')}
    ${kachel('Luftdruck',l.p==null?'–':Math.round(l.p),'hPa',tr?`${tr.pf} ${esc(tr.txt)} (3 Std.)`:'')}
    ${kachel('Wind',zahl(l.wind,0),'km/h',`<span class="wpfeil" style="transform:rotate(${(+l.ri||0)+180}deg)" aria-hidden="true">↑</span> aus ${richtung(l.ri)} · Böen ${zahl(l.boe,0)} km/h`)}
    ${kachel('Regen heute',zahl(rh,1),'mm',r1>0?`letzte Stunde ${zahl(r1,1)} mm`:'letzte Stunde trocken')}
  </section>`;

  /* Spritzwetter */
  const sp=spritz(l);
  if(sp&&alt<=20*6e4){
    const st=[['ok','Gute Bedingungen'],['warn','Mit Vorsicht'],['bad','Nicht spritzen']][sp.stufe];
    h+=`<section class="wspritz ${st[0]}"><div class="sechead"><h3>Spritzwetter</h3><span class="pill ${st[0]}">${st[0]==='ok'?'✓':st[0]==='warn'?'!':'✕'} ${st[1]}</span></div>
      <p>${sp.gruende.length?sp.gruende.map(esc).join(' · '):`Wind ${zahl((sp.wind||0)/3.6,1)} m/s, trocken, Temperatur und Luftfeuchte im grünen Bereich.`}</p>
      <p class="note">Richtwerte aus den Werten der letzten 15 Minuten. Gebrauchsanleitung und Abstandsauflagen des Mittels gehen immer vor.</p></section>`;
  }

  h+=PLATZ;
  h+=prognoseHtml();

  /* Diagramme */
  const dauer=BEREICH==='7'?7*864e5:864e5,von=jetzt-dauer,pk=imZeitraum(von,jetzt),tickH=BEREICH==='7'?24:6;
  h+=`<section><div class="sechead"><h3>Gemessen</h3><div class="seg" role="radiogroup" aria-label="Zeitraum"><button role="radio" data-wber="24" aria-checked="${BEREICH==='24'}" class="${BEREICH==='24'?'on':''}">24 Std.</button><button role="radio" data-wber="7" aria-checked="${BEREICH==='7'}" class="${BEREICH==='7'?'on':''}">7 Tage</button></div></div>
    <div class="wcharts">
    <figure><figcaption>Temperatur <small>°C</small></figcaption>${diagramm(pk,{titel:'Temperatur',einheit:'°C',von,bis:jetzt,tickH,reihen:[{f:'t',cls:'ln-t'}]})}</figure>
    <figure><figcaption>Regen <small>mm pro ${BEREICH==='7'?'Tag':'Stunde'}</small></figcaption>${(()=>{const rb=BEREICH==='7'?regenBalken(new Date(iso(new Date(von))+'T00:00').getTime(),jetzt,864e5):regenBalken(Math.floor(von/36e5)*36e5,jetzt,36e5);return rb.some(b=>b.regen>0)?diagramm(rb,{titel:'Regen',einheit:'mm',von,bis:jetzt,tickH,nullBasis:true,minSpanne:1,tipTag:BEREICH==='7',reihen:[{f:'regen',cls:'br-r',art:'balken',breiteMs:BEREICH==='7'?864e5:36e5}]}):`<div class="wempty">Kein Regen in diesem Zeitraum.</div>`})()}</figure>
    <figure><figcaption>Wind <small>km/h</small><span class="wleg"><i class="lg-w"></i>Mittel <i class="lg-b"></i>Böen</span></figcaption>${diagramm(pk,{titel:'Wind',einheit:'km/h',von,bis:jetzt,tickH,nullBasis:true,minSpanne:10,reihen:[{f:'boe',cls:'ln-b',name:'Böen',st:0},{f:'wind',cls:'ln-w',name:'Mittel',st:0}]})}</figure>
    </div></section>`;

  /* Regensummen */
  const r=(a,b)=>regenTage(a,b).s;
  const mon=heute.slice(0,8)+'01',jahr=heute.slice(0,5)+'01-01',sr=regenTage(SEIT,heute);
  h+=`<section><div class="sechead"><h3>Regenmengen</h3></div>
    <div class="wregen">
      ${kachel('Gestern',zahl(r(addDays(heute,-1),addDays(heute,-1)),1),'mm','')}
      ${kachel('7 Tage',zahl(r(addDays(heute,-6),heute),1),'mm','')}
      ${kachel('Dieser Monat',zahl(r(mon,heute),1),'mm','')}
      ${kachel('Dieses Jahr',zahl(r(jahr,heute),1),'mm','')}
      ${(()=>{const vj=+heute.slice(0,4)-1,x=regenTage(vj+'-01-01',vj+'-12-31');return kachel('Letztes Jahr ('+vj+')',x.n?zahl(x.s,1):'–','mm',x.n&&x.n<360?`aus ${x.n} Tagen mit Daten`:'')})()}
      <div class="wk wseit"><label class="label" for="wt_seit">Seit (z. B. Aussaat)</label><input type="date" id="wt_seit" value="${esc(SEIT)}" max="${heute}"><b>${zahl(sr.s,1)}<small>mm</small></b><small class="wu">${sr.n?`aus ${sr.n} Tagen mit Daten`:'noch keine Daten in diesem Zeitraum'}</small></div>
    </div></section>`;

  /* Letzte 14 Tage als Tabelle */
  const tage=[];for(let i=0;i<14;i++){const d=addDays(heute,-i);if(TAGE[d])tage.push([d,TAGE[d]])}
  const modell=d=>{const x=PROG&&PROG.tag.find(t=>t.d===d);return x&&d<heute?x.regen:null};const mitModell=tage.some(([d])=>modell(d)!=null);
  h+=`<section><div class="sechead"><h3>Letzte 14 Tage</h3></div>${tage.length?`<div class="wtab"><table><thead><tr><th>Tag</th><th>Regen</th>${mitModell?'<th>DWD</th>':''}<th>Tiefst</th><th>Höchst</th><th>Böe</th></tr></thead><tbody>${tage.map(([d,v])=>`<tr><td>${esc(datum(d))}</td><td>${zahl(v.regen,1)} mm</td>${mitModell?`<td class="wmod">${modell(d)==null?'–':zahl(modell(d),1)+' mm'}</td>`:''}<td>${zahl(v.tMin,1)} °C</td><td>${zahl(v.tMax,1)} °C</td><td>${zahl(v.boeMax,0)} km/h</td></tr>`).join('')}</tbody></table></div>`:`<div class="wempty">Noch keine Tageswerte.</div>`}</section>`;
  h+=putzHtml();
  h+=`<p class="note">Messung alle 5 Minuten von der Wetterstation im Garten. Schnee wird im Regenmesser erst beim Tauen gezählt.${mitModell?' Spalte „DWD“: Regenmenge, die das Wettermodell für den Standort berechnet hat – zum Vergleich mit der eigenen Messung.':''}</p>`;
  zeige(h);
}
R0.addEventListener('click',e=>{if(e.target.closest('[data-wputz]')){putzen();return}if(e.target.closest('[data-wregen0]')){regenNull();return}const s=e.target.closest('[data-sph]');if(s){SPH=SPH===+s.dataset.sph?-1:+s.dataset.sph;render();return}const b=e.target.closest('[data-wber]');if(!b)return;BEREICH=b.dataset.wber;lsSet('wt_ber',BEREICH);render()});
R0.addEventListener('change',e=>{if(e.target.id==='wt_seit'&&e.target.value){SEIT=e.target.value;lsSet('wt_seit',SEIT);render()}});
WetterRender=render;
let rsz=0;addEventListener('resize',()=>{clearTimeout(rsz);rsz=setTimeout(()=>{if(VIEW==='wetter')render()},200)});
WetterTally=function(){
  const t=document.getElementById('tally');if(!t||VIEW!=='wetter')return;
  const lb=document.getElementById('tallyLbl');if(lb)lb.hidden=true;
  const l=letzte();
  t.innerHTML=l?`<div><b>${zahl(l.t,1)} °C</b><span>Temperatur</span></div><div><b>${zahl(l.wind,0)}</b><span>Wind km/h</span></div><div><b>${zahl(regenHeute(),1)}</b><span>Regen mm</span></div>`:`<div><b>–</b><span>Wetter</span></div>`;
};
})();
