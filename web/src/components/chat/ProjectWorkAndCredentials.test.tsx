import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import * as credentials from "../../api/projectCredentials";
import ProjectCredentials from "./ProjectCredentials";

const clients: QueryClient[] = [];
afterEach(() => { clients.forEach((client) => client.clear()); clients.length = 0; vi.restoreAllMocks(); });
function mount(node: React.ReactNode, path = "/projects/7?tab=work") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client);
  const view = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>{node}</MemoryRouter></QueryClientProvider>);
  return { ...view, client };
}
const items = [
  { id: 1, project_id: 7, name: "维护身份", credential_type: "SSH_KEY", environment: "STAGING", username: "operator", status: "ACTIVE", applicability_note: "仅用于授权维护入口" },
  { id: 2, project_id: 7, name: "旧接口身份", credential_type: "API_KEY", environment: "TESTING", status: "DISABLED" },
];
it("does not fetch credential data without permission", () => {
  const get = vi.spyOn(credentials, "getProjectCredentials");
  mount(<ProjectCredentials projectId={7} actorId={2} canRead={false} />);
  expect(screen.getByText("尚未获得凭证使用权限")).toBeVisible();
  expect(get).not.toHaveBeenCalled();
});
it("shows material credentials and disabled references and filters by status", async () => {
  vi.spyOn(credentials, "getProjectCredentials").mockResolvedValue(items);
  mount(<ProjectCredentials projectId={7} actorId={2} canRead />);
  expect(await screen.findByText("维护身份")).toBeVisible();
  expect(screen.getByText("旧接口身份")).toBeVisible();
  expect(screen.getByText("仅用于授权维护入口")).toBeVisible();
  fireEvent.change(screen.getByLabelText("凭证状态"), { target: { value: "DISABLED" } });
  expect(screen.queryByText("维护身份")).toBeNull();
  expect(screen.getByText("旧接口身份")).toBeVisible();
});
it("removes cached credential references after access is revoked", async () => {
  const get = vi.spyOn(credentials, "getProjectCredentials").mockResolvedValue(items);
  const { client } = mount(<ProjectCredentials projectId={7} actorId={2} canRead />);
  await screen.findByText("维护身份");
  get.mockRejectedValue({ response: { status: 403, data: { detail: "凭证权限已撤销" } } });
  await act(async () => { await client.invalidateQueries({ queryKey: ["projects", 2, 7, "credentials"] }); });
  expect(await screen.findByRole("alert")).toHaveTextContent("凭证权限已撤销");
  expect(screen.queryByText("维护身份")).toBeNull();
});
