/* Etikett-Scanner: liest den Text eines Kanister-Fotos auf dem Gerät (Tesseract, wird erst beim ersten Scan geladen)
   und sucht das Mittel in der BVL-Liste. Das Foto wird nirgendwohin geschickt.
   etikettLesen(datei, liste, melde) → {k:[{name,znr,ende,sicher}], menge, einheit} */
(()=>{
const U=n=>new URL('ocr/'+n,document.baseURI).href;
let W=null,melden=()=>{};
const skript=()=>window.Tesseract?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src=U('tesseract.min.js');s.onload=ok;s.onerror=()=>{s.remove();no(new Error('Der Scanner konnte nicht geladen werden. Beim ersten Mal braucht er Internet.'))};document.head.append(s)});
async function leser(){if(W)return W;await skript();
  try{W=await Tesseract.createWorker('deu',1,{workerPath:U('worker.min.js'),corePath:U('').replace(/\/$/,''),langPath:U('').replace(/\/$/,''),workerBlobURL:false,gzip:true,logger:m=>{if(m.status==='recognizing text')melden('Etikett wird gelesen … '+Math.round(m.progress*100)+' %')},errorHandler:()=>{}})}
  catch(_){W=null;throw new Error('Der Scanner konnte nicht geladen werden. Beim ersten Mal braucht er Internet.')}
  await W.setParameters({tessedit_pageseg_mode:'11'});return W}
async function bild(datei){let b;try{b=await createImageBitmap(datei,{imageOrientation:'from-image'})}catch(_){throw new Error('Das Bild konnte nicht geöffnet werden. Bitte als JPG oder PNG aufnehmen.')}
  const f=Math.min(1,2200/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*f);c.height=Math.round(b.height*f);
  const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(b,0,0,c.width,c.height);b.close&&b.close();
  const d=x.getImageData(0,0,c.width,c.height),p=d.data,h=new Uint32Array(256);
  for(let i=0;i<p.length;i+=4){const g=(p[i]*77+p[i+1]*150+p[i+2]*29)>>8;p[i]=g;h[g]++}
  const n=p.length/4;let lo=0,hi=255,s=0;while(lo<254&&(s+=h[lo])<n*.02)lo++;s=0;while(hi>lo+1&&(s+=h[hi])<n*.02)hi--;
  for(let i=0;i<p.length;i+=4){const g=Math.max(0,Math.min(255,(p[i]-lo)*255/(hi-lo)));p[i]=p[i+1]=p[i+2]=g}
  x.putImageData(d,0,0);return c}
function drehen(c,grad){const o=document.createElement('canvas'),q=grad%180!==0;o.width=q?c.height:c.width;o.height=q?c.width:c.height;const x=o.getContext('2d');x.translate(o.width/2,o.height/2);x.rotate(grad*Math.PI/180);x.drawImage(c,-c.width/2,-c.height/2);return o}
/* Leicht verwechselte Zeichen gleichsetzen (O/0, I/1, B/8 …) */
const gleich=s=>s.toUpperCase().replace(/[OQD]/g,'0').replace(/[IL|]/g,'1').replace(/S/g,'5').replace(/B/g,'8').replace(/Z/g,'2').replace(/G/g,'6');
const glatt=s=>String(s).toUpperCase().replace(/Ä/g,'A').replace(/Ö/g,'O').replace(/Ü/g,'U').replace(/ß/g,'SS').replace(/[®™©]/g,' ').replace(/[^A-Z0-9]+/g,' ').trim();
function abstand(a,b){if(Math.abs(a.length-b.length)>1)return 9;let v=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const n=[i];for(let j=1;j<=b.length;j++)n[j]=Math.min(v[j]+1,n[j-1]+1,v[j-1]+(a[i-1]===b[j-1]?0:1));v=n}return v[b.length]}
/* Worte: [{t,h}] in Lesereihenfolge, h = Schrifthöhe */
function finden(text,worte,liste){
  const K=new Map(),dazu=(e,p,sicher)=>{const a=K.get(e[1]);if(!a||a.p<p)K.set(e[1],{name:e[0],znr:e[1],ende:e[2]||'',p,sicher:sicher||!!(a&&a.sicher)})};
  /* 1. Zulassungsnummer: 6 Zeichen, Bindestrich, 2 Ziffern */
  const roh=[],T=text.toUpperCase();for(const m of T.matchAll(/(?=(?:^|[^A-Z0-9])([0-9OQDILSBZG]{2}[0-9A-Z][0-9OQDILSBZG]{3})\s?[-–—_.]\s?([0-9OQDILSBZG]{2})(?![A-Z0-9]))/g))roh.push(m[1]+'-'+m[2]);
  for(const z of roh){const ex=liste.filter(e=>e[1]===z);if(ex.length){ex.forEach(e=>dazu(e,1000,true));continue}
    const g=liste.filter(e=>gleich(e[1])===gleich(z));g.forEach(e=>dazu(e,900,g.length===1))}
  /* Nur der vordere Teil lesbar → alle Mittel mit dieser Grundnummer */
  if(!K.size)for(const m of T.matchAll(/(?:ZUL|NR|NUMMER)[^A-Z0-9]{0,6}(?:NR)?[^A-Z0-9]{0,4}([0-9OQDILSBZG]{2}[0-9A-Z][0-9OQDILSBZG]{3})(?![A-Z0-9])/g))liste.filter(e=>gleich(e[1].slice(0,6))===gleich(m[1])).forEach(e=>dazu(e,500));
  /* 2. Handelsname, große Schrift zählt mehr */
  const w=worte.flatMap(x=>glatt(x.t).split(' ').filter(Boolean).map(t=>({t,h:x.h}))),hmax=Math.max(1,...w.filter(x=>x.t.length>2).map(x=>x.h));
  const an=new Map();w.forEach((x,i)=>{(an.get(x.t)||an.set(x.t,[]).get(x.t)).push(i)});
  for(const e of liste){const n=glatt(e[0]).split(' ').filter(Boolean),lang=n.join('').length;if(lang<3)continue;let best=0;
    const start=(an.get(n[0])||[]).map(i=>[i,1]);
    if(n[0].length>=6&&!start.length)w.forEach((x,i)=>{if(x.t.length>=5&&abstand(x.t,n[0])===1)start.push([i,.7])});
    for(const [i,g] of start){let ok=true,h=w[i].h;for(let k=1;k<n.length;k++){const y=w[i+k];if(!y||y.t!==n[k]){ok=false;break}h=Math.min(h,y.h)}
      if(ok)best=Math.max(best,g*(h/hmax)*100+Math.min(lang,20))}
    if(best>=(lang<5?85:45)){dazu(e,(K.get(e[1])?1000:0)+best)}}
  return [...K.values()].sort((a,b)=>b.p-a.p).slice(0,6)}
