/* Schlagkartei: Pflanzenschutz-Dokumentation, Düngung (DBE nach DüV) und BVL-Mittelliste.
   Sichtbar nur mit dem Recht „Schlagkartei“ (Admins immer); der gemeinsame Hof-Login sieht sie nicht.
   Daten: Firestore kartei/daten (+ Unter-Sammlungen), Schläge kommen aus den Feldern der Karte. */
const darfKartei=w=>{if(ICH.hof)return false;if(ICH.admin)return true;const r=(ICH.rechte||{}).kartei||"aus";return w?r==="schreiben":r!=="aus"};
/* KCFG: Einstellungen je Betrieb, von der einbindenden Seite in window.KARTEI_CFG gesetzt.
   eigen:true = eigenständige Schlagkartei, sonst Bereich in einer größeren Hof-App. */
const KCFG=Object.assign({eigen:false,pfad:'',datei:()=>'betrieb',status:'Gespeichert',anwenderFest:'',anwender:[],maschinen:[]},window.KARTEI_CFG||{});
const KAPP=window.KARTEI_APP||{gmap:el=>googleLib().then(()=>kGoogle(el),()=>kartenLib().then(()=>kLeaflet(el))),db:()=>S.db,felderOk:()=>darfFelder(false),ha:p=>flaecheHa(p),nutz:f=>nutzung(f),view:()=>VIEW,feldKat:m=>['Traktor','Bodenbearbeitung','Sätechnik','Düngung','Pflanzenschutz','Heu- & Futtergeräte'].includes(katOf(m)),oldt:()=>{try{return S.m.filter(m=>m.name&&(istOldtimer(m)||!KAPP.feldKat(m))).map(m=>String(m.name).trim())}catch(e){return []}},masch:()=>{try{return S.m.filter(m=>!m.abgemeldet&&m.name&&!istOldtimer(m)&&KAPP.feldKat(m)).map(m=>({name:String(m.name).trim(),kat:katOf(m)})).sort((a,b)=>(/traktor|schlepper/i.test(b.kat)-/traktor|schlepper/i.test(a.kat))||a.kat.localeCompare(b.kat,'de')||a.name.localeCompare(b.name,'de'))}catch(e){return []}}};
let KarteiStart=()=>()=>{},KarteiRender=()=>{},KarteiTally=()=>{};
(()=>{
const R0=document.getElementById('vKartei');
const $=s=>R0.querySelector(s);
const ROOT_ON=(ev,fn)=>R0.addEventListener(ev,fn);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-3);
const iso=d=>new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const TODAY=iso(new Date());
const addDays=(s,n)=>{const d=new Date(s+'T12:00');d.setDate(d.getDate()+n);return iso(d)};
const diff=(a,b)=>Math.round((new Date(b+'T12:00')-new Date(a+'T12:00'))/864e5);
const fmt=s=>s?new Date(s+'T12:00').toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'}):'–';
const fmtS=s=>s?new Date(s+'T12:00').toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'}):'–';
const num=n=>n==null||n===''?'–':Number(n).toLocaleString('de-DE',{maximumFractionDigits:3});
const pn=v=>{if(v===''||v==null)return null;const n=parseFloat(String(v).replace(',','.'));return isNaN(n)?null:n};
/* Erntejahr wie in MyFarm24: Maßnahmen ab August gehören zur nächsten Ernte (Ernte selbst zur laufenden) */
const ejVon=(d,art)=>{if(!d)return '';const y=+d.slice(0,4),mo=+d.slice(5,7);return String(art!=='Ernte'&&mo>=8?y+1:y)};
const ejOf=m=>String(m.ej||ejVon(m.datum,m.art));
const EJ0=ejVon(new Date().toISOString().slice(0,10),'');
const ARTEN={PSM:'Pflanzenschutz',Duengung:'Düngung',Aussaat:'Aussaat',Boden:'Bodenbearbeitung',Ernte:'Ernte',Sonst:'Sonstiges'};
const EPPO=[['TRZAW','Winterweichweizen'],['HORVW','Wintergerste'],['BRSNW','Winterraps'],['SECCW','Winterroggen'],['ZEAMX','Mais'],['BEAVA','Zuckerrübe'],['AVESA','Hafer'],['SOLTU','Kartoffel'],['BRSOL','Kohl'],['VICFM','Ackerbohne'],['TTLWI','Wintertriticale'],['HORVS','Sommergerste'],['TRZAS','Sommerweichweizen'],['TRZSP','Dinkel'],['PIBSA','Futtererbse'],['GLXMA','Sojabohne'],['HELAN','Sonnenblume'],['BEAVC','Futterrübe']];
/* EPPO-Code aus dem Kulturnamen ableiten, wenn keiner eingetragen ist */
const EPPOK=[[/ackerbohne/i,'VICFM'],[/wintertriticale|^triticale/i,'TTLWI'],[/winter(weich)?weizen/i,'TRZAW'],[/wintergerste/i,'HORVW'],[/winterraps/i,'BRSNW'],[/winterroggen/i,'SECCW'],[/mais/i,'ZEAMX'],[/zuckerrübe/i,'BEAVA'],[/hafer/i,'AVESA'],[/kartoffel/i,'SOLTU'],[/sommergerste|braugerste/i,'HORVS'],[/sommer(weich)?weizen/i,'TRZAS'],[/dinkel/i,'TRZSP'],[/futtererbse/i,'PIBSA'],[/soja/i,'GLXMA'],[/sonnenblume/i,'HELAN'],[/futterrübe|runkel/i,'BEAVC']];
const eppoOf=k=>{k=k||'';const x=EPPOK.find(([r])=>r.test(k));return x?x[1]:''};
const CROPC={VICFM:'#5f8f4e',TTLWI:'#cbd7a0',TRZAW:'#e3b457',HORVW:'#d2c27a',BRSNW:'#f0d23a',SECCW:'#c4a66a',ZEAMX:'#b5d16a',BEAVA:'#9fc9a0',AVESA:'#dccf9a',SOLTU:'#c9b38a',BRSOL:'#8fc39a',HORVS:'#ddd08f',TRZAS:'#e8c374',TRZSP:'#d9a860',PIBSA:'#8fb573',GLXMA:'#a9bd5a',HELAN:'#f2b632',BEAVC:'#b3d1a8'};


/* ===== Daten: Firestore ===== */
const EIGEN=KCFG.eigen,KART=KCFG.pfad+'kartei',BASE=KART+'/daten',COLS=['mittel','massnahmen','duenger','dbe'],ATTRK=['kultur','eppo','sorte','flik','rot','gelb','ff'];
let S={betrieb:{name:'',land:'',duengung:true},anwender:[...KCFG.anwender],maschinen:[...KCFG.maschinen],he:{zusatz:false},bvl:{stand:'',list:[]},schlaege:[],mittel:[],massnahmen:[],duenger:[],dbe:[]};
let FELDER=[],ATTR={},LAST={mittel:{},massnahmen:{},duenger:{},dbe:{},schlaege:{},set:'',bvl:''},BVLFILE=null,BVLMAN=null,syncState='lädt',seeded=false,READY=false,begruesst=false;
let AI=null,DICT=null,listening=false;
const DL={save:async({filename,data})=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:/\.json$/.test(filename)?'application/json':'text/csv;charset=utf-8'}));a.download=filename;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}};
const db=()=>KAPP.db(),dref=p=>db().doc(p);
const clean=o=>JSON.parse(JSON.stringify(o));
const OWNK=['own','name','ha','nr','punkte'];
const attrOf=s=>{const a={};(s.own?OWNK.concat(ATTRK):ATTRK).forEach(k=>{const v=s[k];if(v!==undefined&&v!==null&&v!==''&&v!==false&&!(k==='ff'&&!Object.keys(v||{}).length))a[k]=v});return a};
const setOf=()=>({anwender:S.anwender,maschinen:S.maschinen,he:S.he,...(EIGEN?{betrieb:S.betrieb}:{})});
const mitDueng=()=>!EIGEN||S.betrieb.duengung!==false;
const inHessen=()=>!EIGEN||S.betrieb.land==='Hessen';
function mitte(p){let a=0,b=0;p.forEach(q=>{a+=+q.lat;b+=+q.lng});return {lat:+(a/p.length).toFixed(5),lng:+(b/p.length).toFixed(5)}}
function buildSchlaege(){
  /* Eigene Schläge (z. B. aus MyFarm24 übernommen) haben Vorrang vor den Feldern der Karte */
  const own=Object.entries(ATTR).filter(([,a])=>a.own);
  if(EIGEN)LAST.schlaege={};
  if(own.length||EIGEN){S.schlaege=own.map(([id,a])=>{const p=Array.isArray(a.punkte)?a.punkte:[],c=p.length>=3?mitte(p):{lat:null,lng:null};
    const s={id,own:true,nr:a.nr||'',name:a.name||'Schlag',ha:+a.ha||0,punkte:p,nutz:/grünland|wiese/i.test(a.kultur||'')?'gruen':/stillleg/i.test(a.kultur||'')?'still':'acker',flik:a.flik||'',lat:c.lat,lng:c.lng,kultur:a.kultur||'',eppo:a.eppo||eppoOf(a.kultur),sorte:a.sorte||'',rot:!!a.rot,gelb:!!a.gelb,ff:a.ff&&typeof a.ff==='object'?a.ff:{},geo:p.length>=3?[p.map(q=>[+q.lng,+q.lat])]:null};
    LAST.schlaege[id]=JSON.stringify(attrOf(s));return s});return}
  S.schlaege=FELDER.filter(f=>Array.isArray(f.punkte)&&f.punkte.length>=3).map(f=>{const a=ATTR[f.id]||{},n=KAPP.nutz(f),c=mitte(f.punkte);
    const def=n==='gruen'?'Grünland':n==='still'?'Stilllegung':n==='baeume'?'Weihnachtsbäume':n==='wald'?'Wald':'';
    const s={id:f.id,name:f.name||'Feld',ha:Math.round(KAPP.ha(f.punkte)*100)/100,nutz:n,flik:a.flik||'',lat:c.lat,lng:c.lng,kultur:a.kultur||f.kultur||def,eppo:a.eppo||eppoOf(a.kultur||f.kultur),sorte:a.sorte||'',rot:!!a.rot,gelb:!!a.gelb,ff:a.ff&&typeof a.ff==='object'?a.ff:{},geo:[f.punkte.map(q=>[+q.lng,+q.lat])]};
    LAST.schlaege[s.id]=JSON.stringify(attrOf(s));return s});
}
function pickBvl(){
  S.bvl=BVLFILE&&(!BVLMAN||String(BVLFILE.stand||'')>=String(BVLMAN.stand||''))?BVLFILE:BVLMAN?{...BVLMAN,quelle:'manuell'}:{stand:'',list:[]};
  LAST.bvl=JSON.stringify(S.bvl);
}
function seed(s){if(seeded||s.metadata.fromCache||!darfKartei(true))return;seeded=true;if(!S.duenger.length){S.duenger=clean(DUENGER0);if(EIGEN)S.duenger[0].name='Schweinegülle';save('')}}
KarteiStart=()=>{
  if(!darfKartei())return ()=>{};
  const un=[],sig={};
  const fail=e=>{syncState=e&&e.code==='permission-denied'?'kein Zugriff – Firestore-Regeln prüfen':'offline';renderStatus()};
  const sub=(q,k,fn)=>un.push(q.onSnapshot(s=>{fn(s);const j=k==='f'?JSON.stringify(FELDER):k==='a'?JSON.stringify(ATTR):k==='set'?LAST.set:k==='bvl'?LAST.bvl:JSON.stringify(S[k]);if(sig[k]===j)return;sig[k]=j;READY=true;if(syncState==='lädt')syncState='ok';render()},fail));
  if(KAPP.felderOk())sub(db().collection('felder'),'f',s=>{FELDER=s.docs.map(d=>({id:d.id,...d.data()}));buildSchlaege()});
  sub(db().collection(BASE+'/schlaege'),'a',s=>{ATTR={};s.docs.forEach(d=>ATTR[d.id]=d.data());buildSchlaege()});
  COLS.forEach(c=>sub(db().collection(BASE+'/'+c),c,s=>{S[c]=s.docs.map(d=>({...d.data(),id:d.id}));LAST[c]={};S[c].forEach(x=>LAST[c][x.id]=JSON.stringify(clean(x)));if(c==='duenger')seed(s);if(c==='massnahmen')fixAnw()}));
  sub(dref(BASE),'set',d=>{const v=d.exists?d.data():{};if(Array.isArray(v.anwender))S.anwender=v.anwender;if(Array.isArray(v.maschinen))S.maschinen=v.maschinen;S.he=v.he||{zusatz:false};if(EIGEN){S.betrieb={name:'',land:'',duengung:true,...(v.betrieb||{})};if(!begruesst&&!d.metadata.fromCache){begruesst=true;if(!S.betrieb.name&&view==='start')view='betrieb'}if(KCFG.betriebNeu)KCFG.betriebNeu(S.betrieb)}LAST.set=JSON.stringify(setOf())});
  sub(dref(KART+'/bvl'),'bvl',d=>{BVLMAN=d.exists?d.data():null;pickBvl()});
  fetch('bvl/details.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{if(j&&j.det){BVLDET=j.det;BVLTXT=j.txt||{};BVLDETSTAND=j.stand||j.abgerufen||'';if(READY)render()}}).catch(()=>{});
  fetch('bvl/mittel.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{if(j&&Array.isArray(j.list)&&j.list.length){BVLFILE={stand:j.stand||j.abgerufen||'',abgerufen:j.abgerufen||'',list:j.list,quelle:'auto'};pickBvl();render()}}).catch(()=>{});
  return ()=>{un.forEach(f=>f());READY=false;seeded=false};
};
/* Fester Anwender (falls eingestellt): fehlende Einträge einmalig ergänzen */
function fixAnw(){const A=KCFG.anwenderFest;if(!A||!darfKartei(true))return;let n=0;S.massnahmen.forEach(m=>{if(!(m.anwender||'').trim()){m.anwender=A;n++}});
  if(S.anwender[0]!==A){S.anwender=[A,...S.anwender.filter(a=>a!==A)]}
  if(n)setTimeout(()=>save(`Anwender bei ${n} Einträgen ergänzt`),0)}
function save(msg,undo){
  if(!darfKartei(true)){toast('Du darfst die Kartei nur ansehen.');return}
  const ops=[];
  COLS.forEach(c=>{const ids=new Set();S[c].forEach(x=>{ids.add(x.id);const j=JSON.stringify(clean(x));if(LAST[c][x.id]!==j){ops.push(['set',BASE+'/'+c+'/'+x.id,clean(x)]);LAST[c][x.id]=j}});Object.keys(LAST[c]).forEach(id=>{if(!ids.has(id)){ops.push(['del',BASE+'/'+c+'/'+id]);delete LAST[c][id]}})});
  S.schlaege.forEach(s=>{const a=attrOf(s),j=JSON.stringify(a);if(LAST.schlaege[s.id]!==j){ops.push(['set',BASE+'/schlaege/'+s.id,a]);LAST.schlaege[s.id]=j}});
  if(EIGEN)Object.keys(LAST.schlaege).forEach(id=>{if(!schlag(id)){ops.push(['del',BASE+'/schlaege/'+id]);delete LAST.schlaege[id]}});
  const st=JSON.stringify(setOf());if(LAST.set&&st!==LAST.set){ /* erst schreiben, wenn der gespeicherte Stand geladen ist */ops.push(['merge',BASE,clean(setOf())]);LAST.set=st}
  if(S.bvl&&S.bvl.quelle==='manuell'){const j=JSON.stringify(S.bvl);if(j!==LAST.bvl){ops.push(['set',KART+'/bvl',clean({stand:S.bvl.stand,list:S.bvl.list})]);LAST.bvl=j}}
  render();if(msg)toast(msg,undo);
  commit(ops);
}
async function commit(ops){
  for(let i=0;i<ops.length;i+=400){const b=db().batch();
    ops.slice(i,i+400).forEach(([t,p,d])=>t==='del'?b.delete(dref(p)):t==='merge'?b.set(dref(p),d,{merge:true}):b.set(dref(p),d));
    syncState='speichert';renderStatus();
    try{await b.commit();syncState='ok'}catch(e){syncState='fehler';toast('Speichern fehlgeschlagen'+(e&&e.code==='permission-denied'?' – keine Berechtigung':''))}}
  renderStatus();
}
const statusTxt=()=>({ok:KCFG.status,speichert:'Speichert …',fehler:'Letzte Änderung nicht gespeichert',offline:'Offline – wird gespeichert, sobald wieder Netz da ist','lädt':'Lädt …'})[syncState]||syncState;
function renderStatus(){const el=$('.ksync');if(el)el.textContent=statusTxt()}
const TO=document.createElement('div');TO.id='ktoast';TO.setAttribute('role','status');document.body.appendChild(TO);
let toastT,TOAST_UNDO=null;
function toast(msg,undo){if(!msg){TO.style.display='none';return}TO.innerHTML='<span>'+esc(msg)+'</span>'+(undo?'<button type="button">Rückgängig</button>':'');TO.style.display='flex';TOAST_UNDO=undo||null;clearTimeout(toastT);toastT=setTimeout(()=>{TO.style.display='none';TOAST_UNDO=null},6000)}
TO.addEventListener('click',e=>{if(!e.target.closest('button'))return;const u=TOAST_UNDO;toast('');if(u)u()});

const schlag=id=>S.schlaege.find(s=>s.id===id);
const mittel=id=>S.mittel.find(m=>m.id===id);
/* Pflichten je Mittel aus der BVL-Datenbank (bvl/details.json, monatlich): t=NB6621, m=NB6623, w=Wartezeit je EPPO, b=BBCH je EPPO */
let BVLDET={},BVLDETSTAND='';
const detOf=mi=>mi&&mi.znr?BVLDET[String(mi.znr).replace(/[^0-9A-Za-z]/g,'').toUpperCase()]||null:null;
const eppoM=m=>{const s=schlag(m.schlagId);return m.eppo||eppoOf(m.kultur)||(s&&s.eppo)||''};
/* BVL nennt Kulturen teils als Gruppe (z. B. TRZSS = Weizen): erst genauer Code, dann Gruppe */
const EGRP={TRZAW:['TRZAX','TRZSS'],TRZAS:['TRZAX','TRZSS'],HORVW:['HORVX'],HORVS:['HORVX'],BRSNW:['BRSNN'],BRSNS:['BRSNN'],TTLWI:['TTLSS'],SECCW:['SECCE'],AVESA:['AVESS'],VICFM:['VICFX']};
const KGRP={TRZAX:'Weichweizen',TRZSS:'Weizen',HORVX:'Gerste',BRSNN:'Raps',TTLSS:'Triticale',SECCE:'Roggen',AVESS:'Hafer',VICFX:'Ackerbohne'};
const byEp=(o,ep)=>{if(!o||!ep)return null;for(const k of [ep,...(EGRP[ep]||[])])if(o[k]!=null)return o[k];return null};
const wzOf=(mi,ep)=>{if(pn(mi.wz)>0)return pn(mi.wz);const d=detOf(mi);return (d&&byEp(d.w,ep))||0};
const bbchOf=(mi,ep)=>{const d=detOf(mi);return d&&byEp(d.b,ep)||null};
/* Abstandsauflagen: NW = Gewässer, NT = Saumbiotope/Nachbarflächen; Einträge [Code, Abstand m, {Abdriftklasse%:Abstand}, [EPPO]|null, Technik] */
let BVLTXT={};
const abstOf=(mi,ep)=>{const d=detOf(mi);if(!d||!d.a)return [];const ok=ep?[ep,...(EGRP[ep]||[])]:null;
  const L=d.a.filter(a=>!a[3]||!ok||a[3].some(k=>ok.includes(k)));const seen=new Set();return L.filter(a=>{const k=a[0]+'|'+a[1]+'|'+JSON.stringify(a[2]);if(seen.has(k))return false;seen.add(k);return true})};
const abstTxt=a=>{const art=/^NW/.test(a[0])?'Gewässer':'Saum/Nachbarfläche';const r=a[2]&&Object.entries(a[2]).filter(([k])=>k!=='x').sort((x,y)=>x[0]-y[0]).map(([k,v])=>`${k} %: ${num(v)} m`).join(' · ');
  return `<b>${a[0]}</b> ${art}${a[1]!=null?': <b>'+num(a[1])+' m</b>':''}${r?' <span class="note">(abdriftmindernd '+r+')</span>':''}${BVLTXT[a[0]]?'<br><span class="note">'+esc(BVLTXT[a[0]])+'</span>':''}`};
const abstBox=(mis,ep)=>{const R=mis.map(mi=>[mi,abstOf(mi,ep)]).filter(x=>x[1].length);if(!R.length)return '';
  const cnt=R.reduce((t,x)=>t+x[1].length,0);return `<details class="abst"${ABSTOPEN?' open':''}><summary><strong>Abstandsauflagen</strong> <span class="note">(${cnt})</span></summary>${R.map(([mi,L])=>`<div><span class="note">${esc(mi.name)}</span><ul>${L.sort((a,b)=>a[0].localeCompare(b[0])).map(a=>`<li>${abstTxt(a)}</li>`).join('')}</ul></div>`).join('')}<p class="note">Quelle: BVL-Zulassung${BVLDETSTAND?' (Stand '+esc(BVLDETSTAND)+')':''}. Maßgeblich ist die Gebrauchsanleitung.</p></details>`};
let ABSTOPEN=false;document.addEventListener('toggle',e=>{if(e.target.matches&&e.target.matches('#vKartei details.abst'))ABSTOPEN=e.target.open;if(e.target.matches&&e.target.matches('#vKartei details.mgr')&&F&&F.multi){const k=e.target.dataset.k;F.mopen=(F.mopen||[]).filter(x=>x!==k);if(e.target.open)F.mopen.push(k)}},true);
/* Bienenschutz aus den NB66…-Auflagen: B1 NB661/NB6611, B2 NB6621, B3 NB663, B4 NB6641 */
const BIENE={1:['B1','bienengefährlich – nicht auf blühende oder von Bienen beflogene Pflanzen, auch nicht auf blühende Unkräuter','#c62828'],2:['B2','nur nach Ende des täglichen Bienenfluges bis 23 Uhr','#e07b00'],3:['B3','Bienen durch die zugelassene Anwendung nicht gefährdet','#2e7d32'],4:['B4','nicht bienengefährlich','#2e7d32'],0:['–','keine Bienenschutz-Auflage in der Zulassung, also nicht als bienengefährlich eingestuft','#8a8f86']};
const bieneOf=mi=>{const d=detOf(mi);if(!d)return null;if(!d.bi)return {k:0,codes:[],mix:[]};const c=d.bi;const k=c.some(x=>x==='NB661'||x==='NB6611')?1:c.includes('NB6621')?2:c.includes('NB663')?3:c.includes('NB6641')?4:null;return {k,codes:c,mix:c.filter(x=>/^NB66(12|23|44)$/.test(x))}};
const bieneBadge=b=>b&&b.k!=null?`<span class="bee" style="background:${BIENE[b.k][2]}" title="${esc(BIENE[b.k][1])}">🐝 ${BIENE[b.k][0]}</span>`:'';
function bieneBox(mis){const R=mis.map(mi=>[mi,bieneOf(mi)]).filter(x=>x[1]);if(!R.length)return '';
  let ges=Math.min(...R.map(x=>x[1].k||9));if(ges===9&&R.every(x=>x[1].k===0))ges=0;const mixNote=[];
  if(mis.length>1){if(R.some(x=>x[1].codes.includes('NB6623'))&&R.some(x=>x[1].codes.includes('NB6644'))){ges=Math.min(ges,2);mixNote.push('Mischung mit einem Fungizid mit NB6644: zählt als B2 (NB6623)')}
    else if(R.some(x=>x[1].codes.includes('NB6623')))mixNote.push('Ein Mittel hat NB6623: in Mischung mit bestimmten Fungiziden (Ergosterol-Biosynthese-Hemmer) gilt B2 – Gebrauchsanleitung prüfen');
    if(R.some(x=>x[1].codes.includes('NB6612')))mixNote.push('Ein Mittel hat NB6612: Mischungsregel in der Gebrauchsanleitung beachten')}
  return `<div class="biene"><strong>Bienenschutz</strong>${R.map(([mi,b])=>`<div>${bieneBadge(b)} ${esc(mi.name)}${b.k!=null?' – '+esc(BIENE[b.k][1]):''}</div>`).join('')}${mis.length>1&&ges<9&&ges>0?`<div style="margin-top:4px"><b>Tankmischung: ${BIENE[ges][0]}</b> – ${esc(BIENE[ges][1])}</div>`:''}${mixNote.map(t=>`<p class="note">${esc(t)}</p>`).join('')}</div>`}
const zeitGrund=L=>{const D=L.map(detOf);if(D.some(d=>d&&d.t))return 'Auflage NB6621';if(L.length>1&&D.some(d=>d&&d.m))return 'Tankmischung mit NB6623';if(L.some(mi=>mi.zeit))return 'Mittel ist auf Tageszeit beschränkt';return ''};
const cropColor=s=>CROPC[s.eppo]||(/grünland|wiese/i.test(s.kultur||'')?'#a6cf8e':/stillleg/i.test(s.kultur||'')?'#ddd5c3':/weihnacht|tanne/i.test(s.kultur||'')?'#5f9a6e':s.kultur?'#c9d6a3':'#ebe6dc');
const byName=(a,b)=>a.name.localeCompare(b.name,'de');
const sorted=()=>[...S.schlaege].sort(byName);
const snm=s=>s.name+(s.nr?' (Nr. '+s.nr+')':'');
const KULT=[...EPPO.map(e=>e[1]),'Grünland','Stilllegung','Weihnachtsbäume'];
const eppoFor=k=>{const e=EPPO.find(x=>x[1].toLowerCase()===String(k||'').trim().toLowerCase());return e?e[0]:''};
function mapSVG(){
  const gs=S.schlaege.filter(s=>Array.isArray(s.geo)&&s.geo.length&&s.lat!=null);
  if(!gs.length)return null;
  const med=a=>{a=[...a].sort((x,y)=>x-y);return a[a.length>>1]};
  const mla=med(gs.map(s=>s.lat)),mln=med(gs.map(s=>s.lng));
  const near=gs.filter(s=>Math.abs(s.lat-mla)<0.06&&Math.abs(s.lng-mln)<0.09).sort((a,b)=>(pn(b.ha)||0)-(pn(a.ha)||0));
  const far=gs.filter(s=>!near.includes(s));
  let a=90,b=-90,c=180,d=-180;
  near.forEach(s=>s.geo.forEach(r=>r.forEach(([x,y])=>{if(y<a)a=y;if(y>b)b=y;if(x<c)c=x;if(x>d)d=x})));
  const kx=Math.cos(mla*Math.PI/180),X=v=>((v-c)*kx*1e4).toFixed(1),Y=v=>((b-v)*1e4).toFixed(1);
  const W=(d-c)*kx*1e4,H=(b-a)*1e4,p=Math.max(W,H)*0.03;
  const paths=near.map(s=>{const w=waitUntil(s.id);const cls=(s.id===SEL?'sel ':'')+(w&&w.d>=TODAY?'wz':'');
    return `<path d="${s.geo.map(r=>'M'+r.map(q=>X(q[0])+' '+Y(q[1])).join('L')+'Z').join('')}" fill="${cropColor(s)}" class="${cls}" data-act="pick" data-id="${esc(s.id)}"><title>${esc(s.name)} · ${num(s.ha)} ha</title></path>`}).join('');
  return {svg:`<svg class="map" viewBox="${(-p).toFixed(1)} ${(-p).toFixed(1)} ${(W+2*p).toFixed(1)} ${(H+2*p).toFixed(1)}" role="img" aria-label="Karte der Schläge">${paths}</svg>`,far};
}
/* ── Fruchtfolge: was stand in den letzten Erntejahren auf dem Schlag, Anbaupausen und GLÖZ 7 ──
   Quelle je Jahr: selbst eingetragen (s.ff) > aus den Maßnahmen des Erntejahres > aktuelle Kultur des Schlags.
   Anbaupausen = Faustzahlen (Jahre zwischen zwei Anbauten) nach LWK NRW / DLG-Poster „Fruchtfolgen“; Empfehlung, kein Gesetz. */
const PAUSEN=[
 {g:'Raps/Kreuzblütler',re:/raps|rübsen|senf|kohl|ölrettich|leindotter/i,p:[3,5]},
 {g:'Rüben',re:/zuckerrüb|futterrüb|runkel/i,p:[4,4]},
 {g:'Sonnenblume',re:/sonnenblum/i,p:[6,6]},
 {g:'Kartoffel',re:/kartoffel/i,p:[3,4]},
 {g:'Erbse',re:/erbse/i,p:[4,8]},
 {g:'Ackerbohne/Lupine/Wicke',re:/ackerbohne|lupine|wicke|peluschke/i,p:[3,5]},
 {g:'Sojabohne',re:/soja/i,p:[3,4]},
 {g:'Klee/Luzerne',re:/rotklee|luzerne|esparsette|inkarnat/i,p:[4,7]},
 {g:'Lein',re:/lein(?!dotter)/i,p:[6,6]},
 {g:'Hafer',re:/hafer/i,p:[3,5]},
 {g:'Wintergerste',re:/wintergerste/i,p:[2,3]},
 {g:'Sommergerste',re:/sommergerste|braugerste/i,p:[2,2]},
 {g:'Weizen',re:/weizen/i,p:[2,2]},
 {g:'Triticale/Dinkel',re:/triticale|dinkel/i,p:[2,3]},
 {g:'Roggen',re:/roggen/i,p:[1,2]},
 {g:'Mais',re:/mais/i,p:[1,2]}];
const pauseOf=k=>PAUSEN.find(x=>x.re.test(k||''))||null;
const ffFrei=k=>/grünland|wiese|weide|stillleg|brache|blüh|weihnacht|tanne|wald|kleegras|ackergras|roggen/i.test(k||'');
/* Hauptkultur für GLÖZ 7: Mais-Mischkulturen zählen als Mais (ab 2026) */
const hauptK=k=>{k=String(k||'').trim().toLowerCase();if(/mais/.test(k))return 'mais';return k.replace(/\s*\(.*\)\s*$/,'')};
function ffJahr(s,ej){ej=String(ej);
  if(s.ff&&s.ff[ej])return {k:s.ff[ej],q:'eingetragen'};
  const z={};S.massnahmen.filter(m=>m.schlagId===s.id&&ejOf(m)===ej&&m.kultur).forEach(m=>{z[m.kultur]=(z[m.kultur]||0)+1});
  const best=Object.entries(z).sort((a,b)=>b[1]-a[1])[0];if(best)return {k:best[0],q:'aus Maßnahmen'};
  if(ej===ejVon(TODAY,'')&&s.kultur)return {k:s.kultur,q:'aktuell'};
  return null}
function ffWarn(s,ziel,zj){const out=[];if(!ziel)return out;zj=+zj;
  /* GLÖZ 7: auf jedem Ackerschlag spätestens im 3. Jahr eine andere Hauptkultur */
  if(!ffFrei(ziel)&&s.nutz!=='gruen'){const v1=ffJahr(s,zj-1),v2=ffJahr(s,zj-2);
    if(v1&&v2&&hauptK(v1.k)===hauptK(ziel)&&hauptK(v2.k)===hauptK(ziel))out.push({hart:1,t:`GLÖZ 7: ${ziel} wäre das 3. Jahr in Folge (${zj-2}, ${zj-1}, ${zj}). Spätestens im 3. Jahr muss die Hauptkultur wechseln.`})}
  const p=pauseOf(ziel);if(p){for(let j=1;j<=p.p[0];j++){const v=ffJahr(s,zj-j);if(v&&p.re.test(v.k)){out.push({t:`Anbaupause ${p.g}: zuletzt ${zj-j} (${v.k}). Empfohlen sind ${p.p[0]===p.p[1]?p.p[0]:p.p[0]+'–'+p.p[1]} Jahre Pause – frühestens wieder ${zj-j+p.p[0]+1}.`});break}}}
  return out}
function ffNaechst(s){const zj=+ejVon(TODAY,'')+1,gesperrt=[];
  PAUSEN.forEach(p=>{for(let j=1;j<=p.p[0];j++){const v=ffJahr(s,zj-j);if(v&&p.re.test(v.k)){gesperrt.push(`${p.g} (ab ${zj-j+p.p[0]+1})`);break}}});
  const v1=ffJahr(s,zj-1),v2=ffJahr(s,zj-2);if(v1&&v2&&hauptK(v1.k)===hauptK(v2.k)&&!ffFrei(v1.k))gesperrt.unshift(`${v1.k} (GLÖZ 7)`);
  return gesperrt}
function ffZeile(s,n=5){const ej=+ejVon(TODAY,'');const L=[];for(let y=ej-n+1;y<=ej;y++){const v=ffJahr(s,y);L.push(`<span class="ffj${y===ej?' jetzt':''}" title="${v?esc(v.q):'keine Angabe'}"><small>${y}</small>${v?esc(v.k):'–'}</span>`)}return `<div class="ffz">${L.join('')}</div>`}
function fieldInfo(){
  const s=schlag(SEL);
  if(!s)return '<h3>Tippe auf einen Schlag</h3><p class="note">Auf der Karte siehst du alle Schläge in der Farbe ihrer Kultur. Rot umrandet: Wartezeit läuft noch.</p><div class="legend">'+[['Getreide','#e3b457'],['Raps','#f0d23a'],['Grünland','#a6cf8e'],['Stilllegung','#ddd5c3'],['Weihnachtsbäume','#5f9a6e'],['Kultur fehlt','#ebe6dc']].map(([t,c])=>`<span><i style="background:${c}"></i>${t}</span>`).join('')+'</div>';
  const w=waitUntil(s.id),l=lastOf(s.id),lp=lastOf(s.id,'PSM');
  return `<h3>${esc(s.name)}</h3><p class="note" style="margin:4px 0 10px">${num(s.ha)} ha · ${esc(s.kultur||'Kultur fehlt')}${s.eppo?' ('+esc(s.eppo)+')':''}</p>
<p style="margin:0 0 4px">${l?'Letzte Maßnahme: '+esc(ARTEN[l.art]||l.art)+' am '+fmt(l.datum):'Noch keine Maßnahmen'}</p>
${lp?`<p style="margin:0 0 4px">Letzte PSM: ${fmt(lp.datum)}${lp.bbch!==''&&lp.bbch!=null?' · BBCH '+esc(lp.bbch):''}</p>`:''}
${w&&w.d>=TODAY?`<p style="margin:0 0 4px;color:var(--red);font-weight:600">Wartezeit bis ${fmt(w.d)} (${esc(w.name)})</p>`:''}
<p class="note" style="margin:8px 0 2px">Fruchtfolge (Erntejahre)</p>${ffZeile(s)}
${ffWarn(s,s.kultur,ejVon(TODAY,'')).map(x=>`<p class="ffw${x.hart?' hart':''}">${esc(x.t)}</p>`).join('')}
${(()=>{const g=ffNaechst(s);return g.length?`<p class="note" style="margin:4px 0">Für ${+ejVon(TODAY,'')+1} nicht empfohlen: ${esc(g.join(', '))}</p>`:''})()}
<div class="acts"><button data-act="newHere" data-id="${esc(s.id)}">Maßnahme erfassen</button><button class="ghost" data-act="showSchlag" data-id="${esc(s.id)}">Journal</button><button class="ghost" data-act="seGo" data-id="${esc(s.id)}">Bearbeiten</button></div>`;
}


/* Pflichtprüfung nach § 11 PflSchG / DVO (EU) 2023/564 */
function checks(m){
  const s=schlag(m.schlagId),list=[];
  const add=(label,ok,hint,soft)=>list.push({label,ok:!!ok,hint,soft:!!soft});
  add('Name des Anwenders',m.anwender);
  const mi=(m.mittel||[]).filter(x=>x.mittelId);
  add('Pflanzenschutzmittel gewählt',mi.length);
  const neu=(m.datum||'')>='2026-01-01';
  if(mi.length){
    if(neu)add('Zulassungsnummer je Mittel',mi.every(x=>mittel(x.mittelId)&&mittel(x.mittelId).znr));
    add('Aufwandmenge je Mittel',mi.every(x=>pn(x.menge)>0));
  }
  add('Datum der Anwendung',m.datum);
  const mis=mi.map(x=>mittel(x.mittelId)).filter(Boolean),tg=zeitGrund(mis);
  if(tg&&neu)add(`Uhrzeit (${tg})`,m.uhrzeit);
  add('Schlag und behandelte Fläche',s&&pn(m.flaeche)>0);
  if(neu){
    add('Geografische Lage (FLIK oder Koordinaten)',s&&(s.flik||(s.lat&&s.lng)),s?'beim Schlag ergänzen':'');
    add('Kultur als EPPO-Code',m.eppo||eppoOf(m.kultur)||(s&&s.eppo),s?'beim Schlag ergänzen':'');
    const ep=eppoM(m),rg=mis.map(x=>bbchOf(x,ep)).filter(Boolean);
    if(rg.length){const v=Math.max(...rg.map(r=>r[0])),b=Math.min(...rg.map(r=>r[1])),has=m.bbch!==''&&m.bbch!=null,n=pn(m.bbch),inR=has&&n!=null&&n>=v&&n<=b;
      add('BBCH-Stadium (laut Zulassung an Stadien gebunden)',inR,has?`${m.bbch} liegt außerhalb der Zulassung (BBCH ${v}–${b})`:`erlaubt laut Zulassung: BBCH ${v}–${b}`)}
    else add('BBCH-Stadium',m.bbch!==''&&m.bbch!=null,'nur Pflicht, wenn die Indikation des Mittels an Stadien gebunden ist',true);
  }else add('Kultur',m.kultur||(s&&s.kultur));
  return list;
}
const gaps=m=>m.art==='PSM'?checks(m).filter(c=>!c.ok&&!c.soft):[];
const psmAll=()=>S.massnahmen.filter(m=>m.art==='PSM');
function used(id){return psmAll().reduce((t,m)=>t+(m.mittel||[]).filter(x=>x.mittelId===id).reduce((a,x)=>a+(pn(x.menge)||0)*(pn(m.flaeche)||0),0),0)}
function waitUntil(sid){
  let best=null;
  psmAll().filter(m=>m.schlagId===sid).forEach(m=>(m.mittel||[]).forEach(x=>{const mi=mittel(x.mittelId),wt=mi&&wzOf(mi,eppoM(m));if(wt>0){const d=addDays(m.datum,wt);if(!best||d>best.d)best={d,name:mi.name}}}));
  return best;
}
const lastOf=(sid,art)=>S.massnahmen.filter(m=>m.schlagId===sid&&(!art||m.art===art)).sort((a,b)=>b.datum.localeCompare(a.datum))[0];

/* Ansicht */
const VIEWS={bbch:'BBCH nachtragen',start:'Übersicht',erfassen:'Erfassen',journal:'Journal',schlaege:'Schläge',mittel:'Mittel & Lager',duengung:'Düngung',export:'Export',...(EIGEN?{betrieb:'Betrieb'}:{})};
let view='start';
const blankF=()=>({id:null,art:'PSM',datum:TODAY,uhrzeit:'',schlagId:'',flaeche:'',anwender:S.anwender[0]||'',maschine:'',mittel:[{mittelId:'',menge:''}],bbch:'',wasser:'',beschreibung:'',notiz:'',duengerId:'',dmenge:''});
let F=blankF(),QT='',aiNote='',aiBusy=false;
let JF={schlag:'',art:'',jahr:EJ0,q:''};
let SQ='',BULK=new Set(),BK={kultur:'',eppo:''},SEL=null,NEXT_SE=null;
let SE=null,ME=null,pendingDel=null,EX={jahr:EJ0,schlag:''},exOut='';

function render(){
  if(KAPP.view()!=='kartei')return;
  if(!darfKartei()){R0.innerHTML='<p class="note">Kein Zugriff auf die Schlagkartei.</p>';return}
  const body=READY?({bbch:vBbch,start:vStart,erfassen:vErfassen,journal:vJournal,schlaege:vSchlaege,mittel:vMittel,duengung:vDuengung,export:vExport,betrieb:vBetrieb})[view]():'<p class="note">Kartei wird geladen …</p>';
  /* Karte nicht bei jedem Neuzeichnen neu bauen (sonst flackert sie beim Start): vorhandene Karte aufheben und wieder einsetzen */
  let altKarte=null;const sig=kSig();
  if(KM||KPEND){if(KM)try{KMV={c:KM.center(),z:KM.zoom()}}catch(e){}const el=$('#kmap');if(el&&view==='start'&&READY&&KSIG===sig){altKarte=el;el.remove()}else{KM=null;KPOLY={};KPEND=null}}
  R0.innerHTML=`<div class="khead"><h2>Schlagkartei</h2><span class="ksync">${esc(statusTxt())}</span></div><nav class="kvnav" aria-label="Schlagkartei">${Object.entries(VIEWS).filter(([k])=>k!=='bbch'&&(k!=='duengung'||mitDueng())).map(([k,v])=>`<button type="button" data-kv="${k}" class="${k===view?'on':''}">${v}</button>`).join('')}</nav><div class="kmain">${body}</div>`;
  if(view==='start'&&READY){const ph=$('#kmap');if(altKarte&&ph){ph.replaceWith(altKarte);Object.keys(KPOLY).forEach(k=>{const sc=schlag(k);if(sc)try{KPOLY[k].stil(stilOf(sc))}catch(e){}});setTimeout(()=>{try{KM&&KM.resize&&KM.resize()}catch(e){}},0)}else{KM=null;KPOLY={};KPEND=null;initMap()}}
  else if(altKarte){KM=null;KPOLY={};KPEND=null}
  if(typeof VIEW!=='undefined'&&VIEW==='kartei')KarteiTally();
}
function go(v){view=VIEWS[v]?v:'start';SE=NEXT_SE;NEXT_SE=null;DE=null;DG=null;BVLP=null;ME=null;LF=null;pendingDel=null;exOut='';render();R0.scrollIntoView({block:'start'})}
KarteiRender=render;
/* Kopfleiste (Tally) in der Kartei: Maßnahmen im Erntejahr, offene Pflichtangaben, nächste Abgabe */
KarteiTally=function(){const t=document.getElementById('tally');if(!t||!READY)return;const lb=document.getElementById('tallyLbl');if(lb)lb.hidden=true;
  const ej=ejVon(TODAY,''),M=S.massnahmen.filter(m=>(m.ej||ejVon(m.datum,m.art))===ej),offen=M.filter(m=>gaps(m).length).length;
  const y=+TODAY.slice(0,4),dl=TODAY<=`${y}-03-31`?`${y}-03-31`:`${y+1}-03-31`,left=diff(TODAY,dl);
  t.innerHTML=`<div><b>${M.length}</b><span>Maßnahmen EJ ${ej}</span></div><div><b style="color:${offen?'#f6c46d':'inherit'}">${offen}</b><span>Angaben fehlen</span></div>${mitDueng()?`<div><b style="color:${left<=30?'#f6c46d':'inherit'}">${left}</b><span>Tage bis Düngedoku ${fmt(dl).slice(0,6)}</span></div>`:''}`};
/* Luftbild-Karte (Google, sonst Esri/OSM) – nutzt die Kartenbausteine der App */
let KM=null,KMV=null,KPOLY={},KVOLL=false,KSIG='',KPEND=null;
const kSig=()=>S.schlaege.map(s=>s.id+':'+(s.geo&&s.geo[0]?s.geo[0].length+','+s.geo[0][0]:'')).join('|');
/* Vollbild der Übersichtskarte: Karte füllt den Bildschirm, Schlag-Infos unten drüber */
function kVoll(an){KVOLL=an;const w=document.querySelector('#vKartei .mapwrap'),b=document.querySelector('#vKartei .kvbtn');if(!w)return;
  w.classList.toggle('kvoll',an);document.body.classList.toggle('kvoll-an',an);if(b){b.textContent=an?'✕':'⛶';b.setAttribute('aria-label',an?'Vollbild schließen':'Karte im Vollbild')}
  try{if(an&&typeof hPush==='function')hPush('kkv');else if(!an&&typeof hBack==='function')hBack('kkv')}catch(e){}
  setTimeout(()=>{try{KM&&KM.resize&&KM.resize()}catch(e){}},80)}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&KVOLL)kVoll(false)});
