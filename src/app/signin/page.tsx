"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

export default function SignInPage() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [status, setStatus] = useState<"working" | "failed">("working");

  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (!supabase || typeof window === "undefined") {
        if (!cancelled) setStatus("failed");
        return;
      }

      try {
        const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const at = params.get("at");
        const rt = params.get("rt");
        if (!at || !rt) {
          if (!cancelled) setStatus("failed");
          return;
        }

        const { error } = await supabase.auth.setSession({
          access_token: at,
          refresh_token: rt,
        });
        if (error) {
          if (!cancelled) setStatus("failed");
          return;
        }

        window.location.href = "/library";
      } catch {
        if (!cancelled) setStatus("failed");
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background text-foreground">
      <p className="text-sm font-semibold text-foreground/60">
        {status === "working" ? "Signing you in…" : "Sign-in link invalid or expired."}
      </p>
    </main>
  );
}
