import type {
  AssetGraphData,
  AssetGraphNode,
  GraphNodeId,
  GraphRelationEdge as AssetRelationEdge,
  GraphTunnel,
} from "../../api/types";
import {
  TUNNEL_PALETTE,
  edgeLabel,
  extractSubnetInfo,
  getTunnelInfo,
  resolveEdgeMeta,
  type EdgeTunnelInfo,
  type HumanRelationMeta,
  type TunnelStyle,
} from "../assetGraphMeta";

export const NODE_W = 252;
export const GAP_X_H = 148;
export const GAP_Y_H = 56;
export const GAP_Y_V = 132;
export const GAP_X_V = 44;
export const NODE_SERVICE_CHIPS = 3;
export const SUBNET_PAD_X = 20;
export const SUBNET_PAD_TOP = 78;
export const SUBNET_PAD_BOTTOM = 20;
export const SUBNET_GAP_X = 128;
export const SUBNET_COLLAPSE_THRESHOLD = 6;

export type LayoutMode = "subnet" | "layered";
export type FlowLayout = "horizontal" | "vertical";
export type IntentView = "outbound" | "inbound" | "both";
export type StageHeaderKind = "origin" | "disconnected" | "downstream" | "upstream";

export interface RootCandidate {
  id: GraphNodeId;
  display: string;
  type: string;
  in: number;
  out: number;
  isSourceEntry: boolean;
  isVerifiedEntry: boolean;
}

export interface LayoutNode {
  asset: AssetGraphNode;
  depth: number;
  x: number;
  y: number;
  height: number;
  footprintHeight: number;
  inDegree: number;
  outDegree: number;
  subnet: string | null;
  groupId?: string;
}

export interface LayoutSubnetGroup {
  id: string;
  label: string;
  cidr: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  nodeCount: number;
  collapsedCount: number;
  gateways: string[];
  activeTunnels: GraphTunnel[];
  isEntryZone: boolean;
}

export interface LayoutClusterNode {
  id: string;
  groupId: string;
  subnetLabel: string;
  x: number;
  y: number;
  assets: AssetGraphNode[];
}

export interface RouteBypass {
  axis: "horizontal" | "vertical";
  laneCoord: number;
  side: "top" | "bottom" | "left" | "right";
  laneIndex: number;
  labelShift: number;
}

export interface LayoutEdge {
  edge: AssetRelationEdge;
  source: LayoutNode;
  target: LayoutNode;
  meta: HumanRelationMeta;
  label: string;
  tunnelInfo: EdgeTunnelInfo;
  tunnelStyle?: TunnelStyle;
  isPivot: boolean;
  isHistorical: boolean;
  isInferred: boolean;
  isOnShortestPath: boolean;
  parallelIndex: number;
  parallelCount: number;
  isSameColumnVertical?: boolean;
  sameColumnDirection?: "down" | "up";
  routeBypass?: RouteBypass;
}

export interface StageHeader {
  depth: number;
  label: string;
  kind: StageHeaderKind;
  nodeCount: number;
  x: number;
  y: number;
  width: number;
}

export interface GraphLayoutResult {
  nodes: LayoutNode[];
  groups: LayoutSubnetGroup[];
  clusters: LayoutClusterNode[];
  edges: LayoutEdge[];
  stageHeaders: StageHeader[];
}

const NETWORK_CARRIER_TYPES = new Set([
  "NETWORK_REACHABLE",
  "NETWORK_OBSERVED",
  "TUNNEL_CARRIER",
  "TUNNEL",
  "PIVOT",
  "PIVOT_HOST",
  "PORT_FORWARD",
]);

function isNetworkCarrierEdge(edge: AssetRelationEdge): boolean {
  return (
    NETWORK_CARRIER_TYPES.has(edge.relation_type) ||
    edge.evidence?.is_tunnel_carrier === true
  );
}

export function estimateNodeHeight(
  asset: AssetGraphNode,
  hasTunnels: boolean,
  isRoot = false,
): number {
  let h = 112;
  if (isRoot || (asset.roles?.length ?? 0) > 0) h += 22;
  const ifaceCount = (asset.interfaces ?? []).filter((i) => i.asset_id != null).length;
  if (ifaceCount > 0) h += 24;
  if (hasTunnels || (asset.total_tunnel_count ?? 0) > 0) h += 20;
  if ((asset.networks?.length ?? 0) > 1) h += 18;
  if (asset.privilege && asset.privilege !== "user") h += 4;
  if ((asset.services?.length ?? 0) > 0 || (asset.dns_aliases?.length ?? 0) > 0) h += 24;
  return Math.max(136, h);
}

/** 根节点（立足点）智能候选：优先默认起点与已验证入口，再选纯源头节点。 */
export function computeRootCandidates(data: AssetGraphData): RootCandidate[] {
  const hostNodes = data.nodes.filter((n) => n.asset_type !== "CIDR");
  const validIds = new Set(hostNodes.map((n) => n.id));
  const inDeg = new Map<GraphNodeId, number>();
  const outDeg = new Map<GraphNodeId, number>();
  hostNodes.forEach((n) => {
    inDeg.set(n.id, 0);
    outDeg.set(n.id, 0);
  });
  data.edges.forEach((e) => {
    if (!validIds.has(e.source) || !validIds.has(e.target)) return;
    inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
    outDeg.set(e.source, (outDeg.get(e.source) ?? 0) + 1);
  });
  return hostNodes
    .map((n) => {
      const inCount = inDeg.get(n.id) ?? 0;
      const outCount = outDeg.get(n.id) ?? 0;
      return {
        id: n.id,
        display: n.display_value,
        type: n.asset_type,
        in: inCount,
        out: outCount,
        isSourceEntry: inCount === 0 && outCount > 0,
        isVerifiedEntry: Boolean(n.kind === "HOST" && n.roles?.includes("ENTRY")),
      };
    })
    .sort((a, b) => {
      if (a.id === data.default_root_id || b.id === data.default_root_id) {
        return a.id === data.default_root_id ? -1 : 1;
      }
      if (Boolean(a.isVerifiedEntry) !== Boolean(b.isVerifiedEntry)) {
        return a.isVerifiedEntry ? -1 : 1;
      }
      if (a.isSourceEntry !== b.isSourceEntry) return a.isSourceEntry ? -1 : 1;
      if (b.out !== a.out) return b.out - a.out;
      if (a.in !== b.in) return a.in - b.in;
      return a.display.localeCompare(b.display);
    });
}