window.addEventListener('popstate',()=>{if(KVOLL)kVoll(false)});
const ptsOf=s=>s.geo&&s.geo[0]?s.geo[0].map(([lng,lat])=>({lat,lng})):[];
const stilOf=s=>{const w=waitUntil(s.id),wa=w&&w.d>=TODAY;return {farbe:cropColor(s),rand:s.id===SEL?'#f2c230':wa?'#e53935':'#ffffff',dick:s.id===SEL?4:wa?3:1.5,fuell:.45,click:()=>pick(s.id)}};
function pick(id){const old=SEL;SEL=id;const f=$('#finfo');if(f)f.innerHTML=fieldInfo();[old,id].forEach(k=>{const s=schlag(k);if(s&&KPOLY[k])KPOLY[k].stil(stilOf(s))});if(window.innerWidth<760&&f)f.scrollIntoView({behavior:'smooth',block:'nearest'})}
function initMap(){
  const el=$('#kmap');if(!el)return;
  const gs=S.schlaege.filter(s=>ptsOf(s).length>=3);if(!gs.length)return;
  KPEND=el;KSIG=kSig();
  Promise.resolve(KAPP.gmap(el)).then(m=>{
    if(KPEND===el)KPEND=null;
    if(!el.isConnected||!m)return;KM=m;KPOLY={};KSIG=kSig();
    gs.forEach(s=>{KPOLY[s.id]=m.poly(ptsOf(s),stilOf(s))});
    if(KMV)m.view(KMV.c,KMV.z);
    else{const med=a=>{a=[...a].sort((x,y)=>x-y);return a[a.length>>1]},la=med(gs.map(s=>s.lat)),ln=med(gs.map(s=>s.lng));
      const near=gs.filter(s=>Math.abs(s.lat-la)<0.06&&Math.abs(s.lng-ln)<0.09);m.fit((near.length?near:gs).flatMap(ptsOf))}
  }).catch(()=>{el.innerHTML='<p class="note" style="padding:16px">Karte konnte nicht geladen werden.</p>'});
}

/* Anbauverteilung: Kulturen nach Fläche – Kreisdiagramm + Tabelle */
function anbau(){
  const g={};S.schlaege.forEach(s=>{const k=(s.kultur||'').trim()||'ohne Kultur';const x=g[k]||(g[k]={k,ha:0,n:0,eppo:s.eppo||'',c:cropColor(s)});x.ha+=pn(s.ha)||0;x.n++});
  const L=Object.values(g).sort((a,b)=>b.ha-a.ha),tot=L.reduce((t,x)=>t+x.ha,0);if(!L.length||!tot)return '';
  const PAL=['#2e7d32','#8d6e63','#4f8fbf','#c0582d','#9c7bc2','#6aa84f','#e39b3c','#3c8f8a','#b5476b','#7f8c3d','#5c6bc0','#d4a373','#4db6ac','#a1887f','#90a4ae'];
  const used=new Set();let pi=0;L.forEach(x=>{if(x.k==='ohne Kultur'){x.c='#cfc8b8'}else if(used.has(x.c)){while(used.has(PAL[pi%PAL.length])&&pi<64)pi++;x.c=PAL[pi%PAL.length]}used.add(x.c)});
  let a=0;const seg=L.map(x=>{const b=a+x.ha/tot*100,r=`${x.c} ${a.toFixed(3)}% ${b.toFixed(3)}%`;a=b;return r}).join(',');
  const pc=v=>(v/tot*100).toLocaleString('de-DE',{maximumFractionDigits:1})+' %';
  return `<h2>Anbau</h2><div class="anbau card"><div class="pie" role="img" aria-label="Kreisdiagramm der Kulturen nach Fläche" style="background:conic-gradient(${seg})"><div><strong>${num(Math.round(tot*100)/100)}</strong><small>ha gesamt</small></div></div>
<div class="tw"><table class="atab"><thead><tr><th>Kultur</th><th class="r">ha</th><th class="r">Anteil</th><th class="r">Schläge</th></tr></thead><tbody>${L.map(x=>`<tr><td><span class="sw" style="background:${x.c}"></span>${esc(x.k)}${x.eppo&&x.k!=='ohne Kultur'?' <span class="note">'+esc(x.eppo)+'</span>':''}</td><td class="r">${num(Math.round(x.ha*100)/100)}</td><td class="r">${pc(x.ha)}</td><td class="r">${x.n}</td></tr>`).join('')}</tbody>
<tfoot><tr><th>Gesamt</th><th class="r">${num(Math.round(tot*100)/100)}</th><th class="r">100 %</th><th class="r">${S.schlaege.length}</th></tr></tfoot></table></div></div>`;
}
/* Eigene Maschinen zum Antippen (mehrere möglich, z. B. Traktor + Spritze) */
const mListe=v=>String(v||'').split(/\s*\+\s*/).map(x=>x.trim()).filter(Boolean);
/* Vorschläge fürs Maschinenfeld: Betriebsmaschinen + früher getippte Einträge, ohne Oldtimer */
function maschVorschlag(){const O=KAPP.oldt().map(x=>x.toLowerCase()),B=KAPP.masch().map(m=>m.name);
  return [...new Set([...B,...S.maschinen])].filter(a=>{const l=String(a).toLowerCase();return !O.some(o=>l.includes(o))})}
