const DIRECTIONS = new Set(["higher_is_better", "lower_is_better", "contextual", "unknown"]);
const VARIABLE_KINDS = new Set(["stock", "flow", "auxiliary", "state"]);
const LEAD_LAG = new Set(["leading", "lagging", "contextual"]);
const EVIDENCE = new Set(["direct_testimony", "multiple_testimonies", "documentary", "corroborated", "statistical", "derived", "hypothesis", "contradicted"]);
const CONFIDENCE = new Set(["high", "medium", "low"]);
const LOOP_DYNAMICS = new Set(["reinforcing", "balancing", "unknown"]);
const LOOP_VALENCE = new Set(["beneficial", "harmful", "mixed", "unknown"]);
const INTERVENTION_STATUSES = new Set(["proposed", "approved", "in_progress", "blocked", "completed", "cancelled"]);
const CODE = /^[a-z][a-z0-9_.-]{1,63}$/;
const text = (value, field, max = 500) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new TypeError(field + " must be a non-empty string of at most " + max + " characters");
  }
  return value.trim();
};
const list = (value, field, min, max) => {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new TypeError(field + " must contain between " + min + " and " + max + " items");
  }
  return value;
};
const enumValue = (value, values, field) => {
  if (!values.has(value)) throw new TypeError(field + " is not supported");
  return value;
};
const safeCode = (value, field) => {
  if (typeof value !== "string" || !CODE.test(value)) throw new TypeError(field + " is not a valid code");
  return value;
};
const finite = (value, field) => {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError(field + " must be finite");
  return number;
};

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]));
  }
  return value;
}

export function stableStringify(value) {
  return JSON.stringify(stableValue(value));
}

/**
 * Validates a versioned causal model. Loop dynamics and loop valence are separate:
 * reinforcing/balancing describes system behavior, not whether it helps a producer.
 */
export function validateCausalModel(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Causal model must be an object");
  if (input.schemaVersion !== 1) throw new TypeError("Only causal model schemaVersion 1 is supported");
  const problemCode = safeCode(input.problemCode, "problemCode");
  const title = text(input.title, "title", 180);
  const summary = text(input.summary, "summary", 2000);
  const variables = list(input.variables, "variables", 2, 80).map((variable, index) => {
    if (!variable || typeof variable !== "object" || Array.isArray(variable)) throw new TypeError("variables[" + index + "] must be an object");
    return {
      code: safeCode(variable.code, "variables[" + index + "].code"),
      name: text(variable.name, "variable.name", 120),
      kind: enumValue(variable.kind, VARIABLE_KINDS, "variable.kind"),
      unit: text(variable.unit, "variable.unit", 40),
      direction: enumValue(variable.direction, DIRECTIONS, "variable.direction"),
      signal: enumValue(variable.signal, LEAD_LAG, "variable.signal"),
      measurementMethod: text(variable.measurementMethod, "variable.measurementMethod", 500),
      cadence: text(variable.cadence, "variable.cadence", 80)
    };
  });
  const variableCodes = new Set(variables.map(variable => variable.code));
  if (variableCodes.size !== variables.length) throw new TypeError("Variable codes must be unique");

  const causalLinks = list(input.causalLinks, "causalLinks", 1, 160).map((link, index) => {
    if (!link || typeof link !== "object" || Array.isArray(link)) throw new TypeError("causalLinks[" + index + "] must be an object");
    const from = safeCode(link.from, "causalLink.from");
    const to = safeCode(link.to, "causalLink.to");
    if (!variableCodes.has(from) || !variableCodes.has(to)) throw new TypeError("Causal links must reference declared variables");
    return {
      code: safeCode(link.code, "causalLink.code"),
      from,
      to,
      polarity: enumValue(link.polarity, new Set(["positive", "negative", "unknown"]), "causalLink.polarity"),
      delay: text(link.delay, "causalLink.delay", 120),
      evidenceStatus: enumValue(link.evidenceStatus, EVIDENCE, "causalLink.evidenceStatus"),
      confidence: enumValue(link.confidence, CONFIDENCE, "causalLink.confidence"),
      rationale: text(link.rationale, "causalLink.rationale", 1200)
    };
  });
  if (new Set(causalLinks.map(link => link.code)).size !== causalLinks.length) throw new TypeError("Causal link codes must be unique");

  const feedbackLoops = (input.feedbackLoops ?? []).map((loop, index) => {
    if (!loop || typeof loop !== "object" || Array.isArray(loop)) throw new TypeError("feedbackLoops[" + index + "] must be an object");
    const members = list(loop.members, "feedbackLoop.members", 2, 80).map((member, memberIndex) => {
      const code = safeCode(member, "feedbackLoop.members[" + memberIndex + "]");
      if (!variableCodes.has(code)) throw new TypeError("Feedback loop members must reference declared variables");
      return code;
    });
    if (new Set(members).size !== members.length) throw new TypeError("Feedback loop members must be unique");
    return {
      code: safeCode(loop.code, "feedbackLoop.code"),
      members,
      dynamics: enumValue(loop.dynamics, LOOP_DYNAMICS, "feedbackLoop.dynamics"),
      valence: enumValue(loop.valence, LOOP_VALENCE, "feedbackLoop.valence"),
      evidenceStatus: enumValue(loop.evidenceStatus, EVIDENCE, "feedbackLoop.evidenceStatus"),
      confidence: enumValue(loop.confidence, CONFIDENCE, "feedbackLoop.confidence"),
      rationale: text(loop.rationale, "feedbackLoop.rationale", 1200)
    };
  });
  if (feedbackLoops.length > 24 || new Set(feedbackLoops.map(loop => loop.code)).size !== feedbackLoops.length) {
    throw new TypeError("Feedback loops must be unique and contain at most 24 items");
  }

  return {
    schemaVersion: 1,
    problemCode,
    title,
    summary,
    variables,
    causalLinks,
    feedbackLoops
  };
}

