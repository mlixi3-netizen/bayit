// חישובים בלבד, בלי מסך. תאריכים הם מחרוזות YYYY-MM-DD לפי השעון המקומי.
const pad=n=>String(n).padStart(2,'0');
const isoOf=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>isoOf(new Date());
const dn=s=>{const[y,m,d]=s.split('-').map(Number);return Date.UTC(y,m-1,d)/864e5};
const nd=n=>new Date(n*864e5).toISOString().slice(0,10);
const addM=(s,k,day)=>{const[y,m,d]=s.split('-').map(Number);const t=new Date(Date.UTC(y,m-1+k,1));const last=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate();return t.toISOString().slice(0,8)+pad(Math.min(day||d,last))};
const num=v=>Number.isFinite(+v)?+v:0;

// S = {cfg, tx, plan, cats, tasks}, כל אחד מהם רשימה עם id
function model(S,now){
  const c=S.cfg,cat=Object.fromEntries(S.cats.map(x=>[x.id,x]));
  const fresh=(at,date)=>num(at)>num(c.snapAt)&&date>=c.snapDate;
  const tgt=x=>{
    if(!x)return 0;
    if(x.shifts)return num(c.shifts)*num(c.shiftPay)*num(c.weeks);
    const o=[x.m,x.z].filter(v=>v!=null&&v!=='');
    return x.kind==='out'&&o.length?o.reduce((a,b)=>a+num(b),0)/o.length:num(x.suggest);
  };
  const outs=S.cats.filter(x=>x.kind==='out'),ins=S.cats.filter(x=>x.kind==='in');
  const creditTarget=outs.filter(x=>x.method==='credit').reduce((a,x)=>a+tgt(x),0);
  const spend=(from,to)=>S.tx.filter(t=>t.method==='credit'&&fresh(t.at,t.date)&&t.date>from&&t.date<=to).reduce((a,t)=>a+(t.dir==='out'?1:-1)*num(t.amount),0);
  const cut=k=>addM(c.cutoff,k,num(c.cutDay));
  const logged=k=>(k?0:num(c.credit))+spend(cut(k-1),cut(k));
  const amount=(p,k=0)=>{
    if(p.auto==='charge')return k||c.useTarget?Math.max(creditTarget,logged(k)):logged(0);
    if(p.auto==='cat')return tgt(cat[p.cat])*(num(p.mult)||1);
    if(p.auto==='shifts')return num(c.shifts)*num(c.shiftPay);
    return num(p.amount);
  };
  const dateOf=(p,k=0)=>p.auto==='charge'?addM(c.chargeDate,k,num(c.chargeDay)):p.rep==='w'?nd(dn(p.date)+7*k):p.rep?addM(p.date,num(p.rep)*k,num(p.day)):p.date;
  const horizon=addM(c.chargeDate,1,num(c.chargeDay));
  const occ=[];
  for(const p of S.plan)if(!p.done)for(let k=0;k<60;k++){
    const date=dateOf(p,k);if(k&&date>horizon)break;
    occ.push({p,k,date,dir:p.dir,amount:amount(p,k)});
    if(!p.rep)break;
  }
  occ.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:(a.dir===b.dir?0:a.dir==='in'?-1:1));
  let balance=num(c.balance);
  for(const t of S.tx)if(t.method!=='credit'&&fresh(t.at,t.date))balance+=(t.dir==='in'?1:-1)*num(t.amount);
  for(const p of S.plan)if(p.done&&fresh(p.doneAt,p.doneDate))balance+=(p.dir==='in'?1:-1)*num(p.amount);
  const d0=dn(now),end=Math.max(dn(horizon),d0+7),days=[];
  for(let d=d0;d<=end;d++)days.push({date:nd(d),bal:0,ev:[]});
  let run=balance;
  for(const o of occ){const i=Math.max(0,dn(o.date)-d0);if(i<days.length)days[i].ev.push(o)}
  for(const d of days){for(const o of d.ev){run+=(o.dir==='in'?1:-1)*o.amount;o.after=run}d.bal=run}
  let low=days[0];for(const d of days)if(d.bal<low.bal)low=d;
  // כמה עוד אפשר לקנות באשראי עד סוף המחזור
  const kc=now<=cut(0)?0:1,cutDate=cut(kc),chDate=addM(c.chargeDate,kc,num(c.chargeDay));
  const chDay=days.find(d=>d.date===chDate)||days[days.length-1];
  const charge=S.plan.find(p=>!p.done&&p.auto==='charge');
  const room=charge?chDay.bal+amount(charge,kc)-logged(kc):null;
  const left=Math.max(1,dn(cutDate)-d0+1);
  const month=(now>c.budgetFrom?now:c.budgetFrom).slice(0,7);
  const act={};
  for(const t of S.tx)if(t.date.slice(0,7)===month)act[t.cat]=(act[t.cat]||0)+((cat[t.cat]||{}).kind===(t.dir)?1:-1)*num(t.amount);
  for(const p of S.plan)if(p.done&&p.cat&&p.doneDate.slice(0,7)===month)act[p.cat]=(act[p.cat]||0)+num(p.amount);
  const sum=l=>l.reduce((a,x)=>a+tgt(x),0);
  return{cat,tgt,amount,dateOf,occ,balance,days,low,horizon,room,perDay:room==null?null:room/left,left,cutDate,creditTarget,outs,ins,income:sum(ins),expense:sum(outs),month,act,logged};
}
// השינויים כשתשלום מהתוכנית קרה
function doneOps(S,M,p,amt,date,at,newId){
  const ops=[['set','plan/'+p.id,{...strip(p),done:true,amount:amt,auto:null,rep:null,doneAt:at,doneDate:date}]];
  const undo=[['set','plan/'+p.id,strip(p)]];
  if(p.rep){
    const n={...strip(p),date:M.dateOf(p,1)};
    ops.push(['set','plan/'+newId,n]);undo.unshift(['delete','plan/'+newId]);
  }
  if(p.auto==='charge'){
    const c=S.cfg;
    ops.push(['set','config/main',{...c,chargeDate:addM(c.chargeDate,1,c.chargeDay),cutoff:addM(c.cutoff,1,c.cutDay),credit:0,useTarget:true}]);
    undo.push(['set','config/main',{...c}]);
  }
  return{ops,undo};
}
const strip=o=>{const{id,...r}=o;return r};
