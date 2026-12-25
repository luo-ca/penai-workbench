import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, beforeAll, afterAll } from "vitest";
import AssetRelationGraph, { getTunnelInfo } from "./AssetRelationGraph";
import { separateNetworkContext } from "./assetGraphProjection";
import api from "../api/client";
import type { AssetGraphData } from "../api/types";

vi.mock("../api/client", () => ({
  default: {
    get: vi.fn(),
  },
}));

const origOffsetW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
const origOffsetH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 1200 });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 800 });
});

afterAll(() => {
  if (origOffsetW) Object.defineProperty(HTMLElement.prototype, "offsetWidth", origOffsetW);
  if (origOffsetH) Object.defineProperty(HTMLElement.prototype, "offsetHeight", origOffsetH);
});

describe("AssetRelationGraph", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockGraphData: AssetGraphData = {
    nodes: [
      {
        id: 1,
        display_value: "172.28.10.34",
        asset_type: "IP",
        status: "DISCOVERED",
        risk_score: 0.85,
        is_managed: true,
        roles: ["ENTRY", "PIVOT"],
        services: [
          { port: 22, transport_protocol: "tcp", application_protocol: "ssh", status: "ACTIVE" },
          { port: 80, transport_protocol: "tcp", application_protocol: "http", product: "nginx", version: "1.24", status: "ACTIVE" },
          { port: 8000, transport_protocol: "tcp", application_protocol: "http", status: "ACTIVE" },
          { port: 3306, transport_protocol: "tcp", application_protocol: "mysql", status: "ACTIVE" },
        ],
      },
      {
        id: 2,
        display_value: "172.28.10.20",
        asset_type: "IP",
        status: "ACTIVE",
        risk_score: 0.4,
        is_managed: true,
        dns_aliases: ["jump-01.corp.internal"],
        services: [{ port: 445, transport_protocol: "tcp", application_protocol: "smb", status: "ACTIVE" }],
      },
      {
        id: 3,
        display_value: "api.corp.internal",
        asset_type: "DOMAIN",
        status: "ACTIVE",
        risk_score: null,
        is_managed: true,
      },
      {
        id: 4,
        display_value: "172.28.20.8",
        asset_type: "IP",
        status: "DISCOVERED",
        risk_score: null,
        is_managed: true,
        services: [{ port: 3389, transport_protocol: "tcp", application_protocol: "rdp", status: "CANDIDATE" }],
      },
    ],
    edges: [
      {
        id: 101,
        source: 1,
        target: 2,
        relation_type: "NETWORK_REACHABLE",
        confidence: 0.8,
        evidence: { services: "445/tcp smb" },
      },
      {
        id: 102,
        source: 2,
        target: 3,
        relation_type: "API_BACKEND",
        confidence: 0.95,
      },
      {
        id: 103,
        source: 1,
        target: 4,
        relation_type: "NETWORK_REACHABLE",
        confidence: 0.9,
        evidence: {
          route_session_id: 5,
          route_type: "SSH_DYNAMIC_SOCKS5",
          services: "3389/tcp rdp",
          note: "通过跳板会话 #5 (SSH_DYNAMIC_SOCKS5) 建立的跨网段直达隧道",
        },
      },
    ],
    tunnels: [
      {
        id: 5,
        route_type: "SSH_DYNAMIC_SOCKS5",
        provider: "OPENSSH_DYNAMIC",
        endpoint_protocol: "SOCKS5",
        status: "ACTIVE",
        source_node_id: 1,
        jump_host: "172.28.10.34:22",
        target_node_ids: [4],
        reachable_targets: ["172.28.20.0/24", "172.28.20.8"],
        last_used_at: null,
      },
    ],
    labels: {
      NETWORK_REACHABLE: "网络可达：源资产可直接连通目标网络服务",
      API_BACKEND: "API后端：目标资产作为源资产的后端服务",
    },
  };

  it("当数据加载完成时正确渲染拓扑图谱：节点/端口服务/角色徽章/隧道边/图例", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: mockGraphData });

    render(<AssetRelationGraph projectId={1} />);

    expect(screen.getByText("正在分析资产拓扑与跨网段连通链路…")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("172.28.10.34")).toBeInTheDocument();
      expect(screen.getByText("172.28.10.20")).toBeInTheDocument();
      expect(screen.getByText("api.corp.internal")).toBeInTheDocument();
      expect(screen.getByText("172.28.20.8")).toBeInTheDocument();
    });

    // 工具栏控制按钮
    expect(screen.getByText("网段安全域")).toBeInTheDocument();
    expect(screen.getByText("关系分层")).toBeInTheDocument();
    expect(screen.getByText("横向流")).toBeInTheDocument();
    expect(screen.getByText("纵向流")).toBeInTheDocument();
    expect(screen.getByText("全向拓扑")).toBeInTheDocument();
    expect(screen.getByText("攻击影响面")).toBeInTheDocument();

    // 节点卡片端口服务 chips
    expect(screen.getByText("22·ssh")).toBeInTheDocument();
    expect(screen.getByText("80·http")).toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();
    expect(screen.getByText("445·smb")).toBeInTheDocument();
    expect(screen.getByText("3389·rdp?")).toBeInTheDocument();
    expect(screen.getByText("暂无已关联服务记录")).toBeInTheDocument();

    expect(screen.getByText("jump-01.corp.internal")).toBeInTheDocument();
    expect(screen.getByText("入口")).toBeInTheDocument();
    expect(screen.getByText("跳板")).toBeInTheDocument();

    // 底部图例带完整渗透角色与连线语义
    expect(screen.getByText("入口立足点")).toBeInTheDocument();
    expect(screen.getByText("跳板机")).toBeInTheDocument();
    expect(screen.getByText("活跃可达")).toBeInTheDocument();
    expect(screen.getByText("历史连接")).toBeInTheDocument();
    expect(screen.getByText("同网段推断")).toBeInTheDocument();
    expect(screen.getByText("🎯 起点立足点")).toBeInTheDocument();
  });

  it("点击入口跳板节点时检查器展示开放服务、隧道会话与边级端口证据", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: {
        ...mockGraphData,
        tunnels: [...mockGraphData.tunnels!, { ...mockGraphData.tunnels![0], id: 99, status: "CLOSED", target_node_ids: [] }],
      },
    });

    render(<AssetRelationGraph projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText("172.28.10.34")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("172.28.10.34"));

    await waitFor(() => {
      expect(screen.getByText("链路与资产检查器")).toBeInTheDocument();
      expect(screen.getByText("拓扑事实说明")).toBeInTheDocument();
      expect(screen.getByText("以此为起点辐射展开")).toBeInTheDocument();
    });

    expect(screen.getByText((value) => value.includes("它对应执行记录的原始目标，是本次评估入口"))).toBeInTheDocument();
    expect(screen.getByText((value) => value.includes("当前有 1 条活动隧道以它为出口"))).toBeInTheDocument();

    expect(screen.getByText("开放服务 (4)")).toBeInTheDocument();
    expect(screen.getByText("22/tcp")).toBeInTheDocument();
    expect(screen.getByText("http · nginx 1.24")).toBeInTheDocument();

    expect(screen.getByText("跳板隧道会话 (2)")).toBeInTheDocument();
    expect(screen.getAllByText("SSH 动态 SOCKS5")).toHaveLength(2);
    expect(screen.getByText("可达目标：172.28.20.8")).toBeInTheDocument();

    expect(screen.getByText("开放端口: 445/tcp smb")).toBeInTheDocument();
    expect(screen.getByText("开放端口: 3389/tcp rdp")).toBeInTheDocument();
    expect(screen.getByText("隧道 SSH 动态 SOCKS5")).toBeInTheDocument();
  });

  it("网关从资产节点中剥离，归入底部网络基础设施从属条，不与主机节点平级", async () => {
    const gateway = {
      id: 90,
      kind: "INFRASTRUCTURE_ADDRESS" as const,
      asset_type: "GATEWAY",
      display_value: "10.64.0.254",
      status: "DISCOVERED",
      is_managed: false,
      routing_observations: [
        { host_id: 1, interface_name: "eth2", destination: "0.0.0.0/0", is_default: true, observation_id: 31 },
      ],
    };
    const graph = {
      ...mockGraphData,
      nodes: [...mockGraphData.nodes, gateway],
      edges: [
        ...mockGraphData.edges,
        { id: 104, source: 1, target: 90, relation_type: "NETWORK_OBSERVED", evidence: { route_session_id: 72 } },
      ],
    };
    const projected = separateNetworkContext(graph);
    expect(projected.nodes.map((node) => node.id)).not.toContain(90);
    expect(projected.edges).toEqual(mockGraphData.edges);
    expect(projected.network_context?.[0].address.display_value).toBe("10.64.0.254");
    vi.mocked(api.get).mockResolvedValueOnce({ data: graph });
    render(<AssetRelationGraph projectId={1} />);
    await screen.findByText("显示 4 / 4 项资产 · 3 条关系");
    expect(screen.getByText("网关")).toBeInTheDocument();
    expect(screen.getAllByText(/10\.64\.0\.254/).length).toBeGreaterThanOrEqual(1);
    for (const node of mockGraphData.nodes) expect(screen.getByText(node.display_value)).toBeInTheDocument();
  });

  it("网关不作为主机观察起点，回退到可展示的资产", async () => {
    const gateway = {
      ...mockGraphData.nodes[0],
      id: 90,
      kind: "INFRASTRUCTURE_ADDRESS" as const,
      asset_type: "GATEWAY",
    };
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { ...mockGraphData, default_root_id: 90, entry_node_ids: [90], nodes: [...mockGraphData.nodes, gateway] },
    });
    render(<AssetRelationGraph projectId={1} />);
    await screen.findByText("显示 4 / 4 项资产 · 3 条关系");
    expect(screen.getByRole("combobox", { name: "选择图谱观察起点，不改变实际评估入口" })).not.toHaveValue("90");
  });

  it("已验证主机即使也是下一跳也保留主机身份，不把网络设备一律隐藏", () => {
    const host = { ...mockGraphData.nodes[0], kind: "HOST" as const, asset_type: "HOST" };
    const projected = separateNetworkContext({ ...mockGraphData, nodes: [host] });
    expect(projected.nodes).toEqual([host]);
    expect(projected.network_context).toEqual([]);
  });

  it("没有已确认的网关关联时不展示网关符号或占位说明", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: {
        ...mockGraphData,
        edges: [],
        tunnels: [],
        nodes: [{ ...mockGraphData.nodes[0], kind: "INFRASTRUCTURE_ADDRESS", asset_type: "GATEWAY" }],
      },
    });
    render(<AssetRelationGraph projectId={1} />);
    await screen.findByText("暂无可展示资产");
  });

  it("当无资产关系数据时展示空状态提示", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { nodes: [], edges: [], tunnels: [], labels: {} },
    });
    render(<AssetRelationGraph projectId={1} />);
    await waitFor(() => {
      expect(screen.getByText("暂无可展示资产")).toBeInTheDocument();
    });
  });

  it("全网默认保留未连接到入口的资产，有限跳数后仍可恢复全网", async () => {
    const isolated = { id: 99, display_value: "198.51.100.20", asset_type: "IP", status: "DISCOVERED", is_managed: true };
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { ...mockGraphData, nodes: [...mockGraphData.nodes, isolated] },
    });
    render(<AssetRelationGraph projectId={1} />);
    await screen.findByText(isolated.display_value);
    expect(screen.getByRole("button", { name: "全网" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "关系分层" }));
    expect(screen.getByText(/未连接到起点/)).toBeInTheDocument();
    expect(screen.getByText("显示 5 / 5 项资产 · 3 条关系")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "1层关系" }));
    expect(screen.queryByText(isolated.display_value)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "查看全网" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "全网" }));
    expect(screen.getByText(isolated.display_value)).toBeInTheDocument();
    expect(screen.getByText("显示 5 / 5 项资产 · 3 条关系")).toBeInTheDocument();
  });

  it("没有关系边时仍展示全部资产，并说明链路尚未证实", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: { ...mockGraphData, edges: [], tunnels: [] } });
    render(<AssetRelationGraph projectId={1} />);
    await screen.findByText("显示 4 / 4 项资产 · 0 条关系");
    for (const node of mockGraphData.nodes) expect(screen.getByText(node.display_value)).toBeInTheDocument();
    expect(screen.getByText("已登记资产，尚无已证实的资产间关系")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2层关系" }));
    expect(screen.getByText("显示 1 / 4 项资产 · 0 条关系")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "查看全网" }));
    expect(screen.getByText("显示 4 / 4 项资产 · 0 条关系")).toBeInTheDocument();
  });

  it("读取失败显示错误并允许重试", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("图谱暂不可用")).mockResolvedValueOnce({ data: mockGraphData });
    render(<AssetRelationGraph projectId={1} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("图谱暂不可用");
    expect(screen.queryByText("暂无可展示资产")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    await screen.findByText("显示 4 / 4 项资产 · 3 条关系");
  });

  it("主机实体使用独立 ID，接口与入口分开显示且不猜测网段", async () => {
    const host = {
      id: "verified-host-a",
      kind: "HOST" as const,
      asset_ids: [1, 2],
      asset_type: "HOST",
      display_value: "application",
      status: "VERIFIED",
      is_managed: true,
      roles: ["ENTRY", "FOOTHOLD", "TARGET"],
      privilege: "root",
      proven_vuln_count: 2,
      identity_status: "VERIFIED" as const,
      networks: ["10.41.0.0/20"],
      interfaces: [{ name: "eth0", address: "10.41.1.7", prefix_length: 20, network: "10.41.0.0/20" }],
      access_endpoints: [{ service_id: 5, url: "https://public.example.test:9443/execute", port: 9443 }],
    };
    vi.mocked(api.get).mockResolvedValueOnce({
      data: {
        nodes: [host],
        edges: [],
        tunnels: [],
        labels: {},
        summary: { verified_hosts: 1, address_records: 2, unconfirmed_addresses: 0 },
      },
    });
    render(<AssetRelationGraph projectId={1} focusAssetId={2} />);
    await screen.findByText("已验证网络接口");
    expect(screen.getByText("10.41.1.7/20")).toBeInTheDocument();
    expect(screen.getByText("https://public.example.test:9443/execute")).toBeInTheDocument();
    expect(screen.getByText("网段 10.41.0.0/20")).toBeInTheDocument();
    expect(screen.getByText("root")).toBeInTheDocument();
    expect(screen.getAllByText("立足点").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("目标").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("10.41.1.0/24")).not.toBeInTheDocument();
  });

  it("默认起点尊重执行入口，不按下游出边数量挑选立足点", async () => {
    const data: AssetGraphData = {
      ...mockGraphData,
      default_root_id: 1,
      nodes: mockGraphData.nodes.map((node) => ({
        ...node,
        kind: node.id === 1 || node.id === 2 ? ("HOST" as const) : ("ADDRESS" as const),
        roles: node.id === 1 ? ["ENTRY", "FOOTHOLD"] : node.id === 2 ? ["FOOTHOLD"] : [],
      })),
      edges: [...mockGraphData.edges, { id: "busy-extra", source: 2, target: 4, relation_type: "NETWORK_OBSERVED" }],
    };
    vi.mocked(api.get).mockResolvedValueOnce({ data });
    render(<AssetRelationGraph projectId={1} />);
    await screen.findByText("显示 4 / 4 项资产 · 4 条关系");
    expect(screen.getByRole("combobox")).toHaveValue("1");
    expect(screen.getAllByText("入口").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("立足点")).toHaveLength(3);
    expect(screen.getByText("活动隧道 #5 SOCKS5")).toBeInTheDocument();
  });

  it("历史连接与推断边语义准确解析，不混淆当前活跃可达", () => {
    const edge = {
      ...mockGraphData.edges[0],
      relation_type: "NETWORK_OBSERVED",
      evidence: {
        route_session_id: 45,
        route_type: "CAPABILITY_REVERSE_SOCKS5",
        is_target_access: true,
        reachability_state: "HISTORICAL",
        route_status: "CLOSED",
      },
    };
    expect(getTunnelInfo(edge)).toMatchObject({
      isTunnel: true,
      sessionId: 45,
      label: "经隧道 #45",
      protocol: "SOCKS5",
    });
  });

  it("全局拓扑包含下游主机的反向入口关系，不误报未连接到起点", async () => {
    const data: AssetGraphData = {
      nodes: [
        { id: "entry-host", kind: "HOST", display_value: "entry", asset_type: "HOST", status: "VERIFIED", is_managed: true, roles: ["ENTRY"] },
        { id: "backend-host", kind: "HOST", display_value: "backend", asset_type: "HOST", status: "VERIFIED", is_managed: false },
        { id: "service-endpoint", kind: "ACCESS_ENDPOINT", display_value: "https://proxy.test:9443/exec", asset_type: "ACCESS_ENDPOINT", status: "VERIFIED", is_managed: false },
      ],
      edges: [
        { id: "network", source: "entry-host", target: "backend-host", relation_type: "NETWORK_OBSERVED" },
        { id: "access", source: "service-endpoint", target: "backend-host", relation_type: "ACCESS_ENDPOINT" },
      ],
      labels: {},
      tunnels: [],
    };
    vi.mocked(api.get).mockResolvedValueOnce({ data });
    render(<AssetRelationGraph projectId={1} />);
    await screen.findByText("显示 3 / 3 项资产 · 2 条关系");
    fireEvent.click(screen.getByRole("button", { name: "关系分层" }));
    expect(screen.queryByText(/未连接到起点/)).not.toBeInTheDocument();
    expect(screen.getByText(/起点立足面 \(2项\)/)).toBeInTheDocument();
    expect(screen.getByText(/关联第 1 层 \(1项\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2层关系" }));
    expect(screen.getByText("显示 3 / 3 项资产 · 2 条关系")).toBeInTheDocument();
  });

  it("刷新后地址归并到主机时重新选择有效起点", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: mockGraphData });
    render(<AssetRelationGraph projectId={1} />);
    await screen.findByText("显示 4 / 4 项资产 · 3 条关系");
    const refreshed: AssetGraphData = {
      ...mockGraphData,
      nodes: mockGraphData.nodes.map((node) =>
        node.id === 1
          ? { ...node, id: "verified-host", asset_ids: [1], kind: "HOST", asset_type: "HOST", display_value: "identified-host" }
          : node,
      ),
      edges: mockGraphData.edges.map((edge) => ({ ...edge, source: edge.source === 1 ? "verified-host" : edge.source })),
      tunnels: [],
    };
    vi.mocked(api.get).mockResolvedValueOnce({ data: refreshed });
    fireEvent.click(screen.getByRole("button", { name: "刷新图谱" }));
    await screen.findByText("identified-host");
    await waitFor(() => expect(screen.queryByText(/未连接到起点/)).not.toBeInTheDocument());
    expect(screen.getByText("显示 4 / 4 项资产 · 3 条关系")).toBeInTheDocument();
  });

  it("直达和经中间资产的关系均保留，并正确区分关系分层", async () => {
    const inbandChainData: AssetGraphData = {
      nodes: [
        {
          id: 1,
          display_value: "127.0.0.1",
          asset_type: "IP",
          status: "DISCOVERED",
          is_managed: true,
          roles: ["ENTRY"],
          services: [{ port: 8080, transport_protocol: "tcp", application_protocol: "http", status: "ACTIVE" }],
        },
        {
          id: 3,
          display_value: "172.31.0.30",
          asset_type: "IP",
          status: "DISCOVERED",
          is_managed: true,
          services: [{ port: 22, transport_protocol: "tcp", application_protocol: "ssh", status: "ACTIVE" }],
        },
        {
          id: 2,
          display_value: "172.32.0.40",
          asset_type: "IP",
          status: "DISCOVERED",
          is_managed: true,
          services: [{ port: 22, transport_protocol: "tcp", application_protocol: "ssh", status: "ACTIVE" }],
        },
      ],
      edges: [
        { id: 1, source: 1, target: 3, relation_type: "NETWORK_REACHABLE", confidence: 0.85, evidence: { services: "22/tcp ssh" } },
        { id: 2, source: 1, target: 2, relation_type: "CREDENTIAL_REUSE", confidence: 0.85, evidence: { credential_ids: [1], username: "dbadmin" } },
        { id: 3, source: 3, target: 2, relation_type: "CREDENTIAL_REUSE", confidence: 0.85, evidence: { credential_ids: [2], username: "dbadmin" } },
      ],
      tunnels: [],
      labels: {
        NETWORK_REACHABLE: "网络可达：源资产可直接连通目标网络服务",
        CREDENTIAL_REUSE: "凭据复用：源资产捕获的凭据在目标资产上鉴权成功",
      },
    };

    vi.mocked(api.get).mockResolvedValueOnce({ data: inbandChainData });
    render(<AssetRelationGraph projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText("172.31.0.30")).toBeInTheDocument();
      expect(screen.getByText("172.32.0.40")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "关系分层" }));
    expect(screen.getByText(/起点立足面/)).toBeInTheDocument();
    expect(screen.getByText(/关联第 1 层/)).toBeInTheDocument();
    expect(screen.getByText("显示 3 / 3 项资产 · 3 条关系")).toBeInTheDocument();
    expect(screen.getByText("凭据复用")).toBeInTheDocument();
    expect(screen.getByText("历史隧道")).toBeInTheDocument();
  });

  it("将未确认私网地址归属到各自网段域并识别历史跳板与历史隧道", async () => {
    const historicalData: AssetGraphData = {
      nodes: [
        {
          id: "h-pivot",
          kind: "HOST",
          display_value: "Jerry-PC",
          asset_type: "HOST",
          status: "VERIFIED",
          is_managed: true,
          roles: ["ENTRY", "FOOTHOLD", "PIVOT"],
          active_tunnel_count: 0,
          total_tunnel_count: 12,
          networks: ["192.168.10.0/24"],
        },
        {
          id: 901,
          kind: "ADDRESS",
          display_value: "192.168.12.4",
          asset_type: "IP",
          status: "DISCOVERED",
          is_managed: false,
          networks: ["192.168.12.0/24"],
        },
      ],
      edges: [
        {
          id: "conn-1",
          source: "h-pivot",
          target: 901,
          relation_type: "NETWORK_OBSERVED",
          evidence: {
            topology_source: "CONFIRMED_ROUTE_CONNECTION",
            route_session_id: 77,
            route_type: "CAPABILITY_REVERSE_SOCKS5",
            reachability_state: "HISTORICAL",
          },
        },
      ],
      tunnels: [
        {
          id: 77,
          status: "CLOSED",
          route_type: "CAPABILITY_REVERSE_SOCKS5",
          provider: "CAPABILITY_PIVOT",
          source_node_id: "h-pivot",
          jump_host: "Jerry-PC",
          reachable_targets: ["192.168.12.0/24"],
        },
      ],
      labels: {},
    };

    vi.mocked(api.get).mockResolvedValueOnce({ data: historicalData });
    render(<AssetRelationGraph projectId={1} />);

    await screen.findByText("网段 192.168.12.0/24");
    expect(screen.queryByText("外部访问面 / 入口资产")).not.toBeInTheDocument();
    expect(screen.getByText("跳板")).toBeInTheDocument();
    expect(screen.getByText("历史隧道 · 共 12 条会话")).toBeInTheDocument();
  });

  it("反向隧道边不会导致 1 层关系把 2 跳主机拉进起点层", async () => {
    const data: AssetGraphData = {
      nodes: [
        { id: "h-entry", kind: "HOST", asset_type: "HOST", display_value: "Jerry-PC", status: "VERIFIED", is_managed: true, roles: ["ENTRY", "FOOTHOLD"], networks: ["192.168.10.0/24"] },
        { id: "h-web", kind: "HOST", asset_type: "HOST", display_value: "Webserver", status: "VERIFIED", is_managed: false, roles: ["FOOTHOLD", "PIVOT"], networks: ["192.168.11.0/24"] },
        { id: "h-s51", kind: "HOST", asset_type: "HOST", display_value: "Server51", status: "VERIFIED", is_managed: false, roles: ["FOOTHOLD", "PIVOT"], networks: ["192.168.12.0/24"] },
        { id: "h-morty", kind: "HOST", asset_type: "HOST", display_value: "Morty-PC", status: "VERIFIED", is_managed: false, roles: ["FOOTHOLD"], networks: ["192.168.14.0/24"] },
      ],
      edges: [
        { id: "e1", source: "h-entry", target: "h-web", relation_type: "NETWORK_REACHABLE" },
        { id: "e2", source: "h-web", target: "h-s51", relation_type: "NETWORK_OBSERVED" },
        { id: "e3", source: "h-s51", target: "h-web", relation_type: "NETWORK_OBSERVED" },
        { id: "e4", source: "h-s51", target: "h-morty", relation_type: "NETWORK_OBSERVED" },
      ],
      tunnels: [],
      labels: {},
      default_root_id: "h-entry",
    };

    vi.mocked(api.get).mockResolvedValueOnce({ data });
    render(<AssetRelationGraph projectId={2} />);
    await screen.findByText("Server51");

    fireEvent.click(screen.getByRole("button", { name: "关系分层" }));
    fireEvent.click(screen.getByRole("button", { name: "1层关系" }));

    expect(screen.getByText(/起点立足面 \(1项\)/)).toBeInTheDocument();
    expect(screen.getByText(/关联第 1 层 \(1项\)/)).toBeInTheDocument();
    expect(screen.queryByText("Server51")).not.toBeInTheDocument();
    expect(screen.queryByText("Morty-PC")).not.toBeInTheDocument();
  });

  it("剥离网关后 summary 汇总与节点数精确一致，且卡片出入度与检查器边数一致", async () => {
    const gw = {
      id: 90,
      kind: "INFRASTRUCTURE_ADDRESS" as const,
      asset_type: "GATEWAY",
      display_value: "192.168.10.1",
      status: "DISCOVERED",
      is_managed: false,
    };
    const data: AssetGraphData = {
      ...mockGraphData,
      nodes: [...mockGraphData.nodes.map((n) => ({ ...n, kind: n.id === 1 ? ("HOST" as const) : ("ADDRESS" as const) })), gw],
      edges: [
        ...mockGraphData.edges,
        // 同向历史与活跃重复边，会被去重只留一条
        { id: 199, source: 1, target: 2, relation_type: "NETWORK_OBSERVED" },
      ],
      summary: { verified_hosts: 1, address_records: 5, unconfirmed_addresses: 5 },
    };
    const projected = separateNetworkContext(data);
    expect(projected.summary?.verified_hosts).toBe(1);
    expect(projected.summary?.unconfirmed_addresses).toBe(3);
    expect((projected.summary?.verified_hosts ?? 0) + (projected.summary?.unconfirmed_addresses ?? 0)).toBe(projected.nodes.length);

    vi.mocked(api.get).mockResolvedValueOnce({ data });
    render(<AssetRelationGraph projectId={2} />);
    await screen.findByText("· 已验证主机 1 · 身份未确认 3");

    // 节点 1 有 2 条有效出边（去重了重复的 NETWORK_OBSERVED）
    expect(screen.getByText("2 出")).toBeInTheDocument();
    fireEvent.click(screen.getByText("172.28.10.34"));
    await screen.findByText("出向关系 (2)");
  });

  it("支持点击边标签及抽屉关系打开边分析，且全屏按钮支持降级与 Esc 退出", async () => {
    const unmanagedData: AssetGraphData = {
      ...mockGraphData,
      nodes: mockGraphData.nodes.map((n) =>
        n.id === 4 ? { ...n, kind: "HOST", is_managed: false, roles: ["FOOTHOLD"] } : n,
      ),
    };
    vi.mocked(api.get).mockResolvedValueOnce({ data: unmanagedData });
    render(<AssetRelationGraph projectId={1} />);
    await screen.findByText("172.28.10.34");

    // 点击节点查看语义文案（不再误导显示“无未决风险”或“外部资产”）
    fireEvent.click(screen.getByText("172.28.20.8"));
    await screen.findByText("链路与资产检查器");
    expect(screen.queryByText("无未决风险")).not.toBeInTheDocument();
    expect(screen.queryByText("🌐 外部资产")).not.toBeInTheDocument();
    expect(screen.getByText("🔍 探测发现（已核实主机）")).toBeInTheDocument();
    expect(screen.getByText("已取得执行权限 (USER)")).toBeInTheDocument();

    // 点击入向关系行跳转边检查器
    fireEvent.click(screen.getByText("172.28.10.34", { selector: "span" }));
    await screen.findByText("连通关系事实分析");

    // 搜索框实时展示命中计数
    const input = screen.getByPlaceholderText("搜索 IP / 域名 / 端口…");
    fireEvent.change(input, { target: { value: "172.28.10" } });
    expect(screen.getByText("命中 2/4")).toBeInTheDocument();

    // 全屏按钮在 requestFullscreen 拒绝时仍切换到全屏态并支持 Esc 退出
    const origReqFs = HTMLElement.prototype.requestFullscreen;
    HTMLElement.prototype.requestFullscreen = vi.fn().mockRejectedValue(new Error("denied"));
    try {
      const fsBtn = screen.getByRole("button", { name: "全屏查看" });
      fireEvent.click(fsBtn);
      const exitBtn = screen.getByRole("button", { name: "退出全屏" });
      expect(exitBtn).toBeInTheDocument();
      fireEvent.keyDown(exitBtn, { key: "Escape" });
      expect(screen.getByRole("button", { name: "全屏查看" })).toBeInTheDocument();
    } finally {
      HTMLElement.prototype.requestFullscreen = origReqFs;
    }
  });

  it("自动过滤 CIDR 网段节点，不把网段卡片渲染进外部访问面", async () => {
    const dataWithCidr: AssetGraphData = {
      nodes: [
        {
          id: 103,
          kind: "ADDRESS",
          asset_type: "CIDR",
          display_value: "172.30.20.0/24",
          status: "DISCOVERED",
          is_managed: true,
        },
        {
          id: 102,
          kind: "HOST",
          asset_type: "HOST",
          display_value: "n8n-edge",
          status: "VERIFIED",
          is_managed: true,
          roles: ["ENTRY", "FOOTHOLD"],
          networks: ["172.30.10.0/24"],
        },
        {
          id: 104,
          kind: "ADDRESS",
          asset_type: "IP",
          display_value: "172.30.20.20",
          status: "DISCOVERED",
          is_managed: true,
          roles: ["TARGET"],
          networks: ["172.30.20.0/24"],
        },
      ],
      edges: [
        {
          id: "e-reach",
          source: 102,
          target: 104,
          relation_type: "NETWORK_REACHABLE",
        },
      ],
      tunnels: [],
      labels: {},
    };

    vi.mocked(api.get).mockResolvedValueOnce({ data: dataWithCidr });
    render(<AssetRelationGraph projectId={91} />);

    await screen.findByText("n8n-edge");
    expect(screen.getByText("172.30.20.20")).toBeInTheDocument();
    expect(screen.getByText("网段 172.30.20.0/24")).toBeInTheDocument();
    expect(screen.queryByText("外部访问面 / 入口资产")).not.toBeInTheDocument();
    // 仅有 172.30.20.20 卡片内的归属网段微章，不会再生成独立的 CIDR 节点卡片
    expect(screen.getAllByText("172.30.20.0/24")).toHaveLength(1);
  });
});
