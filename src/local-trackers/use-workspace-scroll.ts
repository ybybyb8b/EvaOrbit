import { useLayoutEffect, useRef } from "react";

// Local details replace their parent in place, without a browser popstate event.
export function useWorkspaceScroll(page: string) {
  const stack = useRef<{page:string; top:number}[]>([]);
  useLayoutEffect(() => {
    const history = stack.current;
    const index = history.findIndex(item => item.page === page);
    if (index >= 0) history.splice(index + 1);
    else history.push({ page, top: history.length ? 0 : window.scrollY });
    const current = history[history.length - 1];
    const target = current.top;
    let waiting = target > 0;
    const save = () => { if (!waiting) current.top = Math.max(0, window.scrollY); };
    const stop = () => { waiting = false; observer.disconnect(); };
    const restore = () => {
      if (!waiting) return;
      const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
      window.scrollTo({ top: Math.min(max, target), behavior: "instant" });
      if (max >= target) stop();
    };
    const observer = new ResizeObserver(restore);
    if (waiting) {
      observer.observe(document.body);
      restore();
    } else window.scrollTo({ top: 0, behavior: "instant" });
    const timeout = window.setTimeout(stop, 5000);
    window.addEventListener("scroll", save, { passive:true });
    for (const event of ["wheel","pointerdown","touchstart","keydown"]) window.addEventListener(event, stop, { passive:true });
    return () => {
      window.clearTimeout(timeout);
      observer.disconnect();
      window.removeEventListener("scroll",save);
      for (const event of ["wheel","pointerdown","touchstart","keydown"]) window.removeEventListener(event,stop);
    };
  }, [page]);
}
