'use client'
import {DishPhoto} from './dish-photo'
import {useEffect,useState,useRef} from 'react'
import './ordering.css'
import {matches,priceLabel,type MenuItem,type OrderLine} from '@tabilo/shared'
export type Menu={table:string;tableNumber?:number|null;session:string;items:MenuItem[];demoImages?:boolean}
type Draft={lines:OrderLine[];key:string;pending:boolean;receipt?:{reference:string;totalPaise:number}}
function empty():Draft{return {lines:[],key:crypto.randomUUID(),pending:false}}

export function GuestMenu({initial,photos,onChangeTable}:{initial:Menu;photos:number[];onChangeTable?:()=>void}){
 const storage='cart:'+initial.session
 const [draft,setDraft]=useState<Draft>(()=>JSON.parse(sessionStorage.getItem(storage)||'null')??empty())
 const [menu,setMenu]=useState(initial),[review,setReview]=useState(draft.pending),[query,setQuery]=useState('')
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 const [category,setCategory]=useState('All dishes')
 const lock=useRef(false),menuScroll=useRef(0),heading=useRef<HTMLHeadingElement>(null),lastView=useRef('')
 const view=draft.receipt?'received':review?'review':'browse'
 useEffect(()=>{
  if(lastView.current&&lastView.current!==view)heading.current?.focus({preventScroll:true})
  lastView.current=view
 },[view])
 const openCart=()=>{menuScroll.current=window.scrollY;setReview(true);window.scrollTo(0,0)}
 const backToMenu=()=>{setReview(false);requestAnimationFrame(()=>window.scrollTo(0,menuScroll.current))}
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
 const itemCount=count+' '+(count===1?'item':'items')
 const brand=<div className="mast"><span className="wordmark">tabilo<span>.</span></span><div className="table-context"><span>Dining in</span><strong className="table-tag">{onChangeTable&&menu.tableNumber!=null?'Table '+menu.tableNumber:menu.table}</strong>{view==='browse'&&onChangeTable&&<button className="change-table" onClick={onChangeTable}>Change table</button>}</div></div>
 const flow=<div className="order-steps" aria-label="Order progress">{[['browse','Browse'],['review','Review'],['received','Confirmed']].map(([step,label],i)=><span key={step} aria-current={view===step?'step':undefined}><b aria-hidden="true">{i+1}</b>{label}</span>)}</div>
 if(draft.receipt)return <div className="guest ordering checkout">{brand}{flow}
  <div className="receipt"><div className="seal" aria-hidden="true">✓</div><h1 tabIndex={-1} ref={heading}>Order received</h1><p className="receipt-intro">Your order was sent to the kitchen.</p>
   <div className="receipt-detail"><p>Reference <strong>{draft.receipt.reference}</strong></p><p>Order total <b>{priceLabel(draft.receipt.totalPaise)}</b></p></div>
   <button className="order-primary" onClick={()=>{save(empty());setReview(false);window.scrollTo(0,0)}}>Back to menu</button>
  </div></div>
 if(review)return <div className="guest ordering checkout">{brand}{flow}
  <div className="bill"><div className="bill-head"><h1 tabIndex={-1} ref={heading}>Your cart</h1><span>{itemCount}</span></div>
  {!draft.lines.length&&<p className="bill-empty">Your cart is empty. Go back to the menu to add a dish.</p>}
  {draft.lines.map(line=>{
   const item=menu.items.find(i=>i.sourceRow===line.sourceRow)
   const name=item?.english??'Menu item'
   return <section className="cart-line" key={line.sourceRow}>
    {item&&<DishPhoto item={item} photos={photos} showSamples={menu.demoImages===true}/>}
    <div className="bill-dish"><h2>{name}</h2>{item?.gujarati&&<div className="cart-gu" lang="gu">{item.gujarati}</div>}
     <span className="unit-price">{priceLabel(line.expectedPaise)} each</span>
     <div className="bill-controls"><div className="bill-stepper" role="group" aria-label={'Quantity for '+name}><button type="button" aria-label={'Decrease quantity of '+name} disabled={draft.pending||!item} onClick={()=>item&&change(item,line.quantity-1)}>−</button><output>{line.quantity}</output><button type="button" aria-label={'Increase quantity of '+name} disabled={draft.pending||!item||line.quantity>=99} onClick={()=>item&&change(item,line.quantity+1)}>+</button></div>
     <button className="bill-remove" type="button" aria-label={'Remove '+name+' from cart'} disabled={draft.pending} onClick={()=>save({...empty(),lines:draft.lines.filter(l=>l!==line)})}>Remove</button></div>
    </div><strong className="line-total">{priceLabel(line.quantity*line.expectedPaise)}</strong>
   </section>
  })}
  </div>
  <div className="bill-summary"><p className="bill-total"><strong>Total <b>{priceLabel(total)}</b></strong></p><small>Orders go to the kitchen. No payment is taken here.</small>
  {message&&<p className="checkout-notice" role="status">{message}</p>}
  <div className="bill-actions"><button className="order-primary" disabled={!count||busy} onClick={submit}>{busy?'Submitting…':draft.pending?'Retry submission':'Place order'}</button><button className="order-secondary" disabled={draft.pending||busy} onClick={backToMenu}>Back to menu</button></div></div>
 </div>
 const categories=['All dishes',...new Set(menu.items.map(i=>i.category))]
 const displayCategory=(name:string)=>name==='Breads (proposed grouping)'?'Breads':name
 return <div className="guest ordering">{brand}
 <div className="order-hero"><div><p className="eyebrow">Order at your table</p><h1 tabIndex={-1} ref={heading}>Browse the menu<span>.</span></h1><p className="order-hero-copy">Add what you like, then send your order to the kitchen.</p></div><span className="hero-gu" lang="gu">મેનુ</span></div>
 <div className="menu-tools">
 <div className="search-field"><span aria-hidden="true">⌕</span><input aria-label="Search dishes" type="search" placeholder="Search dishes · વાનગી શોધો" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button className="clear-search" type="button" aria-label="Clear search" onClick={()=>setQuery('')}>×</button>}</div>
 <nav className="filters" aria-label="Dish categories">{categories.map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{displayCategory(c)}</button>)}</nav>
 </div>
 <div className="menu-workspace"><section className="menu-content" aria-labelledby="menu-section-title"><div className="section-title"><h2 id="menu-section-title">{query?'Search results':displayCategory(category)}</h2><small role="status">{items.length} {items.length===1?'dish':'dishes'}</small></div>
 {!items.length&&<div className="menu-empty"><h3>No dishes found</h3><p>Try another dish name or browse all categories.</p><button onClick={()=>{setQuery('');setCategory('All dishes')}}>Show all dishes</button></div>}
 <ul className="dish-grid">{items.map(i=>{
  const quantity=draft.lines.find(l=>l.sourceRow===i.sourceRow)?.quantity??0
  const available=i.available&&i.pricePaise!==null
  return <li key={i.sourceRow} className="dish-card"><DishPhoto item={i} photos={photos} showSamples={menu.demoImages===true}/>
  <div className="dish-info"><small className="category">{displayCategory(i.category)}</small><h3>{i.english}</h3>
  {i.gujarati&&<div lang="gu">{i.gujarati}</div>}{i.serving&&<small>{i.serving}</small>}
  <div className="dish-actions">{i.available&&i.pricePaise!==null?<b>{priceLabel(i.pricePaise)}</b>:null}
  {quantity&&available?<div className="stepper"><button aria-label={'Remove one '+i.english} onClick={()=>change(i,quantity-1)}>−</button><span>{quantity}</span><button aria-label={'Add '+i.english} disabled={quantity>=99} onClick={()=>change(i,quantity+1)}>+</button></div>:
  <button aria-label={'Add '+i.english} disabled={!available} onClick={()=>change(i,1)}>{!i.available?'Unavailable':i.pricePaise===null?'Ask staff':'+ Add'}</button>}</div></div></li>
 })}</ul><a className="credits" href="/menu/photos">Sample photography credits</a></section>
 <aside className="cart-dock" aria-label="Cart summary">
  <div className="cart-summary"><p className="eyebrow">Dine-in order</p><h2>Your cart</h2>
   {count===0?<p className="cart-empty">Add a dish and it’ll appear here. Review your order before sending it to the kitchen.</p>:
    <ul className="mini-cart">{draft.lines.map(line=><li key={line.sourceRow}><span className="mini-qty">{line.quantity}×</span><span>{menu.items.find(item=>item.sourceRow===line.sourceRow)?.english??'Menu item'}</span><b>{priceLabel(line.quantity*line.expectedPaise)}</b></li>)}</ul>}
  </div>
  <button onClick={openCart} disabled={!count} aria-label={count?'View cart ('+count+')':'Cart is empty'}><svg className="bag-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M5 8h14l1 12H4L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg><span>{count?'View cart':'Cart is empty'} <small>{count?itemCount:''}</small></span><strong>{priceLabel(total)}</strong><span aria-hidden="true">→</span></button>
 </aside></div><p className="order-sr" role="status" aria-atomic="true">{itemCount} in cart. Total {priceLabel(total)}.</p>
 </div>
}
