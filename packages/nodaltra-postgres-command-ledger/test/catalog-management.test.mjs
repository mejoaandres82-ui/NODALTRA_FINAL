import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogItem,readManagedCatalog,setCatalogSourceMode,updateCatalogItem,CatalogManagementError} from '../src/catalog-management.mjs';

function fakeClient({mode='manual',revision=0,existing=true}={}){
 const state={mode,revision,items:new Map(),queries:[]};
 return {state,async query(sql,args=[]){
  state.queries.push(sql);
  if(sql.includes('SELECT source_mode,revision,updated_at'))return {rows:[{source_mode:state.mode,revision:state.revision,updatedAt:null}]};
  if(sql.includes('SELECT source_mode,revision'))return {rowCount:existing?1:0,rows:existing?[{source_mode:state.mode,revision:state.revision}]:[]};
  if(sql.includes('SELECT item_id AS'))return {rows:[...state.items.values()]};
  if(sql.startsWith('INSERT INTO nodaltra_catalog_items')){
   state.items.set(args[2],{productId:args[2],name:args[3],category:args[4],description:args[5],priceMinor:args[6],currency:args[7],status:args[8],catalogVersion:args[9]});
   return {rowCount:1};
  }
  if(sql.includes('SELECT catalog_version FROM nodaltra_catalog_items')){
   const item=state.items.get(args[2]);
   return {rowCount:item?1:0,rows:item?[{catalog_version:item.catalogVersion}]:[]};
  }
  if(sql.startsWith('UPDATE nodaltra_catalog_items')){
   if(!state.items.has(args[2]))return {rowCount:0,rows:[]};
   const row={productId:args[2],name:args[3],category:args[4],description:args[5],priceMinor:args[6],currency:args[7],status:args[8],catalogVersion:args[9]};
   state.items.set(args[2],row);
   return {rowCount:1,rows:[row]};
  }
  if(sql.includes('UPDATE nodaltra_catalog_control')){state.revision++;return {rowCount:1};}
  if(sql.includes('INSERT INTO nodaltra_catalog_control')){state.mode=args[2];state.revision=args[3];return {rowCount:1};}
  return {rowCount:1,rows:[]};
 }};
}

test('manual catalog creates Agro products with category and description',async()=>{
 const c=fakeClient();
 const r=await createCatalogItem(c,{tenantId:'t',locationId:'l',itemId:'sku-1',input:{name:' Maíz blanco ',category:'Granos',description:'Maíz blanco por tonelada',priceMinor:450000,currency:'MXN'}});
 assert.equal(r.name,'Maíz blanco');
 assert.equal(r.category,'Granos');
 assert.equal(r.description,'Maíz blanco por tonelada');
 assert.equal(r.priceMinor,450000);
 assert.equal(r.status,'active');
 assert.equal('station' in r,false);
});
test('external catalog rejects manual edits',async()=>{
 const c=fakeClient({mode:'external'});
 await assert.rejects(()=>createCatalogItem(c,{tenantId:'t',locationId:'l',itemId:'sku-1',input:{name:'Maíz',priceMinor:4500}}),{code:'CATALOG_SOURCE_EXTERNAL',status:409});
});
test('catalog rejects unsafe prices, categories, descriptions and currencies',async()=>{
 const c=fakeClient();
 await assert.rejects(()=>createCatalogItem(c,{tenantId:'t',locationId:'l',itemId:'sku-1',input:{name:'Producto',priceMinor:1.5}}),{code:'INVALID_PRODUCT_PRICE'});
 await assert.rejects(()=>createCatalogItem(c,{tenantId:'t',locationId:'l',itemId:'sku-1',input:{name:'Producto',priceMinor:100,currency:'EUR'}}),{code:'INVALID_CURRENCY'});
 await assert.rejects(()=>createCatalogItem(c,{tenantId:'t',locationId:'l',itemId:'sku-1',input:{name:'Producto',priceMinor:100,category:'x'.repeat(81)}}),{code:'INVALID_PRODUCT_CATEGORY'});
 await assert.rejects(()=>createCatalogItem(c,{tenantId:'t',locationId:'l',itemId:'sku-1',input:{name:'Producto',priceMinor:100,description:'x'.repeat(1201)}}),{code:'INVALID_PRODUCT_DESCRIPTION'});
});
test('catalog source mode is an explicit scoped transition',async()=>{
 const c=fakeClient();
 const r=await setCatalogSourceMode(c,{tenantId:'t',locationId:'l',sourceMode:'external'});
 assert.equal(r.sourceMode,'external');
});
test('catalog update requires a known product',async()=>{
 const c=fakeClient();
 await assert.rejects(()=>updateCatalogItem(c,{tenantId:'t',locationId:'l',itemId:'missing',input:{name:'Alfalfa',priceMinor:200}}),{code:'PRODUCT_NOT_FOUND',status:404});
});
test('catalog update rejects a stale editor version instead of overwriting newer data',async()=>{
 const c=fakeClient();
 c.state.items.set('sku-1',{productId:'sku-1',name:'Maíz',category:'Granos',description:'Actual',priceMinor:400,currency:'MXN',status:'active',catalogVersion:'manual-000000000004'});
 await assert.rejects(()=>updateCatalogItem(c,{tenantId:'t',locationId:'l',itemId:'sku-1',input:{name:'Maíz',category:'Granos',description:'Cambio',priceMinor:500,currency:'MXN',status:'active',expectedCatalogVersion:'manual-000000000003'}}),{code:'CATALOG_VERSION_CONFLICT',status:409});
});
test('catalog SQL and returned projections do not reference restaurant station metadata',async()=>{
 const c=fakeClient();
 await createCatalogItem(c,{tenantId:'t',locationId:'l',itemId:'sku-2',input:{name:'Alfalfa',category:'Forraje',description:'Paca',priceMinor:1000}});
 const read=await readManagedCatalog(c,{tenantId:'t',locationId:'l'});
 assert.equal(read.items.length,1);
 assert.equal(read.items[0].category,'Forraje');
 assert.equal(c.state.queries.some(sql=>/\bstation\b/i.test(sql)),false);
});
