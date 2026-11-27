import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync, zipSync } from 'fflate'
import { parseNbt, writeNbt, type Compound, type RootTag, type Tag } from '../nbt'
import { parseSchematic, encodeChanges, setBlock, replaceBlocks, blockCounts, planReplacements, type BlockState } from '../schematic'
import { writeEditedSchematic } from '../fileFormats'
import { loadPackTextures } from '../resourcepack'

function pack(values:number[],bits:number){const out=new BigInt64Array(Math.ceil(values.length*bits/64));for(let i=0;i<values.length;i++){const bit=i*bits,w=Math.floor(bit/64),shift=bit%64,val=BigInt(values[i]);out[w]=BigInt.asIntN(64,BigInt.asUintN(64,out[w])|(val<<BigInt(shift)));if(shift+bits>64)out[w+1]=BigInt.asIntN(64,BigInt.asUintN(64,out[w+1])|(val>>BigInt(64-shift)))}return out}
function fixture():Uint8Array {
  const palette=Array.from({length:17},(_,i)=>({type:10 as const,value:{Name:{type:8 as const,value:`minecraft:${i===0?'air':`test_block_${i}`}`}}}))
  const values=Array.from({length:42},(_,i)=>i%17), region:Compound={Position:{type:10,value:{x:{type:3,value:4},y:{type:3,value:12},z:{type:3,value:-7}}},Size:{type:10,value:{x:{type:3,value:-42},y:{type:3,value:1},z:{type:3,value:1}}},BlockStatePalette:{type:9,value:{child:10,items:palette}},BlockStates:{type:12,value:pack(values,5)},TileEntities:{type:9,value:{child:10,items:[]}},CustomUnknown:{type:8,value:'must survive 🧱'}}
  const metadata:Compound={MinecraftDataVersion:{type:3,value:5000},Author:{type:8,value:'fixture'}}
  const root:RootTag={name:'',tag:{type:10,value:{Metadata:{type:10,value:metadata},Regions:{type:10,value:{NegSize: {type:10,value:region}}},CustomRoot:{type:3,value:98765}}}}
  return gzipSync(writeNbt(root,false))
}

test('compressed Litematic parses multiword palette indices and negative region dimensions',()=>{
  const doc=parseSchematic(fixture(),'fixture.litematic'),region=doc.regions[0]
  assert.equal(doc.compressed,true)
  assert.deepEqual(region.signedSize,[-42,1,1])
  assert.deepEqual(region.size,[42,1,1])
  assert.deepEqual(region.min,[-37,12,-7])
  assert.equal(region.blocks.length,42)
  for(let i=0;i<42;i++)assert.equal(region.palette[region.blocks[i]]?.name,`minecraft:${i%17===0?'air':`test_block_${i%17}`}`)
  assert.equal(region.compound.CustomUnknown?.value,'must survive 🧱')
})

test('edited Litematic writes and reads back while retaining unrelated NBT and metadata',()=>{
  const doc=parseSchematic(fixture(),'fixture.litematic'),region=doc.regions[0], replacement:BlockState={name:'minecraft:emerald_block',properties:{}}
  assert.equal(setBlock(doc,region.name,13,replacement),true)
  encodeChanges(doc)
  const encoded=writeNbt(doc.root,doc.compressed), reread=parseNbt(encoded), copy=parseSchematic(encoded,'roundtrip.litematic')
  assert.equal(copy.regions[0].palette[copy.regions[0].blocks[13]]?.name,'minecraft:emerald_block')
  assert.equal(copy.regions[0].compound.CustomUnknown?.value,'must survive 🧱')
  assert.equal((reread.root.tag.value as Compound).CustomRoot.value,98765)
  assert.equal(blockCounts(copy).total,42)
  assert.equal((copy.metadata.Author?.value),'fixture')
})

test('NBT scalar types and long arrays survive compressed round trip',()=>{
  const source=fixture(),parsed=parseNbt(source),out=writeNbt(parsed.root,parsed.compressed),again=parseNbt(out)
  const regions=(again.root.tag.value as Compound).Regions.value as Compound
  const region=regions.NegSize.value as Compound
  assert.equal(region.BlockStates.type,12)
  assert.equal((region.BlockStates.value as BigInt64Array).length,4)
  assert.equal((region.CustomUnknown as Tag).type,8)
})

test('simultaneous block replacement updates material counts without changing volume',()=>{
  const doc=parseSchematic(fixture(),'fixture.litematic'),before=blockCounts(doc)
  assert.equal(replaceBlocks(doc,['minecraft:test_block_1','minecraft:test_block_2'],{name:'minecraft:stone',properties:{}},'NegSize',12,12),6)
  const after=blockCounts(doc)
  assert.equal(after.total,before.total)
  assert.equal(after.map.get('minecraft:stone|{}')?.count,6)
  assert.equal(after.solid,before.solid)
})

