function fillBill(data){
  if(location.origin!=='https://www.chargeanywhere.com'||location.pathname.toLowerCase()!=='/transactionmanager/billpresentmentlast.aspx')
    return 'Open Send Invoice to Customer first. Complete login or verification yourself.'
  const controls=[...document.querySelectorAll('input,textarea')].filter(el=>
    ['text','email','number','textarea','tel'].includes(el.type)&&!el.disabled&&!el.readOnly&&el.getClientRects().length)
  function matches(el,pattern){
    const labels=[...el.labels||[]].map(l=>l.textContent)
    const field=el.closest('td')?.previousElementSibling
    return [...labels,field?.textContent,el.placeholder,el.getAttribute('aria-label'),el.id,el.name]
      .some(v=>v&&pattern.test(v.toLowerCase().replace(/[^a-z]/g,'')))
  }
  const keys=['name','email','description','amount']
  const groups=[/^(customername|tbcustomername)$/, /^(customeremail(address)?|tbcustomeremail)$/, /^(description|tbdescription)$/, /^(amounttopay|tbamount)$/]
    .map(pattern=>controls.filter(el=>matches(el,pattern)))
  const fields=groups.map(g=>g[0])
  if(groups.some(g=>g.length!==1)||new Set(fields).size!==4) return 'Field labels are missing or ambiguous. Fill manually.'
  if(fields.some((el,i)=>el.value.trim() && el.value!==data[keys[i]] && !(i===3 && /^0(\.00)?$/.test(el.value))))
    return 'Existing bill details found. Review or clear the form first.'
  if(fields.some((el,i)=>el.maxLength>=0 && el.maxLength<data[keys[i]].length)) return 'One field is too long. Shorten it in OrderDesk.'
  fields.forEach((el,i)=>{el.value=data[keys[i]];el.dispatchEvent(new Event('input',{bubbles:true}))})
  return fields.every((el,i)=>el.value===data[keys[i]])?'Filled. Review all fields and press Submit yourself.':'Check all fields manually. A value changed.'
}
document.querySelector('button').onclick=async()=>{
  const status=document.querySelector('[role=status]')
  try {
    const {name,email,description,amount}=JSON.parse(document.querySelector('textarea').value)
    if(![name,email,description,amount].every(v=>typeof v==='string' && v.trim()) ||
       !/^\d{1,8}\.\d{2}$/.test(amount)|| Number(amount)<=0||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error()
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
    if(new URL(tab.url).origin!=='https://www.chargeanywhere.com') throw Error()
    const [out]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:fillBill,args:[{name,email,description,amount}]})
    status.textContent=out.result
  }catch{status.textContent='Check the copied request and open the Charge Anywhere bill form.'}
}
