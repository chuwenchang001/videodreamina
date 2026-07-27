"use client";

// 部署后自愈:每次 next build 后,旧的 JS chunk 文件名 / Server Action id 都会失效。
// 重新部署前就打开着页面的浏览器标签,再交互时会去加载已不存在的旧资源,浏览器报
// ChunkLoadError / "Failed to find Server Action" / Failed to fetch dynamically imported module。
// 这里全局兜底:只在「明确是旧资源失效」时自动整页刷新一次(带防循环标记),让用户无感恢复。
// 注意:不拦截普通的 fetch "Failed to fetch"(那多是真实网络抖动),避免误刷丢掉用户输入。
import { useEffect } from "react";

const RELOAD_FLAG = "vd_deploy_reload";

// 仅匹配「旧部署资源失效」类错误,不含普通网络错误。
function isStaleDeployError(msg: string | undefined | null): boolean {
  if (!msg) return false;
  return /ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk|dynamically imported module|importing a module script failed|Failed to find Server Action/i.test(
    msg
  );
}

export default function DeployRecovery() {
  useEffect(() => {
    const reloadOnce = (reason: string) => {
      try {
        // 防循环:刷新过一次后若仍报错,不再继续刷,避免死循环(罕见,留给用户手动处理)。
        if (sessionStorage.getItem(RELOAD_FLAG)) return;
        sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
      } catch {
        /* sessionStorage 不可用时仍刷新一次 */
      }
      console.warn("[deploy-recovery] 检测到旧部署资源失效,自动刷新:", reason);
      window.location.reload();
    };

    const onError = (e: ErrorEvent) => {
      // 1) JS 运行时错误(ChunkLoadError 等)
      const errName = (e?.error as { name?: string } | undefined)?.name;
      const msg = errName === "ChunkLoadError" ? "ChunkLoadError" : e?.message || (e?.error as { message?: string } | undefined)?.message;
      if (isStaleDeployError(msg)) return reloadOnce(msg || "error");
      // 2) 资源加载失败(<script>/<link> 404),仅限 Next 静态产物
      const t = e?.target as (HTMLScriptElement & HTMLLinkElement) | null;
      const url = t && (t.tagName === "SCRIPT" || t.tagName === "LINK") ? t.src || t.href || "" : "";
      if (url && /\/_next\/static\//.test(url)) reloadOnce("stale asset 404: " + url);
    };

    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e?.reason as { name?: string; message?: string } | string | undefined;
      const msg = typeof r === "string" ? r : r?.name === "ChunkLoadError" ? "ChunkLoadError" : r?.message;
      if (isStaleDeployError(msg)) reloadOnce(msg || "unhandledrejection");
    };

    // capture=true:资源加载错误不冒泡,必须在捕获阶段监听。
    window.addEventListener("error", onError, true);
    window.addEventListener("unhandledrejection", onRejection);

    // 若是上次因错误刷新过来的:页面这次正常起来了 → 延迟清掉标记,让下一次部署仍能自动恢复一次。
    let clearTid: ReturnType<typeof setTimeout> | undefined;
    try {
      if (sessionStorage.getItem(RELOAD_FLAG)) {
        clearTid = setTimeout(() => {
          try { sessionStorage.removeItem(RELOAD_FLAG); } catch { /* noop */ }
        }, 8000);
      }
    } catch {
      /* noop */
    }

    return () => {
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onRejection);
      if (clearTid) clearTimeout(clearTid);
    };
  }, []);

  return null;
}
