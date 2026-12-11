import type {Express,Request} from 'express'
import {tableNumber} from '@tabilo/shared'
import {Prisma,type PrismaClient} from '@prisma/client'
import {issue,valid,digest} from './tokens.ts'
import {hashPassword,checkPassword,loginLimiter,temporaryPassword,usernamePattern} from './accounts.ts'
const path='/api/v1/operator'
const slug=/^[a-z][a-z0-9-]{1,39}$/
const staffView={id:true,username:true,active:true,branchId:true} as const
function sessionHash(req:Request){
 const token=req.headers.cookie?.split(/;\s*/).find(x=>x.startsWith('tabilo_operator='))?.slice('tabilo_operator='.length)
 return valid(token)?digest(token):null
}
function str(x:unknown,max:number){
 return typeof x==='string'&&x.trim()&&x.trim().length<=max?x.trim():null
}
function menuData(input:unknown){
 if(!input||typeof input!=='object')return null
 const x=input as Record<string,unknown>
 const english=str(x.english,120),category=str(x.category,80)
 if(!english||!category||typeof x.available!=='boolean')return null
 if(x.pricePaise!==null&&(typeof x.pricePaise!=='number'||!Number.isSafeInteger(x.pricePaise)||x.pricePaise<0||x.pricePaise>1000000))return null
 if(typeof x.gujarati!=='string'||x.gujarati.length>150||typeof x.serving!=='string'||x.serving.length>80)return null
 return {english,category,gujarati:x.gujarati.trim(),serving:x.serving.trim(),available:x.available,pricePaise:x.pricePaise as number|null}
}
const collision=(e:unknown)=>e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code)
export function operatorRoutes(app:Express,db:PrismaClient,origin:string){
 const options={httpOnly:true,secure:origin.startsWith('https:'),sameSite:'strict' as const,path}
 const allowLogin=loginLimiter()
 app.use(path,(req,res,next)=>{
  if(req.method!=='GET'&&req.get('origin')!==origin){res.sendStatus(403);return}
  next()
 })
 app.post(path+'/session',async(req,res)=>{
  const {username,password}=req.body??{}
  if(typeof username!=='string'||!usernamePattern.test(username)||typeof password!=='string'||password.length>128){res.sendStatus(401);return}
  if(!allowLogin(req,res,username))return
  const account=await db.operatorAccount.findUnique({where:{username}})
  if(!await checkPassword(password,account?.passwordHash)||!account?.active){res.sendStatus(401);return}
  const token=issue(),maxAge=4*3600000
  await db.operatorSession.create({data:{hash:digest(token),username,expires:new Date(Date.now()+maxAge)}})
  res.cookie('tabilo_operator',token,{...options,maxAge}).sendStatus(204)
 })
 app.use(path,async(req,res,next)=>{
  const hash=sessionHash(req)
  const session=hash?await db.operatorSession.findUnique({where:{hash},include:{account:{select:{active:true}}}}):null
  if(!session?.account.active||session.expires<=new Date()){res.sendStatus(401);return}
  next()
 })
 app.delete(path+'/session',async(req,res)=>{
  await db.operatorSession.deleteMany({where:{hash:sessionHash(req)!}})
  res.clearCookie('tabilo_operator',options).sendStatus(204)
 })
 app.get(path+'/restaurants',async(_req,res)=>{
  const restaurants=await db.tenant.findMany({orderBy:{id:'asc'},select:{id:true,name:true,branches:{select:{id:true},orderBy:{id:'asc'}}}})
  res.json(restaurants)
 })
 app.post(path+'/restaurants',async(req,res)=>{
  const {id,name,branch}=req.body??{}
  if(typeof id!=='string'||!slug.test(id)||!str(name,100)||typeof branch!=='string'||!slug.test(branch)){res.sendStatus(400);return}
  try{await db.tenant.create({data:{id,name:name.trim(),branches:{create:{id:branch}}}});res.sendStatus(201)}
  catch(e){if(collision(e))res.sendStatus(409);else throw e}
 })
 app.get(path+'/restaurants/:tenant',async(req,res)=>{
  const id=String(req.params.tenant)
  const restaurant=await db.tenant.findUnique({where:{id},select:{id:true,name:true,
   items:{orderBy:{sourceRow:'asc'},select:{sourceRow:true,english:true,gujarati:true,category:true,serving:true,available:true,pricePaise:true}},
   branches:{orderBy:{id:'asc'},select:{id:true,guestQrHash:true,tables:{orderBy:[{number:'asc'},{label:'asc'}],select:{label:true,number:true,active:true}},staff:{where:{username:{not:null}},select:staffView,orderBy:{username:'asc'}}}}}})
  if(!restaurant){res.sendStatus(404);return}
  res.json({...restaurant,branches:restaurant.branches.map(({guestQrHash,...branch})=>({...branch,hasLocationQr:!!guestQrHash}))})
 })
 app.patch(path+'/restaurants/:tenant',async(req,res)=>{
  const name=str(req.body?.name,100)
  if(!name){res.sendStatus(400);return}
  const r=await db.tenant.updateMany({where:{id:String(req.params.tenant)},data:{name}})
  res.sendStatus(r.count?204:404)
 })
 app.post(path+'/restaurants/:tenant/branches',async(req,res)=>{
  const tenantId=String(req.params.tenant),id=req.body?.id
  if(typeof id!=='string'||!slug.test(id)){res.sendStatus(400);return}
  if(!await db.tenant.findUnique({where:{id:tenantId},select:{id:true}})){res.sendStatus(404);return}
  try{await db.branch.create({data:{tenantId,id}});res.sendStatus(201)}
  catch(e){if(collision(e))res.sendStatus(409);else throw e}
 })
 app.post(path+'/restaurants/:tenant/menu',async(req,res)=>{
  const tenantId=String(req.params.tenant),data=menuData(req.body)
  if(!data){res.sendStatus(400);return}
  try{
   const created=await db.$transaction(async tx=>{
    if(!await tx.tenant.findUnique({where:{id:tenantId},select:{id:true}}))return null
    const last=await tx.menuItem.findFirst({where:{tenantId},orderBy:{sourceRow:'desc'},select:{sourceRow:true}})
    return tx.menuItem.create({data:{...data,tenantId,sourceRow:(last?.sourceRow??-1)+1,reviewNote:'',variantNote:''},select:{sourceRow:true}})
   },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
   if(!created){res.sendStatus(404);return}
   res.status(201).json(created)
  }catch(e){if(collision(e))res.sendStatus(409);else throw e}
 })
 app.patch(path+'/restaurants/:tenant/menu/:row',async(req,res)=>{
  const tenantId=String(req.params.tenant),sourceRow=Number(req.params.row),data=menuData(req.body)
  if(!data||!Number.isSafeInteger(sourceRow)||sourceRow<0||sourceRow>2147483647){res.sendStatus(400);return}
  const r=await db.menuItem.updateMany({where:{tenantId,sourceRow},data})
  res.sendStatus(r.count?204:404)
 })
 app.post(path+'/restaurants/:tenant/branches/:branch/location-qr',async(req,res)=>{
  const tenantId=String(req.params.tenant),id=String(req.params.branch)
  const rotate=req.body?.rotate===true
  const branch=await db.branch.findUnique({where:{tenantId_id:{tenantId,id}},select:{guestQrHash:true}})
  if(!branch){res.sendStatus(404);return}
  if(branch.guestQrHash&&!rotate){res.sendStatus(409);return}
  const token=issue()
  const updated=await db.branch.updateMany({where:{tenantId,id,guestQrHash:branch.guestQrHash},data:{guestQrHash:digest(token)}})
  if(!updated.count){res.sendStatus(409);return}
  res.status(201).json({url:origin+'/menu#location='+token})
 })
 app.post(path+'/restaurants/:tenant/branches/:branch/tables',async(req,res)=>{
  const tenantId=String(req.params.tenant),branchId=String(req.params.branch),number=tableNumber(req.body?.number)
  if(number===null){res.sendStatus(400);return}
  const label='Table '+number
  if(!await db.branch.findUnique({where:{tenantId_id:{tenantId,id:branchId}},select:{id:true}})){res.sendStatus(404);return}
  try{
   await db.diningTable.create({data:{tenantId,branchId,label,number,qrHash:digest(issue())}})
   res.sendStatus(201)
  }catch(e){if(collision(e))res.sendStatus(409);else throw e}
 })
 app.patch(path+'/restaurants/:tenant/branches/:branch/tables/:label',async(req,res)=>{
  const tenantId=String(req.params.tenant),branchId=String(req.params.branch),label=String(req.params.label)
  const {active,number:rawNumber}=req.body??{}
  const number=tableNumber(rawNumber)
  if((rawNumber!==undefined&&number===null)||(typeof active!=='boolean'&&number===null)){res.sendStatus(400);return}
  try{
   const r=await db.$transaction(async tx=>{
    const changed=await tx.diningTable.updateMany({where:{tenantId,branchId,label,...(number!==null?{number:null}:{})},data:{...(number!==null?{number}:{}),...(typeof active==='boolean'?{active}:{})}})
    if(changed.count&&(active===false||number!==null))await tx.tableSession.deleteMany({where:{tenantId,branchId,tableLabel:label}})
    return changed.count
   })
   res.sendStatus(r?204:404)
  }catch(e){if(collision(e))res.sendStatus(409);else throw e}
 })
 app.post(path+'/restaurants/:tenant/branches/:branch/staff',async(req,res)=>{
  const tenantId=String(req.params.tenant),branchId=String(req.params.branch),username=req.body?.username
  if(typeof username!=='string'||!usernamePattern.test(username)){res.sendStatus(400);return}
  if(!await db.branch.findUnique({where:{tenantId_id:{tenantId,id:branchId}},select:{id:true}})){res.sendStatus(404);return}
  const password=temporaryPassword()
  try{
   await db.staffMember.create({data:{tenantId,branchId,username,passwordHash:await hashPassword(password),keyHash:digest(issue())}})
   res.status(201).json({username,password})
  }catch(e){if(collision(e))res.sendStatus(409);else throw e}
 })
 app.patch(path+'/restaurants/:tenant/branches/:branch/staff/:id',async(req,res)=>{
  const tenantId=String(req.params.tenant),branchId=String(req.params.branch),id=String(req.params.id)
  const {active,reset}=req.body??{}
  if(typeof active!=='boolean'&&reset!==true){res.sendStatus(400);return}
  const password=reset===true?temporaryPassword():null
  const passwordHash=password?await hashPassword(password):null
  const member=await db.$transaction(async tx=>{
   const where={id,tenantId,branchId,username:{not:null}}
   const r=await tx.staffMember.updateMany({where,data:{...(passwordHash?{passwordHash}:{}),...(typeof active==='boolean'?{active}:{})}})
   if(!r.count)return null
   if(password||active===false)await tx.staffSession.deleteMany({where:{memberId:id}})
   return tx.staffMember.findFirst({where,select:staffView})
  })
  if(!member){res.sendStatus(404);return}
  if(password){res.json({username:member.username,password});return}
  res.sendStatus(204)
 })
}
