import { createClient } from 'npm:@supabase/supabase-js@2'
import { cents, plan, settle } from './core.mjs'

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type'}
const reply=(data:unknown)=>Response.json(data,{headers})
function env(key:string) {
  const value=Deno.env.get(key)
  if(!value) throw Error('Missing configuration')
  return value
}
function digits(value:unknown) {
  if(!/^\d+$/.test(String(value)) || (typeof value==='number' && !Number.isSafeInteger(value))) throw Error('Invalid ID')
  return String(value)
}
async function zoho() {
  const dc=env('ZOHO_DC')
  if(!['com','eu','in','com.au','ca','jp'].includes(dc)) throw Error('Unsupported region')
  const token=await fetch('https://accounts.zoho.'+dc+'/oauth/v2/token',{
    method:'POST',signal:AbortSignal.timeout(10000),redirect:'error',
    body:new URLSearchParams({client_id:env('ZOHO_CLIENT_ID'),client_secret:env('ZOHO_CLIENT_SECRET'),
      refresh_token:env('ZOHO_REFRESH_TOKEN'),grant_type:'refresh_token'})
  }).then(r=>r.json())
  if(!token.access_token) throw Error('OAuth failed')
  const org=digits(env('ZOHO_ORG_ID'))
  return async(path:string,body?:unknown)=>{
    const url=new URL('https://www.zohoapis.'+dc+'/invoice/v3/'+path)
    url.searchParams.set('organization_id',org)
    const res=await fetch(url,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Zoho-oauthtoken '+token.access_token,'X-com-zoho-invoice-organizationid':org,'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined})
    const result=await res.json()
    if(!res.ok || result.code!==0) throw Error('Zoho request failed')
    return result
  }
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS') return new Response('ok',{headers})
  let message='Check billing configuration and sign-in.'
  try {
    if(req.method!=='POST') return reply({error:'POST only'})
    const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}})
    const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if(!jwt) return reply({error:'Sign in first.'})
    const {data:{user}}=await db.auth.getUser(jwt)
    if(!user || user.id!==env('BILLING_OWNER_ID')) return reply({error:'Shop owner only.'})
    const b=await req.json()
    if(!['search','preview','record'].includes(b.action)||typeof b.number!=='string'||(b.action!=='search'&&!b.number.trim())||b.number.length>100) return reply({error:'Enter an invoice number.'})
    const {data:o}=await db.from('order_summary').select('*').eq('user_id',user.id).eq('id',b.order).single()
    if(!o) return reply({error:'Order unavailable.'})
    const api=await zoho()
    if(b.action==='search'){
      if(typeof b.name!=='string'||b.name.trim().length<2||b.name.length>100) return reply({error:'Enter a customer name.'})
      const list=await api('invoices?customer_name='+encodeURIComponent(b.name.trim()))
      return reply({choices:list.invoices.filter((v:{balance:number,currency_code:string})=>v.balance>0 && v.currency_code===env('BILLING_CURRENCY'))
        .map((v:{invoice_number:string,customer_name:string,balance:number,date:string})=>({number:v.invoice_number,name:v.customer_name,balance:v.balance,date:v.date}))})
    }
    message='Unable to verify the exact Zoho invoice. Check number and connection.'
    const list=await api('invoices?invoice_number='+encodeURIComponent(b.number.trim()))
    const matches=list.invoices.filter((v:{invoice_number:string})=>v.invoice_number===b.number.trim())
    if(matches.length!==1) return reply({error:'Enter a unique exact invoice number.'})
    const invoiceId=digits(matches[0].invoice_id)
    const reload=async()=> (await api('invoices/'+invoiceId)).invoice
    const i=await reload()
    if(digits(i.invoice_id)!==invoiceId || i.invoice_number!==b.number.trim()) throw Error()
    const {data:prior,error}=await db.from('billing_events').select('invoice_id,order_id,mirrored_id').or('invoice_id.eq.'+invoiceId+',order_id.eq.'+o.id)
    if(error || prior.some(row=>row.invoice_id!==invoiceId || row.order_id!==o.id || !row.mirrored_id))
      return reply({error:'Existing link or unresolved transaction. Review billing history first.'})
    const contact=(await api('contacts/'+digits(i.customer_id))).contact
    const email=contact.email || contact.contact_persons?.find((p:{is_primary_contact:boolean})=>p.is_primary_contact)?.email
    const copy=env('BILLING_COPY_EMAIL')
    if(![email,copy].every(s=>typeof s==='string' && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s)))
      return reply({error:'Check Zoho customer email and business copy address.'})
    message='Check amount, method, currency, status and matching balances. No payment submitted.'
    const payment=plan(o,i,b.amount,b.mode,env('BILLING_CURRENCY'))
    const preview={order:o.id,customer:o.customer_name,invoiceId,name:i.customer_name,number:i.invoice_number,
      email,copy,total:i.total,balance:i.balance,currency:i.currency_code,payment,mode:b.mode,modified:i.last_modified_time}
    // Compare a fresh server-side snapshot with the one reviewed in the UI.
    if(b.action==='preview') return reply({preview})
    if(env('BILLING_WRITE_ENABLED')!=='true') return reply({error:'Preview only. Payments disabled.'})
    if(JSON.stringify(b.preview)!==JSON.stringify(preview)) return reply({error:'Details changed. Preview again.'})
    const id=crypto.randomUUID()
    const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Nassau'}).format(new Date())
    const update=async(values:Record<string,unknown>)=>{
      const {error}=await db.from('billing_events').update(values).eq('id',id).select('id').single()
      if(error) throw error
    }
    message='Reservation failed. Check prior transactions before proceeding.'
    return reply(await settle({
      before:cents(i.balance),
      reserve:async()=>{
        const {error}=await db.from('billing_events').insert({id,order_id:o.id,invoice_id:invoiceId,invoice_number:i.invoice_number,
          before_cents:cents(i.balance),amount_cents:cents(payment.amount),payment_date:date,method:b.mode})
        if(error) throw error
        message='Payment status uncertain. Check Zoho and billing event '+id+' before any further payment.'
      },
      post:async()=>digits((await api('customerpayments',{...payment,date,reference_number:'OD-'+id})).payment.payment_id),
      saveId:(pid:string)=>update({provider_id:pid}),reload,
      mirror:async()=>{
        const {error}=await db.rpc('mirror_zoho_payment',{event_id:id})
        if(error) throw error
      },
      notify:async(updated:{balance:number})=>await api('invoices/'+invoiceId+'/email?send_attachment=true',{
        to_mail_ids:[email],cc_mail_ids:[copy],subject:'Payment recorded for invoice '+i.invoice_number,
        body:'Thank you. Payment recorded: '+i.currency_code+' '+payment.amount.toFixed(2)+'. Remaining balance: '+i.currency_code+' '+Number(updated.balance).toFixed(2)+'.'}),
      markSent:()=>update({emailed_at:new Date().toISOString()})
    },payment))
  } catch {return reply({error:message})}
})