export function findFocusNodeId(
  data: AssetGraphData,
  focusAssetId?: number | string,
): GraphNodeId | undefined {
  if (focusAssetId === undefined || focusAssetId === null) return undefined;
  return data.nodes.find(
    (n) =>
      String(n.id) === String(focusAssetId) ||
      (typeof focusAssetId === "number" && n.asset_ids?.includes(focusAssetId)),
  )?.id;
}

export function resolveInitialRootId(
  data: AssetGraphData,
  rootCandidates: RootCandidate[],
  focusAssetId?: number | string,
): GraphNodeId {
  const focusNodeId = findFocusNodeId(data, focusAssetId);
  if (focusNodeId !== undefined) return focusNodeId;
  if (data.default_root_id != null && data.nodes.some((n) => n.id === data.default_root_id)) {
    return data.default_root_id;
  }
  return rootCandidates[0]?.id ?? data.nodes[0]?.id ?? "network-context";
}

export function buildTunnelStyleMap(data: AssetGraphData): Map<string, TunnelStyle> {
  const map = new Map<string, TunnelStyle>();
  const pivotPaletteIndex = new Map<string, number>();
  let idx = 0;
  (data.tunnels ?? []).forEach((t) => {
    const pivotKey = String(t.source_node_id ?? t.source_host_id ?? t.jump_host ?? t.id);
    let palIdx = pivotPaletteIndex.get(pivotKey);
    if (palIdx === undefined) {
      palIdx = idx++;
      pivotPaletteIndex.set(pivotKey, palIdx);
    }
    const style = TUNNEL_PALETTE[palIdx % TUNNEL_PALETTE.length];
    map.set(`session-${t.id}`, style);
  });
  data.edges.forEach((e) => {
    const info = getTunnelInfo(e);
    if (info.isTunnel && info.tunnelKey && !map.has(info.tunnelKey)) {
      map.set(info.tunnelKey, TUNNEL_PALETTE[idx % TUNNEL_PALETTE.length]);
      idx++;
    }
  });
  return map;
}

export function getActiveTunnels(tunnels?: GraphTunnel[]): GraphTunnel[] {
  return (tunnels ?? []).filter(
    (t) => t.status === "ACTIVE" || t.status === "OPEN" || t.status === "READY",
  );
}

/** 用于图例栏：有活动隧道时展示活动会话；复盘态按跳板机汇总代表隧道会话供点击高亮。 */
export function summarizeLegendTunnels(tunnels?: GraphTunnel[]): {
  items: GraphTunnel[];
  isHistoricalOnly: boolean;
} {
  const all = tunnels ?? [];
  const active = getActiveTunnels(all);
  if (active.length > 0) return { items: active, isHistoricalOnly: false };
  const byPivot = new Map<string, GraphTunnel>();
  all.forEach((t) => {
    const key = String(t.source_node_id ?? t.source_host_id ?? t.jump_host ?? t.id);
    const prev = byPivot.get(key);
    if (!prev || t.id > prev.id) byPivot.set(key, t);
  });
  return {
    items: Array.from(byPivot.values()).sort((a, b) => a.id - b.id),
    isHistoricalOnly: byPivot.size > 0,
  };
}

function ipToUint32(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = ((value << 8) | n) >>> 0;
  }
  return value;
}

function parseCidrRange(input: string): { network: number; mask: number } | null {
  const trimmed = input.trim();
  const [ipPart, prefixPart] = trimmed.split("/");
  const ipVal = ipToUint32(ipPart);
  if (ipVal === null) return null;
  const prefix = prefixPart === undefined ? 32 : Number(prefixPart);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return null;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return { network: (ipVal & mask) >>> 0, mask };
}

function ipInCidr(ip: string, cidr: string): boolean {
  const ipVal = ipToUint32(ip);
  const range = parseCidrRange(cidr);
  if (ipVal === null || range === null) return false;
  return ((ipVal & range.mask) >>> 0) === range.network;
}

function cidrOverlaps(a: string, b: string): boolean {
  const rA = parseCidrRange(a);
  const rB = parseCidrRange(b);
  if (!rA || !rB) return a.trim() === b.trim();
  const commonMask = ((rA.mask & rB.mask) >>> 0);
  return ((rA.network & commonMask) >>> 0) === ((rB.network & commonMask) >>> 0);
}

function inferPrivateSubnetFromIp(displayValue?: string): string | null {
  if (!displayValue) return null;
  const trimmed = displayValue.trim();
  if (trimmed.includes("/")) {
    const parsed = parseCidrRange(trimmed);
    const ipPart = trimmed.split("/")[0];
    if (parsed && inferPrivateSubnetFromIp(ipPart)) {
      return trimmed;
    }
    return null;
  }
  const parts = trimmed.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  const [a, b, c] = nums;
  const isPrivate =
    a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  if (!isPrivate) return null;
  return `${a}.${b}.${c}.0/24`;
}

