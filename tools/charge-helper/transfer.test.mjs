import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
const code=readFileSync(new URL('../../public/orderdesk.user.js',import.meta.url),'utf8')
const shop=code.match(/const shop='([^']+)/)[1]
const portal='https://www.chargeanywhere.com'
const form='/transactionmanager/BillPresentmentLast.aspx'
const bill={name:'Sample Customer',email:'test@example.com',amount:'300.00',description:'Custom shirts (OD-1031)'}
function session(){
 let pending,opened,click
 function page(origin,pathname,inputs=[]){
  const buttons=[]
  function element(){return {style:{},append:b=>buttons.push(b),remove(){},querySelectorAll:()=>[]}}
  const win={open:url=>{opened=url}}
  const document={body:element(),addEventListener:(event,cb)=>{click=cb},createElement:element,querySelectorAll:()=>inputs}
  vm.runInNewContext(code,{document,window:win,location:{origin,pathname,assign:url=>{opened=url}},GM_getValue:()=>pending,GM_setValue:(_,v)=>{pending=v},GM_deleteValue:()=>{pending=null},setTimeout(){},Event,crypto})
  return title=>buttons.find(b=>b.textContent===title)?.onclick({isTrusted:true})
 }
 page(shop,'/orders/1')
 const trigger=isTrusted=>click({isTrusted,target:{closest:()=>({dataset:{bill:JSON.stringify(bill)}})}})
 return {page,trigger,stored:()=>pending,opened:()=>opened}
}
function fields(){return ['ctl_TBCustomerName','ctl_TBCustomerEmail','TBDescription','TBAmount'].map(id=>({id,type:'text',value:'',getClientRects:()=>[1],closest:()=>null,getAttribute:()=>null,maxLength:-1,dispatchEvent(){}}))}
test('sign-in and verification leave form pending, filled exactly once on request',()=>{
 const s=session();s.trigger(false);assert.equal(s.stored(),undefined)
 s.trigger(true);assert.equal(s.opened(),portal+form)
 s.page(portal,'/transactionmanager/Login.aspx')
 s.page(portal,'/transactionmanager/SecurityManager.aspx')
 s.page(portal,'/transactionmanager/Home.aspx')('Resume bill')
 const f=fields();const click=s.page(portal,form,f)
 assert.ok(f.every(x=>!x.value));click('Fill bill')
 assert.deepEqual(f.map(el=>el.value),[bill.name,bill.email,bill.description,bill.amount])
 assert.equal(s.stored(),null)
})
test('rejects expired request',()=>{
 const s=session();s.trigger(true);s.stored().until=0
 const f=fields();s.page(portal,form,f)('Fill bill')
 assert.ok(f.every(x=>!x.value));assert.equal(s.stored(),null)
})
test('never overwrites another bill or guesses duplicate fields',()=>{
 for(const duplicate of [true,false]){
  const s=session();s.trigger(true);const f=fields()
  if(duplicate)f.push(fields()[0]);else f[3].value='123'
  s.page(portal,form,f)('Fill bill');assert.equal(f[0].value,'')
 }
})
