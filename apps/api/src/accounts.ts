import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import type {Request,Response} from 'express'
const derive=promisify(scrypt)
export const usernamePattern=/^[a-z][a-z0-9._-]{2,39}$/
export const temporaryPassword=()=>randomBytes(18).toString('base64url')
export async function hashPassword(value:string){
 const salt=randomBytes(16).toString('hex')
 return 'scrypt:'+salt+':'+(await derive(value,salt,64) as Buffer).toString('hex')
}
export async function checkPassword(value:string,stored?:string|null){
 const valid=/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored??'')
 const [,salt,expected]=valid?stored!.split(':'):['','0'.repeat(32),'0'.repeat(128)]
 const candidate=await derive(value,salt,64) as Buffer
 return timingSafeEqual(candidate,Buffer.from(expected,'hex'))&&valid
}
export function loginLimiter(){
 const attempts=new Map<string,{n:number;until:number}>()
 return (req:Request,res:Response,identity:string)=>{
  const now=Date.now()
  const address=req.ip??'local'
  for(const [key,value] of attempts)if(value.until<=now)attempts.delete(key)
  const keys=['ip:'+address,'login:'+identity]
  for (const [i,key] of keys.entries())if((attempts.get(key)?.n??0)>=(i===0?100:10)){
   res.set('Retry-After','600').sendStatus(429)
   return false
  }
  for(const key of keys){
   const value=attempts.get(key)??{n:0,until:now+600000}
   value.n++
   attempts.set(key,value)
  }
  return true
 }
}
