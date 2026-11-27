import { parseSchematic } from './schematic'

const scope=self as unknown as {onmessage:((event:MessageEvent<{buffer:ArrayBuffer;fileName:string}>)=>void)|null;postMessage:(message:unknown,transfer?:Transferable[])=>void}
scope.onmessage=(event:MessageEvent<{buffer:ArrayBuffer;fileName:string}>)=>{
  const {buffer,fileName}=event.data
  try{
    scope.postMessage({type:'progress',message:'압축 해제 및 NBT 분석…'})
    const schematic=parseSchematic(new Uint8Array(buffer),fileName)
    scope.postMessage({type:'progress',message:'Region 팔레트와 블록 상태 복원…'})
    scope.postMessage({type:'result',schematic},[schematic.originalBytes.buffer as ArrayBuffer])
  }catch(error){scope.postMessage({type:'error',message:error instanceof Error?error.message:'Litematic 파일 분석에 실패했어.'})}
}
