import { prisma } from "@/lib/db/client";

export type FlowMetrics = {
  sends: number;
  uniqueContacts: number;
  emails: number;
  phones: number;
  clicks: number;
  /** Per step: messages sent and button taps. */
  byNode: Record<string, { sent: number; clicked: number; failed: number }>;
};

const EMPTY: FlowMetrics = { sends: 0, uniqueContacts: 0, emails: 0, phones: 0, clicks: 0, byNode: {} };

/** The Key metrics numbers for each flow id. */
export async function getFlowMetrics(flowIds: string[]): Promise<Record<string, FlowMetrics>> {
  const result: Record<string, FlowMetrics> = {};
  for (const id of flowIds) result[id] = { ...EMPTY, byNode: {} };
  if (flowIds.length === 0) return result;

  const [events, contacts] = await Promise.all([
    prisma.flowEvent.groupBy({
      by: ["flowId", "nodeId", "type"],
      where: { flowId: { in: flowIds }, type: { in: ["SENT", "CLICKED", "FAILED", "EMAIL", "PHONE"] } },
      _count: { _all: true },
    }),
    prisma.flowRun.groupBy({
      by: ["flowId", "contactId"],
      where: { flowId: { in: flowIds } },
    }),
  ]);

  for (const row of events) {
    const m = result[row.flowId];
    if (!m) continue;
    const n = row._count._all;
    if (row.type === "SENT") m.sends += n;
    if (row.type === "CLICKED") m.clicks += n;
    if (row.type === "EMAIL") m.emails += n;
    if (row.type === "PHONE") m.phones += n;
    if (row.nodeId && (row.type === "SENT" || row.type === "CLICKED" || row.type === "FAILED")) {
      const node = (m.byNode[row.nodeId] ??= { sent: 0, clicked: 0, failed: 0 });
      if (row.type === "SENT") node.sent += n;
      if (row.type === "CLICKED") node.clicked += n;
      if (row.type === "FAILED") node.failed += n;
    }
  }
  for (const row of contacts) {
    const m = result[row.flowId];
    if (m) m.uniqueContacts += 1;
  }
  return result;
}
