import { useLayoutEffect, useRef, useState } from "react";
import { loadOlderMessages } from "../../context/ChatStore";
import { apiErrorMessage } from "../../api/errors";
import { toast } from "../../ui";

export default function useConversationScroll(conversationId: number | undefined, oldestMessageId: number | undefined, version: string, entries: [string, string][]) {
  const listRef = useRef<HTMLDivElement>(null);
  const previousEntries = useRef(new Map<string, string>());
  const unreadTarget = useRef<HTMLElement | null>(null);
  const nearEnd = useRef(true);
  const lastScrollTop = useRef(0);
  const anchor = useRef<{ height: number; top: number; oldest?: number }>();
  const [unread, setUnread] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  function jumpToLatest() {
    unreadTarget.current = null;
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    nearEnd.current = true;
    setUnread(false);
  }

  function showUpdate() {
    if (unreadTarget.current?.isConnected) {
      unreadTarget.current.scrollIntoView({ block: "center" });
      unreadTarget.current = null;
      setUnread(false);
    } else jumpToLatest();
  }

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    function deliveryUpdated(event: Event) {
      if (nearEnd.current) jumpToLatest();
      else if (!anchor.current && event.target instanceof HTMLElement) {
        unreadTarget.current = event.target;
        setUnread(true);
      }
    }
    list.addEventListener("chat:delivery-updated", deliveryUpdated);
    return () => list.removeEventListener("chat:delivery-updated", deliveryUpdated);
  }, [conversationId]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const previous = previousEntries.current;
    previousEntries.current = new Map(entries);
    const changed = entries.find(([id, value]) => previous.has(id) && previous.get(id) !== value);
    const target = changed ? document.getElementById(changed[0]) : null;
    if (anchor.current && oldestMessageId !== anchor.current.oldest) {
      list.scrollTop = anchor.current.top + list.scrollHeight - anchor.current.height;
      lastScrollTop.current = list.scrollTop;
      anchor.current = undefined;
      return;
    }
    if (target && (!nearEnd.current || target.getBoundingClientRect().bottom < list.getBoundingClientRect().top)) {
      unreadTarget.current = target;
      setUnread(true);
    } else if (nearEnd.current) jumpToLatest();
    else setUnread(true);
  }, [version, oldestMessageId]);

  useLayoutEffect(() => {
    if (!loadingOlder) anchor.current = undefined;
  }, [loadingOlder]);

  function onScroll() {
    const list = listRef.current;
    if (!list) return;
    const distance = list.scrollHeight - list.scrollTop - list.clientHeight;
    if (list.scrollTop < lastScrollTop.current && distance > 40) nearEnd.current = false;
    else nearEnd.current = distance < 80;
    lastScrollTop.current = list.scrollTop;
    if (nearEnd.current) setUnread(false);
  }

  async function loadOlder() {
    if (!conversationId || loadingOlder) return;
    const list = listRef.current;
    if (list) anchor.current = { height: list.scrollHeight, top: list.scrollTop, oldest: oldestMessageId };
    setLoadingOlder(true);
    try {
      await loadOlderMessages(conversationId);
    } catch (error) {
      anchor.current = undefined;
      toast.error(apiErrorMessage(error, "加载历史消息失败"));
    } finally {
      setLoadingOlder(false);
    }
  }

  return { listRef, unread, loadingOlder, showUpdate, jumpToLatest, onScroll, loadOlder };
}
