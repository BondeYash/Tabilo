'use client'
import {useEffect,useState} from 'react'
import {io} from 'socket.io-client'
import {priceLabel,transitions} from '@tabilo/shared'
import './kitchen.css'

const base='/api/v1/staff'
type Order={reference:string;createdAt:string;tableLabel:string;tableNumber?:number|null;status:string;version:number;totalPaise:number;
 lines:{sourceRow:number;name:string;gujarati?:string;category?:string;unitPaise:number;quantity:number}[]}
const actions:Record<string,string>={ACCEPTED:'Acknowledge',PREPARING:'Start preparing',READY:'Mark ready',COMPLETED:'Complete',REJECTED:'Reject',CANCELLED:'Cancel'}
const lanes=[
 {id:'new',title:'New orders',statuses:['PENDING'],empty:'New table orders will appear here.'},
 {id:'cooking',title:'In the kitchen',statuses:['ACCEPTED','PREPARING'],empty:'Acknowledged and preparing orders go here.'},
 {id:'ready',title:'Ready to serve',statuses:['READY'],empty:'Orders marked ready go here.'}
]
const statusLabels:Record<string,string>={PENDING:'New',ACCEPTED:'Acknowledged',PREPARING:'Preparing',READY:'Ready'}
function elapsed(createdAt:string,now:number){
 const minutes=Math.max(0,Math.floor((now-Date.parse(createdAt))/60000))
 return minutes===0?'Just now':minutes<60?minutes+' min':Math.floor(minutes/60)+'h '+minutes%60+'m'
}
export default function StaffQueue(){
 const [signed,setSigned]=useState<boolean|null>(null),[key,setKey]=useState('')
 const [staffID,setStaffID]=useState(''),[staffPassword,setStaffPassword]=useState('')
 const [demoLogin,setDemoLogin]=useState(false)
 const demoHost=typeof window!=='undefined'&&['127.0.0.1','localhost','[::1]'].includes(window.location.hostname)
 const [orders,setOrders]=useState<Order[]>([]),[notice,setNotice]=useState(''),[sync,setSync]=useState('')
 const [revision,setRevision]=useState(0),[busy,setBusy]=useState(false)
 const [lastSync,setLastSync]=useState<number|null>(null),[now,setNow]=useState(()=>Date.now())
 const [issue,setIssue]=useState<{reference:string;status:string}|null>(null),[reason,setReason]=useState('')
 useEffect(()=>{const clock=setInterval(()=>setNow(Date.now()),15000);return ()=>clearInterval(clock)},[])
 useEffect(()=>{
  if(signed===false)return
  let active=true,sequence=0
  async function refresh(){
   const n=++sequence
   try{
    const r=await fetch(base+'/orders',{cache:'no-store',signal:AbortSignal.timeout(8000)})
    if(!active||n!==sequence)return
    if(r.status===401){setOrders([]);setSigned(false);return}
    if(!r.ok)throw Error()
    const items=await r.json()
    if(active&&n===sequence){setSigned(true);setOrders(items);setLastSync(Date.now());setSync('')}
   }catch{if(active&&n===sequence)setSync('Connection interrupted. Reconnecting…')}
  }
  void refresh()
  const socket=signed?io({path:base+'/events',addTrailingSlash:false,transports:['polling']}):null
  socket?.on('connect',refresh).on('queue-changed',refresh).on('disconnect',()=>{if(active)setSync('Reconnecting…')})
  const timer=setInterval(refresh,10000)
  window.addEventListener('online',refresh)
  return ()=>{active=false;clearInterval(timer);window.removeEventListener('online',refresh);socket?.disconnect()}
 },[signed,revision])
 async function login(e:React.FormEvent){
  e.preventDefault();setBusy(true)
  try{
   const r=await fetch(base+'/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(demoLogin?{key:key.trim()}:{username:staffID.trim().toLowerCase(),password:staffPassword})})
   if(!r.ok){setNotice(r.status===429?'Too many attempts. Try again in 10 minutes.':demoLogin?'Check the local demo key and try again.':'Check your staff ID and password, or ask the Tabilo operator to reset access.');return}
   setKey('');setStaffPassword('');setNotice('');setSigned(true)
  }catch{setNotice('Could not reach the local server.')}
  finally{setBusy(false)}
 }
 async function update(order:Order,status:string,reason:string|null=null){
  if(['REJECTED','CANCELLED'].includes(status)&&!reason?.trim())return
  setBusy(true)
  try{
   const r=await fetch(base+'/orders/'+order.reference+'/status',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:order.version,status,reason})})
   if(r.ok||r.status===409){setIssue(null);setReason('')}
   setNotice(r.ok?'':r.status===409?'Another staff member updated this order. The queue has been refreshed.':'Update failed. Check the current order before retrying.')
  }catch{setNotice('Connection interrupted. Check the refreshed status before retrying.')}
  finally{setRevision(v=>v+1);setBusy(false)}
 }
 async function logout(){
  try{const r=await fetch(base+'/session',{method:'DELETE'})
   if(!r.ok&&r.status!==401)throw Error()
   setOrders([]);setSigned(false);setNotice('');setIssue(null);setReason('')
  }catch{setNotice('Sign-out failed. Try again.')}
 }
 const wordmark=<span className="kitchen-brand">tabilo<span>.</span></span>
 if(signed===false)return <div className="kitchen kitchen-login">
  <div className="kitchen-login-card">{wordmark}<span className="kitchen-kicker">Staff workspace</span>
   <h1>Kitchen sign-in</h1><p>Open the live order board for your restaurant.</p>
   <form onSubmit={login}>
    {demoLogin?<label>Local staff key<input type="password" value={key} onChange={e=>setKey(e.target.value)} required/></label>:
     <><label>Staff ID<input name="username" autoComplete="username" value={staffID} onChange={e=>setStaffID(e.target.value)} required/></label>
     <label>Password<input name="password" type="password" autoComplete="current-password" value={staffPassword} onChange={e=>setStaffPassword(e.target.value)} required/></label></>}
    <button className="kitchen-primary" disabled={busy}>{busy?'Signing in…':'Sign in'}</button>
   </form>
   {demoHost&&<button type="button" className="staff-demo-switch" disabled={busy} onClick={()=>{setDemoLogin(v=>!v);setKey('');setStaffPassword('');setNotice('')}}>{demoLogin?'Use staff ID and password':'Use local demo key'}</button>}
   {notice&&<p className="kitchen-note" role="status">{notice}</p>}
  </div></div>
 const columns=lanes.map(lane=>({...lane,tickets:orders.filter(order=>lane.statuses.includes(order.status))}))
 return <div className="kitchen">
  <div className="kitchen-top"><div className="kitchen-heading">{wordmark}<span className="kitchen-divider"/><h1>Kitchen queue</h1></div>
   <div className="kitchen-meta"><span className={'kitchen-connection '+(sync?'degraded':!lastSync?'syncing':'')} role="status"><i aria-hidden="true"/>{sync?'Reconnecting':lastSync?'Synced':'Connecting'}</span>{signed&&<button onClick={logout} disabled={busy}>Sign out</button>}</div>
  </div>
  <div className="kitchen-intro"><div><div className="kitchen-kicker">Service board</div><h2>Orders in service</h2><p>See what just came in, what’s cooking, and what’s ready to serve.</p></div>
   <div className="kitchen-total"><strong>{orders.length}</strong><span>{orders.length===1?'Active order':'Active orders'}</span></div>
  </div>
  {(sync||notice)&&<p role="status" className="kitchen-note">{sync?'Connection interrupted. Showing the last synced orders until reconnection. ':''}{notice}</p>}
  {!signed&&<p role="status" className="kitchen-note">Loading…</p>}
  {signed&&!orders.length&&<p className="kitchen-zero">No active orders.</p>}
  <div className="kitchen-board">
  {columns.map(lane=><section key={lane.id} className={'kitchen-lane lane-'+lane.id} aria-labelledby={'lane-'+lane.id}>
   <div className="lane-heading"><i aria-hidden="true"/><h2 id={'lane-'+lane.id}>{lane.title}</h2><span className="lane-count">{lane.tickets.length}</span></div>
   <div className="kitchen-tickets">
   {!lane.tickets.length&&<p className="lane-empty">{lane.empty}</p>}
   {lane.tickets.map(order=><article className="kitchen-ticket" key={order.reference}>
    <div className="ticket-head"><div><span className="ticket-label">Dine-in</span><h3>{order.tableNumber!=null?'Table '+order.tableNumber:order.tableLabel}</h3></div>
     <div className="ticket-when"><time dateTime={order.createdAt} title={new Date(order.createdAt).toLocaleString()}>{elapsed(order.createdAt,now)}</time><span className="ticket-status">{statusLabels[order.status]??order.status}</span></div>
    </div>
    <p className="ticket-ref">Ref <span>{order.reference}</span></p>
    <ul className="ticket-items" aria-label="Ordered dishes">{order.lines.map(line=><li key={line.sourceRow}>
     <div><strong>{line.name}</strong>{line.gujarati&&<span lang="gu">{line.gujarati}</span>}{line.category&&<small>{line.category}</small>}</div>
     <span className="ticket-price">{line.quantity} × {priceLabel(line.unitPaise)}</span>
    </li>)}</ul>
    <p className="ticket-total">Total <b>{priceLabel(order.totalPaise)}</b></p>
    {issue?.reference===order.reference?<form className="ticket-issue" onSubmit={e=>{e.preventDefault();void update(order,issue.status,reason.trim())}}>
     <label htmlFor={'reason-'+order.reference}>Reason to {actions[issue.status].toLowerCase()}</label><textarea id={'reason-'+order.reference} value={reason} onChange={e=>setReason(e.target.value)} required maxLength={300}/>
     <div className="ticket-secondary"><button type="button" disabled={busy} onClick={()=>{setIssue(null);setReason('')}}>Back</button><button type="submit" disabled={busy||!!sync||!reason.trim()}>Confirm {actions[issue.status].toLowerCase()}</button></div>
    </form>:<div className="ticket-actions">{transitions[order.status]?.filter(status=>!['REJECTED','CANCELLED'].includes(status)).map(status=><button className="kitchen-primary" key={status} disabled={busy||!!sync} onClick={()=>update(order,status)}>{actions[status]} <span aria-hidden="true">→</span></button>)}
     <div className="ticket-secondary">{transitions[order.status]?.filter(status=>['REJECTED','CANCELLED'].includes(status)).map(status=><button key={status} disabled={busy||!!sync} onClick={()=>{setIssue({reference:order.reference,status});setReason('')}}>{actions[status]}</button>)}</div>
    </div>}
   </article>)}</div>
  </section>)}
  </div>
 </div>
}
