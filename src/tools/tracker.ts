import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { appendRow, readRows, updateCell } from "../clients/sheets.js";
import { config } from "../config.js";

function ok(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function daysBetween(from: Date, to: Date): number {
  const ms = to.getTime() - from.getTime();
  return Math.round(ms / 86_400_000);
}

const SERVICE_TYPES = [
  "Harness inspection",
  "Pallet racking inspection",
  "PAT testing",
  "Fire extinguisher service",
  "Audiometric testing",
  "Ladder inspection",
] as const;

export function registerTrackerTools(server: McpServer): void {
  server.tool(
    "tracker_log_training",
    "Log a booked or delivered training course. Closes the training-invoice gap — every booking goes into the tracker so Laura can invoice.",
    {
      customer: z.string(),
      course: z.string(),
      scheduledDate: z.string().describe("ISO date the course is scheduled for"),
      attendees: z.number().int().min(1),
      agreedPrice: z.number().describe("Agreed price ex-VAT in EUR"),
      bookedBy: z.string().default("Michael"),
      notes: z.string().optional(),
    },
    async ({ customer, course, scheduledDate, attendees, agreedPrice, bookedBy, notes }) => {
      const row = [
        new Date().toISOString(),
        customer,
        course,
        scheduledDate,
        attendees,
        agreedPrice,
        bookedBy,
        "Not Invoiced",
        notes ?? "",
      ];
      await appendRow(config.sheets.trainingTab, row);
      return ok({
        logged: true,
        customer,
        course,
        scheduledDate,
        status: "Not Invoiced",
      });
    },
  );

  server.tool(
    "tracker_list_training",
    "List training entries from the tracker. Filter by invoice status to surface unbilled courses.",
    {
      status: z.enum(["all", "Not Invoiced", "Invoiced", "Paid"]).default("all"),
    },
    async ({ status }) => {
      const rows = await readRows(config.sheets.trainingTab);
      const [header, ...data] = rows;
      const items = data.map((r, idx) => ({
        rowIndex: idx + 2,
        loggedAt: r[0],
        customer: r[1],
        course: r[2],
        scheduledDate: r[3],
        attendees: r[4],
        agreedPrice: r[5],
        bookedBy: r[6],
        status: r[7],
        notes: r[8],
      }));
      const filtered = status === "all" ? items : items.filter((i) => i.status === status);
      return ok({ header, count: filtered.length, items: filtered });
    },
  );

  server.tool(
    "tracker_mark_training_invoiced",
    "Mark a training row as Invoiced or Paid. rowIndex is the spreadsheet row number returned by tracker_list_training.",
    {
      rowIndex: z.number().int().min(2),
      status: z.enum(["Invoiced", "Paid"]),
    },
    async ({ rowIndex, status }) => {
      await updateCell(config.sheets.trainingTab, rowIndex, "H", status);
      return ok({ updated: true, rowIndex, status });
    },
  );

  server.tool(
    "tracker_log_service_renewal",
    "Log a service delivered for a customer so its renewal date can be tracked.",
    {
      customer: z.string(),
      serviceType: z.enum(SERVICE_TYPES),
      serviceDate: z.string().describe("ISO date the service was completed"),
      renewalDate: z.string().describe("ISO date the next service is due"),
      contactEmail: z.string().email().optional(),
      notes: z.string().optional(),
    },
    async ({ customer, serviceType, serviceDate, renewalDate, contactEmail, notes }) => {
      const row = [
        new Date().toISOString(),
        customer,
        serviceType,
        serviceDate,
        renewalDate,
        contactEmail ?? "",
        "Active",
        notes ?? "",
      ];
      await appendRow(config.sheets.renewalsTab, row);
      return ok({ logged: true, customer, serviceType, renewalDate });
    },
  );

  server.tool(
    "tracker_upcoming_renewals",
    "List service renewals due within the next N days. Default 30 days. Use to drive renewal reminder emails — direct revenue protection.",
    {
      windowDays: z.number().int().min(1).max(365).default(30),
    },
    async ({ windowDays }) => {
      const rows = await readRows(config.sheets.renewalsTab);
      const [, ...data] = rows;
      const now = new Date();
      const items = data
        .map((r, idx) => ({
          rowIndex: idx + 2,
          customer: r[1],
          serviceType: r[2],
          serviceDate: r[3],
          renewalDate: r[4],
          contactEmail: r[5],
          status: r[6],
          notes: r[7],
        }))
        .filter((i) => i.status === "Active" && i.renewalDate)
        .map((i) => ({
          ...i,
          daysUntilRenewal: daysBetween(now, new Date(i.renewalDate)),
        }))
        .filter((i) => i.daysUntilRenewal <= windowDays && i.daysUntilRenewal >= 0)
        .sort((a, b) => a.daysUntilRenewal - b.daysUntilRenewal);
      return ok({ count: items.length, items });
    },
  );

  server.tool(
    "tracker_overdue_renewals",
    "List service renewals whose due date has already passed. These are the highest-priority chase targets.",
    {},
    async () => {
      const rows = await readRows(config.sheets.renewalsTab);
      const [, ...data] = rows;
      const now = new Date();
      const items = data
        .map((r, idx) => ({
          rowIndex: idx + 2,
          customer: r[1],
          serviceType: r[2],
          renewalDate: r[4],
          contactEmail: r[5],
          status: r[6],
        }))
        .filter((i) => i.status === "Active" && i.renewalDate)
        .map((i) => ({
          ...i,
          daysOverdue: daysBetween(new Date(i.renewalDate), now),
        }))
        .filter((i) => i.daysOverdue > 0)
        .sort((a, b) => b.daysOverdue - a.daysOverdue);
      return ok({ count: items.length, items });
    },
  );

  server.tool(
    "tracker_close_renewal",
    "Mark a renewal row as Closed once a new service has been booked or the customer has lapsed. rowIndex from tracker_upcoming_renewals or tracker_overdue_renewals.",
    {
      rowIndex: z.number().int().min(2),
      status: z.enum(["Closed", "Lapsed"]),
    },
    async ({ rowIndex, status }) => {
      await updateCell(config.sheets.renewalsTab, rowIndex, "G", status);
      return ok({ updated: true, rowIndex, status });
    },
  );
}
