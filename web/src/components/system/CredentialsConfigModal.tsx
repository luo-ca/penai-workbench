import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useQuery } from "@tanstack/react-query";
import { imBotsApi, type ImBot, type SupportedEvent } from "../../api/imBots";
import { getBootstrap } from "../../api/chat";
import { apiErrorMessage } from "../../api/errors";
import { Button, ConfirmButton, Field, Input, Modal, Switch, toast } from "../../ui";
import { getImBotIcon } from "./ImBotIcons";
import { CheckCircle2 } from "lucide-react";

interface Props {
  bot: ImBot | null;
  open: boolean;
  events: SupportedEvent[];
  onClose: () => void;
  onSuccess: () => void;
}
const guides: Record<string, string> = {
  wecom: "https://www.codebuddy.cn/docs/workbuddy/Wecom-Guide",
  feishu: "https://open.feishu.cn/app",
  dingtalk: "https://open-dev.dingtalk.com/",
  qq: "https://q.qq.com/",
  wechat: "https://github.com/Tencent/openclaw-weixin",
};
export default function CredentialsConfigModal({
  bot,
  open,
  events,
  onClose,
  onSuccess,
}: Props) {
  const [appId, setAppId] = useState("");
  const [secret, setSecret] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [replyContent, setReplyContent] = useState(true);
  const [projects, setProjects] = useState<number[] | null>(null);
  const [groupChatsText, setGroupChatsText] = useState("");
  const [manual, setManual] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [qr, setQr] = useState<{
    id: string;
    qr_code_value: string;
    interval: number;
    expires_in: number;
  } | null>(null);
  const [phase, setPhase] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [pairCode, setPairCode] = useState("");
  const [changing, setChanging] = useState(false);
  const bootstrap = useQuery({
    queryKey: ["im-connection-projects"],
    queryFn: getBootstrap,
    enabled: open && advanced,
  });
  useEffect(() => {
    if (!bot || !open) return;
    setAppId(bot.config_mode === "native" ? bot.app_id : "");
    setSecret("");
    setSelected(bot.events);
    setReplyContent(bot.extra_config.reply_content !== false);
    setProjects((bot.extra_config.project_ids as number[] | null) ?? null);
    const rawGroups = (bot.extra_config.group_chats as Record<string, number> | undefined) ?? {};
    setGroupChatsText(
      Object.entries(rawGroups)
        .map(([cid, pid]) => `${cid}=${pid}`)
        .join("\n"),
    );
    setManual(false);
    setAdvanced(false);
    setError("");
    setQr(null);
    setPhase("");
    setPairCode("");
    setChanging(false);
  }, [bot?.id, open]);
  useEffect(() => {
    if (
      !open ||
      !qr ||
      ["CONNECTED", "DENIED", "EXPIRED", "ALREADY_BOUND"].includes(phase)
    )
      return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await imBotsApi.poll(qr.id);
        if (!active) return;
        setPhase(result.status);
        setError("");
        if (result.status === "CONNECTED") {
          onSuccess();
          toast.success("授权完成，机器人正在建立连接");
          return;
        }
      } catch (e) {
        if (active) setError(apiErrorMessage(e, "连接状态查询失败"));
      }
      if (active) timer = setTimeout(poll, qr.interval * 1000);
    };
    timer = setTimeout(poll, qr.interval * 1000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    open,
    qr,
    ["CONNECTED", "DENIED", "EXPIRED", "ALREADY_BOUND"].includes(phase),
  ]);
  if (!bot) return null;
  const scan = ["wechat", "feishu"].includes(bot.bot_type) && !manual;
  const connected = bot.connection?.status === "CONNECTED";
  const act = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    setError("");
    try {
      await action();
      if (success) toast.success(success);
      onSuccess();
    } catch (e) {
      setError(apiErrorMessage(e, "连接失败"));
    } finally {
      setBusy(false);
    }
  };
  const begin = () =>
    act(async () => {
      const result = await imBotsApi.connect(bot.bot_type);
      setQr(result);
      setPhase("WAITING");
    });
  const parseGroupChats = (): Record<string, number> => {
    const mapped: Record<string, number> = {};
    for (const line of groupChatsText.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const [cid, pidRaw] = trimmed.split("=").map((s) => s.trim());
      const pid = Number(pidRaw);
      if (!cid || !Number.isInteger(pid) || pid < 1) {
        throw new Error(`协作群配置格式无效：${trimmed}，请使用 群ID=项目编号`);
      }
      mapped[cid] = pid;
    }
    return mapped;
  };
  const save = () =>
    act(async () => {
      await imBotsApi.update(bot.bot_type, {
        config_mode: "native",
        app_id: appId.trim(),
        secret: secret || undefined,
        enabled: true,
        webhook_url: "",
        events: selected,
        extra_config: {
          callback_enabled: true,
          reply_content: replyContent,
          project_ids: projects,
          group_chats: parseGroupChats(),
        },
      });
      setSecret("");
    }, "凭证已保存，正在建立连接");
  const stateLabels: Record<string, string> = {
    WAITING: "请使用手机扫码并确认授权",
    SCANNED: "已扫码，请在手机上确认",
    NEED_VERIFICATION: "请填写手机上显示的验证码",
    CONNECTED: "授权完成，正在连接机器人",
    DENIED: "授权已取消，请重新连接",
    EXPIRED: "二维码已过期，请刷新",
    ALREADY_BOUND: "此机器人已绑定，请使用已有连接或在微信解绑后重试",
  };
  return (
    <Modal
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={`连接${bot.name}`}
      size="lg"
    >
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          {getImBotIcon(bot.bot_type, "size-12")}
          <div>
            <h3 className="font-semibold text-ink">
              在
              {bot.bot_type === "wecom"
                ? "企业微信"
                : bot.name.replace("机器人", "")}
              里使用 Copilot
            </h3>
            <p className="mt-1 text-sm text-ink-3">
              直接发消息、接收回复和通知，确认项目及高危操作审批。
            </p>
          </div>
        </div>
        {connected && (
          <section
            role="status"
            aria-live="polite"
            className="flex items-start gap-3 rounded-lg border border-emerald-400 bg-emerald-50 p-4 text-emerald-800 dark:bg-emerald-950/20"
          >
            <CheckCircle2 className="mt-0.5 size-6 shrink-0" />
            <div className="flex-1 space-y-1">
              <h4 className="font-semibold">{bot.name}已连接</h4>
              <p className="text-sm">
                {bot.connection?.paired
                  ? "已绑定本人账号，现在可以回到手机私聊 Copilot。"
                  : "连接正常，首次私聊后请完成下方账号配对。"}
              </p>
              {bot.connection?.conversation_id && (
                <p className="text-xs">
                  当前会话 #{bot.connection.conversation_id}
                </p>
              )}
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setChanging(!changing)}
            >
              {changing ? "取消更换" : "更换账号"}
            </Button>
          </section>
        )}
        {bot.connection?.error && (
          <p role="alert" className="text-sm text-danger">
            {bot.connection.error}
          </p>
        )}
        {bot.config_mode === "native" && bot.is_configured && !bot.enabled && (
          <Button
            disabled={busy}
            onClick={() =>
              void act(
                () => imBotsApi.update(bot.bot_type, { enabled: true }),
                "正在重新连接",
              )
            }
          >
            使用已保存的凭据重新连接
          </Button>
        )}
        {(!connected || changing) &&
          (scan ? (
            <section className="space-y-4 border-y border-line py-5">
              {!qr ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-medium">扫码连接</h4>
                    <p className="mt-1 text-xs text-ink-3">
                      {bot.bot_type === "feishu"
                        ? "使用飞书扫码，确认创建机器人后自动保存应用凭证。"
                        : "使用微信扫码，在手机上确认连接后自动保存凭证。"}
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={() => void begin()}
                  >
                    {busy ? "正在获取二维码…" : "扫码连接"}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-5">
                  <div className="rounded-lg bg-white p-3">
                    {qr.qr_code_value.startsWith("data:image/") ? (
                      <img
                        src={qr.qr_code_value}
                        alt="平台授权二维码"
                        className="size-44"
                      />
                    ) : (
                      <QRCodeSVG value={qr.qr_code_value} size={176} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-3">
                    <p role="status" className="text-sm">
                      {stateLabels[phase] || phase}
                    </p>
                    <p className="text-xs text-ink-3">
                      在手机确认授权后自动连接。
                    </p>
                    {phase === "NEED_VERIFICATION" && (
                      <>
                        <Input
                          aria-label="手机验证码"
                          value={verifyCode}
                          onChange={(e) => setVerifyCode(e.target.value)}
                        />
                        <Button
                          disabled={busy || !verifyCode}
                          onClick={() =>
                            void act(async () => {
                              const r = await imBotsApi.poll(qr.id, verifyCode);
                              setPhase(r.status);
                            })
                          }
                        >
                          提交验证码
                        </Button>
                      </>
                    )}
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void begin()}
                    >
                      刷新二维码
                    </Button>
                  </div>
                </div>
              )}
              {bot.bot_type === "feishu" && (
                <button
                  type="button"
                  className="text-xs text-ink-3 underline"
                  onClick={() => {
                    setManual(true);
                    setQr(null);
                  }}
                >
                  已有机器人？使用应用 ID 连接
                </button>
              )}
            </section>
          ) : (
            <section className="space-y-4 border-y border-line py-5">
              <p className="text-sm leading-relaxed text-ink-3">
                {bot.bot_type === "wecom"
                  ? "在企业微信创建「API 模式」智能机器人并选择长连接，复制 Bot ID 和 Secret。"
                  : bot.bot_type === "dingtalk"
                    ? "在钉钉开放平台创建机器人并启用 Stream 模式，复制 Client ID 和 Client Secret。"
                    : bot.bot_type === "qq"
                      ? "在 QQ 开放平台创建机器人，复制 App ID 和 App Secret。"
                      : "填写已有飞书机器人的应用凭证，并在开放平台启用机器人和长连接事件订阅。"}{" "}
                <a
                  href={guides[bot.bot_type]}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent underline"
                >
                  打开配置指南
                </a>
              </p>
              <Field
                label={
                  bot.bot_type === "wecom" ? "Bot ID" : "App ID / Client ID"
                }
              >
                <Input
                  aria-label="机器人 ID"
                  value={appId}
                  onChange={(e) => setAppId(e.target.value)}
                  autoComplete="off"
                />
              </Field>
              <Field label="Secret">
                <Input
                  aria-label="机器人 Secret"
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder={
                    bot.config_mode === "native" && bot.has_secret
                      ? "已保存，留空保留"
                      : "粘贴机器人 Secret"
                  }
                  autoComplete="new-password"
                />
              </Field>
              <Button
                variant="primary"
                disabled={
                  busy ||
                  !appId.trim() ||
                  !(secret || (bot.config_mode === "native" && bot.has_secret))
                }
                onClick={() => void save()}
              >
                {busy ? "正在连接…" : "连接机器人"}
              </Button>
            </section>
          ))}
        {!bot.connection?.paired && (
          <section className="space-y-3">
            <h4 className="text-sm font-medium">首次配对</h4>
            <p className="text-xs leading-relaxed text-ink-3">
              首次私聊时如收到配对码，请在这里确认，再重新发送需求。
            </p>
            <div className="flex gap-2">
              <Input
                aria-label="IM 配对码"
                value={pairCode}
                onChange={(e) => setPairCode(e.target.value.toUpperCase())}
                placeholder="输入机器人发来的配对码"
                maxLength={100}
              />
              <Button
                disabled={busy || pairCode.trim().length < 8}
                onClick={() =>
                  void act(async () => {
                    await imBotsApi.pair(bot.bot_type, pairCode.trim());
                    setPairCode("");
                  }, "账号配对成功，可直接私聊 Copilot")
                }
              >
                确认配对
              </Button>
            </div>
          </section>
        )}
        <button
          type="button"
          aria-expanded={advanced}
          className="text-sm text-ink-3"
          onClick={() => setAdvanced(!advanced)}
        >
          {advanced ? "收起设置" : "更多设置：回复内容、项目范围、通知"}
        </button>
        {advanced && (
          <div className="space-y-5 border-t border-line pt-4">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>将 Copilot 回复正文同步到本人 IM 私聊</span>
              <Switch
                aria-label="同步回复正文"
                checked={replyContent}
                onCheckedChange={setReplyContent}
              />
            </label>
            <Field label="项目访问范围">
              <select
                aria-label="项目访问范围"
                value={projects === null ? "all" : "selected"}
                onChange={(e) =>
                  setProjects(e.target.value === "all" ? null : [])
                }
                className="w-full rounded-md border border-line bg-surface p-2 text-sm"
              >
                <option value="all">各账号已授权的全部项目</option>
                <option value="selected">仅指定项目</option>
              </select>
            </Field>
            {projects !== null && (
              <div className="space-y-2">
                {bootstrap.data?.projects.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={projects.includes(p.id)}
                      onChange={(e) =>
                        setProjects(
                          e.target.checked
                            ? [...projects, p.id]
                            : projects.filter((id) => id !== p.id),
                        )
                      }
                    />
                    {p.name}
                  </label>
                ))}
                {bootstrap.isError && (
                  <p role="alert">{apiErrorMessage(bootstrap.error)}</p>
                )}
              </div>
            )}
            {["wecom", "feishu", "dingtalk"].includes(bot.bot_type) && (
              <Field label="受控项目协作群白名单（可选，每行：群ID=项目编号）">
                <textarea
                  aria-label="受控项目协作群白名单"
                  rows={2}
                  value={groupChatsText}
                  onChange={(e) => setGroupChatsText(e.target.value)}
                  placeholder="例如：oc_xxx=12（仅白名单群内 @机器人 可执行只读查询）"
                  className="w-full rounded-md border border-line bg-surface p-2 text-xs"
                />
              </Field>
            )}
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">通知订阅</legend>
              {events.map((event) => (
                <label
                  key={event.key}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(event.key)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, event.key]
                          : selected.filter((key) => key !== event.key),
                      )
                    }
                  />
                  {event.name}
                </label>
              ))}
            </fieldset>
            <Button
              disabled={busy || !bot.is_configured}
              onClick={() =>
                void act(
                  () =>
                    imBotsApi.update(bot.bot_type, {
                      events: selected,
                      extra_config: {
                        reply_content: replyContent,
                        project_ids: projects,
                        group_chats: parseGroupChats(),
                      },
                    }),
                  "设置已保存",
                )
              }
            >
              保存设置
            </Button>
            {bot.is_configured && (
              <ConfirmButton
                variant="danger"
                disabled={busy}
                confirm={{
                  title: `断开${bot.name}连接？`,
                  description: "断开后将停止接收与发送该机器人的消息及审批通知，可随时重新连接。",
                  confirmText: "断开连接",
                  danger: true,
                }}
                onConfirm={() =>
                  act(
                    () => imBotsApi.update(bot.bot_type, { enabled: false }),
                    "机器人已断开",
                  )
                }
              >
                断开连接
              </ConfirmButton>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <p className="text-xs text-ink-3">
          对话、审批和结果仅发送到已绑定账号的私人会话；权限与 PenAI 保持一致。
        </p>
      </div>
    </Modal>
  );
}