/* Sammelmaßnahme: dieselbe Maßnahme für mehrere Schläge – Auswahl einzeln oder ganze Kultur */
const kultName=s=>(s.kultur||'').trim()||'ohne Kultur';
function multiSync(F){F.multi=F.multi.filter(id=>schlag(id));F.schlagId=F.multi[0]||'';F.flaeche=String(Math.round(F.multi.reduce((t,id)=>t+(pn(schlag(id).ha)||0),0)*10000)/10000)}
function multiPanel(F){const G={};sorted().forEach(s=>(G[kultName(s)]=G[kultName(s)]||[]).push(s));const sel=new Set(F.multi),ks=Object.keys(G).sort((a,b)=>a==='ohne Kultur'?1:b==='ohne Kultur'?-1:a.localeCompare(b,'de'));
  const ha=F.multi.reduce((t,id)=>t+(pn(schlag(id).ha)||0),0);F.mopen=F.mopen||[];
  return `<div class="multi"><div class="mh"><strong>Schläge: ${F.multi.length} · ${num(Math.round(ha*100)/100)} ha</strong><button type="button" class="ghost small" data-act="multiOff">Nur ein Schlag</button></div>
<p class="note">Ganze Kultur antippen oder unten einzelne Schläge wählen. Aufwandmengen gelten je ha – jeder Schlag bekommt einen eigenen Eintrag mit seiner Fläche.</p>
<div class="kchips">${ks.map(k=>{const L=G[k],n=L.filter(s=>sel.has(s.id)).length;return `<button type="button" class="mchip${n===L.length?' on':n?' half':''}" data-act="mkult" data-v="${esc(k)}">${esc(k)} <span>${n?n+'/':''}${L.length}</span></button>`}).join('')}</div>
${ks.map(k=>{const L=G[k],n=L.filter(s=>sel.has(s.id)).length;return `<details class="mgr" data-k="${esc(k)}"${F.mopen.includes(k)?' open':''}><summary>${esc(k)} <span class="note">${n} von ${L.length} gewählt</span></summary><div class="mfl">${L.map(s=>`<button type="button" class="mfeld${sel.has(s.id)?' on':''}" aria-pressed="${sel.has(s.id)}" data-act="mschl" data-v="${esc(s.id)}"><span>${esc(snm(s))}</span><span class="note">${num(s.ha)} ha</span></button>`).join('')}</div></details>`}).join('')}</div>`}
/* eine Maßnahme aus dem Formular F bauen und speichern; gibt die Zahl fehlender Pflichtangaben zurück */
function baueM(grp){
    const m={id:F.id||uid(),art:F.art,datum:F.datum,uhrzeit:F.uhrzeit,schlagId:F.schlagId,flaeche:pn(F.flaeche),anwender:F.anwender.trim(),maschine:F.maschine.trim(),notiz:F.notiz.trim()};
    if(grp)m.gruppe=grp;
    if(F.art==='Duengung'){m.duengerId=F.duengerId;m.dmenge=pn(F.dmenge)}
    if(F.art==='PSM'){m.mittel=F.mittel.filter(x=>x.mittelId).map(x=>({mittelId:x.mittelId,menge:pn(x.menge)}));m.bbch=F.bbch===''?'':pn(F.bbch);m.wasser=pn(F.wasser)}else m.beschreibung=F.beschreibung.trim();
    m.ej=String(F.ej||ejVon(F.datum,F.art));
    const old=S.massnahmen.find(x=>x.id===m.id);m.erfasst=old&&old.erfasst||TODAY;
    /* Kultur zum Zeitpunkt der Maßnahme festhalten – im nächsten Jahr steht auf dem Schlag etwas anderes */
    if(!old||!old.kultur){const sx=schlag(m.schlagId);if(sx){m.kultur=sx.kultur||'';m.eppo=sx.eppo||''}}
    if(m.anwender&&!S.anwender.includes(m.anwender))S.anwender.push(m.anwender);
    if(m.maschine&&!S.maschinen.includes(m.maschine))S.maschinen.push(m.maschine);
    if(old)Object.assign(old,m);else S.massnahmen.push(m);
    return gaps(m).length}
function maschChips(F){const M=KAPP.masch();if(!M.length)return '';const sel=mListe(F.maschine),G={};M.forEach(m=>(G[m.kat]=G[m.kat]||[]).push(m));
  return `<div class="mchips" role="group" aria-label="Eigene Maschinen">${Object.entries(G).map(([k,L])=>`<div class="mgrp"><span class="note">${esc(k)}</span><div>${L.map(m=>`<button type="button" class="mchip${sel.includes(m.name)?' on':''}" aria-pressed="${sel.includes(m.name)}" data-act="mtog" data-v="${esc(m.name)}">${esc(m.name)}</button>`).join('')}</div></div>`).join('')}</div>`}
/* ── BBCH-Leitfaden je Kultur (nach BBCH-Monografie, JKI 2018, CC BY 4.0) ──
   Bilder: bbch/<kultur>-<code>.png, falls vorhanden (BBCH_BILD) – sonst nur Text. */
const BBCH_G={
 getreide:{n:'Getreide',l:'Weizen, Gerste, Roggen, Triticale, Hafer',re:/weizen|gerste|roggen|triticale|hafer|dinkel|getreide/i,s:[
  ['00','Trockener Samen',''],['05','Keimwurzel ausgetreten','Keimwurzel aus dem Samen ausgetreten'],['07','Keimscheide ausgetreten','Keimscheide (Koleoptile) aus dem Samen ausgetreten'],
  ['09','Auflaufen','Keimscheide durchbricht die Bodenoberfläche; Blatt an der Spitze der Koleoptile gerade sichtbar'],
  ['10','Erstes Blatt','erstes Blatt aus der Koleoptile ausgetreten'],['11','1-Blatt-Stadium','1. Laubblatt entfaltet, Spitze des 2. Blattes sichtbar'],['12','2-Blatt-Stadium','2. Laubblatt entfaltet, Spitze des 3. Blattes sichtbar'],
  ['13','3-Blatt-Stadium','3. Laubblatt entfaltet, Spitze des 4. Blattes sichtbar'],['19','9 und mehr Blätter','9 und mehr Laubblätter entfaltet'],
  ['21','Beginn Bestockung','erster Bestockungstrieb sichtbar'],['22','2 Bestockungstriebe',''],['23','3 Bestockungstriebe',''],['29','Ende Bestockung','maximale Anzahl der Bestockungstriebe erreicht'],
  ['30','Beginn Schossen','Haupttrieb und Bestockungstriebe stark aufgerichtet, beginnen sich zu strecken. Ährenspitzen mind. 1 cm vom Bestockungsknoten entfernt'],
  ['31','1-Knoten-Stadium','1. Knoten dicht über der Bodenoberfläche wahrnehmbar, mind. 1 cm vom Bestockungsknoten entfernt'],
  ['32','2-Knoten-Stadium','2. Knoten wahrnehmbar, mind. 2 cm vom 1. Knoten entfernt'],['33','3-Knoten-Stadium','3. Knoten mind. 2 cm vom 2. Knoten entfernt'],
  ['37','Fahnenblatt erscheint','Erscheinen des letzten Blattes (Fahnenblatt); letztes Blatt noch eingerollt'],['39','Ligula-Stadium','Blatthäutchen des Fahnenblattes gerade sichtbar, Fahnenblatt voll entwickelt'],
  ['41','Fahnenblattscheide verlängert sich','Blattscheide des Fahnenblattes verlängert sich'],['43','Ähre im Halm','Ähre/Rispe im Halm aufwärts geschoben, Blattscheide des Fahnenblattes beginnt anzuschwellen'],
  ['45','Blattscheide geschwollen','Blattscheide des Fahnenblattes geschwollen'],['47','Blattscheide öffnet sich','Blattscheide des Fahnenblattes öffnet sich'],['49','Grannenspitzen','Grannen werden über der Ligula des Fahnenblattes sichtbar'],
  ['51','Beginn Ährenschieben','Spitze der Ähre/Rispe tritt heraus oder drängt seitlich aus der Blattscheide'],['55','Mitte Ährenschieben','Basis noch in der Blattscheide'],['59','Ende Ährenschieben','Ähre/Rispe vollständig sichtbar'],
  ['61','Beginn Blüte','erste Staubgefäße werden sichtbar'],['65','Mitte Blüte','50 % reife Staubgefäße'],['69','Ende Blüte',''],
  ['71','Kornbildung','erste Körner haben die Hälfte ihrer endgültigen Größe, Korninhalt wässrig'],['73','Frühe Milchreife',''],['75','Mitte Milchreife','alle Körner haben ihre endgültige Größe, Korninhalt milchig, Körner noch grün'],['77','Späte Milchreife',''],
  ['83','Frühe Teigreife',''],['85','Teigreife','Korninhalt noch weich, aber trocken; Fingernageleindruck reversibel'],['87','Gelbreife','Fingernageleindruck irreversibel'],
  ['89','Vollreife','Korn hart, kann nur schwer mit dem Daumennagel gebrochen werden'],['92','Totreife','Korn kann nicht mehr mit dem Daumennagel eingedrückt bzw. gebrochen werden'],
  ['93','Körner lockern sich','Körner lockern sich tagsüber'],['97','Pflanze abgestorben','Halme brechen zusammen'],['99','Erntegut','']]},
 raps:{n:'Raps',l:'Winterraps, Sommerraps, Rübsen',re:/raps|rübsen/i,s:[
  ['00','Trockener Samen',''],['09','Auflaufen','Keimblätter durchbrechen die Bodenoberfläche'],['10','Keimblätter entfaltet','Keimblätter voll entfaltet'],
  ['11','1. Laubblatt entfaltet',''],['12','2. Laubblatt entfaltet',''],['13','3. Laubblatt entfaltet',''],['14','4. Laubblatt entfaltet',''],['16','6. Laubblatt entfaltet',''],['18','8. Laubblatt entfaltet',''],
  ['19','9 und mehr Blätter','9 und mehr Laubblätter entfaltet, Internodien noch nicht gestreckt'],
  ['21','Beginn Seitensprossbildung','erster Seitenspross sichtbar'],['29','9 und mehr Seitensprosse',''],
  ['30','Beginn Längenwachstum',''],['31','1. Internodium gestreckt','1. sichtbar gestrecktes Internodium'],['32','2. Internodium gestreckt',''],['33','3. Internodium gestreckt',''],['39','9 und mehr Internodien','9 und mehr sichtbar gestreckte Internodien'],
  ['50','Knospen umschlossen','Hauptinfloreszenz vorhanden, von den obersten Blättern noch dicht umschlossen'],['51','Grüne Knospe','Hauptinfloreszenz inmitten der obersten Blätter von oben sichtbar'],
  ['52','Knospe auf Blatthöhe','Hauptinfloreszenz frei, auf gleicher Höhe wie die obersten Blätter'],['53','Knospe überragt Blätter','Hauptinfloreszenz überragt die obersten Blätter'],
  ['55','Einzelblüten Haupttrieb','Einzelblüten der Hauptinfloreszenz sichtbar (geschlossen)'],['57','Einzelblüten Seitentriebe','Einzelblüten der sekundären Infloreszenzen sichtbar (geschlossen)'],
  ['59','Gelbe Knospe','erste Blütenblätter sichtbar, Blüten noch geschlossen'],
  ['60','Erste offene Blüten',''],['61','Beginn Blüte','ca. 10 % der Blüten am Haupttrieb offen, Infloreszenzachse verlängert'],['63','30 % Blüte','ca. 30 % der Blüten am Haupttrieb offen'],
  ['65','Vollblüte','ca. 50 % der Blüten am Haupttrieb offen, erste Blütenblätter fallen bereits ab'],['67','Abgehende Blüte','Mehrzahl der Blütenblätter abgefallen'],['69','Ende Blüte',''],
  ['71','Schotenbildung','ca. 10 % der Schoten haben art- bzw. sortenspezifische Größe erreicht'],['75','50 % Schotengröße','ca. 50 % der Schoten haben ihre Größe erreicht'],['79','Schoten ausgebildet','fast alle Schoten haben ihre Größe erreicht'],
  ['80','Beginn Reife','Samen grün'],['81','10 % Schoten ausgereift','Samen schwarz und hart'],['85','50 % Schoten ausgereift','Samen schwarz und hart'],
  ['89','Vollreife','fast alle Samen an der gesamten Pflanze schwarz und hart'],['97','Pflanze abgestorben',''],['99','Erntegut','']]},
 rueben:{n:'Rüben',l:'Zuckerrübe, Futterrübe (Beta-Rüben)',re:/rübe|ruebe|beta/i,s:[
  ['00','Trockener Samen',''],['01','Quellung','Beginn der Wasseraufnahme des Samens'],['03','Ende Samenquellung','Samenschale geöffnet; ggf. Pille geplatzt'],
  ['05','Keimwurzel ausgetreten','Keimwurzel aus dem Samen bzw. der Pille ausgetreten'],['07','Keimspross ausgetreten','Keimspross aus dem Samen bzw. der Pille ausgetreten'],
  ['09','Auflaufen','Keimspross durchbricht die Bodenoberfläche'],['10','Keimblattstadium','Keimblätter waagerecht entfaltet; 1. Laubblatt stecknadelkopfgroß'],
  ['11','1. Laubblatt sichtbar','1. Laubblatt deutlich sichtbar, erbsengroß'],['12','2 Laubblätter','2 Laubblätter (1. Blattpaar) entfaltet'],['14','4 Laubblätter','4 Laubblätter (2. Blattpaar) entfaltet'],
  ['15','5 Laubblätter','5 Laubblätter entfaltet'],['16','6 Laubblätter','6 Laubblätter entfaltet'],['17','7 Laubblätter','7 Laubblätter entfaltet'],['18','8 Laubblätter','8 Laubblätter entfaltet'],['19','9 und mehr Laubblätter','9 und mehr Laubblätter entfaltet'],
  ['31','Beginn Bestandesschluss','10 % der Pflanzen benachbarter Reihen berühren sich'],['32','20 % Bestandesschluss','20 % der Pflanzen benachbarter Reihen berühren sich'],['33','30 % Bestandesschluss',''],
  ['35','50 % Bestandesschluss','50 % der Pflanzen benachbarter Reihen berühren sich'],['37','70 % Bestandesschluss',''],['38','80 % Bestandesschluss',''],
  ['39','Bestandesschluss','über 90 % der Pflanzen benachbarter Reihen berühren sich'],['49','Rübenkörper erntefähig','Rübenkörper hat erntefähige Größe erreicht'],
  ['51','Streckung Hauptspross','Beginn der Streckung des Hauptsprosses (2. Vegetationsjahr)'],['52','Hauptspross 20 cm','Hauptspross 20 cm lang'],['53','Ansätze Nebentriebe','Ansätze von Nebentrieben am Hauptspross sichtbar'],
  ['54','Nebentriebe sichtbar','Nebentriebe am Hauptspross deutlich sichtbar'],['55','Erste Blütenknospen','erste Blütenknospen an Nebentrieben sichtbar'],['59','Blütenhüllblätter sichtbar','erste Blütenhüllblätter deutlich sichtbar; Blüten noch geschlossen'],
  ['60','Erste Blüten offen','erste Blüten am unteren Teil des Blütenstandes offen'],['61','Beginn Blüte','10 % der Blüten offen'],['65','Vollblüte','50 % der Blüten offen'],['67','Abgehende Blüte','70 % der Blüten verblüht'],
  ['69','Ende Blüte','alle Blüten verblüht; Fruchtansatz sichtbar'],['71','Beginn Fruchtentwicklung','Samen in der Fruchthöhlung sichtbar'],['75','Frucht formbar','Fruchtwand (Pericarp) grün; Mehlkörper milchig; Samenschale beige'],
  ['81','Beginn Reife','Pericarp grün-braun; Samenschale hellbraun'],['85','Pericarp hellbraun','Samenschale rotbraun'],['87','Pericarp hart','Samenschale dunkelbraun'],
  ['89','Vollreife','Pericarp und Perisperm hart; Samenschale sorten- oder arttypisch ausgefärbt'],['91','Beginn Blattverfärbung','Beginn der Laubblattverfärbung'],['93','Blätter gelb','Mehrzahl der Laubblätter gelb verfärbt'],
  ['95','50 % Blätter braun','50 % der Laubblätter braun verfärbt'],['97','Pflanze abgestorben',''],['99','Erntegut','Samen']]},
 rosenkohl:{n:'Rosenkohl',l:'Rosenkohl',re:/rosenkohl/i,s:[
  ['00','Trockener Samen',''],['09','Auflaufen','Keimblätter durchbrechen die Bodenoberfläche'],['10','Keimblätter entfaltet','Vegetationspunkt oder Laubblattansatz sichtbar'],
  ['11','1. Laubblatt entfaltet',''],['12','2. Laubblatt entfaltet',''],['13','3. Laubblatt entfaltet',''],['15','5. Laubblatt entfaltet',''],['19','9 oder mehr Blätter','9 oder mehr Laubblätter entfaltet'],
  ['31','10 % Länge','10 % der zu erwartenden sortentypischen Länge des Hauptsprosses erreicht'],['33','30 % Länge',''],['35','50 % Länge',''],['37','70 % Länge',''],['39','Endlänge','sortentypische Länge des Hauptsprosses erreicht'],
  ['41','Beginn Seitenknospenbildung',''],['43','Erste Röschen geschlossen','erste Röschen dicht geschlossen'],['45','50 % Röschen geschlossen','50 % der Röschen dicht geschlossen'],
  ['47','70 % Röschen geschlossen',''],['48','80 % Röschen geschlossen',''],['49','Erntereif','Röschen unterhalb der Terminalknospe dicht geschlossen']]},
 kopfkohl:{n:'Kopfkohl',l:'Weißkohl, Rotkohl, Wirsing, Spitzkohl',re:/kohl|wirsing/i,s:[
  ['00','Trockener Samen',''],['09','Auflaufen','Keimblätter durchbrechen die Bodenoberfläche'],['10','Keimblätter entfaltet','Vegetationspunkt oder Laubblattansatz sichtbar'],
  ['11','1. Laubblatt entfaltet',''],['12','2. Laubblatt entfaltet',''],['13','3. Laubblatt entfaltet',''],['15','5. Laubblatt entfaltet',''],['19','9 oder mehr Blätter','9 oder mehr Laubblätter entfaltet'],
  ['41','Beginn Kopfbildung','die zwei jüngsten Blätter entfalten sich nicht mehr'],['42','20 % Kopfdurchmesser','20 % des zu erwartenden Kopfdurchmessers erreicht'],['43','30 % Kopfdurchmesser',''],
  ['44','40 % Kopfdurchmesser',''],['45','50 % Kopfdurchmesser',''],['46','60 % Kopfdurchmesser',''],['47','70 % Kopfdurchmesser',''],['48','80 % Kopfdurchmesser',''],
  ['49','Erntereif','art-/sortentypische Größe, Form und Festigkeit erreicht']]},
 ackerbohne:{n:'Ackerbohne',l:'Ackerbohne (Faba-Bohne)',re:/ackerbohne|faba|puffbohne/i,s:[
  ['00','Trockener Samen',''],['09','Auflaufen','Spross durchbricht die Bodenoberfläche'],['10','Niederblätter','2 schuppenförmige Niederblätter sichtbar'],
  ['11','1. Laubblatt entfaltet',''],['12','2. Laubblatt entfaltet',''],['13','3. Laubblatt entfaltet',''],['15','5. Laubblatt entfaltet',''],['19','9 und mehr Blätter','9 und mehr Laubblätter entfaltet'],
  ['21','Beginn Seitensprossbildung','erster Seitenspross sichtbar'],['29','9 oder mehr Seitensprosse',''],
  ['30','Beginn Längenwachstum',''],['31','1. Internodium gestreckt','1. sichtbar gestrecktes Internodium'],['33','3. Internodium gestreckt',''],['39','9 und mehr Internodien',''],
  ['50','Knospen umhüllt','Blütenknospen vorhanden, jedoch von Blättern umhüllt'],['51','Erste Blütenknospen','erste Blütenknospen sichtbar'],['55','Erste Einzelblüten','erste Einzelblüten sichtbar (geschlossen)'],
  ['59','Blütenblätter sichtbar','erste Blütenblätter sichtbar, Blüten noch geschlossen'],['60','Erste Blüten offen',''],
  ['61','Beginn Blüte','eine Blütentraube pro Pflanze in Blüte'],['63','3 Blütentrauben','etwa 3 Blütentrauben pro Pflanze in Blüte'],['65','Vollblüte','etwa 5 Blütentrauben pro Pflanze in Blüte'],
  ['67','Abgehende Blüte',''],['69','Ende Blüte',''],
  ['70','Erste Hülsen','erste Hülsen haben art- bzw. sortenspezifische Größe'],['71','10 % Hülsen','ca. 10 % der Hülsen haben ihre Größe erreicht'],['75','50 % Hülsen',''],['79','Grünreife','fast alle Hülsen haben ihre Größe erreicht'],
  ['80','Beginn Reife','Samen grün'],['81','10 % Hülsen reif','reif und dunkel, Samen trocken und hart'],['85','50 % Hülsen reif','Fortschreiten der Fruchtausfärbung'],
  ['89','Vollreife','alle Hülsen dunkel gefärbt, Samen trocken und hart'],['93','Stängel werden dunkel',''],['95','50 % Stängel dunkel','50 % der Stängel dunkel oder schwarz verfärbt'],['97','Pflanze abgestorben',''],['99','Erntegut','']]}};
