import AppRoutes from './routes'
import Billing from './components/Billing'
import { useState } from 'react'

function Practice(){
  const [balance,set]=useState(1000)
  const [version,reset]=useState(0)
  return <main className="min-h-screen bg-slate-100 p-4 sm:p-10">
    <div className="mx-auto max-w-xl space-y-4">
      <header className="flex items-center justify-between"><strong className="text-xl text-indigo-700">OrderDesk</strong>
        <button className="min-h-[44px] text-indigo-700" onClick={()=>{set(1000);reset(v=>v+1)}}>Reset demo</button></header>
      <div className="rounded-2xl bg-indigo-700 p-5 text-white">
        <div className="text-sm font-semibold">PRACTICE · DEMO-001</div>
        <h1 className="mt-2 text-xl">Sara Lee</h1>
        <p className="mt-4 text-sm">Balance in BSD</p>
        <p className="text-4xl font-bold tabular-nums">${balance.toFixed(2)}</p>
        <div className="my-4 h-2 rounded-full bg-indigo-900"><div className="h-full rounded-full bg-teal-300" style={{width:(1000-balance)/10+'%'}}/></div>
        <p>Invoice $1,000.00 · Paid ${(1000-balance).toFixed(2)}</p>
      </div>
      <p className="text-sm text-slate-700">Sample data only. Nothing is sent or saved. Reload to start over.</p>
      {balance>0 ? <Billing key={version} practice={set} order={{id:'demo',order_no:1001,customer_name:'Sara Lee',title:'Sample shirts',balance,status:'approved'}}/> :
        <p className="rounded-xl bg-teal-100 p-4 text-teal-900">Paid in full in this demo. No real transaction occurred.</p>}
    </div>
  </main>
}
export default function App() {
  if(location.hash==='#billing-practice')return <Practice/>
  return <AppRoutes />
}
