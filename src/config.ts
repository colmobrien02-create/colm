import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

function loadDotEnv(): void {
  const path = resolve(process.cwd(), ".env");
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv();

export const config = {
  hubspot: {
    token: process.env.HUBSPOT_ACCESS_TOKEN ?? "",
  },
  woo: {
    url: process.env.WOO_URL ?? "",
    key: process.env.WOO_KEY ?? "",
    secret: process.env.WOO_SECRET ?? "",
  },
  sheets: {
    spreadsheetId: process.env.GOOGLE_SHEETS_ID ?? "",
    serviceAccountFile:
      process.env.GOOGLE_SERVICE_ACCOUNT_FILE ?? "./google-service-account.json",
    trainingTab: process.env.TRAINING_SHEET_TAB ?? "Training",
    renewalsTab: process.env.RENEWALS_SHEET_TAB ?? "Renewals",
  },
};

export function requireHubspot(): void {
  if (!config.hubspot.token) {
    throw new Error("HUBSPOT_ACCESS_TOKEN is not set in environment");
  }
}

export function requireWoo(): void {
  if (!config.woo.url || !config.woo.key || !config.woo.secret) {
    throw new Error("WOO_URL, WOO_KEY and WOO_SECRET must be set in environment");
  }
}

export function requireSheets(): void {
  if (!config.sheets.spreadsheetId) {
    throw new Error("GOOGLE_SHEETS_ID is not set in environment");
  }
}
