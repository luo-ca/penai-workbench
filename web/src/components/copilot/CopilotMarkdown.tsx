// 从 CopilotChatPage 拆出的 Markdown 渲染组件（基于 SafeMarkdown 的 GFM 表格包裹 + 站内结果直达）。
import { Children, isValidElement, type ReactNode } from "react";
import { SafeMarkdown, CopyButton } from "../../ui";

export default function CopilotMarkdown({
  children,
  className,
  onResultLink,
}: {
  children?: string | null;
  className?: string;
  onResultLink?: (url: string) => void;
}) {
  if (!children) return null;
  return (
    <SafeMarkdown
      className={className}
      components={{
        a: ({ node, ...props }) => (
          <a
            {...props}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              if (onResultLink && props.href) {
                try {
                  const url = new URL(props.href, window.location.origin);
                  if (
                    url.origin === window.location.origin &&
                    url.pathname === "/chat/results"
                  ) {
                    event.preventDefault();
                    onResultLink(url.href);
                  }
                } catch {
                  // 忽略畸形链接 URL 解析失败
                }
              }
            }}
          />
        ),
        pre: ({ node, children: preChildren, ...props }) => {
          const extractText = (value: ReactNode): string =>
            Children.toArray(value)
              .map((part) =>
                typeof part === "string" || typeof part === "number"
                  ? String(part)
                  : isValidElement<{ children?: ReactNode }>(part)
                    ? extractText(part.props.children)
                    : "",
              )
              .join("");
          const firstChild = Children.toArray(preChildren)[0];
          const cls = isValidElement<{ className?: string }>(firstChild)
            ? firstChild.props.className || ""
            : "";
          const language = cls.startsWith("language-") ? cls.slice(9) : "代码";
          return (
            <div className="ws-code">
              <div className="ws-code-head">
                <span>{language}</span>
                <CopyButton
                  text={extractText(preChildren)}
                  label="代码"
                  showText
                  className="h-auto px-1.5 py-0.5 text-xs"
                />
              </div>
              <pre {...props}>{preChildren}</pre>
            </div>
          );
        },
        table: ({ node, ...props }) => (
          <div className="cp-table-wrap">
            <table {...props} />
          </div>
        ),
      }}
    >
      {children}
    </SafeMarkdown>
  );
}
