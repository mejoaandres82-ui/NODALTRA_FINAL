const INTAKE_TRANSITIONS = Object.freeze({
  received: ["reviewed"],
  reviewed: ["contacted"],
  contacted: ["completed"],
  completed: []
});

const SIGNAL_TRANSITIONS = Object.freeze({
  received: ["reviewed"],
  reviewed: ["referred", "closed"],
  referred: ["closed"],
  closed: []
});

/** Returns the only valid next workflow steps for a guided producer request. */
export function nextFieldIntakeStatuses(status) {
  return [...(INTAKE_TRANSITIONS[status] || [])];
}

/** Returns valid next workflow steps for an evidence-based producer report. */
export function nextProducerSignalStatuses(status) {
  return [...(SIGNAL_TRANSITIONS[status] || [])];
}
