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
    if (!env.APPLINK_RELAY_URL) return;

    ctx.waitUntil(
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
} satisfies ExportedHandler<EnvBindings>;