let BBCH_BILD={};fetch('bbch/index.json',{cache:'no-cache'}).then(r=>r.ok?r.json():{}).then(j=>{BBCH_BILD=j||{}}).catch(()=>{});
const bbchKult=k=>Object.keys(BBCH_G).find(c=>BBCH_G[c].re.test(k||''))||'';
const bbchText=(k,v,cc)=>{if(v===''||v==null)return '';const c=cc||bbchKult(k),n=String(v).padStart(2,'0');if(!c)return '';const st=BBCH_G[c].s.find(x=>x[0]===n);return st?`${st[1]}${st[2]?' – '+st[2]:''}`:''};
let BG=null;   // offener Leitfaden: {c, ziel(v)}
function bbchGuide(kultur,ziel,aktuell){BG={c:bbchKult(kultur)||'getreide',ziel,akt:aktuell==null||aktuell===''?'':String(aktuell).padStart(2,'0'),kultur};zeichneGuide()}
function zeichneGuide(){let el=document.getElementById('bbchG');if(!BG){if(el)el.remove();return}
  if(!el){el=document.createElement('div');el.id='bbchG';el.className='bbchg';document.body.append(el)}
  const g=BBCH_G[BG.c],bild=BBCH_BILD[BG.c]||{};
  el.innerHTML=`<div class="bbchg-in" role="dialog" aria-label="BBCH-Leitfaden"><div class="bbchg-h"><b>BBCH-Stadien</b><button type="button" class="ghost" data-bg="zu">Schließen</button></div>
  <div class="bbchg-tabs">${Object.entries(BBCH_G).map(([k,v])=>`<button type="button" class="${k===BG.c?'on':''}" data-bg="c" data-c="${k}">${esc(v.n)}</button>`).join('')}</div>
  <p class="note" style="margin:4px 0 8px">${esc(g.l)}${BG.kultur&&!g.re.test(BG.kultur)?` · Kultur des Schlags: ${esc(BG.kultur)}`:''}. Stadium antippen, um es zu übernehmen.</p>
  <div class="bbchg-l">${g.s.map(([c,t,d])=>`<button type="button" class="bbchg-s${c===BG.akt?' on':''}" data-bg="w" data-v="${c}">${bild[c]?`<img src="bbch/${esc(bild[c])}" alt="Zeichnung BBCH ${c}" loading="lazy">`:Object.keys(bild).length?'<i class="ph"></i>':''}<b>${c}</b><span><strong>${esc(t)}</strong>${d?`<small>${esc(d)}</small>`:''}</span></button>`).join('')}</div>
  <p class="note" style="margin:8px 0 0">Texte und Zeichnungen nach der BBCH-Monografie des Julius Kühn-Instituts (Meier 2018, CC BY 4.0), teils gekürzt bzw. ausgeschnitten. Kohl-Keimstadien zeigen allgemeine Kohl-Sämlinge. Maßgeblich bleibt die Zulassung des Mittels.</p></div>`;
  const on=el.querySelector('.bbchg-s.on');if(on)on.scrollIntoView({block:'center'})}
document.addEventListener('click',e=>{const b=e.target.closest('[data-bg]');if(!b){if(BG&&e.target.id==='bbchG'){BG=null;zeichneGuide()}return}
  const a=b.dataset.bg;if(a==='zu'){BG=null}else if(a==='c'){BG.c=b.dataset.c}else if(a==='w'){const z=BG.ziel,c=BG.c;BG=null;zeichneGuide();z(b.dataset.v,c);return}zeichneGuide()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&BG){BG=null;zeichneGuide();e.stopPropagation()}},true);
/* ── BBCH sammeln nachtragen: PSM-Einträge ohne BBCH, gruppiert nach Tag und Kultur ── */
let BBN={};   // eingetippte Werte je Gruppe
function bbchGruppen(){const g={};psmAll().filter(m=>m.bbch===''||m.bbch==null).forEach(m=>{const s=schlag(m.schlagId),k=m.kultur||(s&&s.kultur)||'ohne Kultur',key=m.datum+'|'+k;(g[key]=g[key]||{key,datum:m.datum,kultur:k,ms:[]}).ms.push(m)});
  return Object.values(g).sort((a,b)=>b.datum.localeCompare(a.datum))}
function vBbch(){const G=bbchGruppen();
  return `<h1>BBCH nachtragen</h1><p class="lead">${G.length?`${G.reduce((t,x)=>t+x.ms.length,0)} Pflanzenschutz-Einträge ohne BBCH, zusammengefasst nach Tag und Kultur. Ein Wert gilt für alle Schläge der Zeile.`:'Bei allen Pflanzenschutz-Einträgen ist ein BBCH-Stadium eingetragen.'}</p>
  ${G.length?`<div class="card list">${G.map(x=>{const ep=eppoOf(x.kultur),mis=[...new Set(x.ms.flatMap(m=>(m.mittel||[]).map(y=>y.mittelId)))].map(mittel).filter(Boolean),rg=mis.map(mi=>bbchOf(mi,ep)).filter(Boolean);
    const v=BBN[x.key]??'',tx=bbchText(x.kultur,v);
    return `<div class="it bbn"><div><b>${fmt(x.datum)} · ${esc(x.kultur)}</b><br><span class="note">${x.ms.map(m=>{const s=schlag(m.schlagId);return esc(s?s.name:'?')}).join(', ')}${mis.length?' · '+esc(mis.map(m=>m.name).join(' + ')):''}${rg.length?` · Zulassung BBCH ${Math.max(...rg.map(r=>r[0]))}–${Math.min(...rg.map(r=>r[1]))}`:''}</span>${tx?`<br><span class="note">→ ${esc(tx)}</span>`:''}</div>
    <div class="bbn-e"><input inputmode="numeric" maxlength="2" data-bbn="${esc(x.key)}" value="${esc(v)}" placeholder="BBCH" aria-label="BBCH für ${esc(x.kultur)} am ${fmt(x.datum)}"><button type="button" class="ghost small" data-act="bbnG" data-id="${esc(x.key)}" title="Stadien ansehen">📖</button><button type="button" class="small" data-act="bbnOk" data-id="${esc(x.key)}">Übernehmen</button></div></div>`}).join('')}</div>`:''}
  <p><button type="button" class="ghost" data-kv="start">Zurück zur Übersicht</button></p>`}
function vStart(){
  const yr=EJ0;
  const psm=psmAll().filter(m=>ejOf(m)===yr);
  const bad=psm.filter(m=>gaps(m).length);
  const ha=S.schlaege.reduce((t,s)=>t+(pn(s.ha)||0),0);
  const left=diff(TODAY,'2027-01-01');
  const title=!psm.length?'Noch keine Pflanzenschutz-Anwendung im Erntejahr '+yr+' erfasst':bad.length?`${psm.length-bad.length} von ${psm.length} Pflanzenschutz-Einträgen ${psm.length-bad.length===1?'ist':'sind'} kontrollfest`:(psm.length===1?`Der Pflanzenschutz-Eintrag im Erntejahr ${yr} ist kontrollfest`:`Alle ${psm.length} Pflanzenschutz-Einträge im Erntejahr ${yr} sind kontrollfest`);
  const low=S.mittel.filter(m=>pn(m.zugang)!=null&&pn(m.zugang)-used(m.id)<0);
  const noK=S.schlaege.filter(s=>!s.kultur).length,mp=mapSVG();
  const todo=[EIGEN&&!S.betrieb.name?'unter <a href="#" data-kv="betrieb">Betrieb</a> Name und Anwender eintragen':'',EIGEN&&!S.schlaege.length?'unter <a href="#" data-kv="schlaege">Schläge</a> die Felder einlesen oder einzeichnen':'',!S.mittel.length?(EIGEN?'die':'eure')+' Pflanzenschutzmittel unter <a href="#" data-kv="mittel">Mittel & Lager</a> anlegen':'',noK?`${noK} Schlägen unter <a href="#" data-kv="schlaege">Schläge</a> ihre Kultur zuweisen`:''].filter(Boolean);
  return `${S.sample?'<div class="banner">Beispieldaten – trag unter „Schläge“ und „Mittel & Lager“ eure echten Daten ein, dann verschwinden sie.</div>':todo.length?'<div class="banner">Als Nächstes: '+todo.join(todo.length>2?', dann ':' und ')+'.</div>':''}
<h1>${esc(title)}</h1><p class="lead">${S.schlaege.length} Schläge in der Kartei. Tippe auf einen Schlag für Details, Journal oder eine neue Maßnahme.</p>
${mp?`<div class="grid2 mapwrap${KVOLL?' kvoll':''}"><div class="kmw"><div id="kmap" class="kgmap" role="region" aria-label="Karte der Schläge"></div><button type="button" class="kvbtn" data-act="kvoll" aria-label="${KVOLL?'Vollbild schließen':'Karte im Vollbild'}">${KVOLL?'✕':'⛶'}</button></div><aside class="card" id="finfo">${fieldInfo()}</aside></div>`:`<div class="fields">${S.schlaege.map(s=>{const w=waitUntil(s.id),l=lastOf(s.id,'PSM'),wa=w&&w.d>=TODAY;
 return `<button class="fld" style="flex-grow:${Math.max(pn(s.ha)||1,1)};--c:${cropColor(s)}" data-act="showSchlag" data-id="${esc(s.id)}"><b>${esc(s.name)}</b><span>${num(s.ha)} ha · ${esc(s.kultur||'ohne Kultur')}</span><span>${l?'letzte PSM '+fmtS(l.datum)+(l.bbch!==''&&l.bbch!=null?' · BBCH '+esc(l.bbch):''):'keine PSM'}</span><span class="chip">${wa?'Wartezeit bis '+fmtS(w.d):'erntefrei'}</span></button>`}).join('')||'<div class="empty">Noch keine Schläge angelegt.</div>'}</div>`}
<div class="kpis">
<div class="kpi ${bad.length?'warn':'ok'}"><strong>${bad.length}</strong><small>Einträge mit fehlenden Pflichtangaben</small></div>
<div class="kpi"><strong>${psm.length}</strong><small>PSM-Anwendungen Erntejahr ${yr}</small></div>
<div class="kpi ${low.length?'warn':''}"><strong>${low.length}</strong><small>Mittel mit negativem Lagerbestand</small></div></div>
${anbau()}
${left>0?`<div class="count"><strong>${left} Tage</strong><span>bis zum 1.1.2027 – ab dann muss die Dokumentation elektronisch und maschinenlesbar sein. Diese Kartei exportiert schon jetzt im passenden Format.</span></div>`:''}
${(()=>{const n=psmAll().filter(m=>m.bbch===''||m.bbch==null).length;return n?`<div class="banner">Bei ${n} Pflanzenschutz-Einträgen fehlt das BBCH-Stadium. <button type="button" class="small" data-kv="bbch">Gesammelt nachtragen</button></div>`:''})()}
<h2>Offene Pflichtangaben</h2>
${bad.length?`<div class="card">${bad.map(m=>{const s=schlag(m.schlagId);return `<div class="list"><div class="it"><div><b>${fmt(m.datum)} · ${esc(s?s.name:'?')}</b><br><span class="note">Fehlt: ${gaps(m).map(g=>esc(g.label)).join(', ')}</span></div><button class="small" data-act="edit" data-id="${esc(m.id)}">Ergänzen</button></div></div>`}).join('')}</div>`:'<div class="empty">Alles vollständig. So soll es bei einer Kontrolle aussehen.</div>'}`;
}

function vErfassen(){
  const isP=F.art==='PSM';
  const opt=(arr,sel,ph)=>`<option value="">${ph}</option>`+arr.map(([v,t])=>`<option value="${esc(v)}"${String(v)===String(sel)?' selected':''}>${esc(t)}</option>`).join('');
  return `<h1>${F.id?'Maßnahme bearbeiten':'Maßnahme erfassen'}</h1><p class="lead">Direkt am Feld eingeben oder einfach sagen, was gemacht wurde – die Prüfspalte zeigt sofort, ob der Eintrag einer Kontrolle standhält.</p>

<div class="grid2"><div class="card">
<div class="seg" role="group" aria-label="Art der Maßnahme">${Object.entries(ARTEN).map(([k,v])=>`<button class="small ${F.art===k?'on':''}" data-act="art" data-v="${k}">${v}</button>`).join('')}</div>
<div class="row"><label>Datum<input type="date" data-f="datum" value="${esc(F.datum)}"></label><label>Uhrzeit<input type="time" data-f="uhrzeit" value="${esc(F.uhrzeit)}"></label><label>Erntejahr<input inputmode="numeric" data-f="ej" value="${esc(F.ej||ejVon(F.datum,F.art))}"></label></div>
${F.multi?multiPanel(F):`<div class="row"><label>Schlag<select data-f="schlagId">${opt(sorted().map(s=>[s.id,snm(s)+' – '+num(s.ha)+' ha']),F.schlagId,'Schlag wählen')}</select></label><label>Behandelte Fläche (ha)<input inputmode="decimal" data-f="flaeche" value="${esc(F.flaeche)}"></label></div>${F.id?'':'<button type="button" class="ghost small mbtn" data-act="multiOn">＋ Mehrere Schläge auf einmal (Sammelmaßnahme)</button>'}`}
<div class="row"><label>Anwender<input list="dl-anw" data-f="anwender" value="${esc(F.anwender)}"></label><label>Maschine<input list="dl-ma" data-f="maschine" value="${esc(F.maschine)}" placeholder="unten antippen oder eintippen"></label></div>${maschChips(F)}
<datalist id="dl-anw">${S.anwender.map(a=>`<option value="${esc(a)}">`).join('')}</datalist><datalist id="dl-ma">${maschVorschlag().map(a=>`<option value="${esc(a)}">`).join('')}</datalist>
${isP?`<h3 style="margin:8px 0 10px">Mittel und Aufwand je ha</h3>${S.mittel.length?'':'<p class="banner">Noch keine Mittel angelegt – zuerst unter <a href="#" data-kv="mittel">Mittel & Lager</a> eintragen.</p>'}${F.mittel.map((x,i)=>{const mi=mittel(x.mittelId);return `<div class="mrow"><label style="margin:0">Mittel<select data-mr="${i}" data-mk="mittelId">${opt(S.mittel.map(m=>[m.id,m.name]),x.mittelId,'Mittel wählen')}</select></label><label style="margin:0">${mi?esc(mi.einheit):'Menge'}/ha<input inputmode="decimal" data-mr="${i}" data-mk="menge" value="${esc(x.menge)}"></label><button class="ghost small" data-act="mdel" data-i="${i}" aria-label="Mittel entfernen" ${F.mittel.length<2?'disabled':''}>✕</button></div>`}).join('')}
<button class="ghost small" data-act="madd">+ weiteres Mittel (Tankmischung)</button>
<div class="row" style="margin-top:14px"><label>BBCH-Stadium<span class="bbch-in"><input inputmode="numeric" data-f="bbch" value="${esc(F.bbch)}"><button type="button" class="ghost small" data-act="bbchG" title="Stadien mit Beschreibung ansehen">📖 Stadien</button></span><small class="note" id="bbchTx">${esc(bbchText(F.kultur||(schlag(F.schlagId)||{}).kultur,F.bbch))}</small></label><label>Wasser (l/ha)<input inputmode="decimal" data-f="wasser" value="${esc(F.wasser)}"></label></div>`
:F.art==='Duengung'?`<div class="row"><label>Düngemittel<select data-f="duengerId">${opt(S.duenger.map(d=>[d.id,d.name]),F.duengerId,'Dünger wählen')}</select></label><label>Menge je ha${duenger(F.duengerId)?' ('+esc(duenger(F.duengerId).einheit)+')':''}<input inputmode="decimal" data-f="dmenge" value="${esc(F.dmenge)}"></label></div><label>Bemerkung<input data-f="beschreibung" value="${esc(F.beschreibung)}" placeholder="z. B. Schleppschlauch, sofort eingearbeitet"></label>`:`<label>Was wurde gemacht?<input data-f="beschreibung" value="${esc(F.beschreibung)}" placeholder="${F.art==='Duengung'?'z. B. Schweinegülle 20 m³/ha':F.art==='Aussaat'?'z. B. Winterweizen 180 kg/ha':F.art==='Ernte'?'z. B. 8,4 t/ha, 14 % Feuchte':'Beschreibung'}"></label>`}
<label>Notiz<textarea data-f="notiz" style="min-height:60px">${esc(F.notiz)}</textarea></label>
<div class="acts"><button data-act="saveM">${F.id?'Änderungen speichern':'Eintrag speichern'}</button><button class="ghost" data-act="resetF">${F.id?'Abbrechen':'Leeren'}</button></div></div>
<aside class="card" id="checkbox" aria-live="polite">${checkPanel()}</aside></div>`;
}
function checkPanel(){
  if(F.art==='Duengung')return duengPanel();
  if(F.art!=='PSM')return '<h3>Prüfung</h3><p class="note">Für diese Maßnahme gibt es keine Pflichtfelder nach Pflanzenschutzrecht. Datum und Schlag genügen. Für Düngung gelten die Aufzeichnungspflichten der Düngeverordnung.</p>';
  const c=checks(F),bad=c.filter(x=>!x.ok&&!x.soft).length,s=schlag(F.schlagId);
  const auf=F.mittel.map(x=>mittel(x.mittelId)).filter(Boolean);
  let wz='';const epF=eppoM(F);auf.forEach(mi=>{const wt=wzOf(mi,epF);if(wt>0&&F.datum){const d=addDays(F.datum,wt);if(!wz||d>wz)wz=d}});
  return `<h3 style="margin-bottom:10px">Kontrollfest?</h3><div class="verdict ${bad?'no':'ok'}">${bad?bad+' Pflichtangabe'+(bad>1?'n fehlen':' fehlt'):'Alle Pflichtangaben vorhanden'}</div>
<ul class="chk">${c.map(x=>`<li><span class="s ${x.ok?'y':x.soft?'w':'n'}">${x.ok?'✓':x.soft?'?':'!'}</span><span>${esc(x.label)}${!x.ok&&x.hint?'<br><span class="note">'+esc(x.hint)+'</span>':''}</span></li>`).join('')}</ul>
${s&&pn(F.flaeche)>0&&auf.length?`<p class="note" style="margin-top:12px">Gesamtmenge: ${F.mittel.filter(x=>mittel(x.mittelId)).map(x=>esc(mittel(x.mittelId).name)+' '+num((pn(x.menge)||0)*pn(F.flaeche))+' '+esc(mittel(x.mittelId).einheit)).join(' · ')}</p>`:''}
${wz?`<p class="note"><b>Ernte frühestens ab ${fmt(wz)}</b> (Wartezeit)</p>`:''}${bieneBox(auf)}${abstBox(auf,epF)}
${auf.filter(m=>m.auflagen).map(m=>`<p class="note"><b>Auflagen ${esc(m.name)}:</b> ${esc(m.auflagen)}</p>`).join('')}`;
}

function vJournal(){
  const years=[...new Set(S.massnahmen.map(ejOf))].sort().reverse();
  const q=JF.q.toLowerCase();
  const list=S.massnahmen.filter(m=>(!JF.schlag||m.schlagId===JF.schlag)&&(!JF.art||m.art===JF.art)&&(!JF.jahr||ejOf(m)===JF.jahr)&&(!q||detail(m).toLowerCase().includes(q)||(m.anwender||'').toLowerCase().includes(q)||(m.notiz||'').toLowerCase().includes(q))).sort((a,b)=>b.datum.localeCompare(a.datum));
  const sel=(k,arr,ph)=>`<select data-jf="${k}">${`<option value="">${ph}</option>`+arr.map(([v,t])=>`<option value="${esc(v)}"${JF[k]===v?' selected':''}>${esc(t)}</option>`).join('')}</select>`;
  return `<h1>Journal</h1><p class="lead">Alle Maßnahmen, neueste zuerst.</p>
<div class="filters"><label>Schlag${sel('schlag',sorted().map(s=>[s.id,snm(s)]),'Alle Schläge')}</label><label>Art${sel('art',Object.entries(ARTEN),'Alle Arten')}</label><label>Erntejahr${sel('jahr',years.map(y=>[y,y]),'Alle Erntejahre')}</label><label>Suche<input type="search" data-jf="q" value="${esc(JF.q)}" placeholder="Mittel, Anwender …"></label></div>
${(()=>{const sx=JF.schlag&&schlag(JF.schlag);if(!sx)return '';const g=ffNaechst(sx);return `<div class="card ffcard"><b>Fruchtfolge ${esc(sx.name)}</b>${ffZeile(sx,6)}${ffWarn(sx,sx.kultur,ejVon(TODAY,'')).map(x=>`<p class="ffw${x.hart?' hart':''}">${esc(x.t)}</p>`).join('')}${g.length?`<p class="note" style="margin:4px 0">Für ${+ejVon(TODAY,'')+1} nicht empfohlen: ${esc(g.join(', '))}</p>`:`<p class="note" style="margin:4px 0">Für ${+ejVon(TODAY,'')+1} keine Einschränkung aus der Fruchtfolge.</p>`}<p class="note" style="margin:2px 0 0">Vorjahre fehlen? Unter Schläge › Bearbeiten nachtragen. Anbaupausen sind Faustzahlen (LWK NRW/DLG), GLÖZ 7 ist Pflicht.</p></div>`})()}
${list.length?list.map(m=>{const s=schlag(m.schlagId),g=gaps(m),late=m.erfasst&&diff(m.datum,m.erfasst)>30;return `<div class="entry"><div class="d">${fmtS(m.datum)}<small>${m.datum.slice(0,4)} · EJ ${esc(ejOf(m))}${m.uhrzeit?' · '+esc(m.uhrzeit):''}</small></div>
<div><span class="chip ${m.art==='PSM'?'psm':''}">${ARTEN[m.art]||esc(m.art)}</span> <b>${esc(s?s.name:'unbekannter Schlag')}</b> · ${num(m.flaeche)} ha
<p>${esc(detail(m))}</p><p>${esc([m.anwender,m.maschine].filter(Boolean).join(' · '))}${m.notiz?' — '+esc(m.notiz):''}</p>
${m.art==='PSM'?(g.length?`<span class="chip no">Fehlt: ${g.map(x=>esc(x.label)).join(', ')}</span>`:'<span class="chip ok">kontrollfest</span>'):''}${late?' <span class="chip no">mehr als 30 Tage nach Anwendung erfasst</span>':''}</div>
<div class="acts"><button class="ghost small" data-act="edit" data-id="${esc(m.id)}">Bearbeiten</button><button class="small ${pendingDel===m.id?'danger':'ghost'}" data-act="del" data-id="${esc(m.id)}">${pendingDel===m.id?'Wirklich löschen?':'Löschen'}</button></div></div>`}).join(''):'<div class="empty">Keine Maßnahmen für diese Auswahl.</div>'}`;
}
function detail(m){
  if(m.art==='PSM')return (m.mittel||[]).map(x=>{const mi=mittel(x.mittelId);return mi?mi.name+' '+num(x.menge)+' '+mi.einheit+'/ha':'?'}).join(' + ')+(m.bbch!==''&&m.bbch!=null?' · BBCH '+m.bbch:'')+(m.wasser?' · '+num(m.wasser)+' l Wasser/ha':'');
  if(m.art==='Duengung'&&m.duengerId){const x=dNut(m);return x?`${x.d.name} ${num(m.dmenge)} ${x.d.einheit}/ha · ${num(Math.round(x.nW))} kg N anrechenbar, ${num(Math.round(x.p))} kg P₂O₅`+(m.beschreibung?' · '+m.beschreibung:''):(m.beschreibung||'')}
  return m.beschreibung||'';
}

