import {useEffect,useRef,useState} from 'react'

type Result={status:string;bill?:string;paid?:boolean;amount?:number}
export default function BillCheck({reference,balance,review}:{reference:string;balance:number;review:(amount:string,bill:string)=>void}){
  const button=useRef<HTMLButtonElement>(null)
  const [result,set]=useState<Result|null>(null)
  const [missing,setup]=useState(false)
  useEffect(()=>{
    const target=button.current
    if(!target)return
    const update=()=>{
      try{
        const data=JSON.parse(target.dataset.result||'{}')
        if(typeof data.status==='string')set(data)
      }catch{set({status:'Check the portal manually.'})}
    }
    target.addEventListener('od-reviewed',update)
    return ()=>target.removeEventListener('od-reviewed',update)
  },[reference])
  const valid=result?.paid===true && /^\d{8,22}$/.test(result.bill||'') && typeof result.amount==='number' && result.amount>0 && result.amount<=balance
  return <div className="rounded-lg border p-3 space-y-2 text-sm">
    <button className="min-h-[44px] text-indigo-700 font-semibold" ref={button} id="od-status" data-ref={reference}
      onClick={e=>{
        const available=Boolean(e.currentTarget.dataset.scan)
        setup(!available)
        set(available?{status:'Check the matching bill in Charge Anywhere. If needed, tap Scan visible bills. Return here to review.'}:null)
      }}>Check Charge Anywhere status · {reference}</button>
    {missing&&<p>Update your existing helper to version 1.2.0 and reload. <a href="/helper.html" target="_blank" rel="noreferrer" className="underline">Open setup</a></p>}
    {result&&<p role="status">{result.status} {result.bill&&' · Bill '+result.bill} {result.amount&&' · $'+result.amount.toFixed(2)}</p>}
    {result?.paid&&<p>Verify the actual transaction amount in the merchant portal. Check for partial payments, refunds and prior entries. Nothing has been posted.</p>}
    {valid&&<button className="min-h-[44px] text-indigo-700 font-semibold" onClick={()=>{
      review(result!.amount!.toFixed(2),result!.bill!); set(null)
    }}>Use amount for Zoho review</button>}
  </div>
}
