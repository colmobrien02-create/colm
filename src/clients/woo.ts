import axios, { AxiosInstance } from "axios";
import { config, requireWoo } from "../config.js";

let cached: AxiosInstance | null = null;

export function wooClient(): AxiosInstance {
  if (cached) return cached;
  requireWoo();
  cached = axios.create({
    baseURL: `${config.woo.url.replace(/\/$/, "")}/wp-json/wc/v3`,
    auth: { username: config.woo.key, password: config.woo.secret },
    timeout: 30000,
  });
  return cached;
}
