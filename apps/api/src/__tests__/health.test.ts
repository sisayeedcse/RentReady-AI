import { describe, expect, it } from "vitest";
import { createApiApp } from "../app.js";

describe("RentReady API health & security headers", () => {
  it("returns ok payload with security headers on GET /api/health", async () => {
    const app = createApiApp();
    const res = await app.request("/api/health");

    expect(res.status).toBe(200);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");

    const body = (await res.json()) as {
      status: string;
      service: string;
      timezone: string;
      timestamp: string;
    };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("rentready-api");
    expect(body.timezone).toBe("Asia/Dhaka");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it("fails closed with 401 for unauthenticated requests to non-health /api/* routes", async () => {
    const app = createApiApp();
    const res = await app.request("/api/does-not-exist");
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("Authorization");
  });

  it("serves SPA index.html via ASSETS binding for direct /verify/:code routes even without Sec-Fetch-Mode", async () => {
    const app = createApiApp();
    const mockAssets = {
      fetch: async (req: Request) => {
        expect(new URL(req.url).pathname).toBe("/");
        return new Response("<!doctype html><html><body>RentReady SPA</body></html>", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" }
        });
      }
    } as unknown as Fetcher;

    const res = await app.request(
      "https://rentready-ai.thenerds.workers.dev/verify/RR-202612-ABCDEF",
      { method: "GET" },
      { ASSETS: mockAssets }
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("RentReady SPA");
  });
});
