import { google, sheets_v4 } from "googleapis";
import { config, requireSheets } from "../config.js";

let cached: sheets_v4.Sheets | null = null;

export async function sheetsClient(): Promise<sheets_v4.Sheets> {
  if (cached) return cached;
  requireSheets();
  const auth = new google.auth.GoogleAuth({
    keyFile: config.sheets.serviceAccountFile,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  cached = google.sheets({ version: "v4", auth });
  return cached;
}

export async function appendRow(tab: string, row: (string | number)[]): Promise<void> {
  const sheets = await sheetsClient();
  await sheets.spreadsheets.values.append({
    spreadsheetId: config.sheets.spreadsheetId,
    range: `${tab}!A:Z`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [row] },
  });
}

export async function readRows(tab: string): Promise<string[][]> {
  const sheets = await sheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: config.sheets.spreadsheetId,
    range: `${tab}!A:Z`,
  });
  return (res.data.values ?? []) as string[][];
}

export async function updateCell(
  tab: string,
  rowIndex: number,
  columnLetter: string,
  value: string | number,
): Promise<void> {
  const sheets = await sheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: config.sheets.spreadsheetId,
    range: `${tab}!${columnLetter}${rowIndex}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[value]] },
  });
}
