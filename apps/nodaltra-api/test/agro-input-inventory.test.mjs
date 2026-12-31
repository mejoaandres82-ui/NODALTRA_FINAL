import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAgroInputItem, calculateAgroInputIssueValue, calculateAgroInputReceiptValue, issueAgroInput, changeAgroInputLotStatus } from "../src/agro-input-inventory.mjs";

const base={
 itemCode:"FEED-ALFALFA-001",
 name:"Alfalfa en pacas",
 description:"Forraje seco para bovino",
 inputCategory:"feed",
 domain:"livestock",
 baseUnit:"kg",
 issuePolicy:"fefo",
 requiresSupplierBatch:true,
 expiryRequired:true,
 storageClass:"dry"
};

test("normalizes a lot-tracked livestock input without inventing missing product data",()=>{
 const result=normalizeAgroInputItem(base);
 assert.equal(result.itemCode,"FEED-ALFALFA-001");
 assert.equal(result.inputCategory,"feed");
 assert.equal(result.domain,"livestock");
 assert.equal(result.baseUnit,"kg");
 assert.equal(result.issuePolicy,"fefo");
 assert.equal(result.expiryRequired,true);
 assert.equal(result.activeIngredient,null);
 assert.equal(result.withdrawalDays,null);
});

test("rejects crop-only input categories in livestock domain",()=>{
 assert.throws(()=>normalizeAgroInputItem({...base,inputCategory:"fertilizer"}),{code:"INPUT_ITEM_DOMAIN_MISMATCH"});
});

test("expiry control requires a supplier batch identifier",()=>{
 assert.throws(()=>normalizeAgroInputItem({...base,requiresSupplierBatch:false}),{code:"EXPIRY_REQUIRES_SUPPLIER_BATCH"});
});

test("does not silently convert or accept unsupported physical units",()=>{
 assert.throws(()=>normalizeAgroInputItem({...base,baseUnit:"animal_day"}),{code:"INVALID_INPUT_CLASSIFICATION"});
});

test("rejects unknown and potentially untrusted input attributes",()=>{
 assert.throws(()=>normalizeAgroInputItem({...base,unvalidatedSenasicaStatus:"approved"}),{code:"UNKNOWN_INPUT_ITEM_FIELD"});
});

test("validates withdrawal interval as a bounded integer",()=>{
 assert.throws(()=>normalizeAgroInputItem({...base,withdrawalDays:2.5}),{code:"INVALID_WITHDRAWAL_DAYS"});
 assert.equal(normalizeAgroInputItem({...base,withdrawalDays:21}).withdrawalDays,21);
});

test("rejects an invalid category-to-domain combination for agricultural inputs",()=>{
 assert.throws(()=>normalizeAgroInputItem({...base,inputCategory:"crop_protection",domain:"livestock"}),{code:"INPUT_ITEM_DOMAIN_MISMATCH"});
});


test("receipt and consumption value arithmetic uses exact quantities and integer minor units",()=>{
 assert.equal(calculateAgroInputReceiptValue("2","50000"),"100000");
 assert.equal(calculateAgroInputReceiptValue("1.25","50000"),"62500");
 assert.equal(calculateAgroInputIssueValue("50","100000","10"),"20000");
 assert.equal(calculateAgroInputIssueValue("50","100000","50"),"100000");
 assert.equal(calculateAgroInputIssueValue("3","1000","1"),"333");
});

test("input issue value rejects negative, zero or over-balance quantities",()=>{
 assert.throws(()=>calculateAgroInputIssueValue("0","1000","1"),{code:"INVALID_STOCK_VALUE"});
 assert.throws(()=>calculateAgroInputIssueValue("5","1000","6"),{code:"INVALID_STOCK_VALUE"});
});


test("input consumption and status events reject future timestamps before touching the database",async()=>{
 const client={async query(){throw new Error("database must not be reached for invalid time");}};
 const common={tenantId:"tenant-a",locationId:"location-a",userId:"user-a"};
 await assert.rejects(()=>issueAgroInput(client,{
  ...common,inputItemId:"55000000-0000-4000-8000-000000000001",
  input:{quantity:"1",targetType:"herd_batch",targetId:"66000000-0000-4000-8000-000000000001",idempotencyKey:"future:issue:key:001",occurredAt:"2099-01-01T00:00:00.000Z"}
 }),{code:"FUTURE_OCCURRED_AT"});
 await assert.rejects(()=>changeAgroInputLotStatus(client,{
  ...common,inputLotId:"55000000-0000-4000-8000-000000000001",
  input:{status:"available",reason:"future state",idempotencyKey:"future:status:key:001",occurredAt:"2099-01-01T00:00:00.000Z"}
 }),{code:"FUTURE_OCCURRED_AT"});
});
