import type {Request, RequestHandler} from 'express'
import {Prisma, type PrismaClient} from '@prisma/client'
import type {OrderLine} from '@tabilo/shared'
import {digest,valid} from './tokens.ts'

export function sessionHash(req:Request){
 const cookie=req.get('cookie')?.split(/;\s*/).find(v=>v.startsWith('tabilo_table='))?.slice(13)
 return valid(cookie)?digest(cookie):null
}
export const sessionTag=(hash:string)=>digest('guest-cart:'+hash)
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
export function parseLines(input:unknown): OrderLine[] | null {
 if(!Array.isArray(input)||!input.length||input.length>100)return null
 const lines:OrderLine[]=[]
 const seen=new Set<number>()
 for(const value of input){
  if(!value || typeof value!=='object')return null
  const {sourceRow,quantity,expectedPaise}=value
  if(![sourceRow,quantity,expectedPaise].every(Number.isSafeInteger)||sourceRow<0||sourceRow>2147483647||expectedPaise<0||quantity<1||quantity>99||seen.has(sourceRow))return null
  seen.add(sourceRow)
  lines.push({sourceRow,quantity,expectedPaise})
 }
 return lines.sort((a,b)=>a.sourceRow-b.sourceRow)
}

export function orderRoute(db:PrismaClient,origin:string,notify:(tenant:string,branch:string)=>void): RequestHandler {
 return async(req,res)=>{
  if(req.get('origin')!==origin){res.sendStatus(403);return}
  const hash=sessionHash(req), key=req.get('Idempotency-Key'), lines=parseLines(req.body?.lines)
  if(!hash||sessionTag(hash)!==req.body?.session){res.status(401).json({code:'SESSION'});return}
  if(!key||!uuid.test(key)||!lines){res.status(400).json({code:'INVALID_CART'});return}
  const fingerprint=digest(JSON.stringify(lines))
  const result=await db.$transaction(async tx=>{
   // Serialize submissions for this guest and protect the table status during acceptance.
   await tx.$queryRaw`SELECT s.hash FROM "TableSession" s JOIN "DiningTable" t ON
    (s."tenantId",s."branchId",s."tableLabel")=(t."tenantId",t."branchId",t.label)
    WHERE s.hash=${hash} FOR UPDATE OF s FOR SHARE OF t`
   const session=await tx.tableSession.findUnique({where:{hash},include:{table:true}})
   if(!session?.table.active||session.expires<=new Date())return {status:401,body:{code:'SESSION'}}
   const existing=await tx.guestOrder.findUnique({where:{sessionHash_retryKey:{sessionHash:hash,retryKey:key}}})
   if(existing){
    if(existing.fingerprint!==fingerprint)return {status:409,body:{code:'KEY_REUSED'}}
    return {status:200,body:{reference:existing.reference,totalPaise:existing.totalPaise}}
   }
   const menu=await tx.$queryRaw<{sourceRow:number;english:string;category:string;gujarati:string;pricePaise:number|null;available:boolean;currency:string}[]>`SELECT "sourceRow",english,category,gujarati,"pricePaise",available,currency FROM "MenuItem"
    WHERE "tenantId"=${session.tenantId} AND "sourceRow" IN (${Prisma.join(lines.map(l=>l.sourceRow))}) FOR SHARE`
   const snapshots=[]
   let totalPaise=0
   for(const line of lines){
    const item=menu.find(i=>i.sourceRow===line.sourceRow)
    if(!item?.available||item.currency!=='INR'||item.pricePaise===null||item.pricePaise!==line.expectedPaise)
     return {status:409,body:{code:'MENU_CHANGED'}}
    totalPaise+=item.pricePaise*line.quantity
    snapshots.push({sourceRow:item.sourceRow,name:item.english,category:item.category,gujarati:item.gujarati,unitPaise:item.pricePaise,quantity:line.quantity})
   }
   if(totalPaise>2147483647)return {status:400,body:{code:'INVALID_CART'}}
   const order=await tx.guestOrder.create({data:{tenantId:session.tenantId,branchId:session.branchId,tableLabel:session.tableLabel,sessionHash:hash,retryKey:key,fingerprint,totalPaise,lines:snapshots}})
   return {scope:session,status:201,body:{reference:order.reference,totalPaise}}
  })
  if(result.scope)notify(result.scope.tenantId,result.scope.branchId)
  res.status(result.status).json(result.body)
 }
}
