import { test } from 'node:test'
import assert from 'node:assert/strict'
import {plan,settle} from './core.mjs'
const o={customer_name:'Test',price:1000,balance:1000}
const i={customer_id:'1',invoice_id:'2',status:'sent',currency_code:'BSD',total:1000,balance:1000}
const pay=(a,x=i)=>plan(o,x,a,'wire','BSD')
test('partial allocation',()=>assert.deepEqual(pay('300').invoices,[{invoice_id:'2',amount_applied:300}]))
test('full remaining',()=>assert.equal(plan({...o,balance:700},{...i,balance:700,status:'partially_paid'},'full','cash','BSD').amount,700))
for(const a of ['0','-1','1.111','1001','1e3']) test('reject '+a,()=>assert.throws(()=>pay(a)))
for(const change of [{balance:700},{status:'paid'},{currency_code:'USD'}]) test('reject '+JSON.stringify(change),()=>assert.throws(()=>pay('300',{...i,...change})))
function mock(){
  const log=[]
  const io={before:100000}
  for(const key of ['reserve','post','saveId','reload','mirror','notify','markSent'])
    io[key]=async()=>{log.push(key);return key==='reload'?{balance:700}:'123'}
  return {io,log}
}
test('ordered side effects',async()=>{
  const {io,log}=mock()
  assert.equal((await settle(io,pay('300'))).emailed,true)
  assert.deepEqual(log,['reserve','post','saveId','reload','mirror','notify','markSent'])
})
test('duplicate blocked before post',async()=>{
  const {io,log}=mock();io.reserve=async()=>{throw Error()}
  await assert.rejects(settle(io,pay('300')));assert.equal(log.length,0)
})
test('uncertain balance prevents mirror and email',async()=>{
  const {io,log}=mock();io.reload=async()=>({balance:600})
  await assert.rejects(settle(io,pay('300')));assert.ok(!log.includes('mirror'))
})
test('email failure preserves payment',async()=>{
  const {io}=mock();io.notify=async()=>{throw Error()}
  assert.deepEqual(await settle(io,pay('300')),{recorded:true,emailed:false})
})
import {exactContact} from './core.mjs'
test('contact fallback requires an unambiguous exact match',()=>{
 const c={contact_name:'Sara Lee'}
 assert.equal(exactContact({contacts:[c]},' SARA   lee '),c)
 assert.equal(exactContact({contacts:[c,c]},'Sara Lee'),null)
 assert.equal(exactContact({contacts:[c]},'Sara'),null)
 assert.equal(exactContact({contacts:[c],page_context:{has_more_page:true}},'Sara Lee'),null)
 assert.equal(exactContact({contacts:[{...c,status:'inactive'}]},'Sara Lee'),null)
})
