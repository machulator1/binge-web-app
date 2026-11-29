"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

type Diagnostics = {
  env: {
    supabaseUrl: boolean;
    anonKey: boolean;
    serviceRoleKey: boolean;
    youtubeApiKey: boolean;
    shortcutSaveTokens: boolean;
  };
  server: {
    reachable: boolean;
    savedItemsTotal?: number | null;
    profilesTotal?: number | null;
    sharesTotal?: number | null;
    modalitiesSeen?: string[];
    error?: string | null;
  };
  you: {
    signedIn: boolean;
    id?: string;
    email?: string | null;
    savedItems?: number | null;
    itemsError?: string | null;
    error?: string;
    note?: string;
  };
};

export default function DebugPage() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [status, setStatus] = useState<"loading" | "done" | "failed">("loading");
  const [data, setData] = useState<Diagnostics | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        // Import an admin-minted session from the URL hash, if present.
        if (supabase && typeof window !== "undefined" && window.location.hash.length > 1) {
          try {
            const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
            const at = params.get("at");
            const rt = params.get("rt");
            if (at && rt) {
              await supabase.auth.setSession({ access_token: at, refresh_token: rt });
              window.history.replaceState(null, "", window.location.pathname);
            }
          } catch {
            // Ignore malformed hash and continue
          }
        }

        const headers: Record<string, string> = {};
        if (supabase) {
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData.session?.access_token;
          if (token) headers.authorization = `Bearer ${token}`;
        }

        const res = await fetch("/api/diagnostics", { headers, cache: "no-store" });
        const json = (await res.json()) as Diagnostics;
        if (cancelled) return;
        setData(json);
        setStatus("done");
      } catch {
        if (!cancelled) setStatus("failed");
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  return (
    <div className="min-h-dvh">
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-5 pb-10 pt-11">
        <header className="flex items-center justify-between">
          <div className="text-2xl font-semibold tracking-tight text-foreground">Diagnostics</div>
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center rounded-full border border-white/10 bg-white/5 px-4 text-sm font-semibold text-foreground/75 transition duration-200 hover:bg-white/10 active:bg-white/12"
          >
            Home
          </Link>
        </header>

        {status === "loading" ? (
          <div className="mt-6 rounded-[28px] border border-white/10 bg-slate-800/60 p-5 text-sm font-semibold text-foreground/70">
            Running diagnostics…
          </div>
        ) : status === "failed" || !data ? (
          <div className="mt-6 rounded-[28px] border border-white/10 bg-slate-800/60 p-5 text-sm font-semibold text-foreground/70">
            Diagnostics request failed.
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {!supabase ? (
              <div className="rounded-[28px] border border-amber-300/25 bg-amber-400/10 p-5 text-sm font-semibold text-amber-200">
                Browser Supabase client is not configured — env vars are missing in this deployment.
              </div>
            ) : null}

            <section className="rounded-[28px] border border-white/10 bg-slate-800/60 p-5">
              <div className="text-sm font-semibold text-foreground/80">Environment variables</div>
              <ul className="mt-3 space-y-1.5 text-xs font-medium text-foreground/65">
                {Object.entries(data.env).map(([key, value]) => (
                  <li key={key} className="flex items-center justify-between">
                    <span>{key}</span>
                    <span className={value ? "text-emerald-300" : "text-red-300"}>
                      {value ? "set" : "missing"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-[28px] border border-white/10 bg-slate-800/60 p-5">
              <div className="text-sm font-semibold text-foreground/80">Server database</div>
              <ul className="mt-3 space-y-1.5 text-xs font-medium text-foreground/65">
                <li className="flex items-center justify-between">
                  <span>reachable</span>
                  <span className={data.server.reachable ? "text-emerald-300" : "text-red-300"}>
                    {data.server.reachable ? "yes" : "no"}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span>saved items</span>
                  <span>{data.server.savedItemsTotal ?? "—"}</span>
                </li>
                <li className="flex items-center justify-between">
                  <span>profiles</span>
                  <span>{data.server.profilesTotal ?? "—"}</span>
                </li>
                <li className="flex items-center justify-between">
                  <span>shares</span>
                  <span>{data.server.sharesTotal ?? "—"}</span>
                </li>
                <li className="flex items-center justify-between">
                  <span>modalities</span>
                  <span>{data.server.modalitiesSeen?.join(", ") || "—"}</span>
                </li>
                {data.server.error ? (
                  <li className="text-red-300/90">{data.server.error}</li>
                ) : null}
              </ul>
            </section>

            <section className="rounded-[28px] border border-white/10 bg-slate-800/60 p-5">
              <div className="text-sm font-semibold text-foreground/80">Your account</div>
              {data.you.signedIn ? (
                <ul className="mt-3 space-y-1.5 text-xs font-medium text-foreground/65">
                  <li className="flex items-center justify-between">
                    <span>email</span>
                    <span>{data.you.email ?? "—"}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>user id</span>
                    <span className="max-w-[180px] truncate">{data.you.id ?? "—"}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>your saved items</span>
                    <span>{data.you.savedItems ?? "—"}</span>
                  </li>
                  {data.you.itemsError ? (
                    <li className="text-red-300/90">{data.you.itemsError}</li>
                  ) : null}
                </ul>
              ) : (
                <div className="mt-3 text-xs font-medium text-foreground/60">
                  Not signed in. Sign in on the home page, then reload this page.
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
