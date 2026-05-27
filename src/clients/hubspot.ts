import axios, { AxiosInstance } from "axios";
import { config, requireHubspot } from "../config.js";

let cached: AxiosInstance | null = null;

export function hubspotClient(): AxiosInstance {
  if (cached) return cached;
  requireHubspot();
  cached = axios.create({
    baseURL: "https://api.hubapi.com",
    headers: {
      Authorization: `Bearer ${config.hubspot.token}`,
      "Content-Type": "application/json",
    },
    timeout: 30000,
  });
  return cached;
}