function compareCidrsNaturally(a: string, b: string): number {
  const ipA = a.split("/")[0].split(".").map(Number);
  const ipB = b.split("/")[0].split(".").map(Number);
  if (ipA.length === 4 && ipB.length === 4 && ipA.every(Number.isFinite) && ipB.every(Number.isFinite)) {
    for (let i = 0; i < 4; i++) {
      if (ipA[i] !== ipB[i]) return ipA[i] - ipB[i];
    }
  }
  return a.localeCompare(b);
}

export function safeColorKey(color: string): string {
  return color.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
}

function computeNodeDepths(params: {
  data: AssetGraphData;
  rootId: GraphNodeId;
  intentView: IntentView;
  maxDepth: number;
}): { depths: Map<GraphNodeId, number>; disconnectedIds: Set<GraphNodeId> } {
  const { data, rootId, intentView, maxDepth } = params;
  const nodeMap = new Map(data.nodes.map((n) => [n.id, n]));
  const depths = new Map<GraphNodeId, number>();
  if (!nodeMap.has(rootId)) {
    return {
      depths,
      disconnectedIds: new Set(data.nodes.map((n) => n.id)),
    };
  }

  const buildAdj = (carrierOnly: boolean, reverse: boolean) => {
    const adj = new Map<GraphNodeId, GraphNodeId[]>();
    data.edges.forEach((edge) => {
      if (carrierOnly && !isNetworkCarrierEdge(edge)) return;
      const from = reverse ? edge.target : edge.source;
      const to = reverse ? edge.source : edge.target;
      if (!nodeMap.has(from) || !nodeMap.has(to)) return;
      const list = adj.get(from) ?? [];
      list.push(to);
      adj.set(from, list);
    });
    return adj;
  };

  const bfsExpand = (
    distMap: Map<GraphNodeId, number>,
    adj: Map<GraphNodeId, GraphNodeId[]>,
    step: 1 | -1,
    limit: number,
  ) => {
    const queue: GraphNodeId[] = Array.from(distMap.entries())
      .sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))
      .map(([id]) => id);
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i];
      const d = distMap.get(cur)!;
      if (Math.abs(d) >= limit) continue;
      for (const nxt of adj.get(cur) ?? []) {
        if (distMap.has(nxt)) continue;
        distMap.set(nxt, d + step);
        queue.push(nxt);
      }
    }
  };

  if (intentView === "inbound") {
    depths.set(rootId, 0);
    bfsExpand(depths, buildAdj(true, true), -1, maxDepth);
    bfsExpand(depths, buildAdj(false, true), -1, maxDepth);
  } else {
    // 先全量计算从起点出发的正向最短跳数，再按 maxDepth 截断，防止反向边把深层节点拉回第 0/1 层
    const fullForwardDepths = new Map<GraphNodeId, number>([[rootId, 0]]);
    bfsExpand(fullForwardDepths, buildAdj(true, false), 1, Infinity);
    bfsExpand(fullForwardDepths, buildAdj(false, false), 1, Infinity);

    fullForwardDepths.forEach((d, id) => {
      if (d <= maxDepth) {
        depths.set(id, d);
      }
    });

    if (intentView === "both") {
      // 仅对无法从起点正向到达的纯上游/外部入口节点做反向回推
      let changed = true;
      while (changed) {
        changed = false;
        data.edges.forEach((edge) => {
          if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) return;
          if (
            depths.has(edge.target) &&
            !depths.has(edge.source) &&
            !fullForwardDepths.has(edge.source)
          ) {
            const nextDepth = depths.get(edge.target)! - 1;
            if (Math.abs(nextDepth) <= maxDepth) {
              depths.set(edge.source, nextDepth);
              changed = true;
            }
          }
        });
      }
    }
  }

  const disconnectedIds = new Set(
    data.nodes.filter((n) => !depths.has(n.id)).map((n) => n.id),
  );
  return { depths, disconnectedIds };
}

