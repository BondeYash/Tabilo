'use client'
import {useEffect,useState,useRef} from 'react'
import { GuestMenu, type Menu } from './guest-menu'
export default function TableMenu({photos}:{photos:number[]}){
 const [menu,setMenu]=useState<Menu>(),[message,setMessage]=useState('Opening menu…')
 const request=useRef<Promise<Menu>|null>(null)
 useEffect(()=>{
  let active=true
  if(!request.current) request.current=(async()=>{
   const token=location.hash.slice(1)
   if(token){
    history.replaceState(null,'',location.pathname)
    const response=await fetch('/api/v1/table-sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})})
    if(!response.ok) throw Error(response.status===404?'This table link is invalid or inactive. Ask staff for a new QR code.':'Could not open the menu. Please scan again.')
   }
   const response=await fetch('/api/v1/menu',{cache:'no-store'})
   if(!response.ok) throw Error(response.status===404?'Scan an active table QR code to view the menu.':'The menu is temporarily unavailable.')
   return response.json()
  })()
  request.current.then(m=>{if(active)setMenu(m)},e=>{if(active)setMessage(e instanceof TypeError?'Check your connection and scan again.':e.message)})
  return ()=>{active=false}
 },[])
 if(!menu)return <><h1>Table menu</h1><p role="status">{message}</p></>
 return <GuestMenu key={menu.session} initial={menu} photos={photos}/>
}
