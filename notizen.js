/* Notizen / Vermerke: kurze Notizen zu wichtigen Themen, für alle mit dem Recht „Notizen“.
   Firestore: notizen/{id} = {titel,text,thema,wichtig,erledigt,von,uid,erstellt,geaendert,antworten:[{von,uid,text,zeit}]} */
(function(){
  const THEMEN=["Maschinen","Feld","Stall","Hof","Büro","Sonstiges"];
  let NF={f:"offen",q:"",auf:{}};
  const e=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const jetzt=()=>new Date().toISOString();
  const wann=iso=>{if(!iso)return"";const d=new Date(iso),h=new Date(),gestern=new Date(h-864e5);
    const z=d.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
    if(d.toDateString()===h.toDateString())return"heute "+z;if(d.toDateString()===gestern.toDateString())return"gestern "+z;
    return d.toLocaleDateString("de-DE",{day:"numeric",month:"numeric",year:d.getFullYear()===h.getFullYear()?undefined:"2-digit"})+" "+z};
  const ich=()=>(typeof meinName==="function"&&meinName())||(ICH&&ICH.name)||(ICH&&ICH.hof?"Hof":"");
  const meine=n=>ICH&&(ICH.admin||ICH.hof||n.uid===ICH.uid);
  const schreiben=()=>typeof darf==="function"&&darf("notizen",true);
  const liste=()=>(S.n||[]).slice();
  const GES="mp_notiz_gesehen";
  const neuSeit=()=>{const g=localStorage.getItem(GES)||"";return liste().filter(n=>(n.geaendert||n.erstellt||"")>g&&n.uid!==(ICH&&ICH.uid)).length};

  function NotizBadge(){const n=neuSeit();document.querySelectorAll('[data-view="notizen"],[data-mview="notizen"]').forEach(b=>{if(n)b.dataset.neu=n;else delete b.dataset.neu})}

  function karte(n){
    const lang=(n.text||"").length>260||((n.text||"").match(/\n/g)||[]).length>5,offen=NF.auf[n.id];
    const ant=n.antworten||[];
    return `<article class="nz${n.wichtig?" wichtig":""}${n.erledigt?" erl":""}" data-nid="${e(n.id)}">
      <div class="nzkopf">${n.wichtig?'<span class="nzst" title="Wichtig">★</span>':""}<h3>${e(n.titel||"(ohne Titel)")}</h3>${n.thema?`<span class="nzth">${e(n.thema)}</span>`:""}</div>
      ${n.text?`<div class="nztext${lang&&!offen?" kurz":""}">${e(n.text)}</div>${lang?`<button class="nzlink" data-nz="auf">${offen?"weniger":"ganz lesen"}</button>`:""}`:""}
      <div class="nzmeta">${e(n.von||"?")} · ${e(wann(n.erstellt))}${n.bearbeitet?" · bearbeitet":""}${n.erledigt?" · ✓ erledigt":""}</div>
      ${ant.length?`<div class="nzant">${ant.map(a=>`<div><b>${e(a.von||"?")}</b> <small>${e(wann(a.zeit))}</small><p>${e(a.text)}</p></div>`).join("")}</div>`:""}
      ${schreiben()?`<div class="nzakt"><button data-nz="antw">💬 Antworten</button><button data-nz="erl">${n.erledigt?"↺ Wieder offen":"✓ Erledigt"}</button>${meine(n)?`<button data-nz="edit">✎ Bearbeiten</button>`:""}</div>`:""}
    </article>`;
  }

  function NotizRender(){
    const v=document.getElementById("vNotizen");if(!v)return;NotizBadge();
    if(typeof VIEW!=="undefined"&&VIEW!=="notizen")return;
    try{localStorage.setItem(GES,jetzt())}catch(_){}setTimeout(NotizBadge,0);
    const q=NF.q.trim().toLowerCase();
    let L=liste().filter(n=>NF.f==="archiv"?n.erledigt:!n.erledigt);
    if(NF.f==="wichtig")L=L.filter(n=>n.wichtig);
    if(THEMEN.includes(NF.f))L=L.filter(n=>n.thema===NF.f);
    if(q)L=L.filter(n=>[n.titel,n.text,n.thema,n.von,...(n.antworten||[]).map(a=>a.text)].join(" ").toLowerCase().includes(q));
    L.sort((a,b)=>(b.wichtig&&!b.erledigt)-(a.wichtig&&!a.erledigt)||String(b.geaendert||b.erstellt).localeCompare(String(a.geaendert||a.erstellt)));
    const offen=liste().filter(n=>!n.erledigt),filt=[["offen",`Offen (${offen.length})`],["wichtig","★ Wichtig"],...THEMEN.filter(t=>offen.some(n=>n.thema===t)).map(t=>[t,t]),["archiv","Erledigt"]];
    const t=document.getElementById("tally"),tl=document.getElementById("tallyLbl");
    if(t){if(tl)tl.hidden=true;const w=offen.filter(n=>n.wichtig).length,woche=new Date(Date.now()-7*864e5).toISOString(),nw=liste().filter(n=>(n.erstellt||"")>=woche).length;
      t.innerHTML=`<div><b>${offen.length}</b><span>offen</span></div><div><b style="color:${w?"#f6c46d":"inherit"}">${w}</b><span>wichtig</span></div><div><b>${nw}</b><span>neu diese Woche</span></div>`}
    const fokus=document.activeElement&&document.activeElement.id==="nzq";
    v.innerHTML=`<div class="sechead"><h2>Notizen</h2>${schreiben()?'<button class="primary" data-nz="neu">+ Neue Notiz</button>':""}</div>
      <div class="nzfilter">${filt.map(([k,t])=>`<button class="chip${NF.f===k?" on":""}" data-nzf="${e(k)}">${e(t)}</button>`).join("")}</div>
      <input id="nzq" class="hbsuche" type="search" placeholder="Notizen durchsuchen …" value="${e(NF.q)}" autocomplete="off">
      ${L.length?L.map(karte).join(""):`<p class="nzleer">${NF.f==="archiv"?"Noch nichts erledigt.":q?"Nichts gefunden.":"Noch keine Notizen. Mit „+ Neue Notiz“ etwas festhalten – z. B. „Ölwechsel 6140M verschoben“ oder „Vertrag Pachtfläche bis 30.9. verlängern“."}</p>`}`;
    if(fokus){const i=document.getElementById("nzq");i.focus();const l=i.value.length;try{i.setSelectionRange(l,l)}catch(_){}}
  }

  function formular(n){
    n=n||{};S.open={type:"notiz",id:n.id||null};
    openSheet(`<div class="sheet-head"><div><span class="label">Notiz</span><h2>${n.id?"Bearbeiten":"Neue Notiz"}</h2></div><button class="ghost" type="button" data-nzs="zu">Abbrechen</button></div>
      <form id="nzform"><div class="fields">
        <label class="f full"><span class="label">Titel</span><input id="nz_t" maxlength="120" required value="${e(n.titel||"")}" placeholder="Worum geht es?"></label>
        <label class="f full"><span class="label">Notiz</span><textarea id="nz_x" rows="7" maxlength="5000" placeholder="Was soll festgehalten werden?">${e(n.text||"")}</textarea></label>
        <div class="f full"><span class="label">Thema</span><div class="nzthemen">${THEMEN.map(t=>`<button type="button" class="chip${n.thema===t?" on":""}" data-nzt="${e(t)}">${e(t)}</button>`).join("")}</div></div>
        <label class="f full nzchk"><input type="checkbox" id="nz_w" ${n.wichtig?"checked":""}> <span>★ Wichtig – steht oben</span></label>
      </div>
      <div class="row">${n.id?'<button type="button" class="danger" data-nzs="del">Löschen</button>':""}<button type="submit" class="primary">Speichern</button></div></form>`);
    let thema=n.thema||"";
    document.querySelectorAll("[data-nzt]").forEach(b=>b.addEventListener("click",()=>{thema=thema===b.dataset.nzt?"":b.dataset.nzt;document.querySelectorAll("[data-nzt]").forEach(x=>x.classList.toggle("on",x.dataset.nzt===thema))}));
    document.querySelector('[data-nzs="zu"]').addEventListener("click",()=>closeSheet());
    const del=document.querySelector('[data-nzs="del"]');
    if(del)del.addEventListener("click",async()=>{if(del.dataset.sicher!=="1"){del.dataset.sicher="1";del.textContent="Wirklich löschen?";return}
      try{await S.db.collection("notizen").doc(n.id).delete();closeSheet();toast("Notiz gelöscht.")}catch(err){toast("Löschen ging nicht: "+(err.code||err.message))}});
    document.getElementById("nzform").addEventListener("submit",async ev=>{ev.preventDefault();
      const d={titel:document.getElementById("nz_t").value.trim(),text:document.getElementById("nz_x").value.trim(),thema,wichtig:document.getElementById("nz_w").checked,geaendert:jetzt()};
      if(!d.titel)return;
      try{if(n.id)await S.db.collection("notizen").doc(n.id).update({...d,bearbeitet:true});
        else await S.db.collection("notizen").add({...d,erledigt:false,von:ich(),uid:ICH.uid||"",erstellt:d.geaendert,antworten:[]});
        closeSheet();toast(n.id?"Notiz gespeichert.":"Notiz angelegt.")}catch(err){toast("Speichern ging nicht: "+(err.code||err.message))}});
    setTimeout(()=>{const t=document.getElementById(n.id?"nz_x":"nz_t");if(t)t.focus()},60);
  }

  function antworten(n){
    S.open={type:"notiz",id:n.id};
    openSheet(`<div class="sheet-head"><div><span class="label">Antwort auf</span><h2>${e(n.titel)}</h2></div><button class="ghost" type="button" data-nzs="zu">Abbrechen</button></div>
      <form id="nzaform"><div class="fields"><label class="f full"><span class="label">Antwort</span><textarea id="nz_a" rows="4" maxlength="2000" required></textarea></label></div>
      <div class="row"><button type="submit" class="primary">Senden</button></div></form>`);
    document.querySelector('[data-nzs="zu"]').addEventListener("click",()=>closeSheet());
    document.getElementById("nzaform").addEventListener("submit",async ev=>{ev.preventDefault();const t=document.getElementById("nz_a").value.trim();if(!t)return;
      const z=jetzt();try{await S.db.collection("notizen").doc(n.id).update({antworten:firebase.firestore.FieldValue.arrayUnion({von:ich(),uid:ICH.uid||"",text:t,zeit:z}),geaendert:z});closeSheet()}
      catch(err){toast("Senden ging nicht: "+(err.code||err.message))}});
    setTimeout(()=>{const t=document.getElementById("nz_a");if(t)t.focus()},60);
  }

  document.addEventListener("click",ev=>{
    const root=document.getElementById("vNotizen");if(!root||!ev.composedPath().includes(root))return;
    const f=ev.target.closest("[data-nzf]");if(f){NF.f=f.dataset.nzf;NotizRender();return}
    const b=ev.target.closest("[data-nz]");if(!b)return;
    if(b.dataset.nz==="neu"){formular();return}
    const card=b.closest("[data-nid]"),n=card&&liste().find(x=>x.id===card.dataset.nid);if(!n)return;
    const a=b.dataset.nz;
    if(a==="auf"){NF.auf[n.id]=!NF.auf[n.id];NotizRender()}
    else if(a==="edit")formular(n);
    else if(a==="antw")antworten(n);
    else if(a==="erl")S.db.collection("notizen").doc(n.id).update({erledigt:!n.erledigt,geaendert:jetzt()}).then(()=>toast(n.erledigt?"Wieder offen.":"Als erledigt abgelegt.")).catch(err=>toast("Ging nicht: "+(err.code||err.message)));
  });
  document.addEventListener("input",ev=>{if(ev.target.id==="nzq"){NF.q=ev.target.value;NotizRender()}});

  window.NotizRender=NotizRender;window.NotizBadge=NotizBadge;
})();
