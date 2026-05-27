import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wooClient } from "../clients/woo.js";

function ok(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

export function registerWooTools(server: McpServer): void {
  server.tool(
    "woo_list_products",
    "List products from the WooCommerce store. Supports text search and category filter.",
    {
      search: z.string().optional(),
      category: z.string().optional().describe("Category slug or id"),
      perPage: z.number().int().min(1).max(100).default(20),
      page: z.number().int().min(1).default(1),
    },
    async ({ search, category, perPage, page }) => {
      const client = wooClient();
      const params: Record<string, string | number> = { per_page: perPage, page };
      if (search) params.search = search;
      if (category) params.category = category;
      const res = await client.get("/products", { params });
      const trimmed = (res.data as Array<Record<string, unknown>>).map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        price: p.price,
        stock_status: p.stock_status,
        stock_quantity: p.stock_quantity,
        categories: p.categories,
        permalink: p.permalink,
      }));
      return ok(trimmed);
    },
  );

  server.tool(
    "woo_get_product",
    "Get full detail on a single WooCommerce product by id.",
    { productId: z.number().int() },
    async ({ productId }) => {
      const client = wooClient();
      const res = await client.get(`/products/${productId}`);
      return ok(res.data);
    },
  );

  server.tool(
    "woo_low_stock_products",
    "List products at or below a stock threshold. Use to drive reorder decisions.",
    {
      threshold: z.number().int().min(0).default(5),
      perPage: z.number().int().min(1).max(100).default(100),
    },
    async ({ threshold, perPage }) => {
      const client = wooClient();
      const res = await client.get("/products", {
        params: { per_page: perPage, stock_status: "instock" },
      });
      const low = (res.data as Array<Record<string, unknown>>)
        .filter((p) => {
          const q = p.stock_quantity;
          return typeof q === "number" && q <= threshold;
        })
        .map((p) => ({
          id: p.id,
          name: p.name,
          sku: p.sku,
          stock_quantity: p.stock_quantity,
          price: p.price,
        }));
      return ok(low);
    },
  );

  server.tool(
    "woo_list_orders",
    "List recent WooCommerce orders, optionally filtered by status.",
    {
      status: z
        .enum([
          "any",
          "pending",
          "processing",
          "on-hold",
          "completed",
          "cancelled",
          "refunded",
          "failed",
        ])
        .default("any"),
      perPage: z.number().int().min(1).max(100).default(20),
      page: z.number().int().min(1).default(1),
      after: z.string().optional().describe("ISO date, only orders created after this date"),
    },
    async ({ status, perPage, page, after }) => {
      const client = wooClient();
      const params: Record<string, string | number> = { per_page: perPage, page, status };
      if (after) params.after = after;
      const res = await client.get("/orders", { params });
      const trimmed = (res.data as Array<Record<string, unknown>>).map((o) => ({
        id: o.id,
        number: o.number,
        status: o.status,
        total: o.total,
        currency: o.currency,
        date_created: o.date_created,
        billing: (o.billing as Record<string, unknown>)?.email,
        customer_id: o.customer_id,
      }));
      return ok(trimmed);
    },
  );

  server.tool(
    "woo_get_order",
    "Get full detail on a single WooCommerce order by id, including line items.",
    { orderId: z.number().int() },
    async ({ orderId }) => {
      const client = wooClient();
      const res = await client.get(`/orders/${orderId}`);
      return ok(res.data);
    },
  );

  server.tool(
    "woo_revenue_summary",
    "Sum order totals for the given date range. Useful for revenue snapshots.",
    {
      after: z.string().describe("ISO date — start of range, inclusive"),
      before: z.string().optional().describe("ISO date — end of range, inclusive"),
      status: z
        .enum(["completed", "processing", "any"])
        .default("completed")
        .describe("Which order statuses count as revenue"),
    },
    async ({ after, before, status }) => {
      const client = wooClient();
      const params: Record<string, string | number> = {
        per_page: 100,
        after,
        status,
      };
      if (before) params.before = before;
      let page = 1;
      let total = 0;
      let count = 0;
      while (true) {
        const res = await client.get("/orders", { params: { ...params, page } });
        const orders = res.data as Array<Record<string, unknown>>;
        if (orders.length === 0) break;
        for (const o of orders) {
          const t = parseFloat(String(o.total ?? "0"));
          if (!Number.isNaN(t)) total += t;
          count += 1;
        }
        if (orders.length < 100) break;
        page += 1;
      }
      return ok({ orderCount: count, totalRevenue: total.toFixed(2), currency: "EUR" });
    },
  );
}
