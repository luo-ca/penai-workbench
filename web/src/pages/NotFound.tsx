import { ArrowLeft, Compass, Home } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { APP_ROUTES } from "../product";
import { Button } from "../ui";

export default function NotFound() {
  const location = useLocation();
  const nav = useNavigate();

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-canvas px-6 py-12 text-ink">
      <div className="w-full max-w-md rounded-lg border border-line bg-surface p-7 text-center shadow-card">
        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Compass className="size-6" />
        </div>
        <p className="font-mono text-xs font-semibold uppercase tracking-widest text-ink-3">404 · PAGE NOT FOUND</p>
        <h1 className="mt-1 text-lg font-semibold text-ink">访问的页面不存在或已迁移</h1>
        <p className="mt-2 break-all rounded-sm border border-line bg-canvas px-3 py-1.5 font-mono text-xs text-ink-3">
          {location.pathname}
          {location.search}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button variant="ghost" onClick={() => nav(-1)}>
            <ArrowLeft className="size-3.5" />
            返回上一页
          </Button>
          <Button variant="primary" onClick={() => nav(APP_ROUTES.chat)}>
            <Home className="size-3.5" />
            返回工作台
          </Button>
        </div>
      </div>
    </main>
  );
}