test('resource pack variant resolves a block texture using block properties',()=>{
  const encoder=new TextEncoder(),png=Uint8Array.from([137,80,78,71,13,10,26,10,0]),archive=zipSync({
    'assets/minecraft/blockstates/test_block.json':encoder.encode(JSON.stringify({variants:{'facing=north':{model:'minecraft:block/test_block_north'},'facing=south':{model:'minecraft:block/test_block_south'}}})),
    'assets/minecraft/models/block/test_block_north.json':encoder.encode(JSON.stringify({textures:{all:'minecraft:block/test_texture'},elements:[{from:[0,0,0],to:[16,16,16],faces:{east:{texture:'#all'},west:{texture:'#all'},up:{texture:'#all'},down:{texture:'#all'},south:{texture:'#all'},north:{texture:'#all'}}}]})),
    'assets/minecraft/models/block/test_block_south.json':encoder.encode(JSON.stringify({textures:{all:'minecraft:block/wrong_texture'}})),
    'assets/minecraft/textures/block/test_texture.png':png,
    'assets/minecraft/textures/block/wrong_texture.png':Uint8Array.from([1,2,3]),
  }),state:BlockState={name:'minecraft:test_block',properties:{facing:'north'}},result=loadPackTextures(archive.buffer as ArrayBuffer,[state])
  assert.equal(result.stateTextures['minecraft:test_block|{"facing":"north"}'],'assets/minecraft/textures/block/test_texture.png')
  assert.equal(result.stateModels['minecraft:test_block|{"facing":"north"}'].elements.length,1)
  assert.equal(result.stateModels['minecraft:test_block|{"facing":"north"}'].elements[0].faces.east?.texture,'assets/minecraft/textures/block/test_texture.png')
  assert.equal(result.textures.length,1)
  assert.deepEqual([...new Uint8Array(result.textures[0].buffer)],[...png])
})


test('replacement preview uses simultaneous source state and applies region and layer filters',()=>{
  const doc=parseSchematic(fixture(),'fixture.litematic'),region=doc.regions[0],before=Array.from(region.blocks);
  const plan=planReplacements(doc,[{from:'test_block_1',to:'minecraft:test_block_2'},{from:'test_block_2',to:'minecraft:emerald_block'}],{regionName:'NegSize',layer:-19,axis:'X',layerMode:'below',sourceProperties:'',targetProperties:'',stateMode:'default'});
  assert.equal(plan.count,3);
  assert.equal(region.blocks[1],before[1]);
  assert.equal(plan.entries.find(x=>x.index===1)?.after,2);
  assert.equal(plan.entries.find(x=>x.index===2)?.after,17);
  assert.deepEqual(plan.regions,{NegSize:3});
});


test('Sponge .schem imports, edits and writes a readable native Sponge file',()=>{
 const root:RootTag={name:'',tag:{type:10,value:{Version:{type:3,value:2},DataVersion:{type:3,value:5000},Width:{type:2,value:3},Height:{type:2,value:1},Length:{type:2,value:1},Offset:{type:11,value:Int32Array.from([-2,4,7])},Palette:{type:10,value:{'minecraft:air':{type:3,value:0},'minecraft:stone':{type:3,value:1}}},BlockData:{type:7,value:Uint8Array.from([0,1,0])},Metadata:{type:10,value:{Author:{type:8,value:'fixture'}}},Custom:{type:8,value:'keep'}}}};
 const bytes=gzipSync(writeNbt(root,false)),doc=parseSchematic(bytes,'tiny.schem');assert.equal(doc.sourceFormat,'schem');assert.deepEqual(doc.regions[0].size,[3,1,1]);assert.deepEqual(doc.regions[0].min,[-2,4,7]);
 setBlock(doc,'Imported',0,{name:'minecraft:gold_block',properties:{}});encodeChanges(doc);const saved=writeEditedSchematic(doc);assert.match(saved.fileName,/\.schem$/);const again=parseSchematic(saved.bytes,saved.fileName);assert.equal(again.regions[0].palette[again.regions[0].blocks[0]].name,'minecraft:gold_block');assert.equal((again.sourceRoot!.tag.value as Compound).Custom.value,'keep');
});

