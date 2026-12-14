import {photo,transcribe} from '../lib/intake'
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import type { OrderDraft } from '../lib/types'

const btn = 'min-h-[44px] px-4 rounded-lg font-medium disabled:opacity-50'

export default function PasteOrderDialog({ onDraft }: { onDraft: (d: OrderDraft) => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [images,setImages]=useState<string[]>([])
  const [note,report]=useState('')
  const [err, setErr] = useState('')

  async function parse(t: string) {
    setErr('')
    setBusy(true)
    report('Reading order…')
    const { data, error } = await supabase.functions.invoke(images.length?'import-order':'parse-order', { body: { text: t,images } })
    report('')
    setBusy(false)
    if (error) {
      // supabase-js hides the function's reply behind a generic message; read the real one
      let msg = error.message || 'Parse failed'
      const res = (error as { context?: Response }).context
      if (res && typeof res.json === 'function') {
        try {
          const body = await res.json()
          msg = `${body?.error ?? msg} (HTTP ${res.status})`
        } catch {
          msg = `${msg} (HTTP ${res.status})`
        }
      }
      return setErr(msg)
    }
    if (data?.error) return setErr(data.error)
    report('Draft ready below. Check quantities, total and date before saving. No payment recorded.')
    onDraft(data as OrderDraft)
  }

  // one tap: read the copied WhatsApp message and parse it straight away
  async function pasteAndFill() {
    try {
      const t = (await navigator.clipboard.readText()).slice(0, 5000)
      if (!t.trim()) return setErr('Clipboard is empty. Copy the message in WhatsApp first.')
      setText(t)
      parse(t)
    } catch {
      setErr('Could not read the clipboard. Long-press the box below and tap Paste.')
    }
  }

  return (
    <div className="bg-white rounded-xl shadow p-4 space-y-2">
      <h2 className="font-semibold">Import a WhatsApp order</h2>
      <p className="text-sm text-slate-600">Use one conversation per draft. Add screenshots in order, a voice note, or text. Review before saving.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="rounded-lg bg-indigo-50 p-3 text-center text-indigo-800 cursor-pointer">Add photos
          <input className="sr-only" type="file" multiple accept="image/*" disabled={busy} onChange={async e=>{
            const files=Array.from(e.target.files||[]);e.target.value=''
            if(images.length+files.length>5)return setErr('Choose up to five photos.')
            setBusy(true);setErr('');report('Preparing photos…')
            try{
              const next=images.slice()
              for(const f of files)next.push(await photo(f))
              if(next.join('').length>5500000)throw Error('Photos too large. Try fewer images.')
              setImages(next)
            }catch(x){setErr(x instanceof Error?x.message:'Unable to load photos.')}
            finally{setBusy(false);report('')}
          }}/>
        </label>
        <label className="rounded-lg bg-indigo-50 p-3 text-center text-indigo-800 cursor-pointer">Voice note
          <input type="file" className="sr-only" accept="audio/*,.opus,.ogg,.m4a" disabled={busy} onChange={async e=>{
            const file=e.target.files?.[0];e.target.value='';if(!file)return
            setBusy(true);setErr('');report('Loading speech model and transcribing locally…')
            try{
              const words=await transcribe(file)
              const combined=[text,words].filter(Boolean).join('\n')
              if(combined.length>5000)throw Error('Transcript too long. Shorten the note.')
              setText(combined);report('Review the transcript below, then fill the draft.')
            }catch(x){report('');setErr(x instanceof Error?x.message:'Unsupported audio. Paste the transcript.')}
            finally{setBusy(false)}
          }}/>
        </label>
      </div>
      <p className="text-xs text-slate-500">Voice notes up to 2 minutes use a large speech model download. Use Wi-Fi. Filling a draft sends the text and selected photos to Claude. Crop out sensitive details.</p>
      <div className="flex gap-2 flex-wrap">{images.map((img,i)=><button key={i} disabled={busy} onClick={()=>setImages(images.filter((_,j)=>j!==i))}><img className="h-20 w-14 object-cover rounded" alt={'Photo '+(i+1)} src={'data:image/jpeg;base64,'+img}/><span className="text-xs">Remove {i+1}</span></button>)}</div>
      <p role="status" className="text-sm text-indigo-800">{note}</p>
      <button onClick={pasteAndFill} hidden={!!text || !!images.length} disabled={busy} className={`${btn} w-full bg-indigo-600 text-white`}>
        {busy ? 'Reading…' : 'Paste & fill from clipboard'}
      </button>
      <textarea
        className="w-full border rounded-lg p-3" disabled={busy} rows={4} maxLength={5000} value={text}
        onChange={(e) => setText(e.target.value)} placeholder="…or paste / type the message here"
      />
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <button onClick={() => parse(text)} disabled={busy || (!text.trim() && !images.length)} className={`${btn} bg-slate-100`}>
        Fill order draft
      </button>
    </div>
  )
}

