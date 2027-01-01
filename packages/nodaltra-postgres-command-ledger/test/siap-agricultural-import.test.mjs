import test from "node:test";
import assert from "node:assert/strict";
import { mapSiapAgriculturalRow, parseSiapAgriculturalCsv, parseSiapNumber } from "../scripts/import-siap-agricultural-csv.mjs";

const row = {
 "AñoAgricola":"2025",CveEstado:"22",Estado:"Querétaro",CveDDR:"01",DDR:"Querétaro",
 CveCader:"002",Cader:"Querétaro",CveMpio:"014",Municipio:"El Marqués",
 CveCultivo:"001",Cultivo:"Maíz grano",CveVariedad:"005",Variedad:"Blanco",
 CveUnidad:"01",UnidadMedida:"Toneladas",CveCiclo:"2",Ciclo:"Primavera-Verano",
 CveModa:"2",Modalidad:"Temporal",Sembrada:"1200.5",Cosechada:"1100.0",
 Siniestrada:"25.5",Produccion:"5500",Rendimiento:"5",Pmr:"6,500.50",Valor:"35,752.750"
};

test("normaliza unidades, geografía, dimensiones y valor SIAP en miles de MXN", () => {
 const mapped=mapSiapAgriculturalRow(row,{sourceSha256:"a".repeat(64),sourceRow:2});
 assert.equal(mapped.agricultural_year,2025);
 assert.equal(mapped.geography_code,"MX-QRO");
 assert.equal(mapped.municipality_code,"22-014");
 assert.equal(mapped.crop_code,"001");
 assert.equal(mapped.variety_code,"005");
 assert.equal(mapped.production_unit,"Toneladas");
 assert.equal(mapped.sown_area_ha,1200.5);
 assert.equal(mapped.harvested_area_ha,1100);
 assert.equal(mapped.production_volume,5500);
 assert.equal(mapped.average_rural_price_mxn,6500.5);
 assert.equal(mapped.production_value_source_thousand_mxn,35752.75);
 assert.equal(mapped.production_value_mxn,35752750);
 assert.equal(mapped.source_sha256,"a".repeat(64));
 assert.equal(mapped.record_key.length,64);
});

test("acepta cero y conserva unidad sin suponer toneladas para cada cultivo", () => {
 const mapped=mapSiapAgriculturalRow({...row,UnidadMedida:"Miles de litros",Produccion:"0",Cosechada:"0",Rendimiento:"0",Pmr:"0",Valor:"0"});
 assert.equal(mapped.production_unit,"Miles de litros");
 assert.equal(mapped.production_volume,0);
 assert.equal(mapped.price_unit,"MXN/Miles de litros");
});

test("rechaza un año fuera de la cobertura municipal publicada y geografía inválida", () => {
 assert.throws(()=>mapSiapAgriculturalRow({...row,"AñoAgricola":"2002"}),/fuera de cobertura/);
 assert.throws(()=>mapSiapAgriculturalRow({...row,CveEstado:"99"}),/no reconocida/);
 assert.throws(()=>mapSiapAgriculturalRow({...row,CveMpio:"0"}),/fuera de rango/);
});

test("rechaza volúmenes y superficies negativas", () => {
 assert.throws(()=>mapSiapAgriculturalRow({...row,Produccion:"-1"}),/no puede ser negativo/);
 assert.throws(()=>mapSiapAgriculturalRow({...row,Sembrada:"-2"}),/no puede ser negativo/);
});

test("parsea CSV SIAP, reconoce encabezados y detecta duplicados en una misma carga", () => {
 const quote=value=>/[",\\r\\n]/.test(String(value)) ? '"'+String(value).replaceAll('"','""')+'"' : String(value);
 const headers=Object.keys(row).map(quote);
 const values=Object.values(row).map(quote);
 const csv=[headers.join(","),values.join(",")].concat(values.join(",")).join("\\n");
 const parsed=parseSiapAgriculturalCsv(csv,{sourceSha256:"b".repeat(64)});
 assert.equal(parsed.rowsSeen,2);
 assert.equal(parsed.rows.length,2);
 assert.equal(parsed.rejected.length,1);
 assert.match(parsed.rejected[0].reason,/duplicada/);
 assert.deepEqual(parsed.years,[2025]);
});

test("parsea valores de fuente con notación decimal y miles", () => {
 assert.equal(parseSiapNumber("1,234.50"),1234.5);
 assert.equal(parseSiapNumber("1.234,50"),1234.5);
 assert.equal(parseSiapNumber("12,5"),12.5);
 assert.equal(parseSiapNumber(""),null);
});
