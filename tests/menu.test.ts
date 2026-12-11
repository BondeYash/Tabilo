import test from 'node:test'
import assert from 'node:assert/strict'
import {parse} from 'csv-parse/sync'
import {readFileSync} from 'node:fs'
import {priceLabel,matches} from '@tabilo/shared'
import {digest,issue,valid} from '../apps/api/src/tokens.ts'
test('draft menu retains fixed and quote-only rows',()=>{
 const rows:Record<string,string>[]=parse(readFileSync('data/menu-audit.csv'),{columns:true,skip_empty_lines:true})
 assert.equal(rows.length,38)
 assert.equal(rows.filter(r=>r.price_inr!=='').length,36)
 assert.deepEqual(rows.filter(r=>!r.price_inr).map(r=>r.name_en),['Paplate','Paplet Tandoori'])
 assert.equal(priceLabel(null),'Ask staff')
 assert.equal(priceLabel(13000),'₹130')
})
test('search in either language',()=>{
 const dish={category:'Soup',sourceRow:0,english:'Chicken Manchow',gujarati:'ચિકન મંચાઉ સુપ',serving:'',pricePaise:13000}
 for(const query of ['MANCHOW','સુપ','soup']) assert.ok(matches(dish,query))
 assert.equal(matches(dish,'bread'),false)
})
test('table credentials are opaque and hashable',()=>{
 const token=issue()
 assert.ok(valid(token))
 assert.ok(!valid('1'))
 assert.notEqual(token,issue())
 assert.equal(digest(token).length,64)
})

test('table numbers support printed zeroes and Gujarati digits', async()=>{
 const {tableNumber}=await import('../packages/shared/index.ts')
 for(const x of ['02','૦૨',2,' 2 '])assert.equal(tableNumber(x),2)
 for(const x of ['0','10000','2.5','-1','Table 2',null])assert.equal(tableNumber(x),null)
})