function buildFilteredEdges(params: {
  data: AssetGraphData;
  layoutNodes: Map<GraphNodeId, LayoutNode>;
  groups: LayoutSubnetGroup[];
  flowLayout: FlowLayout;
  categoryFilter: string;
  tunnelStyleMap: Map<string, TunnelStyle>;
}): LayoutEdge[] {
  const { data, layoutNodes, groups, flowLayout, categoryFilter, tunnelStyleMap } = params;

  const rawEligible = data.edges.filter((edge) => {
    const sNode = layoutNodes.get(edge.source);
    const tNode = layoutNodes.get(edge.target);
    if (!sNode || !tNode) return false;
    const meta = resolveEdgeMeta(edge);
    if (categoryFilter !== "ALL" && meta.category !== categoryFilter) return false;
    if (
      edge.relation_type === "RESOLVES_TO" &&
      sNode.asset.asset_type === "IP" &&
      tNode.asset.asset_type === "IP"
    ) {
      return false;
    }
    return true;
  });

  // 同向去重：活跃连接优先覆盖历史连接，保留隧道传输与推断区分
  const keptByPair = new Map<string, number>();
  const eligibleEdges: AssetRelationEdge[] = [];
  for (const edge of rawEligible) {
    const carrier = edge.evidence?.is_tunnel_carrier === true;
    const inferred = edge.evidence?.is_inferred === true;
    if (
      !carrier &&
      !inferred &&
      edge.relation_type !== "NETWORK_REACHABLE" &&
      edge.relation_type !== "NETWORK_OBSERVED"
    ) {
      eligibleEdges.push(edge);
      continue;
    }
    const key = JSON.stringify([edge.source, edge.target, carrier, inferred]);
    const existingIdx = keptByPair.get(key);
    if (existingIdx === undefined) {
      keptByPair.set(key, eligibleEdges.length);
      eligibleEdges.push(edge);
    } else if (
      eligibleEdges[existingIdx].relation_type === "NETWORK_OBSERVED" &&
      edge.relation_type === "NETWORK_REACHABLE"
    ) {
      eligibleEdges[existingIdx] = edge;
    }
  }

  const shortestNodeIds = new Set<string>(
    (data.weighted_shortest_path?.path_node_ids ?? []).map((id) => String(id)),
  );
  const shortestAssetIds = new Set<number>(data.weighted_shortest_path?.path_asset_ids ?? []);

  const isNodeOnShortest = (node: LayoutNode) =>
    shortestNodeIds.has(String(node.asset.id)) ||
    Boolean(node.asset.asset_ids?.some((aid) => shortestAssetIds.has(aid)));

  // 计算各节点在画布上的绝对包围盒，用于检测跨列/跨层障碍节点与反向边
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  interface AbsRect {
    id: GraphNodeId;
    x: number;
    y: number;
    right: number;
    bottom: number;
    cx: number;
    cy: number;
    groupTop: number;
    groupBottom: number;
    groupLeft: number;
    groupRight: number;
  }
  const rectById = new Map<GraphNodeId, AbsRect>();
  layoutNodes.forEach((n, id) => {
    const g = n.groupId ? groupMap.get(n.groupId) : undefined;
    const x = (g ? g.x : 0) + n.x;
    const y = (g ? g.y : 0) + n.y;
    rectById.set(id, {
      id,
      x,
      y,
      right: x + NODE_W,
      bottom: y + n.height,
      cx: x + NODE_W / 2,
      cy: y + n.height / 2,
      groupTop: g ? g.y : y,
      groupBottom: g ? g.y + g.height : y + n.height,
      groupLeft: g ? g.x : x,
      groupRight: g ? g.x + g.width : x + NODE_W,
    });
  });
  const allRects = Array.from(rectById.values());
  const globalMinY = allRects.length > 0 ? Math.min(...allRects.map((r) => r.groupTop)) : 0;
  const globalMinX = allRects.length > 0 ? Math.min(...allRects.map((r) => r.groupLeft)) : 0;
  const globalMaxX = allRects.length > 0 ? Math.max(...allRects.map((r) => r.groupRight)) : 0;
  const globalMidY =
    allRects.length > 0
      ? (Math.min(...allRects.map((r) => r.y)) + Math.max(...allRects.map((r) => r.bottom))) / 2
      : 0;
  const globalMidX =
    allRects.length > 0
      ? (Math.min(...allRects.map((r) => r.x)) + Math.max(...allRects.map((r) => r.right))) / 2
      : 0;

  let topBypassIdx = 0;
  let bottomBypassIdx = 0;
  let leftBypassIdx = 0;
  let rightBypassIdx = 0;

  const initialEdges: LayoutEdge[] = eligibleEdges.map((edge) => {
    const source = layoutNodes.get(edge.source)!;
    const target = layoutNodes.get(edge.target)!;
    const meta = resolveEdgeMeta(edge);
    const tunnelInfo = getTunnelInfo(edge);
    const isHistorical = edge.relation_type === "NETWORK_OBSERVED";
    const isInferred =
      edge.evidence?.is_inferred === true || edge.evidence?.topology_source === "SUBNET_INFERRED";
    const isPivot = edge.evidence?.is_tunnel_carrier === true;
    const tunnelStyle =
      !isInferred && tunnelInfo.tunnelKey
        ? tunnelStyleMap.get(tunnelInfo.tunnelKey)
        : undefined;
    const isOnShortestPath =
      Boolean(data.weighted_shortest_path?.reachable) &&
      isNodeOnShortest(source) &&
      isNodeOnShortest(target);

    const srcRect = rectById.get(source.asset.id)!;
    const tgtRect = rectById.get(target.asset.id)!;
    let isSameColumnVertical = false;
    let sameColumnDirection: "down" | "up" | undefined;
    let routeBypass: RouteBypass | undefined;

    if (flowLayout === "horizontal") {
      if (Math.abs(srcRect.x - tgtRect.x) < NODE_W * 0.6) {
        isSameColumnVertical = true;
        sameColumnDirection = tgtRect.cy >= srcRect.cy ? "down" : "up";
      } else {
        const isBackward = srcRect.cx > tgtRect.cx + NODE_W * 0.4;
        const spanLeft = Math.min(srcRect.right, tgtRect.right);
        const spanRight = Math.max(srcRect.x, tgtRect.x);
        const bandTop = Math.min(srcRect.cy, tgtRect.cy) - 24;
        const bandBottom = Math.max(srcRect.cy, tgtRect.cy) + 24;
        const obstacles =
          spanRight > spanLeft + 16
            ? allRects.filter(
                (r) =>
                  r.id !== srcRect.id &&
                  r.id !== tgtRect.id &&
                  r.cx > spanLeft &&
                  r.cx < spanRight &&
                  r.y < bandBottom &&
                  r.bottom > bandTop,
              )
            : [];

        if (isBackward || obstacles.length > 0) {
          const avgCy = (srcRect.cy + tgtRect.cy) / 2;
          const useTop = avgCy <= globalMidY + 40;
          if (useTop) {
            const laneIdx = topBypassIdx++;
            const laneCoord = globalMinY - 26 - laneIdx * 30;
            const shiftSlot = (laneIdx % 3) - 1;
            routeBypass = {
              axis: "horizontal",
              laneCoord,
              side: "top",
              laneIndex: laneIdx,
              labelShift: shiftSlot * 78,
            };
          } else {
            const laneIdx = bottomBypassIdx++;
            const localBottom =
              obstacles.length > 0
                ? Math.max(...obstacles.map((o) => o.groupBottom))
                : Math.max(srcRect.groupBottom, tgtRect.groupBottom);
            const laneCoord = localBottom + 26 + laneIdx * 30;
            const shiftSlot = (laneIdx % 3) - 1;
            routeBypass = {
              axis: "horizontal",
              laneCoord,
              side: "bottom",
              laneIndex: laneIdx,
              labelShift: shiftSlot * 78,
            };
          }
        }
      }
    } else {
      if (Math.abs(srcRect.y - tgtRect.y) < 40) {
        isSameColumnVertical = true;
        sameColumnDirection = tgtRect.cx >= srcRect.cx ? "down" : "up";
      } else {
        const isBackward = srcRect.cy > tgtRect.cy + 40;
        const spanTop = Math.min(srcRect.bottom, tgtRect.bottom);
        const spanBottom = Math.max(srcRect.y, tgtRect.y);
        const bandLeft = Math.min(srcRect.cx, tgtRect.cx) - 32;
        const bandRight = Math.max(srcRect.cx, tgtRect.cx) + 32;
        const obstacles =
          spanBottom > spanTop + 16
            ? allRects.filter(
                (r) =>
                  r.id !== srcRect.id &&
                  r.id !== tgtRect.id &&
                  r.cy > spanTop &&
                  r.cy < spanBottom &&
                  r.x < bandRight &&
                  r.right > bandLeft,
              )
            : [];

        if (isBackward || obstacles.length > 0) {
          const avgCx = (srcRect.cx + tgtRect.cx) / 2;
          const useLeft = avgCx <= globalMidX;
          if (useLeft) {
            const laneIdx = leftBypassIdx++;
            const laneCoord = globalMinX - 58 - laneIdx * 38;
            const shiftSlot = (laneIdx % 3) - 1;
            routeBypass = {
              axis: "vertical",
              laneCoord,
              side: "left",
              laneIndex: laneIdx,
              labelShift: shiftSlot * 42,
            };
          } else {
            const laneIdx = rightBypassIdx++;
            const laneCoord = globalMaxX + 58 + laneIdx * 38;
            const shiftSlot = (laneIdx % 3) - 1;
            routeBypass = {
              axis: "vertical",
              laneCoord,
              side: "right",
              laneIndex: laneIdx,
              labelShift: shiftSlot * 42,
            };
          }
        }
      }
    }

    return {
      edge,
      source,
      target,
      meta,
      label: edgeLabel(edge, meta, isPivot),
      tunnelInfo,
      tunnelStyle,
      isPivot,
      isHistorical,
      isInferred,
      isOnShortestPath,
      parallelIndex: 0,
      parallelCount: 1,
      isSameColumnVertical,
      sameColumnDirection,
      routeBypass,
    };
  });

  // 为非 bypass 的平行边（同节点对间多条直连边 / 同列边）分配平行槽位，避免路径与标签重合
  const pairBuckets = new Map<string, LayoutEdge[]>();
  for (const le of initialEdges) {
    if (le.routeBypass) continue;
    const key = [String(le.source.asset.id), String(le.target.asset.id)].sort().join("::");
    const list = pairBuckets.get(key) ?? [];
    list.push(le);
    pairBuckets.set(key, list);
  }
  pairBuckets.forEach((list) => {
    list.forEach((le, idx) => {
      le.parallelIndex = idx;
      le.parallelCount = list.length;
    });
  });

  return initialEdges;
}

