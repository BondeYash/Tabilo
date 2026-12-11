'use client'
import {useEffect,useState,useRef} from 'react'
import { GuestMenu, type Menu } from './guest-menu'
async function openTable(token:string){
 if(token){
  const response=await fetch('/api/v1/table-sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})})
  if(!response.ok) throw Error(response.status===404?'This table link is invalid or inactive. Ask staff for a new QR code.':'Could not open the menu. Please scan again.')
 }
 const response=await fetch('/api/v1/menu',{cache:'no-store'})
 if(!response.ok) throw Error(response.status===404?'Scan an active table QR code to view the menu.':'The menu is temporarily unavailable.')
 return response.json() as Promise<Menu>
}
export default function TableMenu({photos}:{photos:number[]}){
 const [menu,setMenu]=useState<Menu>(),[message,setMessage]=useState('Opening menu…')
 const request=useRef<Promise<Menu>|null>(null)
 useEffect(()=>{
  let active=true
  function open(rescan=false){
   const token=location.hash.slice(1)
   if(rescan&&!token)return
   if(!request.current||rescan){
    if(token) history.replaceState(null,'',location.pathname+location.search)
    if(rescan){setMenu(undefined);setMessage('Opening menu…')}
    request.current=openTable(token)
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
 if(!menu)return <><h1>Table menu</h1><p role="status">{message}</p></>
 return <GuestMenu key={menu.session} initial={menu} photos={photos}/>
}
