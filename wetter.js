/* Wetter – Modul der Maschinenpark-App: Werte der eigenen Wetterstation im Garten.
   Daten: Firestore „wetter“ (eine Messung alle 5 Minuten, geschrieben vom Zimmer-ESP32)
   und „wetterTage/{JJJJ-MM-TT}“ (Tageswerte: Regen, Tiefst-/Höchsttemperatur, stärkste Böe).
   Felder einer Messung: zeit, t (°C), rf (%), p (hPa), wind (km/h, Mittel), boe (km/h), ri (Grad), regen (mm im Zeitraum).
   Sichtbar nur mit dem Recht „Wetter“ (Admins immer); der gemeinsame Hof-Login sieht es nicht.
   Neue Nutzer haben es zunächst aus – freischalten unter „Benutzer & Rechte“. */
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
let SEIT=lsGet('wt_seit')||(new Date().getFullYear()+'-01-01');
let BEREICH=lsGet('wt_ber')==='7'?'7':'24';

const ms=x=>x&&x.zeit&&x.zeit.toMillis?x.zeit.toMillis():(x&&x.zeit instanceof Date?x.zeit.getTime():0);
const holeDoc=d=>{const x=d.data();return{...x,ms:ms(x)}};

WetterStart=()=>{
  if(!darfWetter()||!S.db)return()=>{};
  const db=S.db,un=[];
  MESS=[];LETZT=null;TAGE={};READY=false;FEHLER='';
  const fail=e=>{FEHLER=e&&e.code==='permission-denied'?'Kein Zugriff auf die Wetterdaten – die Firestore-Regeln für „wetter“ fehlen noch.':'Wetterdaten konnten nicht geladen werden.';READY=true;render()};
  /* Messungen der letzten 7 Tage (288 pro Tag) – reicht für beide Diagramm-Zeiträume */
  const ab=new Date(Date.now()-7*864e5);
  un.push(db.collection('wetter').where('zeit','>=',ab).orderBy('zeit').onSnapshot(s=>{MESS=s.docs.map(holeDoc);READY=true;FEHLER='';render()},fail));
  /* Letzte Messung auch dann, wenn die Station länger nichts geschickt hat */
  un.push(db.collection('wetter').orderBy('zeit','desc').limit(1).onSnapshot(s=>{LETZT=s.empty?null:holeDoc(s.docs[0]);render()},()=>{}));
  /* Tageswerte seit Anfang des Vorjahres – für Regensummen */
  const von=(new Date().getFullYear()-1)+'-01-01';
  un.push(db.collection('wetterTage').where(firebase.firestore.FieldPath.documentId(),'>=',von).onSnapshot(s=>{TAGE={};s.docs.forEach(d=>TAGE[d.id]=d.data());render()},()=>{}));
  const tick=setInterval(()=>{if(VIEW==='wetter')render()},60000);
  return()=>{un.forEach(f=>{try{f()}catch(_){}});clearInterval(tick);MESS=[];LETZT=null;TAGE={};READY=false};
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

/* ── Diagramme: eine Messgröße pro Diagramm, Hover/Tippen zeigt den Wert ── */
const CH={};let chNr=0;
/* Breite einer Diagramm-Spalte in Pixeln – so bleibt die Schrift im SVG unverzerrt */
const spalteW=()=>{const cw=R0.clientWidth||640,cols=Math.max(1,Math.floor((cw+12)/292));return Math.round(Math.max(260,(cw-(cols-1)*12)/cols-22))};
function diagramm(pkte,opt){
  const id='wch'+(++chNr),W=spalteW(),H=opt.h||170,L=40,R=12,T=12,B=24;
  const xs0=opt.von,xs1=opt.bis,span=Math.max(1,xs1-xs0);
  const ys=pkte.flatMap(p=>opt.reihen.map(r=>p[r.f])).filter(v=>v!=null&&!isNaN(v));
  if(!ys.length)return `<div class="wempty">Noch keine Werte in diesem Zeitraum.</div>`;
  let y0=Math.min(...ys),y1=Math.max(...ys);
  if(opt.nullBasis)y0=0;
  if(y1-y0<(opt.minSpanne||2)){const m=(y0+y1)/2,h=(opt.minSpanne||2)/2;y0=opt.nullBasis?0:m-h;y1=opt.nullBasis?Math.max(y1,opt.minSpanne||2):m+h}
  const schritt=(()=>{const r=(y1-y0)/3,p=Math.pow(10,Math.floor(Math.log10(r))),n=r/p;return(n<=1?1:n<=2?2:n<=5?5:10)*p})();
  y0=Math.floor(y0/schritt)*schritt;y1=Math.ceil(y1/schritt)*schritt;
  const X=t=>L+(t-xs0)/span*(W-L-R),Y=v=>T+(1-(v-y0)/(y1-y0))*(H-T-B);
  let g='';
  for(let v=y0;v<=y1+1e-9;v+=schritt)g+=`<line class="gl" x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${L-6}" y="${Y(v)+4}" text-anchor="end">${zahl(v,schritt<1?1:0)}</text>`;
  const tick=opt.tickH*36e5,start=Math.ceil(xs0/tick)*tick;
  for(let t=start;t<=xs1;t+=tick){const d=new Date(t);const lab=opt.tickH>=24?d.toLocaleDateString('de-DE',{weekday:'short'}):String(d.getHours()).padStart(2,'0')+':00';g+=`<text class="ax" x="${X(t)}" y="${H-6}" text-anchor="middle">${lab}</text>`}
  let marks='';
  for(const r of opt.reihen){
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
  const zeit=c.opt.tipTag?new Date(p.ms).toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit'}):(c.opt.tickH>=24?new Date(p.ms).toLocaleString('de-DE',{weekday:'short',hour:'2-digit',minute:'2-digit'}):uhr(p.ms)+' Uhr');
  tip.innerHTML=`<small>${esc(zeit)}</small>`+c.opt.reihen.map(r=>`<div>${esc(r.name||c.opt.titel)}: <b>${zahl(p[r.f],r.st??1)} ${esc(c.opt.einheit)}</b></div>`).join('');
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
  if(VIEW!=='wetter'){return}
  if(!darfWetter()){R0.innerHTML='';return}
  R0.hidden=false;
  chNr=0;for(const k in CH)delete CH[k];
  const l=letzte(),jetzt=Date.now();
  let h=`<div class="sechead"><h2>Wetter am Hof</h2><span class="note wstand">${l?`Stand: ${uhr(l.ms)} Uhr${jetzt-l.ms>36e5*20?' ('+new Date(l.ms).toLocaleDateString('de-DE')+')':''}`:''}</span></div>`;
  if(FEHLER)h+=`<div class="wwarn">${esc(FEHLER)}</div>`;
  if(!READY&&!FEHLER){R0.innerHTML=h+`<div class="empty">Wetterdaten werden geladen…</div>`;return}
  if(!l){R0.innerHTML=h+`<div class="empty">Noch keine Messwerte. Sobald die Wetterstation im Garten läuft, erscheinen hier Temperatur, Wind und Regen.</div>`;return}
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

  /* Diagramme */
  const dauer=BEREICH==='7'?7*864e5:864e5,von=jetzt-dauer,pk=imZeitraum(von,jetzt),tickH=BEREICH==='7'?24:6;
  h+=`<section><div class="sechead"><h3>Verlauf</h3><div class="seg" role="radiogroup" aria-label="Zeitraum"><button role="radio" data-wber="24" aria-checked="${BEREICH==='24'}" class="${BEREICH==='24'?'on':''}">24 Std.</button><button role="radio" data-wber="7" aria-checked="${BEREICH==='7'}" class="${BEREICH==='7'?'on':''}">7 Tage</button></div></div>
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
      <div class="wk wseit"><label class="label" for="wt_seit">Seit (z. B. Aussaat)</label><input type="date" id="wt_seit" value="${esc(SEIT)}" max="${heute}"><b>${zahl(sr.s,1)}<small>mm</small></b><small class="wu">${sr.n?`aus ${sr.n} Tagen mit Daten`:'noch keine Daten in diesem Zeitraum'}</small></div>
    </div></section>`;

  /* Letzte 14 Tage als Tabelle */
  const tage=[];for(let i=0;i<14;i++){const d=addDays(heute,-i);if(TAGE[d])tage.push([d,TAGE[d]])}
  h+=`<section><div class="sechead"><h3>Letzte 14 Tage</h3></div>${tage.length?`<div class="wtab"><table><thead><tr><th>Tag</th><th>Regen</th><th>Tiefst</th><th>Höchst</th><th>Böe</th></tr></thead><tbody>${tage.map(([d,v])=>`<tr><td>${esc(datum(d))}</td><td>${zahl(v.regen,1)} mm</td><td>${zahl(v.tMin,1)} °C</td><td>${zahl(v.tMax,1)} °C</td><td>${zahl(v.boeMax,0)} km/h</td></tr>`).join('')}</tbody></table></div>`:`<div class="wempty">Noch keine Tageswerte.</div>`}</section>`;
  h+=`<p class="note">Messung alle 5 Minuten von der Wetterstation im Garten. Schnee wird im Regenmesser erst beim Tauen gezählt.</p>`;
  R0.innerHTML=h;
}
R0.addEventListener('click',e=>{const b=e.target.closest('[data-wber]');if(!b)return;BEREICH=b.dataset.wber;lsSet('wt_ber',BEREICH);render()});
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
