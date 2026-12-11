'use client'
import {useEffect,useState,useRef} from 'react'
import {tableNumber} from '@tabilo/shared'
import {GuestMenu,type Menu} from './guest-menu'

async function readMenu(){
 const response=await fetch('/api/v1/menu',{cache:'no-store'})
 if(!response.ok)throw Error(response.status===404?'Scan an active restaurant QR code to view the menu.':'The menu is temporarily unavailable.')
 return response.json() as Promise<Menu>
}
async function openLegacyTable(token:string){
 if(token){
  const response=await fetch('/api/v1/table-sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})})
  if(!response.ok)throw Error(response.status===404?'This table link is invalid or inactive. Ask staff for the restaurant QR code.':'Could not open the menu. Please scan again.')
 }
 return readMenu()
}
export default function TableMenu({photos}:{photos:number[]}){
 const [menu,setMenu]=useState<Menu>(),[message,setMessage]=useState('Opening menu…')
 const [locationToken,setLocationToken]=useState(''),[value,setValue]=useState(''),[busy,setBusy]=useState(false)
 const request=useRef<Promise<Menu>|null>(null),revision=useRef(0),working=useRef(false)
 const badLocation='This restaurant QR is no longer active. Ask staff for the current code.'
 useEffect(()=>{
  let active=true
  function open(rescan=false){
   const hash=location.hash.slice(1)
   if(rescan&&!hash)return
   if(hash.startsWith('location=')){
    revision.current++
    request.current=null
    setMenu(undefined);setValue('');setMessage('');setBusy(false);working.current=false
    const token=hash.slice('location='.length)
    if(!/^[A-Za-z0-9_-]{43}$/.test(token)){setLocationToken('');setMessage(badLocation);return}
    setLocationToken(token)
    return
   }
   if(!request.current||rescan){
    revision.current++
    if(hash)history.replaceState(null,'',location.pathname+location.search)
    setLocationToken('');setMenu(undefined);setMessage('Opening menu…');setBusy(false);working.current=false
    request.current=openLegacyTable(hash)
   }
   const pending=request.current
   pending.then(m=>{if(active&&request.current===pending)setMenu(m)},e=>{
    if(active&&request.current===pending)setMessage(e instanceof TypeError?'Check your connection and scan again.':e.message)
   })
  }
  const hashChanged=()=>open(true)
  open()
  window.addEventListener('hashchange',hashChanged)
  return ()=>{active=false;window.removeEventListener('hashchange',hashChanged)}
 },[])
 async function enter(e:React.FormEvent){
  e.preventDefault()
  if(working.current)return
  const number=tableNumber(value)
  if(number===null){setMessage('Enter the number on your table, from 1 to 9999.');return}
  const attempt=++revision.current
  working.current=true;setBusy(true);setMessage('')
  try{
   const r=await fetch('/api/v1/location-table-sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:locationToken,number})})
   if(!r.ok){
    const result=await r.json().catch(()=>({}))
    throw Error(result.code==='LOCATION_NOT_FOUND'?badLocation:result.code==='TABLE_NOT_AVAILABLE'?'That table number isn’t available at this location. Check your table sign or ask staff.':'Could not open the menu. Try again.')
   }
   const m=await readMenu()
   if(revision.current!==attempt)return
   history.replaceState(null,'',location.pathname+location.search)
   setMenu(m);window.scrollTo(0,0)
  }catch(e){if(revision.current===attempt)setMessage(e instanceof TypeError?'Check your connection and try again.':e instanceof Error?e.message:'Could not open the menu.')}
  finally{if(revision.current===attempt){working.current=false;setBusy(false)}}
 }
 function changeTable(){
  if(!locationToken)return
  if(!window.confirm('Change table? You’ll start a new cart for the next table.'))return
  history.replaceState(null,'',location.pathname+location.search+'#location='+locationToken)
  setValue('');setMessage('');setMenu(undefined);window.scrollTo(0,0)
 }
 if(menu)return <GuestMenu key={menu.session} initial={menu} photos={photos} onChangeTable={locationToken?changeTable:undefined}/>
 if(locationToken)return <div className="guest ordering table-entry">
  <div className="mast"><span className="wordmark">tabilo<span>.</span></span></div>
  <section className="table-entry-card">
   <p className="eyebrow">Dining in</p><h1>Find your table</h1><p>Enter the number printed on your table.</p>
   <form onSubmit={enter}>
    <label htmlFor="table-number">Table number <span lang="gu">ટેબલ નંબર</span></label>
    <input id="table-number" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="e.g. 12" value={value} onChange={e=>{setValue(e.target.value);setMessage('')}} aria-invalid={!!message} aria-describedby={message?'table-entry-message':undefined} required disabled={busy}/>
    {message&&<p className="checkout-notice" id="table-entry-message" role="status">{message}</p>}
    <button className="order-primary" disabled={busy}>{busy?'Opening menu…':'Open menu'}</button>
   </form>
   <small>Not sure? Ask a member of staff for your table number.</small>
  </section>
 </div>
 return <><h1>Table menu</h1><p role="status">{message}</p></>
}
