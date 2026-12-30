// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadSource} from '../aliased.mjs';
import {installCanvas} from '../archive/canvas.mjs';
installCanvas();
const {normalizeRegions,areaMask,clipFor,applyMask,measureArea,exportAreas,importAreas,encodeIndexed,
  Template,encodeArchive,decodeArchive,templateFingerprint}=await loadSource(`
export * from '@/utils/areaGeometry.js';export * from '@/utils/workArea.js';export * from '@/utils/areaExchange.js';
export * from '@/utils/indexedTile.js';export * from '@/models/Template.js';export * from '@/utils/templateArchive.js';
export * from '@/utils/templateSync.js';`);
const a={x:0,y:0,width:4,height:3,name:'A',assignee:'blue'},b={x:2,y:1,width:3,height:2,name:'B'};
const cut={x:1,y:1,width:2,height:1,exclude:true};
const template=new Template({imageWidth:5,imageHeight:3,coords:[17,40,998,999],displayName:'Private',id:'x',pixelCount:15});
const rows=[cut,a,b,{...a,selected:false,name:'private'}];
const geometry=normalizeRegions(template,rows);
async function data(t,different=false){
 const tiles=new Map();
 for(const r of Template.regions(t.coords,5,3)){
  const indices=new Uint8Array(r.width*r.height);
  if(!r.x&&!r.y&&different)indices[0]=1;
  tiles.set(r.key,await encodeIndexed({width:r.width,height:r.height,indices,data:Uint8Array.of(0,0,0,255,255,255,255,255)}));
 }
 return tiles;
}
test('area union subtracts exclusions last across seams, including on 3× PNGs', async()=>{
 const mask=areaMask(clipFor(geometry,0,0,5,3),5,3);
 assert.deepEqual([...mask],[1,1,1,1,0,1,0,0,1,1,1,1,1,1,1]);
 const pixels=new ImageData(15,9);pixels.data.fill(255);
 applyMask(pixels,mask,3);
 assert.equal(pixels.data.filter(Boolean).length,12*9*4);
 const map=await data(template);
 const area=await measureArea(template,geometry,k=>map.get(k));
 assert.deepEqual(area.colorPalette,{'0,0,0':12});
 const file=await encodeArchive([{...template,workArea:area}],{getTemplateTileKeys:()=>[...map.keys()],loadTile:(_,k)=>map.get(k)});
 const [restored]=await decodeArchive(file);
 assert.deepEqual(restored.template.workArea,area);
 const r=Object.values(file.templates)[0],id=await templateFingerprint(r);
 r.workArea.regions[1].assignee='new';
 assert.notEqual(await templateFingerprint(r),id);
 r.workArea.regions[1].x=2;
 await assert.rejects(decodeArchive(file),/work area/);
});
test('polygon centre rule and validation keep malformed or empty masks out',()=>{
 const region=normalizeRegions(template,[{...a,points:[[0,0],[4,0],[0,3]]}]);
 assert.deepEqual([...areaMask(clipFor(region,0,0,4,3),4,3)],[1,1,1,0,1,1,0,0,1,0,0,0]);
 for(const bad of [[],[cut],[{...a,points:[[3,0],[0,3],[0,0]]}],[{...a,name:7}],[{...a,width:0}]])assert.throws(()=>normalizeRegions(template,bad));
});
test('assignment file exposes only selected geometry and works across different tile splits',async()=>{
 const map=await data(template);
 const f=await exportAreas(template,rows,k=>map.get(k));
 assert.doesNotMatch(JSON.stringify(f),/private|coords|tiles|thumbnail/i);
 const moved={...template,coords:[5,6,1,1]},other=await data(moved);
 assert.equal((await importAreas(moved,f,k=>other.get(k))).length,3);
 const changed=await data(template,true);
 await assert.rejects(importAreas(template,f,k=>changed.get(k)),/different image/);
});