/**
 * Measures an observed movement without collapsing it into a global health score.
 * A pre/post change is a signal, not proof that an intervention caused the change.
 */
export function evaluateMetricChange({ baseline, current, desiredDirection, tolerance = 0 }) {
  if (!baseline || !current) return { status: "insufficient_data", delta: null, percentChange: null, unit: null };
  const baselineValue = finite(baseline.value, "baseline.value");
  const currentValue = finite(current.value, "current.value");
  const baselineUnit = text(baseline.unit, "baseline.unit", 40);
  const currentUnit = text(current.unit, "current.unit", 40);
  if (baselineUnit !== currentUnit) throw new TypeError("Baseline and current units must match");
  const allowedTolerance = finite(tolerance, "tolerance");
  if (allowedTolerance < 0) throw new TypeError("tolerance cannot be negative");
  const direction = enumValue(desiredDirection, DIRECTIONS, "desiredDirection");
  const delta = currentValue - baselineValue;
  const percentChange = baselineValue === 0 ? null : (delta / Math.abs(baselineValue)) * 100;
  if (Math.abs(delta) <= allowedTolerance) {
    return { status: "stable", delta, percentChange, unit: baselineUnit, baselineValue, currentValue };
  }
  if (direction === "contextual" || direction === "unknown") {
    return { status: "changed_unclassified", delta, percentChange, unit: baselineUnit, baselineValue, currentValue };
  }
  const improved = direction === "higher_is_better" ? delta > 0 : delta < 0;
  return {
    status: improved ? "improving" : "deteriorating",
    delta,
    percentChange,
    unit: baselineUnit,
    baselineValue,
    currentValue
  };
}

/** Compare an observed movement with an intervention's expected direction. */
export function evaluateInterventionSignal({ expectedDirection, observedChange, tolerance = 0 }) {
  const direction = enumValue(expectedDirection, new Set(["increase", "decrease", "maintain"]), "expectedDirection");
  if (!observedChange || !Number.isFinite(Number(observedChange.delta))) {
    return { signal: "inconclusive", causalAttribution: "not_established" };
  }
  const delta = Number(observedChange.delta);
  const margin = finite(tolerance, "tolerance");
  if (margin < 0) throw new TypeError("tolerance cannot be negative");
  let favorable;
  if (direction === "maintain") favorable = Math.abs(delta) <= margin;
  else if (Math.abs(delta) <= margin) favorable = null;
  else favorable = direction === "increase" ? delta > 0 : delta < 0;
  const signal = favorable === null ? "no_material_change" : favorable ? "favorable_signal" : "adverse_signal";
  return { signal, causalAttribution: "not_established" };
}

export function classifyFeedbackLoop({ dynamics, valence }) {
  return {
    dynamics: enumValue(dynamics, LOOP_DYNAMICS, "dynamics"),
    valence: enumValue(valence, LOOP_VALENCE, "valence")
  };
}

const TRANSITIONS = Object.freeze({
  proposed: new Set(["approved", "blocked", "cancelled"]),
  approved: new Set(["in_progress", "blocked", "cancelled"]),
  in_progress: new Set(["completed", "blocked", "cancelled"]),
  blocked: new Set(["cancelled"]),
  completed: new Set(),
  cancelled: new Set()
});

/** Enforces a small human-governed lifecycle; AI agents cannot approve their own proposal. */
export function validateInterventionTransition({ from, to, proposerId, actorId }) {
  enumValue(from, INTERVENTION_STATUSES, "from");
  enumValue(to, INTERVENTION_STATUSES, "to");
  if (!TRANSITIONS[from]?.has(to)) throw new TypeError("Intervention transition is not allowed");
  if (to === "approved" && (!actorId || actorId === proposerId)) {
    throw new TypeError("A different authorized person must approve the intervention");
  }
  return { from, to, requiresSeparateApproval: to === "approved" };
}

export const PROBLEM_RESOLUTION_ENUMS = Object.freeze({
  directions: [...DIRECTIONS],
  variableKinds: [...VARIABLE_KINDS],
  evidence: [...EVIDENCE],
  confidence: [...CONFIDENCE],
  loopDynamics: [...LOOP_DYNAMICS],
  loopValence: [...LOOP_VALENCE],
  interventionStatuses: [...INTERVENTION_STATUSES]
});
