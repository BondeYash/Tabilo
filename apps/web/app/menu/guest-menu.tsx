'use client'
import {DishPhoto} from './dish-photo'
import {useState,useRef} from 'react'
import {matches,priceLabel,type MenuItem,type OrderLine} from '@tabilo/shared'
export type Menu={table:string;session:string;items:MenuItem[]}
type Draft={lines:OrderLine[];key:string;pending:boolean;receipt?:{reference:string;totalPaise:number}}
function empty():Draft{return {lines:[],key:crypto.randomUUID(),pending:false}}

export function GuestMenu({initial,photos}:{initial:Menu;photos:number[]}){
 const storage='cart:'+initial.session
 const [draft,setDraft]=useState<Draft>(()=>JSON.parse(sessionStorage.getItem(storage)||'null')??empty())
 const [menu,setMenu]=useState(initial),[review,setReview]=useState(draft.pending),[query,setQuery]=useState('')
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 const [category,setCategory]=useState('All dishes')
 const lock=useRef(false)
 const save=(next:Draft)=>{sessionStorage.setItem(storage,JSON.stringify(next));setDraft(next)}
 const change=(item:MenuItem,amount:number)=>{
  if(draft.pending||busy||item.pricePaise===null||item.available===false)return
  const lines=draft.lines.filter(l=>l.sourceRow!==item.sourceRow)
  if(amount>0)lines.push({sourceRow:item.sourceRow,quantity:Math.min(99,amount),expectedPaise:item.pricePaise})
  save({...empty(),lines});setMessage('')
 }
 async function submit(){
  if(lock.current||!draft.lines.length)return
  lock.current=true;setBusy(true);setMessage('')
  try{
   save({...draft,pending:true})
   const response=await fetch('/api/v1/orders',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':draft.key},body:JSON.stringify({session:menu.session,lines:draft.lines})})
   if(response.ok){save({...empty(),receipt:await response.json()});return}
   if(response.status===401){setMessage('Your table session has ended. Scan the QR again.');return}
   const data=await response.json()
   if(data.code==='MENU_CHANGED'){
    const refresh=await fetch('/api/v1/menu',{cache:'no-store'})
    if(!refresh.ok)throw Error()
    const updated:Menu=await refresh.json()
    if(updated.session!==menu.session){setMessage('Your table session changed. Scan the QR again.');return}
    const lines=draft.lines.flatMap(l=>{
     const item=updated.items.find(i=>i.sourceRow===l.sourceRow)
     return item?.available && item.pricePaise!==null?[{...l,expectedPaise:item.pricePaise}]:[]
    })
    setMenu(updated);save({...empty(),lines});setMessage('The menu changed. Review the updated prices and quantities before placing your order. Unavailable dishes were removed.');return
   }
   if(response.status===400){save({...draft,pending:false});setMessage('Please edit your cart before submitting.');return}
   throw Error()
  }catch{setMessage('Confirmation is unavailable. Retry this submission to recover its reference.')}
  finally{lock.current=false;setBusy(false)}
 }
 const count=draft.lines.reduce((n,l)=>n+l.quantity,0)
 const total=draft.lines.reduce((n,l)=>n+l.quantity*l.expectedPaise,0)
 const items=menu.items.filter(i=>matches(i,query)&&(category==='All dishes'||category===i.category))
 const brand=<div className="mast"><span className="wordmark">tabilo<span>.</span></span><span className="table-tag">{menu.table}</span></div>
 if(draft.receipt)return <div className="guest checkout">{brand}<div className="receipt"><div className="seal" aria-hidden="true">✓</div><h1>Order received</h1><p>Reference <strong>{draft.receipt.reference}</strong></p><p>Total {priceLabel(draft.receipt.totalPaise)}</p><button onClick={()=>{save(empty());setReview(false)}}>Back to menu</button></div></div>
 if(review)return <div className="guest checkout">{brand}<div className="bill"><h1>Your cart</h1>{draft.lines.map(line=>{
  const item=menu.items.find(i=>i.sourceRow===line.sourceRow)
  return <section className="cart-line" key={line.sourceRow}>{item&&<DishPhoto item={item} photos={photos}/>}<strong>{item?.english??'Menu item'}</strong><p>{priceLabel(line.expectedPaise)} × {line.quantity} = {priceLabel(line.quantity*line.expectedPaise)}</p>
  <div className="controls"><button disabled={draft.pending||!item} onClick={()=>item&&change(item,line.quantity-1)}>−</button><button disabled={draft.pending||!item||line.quantity>=99} onClick={()=>item&&change(item,line.quantity+1)}>+</button><button disabled={draft.pending} onClick={()=>save({...empty(),lines:draft.lines.filter(l=>l!==line)})}>Remove</button></div></section>
 })}<p><strong>Total {priceLabel(total)}</strong></p>{message&&<p role="status">{message}</p>}
 <div className="controls"><button disabled={draft.pending} onClick={()=>setReview(false)}>Back to menu</button><button disabled={!count||busy} onClick={submit}>{busy?'Submitting…':draft.pending?'Retry submission':'Place order'}</button></div></div></div>
 const categories=['All dishes',...new Set(menu.items.map(i=>i.category))]
 const displayCategory=(name:string)=>name==='Breads (proposed grouping)'?'Breads':name
 return <div className="guest">{brand}
 <div className="menu-hero"><div><h1>The menu<span>.</span></h1><span lang="gu">મેનુ</span></div></div>
 <div className="menu-tools">
 <label className="search-field"><span aria-hidden="true">⌕</span><input aria-label="Search dishes" type="search" placeholder="Search dishes · વાનગી શોધો" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <nav className="filters" aria-label="Dish categories">{categories.map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{displayCategory(c)}</button>)}</nav>
 </div>
 <div className="section-title"><h2>{query?'Search results':displayCategory(category)}</h2><small>{items.length} dishes</small></div>
 {!items.length&&<p role="status">No dishes match your search.</p>}
 <ul className="dish-grid">{items.map(i=>{
  const quantity=draft.lines.find(l=>l.sourceRow===i.sourceRow)?.quantity??0
  const available=i.available&&i.pricePaise!==null
  return <li key={i.sourceRow} className="dish-card"><DishPhoto item={i} photos={photos}/>
  <div className="dish-info"><small className="category">{displayCategory(i.category)}</small><h3>{i.english}</h3>
  {i.gujarati&&<div lang="gu">{i.gujarati}</div>}{i.serving&&<small>{i.serving}</small>}
  <div className="dish-actions"><b>{priceLabel(i.pricePaise)}</b>
  {quantity&&available?<div className="stepper"><button aria-label={'Remove one '+i.english} onClick={()=>change(i,quantity-1)}>−</button><span>{quantity}</span><button aria-label={'Add '+i.english} disabled={quantity>=99} onClick={()=>change(i,quantity+1)}>+</button></div>:
  <button aria-label={'Add '+i.english} disabled={!available} onClick={()=>change(i,1)}>{!i.available?'Unavailable':i.pricePaise===null?'Quote only':'+ Add'}</button>}</div></div></li>
 })}</ul><a className="credits" href="/menu/photos">Sample photography credits</a>
 <div className="cart-dock"><button onClick={()=>{setReview(true);window.scrollTo(0,0)}} aria-label={'View cart ('+count+')'}><span className="bag" aria-hidden="true">▢</span><span>View cart <small>({count})</small></span><strong>{priceLabel(total)}　→</strong></button></div>
 </div>
}
