'use client'
import {useEffect,useState} from 'react'
import {io} from 'socket.io-client'
import {priceLabel,transitions} from '@tabilo/shared'

const base='/api/v1/staff'
type Order={reference:string;createdAt:string;tableLabel:string;status:string;version:number;totalPaise:number;
 lines:{sourceRow:number;name:string;gujarati?:string;category?:string;unitPaise:number;quantity:number}[]}
const actions:Record<string,string>={ACCEPTED:'Acknowledge',PREPARING:'Start preparing',READY:'Mark ready',COMPLETED:'Complete',REJECTED:'Reject',CANCELLED:'Cancel'}
export default function StaffQueue(){
 const [signed,setSigned]=useState<boolean|null>(null),[key,setKey]=useState('')
 const [orders,setOrders]=useState<Order[]>([]),[notice,setNotice]=useState(''),[sync,setSync]=useState('')
 const [revision,setRevision]=useState(0),[busy,setBusy]=useState(false)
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
    if(active&&n===sequence){setSigned(true);setOrders(items);setSync('')}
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
   const r=await fetch(base+'/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:key.trim()})})
   if(!r.ok){setNotice('Sign-in failed. Check the local staff key.');return}
   setKey('');setNotice('');setSigned(true)
  }catch{setNotice('Could not reach the local server.')}
  finally{setBusy(false)}
 }
 async function update(order:Order,status:string){
  const reason=['REJECTED','CANCELLED'].includes(status)?window.prompt('Reason for '+actions[status].toLowerCase()):null
  if(['REJECTED','CANCELLED'].includes(status)&&!reason?.trim())return
  setBusy(true)
  try{
   const r=await fetch(base+'/orders/'+order.reference+'/status',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:order.version,status,reason})})
   setNotice(r.ok?'':r.status===409?'Another staff member updated this order. The queue has been refreshed.':'Update failed. Check the current order before retrying.')
  }catch{setNotice('Connection interrupted. Check the refreshed status before retrying.')}
  finally{setRevision(v=>v+1);setBusy(false)}
 }
 async function logout(){
  try{const r=await fetch(base+'/session',{method:'DELETE'})
   if(!r.ok&&r.status!==401)throw Error()
   setOrders([]);setSigned(false);setNotice('')
  }catch{setNotice('Sign-out failed. Try again.')}
 }
 if(signed===false)return <><h1>Staff sign-in</h1><form onSubmit={login}><label htmlFor="key">Local staff key</label><input id="key" type="password" value={key} onChange={e=>setKey(e.target.value)} required/><button disabled={busy}>Sign in</button></form><p role="status">{notice}</p></>
 return <><header><h1>Kitchen queue</h1>{signed&&<button onClick={logout}>Sign out</button>}</header>
 <p role="status">{sync||notice||(!signed?'Loading…':'')}</p>
 {signed&&!orders.length&&<p>No active orders.</p>}
 {orders.map(order=><article key={order.reference}><h2>{order.tableLabel}</h2><p><time dateTime={order.createdAt}>{new Date(order.createdAt).toLocaleString()}</time> · <strong>{order.status}</strong></p>
 <small>Reference {order.reference}</small><ul>{order.lines.map(line=><li key={line.sourceRow}><div><strong>{line.name}</strong>{line.gujarati&&<div lang="gu">{line.gujarati}</div>}{line.category&&<small>{line.category}</small>}</div><span>{line.quantity} × {priceLabel(line.unitPaise)}</span></li>)}</ul>
 <p>Total {priceLabel(order.totalPaise)}</p><div className="controls">{transitions[order.status]?.map(status=><button key={status} disabled={busy||!!sync} onClick={()=>update(order,status)}>{actions[status]}</button>)}</div></article>)}</>
}
