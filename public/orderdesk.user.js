// ==UserScript==
// @name         OrderDesk payment transfer
// @namespace    Cre8tiveMindsOrderDesk
// @version      1.0.1
// @description  Move one reviewed request to Bill Presentment. Never logs in or submits.
// @match        https://orderdesk-e5wc-git-pilot-2223cb-cre8tiveminds242-1208s-projects.vercel.app/*
// @match        https://www.chargeanywhere.com/transactionmanager/*
// @match        https://www.chargeanywhere.com/TransactionManager/*
// @noframes
// @run-at       document-end
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @downloadURL  none
// @updateURL    none
// ==/UserScript==
(function(){
'use strict'
const shop='https://orderdesk-e5wc-git-pilot-2223cb-cre8tiveminds242-1208s-projects.vercel.app'
const portal='https://www.chargeanywhere.com'
const form='/transactionmanager/BillPresentmentLast.aspx'
const key='pending-bill-v1'
function current(){
  const x=GM_getValue(key,null)
  if(x && x.until>Date.now())return x
  if(x)GM_deleteValue(key)
  return null
}
if(window.top!==window.self)return
if(location.origin===shop){
  if(document.documentElement)document.documentElement.dataset.orderdeskTransfer='1.0.1'
  document.addEventListener('click',e=>{
    const button=e.target.closest('#od-transfer')
    if(!button||!e.isTrusted||button.disabled)return
    const {name,email,description,amount}=JSON.parse(button.dataset.bill)
    if(!name||!email||!description||!/^\d{1,8}\.\d{2}$/.test(amount)||Number(amount)<=0)return
    if(current()&&!confirm('Replace the pending Charge Anywhere request?'))return
    const id=crypto.randomUUID()
    GM_setValue(key,{id,until:Date.now()+600000,data:{name,email,description,amount}})
    if(current()?.id!==id)return
    button.dataset.accepted='yes'
    setTimeout(()=>{if(current()?.id===id)GM_deleteValue(key)},600050)
    window.open(portal+form,'_blank','noopener,noreferrer')
  },true)
  return
}
if(location.origin!==portal || !location.pathname.toLowerCase().startsWith('/transactionmanager/'))return
const pending=current()
if(!pending)return
const pane=document.createElement('aside')
pane.style.cssText='position:fixed;left:8px;bottom:12px;max-width:min(390px,92vw);z-index:2147483646;color:#172554;background:white;padding:12px;border-radius:10px;box-shadow:0 3px 16px #0004;font:15px/1.4 system-ui;border:2px solid #4f46e5'
const label=document.createElement('div')
pane.append(label)
document.body.append(pane)
function action(title,fn){
  const b=document.createElement('button')
  b.type='button';b.textContent=title
  b.style.cssText='margin:6px;padding:10px;color:white;background:#4338ca;border:0;border-radius:6px;font:14px system-ui'
  b.onclick=e=>{if(e.isTrusted)fn()}
  pane.append(b)
  return b
}
function discard(){
  if(GM_getValue(key,null)?.id===pending.id)GM_deleteValue(key)
  pane.remove()
}
setTimeout(discard,Math.max(0,pending.until-Date.now()))
if(location.pathname.toLowerCase()!==form.toLowerCase()){
  label.textContent='OrderDesk request waiting. Finish sign-in or verification first.'
  action('Resume bill',()=>{if(current()?.id===pending.id)location.assign(portal+form)})
  action('Cancel transfer',discard)
  return
}
function fillBill(data){
  if(location.origin!=='https://www.chargeanywhere.com'||location.pathname.toLowerCase()!=='/transactionmanager/billpresentmentlast.aspx')
    return 'Open Send Invoice to Customer first. Complete login or verification yourself.'
  const controls=[...document.querySelectorAll('input,textarea')].filter(el=>
    ['text','email','number','textarea','tel'].includes(el.type)&&!el.disabled&&!el.readOnly&&el.getClientRects().length)
  function matches(el,pattern){
    const labels=[...el.labels||[]].map(l=>l.textContent)
    const field=el.closest('td')?.previousElementSibling
    return [...labels,field?.textContent,el.placeholder,el.getAttribute('aria-label'),el.id?.split('_').pop(),el.name?.split('$').pop()]
      .some(v=>v&&pattern.test(v.toLowerCase().replace(/[^a-z]/g,'')))
  }
  const keys=['name','email','description','amount']
  const groups=[/^(customername|tbcustomername|tbname|tbcustname)$/, /^(customeremail(address)?|tbcustomeremail|tbemail|tbcustemail)$/, /^(description|tbdescription|tbdesc)$/, /^(amounttopay|tbamount)$/]
    .map(pattern=>controls.filter(el=>matches(el,pattern)))
  const fields=groups.map(g=>g[0])
  if(groups.some(g=>g.length!==1)||new Set(fields).size!==4) return 'Check the bill page. No fields changed because one or more labels could not be identified.'
  if(fields.some((el,i)=>el.value.trim() && el.value!==data[keys[i]] && !(i===3 && /^0(\.00)?$/.test(el.value))))
    return 'Existing bill details found. Review or clear the form first.'
  if(fields.some((el,i)=>el.maxLength>=0 && el.maxLength<data[keys[i]].length)) return 'One field is too long. Shorten it in OrderDesk.'
  fields.forEach((el,i)=>{el.value=data[keys[i]];el.dispatchEvent(new Event('input',{bubbles:true}))})
  return fields.every((el,i)=>el.value===data[keys[i]])?'Filled. Review all fields and press Submit yourself.':'Check all fields manually. A value changed.'
}
label.textContent='OrderDesk • BSD '+pending.data.amount+' • '+pending.data.name+'. Confirm the merchant account before filling.'
action('Fill bill',()=>{
  if(current()?.id!==pending.id){pane.remove();return}
  const result=fillBill(pending.data)
  label.textContent=result
  if(result.startsWith('Filled.')){
    GM_deleteValue(key)
    pane.querySelectorAll('button').forEach(b=>b.remove())
    action('Close',()=>pane.remove())
  }
})
action('Cancel transfer',discard)
})()
