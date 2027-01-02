import test from "node:test";
import assert from "node:assert/strict";
import { scoreAgroOffer } from "../src/agro-network.mjs";

test("scores product, destination, price, quantity and delivery transparently",()=>{
 const result=scoreAgroOffer(
  {product_category:"crop",product_code:"tomato",product_name:"Tomate saladette",quantity_unit:"kg",currency:"MXN",quantity_requested:"100",quantity_committed:"0",quantity_fulfilled:"0",destination_state_code:"MX-QRO",destination_municipality_code:"22-014",target_price_minor:1200,delivery_from:"2026-12-22",delivery_until:"2026-12-30"},
  {product_category:"crop",product_code:"tomato",product_name:"Tomate",quantity_unit:"kg",currency:"MXN",quantity_available:"250",minimum_quantity:"20",price_minor:1000,state_code:"MX-QRO",municipality_code:"22-014",delivery_from:"2026-12-23"}
 );
 assert.equal(result.score,100);
 assert.deepEqual(result.breakdown,{product:35,region:20,price:15,quantity:10,delivery:10,quality:0});
});
test("rejects mismatched product, unit or currency",()=>{
 const result=scoreAgroOffer(
  {product_category:"crop",product_code:"maize",product_name:"Maíz",quantity_unit:"kg",currency:"MXN",quantity_requested:"10",destination_state_code:"MX-QRO"},
  {product_category:"livestock",product_code:"cattle",product_name:"Bovino",quantity_unit:"ton",currency:"USD",quantity_available:"100",minimum_quantity:"1",price_minor:100,state_code:"MX-QRO"}
 );
 assert.equal(result.eligible,false);
 assert.equal(result.score,0);
});
