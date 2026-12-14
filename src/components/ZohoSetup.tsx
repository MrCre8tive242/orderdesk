import { useState } from 'react'
import { supabase } from '../lib/supabase'

const scopes='ZohoInvoice.invoices.READ,ZohoInvoice.contacts.READ,ZohoInvoice.customerpayments.CREATE,ZohoInvoice.invoices.CREATE'
export default function ZohoSetup(){
  const [busy,setBusy]=useState(false)
  const [code,setCode]=useState('')
  const [status,setStatus]=useState('')
  const [fallback,showFallback]=useState(false)
  async function connect(grant=''){
    if(busy)return
    setBusy(true);setCode('');setStatus('Checking Zoho Invoice…')
    try{
      const {data,error}=await supabase.functions.invoke('billing',{body:{action:'connect',code:grant}})
      if(error || !data)throw Error()
      showFallback(Boolean(data.scopes))
      if(data.verified)setStatus(data.enabled?'Connected.':'Connected. Invoice lookup and previews only. Payments and emails are disabled.')
      else setStatus(data.error || 'Unable to verify connection.')
    }catch{setStatus('Connection unavailable. Check your OrderDesk sign-in and try again.')}
    finally{setBusy(false)}
  }
  return <section className="space-y-3 rounded-xl bg-white p-4 shadow">
    <h2 className="font-semibold">Zoho Invoice</h2>
    <p className="text-sm text-slate-600">Save your two client credentials in Supabase first. This check reads one invoice list and sends no emails.</p>
    <button className="w-full rounded-lg bg-indigo-600 p-3 font-semibold text-white" disabled={busy} onClick={()=>connect()}>Connect Zoho Invoice</button>
    <p role="status" className="text-sm">{status}</p>
    {fallback && <div className="space-y-3">
      <p>Check both credentials. If direct access fails, open Self Client → Generate Code in the Zoho API Console. Copy these scopes and use OrderDesk as the description.</p>
      <code className="block break-all rounded-lg bg-slate-100 p-2 text-xs select-all">{scopes}</code>
      <a className="block text-indigo-700 underline" href="https://api-console.zoho.com/" target="_blank" rel="noreferrer">Open Zoho API Console</a>
      <label className="block">Temporary authorization code<input type="password" autoComplete="off" className="w-full rounded border p-3" value={code} onChange={e=>setCode(e.target.value)}/></label>
      <button className="w-full rounded-lg bg-indigo-600 p-3 text-white" disabled={!code.trim()||busy} onClick={()=>connect(code)}>Verify code</button>
    </div>}
  </section>
}
