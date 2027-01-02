/**
 * Initial, deliberately narrow public-directory capture scope for the Querétaro pilot.
 * Municipality 22014 is Querétaro; locality 0001 is Santiago de Querétaro.
 * The scope can be replaced by INEGI_DENUE_CAPTURE_SCOPE_JSON after an operator review.
 */
import { SCIAN_AGRO_ACTIVITY_CODES } from "./inegi-scian-agro-catalog.mjs";

export const DENUE_DEFAULT_CAPTURE_SCOPES = Object.freeze(
  [...SCIAN_AGRO_ACTIVITY_CODES].map(activityCode => Object.freeze({
    stateCode: "22",
    municipalityCode: "014",
    municipalityGeoCode: "22014",
    municipalityName: "Querétaro",
    activityCode
  }))
);
