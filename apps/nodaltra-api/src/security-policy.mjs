/** Pure authorization predicates shared by API and unit tests. */
export function isDistinctPurchaseOrderApprover(createdBy, approverId) {
  return typeof createdBy === "string" &&
    typeof approverId === "string" &&
    createdBy.length > 0 &&
    approverId.length > 0 &&
    createdBy !== approverId;
}
