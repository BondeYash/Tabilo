import type {Express} from 'express'
import type {Server as HttpServer} from 'node:http'
import {Server} from 'socket.io'
import type {PrismaClient} from '@prisma/client'
import {transitions} from '@tabilo/shared'
import {issue,valid,digest} from './tokens.ts'
import {checkPassword,loginLimiter,usernamePattern} from './accounts.ts'

const path='/api/v1/staff'
function tokenHash(header:string|undefined){
 const token=header?.split(/;\s*/).find(v=>v.startsWith('tabilo_staff='))?.slice(13)
 return valid(token)?digest(token):null
}
export function staffRoutes(app:Express,server:HttpServer,db:PrismaClient,origin:string){
 async function principal(cookie:string|undefined){
  const hash=tokenHash(cookie)
  if(!hash)return null
  const session=await db.staffSession.findUnique({where:{hash},include:{member:true}})
  return session?.member.active && session.expires>new Date()?session.member:null
 }
 const io=new Server(server,{path:path+'/events',transports:['polling'],serveClient:false,
  allowRequest:(req,cb)=>cb(null,!req.headers.origin||req.headers.origin===origin)})
 const room=(tenant:string,branch:string)=>JSON.stringify([tenant,branch])
 io.use(async(socket,next)=>{
  try{
   const member=await principal(socket.request.headers.cookie)
   if(!member)return next(Error('Sign in'))
   socket.data.room=room(member.tenantId,member.branchId)
   next()
  }catch{next(Error('Session unavailable'))}
 })
 io.on('connection',socket=>{socket.join(socket.data.room)})
 async function invalidate(tenant:string,branch:string){
  const group=room(tenant,branch)
  for(const id of io.sockets.adapter.rooms.get(group)??[]){
   const socket=io.sockets.sockets.get(id)
   if(!socket)continue
   const member=await principal(socket.request.headers.cookie)
   if(member && room(member.tenantId,member.branchId)===group)socket.emit('queue-changed')
   else socket.disconnect(true)
  }
 }
 const notify=(tenant:string,branch:string)=>{void invalidate(tenant,branch).catch(()=>{/* Periodic snapshots recover missed hints. */})}
 const cookieOptions={httpOnly:true,sameSite:'strict' as const,secure:origin.startsWith('https:'),path}
 app.use(path,(req,res,next)=>{
  if(req.method!=='GET'&&req.get('origin')!==origin){res.sendStatus(403);return}
  next()
 })
 const allowLogin=loginLimiter()
 app.post(path+'/session',async(req,res)=>{
  const {key,username,password}=req.body??{}
  let member=null
  if(typeof username==='string'&&usernamePattern.test(username)&&typeof password==='string'&&password.length<=128){
   if(!allowLogin(req,res,username))return
   const account=await db.staffMember.findUnique({where:{username}})
   if(await checkPassword(password,account?.passwordHash))member=account
  }else if(valid(key)&&['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname)){
   if(!allowLogin(req,res,'demo'))return
   const demo=await db.staffMember.findUnique({where:{keyHash:digest(key)}})
   if(demo?.username===null)member=demo
  }
  if(!member?.active){res.sendStatus(401);return}
  const value=issue(),maxAge=8*3600000
  const verified=member
  const ok=await db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "StaffMember" WHERE "id"=${verified.id} FOR UPDATE`
   const current=await tx.staffMember.findUnique({where:{id:verified.id}})
   if(!current?.active||current.passwordHash!==verified.passwordHash||current.keyHash!==verified.keyHash)return false
   await tx.staffSession.create({data:{hash:digest(value),memberId:verified.id,expires:new Date(Date.now()+maxAge)}})
   return true
  })
  if(!ok){res.sendStatus(401);return}
  res.cookie('tabilo_staff',value,{...cookieOptions,maxAge}).sendStatus(204)
 })
 app.use(path,async(req,res,next)=>{
  const member=await principal(req.headers.cookie)
  if(!member){res.sendStatus(401);return}
  res.locals.member=member
  next()
 })
 app.delete(path+'/session',async(req,res)=>{
  await db.staffSession.deleteMany({where:{hash:tokenHash(req.headers.cookie)!,memberId:res.locals.member.id}})
  res.clearCookie('tabilo_staff',cookieOptions).sendStatus(204)
 })
 app.get(path+'/orders',async(_req,res)=>{
  const {tenantId,branchId}=res.locals.member
  const orders=await db.guestOrder.findMany({where:{tenantId,branchId,status:{in:Object.keys(transitions)}},orderBy:[{createdAt:'asc'},{reference:'asc'}],
   select:{reference:true,createdAt:true,tableLabel:true,status:true,version:true,totalPaise:true,lines:true,table:{select:{number:true}}}})
  res.json(orders.map(({table,...order})=>({...order,tableNumber:table.number})))
 })
 app.patch(path+'/orders/:ref/status',async(req,res)=>{
  const {tenantId,branchId,id}=res.locals.member
  const {version,status,reason}=req.body??{}
  if(!Number.isSafeInteger(version)||version<0||typeof status!=='string'||(['REJECTED','CANCELLED'].includes(status)&&
    (typeof reason!=='string'||!reason.trim()||reason.length>300))){res.sendStatus(400);return}
  const where={tenantId,branchId,reference:String(req.params.ref)}
  const code=await db.$transaction(async tx=>{
   const order=await tx.guestOrder.findFirst({where,select:{status:true,version:true}})
   if(!order)return 404
   if(order.version!==version||!transitions[order.status]?.includes(status))return 409
   const updated=await tx.guestOrder.updateMany({where:{...where,version,status:order.status},data:{status,version:{increment:1}}})
   if(!updated.count)return 409
   await tx.orderChange.create({data:{reference:where.reference,memberId:id,status,version:version+1,reason:['REJECTED','CANCELLED'].includes(status)?reason.trim():null}})
   return 204
  })
  if(code===204)notify(tenantId,branchId)
  res.sendStatus(code)
 })
 return notify
}
