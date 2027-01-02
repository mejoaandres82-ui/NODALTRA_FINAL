/**
 * Curated NODALTRA business-network activity classes.
 * Classification source: SCIAN México 2023 (INEGI).
 * These classes describe establishment activity, never buying intent.
 */
export const SCIAN_AGRO_CATALOG_VERSION = "SCIAN-MX-2023";

export const SCIAN_AGRO_ACTIVITY_CATALOG = Object.freeze([
  Object.freeze({ code: "431121", name: "Comercio al por mayor de carnes rojas", networkRole: "livestock_distribution_channel", category: "livestock" }),
  Object.freeze({ code: "431122", name: "Comercio al por mayor de carne de aves", networkRole: "livestock_distribution_channel", category: "livestock" }),
  Object.freeze({ code: "431123", name: "Comercio al por mayor de pescados y mariscos", networkRole: "aquaculture_distribution_channel", category: "aquaculture" }),
  Object.freeze({ code: "431130", name: "Comercio al por mayor de frutas y verduras frescas", networkRole: "crop_distribution_channel", category: "crop" }),
  Object.freeze({ code: "431140", name: "Comercio al por mayor de huevo", networkRole: "livestock_distribution_channel", category: "eggs" }),
  Object.freeze({ code: "431150", name: "Comercio al por mayor de semillas y granos alimenticios, especias y chiles secos", networkRole: "crop_distribution_channel", category: "crop" }),
  Object.freeze({ code: "431160", name: "Comercio al por mayor de leche y otros productos lácteos", networkRole: "dairy_distribution_channel", category: "dairy" }),
  Object.freeze({ code: "434111", name: "Comercio al por mayor de fertilizantes, plaguicidas y semillas para siembra", networkRole: "agricultural_input_supplier", category: "crop_inputs" }),
  Object.freeze({ code: "434112", name: "Comercio al por mayor de medicamentos veterinarios y alimentos para animales, excepto mascotas", networkRole: "livestock_input_supplier", category: "livestock_inputs" })
]);

export const SCIAN_AGRO_ACTIVITY_CODES = new Set(
  SCIAN_AGRO_ACTIVITY_CATALOG.map(item => item.code)
);

export function getScianAgroActivity(code) {
  return SCIAN_AGRO_ACTIVITY_CATALOG.find(item => item.code === code) ?? null;
}
