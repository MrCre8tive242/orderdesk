import {test} from 'node:test'
import assert from 'node:assert/strict'
import {input} from './media.mjs'
test('Keep image sequence and text',()=>assert.deepEqual(input('2 more', ['/9j/A','/9j/B']).map(x=>x.source?.data||x.text),['/9j/A','/9j/B','Customer messages and notes: 2 more']))
test('reject unsupported, oversized or empty inputs',()=>{
 for(const list of [[],['bad'],Array(6).fill('/9j/'),['/9j/'+'a'.repeat(5500000)]])assert.throws(()=>input('',list))
})
