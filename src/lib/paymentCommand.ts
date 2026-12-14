// Grammar deliberately narrow. A command only fills fields for review.
export function interpret(raw:string, customer:string) {
  const normalize=(s:string)=>s.trim().replace(/\s+/g,' ').toLowerCase()
  const text=normalize(raw).replace(/[.!]$/,'')
  const who=normalize(customer)
  if(!who)return null
  if([who+' finish pay', who+' finished paying',who+' paid in full',who+' paid the balance'].includes(text))
    return {link:false,amount:'full'}
  const m=text.match(/^(record|send|request) (?:a )?(?:payment link for )?\$?([0-9]+(?:\.\d{1,2})?)(?: dollars?)?(?: payment)? (?:from|to) (.+)$/)
  if(!m || m[3]!==who || Number(m[2])<=0)return null
  const link=m[1]!=='record'
  if(link?(!text.includes(' to ')||!text.includes('payment link for ')):(!text.includes(' from ')||text.includes('payment link')))return null
  return {link,amount:m[2]}
}
