import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import { issue,seal,scopes } from './auth.mjs'
import { exactContact, cents, plan, settle } from './core.mjs'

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
function zoho(token:{access_token:string},org:string) {
  const dc='com'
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
    if(!user || user.is_anonymous) return reply({error:'Sign in first.'})
    const {data:shop}=await db.from('orderdesk_zoho').select('*').eq('owner_id',user.id).single()
    if(!shop) return reply({error:'Shop owner only.'})
    const b=await req.json()
    const ready=Boolean(Deno.env.get('ZOHO_CLIENT_ID')?.trim() && Deno.env.get('ZOHO_CLIENT_SECRET')?.trim())
    if(b.action==='status')return reply({ready,verified:!!shop.verified_at,enabled:shop.allow_record})
    if(!ready)return reply({error:'Save both Zoho credentials in Supabase first.'})
    if(!['connect','preview','record','search','recipient'].includes(b.action))return reply({error:'Unknown action.'})
    if(b.action==='record'&&!shop.allow_record)return reply({error:'Payments disabled.'})
    const client={client_id:env('ZOHO_CLIENT_ID').trim(),client_secret:env('ZOHO_CLIENT_SECRET').trim()}
    const code=b.action==='connect' && typeof b.code==='string'?b.code.trim():''
    if(code && (code.length>512 || !/^[a-zA-Z0-9._-]+$/.test(code)))return reply({error:'Check the temporary code.'})
    message='Unable to authorize Zoho. Verify the credentials or use a fresh Self Client code.'
    const token=await issue(client,shop,code)
    if(!token)return reply({error:message,scopes})
    const api=zoho(token,digits(shop.org_id))
    if(b.action==='connect'){
      message='Zoho did not verify the Invoice organization. Check access and permissions.'
      const test=await api('invoices?per_page=1')
      if(!Array.isArray(test.invoices))throw Error()
      const changes:Record<string,string>={verified_at:new Date().toISOString()}
      if(code)changes.encrypted_refresh=await seal(client,shop.org_id,token.refresh_token)
      const {error}=await db.from('orderdesk_zoho').update(changes).eq('owner_id',user.id).select('verified_at').single()
      if(error)throw error
      return reply({ready:true,verified:true,enabled:shop.allow_record})
    }
    if(!shop.verified_at)return reply({error:'Verify Zoho in Settings first.'})
    if(b.action==='recipient'){
      const {data:order}=await db.from('order_summary').select('customer_name').eq('id',b.order).eq('user_id',user.id).single()
      if(!order?.customer_name)return reply({email:null})
      const contact=exactContact(await api('contacts?search_text='+encodeURIComponent(order.customer_name)),order.customer_name)
      if(!contact)return reply({email:null})
      const record=contact.email?contact:(await api('contacts/'+digits(contact.contact_id))).contact
      const email=record.email||record.contact_persons?.find((p:{is_primary_contact:boolean})=>p.is_primary_contact)?.email
      return reply({email:email||null})
    }
    if(!['search','preview','record'].includes(b.action)||typeof b.number!=='string'||(b.action!=='search'&&!b.number.trim())||b.number.length>100) return reply({error:'Enter an invoice number.'})
    const {data:o}=await db.from('order_summary').select('*').eq('user_id',user.id).eq('id',b.order).single()
    if(!o) return reply({error:'Order unavailable.'})

    if(b.action==='search'){
      if(typeof b.name!=='string'||b.name.trim().length<2||b.name.length>100) return reply({error:'Enter a customer name.'})
      const list=await api('invoices?customer_name='+encodeURIComponent(b.name.trim()))
      return reply({choices:list.invoices.filter((v:{balance:number,currency_code:string})=>v.balance>0 && v.currency_code===shop.currency)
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
    const copy=shop.copy_email
    if(![email,copy].every(s=>typeof s==='string' && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s)))
      return reply({error:'Check Zoho customer email and business copy address.'})
    message='Check amount, method, currency, status and matching balances. No payment submitted.'
    const payment=plan(o,i,b.amount,b.mode,shop.currency)
    const merchantBill=b.merchantBill||null
    if(merchantBill){
      if(b.mode!=='charge_anywhere'||typeof merchantBill!=='string'||!/^\d{8,22}$/.test(merchantBill))return reply({error:'Check Charge Anywhere bill number.'})
      const previous=await db.from('billing_events').select('id').eq('merchant_bill',merchantBill).maybeSingle()
      if(previous.error||previous.data)return reply({error:'This bill is already recorded or pending verification. Check Zoho before proceeding.'})
    }
    const preview={merchantBill,order:o.id,customer:o.customer_name,invoiceId,name:i.customer_name,number:i.invoice_number,
      email,copy,total:i.total,balance:i.balance,currency:i.currency_code,payment,mode:b.mode,modified:i.last_modified_time}
    // Compare a fresh server-side snapshot with the one reviewed in the UI.
    if(b.action==='preview') return reply({preview,enabled:shop.allow_record})
    if(!shop.allow_record) return reply({error:'Preview only. Payments disabled.'})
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
        const {error}=await db.from('billing_events').insert({id,merchant_bill:merchantBill,order_id:o.id,invoice_id:invoiceId,invoice_number:i.invoice_number,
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
