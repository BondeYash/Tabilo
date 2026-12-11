'use client'
import {useCallback,useEffect,useState,type FormEvent} from 'react'
import QRCode from 'qrcode'
import {priceLabel,type MenuItem} from '@tabilo/shared'
import './operator.css'

const api='/api/v1/operator'
type Branch={id:string;hasLocationQr:boolean;tables:{label:string;number:number|null;active:boolean}[];staff:{id:string;username:string;active:boolean}[]}
type Listing={id:string;name:string;branches:{id:string}[]}
type Restaurant={id:string;name:string;branches:Branch[];items:MenuItem[]}
type Credentials={username:string;password:string}
type QR={url:string;image:string;table:string}
const field=(f:FormData,k:string)=>String(f.get(k)??'').trim()
const esc=encodeURIComponent
async function request(path:string,method='GET',body?:unknown){
 return fetch(api+path,{method,cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})})
}
const captions:Record<number,string>={400:'Check the fields and try again.',401:'Sign in with an operator account.',404:'This record no longer exists. Reload the workspace.',409:'That name or ID is already in use, or another change won the race. Refresh and try again.',429:'Too many sign-in attempts. Try again in 10 minutes.'}
function errorFor(r:Response){return captions[r.status]??'That didn’t work. Check the connection and try again.'}
function DishForm({item,onSave,busy}:{item?:MenuItem;onSave:(body:Omit<MenuItem,'sourceRow'>)=>void;busy:boolean}){
 const [variable,setVariable]=useState(item?.pricePaise===null)
 return <form className="op-form" onSubmit={e=>{
  e.preventDefault()
  const data=new FormData(e.currentTarget),value=field(data,'price')
  if(!variable&&!/^\d{1,5}(?:\.\d{1,2})?$/.test(value))return
  const [rupees,paise='']=value.split('.')
  onSave({english:field(data,'english'),gujarati:field(data,'gujarati'),category:field(data,'category'),serving:field(data,'serving'),pricePaise:variable?null:Number(rupees)*100+Number(paise.padEnd(2,'0')),available:data.has('available')})
 }}>
  <label>Dish name<input name="english" required maxLength={120} defaultValue={item?.english}/></label>
  <label>Gujarati name<input name="gujarati" lang="gu" maxLength={150} defaultValue={item?.gujarati}/></label>
  <label>Category<input name="category" required maxLength={80} defaultValue={item?.category}/></label>
  <label>Serving size<input name="serving" maxLength={80} defaultValue={item?.serving} placeholder="Optional"/></label>
  <label>Price in rupees<input name="price" inputMode="decimal" pattern="[0-9]{1,5}([.][0-9]{1,2})?" disabled={variable} required={!variable} defaultValue={typeof item?.pricePaise==='number'?item.pricePaise/100:''}/></label>
  <div className="op-checks"><label><input type="checkbox" checked={variable} onChange={e=>setVariable(e.target.checked)}/> Ask staff for price</label><label><input type="checkbox" name="available" defaultChecked={item?.available!==false}/> Available to order</label></div>
  <button className="op-primary" disabled={busy}>{item?'Save dish':'Add dish'}</button>
 </form>
}
export default function Operator(){
 const [signed,setSigned]=useState<boolean|null>(null),[list,setList]=useState<Listing[]>([])
 const [selected,setSelected]=useState(''),[restaurant,setRestaurant]=useState<Restaurant>(),[branchId,setBranchId]=useState('')
 const [panel,setPanel]=useState<'menu'|'tables'|'staff'>('menu'),[busy,setBusy]=useState(false)
 const [message,setMessage]=useState(''),[problem,setProblem]=useState(false)
 const [editing,setEditing]=useState<number|null>(null),[dishSearch,setDishSearch]=useState('')
 const [credentials,setCredentials]=useState<Credentials|null>(null),[qr,setQR]=useState<QR|null>(null)
 const notify=(text:string,isProblem=false)=>{setMessage(text);setProblem(isProblem)}
 const refreshList=useCallback(async()=>{
  const r=await request('/restaurants')
  if(r.status===401){setSigned(false);return}
  if(!r.ok)throw Error(errorFor(r))
  const rows=await r.json() as Listing[]
  setSigned(true);setList(rows);setSelected(prev=>prev||rows[0]?.id||'')
 },[])
 const load=useCallback(async(id:string,signal?:AbortSignal)=>{
  const r=await fetch(api+'/restaurants/'+esc(id),{cache:'no-store',signal})
  if(r.status===401){setSigned(false);return}
  if(!r.ok)throw Error(errorFor(r))
  const row=await r.json() as Restaurant
  if(signal?.aborted)return
  setRestaurant(row)
  setBranchId(prev=>row.branches.some(branch=>branch.id===prev)?prev:row.branches[0]?.id||'')
 },[])
 useEffect(()=>{void refreshList().catch(()=>{setSigned(null);setMessage('Can’t reach Tabilo. Reload to retry.');setProblem(true)})},[refreshList])
 useEffect(()=>{
  if(!selected||!signed)return
  const c=new AbortController()
  void load(selected,c.signal).catch(e=>{if(!c.signal.aborted){setMessage(e.message);setProblem(true)}})
  return ()=>c.abort()
 },[selected,signed,load])
 async function login(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const form=e.currentTarget,data=new FormData(form);setBusy(true);notify('')
  try {
   const r=await request('/session','POST',{username:field(data,'username').toLowerCase(),password:String(data.get('password')??'')})
   if(!r.ok){notify(errorFor(r),true);return}
   form.reset();await refreshList()
  }catch{notify('Unable to connect. Try again.',true)}finally{setBusy(false)}
 }
 async function mutate(path:string,method:string,payload:unknown,success:string,after?:(r:Response)=>Promise<void>,refresh='detail'){
  if(busy)return
  setBusy(true);notify('');setQR(null);setCredentials(null)
  try{
   const r=await request(path,method,payload)
   if(r.status===401)setSigned(false)
   if(!r.ok){notify(errorFor(r),true);return}
   if(after)await after(r)
   if(refresh==='all')await refreshList()
   if(selected&&refresh!=='none')await load(selected)
   notify(success)
  }catch{notify('Could not finish the request. Reload before trying again.',true)}finally{setBusy(false)}
 }
 function selectRestaurant(id:string){
  setSelected(id);setRestaurant(undefined);setBranchId('');setEditing(null);setDishSearch('');setQR(null);setCredentials(null);notify('')
 }
 function switchPanel(next:typeof panel){setPanel(next);setQR(null);setCredentials(null);notify('')}
 async function signOut(){
  try{const r=await request('/session','DELETE');if(!r.ok&&r.status!==401)throw Error()
   setSigned(false);setSelected('');setList([]);setRestaurant(undefined);setQR(null);setCredentials(null);notify('')
  }catch{notify('Could not sign out. Try again.',true)}
 }
 async function showQR(r:Response,table:string){
  const {url}=await r.json() as {url:string}
  const image=await QRCode.toDataURL(url,{width:240,margin:2})
  setQR({url,image,table})
 }
 async function copy(value:string){
  try{await navigator.clipboard.writeText(value);notify('Copied.')}
  catch{notify('Clipboard unavailable. Select and copy the text manually.',true)}
 }
 const branch=restaurant?.branches.find(b=>b.id===branchId)
 const root='/restaurants/'+esc(selected),branchRoot=root+'/branches/'+esc(branchId)
 const alert=message&&<p className={'op-notice '+(problem?'op-error':'')} role="status">{message}</p>
 const brand=<a className="op-brand" href="/operator" aria-label="Tabilo Operator">tabilo<span>.</span></a>
 if(signed!==true)return <div className="operator op-gate"><section className="op-card">
  {brand}<p className="op-label">Platform administration</p><h1>Operator sign-in</h1><p>Manage restaurants, menus, table QR codes and kitchen accounts.</p>
  {signed===false?<form className="op-form" onSubmit={login}><label>Operator ID<input name="username" autoComplete="username" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" required/></label><button className="op-primary" disabled={busy}>Sign in</button></form>:<p role="status">Connecting to Tabilo…</p>}
  {alert}
 </section></div>

 return <div className="operator">
 <div className="op-nav">{brand}<strong>Operator console</strong><button onClick={signOut} disabled={busy}>Sign out</button></div>
 <div className="op-hero"><p className="op-label">Control center</p><h1>Restaurant setup</h1><p>Set up the restaurant here. Kitchen staff sign in separately to work tickets.</p></div>
 {alert}
 <div className="op-layout">
  <aside className="op-card op-sidebar"><h2>Restaurants <span>{list.length}</span></h2>
   <nav aria-label="Restaurants">{list.map(row=><button type="button" key={row.id} aria-current={row.id===selected?'true':undefined} disabled={busy} onClick={()=>selectRestaurant(row.id)}><b>{row.name}</b><span>{row.branches.length} {row.branches.length===1?'branch':'branches'}</span></button>)}</nav>
   <details open={list.length===0||undefined}><summary>New restaurant</summary><form className="op-form" onSubmit={e=>{
    e.preventDefault();const d=new FormData(e.currentTarget)
    const id=field(d,'id')
    void mutate('/restaurants','POST',{id,name:field(d,'name'),branch:field(d,'branch')},'Restaurant created.',async()=>{selectRestaurant(id);await refreshList()},'none')
   }}>
   <label>Restaurant name<input name="name" maxLength={100} required/></label>
   <label>Restaurant ID<input name="id" pattern="[a-z][a-z0-9\-]{1,39}" placeholder="green-leaf" required/></label>
   <label>First branch ID<input name="branch" pattern="[a-z][a-z0-9\-]{1,39}" defaultValue="main" required/></label>
   <button className="op-primary" disabled={busy}>Create restaurant</button></form></details>
  </aside>
  {restaurant&&restaurant.id===selected?<section className="op-work">
   <div className="op-card op-restaurant"><div><p className="op-label">Restaurant workspace</p><h2>{restaurant.name}<span className="op-id">{restaurant.id}</span></h2></div>
    <details><summary>Settings</summary><form className="op-form" key={restaurant.id+restaurant.name} onSubmit={e=>{e.preventDefault();void mutate(root,'PATCH',{name:field(new FormData(e.currentTarget),'name')},'Name saved.',undefined,'all')}}>
     <label>Restaurant name<input name="name" required maxLength={100} defaultValue={restaurant.name}/></label><button className="op-primary" disabled={busy}>Save name</button></form></details></div>
   <div className="op-tabs" aria-label="Restaurant tools">{(['menu','tables','staff'] as const).map(name=><button key={name} aria-pressed={panel===name} disabled={busy} onClick={()=>switchPanel(name)}>{name==='menu'?'Menu':name==='tables'?'Tables & QR':'Staff accounts'}</button>)}</div>
   {panel==='menu'?<div className="op-card"><div className="op-section-title"><div><h3>Menu items</h3><p>One menu for all branches of this restaurant.</p></div><span>{restaurant.items.length}</span></div>
    <details><summary>Add a dish</summary><DishForm key={restaurant.id} busy={busy} onSave={data=>void mutate(root+'/menu','POST',data,'Dish added.')}/></details>
    <label className="op-menu-search">Find a dish<input type="search" value={dishSearch} onChange={e=>setDishSearch(e.target.value)} placeholder="Name or category"/></label>
    <div className="op-rows">{restaurant.items.filter(item=>[item.english,item.gujarati,item.category].join(' ').toLowerCase().includes(dishSearch.trim().toLowerCase())).map(item=><div className="op-dish" key={item.sourceRow}>
     <div className="op-row"><div><b>{item.english}</b><small>{item.category}{item.gujarati&&<> · <span lang="gu">{item.gujarati}</span></>}</small></div><span>{priceLabel(item.pricePaise)}</span><span className={'op-pill '+(item.available===false?'off':'')}>{item.available===false?'Unavailable':item.pricePaise===null?'Quote only':'Available'}</span><button aria-label={'Edit '+item.english} disabled={busy} onClick={()=>setEditing(editing===item.sourceRow?null:item.sourceRow)}>{editing===item.sourceRow?'Close':'Edit'}</button></div>
     {editing===item.sourceRow&&<DishForm item={item} busy={busy} onSave={data=>void mutate(root+'/menu/'+item.sourceRow,'PATCH',data,'Dish saved.',async()=>setEditing(null))}/>}
    </div>)}</div>
    {!restaurant.items.length&&<p>Add your first dish to get started.</p>}
   </div>:<div className="op-card">
    <div className="op-section-title"><div><h3>{panel==='tables'?'Location QR & tables':'Kitchen staff'}</h3><p>{panel==='tables'?'Print one ordering QR for this branch. Guests enter the number on their table.':'Staff can open kitchen tickets in their assigned branch only.'}</p></div></div>
    <div className="op-branch"><label>Branch<select value={branchId} disabled={busy} onChange={e=>{setBranchId(e.target.value);setQR(null);setCredentials(null);notify('')}}>{restaurant.branches.map(b=><option key={b.id}>{b.id}</option>)}</select></label>
     <details><summary>Add branch</summary><form className="op-form" onSubmit={e=>{e.preventDefault();const id=field(new FormData(e.currentTarget),'id');void mutate(root+'/branches','POST',{id},'Branch added.',async()=>setBranchId(id),'all')}}><label>Branch ID<input name="id" required pattern="[a-z][a-z0-9\-]{1,39}"/></label><button className="op-primary" disabled={busy}>Create branch</button></form></details></div>
    {branch&&panel==='tables'&&<>
     <div className="op-location"><div><h4>Ordering QR</h4><p>{branch.hasLocationQr?'This branch has an active ordering QR. Replacing it invalidates the old printed code.':'Create one QR to print on all tables at this branch.'}</p></div>
      <button className="op-primary" disabled={busy} onClick={()=>{if(!branch.hasLocationQr||window.confirm('Replace the shared QR for this location? You’ll need to replace every printed copy.'))void mutate(branchRoot+'/location-qr','POST',{rotate:branch.hasLocationQr},'Location QR created.',r=>showQR(r,restaurant.name+' · '+branch.id))}}>{branch.hasLocationQr?'Replace location QR':'Create location QR'}</button>
     </div>
     {qr&&<div className="op-result"><div><h4>{qr.table}</h4><p>Download or copy the shared QR now. The original link is not retrievable once you close this panel.</p><p><a href={qr.url} target="_blank" rel="noreferrer">Open guest link</a> · <a href={qr.image} download={'tabilo-location-qr.png'}>Download QR</a></p><button onClick={()=>copy(qr.url)}>Copy guest link</button> <button onClick={()=>setQR(null)}>Hide</button></div><img width={144} height={144} src={qr.image} alt={'Ordering QR code for '+qr.table}/></div>}
     <form className="op-inline" onSubmit={e=>{e.preventDefault();const number=field(new FormData(e.currentTarget),'number');void mutate(branchRoot+'/tables','POST',{number},'Table added.')}}><label>Table number<input name="number" required inputMode="numeric" maxLength={4} placeholder="12"/></label><button className="op-primary" disabled={busy}>Add table</button></form>
     <div className="op-rows">{branch.tables.map(table=><div key={table.label}>
      <div className="op-row"><b>{table.number===null?table.label:'Table '+table.number}</b><span className={'op-pill '+(!table.active?'off':'')}>{table.active?'Active':'Paused'}</span>{table.number===null&&<span>Number not set</span>}<button disabled={busy} onClick={()=>{if(!table.active||window.confirm('Pause this table and end its current guest sessions?'))void mutate(branchRoot+'/tables/'+esc(table.label),'PATCH',{active:!table.active},table.active?'Table paused.':'Table enabled.')}}>{table.active?'Pause':'Enable'}</button></div>
      {table.number===null&&<form className="op-inline" onSubmit={e=>{e.preventDefault();const number=field(new FormData(e.currentTarget),'number');void mutate(branchRoot+'/tables/'+esc(table.label),'PATCH',{number},'Table number saved.')}}><label>Number for {table.label}<input name="number" inputMode="numeric" maxLength={4} required/></label><button disabled={busy}>Assign number</button></form>}
     </div>)}</div>
    </>}
    {branch&&panel==='staff'&&<>
     <form className="op-inline" onSubmit={e=>{e.preventDefault();const username=field(new FormData(e.currentTarget),'username').toLowerCase();void mutate(branchRoot+'/staff','POST',{username},'Staff account created.',async r=>setCredentials(await r.json()))}}><label>Staff ID<input name="username" required pattern="[a-z][a-z0-9._\-]{2,39}" placeholder="main.kitchen"/></label><button className="op-primary" disabled={busy}>Create staff account</button></form>
     {credentials&&<div className="op-result"><div><h4>New sign-in details</h4><p>Share directly with this staff member. This password is only shown here once.</p><p>Staff ID: <b>{credentials.username}</b></p><p>Password: <code>{credentials.password}</code></p><button onClick={()=>copy(credentials.password)}>Copy password</button> <button onClick={()=>setCredentials(null)}>Hide</button></div></div>}
     <div className="op-rows">{branch.staff.map(staff=><div className="op-row" key={staff.id}><b>{staff.username}</b><span className={'op-pill '+(!staff.active?'off':'')}>{staff.active?'Active':'Disabled'}</span><button disabled={busy} onClick={()=>{if(window.confirm('Reset this password and sign out this account on all devices?'))void mutate(branchRoot+'/staff/'+esc(staff.id),'PATCH',{reset:true},'Password reset.',async r=>setCredentials(await r.json()))}}>Reset password</button><button disabled={busy} onClick={()=>{if(!staff.active||window.confirm('Disable this account and sign it out on all devices?'))void mutate(branchRoot+'/staff/'+esc(staff.id),'PATCH',{active:!staff.active},staff.active?'Staff access disabled.':'Staff access enabled.')}}>{staff.active?'Disable':'Enable'}</button></div>)}</div>
    </>}
   </div>}
  </section>:<div className="op-card"><h2>{selected?'Opening workspace…':'Create your first restaurant'}</h2><p>Add a restaurant and branch, then set up the menu and staff.</p></div>}
 </div></div>
}
