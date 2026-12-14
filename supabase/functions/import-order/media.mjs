export function input(text,images){
  if(typeof text!=='string'||text.length>5000)throw Error('Use up to 5,000 characters.')
  if(!Array.isArray(images)||images.length>5)throw Error('Use up to five screenshots.')
  if(!text.trim()&&!images.length)throw Error('Choose a screenshot or add a message.')
  let total=0
  const blocks=images.map(data=>{
    if(typeof data!=='string'||(total+=data.length)>5500000||!data.startsWith('/9j/')||!/^[a-zA-Z0-9+/]+={0,2}$/.test(data))throw Error('Use fewer or smaller screenshots.')
    return {type:'image',source:{type:'base64',media_type:'image/jpeg',data}}
  })
  return [...blocks,{type:'text',text:'Customer messages and notes: '+text}]
}
