import test from 'node:test'
import assert from 'node:assert/strict'
import {parseLines} from '../apps/api/src/orders.ts'
test('order lines are canonical and require distinct items and integer quantities and prices',()=>{
 const line={sourceRow:1,quantity:2,expectedPaise:125}
 for(const bad of [[],[null],[line,line],[{...line,quantity:0}],[{...line,quantity:1.5}],[{...line,quantity:100}],[{...line,expectedPaise:-1}],[{...line,expectedPaise:1.2}]])assert.equal(parseLines(bad),null)
 assert.deepEqual(parseLines([{...line,sourceRow:2},line]),[line,{...line,sourceRow:2}])
})
