/* ---------- Ayrıl Kanka: online oda ----------
   Odayı kuran telefon "ev sahibi"dir: oyunun kurallarını o çalıştırır ve sonucu
   rooms/KOD/game altına yazar. Diğerleri sadece kendi cevaplarını ve isteklerini yazar.
   Veri yapısı:
     rooms/KOD/meta     {host, limit, status: lobby|play|end, created}
     rooms/KOD/players  {pid: {name, at, on}}
     rooms/KOD/game     ev sahibinin yazdığı oyun durumu
     rooms/KOD/ans/TUR  {pid: puan}   (kart cevapları, açılana kadar ekranda gizli)
     rooms/KOD/votes/TUR{pid: 1|0}    (masa oylaması)
     rooms/KOD/req/pid  {t, r, v}     (kart çek / devam / challenge isteği)
*/
(function(){
const HARF = "ABCDEFGHJKLMNPRSTUVYZ";
const APP_URL = null; // App Store linki gelince buraya
const WEB_URL = "https://sevvalsenturk66-coder.github.io/ayrilkanka/";
const O = { screen:"menu", code:"", R:null, err:"", busy:false, endG:null, seen:"", joinCode:"" };
let db=null, F=null, unsub=null, connected=false, everConn=false;

function pid(){ let p=localStorage.getItem("ak-pid"); if(!p){ p=Math.random().toString(36).slice(2,12); localStorage.setItem("ak-pid",p); } return p; }
const ME = pid();
function myName(){ return localStorage.getItem("ak-name")||""; }
function hazir(){ return !!(window.AK_FIREBASE || /[?&]emu=1/.test(location.search)) && !!window.FB; }

function baglan(){
  if(db) return db;
  F = window.FB;
  const emu = /[?&]emu=1/.test(location.search);
  const cfg = emu ? {projectId:"demo-ayrilkanka", databaseURL:"http://127.0.0.1:9000?ns=demo-ayrilkanka", apiKey:"demo"} : window.AK_FIREBASE;
  const appF = F.initializeApp(cfg, "ak");
  db = F.getDatabase(appF);
  if(emu) F.connectDatabaseEmulator(db, "127.0.0.1", 9000);
  F.onValue(F.ref(db, ".info/connected"), s=>{ connected=!!s.val(); if(connected) everConn=true; if(S.view==="online") render(); });
  return db;
}
const r = p => F.ref(db, "rooms/"+O.code+(p?"/"+p:""));
const arr = v => Array.isArray(v) ? v : (v ? Object.keys(v).sort((a,b)=>a-b).map(k=>v[k]) : []);

/* ---------- oda kurma / katılma ---------- */
const zamanAsimi = (p,ms=10000) => Promise.race([p, new Promise((_,rej)=>setTimeout(()=>rej(new Error("zaman")),ms))]);
async function kur(){
  const ad = myName().trim(); if(!ad){ O.err="Önce adını yaz."; return render(); }
  baglan(); O.busy=true; O.err=""; render();
  try{
    for(let i=0;i<8;i++){
      const kod = Array.from({length:4},()=>HARF[Math.floor(Math.random()*HARF.length)]).join("");
      const res = await zamanAsimi(F.runTransaction(F.ref(db,"rooms/"+kod+"/meta"), cur => cur ? undefined : {host:ME, limit:750, status:"lobby", created:Date.now()}));
      if(res.committed){ O.code=kod; await katilYaz(ad); dinle(); O.screen="room"; O.busy=false; return render(); }
    }
    throw new Error("kod");
  }catch(e){ O.busy=false; O.err = connected ? "Oda kurulamadı, tekrar dene." : "İnternete bağlanamadık. Bağlantını kontrol et."; render(); }
}
async function katil(kod){
  const ad = myName().trim(); if(!ad){ O.err="Önce adını yaz."; return render(); }
  kod = (kod||"").toUpperCase().replace(/[^A-Z]/g,"");
  if(kod.length!==4){ O.err="Oda kodu 4 harf olmalı."; return render(); }
  baglan(); O.busy=true; O.err=""; render();
  try{
    const m = (await zamanAsimi(F.get(F.ref(db,"rooms/"+kod+"/meta")))).val();
    if(!m) throw new Error("yok");
    O.code=kod;
    const p = (await F.get(r("players/"+ME))).val();
    if(m.status!=="lobby" && !p){ O.code=""; throw new Error("basladi"); }
    await katilYaz(ad); dinle(); O.screen="room"; O.busy=false; render();
  }catch(e){
    O.busy=false;
    O.err = e.message==="yok" ? "Bu kodla bir oda yok. Kodu kontrol et." : e.message==="basladi" ? "Bu odada oyun başlamış, yeni oyuncu alamıyor." : "İnternete bağlanamadık. Bağlantını kontrol et.";
    render();
  }
}
async function katilYaz(ad){
  await F.update(r("players/"+ME), {name:ad.slice(0,16), at:Date.now(), on:true});
  F.onDisconnect(r("players/"+ME+"/on")).set(false);
  localStorage.setItem("ak-oda", O.code);
}
function dinle(){
  if(unsub) unsub();
  unsub = F.onValue(r(), s=>{
    O.R = s.val();
    if(!O.R){ O.screen="menu"; O.err="Oda kapandı."; O.code=""; if(unsub){unsub();unsub=null;} render(); return; }
    if(O.R.meta && O.R.meta.host===ME) evSahibi(O.R);
    efekt(); if(S.view==="online") render();
  });
}
function cik(){
  if(unsub){ unsub(); unsub=null; }
  const R=O.R;
  if(R && R.meta && R.meta.status==="lobby" && db){
    if(R.meta.host===ME) F.remove(r()); else F.remove(r("players/"+ME));
  } else if(db && O.code){ F.set(r("players/"+ME+"/on"), false); }
  localStorage.removeItem("ak-oda");
  O.code=""; O.R=null; O.screen="menu"; O.endG=null;
}

/* ---------- ev sahibinin oyun motoru ---------- */
function yeniOyun(R){
  const order = Object.keys(R.players||{}).sort((a,b)=>(R.players[a].at||0)-(R.players[b].at||0));
  const sc = {}; order.forEach(p=>sc[p]={score:0,no:0,yesil:0,lastStep:0,ch:0,chKac:0,flags:[]});
  return { order, sc, turn:0, round:1, phase:"draw", card:-1, deck:shuffle(KARTLAR.map((_,i)=>i)), chDeck:shuffle(CHALLENGE.map((_,i)=>i)),
           res:null, chQ:[], chSeq:0, loser:"", ended:false, force:false, played:0, limit:R.meta.limit||750 };
}
function puanla(g, deltas, c){
  g.order.forEach(p=>{
    const v = deltas[p]; if(v==null) return; const s=g.sc[p]; s.flags=arr(s.flags);
    if(v===0) s.no++;
    else if(v<0){ s.score=Math.max(0,s.score+v); s.yesil++; }
    else { s.score+=v; s.flags.push({p:v,t:c.t,k:c.k||""}); }
    const step=Math.floor(s.score/CH_ADIM)*CH_ADIM;
    if(v>0 && step>s.lastStep){ s.lastStep=step; if(!g.chDeck||!arr(g.chDeck).length) g.chDeck=shuffle(CHALLENGE.map((_,i)=>i)); const d=arr(g.chDeck); g.chQ=arr(g.chQ).concat([{p,ch:d.pop()}]); g.chDeck=d; }
  });
  bitti(g);
}
function bitti(g){
  const top = g.order.slice().sort((a,b)=>g.sc[b].score-g.sc[a].score)[0];
  if(g.sc[top].score>=g.limit){ g.ended=true; g.loser=top; g.chQ=[]; }
}
function sonraki(g){
  g.turn=(g.turn+1)%g.order.length; g.round++; g.card=-1; g.phase="draw"; g.res=null; g.force=false; g.votes=null;
}
let motorMesgul=false;
function evSahibi(R){
  if(motorMesgul || !R.game || R.meta.status!=="play") return;
  const g = JSON.parse(JSON.stringify(R.game)); g.order=arr(g.order); g.chQ=arr(g.chQ); g.deck=arr(g.deck); g.chDeck=arr(g.chDeck);
  const req = R.req||{}, turnP = g.order[g.turn];
  let degisti=false;
  if(g.phase==="draw"){
    const q=req[turnP];
    if(q && q.t==="draw" && q.r===g.round){
      if(!g.deck.length) g.deck=shuffle(KARTLAR.map((_,i)=>i));
      g.card=g.deck.pop(); g.phase="answer"; g.played=(g.played||0)+1; degisti=true;
    }
  } else if(g.phase==="answer"){
    const ans=(R.ans||{})[g.round]||{}, eksik=g.order.filter(p=>ans[p]==null);
    if(!eksik.length || g.force){
      const c=KARTLAR[g.card];
      if(c.k==="oy" && g.order.some(p=>ans[p]>0)){ g.phase="vote"; g.force=false; }
      else { const d={}; g.order.forEach(p=>{ if(ans[p]!=null) d[p]=ans[p]; }); puanla(g,d,c); g.res=d; g.phase="reveal"; }
      degisti=true;
    }
  } else if(g.phase==="vote"){
    const ans=(R.ans||{})[g.round]||{}, v=(R.votes||{})[g.round]||{}, eksik=g.order.filter(p=>v[p]==null);
    if(!eksik.length || g.force){
      const evet=g.order.filter(p=>v[p]===1).length, oy=g.order.filter(p=>v[p]!=null).length;
      const bayrak = evet*2 >= Math.max(1,oy), pts = bayrak?50:10, d={};
      g.order.forEach(p=>{ if(ans[p]!=null) d[p]= ans[p]>0 ? pts : 0; });
      puanla(g,d,KARTLAR[g.card]); g.res=d; g.votes={evet, oy, bayrak}; g.phase="reveal"; degisti=true;
    }
  } else if(g.phase==="reveal"){
    if(Object.values(req).some(q=>q && q.t==="next" && q.r===g.round)){
      if(g.ended) g.phase="end";
      else if(g.chQ.length){ g.phase="challenge"; g.chSeq=(g.chSeq||0)+1; }
      else sonraki(g);
      degisti=true;
    }
  } else if(g.phase==="challenge"){
    const cur=g.chQ[0], key=g.round*100+g.chSeq;
    const q=[req[cur.p], req[R.meta.host]].find(q=>q && q.t==="ch" && q.r===key);
    if(q){
      const s=g.sc[cur.p], yapti=q.v===1;
      s.score=Math.max(0,s.score+(yapti?-25:25)); if(yapti) s.ch++; else s.chKac++;
      g.chQ.shift(); g.lastCh={p:cur.p, yapti};
      bitti(g);
      if(g.ended) g.phase="end";
      else if(g.chQ.length) g.chSeq++;
      else sonraki(g);
      degisti=true;
    }
  }
  if(degisti){
    motorMesgul=true;
    const up={game:g}; if(g.phase==="end") up["meta/status"]="end";
    F.update(r(), up).finally(()=>{ motorMesgul=false; if(O.R && O.R.meta && O.R.meta.host===ME) evSahibi(O.R); });
  }
}
function baslat(){
  const R=O.R; if(!R || R.meta.host!==ME) return;
  const n=Object.keys(R.players||{}).length; if(n<2) return;
  F.update(r(), {game:yeniOyun(R), "meta/status":"play", ans:null, votes:null, req:null});
}
function istek(t,rr,v){ F.set(r("req/"+ME), {t, r:rr, v:v==null?null:v, at:Date.now()}); }

/* ---------- ses / efekt: yeni bir aşamaya geçince bir kere ---------- */
function efekt(){
  const g=O.R&&O.R.game; if(!g) return;
  const key=g.round+":"+g.phase+":"+(g.chSeq||0);
  if(key===O.seen) return; const ilk=!O.seen; O.seen=key; if(ilk) return;
  if(g.phase==="answer"){ sfx("flip"); buzz(15); }
  else if(g.phase==="reveal"){ const d=(g.res||{})[ME]; if(d>0){ if(!ayrilKankaSesi()) sfx("yes"); buzz(35); setTimeout(()=>floatPlus(d),60); } else if(d<0){ sfx("yes"); setTimeout(()=>floatPlus(d),60); } }
  else if(g.phase==="challenge"){ sfx("challenge"); buzz([40,40,40]); }
  else if(g.phase==="end"){ sfx("end"); buzz([80,60,80,60,200]); }
}

/* ---------- ekranlar ---------- */
function ad(p){ const P=O.R&&O.R.players&&O.R.players[p]; return P?P.name:"?"; }
function cevapEtiketi(c,v){
  if(v==null) return "cevap vermedi";
  if(v===0) return c.k==="itiraf"?"Yapmadım":"Yaşamadım";
  if(c.k==="itiraf") return v>=50?"Anlattım":"Yaptım";
  return "Yaşadım";
}
function kartHTML(c,i){
  return `<div class="card ${kartSinif(c)} flip" id="card">
    <div class="face back-face">${BACK_FACE}</div>
    <div class="face front-face"><div class="pts"><b>${c.k?OZEL[c.k].rozet:c.p}</b><span>${kartEtiket(c)}</span></div>
    <p class="txt">${h(c.t)}</p><div class="foot"><span>#${i+1} / ${KARTLAR.length}</span>${MINI_FLAG}</div></div></div>`;
}
function menuView(){
  const ok=hazir();
  return `<div class="topbar"><button class="back" data-a="home">‹ Geri</button><span class="eyebrow">Online oda</span></div>
  <section class="sheet">
    <h2>Herkes kendi telefonundan!</h2>
    <p class="hint">Bir kişi oda kurar, diğerleri 4 harfli kodla katılır. Kartlar herkesin ekranında açılır, cevaplar gizli verilir ve aynı anda ortaya dökülür.</p>
    ${ok?`<div class="field"><label class="eyebrow" for="on-ad">Adın</label>
      <input id="on-ad" class="oninput" maxlength="16" placeholder="Örn: Şevval" value="${h(myName())}" autocomplete="nickname"></div>
    <button class="btn btn-wine" data-a="onKur" ${O.busy?"disabled":""}>Oda kur</button>
    <div class="field"><label class="eyebrow" for="on-kod">Oda kodu</label>
      <input id="on-kod" class="oninput kod" maxlength="4" placeholder="KNKA" value="${h(O.joinCode)}" autocapitalize="characters" autocomplete="off"></div>
    <button class="btn btn-ghost" data-a="onKatil" ${O.busy?"disabled":""}>Odaya katıl</button>
    ${O.busy?`<p class="hint">Bağlanıyor…</p>`:""}
    ${O.err?`<p class="onerr" role="alert">${h(O.err)}</p>`:""}`
    :`<p class="onerr">Online oda çok yakında açılıyor. Şimdilik tek telefonla oynayabilirsin.</p>`}
  </section>`;
}
function lobbyView(R){
  const host=R.meta.host===ME, P=R.players||{}, ids=Object.keys(P).sort((a,b)=>P[a].at-P[b].at);
  const link=WEB_URL+"#oda-"+O.code;
  return `<div class="topbar"><button class="back" data-a="onCik">‹ Çık</button><span class="eyebrow">Bekleme odası</span></div>
  <section class="sheet onlobby">
    <p class="hand" style="text-align:center;font-size:24px;margin:0">oda kodu</p>
    <div class="kodbig">${O.code}</div>
    <p class="hint" style="text-align:center">Arkadaşların uygulamadan ya da <b>${h(WEB_URL.replace("https://",""))}</b> adresinden bu kodla katılır.</p>
    <button class="btn btn-ghost" data-a="onDavet" data-l="${h(link)}">Davet linkini paylaş</button>
    <div class="field"><span class="eyebrow">Masadakiler (${ids.length}/8)</span>
      <div class="onlist">${ids.map((p,i)=>`<div class="prow"><span class="dot" style="background:${COLORS[i%COLORS.length]}"></span><b>${h(P[p].name)}</b>${p===R.meta.host?`<small>oda sahibi</small>`:""}${p===ME?`<small>sen</small>`:""}</div>`).join("")}</div>
    </div>
    ${host?`<div class="field"><span class="eyebrow">Kaybetme sınırı</span><div class="seg">
      ${[[400,"Kısa"],[750,"Normal"],[1000,"Uzun"]].map(([v,l])=>`<button data-a="onLimit" data-v="${v}" aria-pressed="${(R.meta.limit||750)===v}">${v}<small style="display:block;font-weight:600;font-size:11px">${l}</small></button>`).join("")}
    </div></div>`:`<p class="hint" style="text-align:center">${h(ad(R.meta.host))} oyunu başlatınca kartlar açılacak.</p>`}
  </section>
  ${host?`<button class="btn btn-wine" data-a="onBaslat" ${ids.length<2?"disabled":""}>${ids.length<2?"En az 2 kişi lazım":"Oyunu başlat"}</button>`:""}`;
}
function playView(R){
  const g=R.game, order=arr(g.order), turnP=order[g.turn], c=g.card>=0?KARTLAR[g.card]:null;
  const ans=(R.ans||{})[g.round]||{}, votes=(R.votes||{})[g.round]||{}, P=R.players||{};
  const benim=turnP===ME, host=R.meta.host===ME;
  const chips=order.map((p,i)=>{ const s=g.sc[p]; const cevap=g.phase==="answer"?ans[p]!=null:g.phase==="vote"?votes[p]!=null:false;
    return `<div class="chip ${p===turnP?"on":""} ${P[p]&&P[p].on===false?"off":""}"><span class="nm">${h(ad(p))}${cevap?" ✓":""}</span>
      <span class="sc">${s.score}<small> / ${g.limit}</small></span><span class="bar"><i style="width:${Math.min(100,s.score/g.limit*100)}%"></i></span></div>`; }).join("");
  let orta="", alt="";
  if(g.phase==="draw"){
    orta=`<div class="table" id="table"><div class="stack"><span></span><span></span></div>
      <button class="card-btn" data-a="onCek" ${benim?"":"disabled"} aria-label="Kart çek"><div class="card" id="card"><div class="face back-face">${BACK_FACE}</div><div class="face front-face"></div></div></button>
      <p class="tap-hint">${benim?"desteye dokun, kartını çek":h(ad(turnP))+" kart çekiyor…"}</p></div>`;
  } else if(c){
    orta=`<div class="table" id="table" ${g.phase==="reveal"||g.phase==="vote"?'style="--cw:clamp(130px,38vw,170px)"':""}><div class="stack"><span></span><span></span></div><div class="card-btn">${kartHTML(c,g.card)}</div></div>`;
  }
  const bekleyen = l => l.length?`<p class="onwait">Bekleniyor: ${l.map(p=>h(ad(p))).join(", ")}</p>${host?`<button class="btn btn-link" data-a="onZorla">Beklemeden devam et</button>`:""}`:"";
  if(g.phase==="answer"){
    const eksik=order.filter(p=>ans[p]==null);
    if(ans[ME]==null && order.includes(ME)){
      const k=c.k, b=(cls,v,l,s)=>`<button class="btn ${cls}" data-a="onCevap" data-v="${v}">${l}${s?` <small>${s}</small>`:""}</button>`;
      alt = k==="oy" ? `<p class="vnote">Yaşadıysan söyle, sonra masa oylayacak.</p><div class="verdict">${b("btn-ghost",0,"Yaşamadım")}${b("btn-wine",1,"Yaşadım","?")}</div>`
        : k==="itiraf" ? `<p class="vnote">Bu sefer kırmızı bayrak sensin.</p><div class="verdict three">${b("btn-ghost",0,"Yapmadım")}${b("btn-ghost",25,"Yaptım","+25")}${b("btn-wine",50,"Anlattım","+50")}</div>`
        : k==="yesil" ? `<div class="verdict">${b("btn-ghost",0,"Yaşamadım")}${b("btn-green",-25,"Yaşadım","−25")}</div>`
        : `<div class="verdict">${b("btn-ghost",0,"Yaşamadım")}${b("btn-wine",c.p,"Yaşadım","+"+c.p)}</div>`;
      alt += `<p class="onwait">Herkes gizlice cevaplıyor 🤫 Cevaplar aynı anda açılacak.</p>`;
    } else alt=`<p class="vnote">Cevabın kilitlendi 🤫</p>${bekleyen(eksik)}`;
  } else if(g.phase==="vote"){
    const yasayan=order.filter(p=>ans[p]>0), eksik=order.filter(p=>votes[p]==null);
    alt=`<p class="vnote">${yasayan.map(p=>h(ad(p))).join(", ")} yaşamış! Anlatsınlar, masa oylasın: kırmızı bayrak mı?</p>`;
    alt+= votes[ME]==null ? `<div class="verdict"><button class="btn btn-ghost" data-a="onOy" data-v="0">Değil <small>+10</small></button><button class="btn btn-wine" data-a="onOy" data-v="1">Bayrak! <small>+50</small></button></div>` : bekleyen(eksik);
  } else if(g.phase==="reveal"){
    const res=g.res||{};
    alt=`${g.votes?`<p class="vnote">Masa kararı: ${g.votes.bayrak?"kırmızı bayrak! 🚩":"bayrak değil"} (${g.votes.evet}/${g.votes.oy})</p>`:""}
      <ol class="reveal">${order.map(p=>{ const v=(R.ans||{})[g.round]?.[p]; const d=res[p]; return `<li class="${d>0?"yes":d<0?"green":""}"><b>${h(ad(p))}</b><span>${cevapEtiketi(c,v)}</span><em>${d>0?"+"+d:d<0?"−"+Math.abs(d):""}</em></li>`; }).join("")}</ol>
      <button class="btn btn-wine" data-a="onDevam">${g.ended?"Sonuçlar":arr(g.chQ).length?"Challenge zamanı!":"Sıradaki kart"}</button>`;
  }
  let ov="";
  if(g.phase==="challenge"){
    const cur=arr(g.chQ)[0], ben=cur.p===ME;
    ov=`<div class="overlay" role="dialog" aria-modal="true" aria-label="Challenge kartı"><div class="modal challenge">
      <span class="tagc">CHALLENGE</span><p class="who">${h(ad(cur.p))}, kaçış yok:</p><h3>${h(CHALLENGE[cur.ch])}</h3>
      <p class="chrule">Yaparsan <b>−25</b> puan, yapmazsan <b>+25</b> puan.</p>
      ${ben||host?`<div class="chbtns"><button class="btn btn-ghost" data-a="onCh" data-v="0">Yapmadım <span>+25</span></button><button class="btn btn-wine" data-a="onCh" data-v="1">Yaptım <span>−25</span></button></div>${!ben?`<p class="onwait">${h(ad(cur.p))} cevap veremiyorsa sen işaretleyebilirsin.</p>`:""}`
        :`<p class="onwait">${h(ad(cur.p))} karar veriyor…</p>`}
    </div></div>`;
  }
  return `<div class="topbar"><button class="back" data-a="onCik">‹ Çık</button><span class="kodmini">${O.code}</span><button class="snd" data-a="sound" aria-pressed="${S.sound!==false}">${S.sound!==false?"Ses açık":"Ses kapalı"}</button></div>
    <div class="board">${chips}</div>
    <div class="turn"><span class="eyebrow">${benim?"Sıra sende":"Sıra: "+h(ad(turnP))}</span><h2>${g.phase==="draw"?(benim?"Kartını çek!":h(ad(turnP))+" çekiyor"):g.phase==="reveal"?"Cevaplar açıldı!":"Herkes cevaplasın!"}</h2></div>
    ${orta}${alt}${ov}
    ${everConn&&!connected?`<p class="onerr">Bağlantı koptu, yeniden bağlanılıyor…</p>`:""}`;
}
/* oyun sonu: tek telefon ekranlarını (bitiş, rapor, paylaş) online veriyle kullan */
function endGame(){
  const R=O.R, g=R&&R.game; if(!g) return null;
  const order=arr(g.order);
  if(!O.endG || O.endG.key!==O.code+g.round){
    O.endG={ key:O.code+g.round, players:order.map(p=>({name:ad(p), score:g.sc[p].score, flags:arr(g.sc[p].flags), no:g.sc[p].no, yesil:g.sc[p].yesil})),
             history:{length:g.played||0}, overlay:{type:"end", who:order.indexOf(g.loser)}, endOverlay:null, online:true };
  }
  return O.endG;
}
function endView(){
  const G=endGame(); const host=O.R.meta.host===ME;
  return `<div class="topbar"><button class="back" data-a="onCik">‹ Çık</button><span class="kodmini">${O.code}</span></div>
    <section class="sheet"><h2>Oyun bitti!</h2>${host?`<button class="btn btn-wine" data-a="onTekrar">Aynı odada tekrar oyna</button>`:`<p class="hint">${h(ad(O.R.meta.host))} yeni oyunu başlatabilir.</p>`}
    ${!NATIVE?`<div class="appcta"><b>Kendi odanı kurmak ister misin?</b><span>${APP_URL?`<a href="${h(APP_URL)}">Ayrıl Kanka'yı indir</a>`:"Ayrıl Kanka çok yakında App Store'da!"}</span></div>`:""}</section>
    ${G.overlay?overlayView():""}`;
}
function view(){
  if(O.screen==="room" && O.R){
    const st=O.R.meta.status;
    if(st==="lobby" || !O.R.game) return lobbyView(O.R);
    if(st==="end" || O.R.game.phase==="end") return endView();
    return playView(O.R);
  }
  return menuView();
}
function click(a,b){
  const v=b.dataset.v!=null?+b.dataset.v:null, g=O.R&&O.R.game;
  if(a==="onMenu"){ S.view="online"; O.screen=O.code&&O.R?"room":"menu"; O.err=""; }
  else if(a==="onKur") return kur();
  else if(a==="onKatil") return katil(document.getElementById("on-kod")?.value);
  else if(a==="onCik"){ cik(); S.view="home"; }
  else if(a==="onLimit") F.set(r("meta/limit"), v);
  else if(a==="onBaslat") baslat();
  else if(a==="onCek"){ if(g) istek("draw", g.round); return; }
  else if(a==="onCevap"){ if(g) F.set(r("ans/"+g.round+"/"+ME), v); return; }
  else if(a==="onOy"){ if(g) F.set(r("votes/"+g.round+"/"+ME), v); return; }
  else if(a==="onDevam"){ if(g) istek("next", g.round); b.disabled=true; return; }
  else if(a==="onCh"){ if(g) istek("ch", g.round*100+g.chSeq, v); b.disabled=true; return; }
  else if(a==="onZorla"){ if(g) F.set(r("game/force"), true); return; }
  else if(a==="onTekrar"){ O.endG=null; F.update(r(), {game:yeniOyun(O.R), "meta/status":"play", ans:null, votes:null, req:null}); return; }
  else if(a==="onDavet"){ davet(b.dataset.l); return; }
  render();
}
async function davet(link){
  const msg="Ayrıl Kanka odasına gel! Kod: "+O.code+" 🚩";
  try{
    const Pl=window.Capacitor&&window.Capacitor.Plugins;
    if(NATIVE && Pl && Pl.Share){ await Pl.Share.share({title:"Ayrıl Kanka!", text:msg, url:link}); return; }
    if(navigator.share){ await navigator.share({text:msg, url:link}); return; }
    await navigator.clipboard.writeText(msg+" "+link); O.err="Link kopyalandı!"; render();
  }catch(e){}
}
function input(e){
  if(e.target.id==="on-ad"){ localStorage.setItem("ak-name", e.target.value); return true; }
  if(e.target.id==="on-kod"){ const v=e.target.value.toUpperCase().replace(/[^A-ZÇĞİÖŞÜ]/g,"").slice(0,4); e.target.value=v; O.joinCode=v; return true; }
  return false;
}
/* davet linkiyle gelindiyse (…/#oda-KNKA) katılma ekranını aç; yarım kalan odaya geri dön */
function acilis(){
  const m=location.hash.match(/^#oda-([A-Za-z]{4})$/);
  if(m){ O.joinCode=m[1].toUpperCase(); S.view="online"; O.screen="menu"; history.replaceState(null,"",location.pathname+location.search); return true; }
  const eski=localStorage.getItem("ak-oda");
  if(eski && hazir() && myName()){ baglan(); O.code=eski; F.get(r("players/"+ME)).then(s=>{ if(s.val()){ katilYaz(myName()).then(()=>{ dinle(); O.screen="room"; S.view="online"; render(); }); } else { localStorage.removeItem("ak-oda"); O.code=""; } }).catch(()=>{}); }
  return false;
}
window.Online = { view, click, input, endGame, acilis, aktif:()=>S.view==="online", hazir };
})();
if(window.Online.acilis()) render();
