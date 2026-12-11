import {chromium,devices} from 'playwright-core'
import {readFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
const db=new PrismaClient(),url=await readFile('.local/demo-url','utf8')
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true})
await mkdir('.local/previews',{recursive:true})
try{
 for(const [width,height,device] of [[320,700,'iPhone SE'],[390,844,'Pixel 7'],[1280,850,null]]){
  const ctx=await browser.newContext({...device?devices[device]:{},viewport:{width,height},deviceScaleFactor:1})
  const page=await ctx.newPage()
  await page.goto(url)
  await page.getByText('Demo table 1',{exact:true}).waitFor()
  const cookie=(await ctx.cookies(new URL('/api/v1',url).href)).find(c=>c.name==='tabilo_table')
  const sessionHash=createHash('sha256').update(cookie.value).digest('hex')
  const where={sessionHash,tenantId:'demo',branchId:'pilot'}
  try{
   assert.equal(await page.locator('.dish-card').count(),38)
   await page.locator('.dish-photo img').first().evaluate(img=>img.decode())
   const check=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   await check()
   assert.equal(await page.locator('.dish-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),width===320?1:width===390?2:3)
   assert.ok(await page.getByRole('button',{name:'Cart is empty'}).isDisabled())
   await page.screenshot({path:'.local/previews/menu-'+width+'.png',animations:'disabled'})
   await page.getByRole('button',{name:'Mutton',exact:true}).click()
   await page.getByRole('searchbox').fill('મટન મામના')
   assert.equal(await page.locator('.dish-card').count(),1)
   await page.getByRole('searchbox').fill('')
   await page.getByRole('button',{name:'All dishes',exact:true}).click()
   await page.getByRole('searchbox').fill('manchow')
   await page.getByRole('button',{name:'Add Chicken Manchow'}).click()
   await page.getByRole('button',{name:'Add Chicken Manchow'}).click()
   await page.getByRole('button',{name:'Remove one Chicken Manchow'}).click()
   if(width===1280){
    assert.equal(await page.locator('.mini-cart li').count(),1)
    assert.match(await page.locator('.mini-cart').innerText(),/Chicken Manchow/)
   }
   await page.getByRole('button',{name:/View cart/}).click()
   await page.getByRole('heading',{name:'Your cart'}).waitFor()
   await check()
   assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Your cart')
   if(width===390) await page.screenshot({path:'.local/previews/Tabilo-Order-Review.png',animations:'disabled'})
   await page.getByRole('button',{name:'Place order'}).click()
   await page.getByRole('heading',{name:'Order received'}).waitFor()
   await check()
   await page.getByRole('button',{name:'Back to menu'}).click()
   await page.getByRole('searchbox').fill('')
   await page.getByRole('searchbox').blur()
   await page.evaluate(()=>scrollTo(0,document.body.scrollHeight))
   if(width<1100) assert.ok(await page.evaluate(()=>document.querySelector('.dish-card:last-child').getBoundingClientRect().bottom<=document.querySelector('.cart-dock button').getBoundingClientRect().top))
   console.log('PASS',width,'px QR, filters, bilingual search, quantity controls, cart, checkout and last-card clearance')
   if(width===390){
    await page.route('**/_next/image*',r=>r.abort())
    await page.reload()
    const first=page.locator('.dish-card').first()
    await first.getByText('Photo forthcoming').waitFor()
    await first.getByRole('button',{name:'Add Chicken Manchow'}).click()
    console.log('PASS image failure preserves tile and ordering')
   }
  }finally{await db.guestOrder.deleteMany({where});await ctx.close()}
 }
}finally{await db.$disconnect();await browser.close()}
