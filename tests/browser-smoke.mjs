import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()
const url = await readFile('.local/demo-url', 'utf8')
const browser = await chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })
const inactiveToken = randomBytes(32).toString('base64url')
const qrHash = createHash('sha256').update(inactiveToken).digest('hex')
let fixtureCreated = false
try {
  await page.goto(url)
  await page.getByText('Demo table 1', {exact:true}).waitFor()
  const rows = page.getByRole('listitem')
  assert.equal(await rows.count(), 38)
  assert.equal(await page.getByText('Ask staff', {exact:true}).count(), 2)
  assert.equal(new URL(page.url()).hash, '')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const search = page.getByRole('searchbox')
  await search.fill('manchow')
  await page.getByText('Chicken Manchow', {exact:true}).waitFor()
  assert.equal(await rows.count(), 1)
  await search.fill('પાપલેટ')
  await page.getByText('Paplet Tandoori', {exact:true}).waitFor()
  assert.equal(await rows.count(), 2)
  assert.equal(await page.getByText('Ask staff', {exact:true}).count(), 2)
  await page.reload()
  await page.getByText('Demo table 1', {exact:true}).waitFor()
  assert.equal(await rows.count(), 38)

  await db.diningTable.create({data:{tenantId:'demo',branchId:'pilot',label:'Smoke test '+qrHash.slice(0,12),qrHash,active:false}})
  fixtureCreated = true
  for (const fragment of ['invalid', inactiveToken]) {
    await page.goto('about:blank')
    await page.goto(new URL('/menu#'+fragment, url).href)
    await page.getByText(/invalid or inactive/).waitFor()
    assert.equal(await rows.count(), 0)
  }
  console.log('PASS: mobile guest entry, 38 dishes, two quotes, English and Gujarati search, session refresh, invalid and inactive QR.')
} finally {
  if (fixtureCreated) await db.diningTable.delete({where:{qrHash}})
  await db.$disconnect()
  await browser.close()
}