function vSchlaege(){
  const f=SE;
  return `<h1>Schläge</h1><p class="lead">Lage (FLIK oder Koordinaten) und der EPPO-Code der Kultur sind seit 2026 Pflicht bei jeder Pflanzenschutz-Anwendung. Die Lage kommt bei importierten Schlägen aus der Feldgrenze.</p>
${f?`<div class="card"><h3 style="margin-bottom:12px">${f.id?'Schlag bearbeiten':'Neuer Schlag'}</h3>
${EIGEN?schlagForm(f):`<p class="note" style="margin-top:0">${esc(f.name)} · ${num(f.ha)} ha – ${f.own?(EIGEN?'Schlag':'Schlag aus MyFarm24')+(f.nr?' (Nr. '+esc(f.nr)+')':'')+(f.geo?', Lage aus der Schlaggrenze.':', ohne Schlaggrenze – bitte FLIK eintragen.'):'Name, Größe und Grenze pflegst du in der Karte. Die Lage für die Dokumentation kommt aus der Feldgrenze.'}</p>
<div class="row"><label>FLIK (optional)<input data-se="flik" value="${esc(f.flik)}"></label></div>`}
<div class="row"><label>Kultur<input list="dl-kult" data-se="kultur" value="${esc(f.kultur)}"></label><label>EPPO-Code<input list="dl-eppo" data-se="eppo" value="${esc(f.eppo)}"></label><label>Sorte<input data-se="sorte" value="${esc(f.sorte)}"></label></div>
<div class="ffedit"><b>Fruchtfolge – was stand in den Vorjahren hier?</b><p class="note" style="margin:2px 0 6px">Leer lassen, wenn es aus den Maßnahmen kommen soll (grau vorgeschlagen).</p>
<div class="row">${(()=>{const ej=+ejVon(TODAY,'');let h='';for(let y=ej-5;y<ej;y++){const v=f.id?ffJahr({...f,ff:{}},y):null;h+=`<label>Ernte ${y}<input list="dl-kult" data-ff="${y}" value="${esc((f.ff||{})[y]||'')}" placeholder="${esc(v?v.k:'')}"></label>`}return h})()}</div>
${ffWarn({...f,ff:f.ff||{}},f.kultur,ejVon(TODAY,'')).map(x=>`<p class="ffw${x.hart?' hart':''}">${esc(x.t)}</p>`).join('')}</div>
<label><input type="checkbox" data-se="rot" ${f.rot?'checked':''}>Liegt im nitratbelasteten (roten) Gebiet</label><label><input type="checkbox" data-se="gelb" ${f.gelb?'checked':''}>Liegt im phosphatbelasteten (gelben) Gebiet</label>
<p class="note">EPPO-Codes vor der ersten Kontrolle mit der offiziellen Liste der Behörde abgleichen.</p>
<div class="acts"><button data-act="seSave">Speichern</button><button class="ghost" data-act="seCancel">Abbrechen</button>${EIGEN&&f.id?(S.massnahmen.some(m=>m.schlagId===f.id)||S.dbe.some(d=>d.schlagId===f.id)?'<span class="note">Löschen geht nicht: Zu diesem Schlag gibt es Aufzeichnungen, die aufbewahrt werden müssen.</span>':'<button class="danger" data-act="seDel">Schlag löschen</button>'):''}</div></div>`:EIGEN?schlagNeu():`<p class="note">${S.schlaege.length?'Neue Schläge legst du in der Karte an oder importierst sie dort.':KAPP.felderOk()?'Noch keine Felder in der Karte – dort zuerst die Feldgrenzen importieren.':'Du brauchst zusätzlich das Recht „Felder: alle ansehen“, damit die Schläge hier erscheinen.'}</p>`}
<label>Schlag suchen<input type="search" data-sq value="${esc(SQ)}" placeholder="Name oder Kultur …"></label>
${BULK.size?`<div class="bulk"><b>${BULK.size} Schl${BULK.size>1?'äge':'ag'} ausgewählt</b><div class="row" style="margin-top:8px"><label>Kultur<input list="dl-kult" data-bk="kultur" value="${esc(BK.kultur)}"></label><label>EPPO-Code<input list="dl-eppo" data-bk="eppo" value="${esc(BK.eppo)}" placeholder="wird bei bekannter Kultur ergänzt"></label></div><div class="acts" style="margin:0"><button data-act="bulkApply">Für Auswahl übernehmen</button><button class="ghost" data-act="bulkClear">Auswahl aufheben</button></div></div>`:'<p class="note">Tipp: Haken setzen, um mehreren Schlägen auf einmal die Kultur zuzuweisen.</p>'}
<datalist id="dl-kult">${KULT.map(k=>`<option value="${esc(k)}">`).join('')}</datalist><datalist id="dl-eppo">${EPPO.map(([c,t])=>`<option value="${c}">${t}</option>`).join('')}</datalist>
<div class="card list">${(()=>{const q=SQ.toLowerCase();const L=sorted().filter(s=>!q||(s.name+' '+(s.kultur||'')).toLowerCase().includes(q));return (L.length?`<div class="it" style="padding-top:0"><label style="margin:0"><input type="checkbox" data-bulkall ${L.every(s=>BULK.has(s.id))?'checked':''}>alle ${L.length} angezeigten auswählen</label></div>`:'')+L.map(s=>{const ok=(s.flik||(s.lat&&s.lng))&&s.eppo;return `<div class="it"><label style="margin:0;display:flex;gap:4px;align-items:flex-start;font-weight:400"><input type="checkbox" data-bulk="${esc(s.id)}" ${BULK.has(s.id)?'checked':''} aria-label="${esc(s.name)} auswählen"><span class="tab" style="--c:${cropColor(s)}"><b>${esc(s.name)}</b> · ${num(s.ha)} ha<br><span class="note">${esc(s.kultur||'Kultur fehlt')} ${s.eppo?'('+esc(s.eppo)+')':''} · ${s.flik?'FLIK '+esc(s.flik):s.geo?'Feldgrenze vorhanden':s.lat?'Koordinaten hinterlegt':'keine Lage'}${s.rot?' · rotes Gebiet':''}${s.gelb?' · gelbes Gebiet':''}</span></span></label><div class="acts" style="margin:0">${ok?'<span class="chip ok">vollständig</span>':`<span class="chip no">${!s.eppo?'EPPO fehlt':'Lage fehlt'}</span>`}<button class="ghost small" data-act="seEdit" data-id="${esc(s.id)}">Bearbeiten</button></div></div>`}).join('')||'<p class="note">Kein Schlag gefunden.</p>'})()}</div>`;
}

/* ── Nur eigenständige Kartei: Schläge selbst anlegen, Betriebsdaten ── */
let IMPF=null,BSD=null; /* BSD = noch nicht gespeicherte Eingaben im Betriebsformular */
function setGrenze(s,p){s.punkte=p;const c=p.length>=3?mitte(p):{lat:null,lng:null};s.lat=c.lat;s.lng=c.lng;s.geo=p.length>=3?[p.map(q=>[+q.lng,+q.lat])]:null}
function schlagForm(f){const g=(f.punkte||[]).length>=3;return `<div class="row"><label>Name<input data-se="name" value="${esc(f.name)}" maxlength="80"></label><label>Größe (ha)<input inputmode="decimal" data-se="ha" value="${esc(f.ha)}"></label><label>Schlagnummer (optional)<input data-se="nr" value="${esc(f.nr||'')}"></label></div>
<div class="row"><label>FLIK aus dem Agrarantrag${g?' (optional)':''}<input data-se="flik" value="${esc(f.flik)}" autocapitalize="characters"></label></div>
<p class="note" style="margin-top:0">${g?`Feldgrenze vorhanden (${f.punkte.length} Punkte, ${num(Math.round(KAPP.ha(f.punkte)*100)/100)} ha).`:'Für die Pflanzenschutz-Dokumentation braucht jeder Schlag eine Lage: FLIK eintragen oder Grenze einzeichnen.'}</p>
<div class="acts" style="margin-bottom:14px"><button type="button" class="ghost" data-act="seMalen">${g?'Grenze ändern':'Grenze auf der Karte einzeichnen'}</button>${g?'<button type="button" class="ghost" data-act="seOhne">Grenze entfernen</button>':''}</div>`}
function schlagNeu(){
  if(IMPF){const L=IMPF.neu;return `<div class="card"><h3>${L.length} ${L.length===1?'Schlag':'Schläge'} gefunden</h3><p class="note">${IMPF.doppelt?IMPF.doppelt+' weitere sind schon vorhanden und werden übersprungen. ':''}Bitte kurz prüfen, dann übernehmen. Namen und Kulturen kannst du danach ändern.</p><div class="scroll" style="max-height:300px;overflow:auto"><table><thead><tr><th>Name</th><th>ha</th><th>FLIK</th><th>Kultur</th></tr></thead><tbody>${L.map(f=>`<tr><td>${esc(f.name)}</td><td class="n">${num(Math.round((f.ha||KAPP.ha(f.punkte))*100)/100)}</td><td>${esc(f.flik||'')}</td><td>${esc(f.kultur||'')}</td></tr>`).join('')}</tbody></table></div><div class="acts"><button data-act="impOk" ${L.length?'':'disabled'}>Übernehmen</button><button class="ghost" data-act="impWeg">Abbrechen</button></div></div>`}
  return `<div class="card"><h3>Schläge anlegen</h3><p class="note">Am schnellsten geht es mit den Feldgrenzen aus dem Agrarantrag oder der alten Schlagkartei: als Shapefile (ZIP) oder GeoJSON einlesen. Einzelne Schläge kannst du auch einzeichnen oder nur mit FLIK anlegen.</p><div class="acts"><label class="btn" style="margin:0">Feldgrenzen einlesen<input type="file" accept=".zip,.json,.geojson" id="feldimp" style="display:none"></label><button class="ghost" data-act="seNew">+ Einzelner Schlag</button></div></div>`}
const LAENDER=['Baden-Württemberg','Bayern','Berlin','Brandenburg','Bremen','Hamburg','Hessen','Mecklenburg-Vorpommern','Niedersachsen','Nordrhein-Westfalen','Rheinland-Pfalz','Saarland','Sachsen','Sachsen-Anhalt','Schleswig-Holstein','Thüringen'];
function vBetrieb(){const b={...S.betrieb,...(BSD||{})},liste=k=>BSD&&BSD[k]!=null?BSD[k]:S[k].join('\n');return `<h1>${S.betrieb.name?'Betrieb':'Willkommen in deiner Schlagkartei'}</h1><p class="lead">${S.betrieb.name?'Diese Angaben gelten für die ganze Kartei.':'Trag zuerst deinen Betrieb ein. Danach kommen die Schläge und die Mittel, dann kannst du loslegen.'}</p>
<div class="card"><div class="row"><label>Name des Betriebs<input data-bs="name" value="${esc(b.name)}" maxlength="80"></label><label>Bundesland<select data-bs="land"><option value="">Bitte wählen</option>${LAENDER.map(l=>`<option${b.land===l?' selected':''}>${l}</option>`).join('')}</select></label></div>
<label>Anwender (einer je Zeile, der erste wird vorgeschlagen)<textarea data-bs="anwender" placeholder="Vor- und Nachname">${esc(liste('anwender'))}</textarea></label>
<label>Maschinen (eine je Zeile, freiwillig)<textarea data-bs="maschinen" placeholder="z. B. Traktor + Feldspritze">${esc(liste('maschinen'))}</textarea></label>
<label><input type="checkbox" data-bs="duengung" ${b.duengung!==false?'checked':''}>Auch Düngung und Düngebedarfsermittlung nutzen</label>
<div class="acts"><button data-act="bsSave">Speichern</button></div></div>`}

/* ── Lieferung ins Lager buchen, wahlweise mit Foto vom Etikett ── */
let LF=null; /* {phase:'lesen'|'form', msg, k, name, znr, ende, je, anz, einheit, datum} */
const lfLeer=o=>({phase:'form',msg:'',k:[],name:'',znr:'',ende:'',je:'',anz:'1',einheit:'l',datum:TODAY,...o});
const lfZiel=()=>S.mittel.find(m=>LF.znr?m.znr===LF.znr:!m.znr&&LF.name&&m.name.toLowerCase()===LF.name.trim().toLowerCase());
const lfFaktor=(von,nach)=>von===nach?1:({'ml>l':.001,'l>ml':1000,'g>kg':.001,'kg>g':1000})[von+'>'+nach]||null;
const lfSumme=()=>{const j=pn(LF.je),a=pn(LF.anz);return j>0&&a>0?Math.round(j*a*1e4)/1e4:0};
const lfText=()=>{const n=lfSumme(),z=lfZiel();return (n?`Ins Lager kommen <b>${num(n)} ${esc(LF.einheit)}</b>. `:'')+(z?`„${esc(z.name)}“ ist schon angelegt, die Menge wird dazugerechnet.`:LF.name.trim()?'Das Mittel wird neu angelegt.':'')};
async function scanFoto(datei){if(!S.bvl.list.length){toast('Die BVL-Liste ist noch nicht geladen. Bitte gleich noch einmal versuchen.');return}
  const lf=LF=lfLeer({phase:'lesen',msg:'Foto wird geöffnet …'});render();
  try{if(!window.etikettLesen)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='ocr/etikett.js';s.onload=ok;s.onerror=()=>{s.remove();no(new Error('Der Scanner konnte nicht geladen werden. Beim ersten Mal braucht er Internet.'))};document.head.append(s)});
    const e=await etikettLesen(datei,S.bvl.list,m=>{if(LF===lf){lf.msg=m;const x=$('#lfmsg');if(x)x.textContent=m}});
    if(LF!==lf)return;LF=lfLeer({k:e.k,je:e.menge?num(e.menge):'',einheit:e.einheit||'l'});
    if(e.k.length&&e.k[0].sicher&&!(e.k[1]&&e.k[1].sicher))lfWahl(e.k[0]);
    LF.msg=!e.k.length?'Auf dem Foto wurde kein Mittel erkannt. Am besten klappt es, wenn der Name oder die Zulassungsnummer groß, gerade und ohne Spiegelung im Bild ist. Du kannst den Namen auch unten eintippen.':LF.znr?'Erkannt an der Zulassungsnummer. Bitte kurz mit dem Kanister vergleichen.':'Welches Mittel ist es? Bitte antippen und die Zulassungsnummer mit dem Kanister vergleichen.';
    if(e.k.length)LF.msg+=e.menge?' Schau auch, ob der Inhalt stimmt.':' Den Inhalt trägst du selbst ein.';
  }catch(err){if(LF!==lf)return;LF=lfLeer({msg:err&&err.message||'Das Foto konnte nicht gelesen werden.'})}
  render()}
function lfWahl(x){LF.name=x.name;LF.znr=x.znr;LF.ende=x.ende||'';const z=lfZiel();if(z&&!LF.je)LF.einheit=z.einheit||'l'}
function vLieferung(){
  if(LF.phase==='lesen')return `<div class="card"><h3>Etikett wird gelesen</h3><p class="note" id="lfmsg" role="status">${esc(LF.msg)}</p><div class="acts"><button class="ghost" data-act="lfWeg">Abbrechen</button></div></div>`;
  return `<div class="card"><h3>Lieferung ins Lager</h3>${LF.msg?`<p class="note" role="status">${esc(LF.msg)}</p>`:''}
${LF.k.length?`<div class="acts" style="margin-bottom:14px">${LF.k.map((x,i)=>`<button class="${x.znr===LF.znr?'':'ghost'}" aria-pressed="${x.znr===LF.znr}" data-act="lfNimm" data-i="${i}">${esc(x.name)} · ${esc(x.znr)}</button>`).join('')}</div>`:''}
<div class="row"><label>Mittel<input data-lf="name" list="dl-lf" value="${esc(LF.name)}" autocomplete="off"></label><datalist id="dl-lf">${S.bvl.list.map(x=>`<option value="${esc(x[0])}">${esc(x[1])}</option>`).join('')}</datalist><label>Zulassungsnummer<input data-lf="znr" value="${esc(LF.znr)}"></label></div>
<div class="row"><label>Inhalt je Kanister<input inputmode="decimal" data-lf="je" value="${esc(LF.je)}"></label><label>Einheit<select data-lf="einheit">${['l','kg','g','ml'].map(u=>`<option${LF.einheit===u?' selected':''}>${u}</option>`).join('')}</select></label><label>Anzahl<input inputmode="numeric" data-lf="anz" value="${esc(LF.anz)}"></label><label>Geliefert am<input type="date" data-lf="datum" value="${esc(LF.datum)}"></label></div>
<p class="note" id="lftxt">${lfText()}</p>
<div class="acts"><button data-act="lfOk">Ins Lager buchen</button><button class="ghost" data-act="lfWeg">Abbrechen</button></div></div>`}
function lfBuchen(){if(!darfKartei(true)){toast('Du darfst die Kartei nur ansehen.');return}const name=LF.name.trim(),n=lfSumme();if(!name){toast('Bitte das Mittel auswählen oder eintippen');return}if(!n){toast('Bitte Inhalt und Anzahl eintragen');return}
  let m=lfZiel(),neu=!m;const alt=m&&{zugang:m.zugang,lief:m.lief};
  if(neu)m={id:uid(),name,znr:LF.znr.trim(),typ:'',einheit:LF.einheit,wz:null,zeit:false,zugang:0,auflagen:'',ende:LF.ende||''};
  const f=lfFaktor(LF.einheit,m.einheit);if(!f){toast(`„${m.name}“ wird in ${m.einheit} geführt. Bitte die Menge in ${m.einheit} eintragen.`);return}
  const menge=Math.round(n*f*1e4)/1e4;m.zugang=Math.round(((pn(m.zugang)||0)+menge)*1e4)/1e4;m.lief=[...(m.lief||[]),{d:LF.datum||TODAY,menge}];if(neu)S.mittel.push(m);LF=null;
  save(`${num(menge)} ${m.einheit} ${m.name} ins Lager gebucht`,()=>{if(neu)S.mittel.splice(S.mittel.findIndex(x=>x.id===m.id),1);else{const o=mittel(m.id);if(o){o.zugang=alt.zugang;if(alt.lief)o.lief=alt.lief;else delete o.lief}}save('Buchung zurückgenommen')})}

function vMittel(){
  const f=ME;
  return `<h1>Mittel & Lager</h1><p class="lead">Der Verbrauch wird aus den erfassten Anwendungen automatisch abgebucht. Zulassungsnummer, Wartezeit und Auflagen stehen in der <a href="https://psm-zulassung.bvl.bund.de/psm/jsp/" target="_blank" rel="noopener">BVL-Datenbank</a>.</p>
${bvlPanel()}
${f?`<div class="card"><h3 style="margin-bottom:12px">${f.id?'Mittel bearbeiten':'Neues Mittel'}</h3>
<div class="row"><label>Handelsname<input data-me="name" list="dl-bvl" value="${esc(f.name)}" autocomplete="off"><span class="note" id="bvlhint" style="font-weight:400">${f.ende?'Zulassung bis '+fmt(f.ende):S.bvl.list.length?'Tippen – Vorschläge aus der BVL-Liste':''}</span></label><datalist id="dl-bvl">${S.bvl.list.map(x=>`<option value="${esc(x[0])}">${esc(x[1])}</option>`).join('')}</datalist><label>Zulassungsnummer<input data-me="znr" value="${esc(f.znr)}"></label><label>Wirkbereich<input list="dl-typ" data-me="typ" value="${esc(f.typ)}"></label></div>
<datalist id="dl-typ"><option value="Herbizid"><option value="Fungizid"><option value="Insektizid"><option value="Wachstumsregler"><option value="Molluskizid"></datalist>
<div class="row"><label>Einheit<select data-me="einheit">${['l','kg','g','ml'].map(u=>`<option${f.einheit===u?' selected':''}>${u}</option>`).join('')}</select></label><label>Wartezeit (Tage)<input inputmode="numeric" data-me="wz" value="${esc(f.wz??'')}" placeholder="leer = keine / F"></label><label>Zugang gesamt<input inputmode="decimal" data-me="zugang" value="${esc(f.zugang??'')}"></label></div>
<label>Auflagen<input data-me="auflagen" value="${esc(f.auflagen)}" placeholder="z. B. NW605-1, NT102"></label>
<label><input type="checkbox" data-me="zeit" ${f.zeit?'checked':''}>Anwendung auf bestimmte Tageszeiten beschränkt – Uhrzeit wird Pflicht</label>
<div class="acts"><button data-act="meSave">Speichern</button><button class="ghost" data-act="meCancel">Abbrechen</button>${f.id&&!psmAll().some(m=>(m.mittel||[]).some(x=>x.mittelId===f.id))?'<button class="danger" data-act="meDel">Mittel löschen</button>':''}</div></div>`:LF?vLieferung():`<div class="acts" style="margin-bottom:14px"><label class="btn foto" style="margin:0">Etikett fotografieren<input type="file" accept="image/*" capture="environment" id="lffoto" style="display:none"></label><label class="btn" style="margin:0">Foto auswählen<input type="file" accept="image/*" id="lfbild" style="display:none"></label><button class="ghost" data-act="lfNeu">+ Lieferung</button><button class="ghost" data-act="meNew">+ Mittel anlegen</button></div>`}
<div class="card list">${S.mittel.map(m=>{const u=used(m.id),z=pn(m.zugang)||0,r=z-u,p=z>0?Math.max(0,Math.min(100,r/z*100)):0;return `<div class="it"><div><b>${esc(m.name)}</b> <span class="chip">${esc(m.typ||'–')}</span><br>${bieneBadge(bieneOf(m))} <span class="note">Zul.-Nr. ${esc(m.znr||'fehlt')} · Wartezeit ${pn(m.wz)>0?num(m.wz)+' Tage':(()=>{const d=detOf(m);return d&&d.w?'je Kultur laut BVL':'keine/F'})()}${(()=>{const d=detOf(m);return d&&d.t?' · NB6621: Uhrzeit Pflicht':d&&d.m?' · NB6623: Uhrzeit bei Tankmischung':m.zeit?' · Uhrzeit Pflicht':''})()}${(()=>{const d=detOf(m);if(!d||!d.w)return '';const W=Object.entries(d.w).filter(([k])=>S.schlaege.some(x=>x.eppo===k||(EGRP[x.eppo]||[]).includes(k))).map(([k,t])=>(EPPO.find(e=>e[0]===k)||[k,KGRP[k]||k])[1]+' '+t+' T');return W.length?'<br>Wartezeit: '+esc(W.join(' · ')):''})()}${(()=>{const d=detOf(m);if(!d||!d.b)return '';const B=Object.entries(d.b).filter(([k])=>S.schlaege.some(x=>x.eppo===k||(EGRP[x.eppo]||[]).includes(k))).map(([k,r])=>(EPPO.find(e=>e[0]===k)||[k,KGRP[k]||k])[1]+' '+r[0]+'–'+r[1]);return B.length?'<br>BBCH: '+esc(B.join(' · ')):''})()}${(()=>{const d=detOf(m);if(!d||!d.a)return '';const nw=d.a.filter(a=>/^NW/.test(a[0])&&a[1]!=null).map(a=>a[1]),nt=[...new Set(d.a.filter(a=>/^NT/.test(a[0])).map(a=>a[0]))];return '<br>Abstände: '+(nw.length?'Gewässer bis '+num(Math.max(...nw))+' m':'')+(nw.length&&nt.length?' · ':'')+(nt.length?esc(nt.join(', ')):'')})()}</span>${m.ende?(m.ende<TODAY?` <span class="chip no">Zulassung abgelaufen ${fmt(m.ende)} – Aufbrauchfrist prüfen</span>`:diff(TODAY,m.ende)<180?` <span class="chip no">Zulassung endet ${fmt(m.ende)}</span>`:''):''}
<div class="meter ${r<0||p<15?'low':''}"><i style="width:${p}%"></i></div><span class="note">Bestand ${num(r)} ${esc(m.einheit)} (Zugang ${num(z)}, verbraucht ${num(u)})${(m.lief||[]).length?`<br>Letzte Lieferung: ${num(m.lief[m.lief.length-1].menge)} ${esc(m.einheit)} am ${fmt(m.lief[m.lief.length-1].d)}`:''}</span></div><div class="acts" style="margin:0"><button class="ghost small" data-act="lfNeu" data-id="${esc(m.id)}">+ Lieferung</button><button class="ghost small" data-act="meEdit" data-id="${esc(m.id)}">Bearbeiten</button></div></div>`}).join('')||'<p class="note">Noch keine Mittel.</p>'}</div>`;
}