function reconcileNodeDegrees(
  layoutNodes: Map<GraphNodeId, LayoutNode>,
  layoutEdges: LayoutEdge[],
): void {
  layoutNodes.forEach((n) => {
    n.inDegree = 0;
    n.outDegree = 0;
  });
  layoutEdges.forEach((le) => {
    const s = layoutNodes.get(le.source.asset.id);
    const t = layoutNodes.get(le.target.asset.id);
    if (s) s.outDegree += 1;
    if (t) t.inDegree += 1;
  });
}

function isCollapsibleOrdinaryNode(
  asset: AssetGraphNode,
  rootId: GraphNodeId,
  activeTunnelsList: GraphTunnel[],
): boolean {
  if (asset.id === rootId) return false;
  if ((asset.roles?.length ?? 0) > 0) return false;
  if ((asset.proven_vuln_count ?? 0) > 0) return false;
  if (activeTunnelsList.some((t) => t.source_node_id === asset.id)) return false;
  return true;
}

/** 计算复合网段分组布局或关系跳数分层布局。 */
export function computeGraphLayout(params: {
  data: AssetGraphData;
  rootId: GraphNodeId;
  layoutMode: LayoutMode;
  intentView: IntentView;
  maxDepth: number;
  flowLayout: FlowLayout;
  categoryFilter: string;
  tunnelStyleMap: Map<string, TunnelStyle>;
  expandedSubnets: Set<string>;
  height: number;
}): GraphLayoutResult {
  const {
    data,
    rootId,
    layoutMode,
    intentView,
    maxDepth,
    flowLayout,
    categoryFilter,
    tunnelStyleMap,
    expandedSubnets,
    height,
  } = params;

  const nonCidrNodes = data.nodes.filter((n) => n.asset_type !== "CIDR");
  const nonCidrIds = new Set(nonCidrNodes.map((n) => n.id));
  const filteredData: AssetGraphData = {
    ...data,
    nodes: nonCidrNodes,
    edges: data.edges.filter((e) => nonCidrIds.has(e.source) && nonCidrIds.has(e.target)),
  };

  const activeTunnelsList = getActiveTunnels(filteredData.tunnels);
  const inDegMap = new Map<GraphNodeId, number>();
  const outDegMap = new Map<GraphNodeId, number>();
  filteredData.nodes.forEach((n) => {
    inDegMap.set(n.id, 0);
    outDegMap.set(n.id, 0);
  });
  filteredData.edges.forEach((e) => {
    inDegMap.set(e.target, (inDegMap.get(e.target) ?? 0) + 1);
    outDegMap.set(e.source, (outDegMap.get(e.source) ?? 0) + 1);
  });

  const { depths, disconnectedIds } = computeNodeDepths({ data: filteredData, rootId, intentView, maxDepth });
  const visibleIds =
    maxDepth === Infinity ? new Set(filteredData.nodes.map((n) => n.id)) : new Set(depths.keys());
  const visibleNodes = filteredData.nodes.filter((n) => visibleIds.has(n.id) && n.asset_type !== "CIDR");

  const tunnelsBySource = new Map<GraphNodeId, GraphTunnel[]>();
  activeTunnelsList.forEach((t) => {
    if (t.source_node_id != null) {
      const list = tunnelsBySource.get(t.source_node_id) ?? [];
      list.push(t);
      tunnelsBySource.set(t.source_node_id, list);
    }
  });

  // ── 视图 A：按网段安全域分组复合图 ──
  const resolveNodeZone = (n: AssetGraphNode): string =>
    n.networks?.[0] ?? inferPrivateSubnetFromIp(n.display_value) ?? "__external__";

  const anySubnets = visibleNodes.some((n) => resolveNodeZone(n) !== "__external__");
  if (layoutMode === "subnet" && anySubnets) {
    const zoneBuckets = new Map<string, AssetGraphNode[]>();
    visibleNodes.forEach((n) => {
      const key = resolveNodeZone(n);
      const arr = zoneBuckets.get(key) ?? [];
      arr.push(n);
      zoneBuckets.set(key, arr);
    });

    // 网关归位到所属网段
    const gatewaysByZone = new Map<string, string[]>();
    const hostZoneById = new Map<GraphNodeId, string>();
    visibleNodes.forEach((n) => {
      hostZoneById.set(n.id, resolveNodeZone(n));
    });
    (data.network_context ?? []).forEach((ctx) => {
      const gwIp = ctx.address.display_value;
      const obs = ctx.address.routing_observations ?? [];
      let assigned = false;
      for (const item of obs) {
        const z = hostZoneById.get(item.host_id);
        if (z && z !== "__external__") {
          const list = gatewaysByZone.get(z) ?? [];
          if (!list.includes(gwIp)) list.push(gwIp);
          gatewaysByZone.set(z, list);
          assigned = true;
        }
      }
      if (!assigned) {
        for (const zKey of zoneBuckets.keys()) {
          if (zKey !== "__external__" && ipInCidr(gwIp, zKey)) {
            const list = gatewaysByZone.get(zKey) ?? [];
            if (!list.includes(gwIp)) list.push(gwIp);
            gatewaysByZone.set(zKey, list);
            break;
          }
        }
      }
    });

    const zoneOrderDepth = (zKey: string): number => {
      const assets = zoneBuckets.get(zKey) ?? [];
      const hosts = assets.filter((n) => n.kind === "HOST");
      const sample = hosts.length > 0 ? hosts : assets;
      return Math.min(...sample.map((n) => depths.get(n.id) ?? 999));
    };

    const sortedZones = Array.from(zoneBuckets.keys()).sort((a, b) => {
      if (a === "__external__") return -1;
      if (b === "__external__") return 1;
      const aHasTarget = (zoneBuckets.get(a) ?? []).some((n) => n.roles?.includes("TARGET"));
      const bHasTarget = (zoneBuckets.get(b) ?? []).some((n) => n.roles?.includes("TARGET"));
      if (aHasTarget !== bHasTarget) return aHasTarget ? 1 : -1;
      const minA = zoneOrderDepth(a);
      const minB = zoneOrderDepth(b);
      if (minA !== minB) return minA - minB;
      return compareCidrsNaturally(a, b);
    });

    const groups: LayoutSubnetGroup[] = [];
    const clusters: LayoutClusterNode[] = [];
    const layoutNodes = new Map<GraphNodeId, LayoutNode>();

    let cursorX = 20;
    let cursorY = 20;

    sortedZones.forEach((zKey, zIdx) => {
      const rawAssets = [...(zoneBuckets.get(zKey) ?? [])].sort((a, b) => {
        const score = (n: AssetGraphNode) =>
          (n.id === rootId ? 100 : 0) +
          (n.roles?.includes("ENTRY") ? 50 : 0) +
          (n.roles?.includes("PIVOT") ? 40 : 0) +
          (n.roles?.includes("MULTI_HOMED") ? 30 : 0) +
          (n.roles?.includes("TARGET") ? 20 : 0) +
          (n.roles?.includes("FOOTHOLD") ? 10 : 0);
        return score(b) - score(a) || a.display_value.localeCompare(b.display_value);
      });

      const isExpanded = expandedSubnets.has(zKey);
      let displayAssets = rawAssets;
      let collapsedAssets: AssetGraphNode[] = [];
      if (!isExpanded && rawAssets.length > SUBNET_COLLAPSE_THRESHOLD) {
        const pinned = rawAssets.filter(
          (a) => !isCollapsibleOrdinaryNode(a, rootId, activeTunnelsList),
        );
        const ordinary = rawAssets.filter((a) =>
          isCollapsibleOrdinaryNode(a, rootId, activeTunnelsList),
        );
        if (ordinary.length > 2) {
          displayAssets = [...pinned, ...ordinary.slice(0, 2)];
          collapsedAssets = ordinary.slice(2);
        }
      }

      const groupId = `subnet-group-${zIdx}`;
      const totalItems = displayAssets.length + (collapsedAssets.length > 0 ? 1 : 0);
      const cols = totalItems > 4 ? 2 : 1;
      const rows = Math.ceil(totalItems / cols);
      const colWidths = NODE_W;

      let maxColHeight = 0;
      const nodePositions: Array<{ asset?: AssetGraphNode; isCluster?: boolean; relX: number; relY: number; h: number }> = [];
      for (let c = 0; c < cols; c++) {
        let curColY = SUBNET_PAD_TOP;
        for (let r = 0; r < rows; r++) {
          const itemIdx = c * rows + r;
          if (itemIdx >= totalItems) break;
          const relX = SUBNET_PAD_X + c * (colWidths + 24);
          if (itemIdx < displayAssets.length) {
            const asset = displayAssets[itemIdx];
            const h = estimateNodeHeight(
              asset,
              (tunnelsBySource.get(asset.id)?.length ?? 0) > 0,
              asset.id === rootId,
            );
            nodePositions.push({ asset, relX, relY: curColY, h });
            curColY += h + GAP_Y_H;
          } else {
            const clusterH = 88;
            nodePositions.push({ isCluster: true, relX, relY: curColY, h: clusterH });
            curColY += clusterH + GAP_Y_H;
          }
        }
        maxColHeight = Math.max(maxColHeight, curColY - GAP_Y_H + SUBNET_PAD_BOTTOM);
      }

      const groupW = cols * NODE_W + Math.max(0, cols - 1) * 24 + SUBNET_PAD_X * 2;
      const groupH = Math.max(200, maxColHeight);
      const gx = flowLayout === "horizontal" ? cursorX : 20;
      const gy = flowLayout === "horizontal" ? 20 : cursorY;

      const coveringTunnels = activeTunnelsList.filter((t) =>
        zKey !== "__external__"
          ? (t.reachable_targets ?? []).some((sel) => cidrOverlaps(sel, zKey))
          : false,
      );

      groups.push({
        id: groupId,
        label: zKey === "__external__" ? "外部访问面 / 入口资产" : `网段 ${zKey}`,
        cidr: zKey === "__external__" ? null : zKey,
        x: gx,
        y: gy,
        width: groupW,
        height: groupH,
        nodeCount: rawAssets.length,
        collapsedCount: collapsedAssets.length,
        gateways: gatewaysByZone.get(zKey) ?? [],
        activeTunnels: coveringTunnels,
        isEntryZone: zKey === "__external__",
      });

      nodePositions.forEach((pos) => {
        if (pos.asset) {
          const a = pos.asset;
          layoutNodes.set(a.id, {
            asset: a,
            depth: depths.get(a.id) ?? 0,
            x: pos.relX,
            y: pos.relY,
            height: pos.h,
            footprintHeight: pos.h,
            inDegree: inDegMap.get(a.id) ?? 0,
            outDegree: outDegMap.get(a.id) ?? 0,
            subnet: extractSubnetInfo(a),
            groupId,
          });
        } else if (pos.isCluster) {
          clusters.push({
            id: `cluster-${zKey}`,
            groupId,
            subnetLabel: zKey,
            x: pos.relX,
            y: pos.relY,
            assets: collapsedAssets,
          });
        }
      });

      if (flowLayout === "horizontal") {
        cursorX += groupW + SUBNET_GAP_X;
      } else {
        cursorY += groupH + 64;
      }
    });

    const layoutEdges = buildFilteredEdges({
      data,
      layoutNodes,
      groups,
      flowLayout,
      categoryFilter,
      tunnelStyleMap,
    });
    reconcileNodeDegrees(layoutNodes, layoutEdges);

    return {
      nodes: Array.from(layoutNodes.values()),
      groups,
      clusters,
      edges: layoutEdges,
      stageHeaders: [],
    };
  }

  // ── 视图 B：关系跳数分层布局 ──
  const disconnectedDepth = Math.max(0, ...depths.values()) + 1;
  if (maxDepth === Infinity) {
    disconnectedIds.forEach((id) => depths.set(id, disconnectedDepth));
  }

  const layerGroups = new Map<number, GraphNodeId[]>();
  visibleIds.forEach((id) => {
    const d = depths.get(id) ?? 0;
    const list = layerGroups.get(d) ?? [];
    list.push(id);
    layerGroups.set(d, list);
  });

  const sortedDepths = [...layerGroups.keys()].sort((a, b) => a - b);
  const minDepth = sortedDepths[0] ?? 0;
  const nodeMap = new Map(filteredData.nodes.map((n) => [n.id, n]));

  sortedDepths.forEach((d) => {
    const ids = layerGroups.get(d) ?? [];
    ids.sort((a, b) => {
      const hostA = nodeMap.get(a)?.kind === "HOST";
      const hostB = nodeMap.get(b)?.kind === "HOST";
      if (hostA !== hostB) return hostA ? -1 : 1;
      if ((outDegMap.get(b) ?? 0) !== (outDegMap.get(a) ?? 0)) {
        return (outDegMap.get(b) ?? 0) - (outDegMap.get(a) ?? 0);
      }
      const subA = extractSubnetInfo(nodeMap.get(a)) ?? "";
      const subB = extractSubnetInfo(nodeMap.get(b)) ?? "";
      if (subA !== subB) return subA.localeCompare(subB);
      return 0;
    });
  });

  const rowsPerColumn = Math.max(3, Math.floor((height - 140) / (155 + GAP_Y_H)));
  const stagePositions = new Map<number, { x: number; width: number }>();
  let nextStageX = 20;
  sortedDepths.forEach((d) => {
    const count = (layerGroups.get(d) ?? []).length;
    const columns = Math.ceil(count / rowsPerColumn);
    const width = columns * NODE_W + Math.max(0, columns - 1) * GAP_X_V;
    stagePositions.set(d, { x: nextStageX, width });
    nextStageX += width + GAP_X_H;
  });

  const layoutNodes = new Map<GraphNodeId, LayoutNode>();
  sortedDepths.forEach((d) => {
    const ids = layerGroups.get(d) ?? [];
    const colIndex = d - minDepth;
    if (flowLayout === "horizontal") {
      const columns = Math.ceil(ids.length / rowsPerColumn);
      for (let c = 0; c < columns; c++) {
        const colIds = ids.slice(c * rowsPerColumn, (c + 1) * rowsPerColumn);
        const colHeights = colIds.map((id) =>
          estimateNodeHeight(
            nodeMap.get(id)!,
            (tunnelsBySource.get(id)?.length ?? 0) > 0,
            id === rootId,
          ),
        );
        const totalH = colHeights.reduce((sum, h) => sum + h, 0) + (colIds.length - 1) * GAP_Y_H;
        let curY = -totalH / 2;
        colIds.forEach((id, rIdx) => {
          const h = colHeights[rIdx];
          const asset = nodeMap.get(id)!;
          layoutNodes.set(id, {
            asset,
            depth: d,
            x: stagePositions.get(d)!.x + c * (NODE_W + GAP_X_V),
            y: curY,
            height: h,
            footprintHeight: h,
            inDegree: inDegMap.get(id) ?? 0,
            outDegree: outDegMap.get(id) ?? 0,
            subnet: extractSubnetInfo(asset),
          });
          curY += h + GAP_Y_H;
        });
      }
    } else {
      const y = colIndex * (192 + GAP_Y_V);
      const totalW = ids.length * NODE_W + (ids.length - 1) * GAP_X_V;
      ids.forEach((id, rIdx) => {
        const asset = nodeMap.get(id)!;
        const h = estimateNodeHeight(
          asset,
          (tunnelsBySource.get(id)?.length ?? 0) > 0,
          id === rootId,
        );
        layoutNodes.set(id, {
          asset,
          depth: d,
          x: -totalW / 2 + rIdx * (NODE_W + GAP_X_V),
          y,
          height: h,
          footprintHeight: h,
          inDegree: inDegMap.get(id) ?? 0,
          outDegree: outDegMap.get(id) ?? 0,
          subnet: extractSubnetInfo(asset),
        });
      });
    }
  });

  const stageHeaders: StageHeader[] = sortedDepths.map((d) => {
    const nodeCount = (layerGroups.get(d) ?? []).length;
    let label = "";
    let kind: StageHeaderKind = "downstream";
    if (d === 0) {
      label = "🎯 起点立足面";
      kind = "origin";
    } else if (d === disconnectedDepth && disconnectedIds.size > 0) {
      label = "未连接到起点";
      kind = "disconnected";
    } else if (d > 0) {
      label = `关联第 ${d} 层`;
      kind = "downstream";
    } else {
      label = `上游溯源（第 ${Math.abs(d)} 级）`;
      kind = "upstream";
    }
    return {
      depth: d,
      label,
      kind,
      nodeCount,
      x: flowLayout === "horizontal" ? stagePositions.get(d)!.x : 0,
      y: flowLayout === "vertical" ? (d - minDepth) * (168 + GAP_Y_V) : 0,
      width: stagePositions.get(d)!.width,
    };
  });

  const layoutEdges = buildFilteredEdges({
    data,
    layoutNodes,
    groups: [],
    flowLayout,
    categoryFilter,
    tunnelStyleMap,
  });
  reconcileNodeDegrees(layoutNodes, layoutEdges);

  return {
    nodes: Array.from(layoutNodes.values()),
    groups: [],
    clusters: [],
    edges: layoutEdges,
    stageHeaders,
  };
}

