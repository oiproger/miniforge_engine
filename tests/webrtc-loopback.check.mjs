import { createRequire } from 'node:module'
const { RTCPeerConnection } = createRequire(import.meta.url)('werift')
import {NetManager} from '../packages/runtime/src/net.ts'
import {createRelayServer} from '../server/relay-server.mjs'
import assert from 'node:assert/strict'
globalThis.window=globalThis
globalThis.RTCPeerConnection=class extends RTCPeerConnection {
  constructor(config){super({...config,iceUseIpv6:false,iceInterfaceAddresses:{udp4:'127.0.0.1'},iceAdditionalHostAddresses:['127.0.0.1']})}
}
const relay=createRelayServer({token:''})
await new Promise(r=>relay.listen(0,'127.0.0.1',r))
const a=new NetManager(),b=new NetManager()
a.peerId='alpha';b.peerId='beta'
const opts={mode:'p2p-webrtc',room:'loopback',url:'ws://127.0.0.1:'+relay.address().port}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
try{
 assert.ok(await a.connect(opts)); assert.ok(await b.connect(opts))
 for(let i=0;i<200 && a.rtcPeers.get('beta')?.dc?.readyState!=='open';i++) await sleep(100)
 for (const n of [a,b])console.log(n.lastError,[...n.rtcPeers.values()].map(({pc,dc})=>[pc.signalingState,pc.iceConnectionState,dc?.readyState]))
 assert.equal(a.rtcPeers.get('beta').dc.readyState,'open')
 const got=[]; b.onRpc('example',(v,from)=>got.push([v,from]))
 const send=a.ws.send.bind(a.ws)
 a.ws.send=msg=>{if(JSON.parse(msg).type!=='rpc')send(msg)}
 a.rpc('example',42,'beta')
 for(let i=0;i<20&&!got.length;i++)await sleep(100)
 assert.deepEqual(got,[[42,'alpha']])
 console.log('Direct WebRTC loopback OK',got)
}finally{a.disconnect();b.disconnect();relay.close()}