function exportRows(){
  return psmAll().filter(m=>(!EX.jahr||ejOf(m)===EX.jahr)&&(!EX.schlag||m.schlagId===EX.schlag)).sort((a,b)=>a.datum.localeCompare(b.datum))
  .flatMap(m=>{const s=schlag(m.schlagId)||{};return (m.mittel||[]).filter(x=>x.mittelId).map(x=>{const mi=mittel(x.mittelId)||{};const fl=pn(m.flaeche);
  return [m.anwender,mi.name,mi.znr,m.datum,m.uhrzeit||'',pn(x.menge),mi.einheit,fl!=null&&pn(x.menge)!=null?+(pn(x.menge)*fl).toFixed(3):'',fl,s.name,s.flik||'',s.lat??'',s.lng??'',m.kultur||s.kultur,m.eppo||eppoOf(m.kultur)||s.eppo,m.bbch??'',m.wasser??'',m.maschine||'']})});
}
const HEAD=['Anwender','Pflanzenschutzmittel','Zulassungsnummer','Datum','Uhrzeit','Aufwand je ha','Einheit','Gesamtmenge','Behandelte Fläche (ha)','Schlag','FLIK','Breitengrad','Längengrad','Kultur','EPPO-Code','BBCH','Wassermenge (l/ha)','Maschine'];
function toCSV(rows,head=HEAD){const c=v=>{v=v==null?'':typeof v==='number'?String(v).replace('.',','):String(v);return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};return '﻿'+[head,...rows].map(r=>r.map(c).join(';')).join('\r\n')}
function vExport(){
  const years=[...new Set(S.massnahmen.map(ejOf))].sort().reverse();
  const rows=exportRows(),bad=psmAll().filter(m=>(!EX.jahr||ejOf(m)===EX.jahr)&&gaps(m).length).length;
  return `<h1>Export für Kontrolle und Behörde</h1><p class="lead">Maschinenlesbare CSV-Datei (Semikolon, UTF-8) mit allen Angaben nach § 11 PflSchG und DVO (EU) 2023/564 – eine Zeile je Mittel und Anwendung. Öffnet sich auch in Excel.</p>
<div class="filters"><label>Erntejahr<select data-ex="jahr"><option value="">Alle Erntejahre</option>${years.map(y=>`<option${EX.jahr===y?' selected':''}>${y}</option>`).join('')}</select></label><label>Schlag<select data-ex="schlag"><option value="">Alle Schläge</option>${sorted().map(s=>`<option value="${esc(s.id)}"${EX.schlag===s.id?' selected':''}>${esc(snm(s))}</option>`).join('')}</select></label></div>
${bad?`<div class="banner">${bad} Anwendung${bad>1?'en haben':' hat'} noch Lücken – vor der Abgabe im Journal ergänzen.</div>`:''}
<div class="acts" style="margin-bottom:14px">${DL?'<button data-act="csvSave">CSV-Datei speichern</button>':''}<button class="${DL?'ghost':''}" data-act="csvCopy">CSV kopieren</button></div>
<div class="card scroll"><table><thead><tr>${HEAD.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td class="${typeof v==='number'?'n':''}">${esc(typeof v==='number'?num(v):v)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${HEAD.length}">Keine Anwendungen im Zeitraum.</td></tr>`}</tbody></table></div>
${exOut?`<label>Zum Kopieren markieren<textarea readonly style="min-height:120px;font-size:13px">${esc(exOut)}</textarea></label>`:''}
${mitDueng()?`<h2 style="margin-top:30px">Düngung</h2><div class="card"><p class="note" style="margin-top:0">Düngebedarfsermittlungen mit Rechenweg und betrieblicher Gesamtsumme sowie alle Düngemaßnahmen mit Nährstoffen – für das gewählte Jahr. Aufbewahrung: sieben Jahre.</p><div class="acts"><button class="ghost" data-act="csvDbe">Düngebedarfsermittlung (CSV)</button><button class="ghost" data-act="csvDue">Düngemaßnahmen (CSV)</button></div></div>`:''}
<h2 style="margin-top:30px">Sicherung</h2><div class="card"><p class="note" style="margin-top:0">Die komplette Kartei als JSON zum Aufbewahren (Pflanzenschutz mindestens drei, Düngung sieben Jahre). ${EIGEN?'Über „Einspielen“ holst du eine Sicherung zurück. Vorhandene Einträge mit gleicher Kennung werden dabei überschrieben.':'Über „Einspielen“ übernimmst du auch die Daten aus der Schlagkartei in Claude – Schläge werden über die Feld-ID aus dem Export der Feldgrenzen zugeordnet.'}</p>
<div class="acts">${DL?'<button class="ghost" data-act="jsonSave">Sicherung speichern</button>':''}<button class="ghost" data-act="jsonCopy">Sicherung kopieren</button><label class="btn" style="margin:0;background:transparent;color:var(--ink);border:1.5px solid var(--line)">${EIGEN?'Sicherung einspielen':'Sicherung oder Claude-Kartei einspielen'}<input type="file" accept=".json,application/json" id="imp" style="display:none"></label></div></div>`;
}

/* ===== Düngung nach DüV (Anlage 3, 4, 7) ===== */
const KD=[
 {k:'WW_AB',n:'Winterweizen A/B',e:'TRZAW',ert:80,bed:230,g:'g',p:0.80,ps:1.04},
 {k:'WW_C',n:'Winterweizen C',e:'TRZAW',ert:80,bed:210,g:'g',p:0.80,ps:1.04},
 {k:'WW_E',n:'Winterweizen E',e:'TRZAW',ert:80,bed:260,g:'g',p:0.80,ps:1.04},
 {k:'WG',n:'Wintergerste',e:'HORVW',ert:70,bed:180,g:'g',p:0.80,ps:1.01},
 {k:'WR',n:'Winterroggen',e:'SECCW',ert:70,bed:170,g:'g',p:0.80,ps:1.07},
 {k:'WT',n:'Wintertriticale',e:'',ert:70,bed:190,g:'g',p:0.80,ps:1.07},
 {k:'SG',n:'Sommergerste',e:'',ert:50,bed:140,g:'g',p:0.80,ps:1.04},
 {k:'HA',n:'Hafer',e:'AVESA',ert:55,bed:130,g:'g',p:0.80,ps:1.13},
 {k:'RA',n:'Winterraps',e:'BRSNW',ert:40,bed:200,g:'r',p:1.80,ps:2.48},
 {k:'KM',n:'Körnermais',e:'ZEAMX',ert:90,bed:200,g:'g',p:0.80,ps:1.00},
 {k:'SM',n:'Silomais',e:'ZEAMX',ert:450,bed:200,g:'s',p:0.16,ps:0.16},
 {k:'ZR',n:'Zuckerrübe',e:'BEAVA',ert:650,bed:170,g:'z',p:0.10,ps:0.18},
 {k:'KA',n:'Kartoffel',e:'SOLTU',ert:450,bed:180,g:'k',p:0.14,ps:0.15}];
const T3={r:[5,10,15],g:[10,10,15],s:[50,10,15],z:[100,10,15],k:[50,10,10]};
const VF=[['0','Getreide, Mais, Kartoffel, Gemüse ohne Kohl',0],['raps','Raps, Körnerleguminosen, Kohlgemüse',10],['feldgras','Feldgras',10],['brache','Rotationsbrache ohne Leguminosen / Zuckerrüben ohne Blattbergung',10],['gruen','Grünland, Dauerbrache, Luzerne, Klee, Kleegras, Brache mit Leguminosen',20]];
const ZF=[['','keine Zwischenfrucht',0],['nl_ab','Nichtleguminosen, abgefroren',0],['nl_fr','Nichtleguminosen, nicht abgefroren, im Frühjahr eingearbeitet',20],['nl_he','Nichtleguminosen, nicht abgefroren, im Herbst eingearbeitet',0],['le_ab','Leguminosen, abgefroren',10],['le_fr','Leguminosen, nicht abgefroren, im Frühjahr eingearbeitet',40],['le_he','Leguminosen, nicht abgefroren, im Herbst eingearbeitet',10],['fl_n','Futterleguminosen mit Nutzung',10],['and_n','andere Zwischenfrüchte mit Nutzung',0]];
const MW=[['sg','Schweinegülle',70,70],['rg','Rindergülle',60,60],['grf','Gärrückstand flüssig',60,60],['grs','Gärrückstand fest',30,30],['sf','Schweinefestmist',30,30],['rf','Rinder-/Schaf-/Ziegenfestmist',25,25],['gef','Geflügel-/Kaninchenfestmist',30,30],['htk','Hühnertrockenkot',60,60],['sj','Schweinejauche',90,90],['rj','Rinderjauche',90,90],['ko','Sonstige Komposte',5,5],['gko','Grünschnittkompost',3,3]];
const DUENGER0=[
 {id:'d_gs',name:'Schweinegülle (eigene)',typ:'org',mw:'sg',einheit:'m³',n:'',nh4:'',p:'',quelle:'Werte aus aktueller Gülleanalyse eintragen'},
 {id:'d_kas',name:'KAS 27 % N',typ:'min',mw:'',einheit:'dt',n:27,nh4:'',p:0,quelle:''},
 {id:'d_hst',name:'Harnstoff 46 % N',typ:'min',mw:'',einheit:'dt',n:46,nh4:'',p:0,quelle:''},
 {id:'d_ass',name:'ASS 26 % N, 13 % S',typ:'min',mw:'',einheit:'dt',n:26,nh4:'',p:0,quelle:''},
 {id:'d_dap',name:'DAP 18/46',typ:'min',mw:'',einheit:'dt',n:18,nh4:'',p:46,quelle:''}];
if(!Array.isArray(S.dbe))S.dbe=[];
if(!S.bvl||!Array.isArray(S.bvl.list))S.bvl={stand:'',list:[]};

const duenger=id=>S.duenger.find(d=>d.id===id);
const isGruen=s=>!!s&&(s.nutz==='gruen'||/grünland|wiese|weide/i.test(s.kultur||''));
const isFrei=s=>!!s&&(['still','baeume','wald'].includes(s.nutz)||/stillleg|weihnacht|tanne|wald/i.test(s.kultur||''));
const kdFor=s=>{if(!s)return '';const k=String(s.kultur||'').toLowerCase();const byName=KD.find(c=>k&&(c.n.toLowerCase()===k||k.startsWith(c.n.toLowerCase().split(' ')[0])&&c.e&&c.e===s.eppo));if(byName)return byName.k;const byE=KD.find(c=>c.e&&c.e===s.eppo);return byE?byE.k:''};
const DJ0=EJ0;

function dbeCalc(d){
  const c=KD.find(x=>x.k===d.kultur);if(!c)return null;
  const rows=[[`N-Bedarfswert ${c.n} bei ${c.ert} dt/ha (Tab. 2)`,c.bed]];let n=c.bed;
  const e5=pn(d.ertrag);
  if(e5!=null&&e5!==c.ert){const [u,zu,ab]=T3[c.g],df=e5-c.ert;const k=Math.round(df>0?Math.min(40,df/u*zu):df/u*ab);rows.push([`Ertragskorrektur, Ø 5 Jahre ${num(e5)} dt/ha (Tab. 3)`,k]);n+=k}
  const sub=(l,v)=>{v=pn(v)||0;if(v){rows.push([l,-v]);n-=v}};
  sub('Nmin 0–90 cm',d.nmin);
  if(d.humos)sub('Humusgehalt über 4 % (Tab. 6)',20);
  const vf=VF.find(x=>x[0]===d.vf);if(vf)sub('Vorfrucht: '+vf[1]+' (Tab. 7)',vf[2]);
  const zf=ZF.find(x=>x[0]===d.zf);if(zf)sub('Zwischenfrucht: '+zf[1]+' (Tab. 7)',zf[2]);
  const org=pn(d.orgVj);if(org)sub(`10 % der org. Düngung im Vorjahr (${num(org)} kg N ges./ha)`,Math.round(org*0.1));
  sub('Verfügbarer N aus Herbstdüngung',d.herbst);
  if(n<0)n=0;
  const eP=e5??c.ert,pf=d.stroh?c.ps:c.p;
  return {n:Math.round(n),rows,p:Math.round(eP*pf),pRow:`${num(eP)} dt/ha × ${num(pf)} kg P₂O₅/dt (${d.stroh?'Korn + Stroh abgefahren':'nur Hauptprodukt'}, Anlage 7)`,kn:c.n};
}
function dNut(m){
  const d=duenger(m.duengerId),q=pn(m.dmenge);if(!d||q==null)return null;
  const nG=(pn(d.n)||0)*q,nh=(pn(d.nh4)||0)*q,p=(pn(d.p)||0)*q;let nW=nG,pct=100;
  if(d.typ==='org'){const w=MW.find(x=>x[0]===d.mw);pct=w?(isGruen(schlag(m.schlagId))?w[3]:w[2]):0;nW=Math.max(nh,nG*pct/100)}
  return {nG,nW,p,pct,d,ok:pn(d.n)!=null};
}
const dbeOf=(sid,j)=>S.dbe.find(x=>x.schlagId===sid&&x.jahr===j);
const dueAll=()=>S.massnahmen.filter(m=>m.art==='Duengung');
function konto(sid,j,skip){let nW=0,p=0,nG=0;dueAll().filter(m=>m.schlagId===sid&&ejOf(m)===j&&m.id!==skip).forEach(m=>{const x=dNut(m);if(x){nW+=x.nW;p+=x.p;nG+=x.nG}});return {nW,p,nG}}
function orgVorjahr(sid,j){let t=0;dueAll().filter(m=>m.schlagId===sid&&ejOf(m)===String(+j-1)).forEach(m=>{const x=dNut(m);if(x&&x.d.typ==='org')t+=x.nG});return Math.round(t)}
function sperrHinweis(m){
  const s=schlag(m.schlagId),d=duenger(m.duengerId);if(!m.datum||!d||!(pn(d.n)>0))return '';
  const md=m.datum.slice(5),fest=/festmist|kompost|trockenkot/i.test((MW.find(x=>x[0]===d.mw)||[])[1]||'');
  if(fest&&(md>='12-01'||md<='01-15'))return 'Sperrfrist für Festmist und Kompost (1.12.–15.1.)';
  if(isGruen(s)&&(md>='11-01'||md<='01-31'))return 'Sperrfrist Grünland (1.11.–31.1.)';
  if(!isGruen(s)&&(md>='10-02'||md<='01-31'))return 'Sperrfrist Ackerland nach Ernte der Hauptfrucht bis 31.1. – Ausnahmen bis 1.10. nur für bestimmte Kulturen';
  return '';
}
function duengPanel(){
  const s=schlag(F.schlagId),j=String(F.ej||ejVon(F.datum,F.art)),x=dNut({duengerId:F.duengerId,dmenge:F.dmenge,schlagId:F.schlagId});
  const L=[];
  if(!s)return '<h3>Nährstoffe</h3><p class="note">Schlag wählen, dann zeige ich den Stand gegenüber der Düngebedarfsermittlung.</p>';
  const db=dbeOf(s.id,j),k=konto(s.id,j,F.id);
  let h='<h3 style="margin-bottom:10px">Nährstoffe dieser Gabe</h3>';
  if(x){h+=`<ul class="chk"><li><span>N gesamt</span><b style="margin-left:auto">${num(Math.round(x.nG))} kg/ha</b></li><li><span>N anrechenbar${x.d.typ==='org'?' (mind. '+x.pct+' %, Anlage 3)':''}</span><b style="margin-left:auto">${num(Math.round(x.nW))} kg/ha</b></li><li><span>P₂O₅</span><b style="margin-left:auto">${num(Math.round(x.p))} kg/ha</b></li></ul>`;if(!x.ok)L.push(['no','Für '+x.d.name+' fehlen die Nährstoffgehalte – unter „Düngung“ eintragen'])}
  else h+='<p class="note">Dünger und Menge je ha wählen.</p>';
  if(isFrei(s))L.push(['y','Für Stilllegung und Weihnachtsbäume gilt keine Düngebedarfsermittlung – auf Stilllegungsflächen ist Düngung in der Regel nicht erlaubt.']);
  else if(!db)L.push(['no',`Für ${s.name} gibt es noch keine Düngebedarfsermittlung ${j}. Sie muss vor der ersten Düngung vorliegen.`]);
  else{const tot=k.nW+(x?x.nW:0),pc=db.calc.n?tot/db.calc.n*100:999;h+=`<p style="margin:14px 0 4px"><b>N-Konto ${esc(s.name)} ${j}:</b> ${num(Math.round(tot))} von ${num(db.calc.n)} kg N/ha</p><div class="meter ${pc>100?'low':''}" style="width:100%"><i style="width:${Math.min(100,pc)}%"></i></div>`;
    if(pc>110)L.push(['no','Düngebedarf um mehr als 10 % überschritten – nicht zulässig']);else if(pc>100)L.push(['no','Düngebedarf überschritten – nur bis 10 % und nur bei nachträglich eingetretenen Umständen erlaubt (§ 3 Abs. 3 DüV)']);else L.push(['y',`Noch ${num(Math.round(db.calc.n-tot))} kg N/ha bis zum Düngebedarf`])}
  const sp=sperrHinweis({datum:F.datum,schlagId:F.schlagId,duengerId:F.duengerId});if(sp)L.push(['no',sp+' – bitte prüfen']);
  heHinweise({id:F.id,datum:F.datum,schlagId:F.schlagId,duengerId:F.duengerId,dmenge:F.dmenge},x).forEach(z=>L.push(z));
  return h+(L.length?`<ul class="chk" style="margin-top:12px">${L.map(([c,t])=>`<li><span class="s ${c}">${c==='y'?'✓':'!'}</span><span>${esc(t)}</span></li>`).join('')}</ul>`:'');
}

let DE=null,DG=null,DJ=DJ0,BVLP=null;
function vDuengung(){
  const yrs=[...new Set([DJ0,String(+DJ0-1),...S.dbe.map(d=>d.jahr),...dueAll().map(ejOf)])].sort().reverse();
  const acker=sorted().filter(s=>!isGruen(s)&&!isFrei(s));
  const withD=sorted().map(s=>({s,d:dbeOf(s.id,DJ)})).filter(x=>x.d);
  const sumN=withD.reduce((t,x)=>t+x.d.calc.n*(pn(x.s.ha)||0),0),sumP=withD.reduce((t,x)=>t+x.d.calc.p*(pn(x.s.ha)||0),0);
  const usedN=sorted().reduce((t,s)=>t+konto(s.id,DJ).nW*(pn(s.ha)||0),0);
  const missing=acker.filter(s=>!dbeOf(s.id,DJ));
  const opt=(arr,sel)=>arr.map(([v,t])=>`<option value="${esc(v)}"${String(v)===String(sel??'')?' selected':''}>${esc(t)}</option>`).join('');
  const c=DE?dbeCalc(DE):null;
  return `<h1>Düngung ${esc(DJ)}: ${withD.length} Düngebedarfsermittlung${withD.length===1?'':'en'} erstellt</h1>
<p class="lead">N- und P-Düngebedarf nach § 4 und Anlage 4 DüV je Schlag, mit nachvollziehbarer Berechnung. Jede Düngung unter „Erfassen“ wird gegen den Bedarf gebucht.</p>
<div class="filters" style="max-width:340px"><label>Erntejahr<select data-dj>${yrs.map(y=>`<option${y===DJ?' selected':''}>${y}</option>`).join('')}</select></label></div>
<div class="kpis"><div class="kpi"><strong>${num(Math.round(sumN))} kg</strong><small>N-Düngebedarf Betrieb (Gesamtsumme)</small></div><div class="kpi"><strong>${num(Math.round(sumP))} kg</strong><small>P₂O₅-Düngebedarf Betrieb</small></div><div class="kpi"><strong>${num(Math.round(usedN))} kg</strong><small>N anrechenbar ausgebracht</small></div><div class="kpi ${missing.length?'warn':'ok'}"><strong>${missing.length}</strong><small>Ackerschläge ohne Ermittlung</small></div></div>
${hePanel()}
${DE?`<div class="grid2"><div class="card"><h3 style="margin-bottom:12px">${DE.id?'Ermittlung bearbeiten':'Neue Düngebedarfsermittlung'}</h3>
<div class="row"><label>Schlag<select data-de="schlagId">${opt([['','Schlag wählen'],...sorted().map(s=>[s.id,snm(s)+' – '+num(s.ha)+' ha'])],DE.schlagId)}</select></label><label>Erntejahr<input data-de="jahr" inputmode="numeric" value="${esc(DE.jahr)}"></label><label>Ermittelt am<input type="date" data-de="datum" value="${esc(DE.datum)}"></label></div>
<div class="row"><label>Kultur (Anlage 4 Tab. 2)<select data-de="kultur">${opt([['','Kultur wählen'],...KD.map(k=>[k.k,k.n+' – '+k.bed+' kg N bei '+k.ert+' dt'])],DE.kultur)}</select></label><label>Ø Ertrag letzte 5 Jahre (dt/ha)<input inputmode="decimal" data-de="ertrag" value="${esc(DE.ertrag)}"></label></div>
<div class="row"><label>Nmin 0–90 cm (kg N/ha)<input inputmode="decimal" data-de="nmin" value="${esc(DE.nmin)}" placeholder="Analyse oder Richtwert der Landesstelle"></label><label>Herkunft Nmin<input data-de="nminQ" value="${esc(DE.nminQ)}" placeholder="z. B. eigene Probe, LLH-Richtwert"></label></div>
<label>Vorfrucht<select data-de="vf">${opt(VF.map(v=>[v[0],v[1]+' (−'+v[2]+')']),DE.vf)}</select></label>
<label>Zwischenfrucht<select data-de="zf">${opt(ZF.map(v=>[v[0],v[1]+(v[0]?' (−'+v[2]+')':'')]),DE.zf)}</select></label>
<div class="row"><label>Org. Düngung Vorjahr (kg N ges./ha)<input inputmode="decimal" data-de="orgVj" value="${esc(DE.orgVj)}"></label><label>Verfügbarer N aus Herbstdüngung (kg/ha)<input inputmode="decimal" data-de="herbst" value="${esc(DE.herbst)}"></label></div>
${DE.schlagId?`<p class="note" style="margin-top:-6px">Laut Kartei ${+DE.jahr-1}: ${num(orgVorjahr(DE.schlagId,DE.jahr))} kg N ges./ha organisch. <button class="linkb" data-act="deOrg">übernehmen</button></p>`:''}
<label><input type="checkbox" data-de="humos" ${DE.humos?'checked':''}>Humusgehalt über 4 %</label>
${inHessen()&&schlag(DE.schlagId)&&schlag(DE.schlagId).rot?'<p class="note">Rotes Gebiet: Die Kürzung um 20 % gilt für die Summe aller roten Schläge – siehe Kasten „Hessen“.</p>':''}
<label><input type="checkbox" data-de="stroh" ${DE.stroh?'checked':''}>Stroh bzw. Nebenprodukt wird abgefahren (für P)</label>
<div class="row"><label>P₂O₅-Gehalt Boden (mg/100 g)<input inputmode="decimal" data-de="pBoden" value="${esc(DE.pBoden)}"></label><label>Datum Bodenprobe<input type="date" data-de="pDatum" value="${esc(DE.pDatum)}"></label></div>
<div class="acts"><button data-act="deSave">Ermittlung speichern</button><button class="ghost" data-act="deCancel">Abbrechen</button>${DE.id?'<button class="danger" data-act="deDel">Löschen</button>':''}</div></div>
<aside class="card" id="decalc">${calcPanel(c)}</aside></div>`:`<div class="acts" style="margin-bottom:14px"><button data-act="deNew">+ Düngebedarfsermittlung</button></div>`}
<h2 style="margin-top:22px">Schläge ${esc(DJ)}</h2>
<div class="card list">${sorted().filter(s=>!isFrei(s)).map(s=>{const d=dbeOf(s.id,DJ),k=konto(s.id,DJ),pc=d&&d.calc.n?k.nW/d.calc.n*100:0;
 return `<div class="it"><div class="tab" style="--c:${cropColor(s)};flex:1 1 220px"><b>${esc(s.name)}</b> · ${num(s.ha)} ha<br><span class="note">${d?esc(d.calc.kn)+' · Bedarf '+num(d.calc.n)+' kg N, '+num(d.calc.p)+' kg P₂O₅ je ha · ausgebracht '+num(Math.round(k.nW))+' kg N/ha':isGruen(s)?'Grünland – Ermittlung nach Tab. 9–12 bitte separat':'noch keine Ermittlung'}</span>${d?`<div class="meter ${pc>100?'low':''}"><i style="width:${Math.min(100,pc)}%"></i></div>`:''}</div><button class="ghost small" data-act="${d?'deEdit':'deFor'}" data-id="${esc(d?d.id:s.id)}">${d?'Bearbeiten':'Ermitteln'}</button></div>`}).join('')}</div>
