import { createContext, Suspense, useContext, useEffect, useId, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Dialog from "@radix-ui/react-dialog";
import { APP_ROUTES } from "../product";
import {
  Archive,
  ChevronDown,
  KeyRound,
  LayoutGrid,
  LogOut,
  Smartphone,
  Menu,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  SunMoon,
  X,
} from "lucide-react";
import { getBootstrap, type WorkBootstrap } from "../api/chat";
import { useAuth } from "../hooks/useAuth";
import { useTheme } from "../ui/theme";
import { Button, DropdownMenu, ErrorBoundary, Modal, Spinner, Tooltip, fmtTime, toast } from "../ui";
import { apiErrorMessage } from "../api/errors";
import ConversationHistory from "../components/chat/ConversationHistory";
import ImConnections from "../components/chat/ImConnections";
import PaneResizer from "../components/chat/PaneResizer";
import NotificationCenter, { usePendingCounts } from "../components/NotificationCenter";
import { useResizablePane } from "../hooks/useResizablePane";
import { buildChatNavGroups, formatAccountSubtitle } from "./chatNav";
import "../chat.css";
import "../workspace.css";

const WB_NAV_COLLAPSED_KEY = "penai_chat_nav_collapsed";
const WB_FUNC_NAV_OPEN_KEY = "penai_chat_func_nav_open";
const WB_SIDEBAR_WIDTH_KEY = "penai_chat_sidebar_width";

interface ShellContext {
  bootstrap: WorkBootstrap;
  refresh: () => void;
}
const Context = createContext<ShellContext | undefined>(undefined);
export const useChatShell = () => useContext(Context);
export default function ChatShell() {
  const { user, authMode, upstreamUrl, tokenInfo, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const nav = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const bootstrap = useQuery({
    queryKey: ["chat", user?.id, "bootstrap"],
    queryFn: getBootstrap,
    refetchInterval: 15000,
  });
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(WB_NAV_COLLAPSED_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [funcNavOpen, setFuncNavOpen] = useState(() => {
    try {
      return localStorage.getItem(WB_FUNC_NAV_OPEN_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const funcNavPanelId = useId();
  const [mobile, setMobile] = useState(false);
  const [browser, setBrowser] = useState<"search" | "archived">();
  const [connectionModal, setConnectionModal] = useState(false);
  const [remoteControl, setRemoteControl] = useState(false);
  const sidebarPane = useResizablePane({
    storageKey: WB_SIDEBAR_WIDTH_KEY,
    defaultWidth: 280,
    minWidth: 220,
    maxWidth: 460,
    side: "left",
    disabled: collapsed,
  });
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const pendingCounts = usePendingCounts();
  const projectRequests = pendingCounts.data?.project_requests ?? 0;
  const operationApprovals =
    (pendingCounts.data?.operation_approvals ?? 0) + (pendingCounts.data?.human_interventions ?? 0);
  useEffect(() => {
    setMobile(false);
  }, [location.pathname, location.search, location.key]);
  useEffect(() => {
    const usage = () =>
      void client.invalidateQueries({ queryKey: ["chat", user?.id] });
    const revoked = (event: Event) => {
      const id = (event as CustomEvent<number>).detail;
      client.setQueriesData<{
        pages: { items: { id: number }[]; total: number }[];
      }>({ queryKey: ["chat", user?.id, "conversations"] }, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.filter((item) => item.id !== id),
                total: Math.max(
                  0,
                  page.total -
                    Number(page.items.some((item) => item.id === id)),
                ),
              })),
            }
          : data,
      );
      usage();
    };
    window.addEventListener("chat:usage", usage);
    window.addEventListener("chat:revoked", revoked);
    return () => {
      window.removeEventListener("chat:usage", usage);
      window.removeEventListener("chat:revoked", revoked);
    };
  }, [client, user?.id]);
  useEffect(() => {
    document.body.dataset.chat = "true";
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setBrowser((current) => (current === "search" ? undefined : "search"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      delete document.body.dataset.chat;
    };
  }, []);
  const newChat = () =>
    nav("/chat", { state: { draftKey: crypto.randomUUID() } });
  const toggleFuncNav = () =>
    setFuncNavOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(WB_FUNC_NAV_OPEN_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  const navGroups = buildChatNavGroups({
    pathname: location.pathname,
    search: location.search,
    projectRequests,
    operationApprovals,
  });
  const totalPending = projectRequests + operationApprovals;
  const hasActiveFuncNav = navGroups.some((group) => group.items.some((item) => item.active));
  const accountSubtitle = formatAccountSubtitle(user);

  const renderSidebar = (isMobileDrawer: boolean) => {
    const isRail = collapsed && !isMobileDrawer;
    const newChatBtn = (
      <button aria-label="新对话" title="新对话" onClick={newChat}>
        <MessageSquarePlus size={18} />
        <span>新对话</span>
      </button>
    );
    const searchBtn = (
      <button
        aria-label="搜索对话"
        title="搜索对话 (⌘K)"
        onClick={() => {
          setMobile(false);
          setBrowser("search");
        }}
      >
        <Search size={18} />
      </button>
    );
    return (
      <>
        <div className="ws-brand-row">
          <Link to="/chat" className="ws-brand">
            <span className="ws-brand-mark">P</span>
            <span className="ws-brand-name">PenAI</span>
          </Link>
          <button
            className="ws-icon ws-desktop"
            aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
            aria-expanded={!collapsed}
            onClick={() =>
              setCollapsed((prev) => {
                const next = !prev;
                try {
                  localStorage.setItem(WB_NAV_COLLAPSED_KEY, String(next));
                } catch {
                  // ignore
                }
                return next;
              })
            }
          >
            {collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </button>
          <button
            className="ws-icon ws-mobile"
            aria-label="关闭导航"
            onClick={() => setMobile(false)}
          >
            <X size={18} />
          </button>
        </div>
        <nav className="ws-navigation" aria-label="工作台导航">
          {isRail ? (
            <>
              <Tooltip side="right" content="新对话">
                {newChatBtn}
              </Tooltip>
              <Tooltip side="right" content="搜索对话 (⌘K)">
                {searchBtn}
              </Tooltip>
            </>
          ) : (
            <>
              {newChatBtn}
              {searchBtn}
            </>
          )}
        </nav>
        {isRail ? (
          <nav className="ws-func-rail" aria-label="功能导航">
            {navGroups.map((group, groupIndex) => (
              <div key={group.id} className="ws-rail-group">
                {groupIndex > 0 && <div className="ws-rail-divider" role="separator" />}
                {group.items.map((item) => {
                  const tip = item.count
                    ? `${item.label}（${item.count} 条待处理）`
                    : item.label;
                  return (
                    <Tooltip key={item.id} side="right" content={tip}>
                      <Link
                        to={item.to}
                        className="ws-rail-link"
                        aria-label={item.label}
                        aria-current={item.active ? "page" : undefined}
                      >
                        <item.icon size={17} />
                        {!!item.count && (
                          <span className="ws-rail-dot" aria-label={`${item.count} 条待处理`} />
                        )}
                      </Link>
                    </Tooltip>
                  );
                })}
              </div>
            ))}
          </nav>
        ) : (
          <section className="ws-func-nav" aria-label="功能导航">
            <button
              type="button"
              className="ws-func-nav-toggle"
              aria-expanded={funcNavOpen}
              aria-controls={funcNavPanelId}
              onClick={toggleFuncNav}
            >
              <LayoutGrid size={15} className="ws-func-nav-icon" />
              <span className="ws-func-nav-title">功能导航</span>
              <span className="ws-func-nav-trailing">
                {!funcNavOpen && totalPending > 0 && (
                  <span className="ws-nav-badge" aria-label={`${totalPending} 条待处理`}>
                    {totalPending}
                  </span>
                )}
                {!funcNavOpen && totalPending === 0 && hasActiveFuncNav && (
                  <span className="ws-nav-active-dot" aria-hidden="true" />
                )}
                <ChevronDown
                  size={14}
                  className={`ws-func-nav-chevron${funcNavOpen ? " is-open" : ""}`}
                />
              </span>
            </button>
            {funcNavOpen && (
              <div id={funcNavPanelId} className="ws-func-nav-groups">
                {navGroups.map((group) => (
                  <div key={group.id} className={`ws-func-group is-${group.id}`}>
                    <div className="ws-func-group-title">{group.label}</div>
                    {group.items.map((item) => (
                      <Link
                        key={item.id}
                        to={item.to}
                        className="ws-func-link"
                        aria-current={item.active ? "page" : undefined}
                        onClick={() => setMobile(false)}
                      >
                        <item.icon size={15} className="ws-func-link-icon" />
                        <span className="ws-func-link-label">{item.label}</span>
                        {!!item.count && (
                          <span className="ws-nav-badge" aria-label={`${item.count} 条待处理`}>
                            {item.count}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        <ConversationHistory
          projects={bootstrap.data?.projects}
          onOpenArchive={() => { setMobile(false); setBrowser("archived"); }}
          onSelect={() => {
            setMobile(false);
          }}
        />
        <div className="ws-account flex items-center gap-1.5">
          <div className="flex-1 min-w-0">
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  className="ws-account-trigger"
                  aria-label="账户菜单"
                  title={user?.username}
                >
                  <span className="ws-avatar">
                    {user?.username.slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <strong>{user?.username}</strong>
                    <small>{accountSubtitle}</small>
                  </span>
                  <ChevronDown size={15} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content className="ws-popover" align="start" side="top">
                <DropdownMenu.Label>工作台连接与偏好</DropdownMenu.Label>
                <DropdownMenu.Item
                  onSelect={() => {
                    setMobile(false);
                    setConnectionModal(true);
                  }}
                >
                  <KeyRound />
                  连接与令牌信息
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => nav("/chat?view=access")}>
                  <ShieldCheck />
                  权限与额度
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => {
                    setMobile(false);
                    setRemoteControl(true);
                  }}
                >
                  <Smartphone />
                  手机控制
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => {
                    setMobile(false);
                    setBrowser("archived");
                  }}
                >
                  <Archive />
                  归档对话
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Label>
                  <SunMoon className="inline size-3" /> 外观
                </DropdownMenu.Label>
                {(
                  [
                    ["system", "跟随系统"],
                    ["light", "浅色"],
                    ["dark", "深色"],
                  ] as const
                ).map(([key, label]) => (
                  <DropdownMenu.Item
                    key={key}
                    role="menuitemradio"
                    aria-checked={theme === key}
                    onSelect={() => setTheme(key)}
                  >
                    {label}
                    {theme === key && <span className="ml-auto">✓</span>}
                  </DropdownMenu.Item>
                ))}
                {authMode === "multi_user" && (
                  <>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item
                      destructive
                      onSelect={() => {
                        void logout()
                          .then(() => nav(APP_ROUTES.connect))
                          .catch((error) =>
                            toast.error(
                              apiErrorMessage(error, "断开时连接中断，本地会话已清除"),
                            ),
                          );
                      }}
                    >
                      <LogOut />
                      断开连接 / 切换令牌
                    </DropdownMenu.Item>
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
          <NotificationCenter />
        </div>
      </>
    );
  };
  return (
    <div
      className={`wb-root ws-root${collapsed ? " is-collapsed" : ""}`}
      data-workspace-theme="neutral"
    >
      <a
        href="#wb-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-sm focus:bg-surface focus:px-3 focus:py-1.5 focus:text-xs focus:font-medium focus:text-ink focus:shadow-md focus:ring-2 focus:ring-accent"
      >
        跳转到主内容
      </a>
      <aside
        className="ws-sidebar ws-desktop print:hidden"
        style={collapsed ? undefined : { width: sidebarPane.width }}
      >
        {renderSidebar(false)}
      </aside>
      {!collapsed && (
        <PaneResizer
          className="ws-desktop print:hidden"
          label="调节左侧历史栏宽度"
          value={sidebarPane.width}
          min={sidebarPane.minWidth}
          max={sidebarPane.maxWidth}
          resizing={sidebarPane.resizing}
          {...sidebarPane.resizerProps}
        />
      )}
      <Dialog.Root open={mobile} onOpenChange={setMobile}>
        <Dialog.Portal>
          <Dialog.Overlay className="ws-nav-overlay" />
          <Dialog.Content
            className="ws-sidebar ws-mobile-nav"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              mobileTrigger.current?.focus();
            }}
          >
            <Dialog.Title className="sr-only">工作台导航</Dialog.Title>
            <Dialog.Description className="sr-only">
              切换对话、项目与工作成果
            </Dialog.Description>
            {renderSidebar(true)}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <main id="wb-main-content" tabIndex={-1} className="wb-main ws-main outline-none">
        <div className="ws-mobile-bar print:hidden">
          <button
            ref={mobileTrigger}
            className="ws-icon"
            aria-label="打开导航"
            onClick={() => setMobile(true)}
          >
            <Menu size={20} />
          </button>
          <span>PenAI</span>
          <div className="flex items-center gap-1">
            <NotificationCenter />
            <button className="ws-icon" aria-label="新对话" onClick={newChat}>
              <MessageSquarePlus size={20} />
            </button>
          </div>
        </div>
        {bootstrap.isPending ? (
          <div className="wb-start">
            <Spinner />
            正在加载你的工作台
          </div>
        ) : bootstrap.error && !bootstrap.data ? (
          <div className="wb-start">
            <p role="alert">
              {apiErrorMessage(bootstrap.error, "工作台读取失败")}
            </p>
            <Button onClick={() => void bootstrap.refetch()}>重新加载</Button>
          </div>
        ) : (
          bootstrap.data && (
            <Context.Provider
              value={{
                bootstrap: bootstrap.data,
                refresh: () => {
                  void bootstrap.refetch();
                },
              }}
            >
              <ErrorBoundary resetKey={location.pathname} homeHref={APP_ROUTES.chat} homeLabel="返回工作台" compact>
                <Suspense fallback={<div role="status" className="p-6 text-sm text-ink-3">正在加载页面…</div>}>
                  <Outlet />
                </Suspense>
              </ErrorBoundary>
            </Context.Provider>
          )
        )}
      </main>
      <Modal
        open={connectionModal}
        onOpenChange={setConnectionModal}
        title="工作台连接与令牌信息"
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2">
            {authMode === "multi_user" && (
              <Button
                variant="danger"
                onClick={() => {
                  setConnectionModal(false);
                  void logout().then(() => nav(APP_ROUTES.connect));
                }}
              >
                断开并切换令牌
              </Button>
            )}
            <Button variant="primary" onClick={() => setConnectionModal(false)}>
              关闭
            </Button>
          </div>
        }
      >
        <dl className="flex flex-col gap-2.5 text-xs">
          <div className="flex items-center justify-between border-b border-line pb-2">
            <dt className="text-ink-3">连接模式</dt>
            <dd className="font-medium text-ink">
              {authMode === "single_token" ? "单令牌固定模式" : "多用户令牌模式"}
            </dd>
          </div>
          <div className="flex items-center justify-between border-b border-line pb-2">
            <dt className="text-ink-3">当前用户</dt>
            <dd className="font-medium text-ink">{user?.username || "-"}</dd>
          </div>
          {upstreamUrl && (
            <div className="flex items-center justify-between gap-4 border-b border-line pb-2">
              <dt className="shrink-0 text-ink-3">PenAI Core 地址</dt>
              <dd className="break-all text-right font-mono text-ink">{upstreamUrl}</dd>
            </div>
          )}
          {tokenInfo && (
            <>
              <div className="flex items-center justify-between border-b border-line pb-2">
                <dt className="text-ink-3">令牌名称</dt>
                <dd className="font-medium text-ink">{tokenInfo.name}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-line pb-2">
                <dt className="text-ink-3">令牌前缀</dt>
                <dd className="font-mono text-ink">{tokenInfo.token_prefix}…</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-3">过期时间</dt>
                <dd className="text-ink">
                  {tokenInfo.expires_at ? fmtTime(tokenInfo.expires_at) : "永不过期"}
                </dd>
              </div>
            </>
          )}
        </dl>
      </Modal>
      <ImConnections open={remoteControl} onOpenChange={setRemoteControl} />
      <Dialog.Root
        open={!!browser}
        onOpenChange={(open) => {
          if (!open) setBrowser(undefined);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="ws-dialog-overlay" />
          <Dialog.Content className="ws-search-dialog ws-popover">
            <div className="ws-dialog-heading">
              <Dialog.Title>
                {browser === "archived" ? "归档对话" : "搜索对话"}
              </Dialog.Title>
              <Dialog.Close className="ws-icon" aria-label="关闭搜索">
                <X size={18} />
              </Dialog.Close>
            </div>
            <Dialog.Description className="sr-only">
              搜索会话标题及消息正文，或恢复归档记录。
            </Dialog.Description>
            {browser && (
              <ConversationHistory
                key={browser}
                browser
                archived={browser === "archived"}
                projects={bootstrap.data?.projects}
                onSelect={() => {
                  setBrowser(undefined);
                  setMobile(false);
                }}
              />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
