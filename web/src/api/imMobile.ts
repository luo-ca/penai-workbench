import api from "./client";
import { notificationsApi, type PendingCounts } from "./notifications";
import type { WorkRequest } from "./chat";
export type { PendingCounts };
export interface MobileRequest extends WorkRequest {
  version: string;
}
export interface Identity {
  id: number;
  bot_type: string;
  conversation_id: number | null;
  valid: boolean;
}
export interface ProjectDecision {
  approve: boolean;
  version: string;
  reason: string;
  approved_targets?: string[];
  business_owner?: string;
  starts_at?: string | null;
  ends_at?: string | null;
}
export const imMobileApi = {
  requests: async (offset = 0, options?: { signal?: AbortSignal }) =>
    (await api.get<MobileRequest[]>("/api/im/requests", { params: { offset }, signal: options?.signal }))
      .data,
  request: async (id: number, options?: { signal?: AbortSignal }) =>
    (await api.get<MobileRequest>(`/api/im/requests/${id}`, { signal: options?.signal })).data,
  decide: async (id: number, value: ProjectDecision) =>
    (await api.post<MobileRequest>(`/api/im/requests/${id}/decision`, value))
      .data,
  pendingCounts: notificationsApi.pendingCounts,
  identities: async (options?: { signal?: AbortSignal }) =>
    (await api.get<Identity[]>("/api/im/identities", { signal: options?.signal })).data,
  claim: async (token: string) =>
    api.post("/api/im/identities/claim", { token }),
  unbind: async (id: number) => api.delete(`/api/im/identities/${id}`),
};