<h2 style="margin-top:28px">Düngemittel</h2>
${DG?`<div class="card"><div class="row"><label>Name<input data-dg="name" value="${esc(DG.name)}"></label><label>Art<select data-dg="typ">${opt([['org','organisch'],['min','mineralisch']],DG.typ)}</select></label><label>Einheit<select data-dg="einheit">${opt(['m³','t','dt','kg'].map(u=>[u,u]),DG.einheit)}</select></label></div>
${DG.typ==='org'?`<label>Ausgangsstoff (Mindestwirksamkeit Anlage 3)<select data-dg="mw">${opt([['','wählen'],...MW.map(w=>[w[0],w[1]+' – '+w[2]+' %'])],DG.mw)}</select></label>`:''}
<div class="row"><label>kg N gesamt je ${esc(DG.einheit)}<input inputmode="decimal" data-dg="n" value="${esc(DG.n)}"></label>${DG.typ==='org'?`<label>kg NH₄-N je ${esc(DG.einheit)}<input inputmode="decimal" data-dg="nh4" value="${esc(DG.nh4)}"></label>`:''}<label>kg P₂O₅ je ${esc(DG.einheit)}<input inputmode="decimal" data-dg="p" value="${esc(DG.p)}"></label></div>
<label>Herkunft der Werte<input data-dg="quelle" value="${esc(DG.quelle)}" placeholder="z. B. Analyse LUFA"></label>${DG.typ==='org'?`<label>Datum der Analyse<input type="date" data-dg="analyseDatum" value="${esc(DG.analyseDatum||'')}"></label>`:''}
<div class="acts"><button data-act="dgSave">Speichern</button><button class="ghost" data-act="dgCancel">Abbrechen</button>${DG.id&&!dueAll().some(m=>m.duengerId===DG.id)?'<button class="danger" data-act="dgDel">Löschen</button>':''}</div></div>`:'<div class="acts" style="margin-bottom:14px"><button data-act="dgNew">+ Düngemittel</button></div>'}
<div class="card list">${S.duenger.map(d=>`<div class="it"><div><b>${esc(d.name)}</b> <span class="chip">${d.typ==='org'?'organisch':'mineralisch'}</span><br><span class="note">${pn(d.n)==null?'<span style="color:var(--red)">Nährstoffgehalte fehlen</span>':`je ${esc(d.einheit)}: ${num(d.n)} kg N${d.typ==='org'?', '+num(d.nh4)+' kg NH₄-N':''}, ${num(d.p)} kg P₂O₅`}${d.quelle?' · '+esc(d.quelle):''}${d.analyseDatum?' · Analyse vom '+fmt(d.analyseDatum):''}</span></div><button class="ghost small" data-act="dgEdit" data-id="${esc(d.id)}">Bearbeiten</button></div>`).join('')}</div>
<details class="card" style="margin-top:20px"><summary><b>Was die Berechnung abdeckt – und was nicht</b></summary><p class="note">Abgedeckt: N-Düngebedarf Ackerland nach Anlage 4 Tab. 2, 3, 6, 7 und 10 % der organischen Vorjahresdüngung; P₂O₅ als Abfuhr nach Anlage 7. Anrechnung organischer Dünger mit mindestens den Werten aus Anlage 3, mindestens aber dem NH₄-N.</p><p class="note">Nicht abgedeckt: Grünland und Feldfutter (Tab. 9–12), Gemüse, Zuschläge für P in niedrigen Gehaltsklassen nach Landesempfehlung, die betriebliche Durchschnittsregel im nitratbelasteten Gebiet (hier vereinfacht je Schlag minus 20 %) und landesspezifische Abweichungen der hessischen Ausführungsverordnung. Vor der ersten Kontrolle einmal mit dem LLH-Programm DBEdoku gegenrechnen.</p></details>`;
}
function calcPanel(c){
  if(!c)return '<h3>Berechnung</h3><p class="note">Kultur wählen, dann erscheint hier die Rechnung Schritt für Schritt.</p>';
  return `<h3 style="margin-bottom:10px">Berechnung</h3><ul class="chk">${c.rows.map(([l,v])=>`<li><span>${esc(l)}</span><b style="margin-left:auto;white-space:nowrap">${v>0&&l.indexOf('Bedarfswert')<0?'+':''}${num(v)}</b></li>`).join('')}</ul>
<div class="verdict ok" style="margin-top:12px">N-Düngebedarf: ${num(c.n)} kg N/ha</div><p class="note" style="margin:0 0 6px">P₂O₅-Düngebedarf: <b>${num(c.p)} kg/ha</b><br>${esc(c.pRow)}</p>${pn(DE.pBoden)>20?'<p class="note">Boden über 20 mg P₂O₅/100 g: Düngung höchstens bis zur Abfuhr.</p>':''}`;
}

/* ===== Hessen (HeAVDüV) ===== */
if(!S.he)S.he={zusatz:false};
const heOn=()=>inHessen()&&!!(S.he&&S.he.zusatz);
const orgJahr=(sid,j)=>{let t=0;dueAll().filter(m=>m.schlagId===sid&&m.datum.startsWith(j)).forEach(m=>{const x=dNut(m);if(x&&x.d.typ==='org'&&!/^(rf|sf)$/.test(x.d.mw))t+=x.nG});return t};
function heHinweise(m,x){
  const s=schlag(m.schlagId),d=x&&x.d,L=[];if(!s||!d||!m.datum)return L;
  const md=m.datum.slice(5),j=m.datum.slice(0,4);
  if(!isGruen(s)&&md>='07-01'&&md<='10-01'&&(x.nG>60||(d.typ==='org'&&(pn(d.nh4)||0)*(pn(m.dmenge)||0)>30)))L.push(['no','Herbstdüngung nach der Ernte: höchstens 60 kg N gesamt bzw. 30 kg NH₄-N je ha und nur zu Winterraps, Wintergerste nach Getreide, Zwischenfrucht oder Feldfutter (§ 6 Abs. 9 DüV)']);
  if(!heOn())return L;
  if(s.rot){
    if(isGruen(s)&&(md>='10-01'||md<='01-31'))L.push(['no','Rotes Gebiet: Grünland Sperrfrist 1.10.–31.1.']);
    if(d.typ==='org'&&/^(rf|sf)$/.test(d.mw)&&(md>='11-01'||md<='01-31'))L.push(['no','Rotes Gebiet: Festmist von Huf- und Klauentieren gesperrt 1.11.–31.1.']);
    if(!isGruen(s)&&md>='07-01'&&md<='10-01')L.push(['no','Rotes Gebiet: keine Herbstdüngung zu Wintergerste und Zwischenfrüchten ohne Futternutzung; zu Winterraps nur bei Nmin bis 45 kg N/ha (0–60 cm)']);
    if(!isGruen(s)&&d.typ==='org'&&!/^(rf|sf)$/.test(d.mw)){const t=orgJahr(s.id,j)-(m.id?(()=>{const o=S.massnahmen.find(y=>y.id===m.id);const ox=o&&o.datum.startsWith(j)?dNut(o):null;return ox&&ox.d.typ==='org'?ox.nG:0})():0)+x.nG;if(t>130)L.push(['no',`Rotes Gebiet: ${num(Math.round(t))} kg N gesamt aus organischen Düngern – Obergrenze 130 kg/ha Ackerland`])}
  }
  if((s.rot||s.gelb)&&d.typ==='org'){const a=d.analyseDatum;if(!a)L.push(['no','Rotes/gelbes Gebiet: Wirtschaftsdünger muss untersucht sein (N, NH₄-N, P₂O₅) – Analysedatum fehlt']);else if(diff(a,m.datum)>730)L.push(['no','Rotes/gelbes Gebiet: Analyse des Wirtschaftsdüngers ist älter als zwei Jahre'])}
  return L;
}
function hePanel(){
  const j=DJ,lf=S.schlaege.reduce((t,s)=>t+(pn(s.ha)||0),0);
  const dl=`${+j+1}-03-31`,left=diff(TODAY,dl);
  let nAll=0,pAll=0,orgAll=0;S.schlaege.forEach(s=>{const k=konto(s.id,j);nAll+=k.nG*(pn(s.ha)||0);pAll+=k.p*(pn(s.ha)||0);dueAll().filter(m=>m.schlagId===s.id&&m.datum.startsWith(j)).forEach(m=>{const x=dNut(m);if(x&&x.d.typ==='org')orgAll+=x.nG*(pn(s.ha)||0)})});
  const org170=lf?orgAll/lf:0;
  const red=sorted().filter(s=>s.rot&&!isFrei(s)),yel=S.schlaege.filter(s=>s.gelb).length;
  let rotHtml='';
  if(heOn()&&red.length){
    let bed=0,ist=0,nGes=0,nMin=0,ha=0;const over=[];
    red.forEach(s=>{const h=pn(s.ha)||0,d=dbeOf(s.id,j),k=konto(s.id,j);ha+=h;if(d)bed+=d.calc.n*h;ist+=k.nW*h;
      let mi=0;dueAll().filter(m=>m.schlagId===s.id&&m.datum.startsWith(j)).forEach(m=>{const x=dNut(m);if(x){nGes+=x.nG*h;if(x.d.typ==='min'){nMin+=x.nG*h;mi+=x.nG}}});
      if(!isGruen(s)&&orgJahr(s.id,j)>130)over.push(s.name)});
    const ausn=ha&&nGes/ha<160&&nMin/ha<=80,grenze=ausn?bed:bed*0.8;
    rotHtml=`<h3 style="margin:16px 0 6px">Rote Gebiete (${red.length} ${red.length===1?'Schlag':'Schläge'}, ${num(Math.round(ha*100)/100)} ha)</h3>
<ul class="chk"><li><span>Düngebedarf rote Schläge, Summe</span><b style="margin-left:auto">${num(Math.round(bed))} kg N</b></li>
<li><span>${ausn?'Ausnahme greift (Ø unter 160 kg N gesamt, höchstens 80 kg mineralisch) – keine Kürzung':'Obergrenze nach 20 % Kürzung'}</span><b style="margin-left:auto">${num(Math.round(grenze))} kg N</b></li>
<li><span class="s ${ist>grenze?'n':'y'}">${ist>grenze?'!':'✓'}</span><span>Anrechenbar ausgebracht: ${num(Math.round(ist))} kg N</span></li>
${over.length?`<li><span class="s n">!</span><span>Über 130 kg N gesamt organisch je ha Ackerland: ${over.map(esc).join(', ')}</span></li>`:''}</ul>`}
  return `<div class="card">${inHessen()?`<h3>Hessen</h3>
<p class="note" style="margin:6px 0 10px">Die Zusatzauflagen für rote und gelbe Gebiete nach der hessischen Ausführungsverordnung sind seit 16.01.2026 ausgesetzt und werden bis auf Weiteres nicht kontrolliert. Alle übrigen Regeln der DüV gelten weiter.</p>
<label><input type="checkbox" data-he="zusatz" ${heOn()?'checked':''}>Zusatzauflagen für rote/gelbe Gebiete trotzdem prüfen (z. B. falls die Aussetzung endet)</label>`:`<h3>Düngeverordnung</h3>
<p class="note" style="margin:6px 0 10px">Geprüft werden die bundesweiten Regeln. Die Zusatzauflagen ${S.betrieb.land?'für '+esc(S.betrieb.land):'deines Bundeslands'} in roten und gelben Gebieten prüft die Kartei <b>nicht</b> – bitte bei der Landwirtschaftskammer bzw. dem Landesamt nachsehen.</p>`}
<ul class="chk"><li><span class="s ${left<0?'n':'y'}">${left<0?'!':'✓'}</span><span>Jahresdokumentation ${esc(j)} (Gesamtsumme Düngebedarf und aufgebrachte Nährstoffe) bis ${fmt(dl)}${left>=0?' – noch '+left+' Tage':''}. Aufgebracht bisher: ${num(Math.round(nAll))} kg N gesamt, ${num(Math.round(pAll))} kg P₂O₅.</span></li>
<li><span class="s ${org170>170?'n':'y'}">${org170>170?'!':'✓'}</span><span>Organischer N im Betriebsdurchschnitt: ${num(Math.round(org170))} von höchstens 170 kg N/ha (${num(Math.round(lf))} ha LF laut Kartei – doppelte Schläge verfälschen den Wert)</span></li>
<li><span class="s y">i</span><span>Befreiung von Bedarfsermittlung und Dokumentation nur unter 30 ha LF (mit belasteten Flächen unter 15 ha) und ohne fremde Wirtschaftsdünger${lf>=30?' – trifft hier nicht zu':''}</span></li>
<li><span class="s y">i</span><span>${red.length} ${red.length===1?'Schlag':'Schläge'} als rotes, ${yel} als gelbes Gebiet markiert. ${inHessen()?'Lage prüfen im <a href="https://geobox-i.de/GBV-HE/" target="_blank" rel="noopener">GeoBox-Viewer Hessen</a> (Layer „Düngeverordnung“), markieren':'Markieren'} unter „Schläge“.</span></li></ul>
${rotHtml}</div>`;
}

/* ===== BVL-Import ===== */
function parseBVL(txt,name){
  let rows=[];txt=txt.replace(/^﻿/,'');
  if(/\.json$/i.test(name)||/^\s*[\[{]/.test(txt)){const j=JSON.parse(txt);rows=Array.isArray(j)?j:Array.isArray(j.items)?j.items:(Object.values(j).find(Array.isArray)||[])}
  else{const lines=txt.split(/\r?\n/).filter(l=>l.trim());const del=(lines[0].match(/;/g)||[]).length>=(lines[0].match(/,/g)||[]).length?';':',';
    const sp=l=>{const out=[];let cur='',q=false;for(let i=0;i<l.length;i++){const ch=l[i];if(q){if(ch==='"'&&l[i+1]==='"'){cur+='"';i++}else if(ch==='"')q=false;else cur+=ch}else if(ch==='"')q=true;else if(ch===del){out.push(cur);cur=''}else cur+=ch}out.push(cur);return out};
    const hd=sp(lines[0]);rows=lines.slice(1).map(l=>{const v=sp(l),o={};hd.forEach((h,i)=>o[h.trim()]=v[i]);return o})}
  rows=rows.filter(r=>r&&typeof r==='object');if(!rows.length)throw new Error('leer');
  const keys=Object.keys(rows[0]);const g=re=>keys.find(k=>re.test(k))||'';
  return {rows,keys,map:{name:g(/mittelname/i)||g(/name/i),znr:g(/^kennr|kennnummer|zulassungsn|zul_?nr|^znr/i),ende:g(/zul_?ende|ende|ablauf/i)}};
}
function bvlPanel(){
  const b=S.bvl;
  if(BVLP){const m=BVLP.map,sel=k=>`<select data-bm="${k}"><option value="">– keine –</option>${BVLP.keys.map(x=>`<option${m[k]===x?' selected':''}>${esc(x)}</option>`).join('')}</select>`;
    return `<div class="card"><h3>${num(BVLP.rows.length)} Einträge gelesen – Spalten zuordnen</h3><div class="row" style="margin-top:10px"><label>Mittelname${sel('name')}</label><label>Zulassungsnummer${sel('znr')}</label><label>Zulassungsende${sel('ende')}</label></div>
<div class="scroll"><table><thead><tr><th>Mittelname</th><th>Zulassungsnr.</th><th>Zulassungsende</th></tr></thead><tbody>${BVLP.rows.slice(0,4).map(r=>`<tr><td>${esc(r[m.name])}</td><td>${esc(r[m.znr])}</td><td>${esc(r[m.ende])}</td></tr>`).join('')}</tbody></table></div>
<div class="acts"><button data-act="bvlTake" ${m.name&&m.znr?'':'disabled'}>Als Mittelliste übernehmen</button><button class="ghost" data-act="bvlCancel">Abbrechen</button></div></div>`}
  return `<div class="card"><h3>BVL-Zulassungsliste</h3><p class="note" style="margin:6px 0 10px">${b.list.length?`${num(b.list.length)} zugelassene Mittel ${b.quelle==='auto'?'– automatisch von der BVL-Schnittstelle, Stand '+fmt(b.stand)+'. Wird monatlich aktualisiert.':'aus einer eingelesenen Datei vom '+fmt(b.stand)+'.'} Beim Anlegen eines Mittels einfach den Namen tippen – Zulassungsnummer und Zulassungsende werden übernommen.`:'Die BVL-Liste ist noch nicht da. Sie wird monatlich automatisch abgerufen (GitHub Action „BVL-Mittelliste“) – beim ersten Mal die Action einmal von Hand starten. Notfalls kannst du hier auch eine Datei einlesen.'}</p>