/* Packungsgröße: „10 l“, „5 kg“ – nicht „1,5 l/ha“ */
function packung(text){const F=[];for(const m of text.matchAll(/(?:^|[^\d,.\/-])(\d{1,4}(?:[.,]\d{1,2})?)\s?(Liter|Ltr|kg|ml|l|L|g|(?<=\s)[I|!\]](?=\s|$))(?![A-Za-zäöü0-9]|\s?\/|\s?(?:je|pro|in|bis)\s)/g)){const v=+m[1].replace(',','.'),u=/^[lI|!\]]/i.test(m[2])?'l':m[2].toLowerCase();
    if({l:[1,2,3,5,10,15,20,640,1000],kg:[.5,1,2,2.5,3,5,6,10,15,20,25],g:[100,150,200,250,300,400,500,600,750],ml:[100,150,200,250,300,400,500,750]}[u].includes(v))F.push([v,u])}
  /* „5 l“ wird bei serifenloser Schrift oft als „51“ gelesen – nur, wenn es allein in einer Zeile steht */
  if(!F.length)for(const m of text.matchAll(/^\s*(5|10|15|20)\s?[1lI|]\s*$/gm))F.push([+m[1],'l']);
  const z={};F.forEach(f=>{z[f]=(z[f]||0)+1});F.sort((a,b)=>z[b]-z[a]);return F[0]||null}
async function lies(c){const w=await leser(),{data}=await w.recognize(c);return {text:data.text||'',worte:(data.words||[]).filter(x=>x.confidence>35).map(x=>({t:x.text,c:x.confidence,h:Math.min(x.bbox.y1-x.bbox.y0,x.bbox.x1-x.bbox.x0)}))}}
window.etikettLesen=async(datei,liste,melde)=>{melden=melde||(()=>{});melden('Scanner wird vorbereitet … (beim ersten Mal etwas länger)');
  const c=await bild(datei);let r=await lies(c),k=finden(r.text,r.worte,liste);
  /* Kaum lesbare Wörter → Foto liegt wohl auf der Seite */
  const gut=x=>x.worte.filter(w=>w.c>70&&/^[A-Za-zÄÖÜäöüß]{4,}/.test(w.t)).length;
  if(!(k[0]&&k[0].sicher)&&gut(r)<6)for(const g of [90,270,180]){const r2=await lies(drehen(c,g)),k2=finden(r2.text,r2.worte,liste);if(gut(r2)>gut(r)){r=r2;k=k2;if(gut(r)>=6)break}}
  const p=packung(r.text);return {k,menge:p?p[0]:null,einheit:p?p[1]:''}};
window.etikettFinden=finden;
})();
