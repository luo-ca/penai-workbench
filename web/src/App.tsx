import { lazy, Suspense, type ReactNode } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { ThemeProvider } from "./ui/theme";
import { QueryProvider } from "./ui/query";
import { ConfirmProvider } from "./ui/ConfirmDialog";
import { TooltipProvider } from "./ui/Tooltip";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { ErrorState } from "./ui/ErrorState";
import { Button } from "./ui/Button";
import { PenaiToaster } from "./ui/toaster";
import ConfigurationReview from "./components/ConfigurationReview";
import { APP_ROUTES } from "./product";

const Connect = lazy(() => import("./pages/Connect"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Chat = lazy(() => import("./pages/Chat"));
const TaskDetail = lazy(() => import("./pages/TaskDetail"));
const McpServices = lazy(() => import("./pages/McpServices"));
const SkillLibraryPage = lazy(() => import("./pages/SkillLibrary"));
const ChatShell = lazy(() => import("./shell/ChatShell"));
const ProjectManagement = lazy(() => import("./pages/ProjectManagement"));
const ReportReader = lazy(() => import("./pages/ReportReader"));
const VulnerabilityDetail = lazy(() => import("./pages/VulnerabilityDetail"));
const MobilePortal = lazy(() => import("./pages/MobilePortal"));
const OperationApprovals = lazy(() => import("./pages/OperationApprovals"));

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, authError, retryAuth, authMode, logout } = useAuth();
  const location = useLocation();
  const nav = useNavigate();
  if (loading) return <div role="status" className="p-7 text-sm text-ink-3">正在验证连接状态…</div>;
  if (authError && !user) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState
          title="工作台连接校验失败"
          error={authError}
          onRetry={retryAuth ? () => void retryAuth() : undefined}
        />
        {authMode === "multi_user" && (
          <div className="mt-2 flex justify-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                void logout().finally(() => {
                  nav(APP_ROUTES.connect, { replace: true });
                });
              }}
            >
              切换服务地址 / 重新连接
            </Button>
          </div>
        )}
      </div>
    );
  }
  if (!user) {
    const target = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate
        to={`${APP_ROUTES.connect}?returnTo=${encodeURIComponent(target)}`}
        replace
      />
    );
  }
  return <>{children}</>;
}

function CopilotRedirect() {
  const { conversationId } = useParams();
  return (
    <Navigate
      to={conversationId ? `/chat/conversations/${conversationId}` : "/chat"}
      replace
    />
  );
}

function ChatTaskDetail() {
  return <TaskDetail readOnly />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <QueryProvider>
            <TooltipProvider>
              <ConfirmProvider>
                <ConfigurationReview />
                <Suspense
                  fallback={
                    <div role="status" aria-live="polite" className="p-6 text-sm text-ink-3">
                      正在加载页面…
                    </div>
                  }
                >
                  <Routes>
                    <Route path="/" element={<Navigate to={APP_ROUTES.chat} replace />} />
                    <Route path="/login" element={<Navigate to={APP_ROUTES.connect} replace />} />
                    <Route path="/chat/login" element={<Navigate to={APP_ROUTES.connect} replace />} />
                    <Route path={APP_ROUTES.connect} element={<Connect />} />
                    <Route element={<RequireAuth><ChatShell /></RequireAuth>}>
                      <Route path="/chat" element={<Chat />} />
                      <Route path="/chat/results" element={<Chat />} />
                      <Route path={APP_ROUTES.chatSkills} element={<SkillLibraryPage />} />
                      <Route path={APP_ROUTES.chatMcp} element={<McpServices />} />
                      <Route path="/chat/execution-runs/:id" element={<ChatTaskDetail />} />
                      <Route path="/chat/conversations/:conversationId" element={<Chat />} />
                      <Route path="/projects/:id" element={<ProjectManagement />} />
                      <Route path="/projects" element={<ProjectManagement />} />
                      <Route path="/operation-approvals" element={<OperationApprovals />} />
                      <Route path="/reports/:taskId" element={<ReportReader />} />
                      <Route path="/vulnerabilities/:id" element={<VulnerabilityDetail />} />
                      <Route path="/mcp" element={<McpServices />} />
                      <Route path="/skills" element={<SkillLibraryPage />} />
                      <Route path="/experiences" element={<Navigate to="/skills" replace />} />
                    </Route>
                    <Route path="/mobile" element={<RequireAuth><MobilePortal /></RequireAuth>} />
                    <Route path="/copilot" element={<CopilotRedirect />} />
                    <Route path="/copilot/:conversationId" element={<CopilotRedirect />} />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
                <PenaiToaster />
              </ConfirmProvider>
            </TooltipProvider>
          </QueryProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
