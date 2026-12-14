export async function photo(file:File){
  if(!file.type.startsWith('image/')||file.size>16000000)throw Error('Choose a photo under 16 MB.')
  const bitmap=await createImageBitmap(file)
  const scale=Math.min(1,1960/Math.max(bitmap.width,bitmap.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(bitmap.width*scale)
  canvas.height=Math.round(bitmap.height*scale)
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Unable to prepare photo.')
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg',0.84).split(',')[1]
}
export async function transcribe(file:File):Promise<string>{
  if(file.size>8000000)throw Error('Use a voice note under 8 MB.')
  const decoder=new AudioContext()
  let sound:AudioBuffer
  try{ sound=await decoder.decodeAudioData(await file.arrayBuffer()) }
  finally{await decoder.close()}
  if(sound.duration>120)throw Error('Use a voice note up to two minutes long.')
  const offline=new OfflineAudioContext(1,Math.ceil(sound.duration*16000),16000)
  const src=offline.createBufferSource()
  src.buffer=sound;src.connect(offline.destination);src.start()
  const samples=(await offline.startRendering()).getChannelData(0).slice()
  return new Promise((resolve,reject)=>{
    const frame=document.createElement('iframe')
    frame.hidden=true
    frame.sandbox.add('allow-scripts')
    function cleanup(){clearTimeout(timer);window.removeEventListener('message',receive);frame.remove()}
    function fail(){cleanup();reject(Error('Speech model unavailable. Paste a transcript or use keyboard dictation.'))}
    const timer=setTimeout(fail,180000)
    function receive(e:MessageEvent){
      if(e.source!==frame.contentWindow||e.origin!=='null')return
      if(typeof e.data?.words!=='string'||!e.data.words.trim())return fail()
      cleanup();resolve(e.data.words.trim())
    }
    window.addEventListener('message',receive)
    frame.onload=()=>frame.contentWindow?.postMessage(samples,'*',[samples.buffer])
    frame.src='/voice.html'
    document.body.append(frame)
  })
}
