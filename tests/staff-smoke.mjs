import assert from 'node:assert/strict'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
import {chromium} from 'playwright-core'
import {io} from 'socket.io-client'
const db=new PrismaClient(),origin=process.env.WEB_ORIGIN
const secret=()=>randomBytes(32).toString('base64url'),hash=v=>createHash('sha256').update(v).digest('hex')
const tenantId='staff-test-'+randomUUID(),otherTenant=tenantId+'-other',branchId='test',label='Synthetic table'
const token=secret(),key=secret(),base=origin+'/api/v1/staff'
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true})
const sockets=[]
function channel(cookie){
 const s=io(origin,{path:'/api/v1/staff/events',addTrailingSlash:false,transports:['polling'],extraHeaders:{Cookie:cookie},reconnection:false,forceNew:true,autoConnect:false})
 sockets.push(s)
 return s
}
function event(s,name){return new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error('Timed out waiting for '+name)),8000)
 s.once(name,value=>{clearTimeout(timer);resolve(value)})
})}
try{
 await db.tenant.create({data:{id:tenantId,branches:{create:[{id:branchId,tables:{create:{label,qrHash:hash(token)}}},{id:'other'}]}}})
 await db.tenant.create({data:{id:otherTenant,branches:{create:{id:branchId}}}})
 await db.staffMember.create({data:{tenantId,branchId,keyHash:hash(key)}})
 const menu=await db.menuItem.findMany({where:{tenantId:'demo',sourceRow:{in:[22,26,35]}}})
 assert.equal(menu.length,3)
 await db.menuItem.createMany({data:menu.map(item=>({...item,tenantId}))})
 const staff=await browser.newContext({viewport:{width:390,height:844}})
 const kitchen=await staff.newPage()
 await kitchen.goto(origin+'/staff')
 await kitchen.getByRole('button',{name:'Use local demo key'}).click()
 await kitchen.getByLabel('Local staff key').fill(key)
 await kitchen.getByRole('button',{name:'Sign in'}).click()
 await kitchen.getByText('No active orders.').waitFor()
 for (const name of ['New orders','In the kitchen','Ready to serve']) await kitchen.getByRole('heading',{name,exact:true}).waitFor()
 const cookie=(await staff.cookies(base+'/orders')).find(c=>c.name==='tabilo_staff')
 const listener=channel(cookie.name+'='+cookie.value)
 const connected=event(listener,'connect');listener.connect();await connected
 async function guestOrder(second){
  const guest=await browser.newContext({viewport:{width:390,height:844}})
  const page=await guest.newPage()
  await page.goto(origin+'/menu#'+token)
  await page.getByText(label,{exact:true}).waitFor()
  assert.equal((await guest.request.get(base+'/orders')).status(),401)
  const guestCookie=(await guest.cookies(origin+'/api/v1/menu')).find(c=>c.name==='tabilo_table')
  if(!second){
   const denied=channel(guestCookie.name+'='+guestCookie.value)
   const rejection=event(denied,'connect_error');denied.connect();await rejection
   await page.getByRole('searchbox').fill('મટન મામના')
   assert.equal(await page.getByRole('listitem').count(),2)
   for(const dish of ['Fry / Gravy Mutton Mamna','Mutton Mamna'])await page.getByRole('button',{name:'Add '+dish,exact:true}).click()
  }else await page.getByRole('button',{name:'Add Rotli',exact:true}).click()
  await page.getByRole('button',{name:/View cart/}).click()
  await page.getByRole('button',{name:'Place order'}).click()
  await page.getByRole('heading',{name:'Order received'}).waitFor()
  const reference=await page.locator('p strong').innerText()
  const deniedWrite=await guest.request.patch(base+'/orders/'+reference+'/status',{headers:{Origin:origin},data:{version:0,status:'ACCEPTED'}})
  assert.equal(deniedWrite.status(),401)
  await guest.close();return reference
 }
 const hint=event(listener,'queue-changed')
 const first=await guestOrder(false);await hint
 const ticket=kitchen.locator('article').filter({hasText:first})
 await ticket.waitFor()
 assert.equal(await ticket.getByText('મટન મામના',{exact:true}).count(),2)
 for(const text of ['Mutton','Mutton Tandoori','1 × ₹250','1 × ₹400','Total ₹650'])await ticket.getByText(text,{exact:true}).waitFor()
 await staff.setOffline(true)
 const second=await guestOrder(true)
 await staff.setOffline(false)
 const ticket2=kitchen.locator('article').filter({hasText:second})
 await ticket2.getByText('Rotli',{exact:true}).waitFor()
 assert.notEqual(first,second)
 const update=(ctx,ref,status,version,reason)=>ctx.request.patch(base+'/orders/'+ref+'/status',{headers:{Origin:origin},data:{version,status,reason}})
 for(const [tenant,branch] of [[tenantId,'other'],[otherTenant,branchId]]){
  const outsider=await browser.newContext(),credential=secret()
  await db.staffMember.create({data:{tenantId:tenant,branchId:branch,keyHash:hash(credential)}})
  await outsider.request.post(base+'/session',{headers:{Origin:origin},data:{key:credential}})
  assert.deepEqual(await (await outsider.request.get(base+'/orders')).json(),[])
  assert.equal((await update(outsider,first,'ACCEPTED',0)).status(),404)
  await outsider.close()
 }
 const results=await Promise.all([update(staff,first,'ACCEPTED',0),update(staff,first,'ACCEPTED',0)])
 assert.deepEqual(results.map(r=>r.status()).sort(),[204,409])
 await ticket.getByRole('button',{name:'Start preparing'}).click()
 await ticket.getByRole('button',{name:'Mark ready'}).click()
 await kitchen.getByRole('region',{name:'Ready to serve'}).locator('article').filter({hasText:first}).waitFor()
 assert.equal((await update(staff,first,'CANCELLED',3,'Synthetic test')).status(),409)
 await ticket.getByRole('button',{name:'Complete'}).click()
 await ticket.waitFor({state:'detached'})
 assert.equal(await db.orderChange.count({where:{reference:first}}),4)
 assert.equal((await update(staff,second,'REJECTED',0)).status(),400)
 await ticket2.getByRole('button',{name:'Acknowledge'}).click()
 await ticket2.getByText('Acknowledged',{exact:true}).waitFor()
 await ticket2.getByRole('button',{name:'Cancel',exact:true}).click()
 assert.equal(await ticket2.getByRole('button',{name:'Confirm cancel'}).isEnabled(),false)
 await ticket2.getByLabel('Reason to cancel').fill('Synthetic test cancellation')
 await ticket2.getByRole('button',{name:'Confirm cancel'}).click()
 await ticket2.waitFor({state:'detached'})
 await kitchen.getByRole('button',{name:'Sign out'}).click()
 await kitchen.getByLabel('Local staff key').waitFor()
 assert.equal((await staff.request.get(base+'/orders')).status(),401)
 console.log('PASS: QR checkout to live scoped kitchen queue, distinct Mamna snapshots, English fallback, same-table guests, guest REST/socket denial, foreign tenant/branch denial, reconnect, concurrent acknowledgement, guarded progression, audit and logout.')
}finally{
 for(const s of sockets)s.disconnect()
 await browser.close()
 const where={tenantId:{in:[tenantId,otherTenant]}}
 await db.$transaction([db.guestOrder.deleteMany({where}),db.staffMember.deleteMany({where}),db.tableSession.deleteMany({where}),db.diningTable.deleteMany({where}),db.menuItem.deleteMany({where}),db.branch.deleteMany({where}),db.tenant.deleteMany({where:{id:{in:[tenantId,otherTenant]}}})])
 await db.$disconnect()
}
