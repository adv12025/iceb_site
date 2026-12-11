"use client";
import { useEffect, useState } from "react";
import { fetchLiveContent } from "./liveContent";

/* Start with the statically imported content (fast first paint), then replace
   it with the database copy once the browser has it. A failed or uninitialized
   backend leaves the static copy in place. */
export function useLiveContent(fallback) {
  const [content, setContent] = useState(fallback || null);

  useEffect(() => {
    let alive = true;
    fetchLiveContent()
      .then(live => { if (alive && live) setContent(live); })
      .catch(() => { /* offline or old backend: keep built-in content */ });
    return () => { alive = false; };
  }, []);

  return content || fallback;
}
