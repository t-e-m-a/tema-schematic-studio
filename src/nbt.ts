import { gzipSync, gunzipSync } from 'fflate'

export type TagType = 1|2|3|4|5|6|7|8|9|10|11|12
export type Tag = { type: TagType; value: any }
export type Compound = Record<string, Tag>
export type RootTag = { name: string; tag: Tag }

class Reader {
  view: DataView; pos = 0
  constructor(readonly bytes: Uint8Array) { this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) }
  need(n: number) { if (this.pos + n > this.bytes.length) throw new Error('NBT 데이터가 중간에서 끝났어. 파일이 손상됐거나 지원하지 않는 형식일 수 있어.') }
  i8() { this.need(1); return this.view.getInt8(this.pos++) }
  u8() { this.need(1); return this.view.getUint8(this.pos++) }
  i16() { this.need(2); const v=this.view.getInt16(this.pos); this.pos+=2; return v }
  i32() { this.need(4); const v=this.view.getInt32(this.pos); this.pos+=4; return v }
  i64() { this.need(8); const v=this.view.getBigInt64(this.pos); this.pos+=8; return v }
  f32() { this.need(4); const v=this.view.getFloat32(this.pos); this.pos+=4; return v }
  f64() { this.need(8); const v=this.view.getFloat64(this.pos); this.pos+=8; return v }
  str() { const n=this.u16(); this.need(n); const end=this.pos+n, units:number[]=[];while(this.pos<end){const a=this.u8();if((a&0x80)===0){units.push(a);continue}if((a&0xe0)===0xc0){if(this.pos>=end)throw new Error('잘못된 NBT modified UTF-8 문자열이야.');const b=this.u8();if((b&0xc0)!==0x80)throw new Error('잘못된 NBT modified UTF-8 문자열이야.');units.push(((a&0x1f)<<6)|(b&0x3f));continue}if((a&0xf0)===0xe0){if(this.pos+1>=end)throw new Error('잘못된 NBT modified UTF-8 문자열이야.');const b=this.u8(),c=this.u8();if((b&0xc0)!==0x80||(c&0xc0)!==0x80)throw new Error('잘못된 NBT modified UTF-8 문자열이야.');units.push(((a&0x0f)<<12)|((b&0x3f)<<6)|(c&0x3f));continue}throw new Error('지원하지 않는 NBT modified UTF-8 문자열이야.')}let out='';for(let i=0;i<units.length;i+=4096)out+=String.fromCharCode(...units.slice(i,i+4096));return out }
  u16() { this.need(2); const v=this.view.getUint16(this.pos); this.pos+=2; return v }
  raw(n:number) { this.need(n); const v=this.bytes.slice(this.pos,this.pos+n); this.pos+=n; return v }
  payload(type: TagType): Tag {
    switch(type) {
      case 1: return {type,value:this.i8()}; case 2: return {type,value:this.i16()}; case 3: return {type,value:this.i32()}; case 4: return {type,value:this.i64()}; case 5: return {type,value:this.f32()}; case 6: return {type,value:this.f64()};
      case 7: { const n=this.i32(); if(n<0||n>100_000_000) throw new Error('NBT byte array 길이가 잘못됐어.'); return {type,value:this.raw(n)} }
      case 8: return {type,value:this.str()};
      case 9: { const child=this.u8() as TagType, n=this.i32(); if(n<0||n>100_000_000) throw new Error('NBT list 길이가 잘못됐어.'); const items=[]; for(let i=0;i<n;i++) items.push(this.payload(child)); return {type,value:{child,items}} }
      case 10: { const value:Compound={}; while(true) { const t=this.u8(); if(t===0) break; const name=this.str(); value[name]=this.payload(t as TagType) } return {type,value} }
      case 11: { const n=this.i32(); if(n<0||n>100_000_000) throw new Error('NBT int array 길이가 잘못됐어.'); const a=new Int32Array(n); for(let i=0;i<n;i++)a[i]=this.i32(); return {type,value:a} }
      case 12: { const n=this.i32(); if(n<0||n>100_000_000) throw new Error('NBT long array 길이가 잘못됐어.'); const a=new BigInt64Array(n); for(let i=0;i<n;i++)a[i]=this.i64(); return {type,value:a} }
      default: throw new Error(`알 수 없는 NBT 태그 종류야: ${type}`)
    }
  }
}
class Writer {
  bytes=new Uint8Array(1024); pos=0; view=new DataView(this.bytes.buffer)
  ensure(n:number){if(this.pos+n<=this.bytes.length)return;let size=this.bytes.length;while(size<this.pos+n)size*=2;const next=new Uint8Array(size);next.set(this.bytes);this.bytes=next;this.view=new DataView(next.buffer)}
  i8(n:number){this.ensure(1);this.view.setInt8(this.pos,n);this.pos++}
  i16(n:number){this.ensure(2);this.view.setInt16(this.pos,n);this.pos+=2}
  i32(n:number){this.ensure(4);this.view.setInt32(this.pos,n);this.pos+=4}
  i64(n:bigint){this.ensure(8);this.view.setBigInt64(this.pos,n);this.pos+=8}
  f32(n:number){this.ensure(4);this.view.setFloat32(this.pos,n);this.pos+=4}
  f64(n:number){this.ensure(8);this.view.setFloat64(this.pos,n);this.pos+=8}
  raw(b:Uint8Array){this.ensure(b.length);this.bytes.set(b,this.pos);this.pos+=b.length}
  str(s:string){const b:number[]=[];for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c>=1&&c<=0x7f)b.push(c);else if(c<=0x7ff)b.push(0xc0|(c>>6),0x80|(c&0x3f));else b.push(0xe0|(c>>12),0x80|((c>>6)&0x3f),0x80|(c&0x3f))}if(b.length>65535)throw new Error('NBT 문자열이 65,535바이트 제한을 넘었어.');this.i16(b.length);this.raw(Uint8Array.from(b))}
  payload(t:Tag){switch(t.type){case 1:this.i8(t.value);break;case 2:this.i16(t.value);break;case 3:this.i32(t.value);break;case 4:this.i64(t.value);break;case 5:this.f32(t.value);break;case 6:this.f64(t.value);break;case 7:this.i32(t.value.length);this.raw(t.value);break;case 8:this.str(t.value);break;case 9:this.i8(t.value.child);this.i32(t.value.items.length);for(const x of t.value.items)this.payload(x);break;case 10:for(const [k,v] of Object.entries(t.value as Compound)){this.i8(v.type);this.str(k);this.payload(v)}this.i8(0);break;case 11:this.i32(t.value.length);for(const x of t.value)this.i32(x);break;case 12:this.i32(t.value.length);for(const x of t.value)this.i64(x);break}}
  finish(){return this.bytes.slice(0,this.pos)}
}
export function parseNbt(input:Uint8Array): {root:RootTag; compressed:boolean} {
  const compressed=input[0]===0x1f&&input[1]===0x8b, bytes=compressed?gunzipSync(input):input, r=new Reader(bytes), type=r.u8()
  if(type!==10) throw new Error('파일의 최상위 NBT 태그가 Compound가 아니야.')
  const name=r.str(), tag=r.payload(10)
  if(r.pos!==bytes.length) throw new Error(`NBT 뒤에 해석되지 않은 데이터가 ${bytes.length-r.pos}바이트 있어.`)
  return {root:{name,tag},compressed}
}
export function writeNbt(root:RootTag,compressed:boolean) {const w=new Writer();w.i8(root.tag.type);w.str(root.name);w.payload(root.tag);const bytes=w.finish();return compressed?gzipSync(bytes,{mtime:0}):bytes}
export function get(comp:Compound,key:string):Tag|undefined{return comp?.[key]}
export function intTag(n:number):Tag{return {type:3,value:n}}
export function longArrayTag(a:BigInt64Array):Tag{return {type:12,value:a}}
