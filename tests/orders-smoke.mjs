import assert from 'node:assert/strict'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
import {chromium} from 'playwright-core'

const db=new PrismaClient()
const tenantId='order-test-'+randomUUID(), branchId='test', label='Synthetic table'
const token=randomBytes(32).toString('base64url')
const qrHash=createHash('sha256').update(token).digest('hex')
const origin=process.env.WEB_ORIGIN
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true})
try {
 await db.tenant.create({data:{id:tenantId,branches:{create:{id:branchId,tables:{create:{label,qrHash}}}}}})
 const common={tenantId,category:'Fixture',gujarati:'',serving:'',reviewNote:'',variantNote:''}
 await db.menuItem.createMany({data:[
  {...common,sourceRow:91,english:'Sample soup',pricePaise:12345},
  {...common,sourceRow:92,english:'Sample fish',pricePaise:null},
  {...common,sourceRow:93,english:'Sold out',pricePaise:500,available:false}
 ]})
 async function guest(){
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true})
  const page=await ctx.newPage()
  await page.goto(origin+'/menu#'+token)
  await page.getByText(label,{exact:true}).waitFor()
  const menu=await (await ctx.request.get(origin+'/api/v1/menu')).json()
  function post(key,lines){return ctx.request.post(origin+'/api/v1/orders',{headers:{Origin:origin,'Idempotency-Key':key},data:{session:menu.session,lines}})}
  return {page,post}
 }
 const a=await guest(),b=await guest(),page=a.page
 assert.ok(await page.getByRole('button',{name:'Add Sample fish'}).isDisabled())
 assert.ok(await page.getByRole('button',{name:'Add Sold out'}).isDisabled())
 const line={sourceRow:91,quantity:1,expectedPaise:12345}
 for(const [change,status] of [[{quantity:0},400],[{sourceRow:92},409],[{sourceRow:93},409],[{sourceRow:0},409],[{expectedPaise:100},409]]){
  assert.equal((await a.post(randomUUID(),[{...line,...change}])).status(),status)
 }
 const key=randomUUID()
 const replies=await Promise.all([a.post(key,[line]),a.post(key,[line])])
 assert.deepEqual(replies.map(r=>r.status()).sort(),[200,201])
 const first=await replies[0].json()
 assert.equal((await replies[1].json()).reference,first.reference)
 assert.equal((await a.post(key,[{...line,quantity:2}])).status(),409)
 const second=await b.post(key,[line])
 assert.equal(second.status(),201)
 assert.notEqual((await second.json()).reference,first.reference)
 await page.getByRole('button',{name:'Add Sample soup'}).click()
 await page.getByRole('button',{name:/View cart/}).click()
 await page.getByRole('button',{name:'Remove Sample soup from cart'}).click()
 assert.ok(await page.getByRole('button',{name:'Place order'}).isDisabled())
 await page.getByRole('button',{name:'Back to menu'}).click()
 await page.getByRole('button',{name:'Add Sample soup'}).click()
 await page.getByRole('button',{name:/View cart/}).click()
 await page.getByRole('button',{name:'Increase quantity of Sample soup',exact:true}).click()
 await page.getByText('Total ₹246.9',{exact:true}).waitFor()
 await db.menuItem.update({where:{tenantId_sourceRow:{tenantId,sourceRow:91}},data:{pricePaise:12500}})
 await page.getByRole('button',{name:'Place order'}).click()
 await page.getByText(/The menu changed/).waitFor()
 await page.getByText('Total ₹250',{exact:true}).waitFor()
 assert.equal(await db.guestOrder.count({where:{tenantId}}),2)
 // Simulate a committed order whose HTTP response never reached the guest.
 await page.route('**/api/v1/orders',async route=>{await route.fetch();await route.abort()},{times:1})
 await page.getByRole('button',{name:'Place order'}).click()
 await page.getByText(/Confirmation is unavailable/).waitFor()
 await page.reload()
 await page.getByRole('button',{name:'Retry submission'}).click()
 await page.getByRole('heading',{name:'Order received'}).waitFor()
 const accepted=await db.guestOrder.findFirstOrThrow({where:{tenantId,totalPaise:25000}})
 await page.getByText(accepted.reference,{exact:true}).waitFor()
 assert.equal(accepted.lines[0].unitPaise,12500)
 assert.equal(accepted.lines[0].quantity,2)
 assert.equal(await db.guestOrder.count({where:{tenantId}}),3)
 await db.diningTable.update({where:{qrHash},data:{active:false}})
 assert.equal((await b.post(randomUUID(),[line])).status(),401)
 console.log('PASS: mobile QR cart, removal, quantities, price reconfirmation, receipt, response-loss retry after refresh, concurrent retry, two guest sessions, tenant scope, inactive table, quote-only and unavailable items.')
} finally {
 await browser.close()
 await db.$transaction([
  db.guestOrder.deleteMany({where:{tenantId}}),db.tableSession.deleteMany({where:{tenantId}}),
  db.diningTable.deleteMany({where:{tenantId}}),db.menuItem.deleteMany({where:{tenantId}}),
  db.branch.deleteMany({where:{tenantId}}),db.tenant.deleteMany({where:{id:tenantId}})
 ])
 await db.$disconnect()
}
