import {test} from 'node:test'
import assert from 'node:assert/strict'
import {seal,unseal,issue} from './auth.mjs'
const c={client_id:'sample',client_secret:'test only'}
test('encrypted storage round trip and isolation',async()=>{
 const v=await seal(c,'1','example')
 assert.equal(await unseal(c,'1',v),'example')
 await assert.rejects(unseal(c,'2',v))
})
test('two credentials and authorization-code fallback',async()=>{
 const seen=[]
 const send=async(url,init)=>{
  assert.equal(url,'https://accounts.zoho.com/oauth/v2/token')
  seen.push(init.body.get('grant_type'))
  return Response.json({access_token:'mock',refresh_token:'example'})
 }
 const shop={org_id:'1'}
 await issue(c,shop,'',send)
 await issue(c,shop,'example',send)
 await issue(c,{...shop,encrypted_refresh:await seal(c,'1','example')},'',send)
 assert.deepEqual(seen,['client_credentials','authorization_code','refresh_token'])
})
test('no credentials returned on rejection',async()=>{
 assert.equal(await issue(c,{org_id:'2'},'',async()=>Response.json({error:'invalid_client'})),null)
})