test('Java Structure .nbt imports sparse block entries and roundtrips edits',()=>{
 const air={type:10 as const,value:{Name:{type:8 as const,value:'minecraft:air'}}},stone={type:10 as const,value:{Name:{type:8 as const,value:'minecraft:stone'}}};
 const root:RootTag={name:'',tag:{type:10,value:{DataVersion:{type:3,value:5000},size:{type:11,value:Int32Array.from([2,1,1])},palette:{type:9,value:{child:10,items:[air,stone]}},blocks:{type:9,value:{child:10,items:[{type:10,value:{state:{type:3,value:1},pos:{type:11,value:Int32Array.from([1,0,0])}}}]}},entities:{type:9,value:{child:10,items:[]}},Custom:{type:8,value:'keep'}}}};
 const bytes=gzipSync(writeNbt(root,false)),doc=parseSchematic(bytes,'tiny.nbt');assert.equal(doc.sourceFormat,'structure');assert.equal(doc.regions[0].palette[doc.regions[0].blocks[0]].name,'minecraft:air');setBlock(doc,'Imported',0,{name:'minecraft:glass',properties:{}});const saved=writeEditedSchematic(doc),again=parseSchematic(saved.bytes,saved.fileName);assert.equal(again.regions[0].palette[again.regions[0].blocks[0]].name,'minecraft:glass');assert.equal((again.sourceRoot!.tag.value as Compound).Custom.value,'keep');
});


test('Sponge v3 nested schema and legacy numeric schematic can be identified',()=>{
 const schem:RootTag={name:'',tag:{type:10,value:{Schematic:{type:10,value:{Version:{type:3,value:3},DataVersion:{type:3,value:5000},Width:{type:2,value:1},Height:{type:2,value:1},Length:{type:2,value:2},Offset:{type:11,value:Int32Array.from([0,0,0])},Blocks:{type:10,value:{Palette:{type:10,value:{'minecraft:air':{type:3,value:0},'minecraft:stone':{type:3,value:1}}},Data:{type:7,value:Uint8Array.from([1,0])}}}}}}}};
 const parsed=parseSchematic(gzipSync(writeNbt(schem,false)),'nested.schem');assert.equal(parsed.sourceFormat,'schem');assert.equal(parsed.regions[0].palette[parsed.regions[0].blocks[0]].name,'minecraft:stone');const written=writeEditedSchematic(parsed),again=parseSchematic(written.bytes,written.fileName);assert.equal(again.sourceFormat,'schem');
 const legacy:RootTag={name:'',tag:{type:10,value:{Width:{type:2,value:3},Height:{type:2,value:1},Length:{type:2,value:1},Blocks:{type:7,value:Uint8Array.from([1,35,1])},Data:{type:7,value:Uint8Array.from([0,14,3])},AddBlocks:{type:7,value:Uint8Array.from([0,16])}}}};const old=parseSchematic(gzipSync(writeNbt(legacy,false)),'old.schematic');assert.equal(old.sourceFormat,'schematic');assert.equal(old.regions[0].palette[old.regions[0].blocks[0]].name,'minecraft:stone');assert.equal(old.regions[0].palette[old.regions[0].blocks[1]].name,'minecraft:red_wool');const savedLegacy=writeEditedSchematic(old),legacyReopened=parseSchematic(savedLegacy.bytes,savedLegacy.fileName);assert.equal(legacyReopened.sourceFormat,'schematic');assert.equal(legacyReopened.regions[0].palette[legacyReopened.regions[0].blocks[1]].name,'minecraft:red_wool');assert.equal(legacyReopened.sourceRoot!.tag.value.Blocks.value[2],1);assert.deepEqual([...legacyReopened.sourceRoot!.tag.value.AddBlocks.value],[0,16]);
});


test('resource pack multipart applies every matching model and preserves rotations and face UV data',()=>{
 const encoder=new TextEncoder(),model=(texture:string)=>JSON.stringify({textures:{all:texture},elements:[{from:[0,0,0],to:[8,16,16],faces:{east:{texture:'#all',uv:[1,2,12,14],rotation:90}}}]}),archive=zipSync({
  'assets/minecraft/blockstates/connected.json':encoder.encode(JSON.stringify({multipart:[{when:{north:'true'},apply:{model:'minecraft:block/part_a'}},{when:{south:'true'},apply:{model:'minecraft:block/part_b',y:90}}]})),
  'assets/minecraft/models/block/part_a.json':encoder.encode(model('minecraft:block/a')),
  'assets/minecraft/models/block/part_b.json':encoder.encode(model('minecraft:block/b')),
  'assets/minecraft/textures/block/a.png':Uint8Array.from([1,2,3]),'assets/minecraft/textures/block/b.png':Uint8Array.from([4,5,6])
 }),state:BlockState={name:'minecraft:connected',properties:{north:'true',south:'true'}},result=loadPackTextures(archive.buffer as ArrayBuffer,[state]),shape=result.stateModels['minecraft:connected|{"north":"true","south":"true"}'];
 assert.equal(shape.elements.length,2);assert.deepEqual(shape.elements[1].blockRotation,[0,90,0]);assert.deepEqual(shape.elements[0].faces.east?.uv,[1,2,12,14]);assert.equal(shape.elements[0].faces.east?.rotation,90);
});
