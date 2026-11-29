import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSupabaseServerClient, getSupabaseServiceClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getBearerToken(req: Request) {
  const h = req.headers.get("authorization") ?? "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m?.[1]?.trim() ?? null;
}

export async function GET(req: Request) {
  const env = {
    supabaseUrl: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    anonKey: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    serviceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    youtubeApiKey: Boolean(process.env.YOUTUBE_API_KEY),
    shortcutSaveTokens: Boolean(process.env.SHORTCUT_SAVE_TOKENS),
  };

  const out: Record<string, unknown> = { env };

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl) {
    out.supabaseUrl = supabaseUrl;
    try {
      const healthRes = await fetch(`${supabaseUrl}/auth/v1/health`, {
        cache: "no-store",
      });
      out.authHealth = { ok: healthRes.ok, status: healthRes.status };
    } catch (error) {
      out.authHealth = {
        ok: false,
        error: error instanceof Error ? error.message : "unknown",
      };
    }
  }

  // Server-side (service role) reachability + counts — no row data, counts only.
  if (env.supabaseUrl && env.serviceRoleKey) {
    try {
      const svc = getSupabaseServiceClient();

      const { count: savedItemsCount, error: savedItemsError } = await svc
        .from("saved_items")
        .select("id", { count: "exact", head: true });

      const { count: profilesCount } = await svc
        .from("profiles")
        .select("id", { count: "exact", head: true });

      const { count: sharesCount } = await svc
        .from("shares")
        .select("id", { count: "exact", head: true });

      const { data: modalityRows } = await svc
        .from("saved_items")
        .select("modality")
        .limit(500);

      const { data: userIdRows } = await svc
        .from("saved_items")
        .select("user_id")
        .limit(500);

      const perUser = new Map<string, number>();
      for (const r of userIdRows ?? []) {
        const uid = (r as { user_id?: string | null }).user_id;
        if (uid) perUser.set(uid, (perUser.get(uid) ?? 0) + 1);
      }
      const savedItemsByUser = Array.from(perUser.entries())
        .map(([userId, count]) => ({ userId, count }))
        .sort((a, b) => b.count - a.count);

      const modalities = Array.from(
        new Set(
          (modalityRows ?? [])
            .map((r) => (r as { modality?: string | null }).modality)
            .filter((v): v is string => Boolean(v)),
        ),
      );

      out.server = {
        reachable: !savedItemsError,
        savedItemsTotal: savedItemsCount ?? null,
        profilesTotal: profilesCount ?? null,
        sharesTotal: sharesCount ?? null,
        modalitiesSeen: modalities,
        savedItemsByUser,
        error: savedItemsError?.message ?? null,
      };
    } catch (error) {
      out.server = {
        reachable: false,
        error: error instanceof Error ? error.message : "unknown",
      };
    }
  } else {
    out.server = {
      reachable: false,
      error: "supabaseUrl or serviceRoleKey missing",
    };
  }

  // User-level check when a bearer token is provided.
  const token = getBearerToken(req);
  if (token && env.supabaseUrl && env.anonKey) {
    try {
      const supabase = getSupabaseServerClient(token);
      const { data, error } = await supabase.auth.getUser();

      if (error || !data.user) {
        out.you = { signedIn: false };
      } else {
        const { count, error: itemsError } = await supabase
          .from("saved_items")
          .select("id", { count: "exact", head: true });

        out.you = {
          signedIn: true,
          id: data.user.id,
          email: data.user.email ?? null,
          savedItems: itemsError ? null : (count ?? 0),
          itemsError: itemsError?.message ?? null,
        };
      }
    } catch (error) {
      out.you = {
        signedIn: false,
        error: error instanceof Error ? error.message : "unknown",
      };
    }
  } else {
    out.you = { signedIn: false, note: "no bearer token provided" };
  }

  return NextResponse.json(out, { status: 200 });
}

type AdminBody = {
  key?: string;
  email?: string;
  redirectTo?: string;
};

// Admin-only: generate a magic link without sending email (bypasses mailer
// rate limits). Callers must present SUPABASE_SERVICE_ROLE_KEY.
export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  let body: AdminBody;
  try {
    body = (await req.json()) as AdminBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const key = (body.key ?? "").trim();
  if (!supabaseUrl || !key) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const email = (body.email ?? "").trim();
  if (!email) {
    return NextResponse.json({ error: "Missing email" }, { status: 400 });
  }

  try {
    // Capability check: only a real service-level key can call admin endpoints.
    const svc = createClient(supabaseUrl, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await svc.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: {
        redirectTo: (body.redirectTo ?? "").trim() || "https://binge-web-app.vercel.app/",
      },
    });

    if (error) {
      const status = /forbidden|unauthorized|not authorized|invalid/i.test(error.message)
        ? 403
        : 500;
      return NextResponse.json({ error: error.message }, { status });
    }

    const actionLink = data?.properties?.action_link ?? null;
    if (!actionLink) {
      return NextResponse.json({ error: "No link generated" }, { status: 500 });
    }

    return NextResponse.json({ actionLink, email: data.user?.email ?? email });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "unknown" },
      { status: 500 },
    );
  }
}
