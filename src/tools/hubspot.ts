import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { hubspotClient } from "../clients/hubspot.js";

function ok(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

export function registerHubspotTools(server: McpServer): void {
  server.tool(
    "hubspot_search_contacts",
    "Search HubSpot contacts by email, name, or company. Returns id, email, firstname, lastname, company, lifecyclestage.",
    {
      query: z.string().describe("Text to match against email/name/company"),
      limit: z.number().int().min(1).max(100).default(20),
    },
    async ({ query, limit }) => {
      const client = hubspotClient();
      const res = await client.post("/crm/v3/objects/contacts/search", {
        query,
        limit,
        properties: ["email", "firstname", "lastname", "company", "lifecyclestage", "phone"],
      });
      return ok(res.data.results);
    },
  );

  server.tool(
    "hubspot_get_contact",
    "Get a single HubSpot contact by id with full standard properties.",
    { contactId: z.string() },
    async ({ contactId }) => {
      const client = hubspotClient();
      const res = await client.get(`/crm/v3/objects/contacts/${contactId}`, {
        params: {
          properties:
            "email,firstname,lastname,company,phone,lifecyclestage,hs_lead_status,industry",
        },
      });
      return ok(res.data);
    },
  );

  server.tool(
    "hubspot_create_contact",
    "Create a new HubSpot contact. Email is required.",
    {
      email: z.string().email(),
      firstname: z.string().optional(),
      lastname: z.string().optional(),
      company: z.string().optional(),
      phone: z.string().optional(),
      sector: z
        .enum(["Construction", "Manufacturing", "Warehousing", "Healthcare", "Other"])
        .optional()
        .describe("Maps to industry property"),
    },
    async (input) => {
      const properties: Record<string, string> = { email: input.email };
      if (input.firstname) properties.firstname = input.firstname;
      if (input.lastname) properties.lastname = input.lastname;
      if (input.company) properties.company = input.company;
      if (input.phone) properties.phone = input.phone;
      if (input.sector) properties.industry = input.sector;
      const client = hubspotClient();
      const res = await client.post("/crm/v3/objects/contacts", { properties });
      return ok(res.data);
    },
  );

  server.tool(
    "hubspot_update_contact",
    "Update properties on an existing HubSpot contact.",
    {
      contactId: z.string(),
      properties: z
        .record(z.string())
        .describe("Map of HubSpot property name to new string value"),
    },
    async ({ contactId, properties }) => {
      const client = hubspotClient();
      const res = await client.patch(`/crm/v3/objects/contacts/${contactId}`, {
        properties,
      });
      return ok(res.data);
    },
  );

  server.tool(
    "hubspot_create_deal",
    "Create a deal in HubSpot, optionally linked to a contact.",
    {
      dealname: z.string(),
      amount: z.number().optional(),
      pipeline: z.string().default("default"),
      dealstage: z.string().describe("Pipeline stage id, e.g. appointmentscheduled"),
      closedate: z.string().optional().describe("ISO date for expected close"),
      contactId: z.string().optional(),
    },
    async ({ dealname, amount, pipeline, dealstage, closedate, contactId }) => {
      const properties: Record<string, string> = { dealname, pipeline, dealstage };
      if (amount !== undefined) properties.amount = String(amount);
      if (closedate) properties.closedate = closedate;
      const body: Record<string, unknown> = { properties };
      if (contactId) {
        body.associations = [
          {
            to: { id: contactId },
            types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 3 }],
          },
        ];
      }
      const client = hubspotClient();
      const res = await client.post("/crm/v3/objects/deals", body);
      return ok(res.data);
    },
  );

  server.tool(
    "hubspot_list_deals",
    "List recent HubSpot deals, optionally filtered by stage.",
    {
      stage: z.string().optional(),
      limit: z.number().int().min(1).max(100).default(20),
    },
    async ({ stage, limit }) => {
      const client = hubspotClient();
      if (stage) {
        const res = await client.post("/crm/v3/objects/deals/search", {
          filterGroups: [
            { filters: [{ propertyName: "dealstage", operator: "EQ", value: stage }] },
          ],
          limit,
          properties: ["dealname", "amount", "dealstage", "pipeline", "closedate"],
          sorts: [{ propertyName: "createdate", direction: "DESCENDING" }],
        });
        return ok(res.data.results);
      }
      const res = await client.get("/crm/v3/objects/deals", {
        params: {
          limit,
          properties: "dealname,amount,dealstage,pipeline,closedate",
        },
      });
      return ok(res.data.results);
    },
  );

  server.tool(
    "hubspot_create_note",
    "Attach a note to a HubSpot contact or deal.",
    {
      body: z.string(),
      contactId: z.string().optional(),
      dealId: z.string().optional(),
    },
    async ({ body, contactId, dealId }) => {
      if (!contactId && !dealId) {
        throw new Error("Provide contactId or dealId to attach the note to");
      }
      const associations: unknown[] = [];
      if (contactId) {
        associations.push({
          to: { id: contactId },
          types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 202 }],
        });
      }
      if (dealId) {
        associations.push({
          to: { id: dealId },
          types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 214 }],
        });
      }
      const client = hubspotClient();
      const res = await client.post("/crm/v3/objects/notes", {
        properties: {
          hs_note_body: body,
          hs_timestamp: String(Date.now()),
        },
        associations,
      });
      return ok(res.data);
    },
  );

  server.tool(
    "hubspot_create_task",
    "Create a follow-up task in HubSpot, optionally associated with a contact.",
    {
      subject: z.string(),
      body: z.string().optional(),
      dueDate: z.string().describe("ISO date or datetime when the task is due"),
      contactId: z.string().optional(),
      ownerId: z.string().optional().describe("HubSpot user id to assign the task to"),
    },
    async ({ subject, body, dueDate, contactId, ownerId }) => {
      const properties: Record<string, string> = {
        hs_task_subject: subject,
        hs_task_status: "NOT_STARTED",
        hs_task_priority: "MEDIUM",
        hs_timestamp: String(new Date(dueDate).getTime()),
      };
      if (body) properties.hs_task_body = body;
      if (ownerId) properties.hubspot_owner_id = ownerId;
      const payload: Record<string, unknown> = { properties };
      if (contactId) {
        payload.associations = [
          {
            to: { id: contactId },
            types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 204 }],
          },
        ];
      }
      const client = hubspotClient();
      const res = await client.post("/crm/v3/objects/tasks", payload);
      return ok(res.data);
    },
  );
}
