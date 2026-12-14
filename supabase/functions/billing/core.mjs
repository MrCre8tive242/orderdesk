export function cents(value) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(String(value))) throw Error('Invalid amount')
  return Math.round(Number(value)*100)
}
export function plan(o,i,amount,mode,currency) {
  if (!o.customer_name || o.status === 'cancelled' ||
      !['sent','overdue','partially_paid','viewed','unpaid'].includes(i.status) ||
      i.currency_code !== currency || cents(o.price)!==cents(i.total) ||
      cents(o.balance)!==cents(i.balance)) throw Error('Reconcile invoice and order first')
  const n = amount==='full' ? cents(i.balance) : cents(amount)
  if (n<=0 || n>cents(i.balance)) throw Error('Check amount against invoice balance')
  const payment_mode = new Map([['wire','banktransfer'],['cash','cash'],['check','check'],['charge_anywhere','creditcard'],['other','others']]).get(mode)
  if (!payment_mode) throw Error('Select payment method')
  return {customer_id:String(i.customer_id),payment_mode,amount:n/100,
    invoices:[{invoice_id:String(i.invoice_id),amount_applied:n/100}]}
}

export async function settle(io,payment) {
  // Only the winner of the durable database reservation reaches Zoho.
  await io.reserve()
  const id=await io.post(payment)
  if (!id) throw Error('Verify Zoho before retrying')
  await io.saveId(id)
  const updated=await io.reload()
  if (cents(updated.balance)!==io.before-cents(payment.amount)) throw Error('Reconciliation required')
  await io.mirror(id)
  try {
    await io.notify(updated)
    await io.markSent()
    return {recorded:true, emailed:true}
  } catch {
    return {recorded:true, emailed:false}
  }
}

// Never select the first fuzzy contact or guess between duplicate names.
export function exactContact(list,name){
  const norm=v=>String(v||'').trim().replace(/\s+/g,' ').toLowerCase()
  if(!norm(name)||list.page_context?.has_more_page)return null
  const matches=(list.contacts||[]).filter(c=>norm(c.contact_name)===norm(name)&&c.status!=='inactive')
  return matches.length===1?matches[0]:null
}
