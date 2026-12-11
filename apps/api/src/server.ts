import express from 'express'
import {PrismaClient} from '@prisma/client'
import {digest,issue,valid} from './tokens.ts'
import { orderRoute, sessionHash, sessionTag } from './orders.ts'
import {createServer} from 'node:http'
import {staffRoutes} from './staff.ts'
import {operatorRoutes} from './operator.ts'
const app=express()
const server=createServer(app)
const db=new PrismaClient()
const origin=new URL(process.env.WEB_ORIGIN || 'http://127.0.0.1:4310')
app.disable('x-powered-by')
app.use('/api',(_req,res,next)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});next()})
app.use(express.json({limit:'16kb'}))
app.post('/api/v1/table-sessions',async(req,res)=>{
 if(req.get('origin')!==origin.origin){res.sendStatus(403);return}
 const token=req.body?.token
 const table=valid(token)?await db.diningTable.findUnique({where:{qrHash:digest(token)}}):null
 if(!table?.active){res.sendStatus(404);return}
 const value=issue(), maxAge=2*60*60*1000
 await db.$transaction([
  db.tableSession.deleteMany({where:{expires:{lte:new Date()}}}),
  db.tableSession.create({data:{hash:digest(value),expires:new Date(Date.now()+maxAge),tenantId:table.tenantId,branchId:table.branchId,tableLabel:table.label}})
 ])
 res.cookie('tabilo_table',value,{httpOnly:true,sameSite:'strict',secure:origin.protocol==='https:',path:'/api/v1',maxAge}).sendStatus(204)
})
app.get('/api/v1/menu',async(req,res)=>{
 const hash=sessionHash(req)
 const session=hash?await db.tableSession.findUnique({where:{hash},include:{table:true}}):null
 if(!session?.table.active || session.expires<=new Date()){res.sendStatus(404);return}
 const items=await db.menuItem.findMany({where:{tenantId:session.tenantId},orderBy:{sourceRow:'asc'},select:{sourceRow:true,category:true,english:true,gujarati:true,serving:true,available:true,pricePaise:true}})
 res.json({session:sessionTag(session.hash),table:session.tableLabel,items,demoImages:session.tenantId==='demo'})
})
const notify=staffRoutes(app,server,db,origin.origin)
operatorRoutes(app,db,origin.origin)
app.post('/api/v1/orders',orderRoute(db,origin.origin,notify))
server.listen(4100,'127.0.0.1')
