import type { Check, Memory } from "@ai-memory/core";

export type Outcome = "pass" | "fail" | "unknown";
export interface CheckResult {
  outcome: Outcome;
  reason?: string;
}
export interface Ctx {
  root: string;
}
export type Verifier = (check: Check, ctx: Ctx) => Promise<CheckResult>;

export interface VerifyReport {
  memory: Memory;
  next: Memory["meta"]["status"];
  results: Array<{ check: Check; result: CheckResult }>;
  hashChanged: boolean;
}
