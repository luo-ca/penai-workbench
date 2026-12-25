import api from "./client";

export interface HttpTrafficItem {
  id: number;
  task_id: number;
  agent_id?: number | null;
  action_id?: number | null;
  method: string;
  url: string;
  scheme: string;
  host: string;
  port?: number | null;
  path: string;
  status_code?: number | null;
  content_type?: string | null;
  response_size: number;
  elapsed_ms: number;
  is_tls: boolean;
  created_at: string;
}

export interface HttpTrafficListResponse {
  items: HttpTrafficItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface HttpTrafficDetailResponse {
  id: number;
  task_id: number;
  agent_id?: number | null;
  action_id?: number | null;
  asset_id?: number | null;
  credential_id?: number | null;
  method: string;
  url: string;
  scheme: string;
  host: string;
  port?: number | null;
  path: string;
  query_params?: Record<string, any> | null;
  request_headers?: Record<string, any> | null;
  request_body?: string | null;
  content_type?: string | null;
  status_code?: number | null;
  response_headers?: Record<string, any> | null;
  response_body?: string | null;
  response_sha256?: string | null;
  response_size: number;
  elapsed_ms: number;
  traffic_fingerprint?: string | null;
  is_tls: boolean;
  raw_request: string;
  raw_response: string;
  created_at: string;
}

export interface TrafficQueryParams {
  query?: string;
  method?: string;
  status_code?: number;
  status_category?: string;
  path_pattern?: string;
  host?: string;
  scheme?: string;
  credential_id?: number;
  page?: number;
  page_size?: number;
}

export async function fetchTaskTraffic(
  taskId: number,
  params: TrafficQueryParams = {},
  signal?: AbortSignal,
): Promise<HttpTrafficListResponse> {
  const res = await api.get<HttpTrafficListResponse>(`/api/tasks/${taskId}/traffic`, {
    params,
    signal,
  });
  return res.data;
}

export async function fetchTrafficDetail(
  taskId: number,
  trafficId: number,
  signal?: AbortSignal,
): Promise<HttpTrafficDetailResponse> {
  const res = await api.get<HttpTrafficDetailResponse>(
    `/api/tasks/${taskId}/traffic/${trafficId}`,
    { signal },
  );
  return res.data;
}

export interface TcpConnectionItem {
  id: number;
  task_id: number;
  agent_id?: number | null;
  action_id?: number | null;
  route_session_id?: number | null;
  dst_host: string;
  dst_port: number;
  is_tls: boolean;
  bytes_up: number;
  bytes_down: number;
  duration_ms: number;
  close_reason?: string | null;
  started_at: string;
  closed_at?: string | null;
  created_at: string;
}

export interface TcpConnectionListResponse {
  items: TcpConnectionItem[];
  total: number;
  page: number;
  page_size: number;
}

export async function fetchTaskTcpConnections(
  taskId: number,
  params: { query?: string; page?: number; page_size?: number } = {},
  signal?: AbortSignal,
): Promise<TcpConnectionListResponse> {
  const res = await api.get<TcpConnectionListResponse>(`/api/tasks/${taskId}/traffic/tcp`, { params, signal });
  return res.data;
}
