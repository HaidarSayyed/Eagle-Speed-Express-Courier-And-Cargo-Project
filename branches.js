export const branches = ["Mumbai", "Delhi", "Bangalore"];
export const branchLabel = (x) => x.branch || "Unassigned";
export const scopeLabel = (x) =>
  [x.location, x.department].filter(Boolean).join(" · ");