<label class="btn" style="margin:0;background:transparent;color:var(--ink);border:1.5px solid var(--line);display:inline-flex">${b.list.length?'Andere Datei einlesen':'BVL-Datei einlesen'}<input type="file" accept=".json,.csv,.txt,application/json,text/csv" id="bvlimp" style="display:none"></label></div>`;
}
const bvlFind=n=>{n=String(n||'').trim().toLowerCase();return n?S.bvl.list.find(x=>x[0].toLowerCase()===n):null};
const normDate=v=>{v=String(v||'').trim();let m=v.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return m[0];m=v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:''};

/* Ereignisse */
ROOT_ON('input',e=>{
  const t=e.target,d=t.dataset;
  if(t.id==='qtext'){QT=t.value;return}
  if(d.bs){BSD={...(BSD||{}),[d.bs]:t.type==='checkbox'?t.checked:t.value};return}
  if(d.bbn!=null){BBN[d.bbn]=t.value;return}
  if(d.f){F[d.f]=t.value;if(d.f==='bbch'){const tx=$('#bbchTx');if(tx)tx.textContent=bbchText(F.kultur||(schlag(F.schlagId)||{}).kultur,t.value)}if(d.f==='datum'&&!F.ejHand){F.ej='';const e=$('[data-f="ej"]');if(e)e.value=ejVon(t.value,F.art)}if(d.f==='ej')F.ejHand=true;if(d.f==='duengerId'){render();return}if(d.f==='schlagId'){const s=schlag(t.value);if(s&&!F.flaeche){F.flaeche=String(s.ha);const fi=$('[data-f="flaeche"]');if(fi)fi.value=F.flaeche}}upCheck()}
  else if(d.mr!=null){F.mittel[+d.mr][d.mk]=t.value;if(d.mk==='mittelId'){render();return}upCheck()}
  else if(d.se){SE[d.se]=t.type==='checkbox'?t.checked:t.value}
  else if(d.ff){SE.ff={...(SE.ff||{})};const v=t.value.trim();if(v)SE.ff[d.ff]=v;else delete SE.ff[d.ff]}
  else if(d.he){S.he[d.he]=t.checked;save(t.checked?'Zusatzauflagen werden geprüft':'Zusatzauflagen werden nicht geprüft')}
  else if(d.de){DE[d.de]=t.type==='checkbox'?t.checked:t.value;if(d.de==='schlagId'){const s=schlag(t.value);if(s){DE.kultur=DE.kultur||kdFor(s);const o=orgVorjahr(s.id,DE.jahr);if(o&&!DE.orgVj)DE.orgVj=String(o)}render();return}if(d.de==='kultur'){render();return}const c=$('#decalc');if(c)c.innerHTML=calcPanel(dbeCalc(DE))}
  else if(d.dg){DG[d.dg]=t.value;if(d.dg==='typ'||d.dg==='einheit'){render();return}}
  else if(d.dj!=null){DJ=t.value;render()}
  else if(d.bm){BVLP.map[d.bm]=t.value;render()}
  else if(d.bk!=null){BK[d.bk]=t.value;if(d.bk==='kultur'&&!BK.eppo){const c=eppoFor(t.value);if(c){BK.eppo=c;const e=$('[data-bk="eppo"]');if(e)e.value=c}}}
  else if(d.sq!=null){SQ=t.value;clearTimeout(window._sq);window._sq=setTimeout(()=>{render();const i=$('[data-sq]');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},250)}
  else if(d.bulk!=null){t.checked?BULK.add(d.bulk):BULK.delete(d.bulk);render()}
  else if(d.bulkall!=null){const q=SQ.toLowerCase();sorted().filter(s=>!q||(s.name+' '+(s.kultur||'')).toLowerCase().includes(q)).forEach(s=>t.checked?BULK.add(s.id):BULK.delete(s.id));render()}
  else if(d.lf){LF[d.lf]=t.value;if(d.lf==='name'){const x=bvlFind(t.value);LF.znr=x?x[1]:'';LF.ende=x?x[2]||'':'';const z=$('[data-lf="znr"]');if(z)z.value=LF.znr}if(d.lf==='znr'){LF.znr=t.value.trim();LF.ende=(S.bvl.list.find(x=>x[1]===LF.znr)||[])[2]||''}const y=$('#lftxt');if(y)y.innerHTML=lfText()}
  else if(d.me){ME[d.me]=t.type==='checkbox'?t.checked:t.value;if(d.me==='name'){const b=bvlFind(t.value);if(b){ME.znr=b[1];ME.ende=b[2]||'';const z=$('[data-me="znr"]');if(z)z.value=b[1];const e=$('#bvlhint');if(e)e.textContent=b[2]?'Zulassung bis '+fmt(b[2]):'Aus BVL-Liste übernommen'}}}
  else if(d.jf){JF[d.jf]=t.value;if(d.jf!=='q'){render()}else{clearTimeout(window._jq);window._jq=setTimeout(()=>{render();const i=$('[data-jf="q"]');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},250)}}
  else if(d.ex){EX[d.ex]=t.value;exOut='';render()}
});
ROOT_ON('change',e=>{
  const t=e.target;
  if(t.dataset.me&&t.type==='checkbox')ME.zeit=t.checked;
  if((t.id==='lffoto'||t.id==='lfbild')&&t.files[0]){scanFoto(t.files[0]);return}
  if(t.id==='feldimp'&&t.files[0]){KAPP.einlesen(t.files[0]).then(L=>{const da=x=>S.schlaege.some(s=>s.name.toLowerCase()===x.name.toLowerCase()&&Math.abs((pn(s.ha)||0)-(x.ha||KAPP.ha(x.punkte)))<.05);IMPF={neu:L.filter(x=>!da(x)),doppelt:L.filter(da).length};render()}).catch(err=>toast(err&&err.message||'Die Datei konnte nicht gelesen werden'));return}
  if(t.id==='bvlimp'&&t.files[0]){const f=t.files[0],r=new FileReader();r.onload=()=>{try{BVLP=parseBVL(r.result,f.name);render()}catch(err){toast('Die Datei konnte nicht gelesen werden – bitte JSON oder CSV der BVL-Mittelliste wählen.')}};r.readAsText(f);return}
  if(t.id==='imp'&&t.files[0]){const r=new FileReader();r.onload=()=>{try{const d=JSON.parse(r.result);if(!Array.isArray(d.schlaege)||!Array.isArray(d.massnahmen))throw 0;
    const map={};let ohne=0;
    d.schlaege.filter(x=>x.own||Array.isArray(x.punkte)).forEach(x=>{const p=Array.isArray(x.punkte)?x.punkte:[],c=p.length>=3?mitte(p):{lat:null,lng:null};const s={id:x.id,own:true,nr:x.nr||'',name:x.name,ha:+x.ha||0,punkte:p,nutz:'acker',flik:x.flik||'',lat:c.lat,lng:c.lng,kultur:x.kultur||'',eppo:x.eppo||'',sorte:x.sorte||'',rot:!!x.rot,gelb:!!x.gelb,ff:x.ff&&typeof x.ff==='object'?x.ff:{},geo:p.length>=3?[p.map(q=>[+q.lng,+q.lat])]:null};const i3=S.schlaege.findIndex(y=>y.id===s.id);if(i3>=0)S.schlaege[i3]=s;else S.schlaege.push(s);map[x.id]=x.id});
    d.schlaege.filter(x=>!(x.own||Array.isArray(x.punkte))).forEach(x=>{const jd=x.jd?'jd-'+String(x.jd).replace(/[^\w-]/g,''):null;const t2=(jd&&schlag(jd))||schlag(x.id)||S.schlaege.find(y=>y.name===x.name);if(!t2){ohne++;return}map[x.id]=t2.id;ATTRK.forEach(k=>{if(x[k]!==undefined&&x[k]!==null&&x[k]!=='')t2[k]=x[k]})});
    const add=(c,arr,fix)=>(arr||[]).forEach(x=>{const y=fix?fix(clean(x)):clean(x);if(!y||!y.id)return;const i2=S[c].findIndex(z=>z.id===y.id);if(i2>=0)S[c][i2]=y;else S[c].push(y)});
    let weg=0;const zu=x=>{x.schlagId=map[x.schlagId]||null;if(!x.schlagId){weg++;return null}return x};
    add('mittel',d.mittel);add('duenger',d.duenger);add('massnahmen',d.massnahmen,zu);add('dbe',d.dbe,zu);
    if(Array.isArray(d.anwender))S.anwender=[...new Set([...S.anwender,...d.anwender])];if(Array.isArray(d.maschinen))S.maschinen=[...new Set([...S.maschinen,...d.maschinen])];if(d.he)S.he=d.he;if(EIGEN&&d.betrieb&&!S.betrieb.name)S.betrieb={...S.betrieb,...d.betrieb};
    if(d.bvl&&Array.isArray(d.bvl.list)&&d.bvl.list.length&&!S.bvl.list.length)S.bvl={stand:d.bvl.stand||TODAY,list:d.bvl.list,quelle:'manuell'};
    save(`Übernommen: ${Object.keys(map).length} Schläge zugeordnet`+(ohne?`, ${ohne} ohne passendes Feld`:'')+(weg?`, ${weg} Einträge ohne Schlag übersprungen`:''))}catch(err){toast('Diese Datei ist keine gültige Sicherung der Schlagkartei.')}};r.readAsText(t.files[0])}
});
function upCheck(){const c=$('#checkbox');if(c)c.innerHTML=checkPanel()}
async function copyText(txt,label){try{await navigator.clipboard.writeText(txt);exOut='';toast(label+' kopiert')}catch(e){exOut=txt;render();toast('Kopieren nicht erlaubt – Text unten markieren')}}
async function saveFile(name,data){try{await DL.save({filename:name,data});toast('Datei gespeichert')}catch(e){toast('Speichern abgebrochen')}}

ROOT_ON('click',e=>{
  const kv=e.target.closest('[data-kv]');if(kv){e.preventDefault();go(kv.dataset.kv);return}
  const b=e.target.closest('[data-act]');if(!b)return;
  const a=b.dataset.act,id=b.dataset.id;
  if(a!=='del')pendingDel=null;
  if(a==='undo'){const u=TOAST_UNDO;toast('');if(u)u();return}
  if(a==='showSchlag'){JF={...JF,schlag:id,jahr:'',art:''};go('journal');return}
  if(a==='art'){F.art=b.dataset.v;render();return}
  if(a==='multiOn'){F.multi=F.schlagId?[F.schlagId]:[];multiSync(F);render();return}
  if(a==='multiOff'){const f=F.multi[0]||'';F.multi=null;F.schlagId=f;F.flaeche=f?String(schlag(f).ha):'';render();return}
  if(a==='mkult'){const k=b.dataset.v,L=sorted().filter(s=>kultName(s)===k).map(s=>s.id),all=L.every(id=>F.multi.includes(id));F.multi=all?F.multi.filter(id=>!L.includes(id)):[...new Set([...F.multi,...L])];multiSync(F);render();return}
  if(a==='mschl'){const id=b.dataset.v;F.multi=F.multi.includes(id)?F.multi.filter(x=>x!==id):[...F.multi,id];multiSync(F);render();return}
  if(a==='mtog'){const n=b.dataset.v,L=mListe(F.maschine);F.maschine=(L.includes(n)?L.filter(x=>x!==n):[...L,n]).join(' + ');const i=$('#vKartei input[data-f=maschine]');if(i)i.value=F.maschine;b.classList.toggle('on');b.setAttribute('aria-pressed',b.classList.contains('on'));return}
  if(a==='madd'){F.mittel.push({mittelId:'',menge:''});render();return}
  if(a==='mdel'){F.mittel.splice(+b.dataset.i,1);render();return}
  if(a==='resetF'){const wasEdit=!!F.id;F=blankF();if(wasEdit)go('journal');else render();return}
  if(a==='saveM'&&F.multi&&!F.id){
    if(!F.multi.length||!F.datum){toast('Bitte Datum und mindestens einen Schlag wählen');return}
    const ids=[...F.multi],grp=uid(),base={...F,multi:null};let gs=0;
    ids.forEach(id=>{const s=schlag(id);F={...base,id:null,schlagId:id,flaeche:String(s.ha),mittel:base.mittel.map(x=>({...x}))};if(baueM(grp))gs++});
    const n=ids.length;F=blankF();QT='';aiNote='';
    save(`${n} Einträge gespeichert`+(gs?` – bei ${gs} fehlen noch Pflichtangaben`:' – alle kontrollfest'));return}
  if(a==='saveM'){
    if(!F.schlagId||!F.datum){toast('Bitte mindestens Datum und Schlag angeben');return}
    const wasOld=!!S.massnahmen.find(x=>x.id===F.id),g=baueM(null);F=blankF();QT='';aiNote='';
    if(wasOld)go('journal');
    save(g?'Gespeichert – '+g+' Pflichtangabe'+(g>1?'n fehlen':' fehlt')+' noch':'Gespeichert – kontrollfest');return}
  if(a==='edit'){const m=S.massnahmen.find(x=>x.id===id);if(!m)return;F={...blankF(),...JSON.parse(JSON.stringify(m))};F.flaeche=m.flaeche??'';F.ej=ejOf(m);F.ejHand=!!m.ej;F.dmenge=m.dmenge??'';F.duengerId=m.duengerId||'';F.bbch=m.bbch??'';F.wasser=m.wasser??'';if(!F.mittel||!F.mittel.length)F.mittel=[{mittelId:'',menge:''}];go('erfassen');if(view==='erfassen')render();return}
  if(a==='del'){if(pendingDel!==id){pendingDel=id;render();return}const i=S.massnahmen.findIndex(x=>x.id===id);if(i<0)return;const [rm]=S.massnahmen.splice(i,1);pendingDel=null;save('Eintrag gelöscht',()=>{S.massnahmen.splice(i,0,rm);save('Eintrag wiederhergestellt')});return}
  if(a==='pick'){pick(id);return}
  if(a==='kvoll'){kVoll(!KVOLL);return}
  if(a==='bbchG'){bbchGuide(F.kultur||(schlag(F.schlagId)||{}).kultur,(v,c)=>{F.bbch=String(+v);const i=$('[data-f="bbch"]');if(i)i.value=F.bbch;const tx=$('#bbchTx');if(tx)tx.textContent=bbchText(F.kultur||(schlag(F.schlagId)||{}).kultur,F.bbch,c)},F.bbch);return}
  if(a==='bbnG'){const x=bbchGruppen().find(g=>g.key===id);if(x)bbchGuide(x.kultur,v=>{BBN[id]=String(+v);render()},BBN[id]);return}
  if(a==='bbnOk'){const x=bbchGruppen().find(g=>g.key===id),v=pn(BBN[id]);if(!x)return;if(v==null||v<0||v>99){toast('Bitte ein BBCH-Stadium zwischen 0 und 99 eingeben.');return}
    x.ms.forEach(m=>{m.bbch=v});delete BBN[id];save(`BBCH ${v} bei ${x.ms.length} Eintr${x.ms.length>1?'ägen':'ag'} nachgetragen`);render();return}
  if(a==='newHere'){const s=schlag(id);F=blankF();F.schlagId=id;F.flaeche=s?String(s.ha):'';go('erfassen');return}
  if(a==='seGo'){NEXT_SE={...schlag(id)};go('schlaege');return}
  if(a==='bulkClear'){BULK.clear();render();return}
  if(a==='bulkApply'){const k=BK.kultur.trim(),e=(BK.eppo.trim()||eppoFor(k)).toUpperCase();if(!k&&!e){toast('Bitte Kultur oder EPPO-Code angeben');return}const old=S.schlaege.filter(s=>BULK.has(s.id)).map(s=>({id:s.id,kultur:s.kultur,eppo:s.eppo}));S.schlaege.forEach(s=>{if(BULK.has(s.id)){if(k)s.kultur=k;if(e)s.eppo=e}});const n=BULK.size;BULK.clear();BK={kultur:'',eppo:''};save(n+' Schläge aktualisiert',()=>{old.forEach(o=>Object.assign(schlag(o.id),o));save('Änderung zurückgenommen')});return}
  if(a==='deNew'||a==='deFor'){const s=a==='deFor'?schlag(id):null,o=s?orgVorjahr(s.id,DJ):0;DE={id:null,schlagId:s?s.id:'',jahr:DJ,datum:TODAY,kultur:s?kdFor(s):'',ertrag:'',nmin:'',nminQ:'',vf:'0',zf:'',orgVj:o?String(o):'',herbst:'',humos:false,rot:false,stroh:false,pBoden:'',pDatum:''};render();R0.scrollIntoView({block:'start'});return}
  if(a==='deEdit'){const d=S.dbe.find(x=>x.id===id);if(d){DE=JSON.parse(JSON.stringify(d));render();R0.scrollIntoView({block:'start'})}return}
  if(a==='deCancel'){DE=null;render();return}
  if(a==='deOrg'){DE.orgVj=String(orgVorjahr(DE.schlagId,DE.jahr));render();return}
  if(a==='deSave'){const c=dbeCalc(DE);if(!DE.schlagId||!c||!/^\d{4}$/.test(String(DE.jahr))){toast('Bitte Schlag, Düngejahr und Kultur angeben');return}const dup=S.dbe.find(x=>x.schlagId===DE.schlagId&&x.jahr===String(DE.jahr)&&x.id!==DE.id);if(dup){toast('Für diesen Schlag gibt es '+DE.jahr+' schon eine Ermittlung – bitte die bearbeiten');return}const rec={...DE,jahr:String(DE.jahr),id:DE.id||uid(),calc:{n:c.n,p:c.p,rows:c.rows,pRow:c.pRow,kn:c.kn},gespeichert:TODAY};const o=S.dbe.find(x=>x.id===rec.id);if(o)Object.assign(o,rec);else S.dbe.push(rec);DJ=rec.jahr;DE=null;save('Düngebedarf gespeichert: '+c.n+' kg N/ha');return}
  if(a==='deDel'){const i=S.dbe.findIndex(x=>x.id===DE.id);const [rm]=S.dbe.splice(i,1);DE=null;save('Ermittlung gelöscht',()=>{S.dbe.splice(i,0,rm);save('Ermittlung wiederhergestellt')});return}
  if(a==='dgNew'){DG={id:null,name:'',typ:'org',mw:'',einheit:'m³',n:'',nh4:'',p:'',quelle:''};render();return}
  if(a==='dgEdit'){DG={...duenger(id)};render();return}
  if(a==='dgCancel'){DG=null;render();return}
  if(a==='dgSave'){if(!DG.name.trim()){toast('Bitte einen Namen eingeben');return}if(DG.typ==='org'&&!DG.mw){toast('Bitte den Ausgangsstoff wählen – er bestimmt die Mindestwirksamkeit');return}const d={...DG,name:DG.name.trim(),n:pn(DG.n),nh4:pn(DG.nh4),p:pn(DG.p),id:DG.id||uid()};const o=duenger(d.id);if(o)Object.assign(o,d);else S.duenger.push(d);DG=null;save('Düngemittel gespeichert');return}
  if(a==='dgDel'){const i=S.duenger.findIndex(x=>x.id===DG.id);const [rm]=S.duenger.splice(i,1);DG=null;save('Düngemittel gelöscht',()=>{S.duenger.splice(i,0,rm);save('Düngemittel wiederhergestellt')});return}
  if(a==='bvlCancel'){BVLP=null;render();return}
  if(a==='bvlTake'){const m=BVLP.map,seen=new Set(),L=[];BVLP.rows.forEach(r=>{const n=String(r[m.name]??'').trim(),z=String(r[m.znr]??'').trim();if(!n||!z||seen.has(n+'|'+z))return;seen.add(n+'|'+z);L.push([n,z,m.ende?normDate(r[m.ende]):''])});L.sort((x,y)=>x[0].localeCompare(y[0],'de'));const old=S.bvl;S.bvl={stand:TODAY,list:L,quelle:'manuell'};S.mittel.forEach(mi=>{const b=L.find(x=>x[1]===mi.znr);if(b)mi.ende=b[2]});BVLP=null;save(num(L.length)+' Mittel aus den BVL-Daten übernommen',()=>{S.bvl=old;save('BVL-Daten zurückgesetzt')});return}
  if(a==='csvDbe'){const R=S.dbe.filter(d=>!EX.jahr||d.jahr===EX.jahr).map(d=>{const s=schlag(d.schlagId)||{},vf=VF.find(x=>x[0]===d.vf),zf=ZF.find(x=>x[0]===d.zf);return [d.jahr,s.name,pn(s.ha),d.calc.kn,d.datum,pn(d.ertrag),pn(d.nmin),d.nminQ||'',vf?vf[1]:'',zf?zf[1]:'',d.humos?'ja':'nein',pn(d.orgVj),pn(d.herbst),d.rot?'ja':'nein',d.calc.n,Math.round(d.calc.n*(pn(s.ha)||0)),d.calc.p,Math.round(d.calc.p*(pn(s.ha)||0)),d.calc.rows.map(r=>r[0]+': '+r[1]).join(' | ')]});const sN=R.reduce((t,r)=>t+r[15],0),sP=R.reduce((t,r)=>t+r[17],0);R.push(['Gesamtsumme Betrieb','','','','','','','','','','','','','','',sN,'',sP,'']);const csv=toCSV(R,['Düngejahr','Schlag','Fläche (ha)','Kultur','Ermittelt am','Ø Ertrag 5 Jahre (dt/ha)','Nmin (kg N/ha)','Herkunft Nmin','Vorfrucht','Zwischenfrucht','Humus > 4 %','Org. N Vorjahr (kg N/ha)','N aus Herbstdüngung (kg/ha)','Nitratbelastetes Gebiet','N-Düngebedarf (kg N/ha)','N-Düngebedarf Schlag (kg N)','P2O5-Düngebedarf (kg/ha)','P2O5-Düngebedarf Schlag (kg)','Berechnung']);if(DL)saveFile('duengebedarf-'+KCFG.datei(S.betrieb)+'-'+(EX.jahr||'alle')+'.csv',csv);else copyText(csv,'Düngebedarf');return}
  if(a==='csvDue'){const R=dueAll().filter(m=>!EX.jahr||ejOf(m)===EX.jahr).sort((x,y)=>x.datum.localeCompare(y.datum)).map(m=>{const s=schlag(m.schlagId)||{},x=dNut(m);return [m.datum,s.name,pn(m.flaeche),x?x.d.name:(m.beschreibung||''),x?(x.d.typ==='org'?'organisch':'mineralisch'):'',pn(m.dmenge),x?x.d.einheit:'',x?Math.round(x.nG):'',x?Math.round(x.nW):'',x?Math.round(x.p):'',m.anwender||'',m.maschine||'']});const csv=toCSV(R,['Datum','Schlag','Fläche (ha)','Düngemittel','Art','Menge je ha','Einheit','N gesamt (kg/ha)','N anrechenbar (kg/ha)','P2O5 (kg/ha)','Anwender','Maschine']);if(DL)saveFile('duengung-'+KCFG.datei(S.betrieb)+'-'+(EX.jahr||'alle')+'.csv',csv);else copyText(csv,'Düngemaßnahmen');return}
  if(a==='seNew'){SE={id:null,own:true,nr:'',name:'',ha:'',punkte:[],nutz:'acker',flik:'',lat:null,lng:null,geo:null,ff:{},kultur:'',eppo:'',sorte:''};render();return}
  if(a==='seEdit'){SE={...schlag(id)};render();return}
  if(a==='seCancel'){SE=null;render();return}
  if(a==='seMalen'){KAPP.zeichnen(SE.punkte||[],S.schlaege.filter(s=>s.id!==SE.id&&ptsOf(s).length>=3).map(ptsOf),p=>{setGrenze(SE,p);SE.ha=String(Math.round(KAPP.ha(p)*10000)/10000);render()});return}
  if(a==='seOhne'){setGrenze(SE,[]);render();return}
  if(a==='impWeg'){IMPF=null;render();return}
  if(a==='impOk'){const n=IMPF.neu.length;IMPF.neu.forEach(f=>{const s={id:uid(),own:true,nr:f.nr||'',name:f.name,ha:Math.round((f.ha||KAPP.ha(f.punkte))*10000)/10000,nutz:'acker',flik:f.flik||'',kultur:f.kultur||'',eppo:eppoOf(f.kultur),sorte:'',rot:false,gelb:false,ff:{}};setGrenze(s,f.punkte);S.schlaege.push(s)});IMPF=null;save(n+(n===1?' Schlag':' Schläge')+' übernommen');return}
  if(a==='bsSave'){const g=n=>(R0.querySelector('[data-bs="'+n+'"]')||{}),li=v=>[...new Set(String(v||'').split('\n').map(x=>x.trim()).filter(Boolean))];
    const nm=String(g('name').value||'').trim();if(!nm){toast('Bitte den Namen des Betriebs eintragen');return}
    S.betrieb={name:nm,land:g('land').value||'',duengung:!!g('duengung').checked};S.anwender=li(g('anwender').value);S.maschinen=li(g('maschinen').value);BSD=null;
    if(!F.id&&!F.anwender)F.anwender=S.anwender[0]||'';if(KCFG.betriebNeu)KCFG.betriebNeu(S.betrieb);save('Betrieb gespeichert');return}
  if(a==='seSave'){if(EIGEN){SE.name=String(SE.name||'').trim();SE.ha=pn(SE.ha);if(!SE.name||!(SE.ha>0)){toast('Bitte Name und Größe des Schlags angeben');SE.ha=SE.ha??'';return}}const s={...SE,eppo:(String(SE.eppo||'').trim()||eppoFor(SE.kultur)).toUpperCase(),id:SE.id||uid()};const o=schlag(s.id);if(o)Object.assign(o,s);else S.schlaege.push(s);SE=null;save('Schlag gespeichert');return}
  if(a==='seDel'){const i=S.schlaege.findIndex(s=>s.id===SE.id);const [rm]=S.schlaege.splice(i,1);SE=null;save('Schlag gelöscht',()=>{S.schlaege.splice(i,0,rm);save('Schlag wiederhergestellt')});return}
  if(a==='lfNeu'){const m=id&&mittel(id);ME=null;LF=lfLeer(m?{name:m.name,znr:m.znr||'',ende:m.ende||'',einheit:m.einheit||'l'}:{});render();if(m)R0.scrollIntoView({block:'start'});return}
  if(a==='lfWeg'){LF=null;render();return}
  if(a==='lfNimm'){lfWahl(LF.k[+b.dataset.i]);render();return}
  if(a==='lfOk'){lfBuchen();return}
  if(a==='meNew'){LF=null;ME={id:null,name:'',znr:'',typ:'',einheit:'l',wz:'',zeit:false,zugang:'',auflagen:''};render();return}
  if(a==='meEdit'){LF=null;ME={...mittel(id)};render();return}
  if(a==='meCancel'){ME=null;render();return}
  if(a==='meSave'){if(!ME.name.trim()){toast('Bitte einen Handelsnamen eingeben');return}const m={...ME,name:ME.name.trim(),znr:String(ME.znr||'').trim(),wz:pn(ME.wz),zugang:pn(ME.zugang),id:ME.id||uid()};const o=mittel(m.id);if(o)Object.assign(o,m);else S.mittel.push(m);ME=null;save('Mittel gespeichert');return}
  if(a==='meDel'){const i=S.mittel.findIndex(m=>m.id===ME.id);const [rm]=S.mittel.splice(i,1);ME=null;save('Mittel gelöscht',()=>{S.mittel.splice(i,0,rm);save('Mittel wiederhergestellt')});return}
  if(a==='csvCopy'){copyText(toCSV(exportRows()),'CSV');return}
  if(a==='csvSave'){saveFile('pflanzenschutz-'+KCFG.datei(S.betrieb)+'-'+(EX.jahr||'alle')+'.csv',toCSV(exportRows()));return}
  if(a==='jsonCopy'){copyText(JSON.stringify(S,null,1),'Sicherung');return}
  if(a==='jsonSave'){saveFile('schlagkartei-'+KCFG.datei(S.betrieb)+'-'+TODAY+'.json',JSON.stringify(S,null,1));return}
  if(a==='mic'){if(!DICT)return;if(listening){DICT.stop().catch(()=>{});return}DICT.start().catch(err=>{if(err&&err.code==='not_granted'){DICT=null;render()}toast('Mikrofon nicht verfügbar – bitte tippen')});return}
  if(a==='ai'){runAI();return}
});

async function runAI(){
  const txt=(QT||'').trim();if(!txt){toast('Erst kurz beschreiben, was gemacht wurde');return}
  if(listening&&DICT){try{await DICT.stop()}catch(e){}}
  aiBusy=true;aiNote='';render();
  const ctx={heute:TODAY,schlaege:S.schlaege.map(s=>({id:s.id,name:s.name,kultur:s.kultur,ha:s.ha})),mittel:S.mittel.map(m=>({id:m.id,name:m.name,einheit:m.einheit})),duenger:S.duenger.map(d=>({id:d.id,name:d.name,einheit:d.einheit})),anwender:S.anwender,maschinen:S.maschinen};
  const prompt=`Du füllst das Erfassungsformular einer Ackerschlagkartei aus. Kontext als JSON: ${JSON.stringify(ctx)}
Notiz des Landwirts: """${txt}"""
Antworte ausschließlich mit einem JSON-Objekt dieser Form:
{"art":"PSM|Duengung|Aussaat|Boden|Ernte|Sonst","datum":"YYYY-MM-DD","uhrzeit":"HH:MM oder leer","schlagId":"id aus schlaege oder leer","flaeche":Zahl oder null,"anwender":"Name oder leer","maschine":"Text oder leer","mittel":[{"mittelId":"id aus mittel","menge":Zahl je Hektar}],"bbch":Zahl oder null,"wasser":Zahl oder null,"duengerId":"id aus duenger bei Düngung oder leer","dmenge":Zahl je Hektar oder null,"beschreibung":"bei Nicht-PSM kurz was gemacht wurde","notiz":"","unklar":"kurzer Hinweis, was nicht eindeutig war, sonst leer"}
Regeln: Relative Angaben wie heute/gestern anhand von "heute" auflösen. Schläge und Mittel nur über ihre ids zuordnen, auch bei ungefährer Schreibweise. Vornamen auf die Anwenderliste abbilden. Wurde eine Gesamtmenge statt Menge je ha genannt, durch die Fläche teilen und das in "unklar" erwähnen. Nichts erfinden: Unbekanntes leer bzw. null lassen.`;
  try{
    const r=await AI.json(prompt,{modelTier:'quick'});
    const o=r&&typeof r==='object'?r:{};
    const nf=blankF();
    if(ARTEN[o.art])nf.art=o.art;
    if(/^\d{4}-\d{2}-\d{2}$/.test(o.datum||''))nf.datum=o.datum;
    if(/^\d{1,2}:\d{2}$/.test(o.uhrzeit||''))nf.uhrzeit=o.uhrzeit.padStart(5,'0');
    if(schlag(o.schlagId)){nf.schlagId=o.schlagId;nf.flaeche=String(pn(o.flaeche)??schlag(o.schlagId).ha)}
    if(o.anwender)nf.anwender=String(o.anwender);
    if(o.maschine)nf.maschine=String(o.maschine);
    const ms=(Array.isArray(o.mittel)?o.mittel:[]).filter(x=>x&&mittel(x.mittelId)).map(x=>({mittelId:x.mittelId,menge:pn(x.menge)==null?'':String(pn(x.menge))}));
    if(ms.length)nf.mittel=ms;
    if(pn(o.bbch)!=null)nf.bbch=String(pn(o.bbch));
    if(pn(o.wasser)!=null)nf.wasser=String(pn(o.wasser));
    if(o.beschreibung)nf.beschreibung=String(o.beschreibung);
    if(duenger(o.duengerId))nf.duengerId=o.duengerId;if(pn(o.dmenge)!=null)nf.dmenge=String(pn(o.dmenge));
    if(o.notiz)nf.notiz=String(o.notiz);
    F=nf;aiNote='Formular ausgefüllt – bitte prüfen und dann speichern.'+(o.unklar?' Hinweis: '+String(o.unklar):'');
  }catch(e){aiNote=e&&e.code==='rate_limited'?'Gerade zu viele Anfragen – bitte gleich noch einmal.':'Das hat nicht geklappt – bitte das Formular direkt ausfüllen.';if(e&&e.code==='not_granted')AI=null}
  aiBusy=false;render();
}


})();