/** 生成节点的人类自然语言链路解读。 */
export function buildNodeInterpretation(params: {
  selectedNode: LayoutNode;
  inEdges: LayoutEdge[];
  outEdges: LayoutEdge[];
  selectedNodeTunnels: GraphTunnel[];
  rootId: GraphNodeId;
}): string {
  const { selectedNode, inEdges, outEdges, selectedNodeTunnels, rootId } = params;
  const nodeName = selectedNode.asset.display_value;
  const roles = new Set(selectedNode.asset.roles ?? []);

  let text = `${selectedNode.asset.kind === "HOST" ? "主机" : "资产"} 【${nodeName}】`;
  if ((selectedNode.asset.dns_aliases ?? []).length > 0) {
    text += ` 的 DNS 别名是 ${(selectedNode.asset.dns_aliases ?? []).join("、")}。`;
  }
  if (selectedNode.asset.networks?.length) {
    text += ` 已验证接口网段：${selectedNode.asset.networks.join("、")}。`;
  } else {
    text += `（${selectedNode.asset.asset_type} 资产）。`;
  }

  if (roles.has("ENTRY")) {
    text += " 它对应执行记录的原始目标，是本次评估入口。";
  }
  if (roles.has("FOOTHOLD")) {
    text += " 已取得经验证的执行能力。";
  }
  if (roles.has("TARGET")) {
    text += " 它是本次评估锁定的终局目标。";
  }
  if (selectedNode.asset.privilege && selectedNode.asset.privilege !== "user") {
    text += ` 当前已核实最高权限为 ${selectedNode.asset.privilege}。`;
  }
  const activeCount = selectedNodeTunnels.filter((t) =>
    ["ACTIVE", "OPEN", "READY"].includes(t.status ?? ""),
  ).length;
  if (activeCount) {
    text += ` 当前有 ${activeCount} 条活动隧道以它为出口。`;
  }
  if (selectedNode.asset.id === rootId) {
    text += " 当前被选为图谱观察起点。";
  }

  if (inEdges.length > 0) {
    const sources = inEdges.map((e) => e.source.asset.display_value).join("、");
    text += ` 入向关系记录来自：${sources}。`;
  } else {
    text += " 暂无已记录的入向关系。";
  }

  if (outEdges.length > 0) {
    const targets = outEdges
      .map((e) => `${e.target.asset.display_value}（${e.meta.verb}）`)
      .join("、");
    text += ` 从该资产记录到的出向关系：${targets}。`;
  } else {
    text += " 暂无已记录的出向关系。";
  }

  return text;
}
