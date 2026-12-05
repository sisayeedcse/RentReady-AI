import { getDhakaDateString } from "@rentready/shared/date";
import { createClient } from "@supabase/supabase-js";
import { createApiApp, type EnvBindings } from "./app.js";
import { logSecurityEvent } from "./lib/security.js";
import { warmApplinkRelay } from "./modules/notifications/applink.js";

const app = createApiApp();

export default {
  fetch: app.fetch,
  async scheduled(
    _controller: ScheduledController,
    env: EnvBindings,
    ctx: ExecutionContext
  ): Promise<void> {
    const tasks: Array<Promise<unknown>> = [];

    // 1. Keep free-tier static-IP AppLink relay warm every 10 minutes
    if (env.APPLINK_RELAY_URL) {
      tasks.push(
        warmApplinkRelay({
          relayUrl: env.APPLINK_RELAY_URL,
          allowInsecureHttpRelay: env.ALLOW_INSECURE_LOCAL_RELAY === "true"
        }).then((result) => {
          logSecurityEvent(result.ok ? "info" : "warn", "applink_relay_keepwarm", {
            ok: result.ok,
            http_status: result.httpStatus,
            reason: result.reason ?? "ok"
          });
        })
      );
    }

    // 2. Automated 1st-of-month Dhaka rent obligation generation (strictly idempotent RPC, zero PII)
    const dhakaDate = getDhakaDateString();
    if (dhakaDate.endsWith("-01") && env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
      const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      tasks.push(
        Promise.resolve(supabase.rpc("generate_monthly_obligations_scheduled")).then(
          ({ data, error }) => {
            logSecurityEvent(error ? "warn" : "info", "scheduled_monthly_obligations", {
              dhaka_date: dhakaDate,
              ok: !error,
              created_count: typeof data === "number" ? data : 0,
              error_code: error?.code ?? null
            });
          },
          () => {
            logSecurityEvent("warn", "scheduled_monthly_obligations_failed", {
              dhaka_date: dhakaDate
            });
          }
        )
      );
    }

    // 3. Anti-pause DB heartbeat every 6 hours (UTC 00:00, 06:00, 12:00, 18:00) — zero PII
    const nowUtc = new Date();
    if (
      nowUtc.getUTCMinutes() < 10 &&
      nowUtc.getUTCHours() % 6 === 0 &&
      env.SUPABASE_URL &&
      env.SUPABASE_ANON_KEY
    ) {
      const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      tasks.push(
        Promise.resolve(supabase.rpc("ping_db_health")).then(
          ({ error }) => {
            logSecurityEvent(error ? "warn" : "info", "supabase_db_heartbeat", {
              ok: !error,
              error_code: error?.code ?? null
            });
          },
          () => {
            logSecurityEvent("warn", "supabase_db_heartbeat_failed", {});
          }
        )
      );
    }

    if (tasks.length > 0) {
      ctx.waitUntil(Promise.allSettled(tasks));
    }
  }
} satisfies ExportedHandler<EnvBindings>;
