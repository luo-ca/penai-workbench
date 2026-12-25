import axios, { type InternalAxiosRequestConfig } from "axios";
import { ChangeCancelledError } from "./errors";

export function csrfToken(): string {
  const entry = document.cookie.split("; ").find((item) => item.startsWith("penai_chat_csrf="));
  return entry ? decodeURIComponent(entry.slice("penai_chat_csrf=".length)) : "";
}

export interface ChangeReview {
  target: string;
  confirmation: string;
  changes: Array<{ field: string; before: unknown; after: unknown }>;
}

let reviewer: ((value: ChangeReview) => Promise<boolean>) | undefined;
export function registerChangeReviewer(value: (review: ChangeReview) => Promise<boolean>) {
  reviewer = value;
  return () => {
    if (reviewer === value) reviewer = undefined;
  };
}

interface RetryableAxiosConfig extends InternalAxiosRequestConfig {
  changeReviewAttempts?: number;
}

let lastExpiredDispatchAt = 0;
export function notifyAuthExpired() {
  const now = Date.now();
  if (now - lastExpiredDispatchAt < 1500) return;
  lastExpiredDispatchAt = now;
  window.dispatchEvent(new Event("auth:expired"));
}

const api = axios.create({
  baseURL: "",
  withCredentials: true,
  timeout: 30_000,
});

api.interceptors.request.use((config) => {
  if (!["get", "head", "options"].includes((config.method || "get").toLowerCase())) {
    const token = csrfToken();
    if (token) {
      config.headers.set("X-CSRF-Token", token);
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error?.config as RetryableAxiosConfig | undefined;
    const detail = error?.response?.data?.detail;
    if (detail?.code === "CHANGE_CONFIRMATION_REQUIRED" && reviewer && config && (config.changeReviewAttempts || 0) < 3) {
      if (await reviewer(detail)) {
        config.headers.set("X-Change-Confirmation", detail.confirmation);
        config.changeReviewAttempts = (config.changeReviewAttempts || 0) + 1;
        return api.request(config);
      }
      return Promise.reject(new ChangeCancelledError());
    }
    const url = config?.url || "";
    const isAuthProbe =
      url === "/chat-auth/status" ||
      url === "/chat-auth/connect" ||
      url === "/chat-auth/disconnect" ||
      url === "/api/chat/v1/auth/introspect";
    if (error?.response?.status === 401 && !isAuthProbe) {
      notifyAuthExpired();
    }
    return Promise.reject(error);
  },
);

export default api;
