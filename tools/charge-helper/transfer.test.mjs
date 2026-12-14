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
 let pending,opened,click,tabId
 const sessionStorage={getItem:()=>tabId,setItem:(_,v)=>{tabId=v}}
 function page(origin,pathname,inputs=[],hash="",text="",auth=false){
  const buttons=[]
  function element(){return {style:{},append:b=>buttons.push(b),remove(){},querySelectorAll:()=>[]}}
  const win={open:url=>{opened=url}}
  const document={body:{...element(),innerText:text},querySelector:()=>auth,addEventListener:(event,cb)=>{click=cb},createElement:element,querySelectorAll:()=>inputs}
  vm.runInNewContext(code,{document,window:win,sessionStorage,location:{origin,pathname,hash,assign:url=>{opened=url}},GM_getValue:k=>k==='pending-bill-v1'?pending:null,GM_setValue:(_,v)=>{pending=v},GM_deleteValue:()=>{pending=null},setTimeout(){},Event,crypto})
  return title=>buttons.find(b=>b.textContent===title)?.onclick({isTrusted:true})
 }
 page(shop,'/orders/1')
 const trigger=isTrusted=>click({isTrusted,target:{closest:()=>({dataset:{bill:JSON.stringify(bill)}})}})
 return {page,trigger,stored:()=>pending,opened:()=>opened}
}
function fields(){return ['ctl_TBCustomerName','ctl_TBCustomerEmail','TBDescription','TBAmount'].map(id=>({id,type:'text',value:'',getClientRects:()=>[1],closest:()=>null,getAttribute:()=>null,maxLength:-1,dispatchEvent(){}}))}
test('sign-in and verification leave form pending, filled exactly once on request',()=>{
 const s=session();s.trigger(false);assert.equal(s.stored(),undefined)
 s.trigger(true);assert.equal(s.opened().split("#")[0],portal+form)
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
test('bill scan rejects similar references, multiple matches and ambiguous amounts',()=>{
 const parse=vm.runInNewContext('('+code.slice(code.indexOf('function detect'),code.indexOf('function scan()'))+')')
 const row=['Shirts (OD-1032)','261213212835','$76.00','Paid - Online']
 assert.equal(parse([row],'OD-1032').amount,76)
 assert.equal(parse([row],'OD-103').paid,undefined)
 assert.equal(parse([row,row],'OD-1032').paid,undefined)
 assert.equal(parse([[...row,'$38.00']],'OD-1032').amount,null)
 for(const status of ['Viewed','Sent','Cancelled','Partially paid'])assert.equal(parse([[...row.slice(0,3),status]],'OD-1032').paid,false)
})
const billPage='Send Invoice To Customer Merchant Email'
test('active session fills the reviewed request once without clicking Submit',()=>{
 const s=session();s.trigger(true)
 const f=fields(),hash=new URL(s.opened()).hash
 s.page(portal,form,f,hash,billPage)
 assert.deepEqual(f.map(x=>x.value),[bill.name,bill.email,bill.description,bill.amount])
 assert.equal(s.stored(),null)
 const next=fields()
 s.page(portal,form,next,hash,billPage)
 assert.ok(next.every(x=>!x.value))
})
test('resume only on signed-in dashboard, never at verification, then fill',()=>{
 const s=session();s.trigger(true)
 const hash=new URL(s.opened()).hash
 s.page(portal,'/transactionmanager/Login.aspx',[],hash,'Login',true)
 const home='/transactionmanager/Home.aspx'
 s.page(portal,home,[],'','Logout Virtual Terminal Confirm your identity')
 assert.equal(s.stored().resumed,undefined)
 s.page(portal,home,[],'','LOGOUT VIRTUAL TERMINAL')
 assert.equal(s.stored().resumed,true)
 const f=fields();s.page(portal,form,f,'',billPage)
 assert.equal(f[3].value,'300.00')
})
test('unrelated tab, existing values and post-submit page stay untouched',()=>{
 const s=session();s.trigger(true)
 const hash=new URL(s.opened()).hash
 const f=fields();s.page(portal,form,f,'#wrong',billPage)
 assert.ok(f.every(x=>!x.value))
 s.page(portal,form,f,hash,billPage+' Bill was created and sent successfully')
 assert.ok(f.every(x=>!x.value))
 f[0].value='Another client'
 s.page(portal,form,f,hash,billPage)
 assert.equal(f[0].value,'Another client');assert.equal(f[1].value,'')
})
