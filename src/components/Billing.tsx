import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { OrderSummary } from '../lib/types'

type Preview = {
  customer:string; name:string; number:string; email:string; copy:string; total:number
  balance:number; currency:string; payment:{amount:number}; mode:string
}
const field='w-full p-2 rounded-lg border bg-white min-h-[44px]'
export default function Billing({order}:{order:OrderSummary}) {
  const qc=useQueryClient()
  const [name,setName]=useState(order.customer_name??'')
  const [choices,setChoices]=useState<{number:string;name:string;date:string;balance:number}[]>([])
  const [email,setEmail]=useState('')
  const [reason,setReason]=useState(order.title)
  const [number,num]=useState('')
  const [amount,setAmount]=useState('')
  const [mode,setMode]=useState('')
  const [p,preview]=useState<Preview|null>(null)
  const [busy,setBusy]=useState(false)
  const [msg,say]=useState('')
  const [request,prepare]=useState('')
  function reset(){ preview(null); say(''); prepare('') }
  function handoff(){
    reset()
    const n=amount==='full'?Number(order.balance):Number(amount)
    if(!number.trim() || !(amount==='full'||/^\d{1,8}(\.\d{1,2})?$/.test(amount)) || !(n>0 && n<=order.balance)){
      say('Check invoice number and requested amount.'); return
    }
    if(!name.trim() || !reason.trim() || !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(email.trim())){say('Check recipient, email and description.');return}
    prepare(JSON.stringify({name:name.trim(),email:email.trim(),description:reason.trim()+' ('+number.trim()+')',amount:n.toFixed(2)},null,2))
  }
  async function run(action:'search'|'preview'|'record'){
    if(busy) return
    if(action==='record' && (!p || !confirm('Confirm funds already received for '+p.name+' on '+p.number+'? Record '+p.currency+' '+p.payment.amount.toFixed(2)+' and email the updated invoice to '+p.email+' with a copy to '+p.copy+'?'))) return
    setBusy(true); reset()
    try{
      const {data,error}=await supabase.functions.invoke('billing',{body:{action,name,number,amount,mode,order:order.id,preview:p}})
      if(error || !data) throw Error()
      if(data.error) say(data.error)
      else if(data.choices){setChoices(data.choices);if(!data.choices.length)say('No open matches. Check spelling or enter invoice number.')}
      else if(data.preview) preview(data.preview)
      else if(data.recorded) say(data.emailed?'Payment recorded. Zoho accepted the email request.':'Payment recorded. Check email status in Zoho. Do not record again.')
      else throw Error()
    }catch{say(action==='record'?'Check Zoho before retrying. Payment status unknown.':'Preview unavailable. Check billing setup.')}
    finally{setBusy(false); if(action==='record') void qc.invalidateQueries()}
  }
  return <details className="p-4 bg-white rounded-xl shadow">
    <summary className="font-semibold cursor-pointer">Zoho Invoice &amp; Charge Anywhere</summary>
    <fieldset disabled={busy} className="mt-3 min-w-0 space-y-3">
      <label className="block">Customer name<input className={field} value={name} onChange={e=>{reset();setName(e.target.value);setChoices([]);num('');setEmail('')}}/></label>
      <button className={field} onClick={()=>run('search')}>Find Zoho invoices</button>
      {choices.map(c=><button key={c.number} className={field} onClick={()=>{reset();num(c.number);setName(c.name);setEmail('');setChoices([])}}>{c.name} · {c.number} · {c.date} · {c.balance}</button>)}
      <label className="block">Zoho invoice number<input className={field} value={number} onChange={e=>{reset();num(e.target.value)}}/></label>
      <label className="block">Amount<input className={field} inputMode="decimal" value={amount} onChange={e=>{reset();setAmount(e.target.value)}}/></label>
      <button className={field} onClick={()=>{reset();setAmount('full')}}>Use full balance</button>
      <label className="block">Link recipient email (customer or your inbox)<input className={field} type="email" value={email} onChange={e=>{reset();setEmail(e.target.value)}}/></label>
      <label className="block">Link description<input className={field} value={reason} onChange={e=>{reset();setReason(e.target.value)}}/></label>
      <button className={field} onClick={handoff}>Prepare Charge Anywhere details</button>
      {request && <div className="text-sm space-y-2"><p>Copy these details and paste into the desktop Chrome helper. Check the customer's email, currency and amount in the portal. No link sent or payment recorded.</p>
        <pre className="whitespace-pre-wrap">{request}</pre>
        <button className={field} onClick={async()=>{try{await navigator.clipboard.writeText(request);say('Details copied.')}catch{say('Select and copy the details above.')}}}>Copy details</button>
        <a className="block text-indigo-700 underline" target="_blank" rel="noreferrer" href="https://www.chargeanywhere.com/transactionmanager/BillPresentmentLast.aspx">Open Charge Anywhere</a></div>}
      <label className="block">Funds already received via<select className={field} value={mode} onChange={e=>{reset();setMode(e.target.value)}}>
        <option value="">Select method</option><option value="cash">Cash</option><option value="wire">Bank transfer</option>
        <option value="charge_anywhere">Charge Anywhere card</option><option value="check">Cheque</option><option value="other">Other</option>
      </select></label>
      <button className={field} disabled={!mode || !amount || !number.trim()} onClick={()=>run('preview')}>Preview Zoho payment</button>
      {p && <div className="space-y-2 text-sm break-words">
        <p>Verify OrderDesk customer {p.customer} matches Zoho customer {p.name} on {p.number}.</p>
        <p>{p.currency} {Number(p.balance).toFixed(2)} less {p.payment.amount.toFixed(2)} leaves {(p.balance-p.payment.amount).toFixed(2)}.</p>
        <p>Updated invoice to {p.email}, CC {p.copy}</p>
        <button className="rounded-lg p-3 bg-indigo-600 text-white" onClick={()=>run('record')}>Confirm receipt and email invoice</button>
      </div>}
    </fieldset>
    <p role="status" className="break-words text-sm">{busy?'Checking Zoho…':msg}</p>
  </details>
}
