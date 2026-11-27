import { loadPackTextures } from './resourcepack'
import type { BlockState } from './schematic'

const scope=self as unknown as {onmessage:((event:MessageEvent<{buffer:ArrayBuffer;states:BlockState[]}>)=>void)|null;postMessage:(message:unknown,transfer?:Transferable[])=>void}
scope.onmessage=(event)=>{try{const result=loadPackTextures(event.data.buffer,event.data.states);scope.postMessage({type:'result',result},result.textures.map(x=>x.buffer))}catch(error){scope.postMessage({type:'error',message:error instanceof Error?error.message:'리소스팩 ZIP을 읽지 못했어.'})}}
