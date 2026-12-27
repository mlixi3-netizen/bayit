// מחבר את המסך לנתונים. הקישור הסודי נמצא אחרי ה-# ולכן לא נשלח לאתר שמגיש את הדף.
window.house=(()=>{
  const K='bayit-link',C='bayit-docs',COLS=['tx','plan','cats','tasks'];
  const ls={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}},del(k){try{localStorage.removeItem(k)}catch{}}};
  const RE=/^#?([\w-]{20,120})~([\w-]{20,120})$/;
  let link=RE.test(location.hash)?location.hash.slice(1):ls.get(K);
  if(!link||!RE.test(link))return null;
  if(ls.get(K)!==link){ls.set(K,link);ls.del(C)}
  if(location.hash.slice(1)!==link)history.replaceState(null,'','#'+link);
  const[,id,key]=RE.exec(link);
  const API=/^(127\.0\.0\.1|localhost)$/.test(location.hostname)?'/exec':'https://script.google.com/macros/s/'+id+'/exec';
  let docs={},rev=null,fresh=false,wait=null,writing=0,gen=0;
  try{const c=JSON.parse(ls.get(C)||'null');if(c&&c.docs)docs=c.docs}catch{}
  const subs=[],fire=()=>subs.forEach(f=>f());
  const err=(code,m)=>Object.assign(new Error(m||code),{code});
  async function call(body){
    const stop=new AbortController(),t=setTimeout(()=>stop.abort(),30000);
    try{const r=await fetch(API,{method:'POST',body:JSON.stringify({key,...body}),credentials:'omit',referrerPolicy:'no-referrer',signal:stop.signal});if(!r.ok)throw err('unavailable');
      const j=await r.json();if(j.err)throw err(j.err==='key'?'revoked':j.err==='bad'?'invalid_argument':'unavailable');return j}
    catch(e){throw e.code&&typeof e.code==='string'?e:err('unavailable')}finally{clearTimeout(t)}
  }
  const take=j=>{rev=j.rev;const was=fresh;fresh=true;if(j.docs){docs=j.docs;ls.set(C,JSON.stringify({docs}));fire()}else if(!was)fire()};
  // שינויים מוצגים מיד, ואז נשלחים יחד בפנייה אחת
  function write(op){
    const back=op[1]in docs?docs[op[1]]:undefined;docs={...docs};if(op[0]==='delete')delete docs[op[1]];else docs[op[1]]=JSON.parse(JSON.stringify(op[2]));gen++;fire();
    if(!wait){const w=wait={ops:[],undo:[]};w.done=new Promise((ok,no)=>setTimeout(async()=>{wait=null;writing++;const g=gen;
      try{const j=await call({ops:w.ops});writing--;if(!writing&&!wait&&g===gen)take(j);ok()}
      catch(e){writing--;docs={...docs};for(const[p,b]of w.undo.reverse())if(b===undefined)delete docs[p];else docs[p]=b;fire();no(e)}}))}
    wait.ops.push(op);wait.undo.push([op[1],back]);return wait.done;
  }
  let polling=false,fails=0;
  async function poll(){if(polling||writing||wait)return;polling=true;const g=gen;
    try{const j=await call({rev});fails=0;if(g===gen&&!writing&&!wait)take(j)}catch(e){fails++;if(e.code==='revoked'||(!fresh&&fails===1&&!Object.keys(docs).length)||fails===4)house.onfail?.(e)}finally{polling=false}}
  const meta=()=>({fromCache:!fresh,hasPendingWrites:!!writing});
  const snap=p=>({id:p.split('/')[1],exists:p in docs,data:()=>docs[p],metadata:meta()});
  const list=c=>{const l=Object.keys(docs).filter(k=>k.startsWith(c+'/')).map(snap);return{docs:l,size:l.length,empty:!l.length,metadata:meta()}};
  const on=(f)=>{subs.push(f);setTimeout(f)};
  setTimeout(poll);setInterval(()=>document.hidden||poll(),25000);
  addEventListener('visibilitychange',()=>document.hidden||poll());addEventListener('online',poll);
  const house={doc:p=>({set:d=>write(['set',p,d]),delete:()=>write(['delete',p]),onSnapshot:f=>on(()=>f(snap(p)))}),collection:c=>({onSnapshot:f=>on(()=>f(list(c)))}),onfail:null,poll,COLS};
  return house;
})();
