export const scopes='ZohoInvoice.invoices.READ,ZohoInvoice.contacts.READ,ZohoInvoice.customerpayments.CREATE,ZohoInvoice.invoices.CREATE'
const encoder=new TextEncoder()
async function key(client,org){
  const material=await crypto.subtle.importKey('raw',encoder.encode(client.client_secret),'HKDF',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:encoder.encode(client.client_id),info:encoder.encode('OrderDesk:Zoho:'+org)},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function seal(client,org,value){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(client,org),encoder.encode(value))
  return btoa(String.fromCharCode(...iv,...new Uint8Array(encrypted)))
}
export async function unseal(client,org,value){
  const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0))
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},await key(client,org),bytes.slice(12)))
}
let cache
export async function issue(client,shop,code,send=fetch){
  const org=shop.org_id
  if(!code && cache?.org===org && cache.until>Date.now()) return {access_token:cache.token}
  const grant=code?{grant_type:'authorization_code',code}:shop.encrypted_refresh?
    {grant_type:'refresh_token',refresh_token:await unseal(client,org,shop.encrypted_refresh)}:
    {grant_type:'client_credentials',scope:scopes,soid:'ZohoInvoice.'+org}
  const res=await send('https://accounts.zoho.com/oauth/v2/token',{
    method:'POST',body:new URLSearchParams({...client,...grant}),redirect:'error',signal:AbortSignal.timeout(10000)})
  const data=await res.json()
  if(!res.ok || !data.access_token || (code&&!data.refresh_token))return null
  if(!code)cache={org,token:data.access_token,until:Date.now()+1000*Math.max(0,Math.min(3000,Number(data.expires_in||0)-90))}
  else cache=undefined
  return data
}
