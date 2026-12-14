import BillCheck from './BillCheck'
import { interpret } from '../lib/paymentCommand'
import { useState, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { OrderSummary } from '../lib/types'

type Preview = {
  customer:string; name:string; number:string; email:string; copy:string; total:number
  balance:number; currency:string; payment:{amount:number}; mode:string
}
const field='w-full p-2 rounded-lg border bg-white min-h-[44px]'
export default function Billing({order,practice,draftsOnly=false}:{draftsOnly?:boolean;order:Pick<OrderSummary,'id'|'order_no'|'customer_name'|'title'|'balance'|'status'> & Partial<Pick<OrderSummary,'customer_id'|'price'>>;practice?:(balance:number)=>void}) {
  const qc=useQueryClient()
  const [merchantBill,attach]=useState('')
  const [link,setLink]=useState(draftsOnly)
  const ref='OD-'+order.order_no
  const [savedEmail,remember]=useState('')
  const [source,from]=useState('')
  const [stamp,setStamp]=useState('')
  const [name,setName]=useState(order.customer_name??'')
  const [choices,setChoices]=useState<{number:string;name:string;date:string;balance:number}[]>([])
  const [email,setEmail]=useState(practice?'sara@example.com':'')
  const [reason,setReason]=useState(order.title)
  const [number,num]=useState(practice?'DEMO-001':draftsOnly?'OD-'+order.order_no:'')
  const [amount,setAmount]=useState('')
  const [mode,setMode]=useState('')
  const [p,preview]=useState<Preview|null>(null)
  const [enabled,setEnabled]=useState(false)
  const [busy,setBusy]=useState(false)
  const [msg,say]=useState('')
  const [request,prepare]=useState('')
  const [command,dictate]=useState('')
  useEffect(()=>{
    if(!link || practice || !order.customer_id || savedEmail)return
    let active=true
    from('Checking saved email…')
    async function lookup(){
      try{
        const local=await supabase.from('customers').select('email').eq('id',order.customer_id).maybeSingle()
        let address=local.data?.email?.trim()
        let origin='OrderDesk'
        if(!address){
          const remote=await supabase.functions.invoke('billing',{body:{action:'recipient',order:order.id}})
          address=remote.data?.email?.trim()
          origin='Zoho'
        }
        if(!active)return
        if(address){
          remember(address);setEmail(v=>v||address);from(origin)
        }else from('No unique saved email found. Choose a recipient.')
      }catch{if(active)from('Email lookup unavailable. Choose a recipient.')}
    }
    void lookup()
    return ()=>{active=false}
  },[link,order.customer_id,order.id,practice,savedEmail])
  function changeTab(v:boolean){
    if(v===link)return
    attach('')
    reset();setLink(v);setMode('');setAmount(v?'full':'');setChoices([])
    setName(order.customer_name??'');setReason(order.title)
    num(practice?'DEMO-001':v?ref:'')
    setEmail(practice?'sara@example.com':savedEmail)
    dictate('')
  }
  function apply(){
    attach('')
    const parsed=interpret(command,order.customer_name??'')
    reset();setAmount('');setMode('');setChoices([])
    if(!parsed || (draftsOnly && !parsed.link)){say('Use the exact order name and one amount in digits. Check the examples.');return}
    setName(order.customer_name??'');setLink(parsed.link);setAmount(parsed.amount)
    if(!practice){num(parsed.link?ref:'');setEmail(savedEmail);setReason(order.title)}
    say('Draft only. Verify the invoice and amount below.')
  }
  function reset(){ preview(null); say(''); prepare('') }
  function handoff(){
    reset()
    const n=amount==='full'?Number(order.balance):Number(amount)
    if(order.status==='cancelled'){say('Order cancelled.');return}
    if(!(amount==='full'||/^\d{1,8}(\.\d{1,2})?$/.test(amount)) || !(n>0 && n<=order.balance)){
      say('Check invoice number and requested amount.'); return
    }
    if(!name.trim() || !reason.trim() || !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(email.trim())){say('Check recipient, email and description.');return}
    prepare(JSON.stringify({name:name.trim(),email:email.trim(),description:reason.trim()+' ('+(number.trim()||ref)+')',amount:n.toFixed(2)},null,2))
  }
  async function copy(text:string,label:string){
    try{await navigator.clipboard.writeText(text);say(label+' copied.')}
    catch{say('Select and copy the value manually.')}
  }
  async function draft(action:'save'|'load'|'clear'){
    if(practice)return
    if(busy || (action==='clear' && !confirm('Remove the shared draft from this order?'))) return
    setBusy(true);say('')
    try{
      const db=supabase.from('bill_drafts')
      if(action==='save'){
        if(!request)return
        const {error,data}=await db.insert({order_id:order.id,customer:name.trim(),recipient:email.trim(),description:reason.trim(),invoice_number:number.trim()||ref,amount:JSON.parse(request).amount}).select('saved_at').single()
        if(error?.code==='23505'){say('A draft exists. Open it before replacing it.');return}
        if(error)throw error
        setStamp(data.saved_at)
        say('Draft saved. Open this order on your other device. No link sent.')
      }else if(action==='load'){
        const {error,data}=await db.select('*').eq('order_id',order.id).maybeSingle()
        if(error)throw error
        if(!data){say('No shared draft for this order.');return}
        setStamp(data.saved_at);reset();setChoices([]);setName(data.customer);setEmail(data.recipient);setReason(data.description)
        num(data.invoice_number);setAmount(Number(data.amount).toFixed(2))
        say('Draft loaded. Check the current balance and portal history before sending.')
      }else{
        const {error,data}=await db.delete().eq('order_id',order.id).eq('saved_at',stamp).select('order_id')
        if(error)throw error
        setStamp('');if(!data?.length){say('Draft changed. Open it again.');return}
        reset();say('Shared draft cleared. No change to Charge Anywhere.')
      }
    }catch{say('Draft unavailable. Check your connection and billing setup.')}
    finally{setBusy(false)}
  }
  async function run(action:'search'|'preview'|'record'){
    if(busy || draftsOnly) return
    if(practice){
      reset()
      if(action==='search'){setChoices([{name:'Sara Lee',number:'DEMO-001',date:'Sample',balance:order.balance}]);return}
      const n=amount==='full'?order.balance:Number(amount)
      if(number!=='DEMO-001'|| !mode || !(n>0&&n<=order.balance) || (amount!=='full'&&!/^\d+(\.\d{1,2})?$/.test(amount))){say('Check the sample invoice and amount.');return}
      if(action==='preview')preview({customer:'Sara Lee',name:'Sara Lee',number,email:'sara@example.com',copy:'shop@example.com',total:1000,balance:order.balance,currency:'BSD',payment:{amount:n},mode})
      else if(p && p.balance===order.balance && n===p.payment.amount){
        practice(Math.round((order.balance-n)*100)/100);setAmount('');setMode('');dictate('');setChoices([]);say('Practice payment recorded. No email sent.')
        window.scrollTo(0,0)
      }
      return
    }
    if(action==='record' && (!p || !confirm('Confirm funds already received for '+p.name+' on '+p.number+'? Record '+p.currency+' '+p.payment.amount.toFixed(2)+' and email the updated invoice to '+p.email+' with a copy to '+p.copy+'?'))) return
    setBusy(true); reset()
    try{
      const {data,error}=await supabase.functions.invoke('billing',{body:{action,name,number,amount,mode,order:order.id,preview:p,merchantBill:mode==='charge_anywhere'?merchantBill:''}})
      if(error || !data) throw Error()
      if(data.error) say(data.error)
      else if(data.choices){setChoices(data.choices);if(!data.choices.length)say('No open matches. Check spelling or enter invoice number.')}
      else if(data.preview){setEnabled(data.enabled===true);preview(data.preview)}
      else if(data.recorded) say(data.emailed?'Payment recorded. Zoho accepted the email request.':'Payment recorded. Check email status in Zoho. Do not record again.')
      else throw Error()
    }catch{say(action==='record'?'Check Zoho before retrying. Payment status unknown.':'Preview unavailable. Check billing setup.')}
    finally{setBusy(false); if(action==='record') void qc.invalidateQueries()}
  }
  return <details open={practice?true:undefined} className="p-4 bg-white rounded-xl shadow">
    <summary className="font-semibold cursor-pointer">{draftsOnly?'Request payment · Charge Anywhere':'Zoho Invoice & Charge Anywhere'}</summary>
    <fieldset disabled={busy} className="mt-3 min-w-0 space-y-3 break-words">
      <label className="block text-sm font-semibold">Type or use your keyboard microphone
        <input className={field} value={command} placeholder={draftsOnly?'Send a payment link for $300 to…':'Record $300 from Sara Lee'} onChange={e=>{reset();dictate(e.target.value)}}/>
      </label>
      <div className="flex flex-wrap gap-2">
        {['Record $300 from '+order.customer_name, order.customer_name+' finish pay','Send a payment link for $300 to '+order.customer_name].slice(draftsOnly?2:0).map(example=>
          <button key={example} className="rounded-lg bg-indigo-50 px-3 py-2 text-left text-sm text-indigo-800" onClick={()=>{reset();dictate(example)}}>{example}</button>)}
      </div>
      <button className="w-full min-h-[44px] rounded-lg bg-indigo-600 text-white" onClick={apply}>Fill for review</button>

      {!draftsOnly && <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        {[false,true].map(v=><button key={String(v)} aria-pressed={v===link} className={'min-h-[48px] rounded-lg text-sm font-semibold '+(link===v?'bg-indigo-600 text-white':'text-slate-700')} onClick={()=>changeTab(v)}>{v?'Request payment':'Record payment'}</button>)}
      </div>}
      <p className="text-sm text-slate-600">Order #{order.order_no} · BSD {Number(order.balance).toFixed(2)} outstanding</p>
      {!practice && <BillCheck reference={ref} balance={order.balance} review={(value,bill)=>{
        reset();setLink(false);setMode('charge_anywhere');setAmount(value);attach(bill);num('');setName(order.customer_name??'');setChoices([])
        say('Choose the matching Zoho invoice and preview before confirming.')
      }}/>}
      {merchantBill&&<p>Charge Anywhere bill {merchantBill} · <button className="underline" onClick={()=>{attach('');reset()}}>Remove match</button></p>}
      {link && !practice && <div className="flex gap-2"><button className={field} onClick={()=>draft('load')}>Open saved draft</button>{stamp && <button className={field} onClick={()=>draft('clear')}>Clear saved draft</button>}</div>}
      {link && <div className="rounded-lg bg-indigo-50 p-3 text-sm"><strong>{ref} · {order.customer_name}</strong>
        <p>{order.title}</p><p>Order total BSD {Number(order.price??1000).toFixed(2)} · Due BSD {Number(order.balance).toFixed(2)}</p>
        <p>Request defaults to the remaining balance. Edit the amount for a deposit.</p></div>}
      {!link && <><label className="block">Customer name<input className={field} value={name} onChange={e=>{reset();setName(e.target.value);setChoices([]);num('');setEmail('')}}/></label>
      {!draftsOnly && <button className={field} onClick={()=>run('search')}>Find Zoho invoices</button>}
      {choices.map(c=><button key={c.number} className={field} onClick={()=>{reset();num(c.number);setName(c.name);setEmail(practice?'sara@example.com':'');setChoices([])}}>{c.name} · {c.number} · {c.date} · {c.balance}</button>)}
      <label className="block">Zoho invoice number<input className={field} value={number} onChange={e=>{reset();num(e.target.value)}}/></label></>}
      <label className="block">Amount<input className={field} inputMode="decimal" value={amount==='full'?Number(order.balance).toFixed(2):amount} onChange={e=>{reset();attach('');setAmount(e.target.value)}}/></label>
      <button className={field} onClick={()=>{reset();attach('');setAmount('full')}}>Use full balance</button>
      {link ? <>
      <label className="block">Link recipient email (customer or your inbox)<input className={field} type="email" value={email} onChange={e=>{reset();setEmail(e.target.value)}}/></label>
      <p className="text-sm text-slate-600">{email===savedEmail && email ? 'Saved email from '+source : !email?source:'Review the recipient before sending.'}</p>
      {!practice && <div className="flex flex-wrap gap-3 text-sm text-indigo-700">
        {savedEmail && <button onClick={()=>{reset();setEmail(savedEmail)}}>Use customer email</button>}
        <button onClick={()=>{reset();setEmail('cre8tiveminds242@gmail.com')}}>Use my business inbox</button>
      </div>}
      <details><summary className="cursor-pointer py-2 font-medium">Edit customer, description or reference</summary>
        <label>Customer<input className={field} value={name} onChange={e=>{reset();setName(e.target.value);setEmail('')}}/></label>
        <label>Description<input className={field} value={reason} onChange={e=>{reset();setReason(e.target.value)}}/></label>
        <label>Reference<input className={field} value={number} placeholder={ref} onChange={e=>{reset();num(e.target.value)}}/></label>
      </details>
      <button className={field} onClick={handoff}>Review payment request</button>
      {request && <div className="space-y-3 text-sm">
        <p>Review before sending. This draft does not change the balance.</p>
        <div className="divide-y rounded-lg border px-3">
          {Object.entries(JSON.parse(request) as Record<string,string>).map(([k,v])=>
            <button key={k} onClick={()=>copy(v,k)} className="flex min-h-[48px] w-full items-center justify-between gap-2 py-2 text-left">
              <span className="min-w-0 break-words select-text"><span className="block capitalize text-slate-500">{k}</span>{v}</span><span className="text-indigo-700">Copy</span>
            </button>)}
        </div>
        {!practice && <>
        <button id="od-transfer" data-bill={request} className="w-full rounded-lg bg-indigo-600 p-3 text-white" onClick={e=>{
          if(!e.currentTarget.dataset.accepted)say('Install the transfer helper in this browser first. No blank form was opened.')
          else say('Transfer started. Review the details in Charge Anywhere.')
        }}>Continue with saved details</button>
        <p>Use the same browser for OrderDesk and Charge Anywhere. Sign in if prompted. Version 1.2 fills recognized bills automatically. If needed, tap Resume bill or Fill bill. Review before submitting.</p>
        <details><summary className="cursor-pointer py-2 text-indigo-700">Set up phone or desktop transfer</summary>
          <p>Install Violentmonkey in Firefox on Android or desktop, or Tampermonkey in desktop Chrome. Then install the OrderDesk helper in the same browser and reopen this page.</p>
          <a className="block py-2 text-indigo-700 underline" href="/helper.html" target="_blank" rel="noreferrer">Install OrderDesk helper</a>
        </details>
        <button className={field} onClick={()=>draft('save')}>Save for another device</button>
        <details><summary className="cursor-pointer py-2">Manual options</summary>
        <button className={field} onClick={()=>copy(request,'Desktop form')}>Copy for original desktop helper</button>
        <a className="block p-3 text-indigo-700 underline" target="_blank" rel="noreferrer" href="https://www.chargeanywhere.com/transactionmanager/BillPresentmentLast.aspx">Open blank portal form</a></details></>}
      </div>}
      </> : <>
      <label className="block">Funds already received via<select className={field} value={mode} onChange={e=>{reset();setMode(e.target.value);attach('')}}>
        <option value="">Select method</option><option value="cash">Cash</option><option value="wire">Bank transfer</option>
        <option value="charge_anywhere">Charge Anywhere card</option><option value="check">Cheque</option><option value="other">Other</option>
      </select></label>
      <button className={field} disabled={!mode || !amount || !number.trim()} onClick={()=>run('preview')}>Preview Zoho payment</button>
      {p && <div className="space-y-2 text-sm break-words">
        <p>Verify OrderDesk customer {p.customer} matches Zoho customer {p.name} on {p.number}.</p>
        <p>{p.currency} {Number(p.balance).toFixed(2)} less {p.payment.amount.toFixed(2)} leaves {(p.balance-p.payment.amount).toFixed(2)}.</p>
        <p>Updated invoice to {p.email}, CC {p.copy}</p>
        {!practice && !enabled ? <p>Preview only. No payment or email will be sent.</p> : <button className="rounded-lg p-3 bg-indigo-600 text-white" onClick={()=>run('record')}>{practice?'Confirm practice payment':'Confirm receipt and email invoice'}</button>}
      </div>}
      </>}
    </fieldset>
    <p role="status" className="break-words text-sm">{busy?'Working…':msg}</p>
  </details>
}
