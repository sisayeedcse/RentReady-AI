import { describe, expect, it, vi } from "vitest";
import { createApiApp } from "../app.js";
import { signRelayPayloadWebCrypto } from "../lib/hmac.js";
import { buildPaymentReceiptSms, buildRentReminderSms } from "../modules/notifications/applink.js";
import { buildTranscriptionPrompt } from "../modules/voice/asr.js";
import { extractVoiceIntent } from "../modules/voice/extractor.js";
import {
  resolvePropertyEntity,
  resolveTenancyEntity,
  type TenancyCandidate
} from "../modules/voice/resolver.js";

const SAMPLE_TENANCIES: TenancyCandidate[] = [
  {
    tenancy_id: "11111111-1111-1111-1111-111111111111",
    tenant_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    tenant_name: "Rahim Uddin",
    tenant_phone: "+8801900000001",
    unit_id: "u1",
    unit_code: "3B",
    property_id: "p1",
    property_name: "Shanti Nibash",
    monthly_rent_paisa: 1_200_000
  },
  {
    tenancy_id: "22222222-2222-2222-2222-222222222222",
    tenant_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
    tenant_name: "Rahim Mia",
    tenant_phone: "+8801900000002",
    unit_id: "u2",
    unit_code: "4A",
    property_id: "p1",
    property_name: "Shanti Nibash",
    monthly_rent_paisa: 1_500_000
  },
  {
    tenancy_id: "33333333-3333-3333-3333-333333333333",
    tenant_id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
    tenant_name: "Karim Hossain",
    tenant_phone: "+8801700000003",
    unit_id: "u3",
    unit_code: "2A",
    property_id: "p1",
    property_name: "Shanti Nibash",
    monthly_rent_paisa: 1_400_000
  }
];

describe("Deterministic Entity Resolution (AI Safety Gate)", () => {
  it("resolves exact unit + tenant name unambiguously", () => {
    const res = resolveTenancyEntity(SAMPLE_TENANCIES, {
      tenant_name_query: "Rahim bhai",
      unit_code_query: "Flat 3B"
    });
    expect(res.status).toBe("resolved");
    if (res.status === "resolved") {
      expect(res.match.tenancy_id).toBe("11111111-1111-1111-1111-111111111111");
    }
  });

  it("NEVER guesses when two tenants match 'Rahim' without a unit code", () => {
    const res = resolveTenancyEntity(SAMPLE_TENANCIES, {
      tenant_name_query: "Rahim"
    });
    expect(res.status).toBe("ambiguous");
    if (res.status === "ambiguous") {
      expect(res.candidates).toHaveLength(2);
    }
  });

  it("returns not_found for nonexistent tenant/unit", () => {
    const res = resolveTenancyEntity(SAMPLE_TENANCIES, {
      unit_code_query: "9Z"
    });
    expect(res.status).toBe("not_found");
  });

  it("returns close_match ambiguous (NEVER auto-resolved) when ASR mishears '4A' as '4K'", () => {
    const res = resolveTenancyEntity(SAMPLE_TENANCIES, {
      unit_code_query: "Flat 4K"
    });
    expect(res.status).toBe("ambiguous");
    if (res.status === "ambiguous") {
      expect(res.reason).toBe("close_match");
      expect(res.candidates.map((c) => c.unit_code)).toEqual(["4A"]);
    }
  });

  it("builds bounded domain-aware ASR prompt with landlord unit codes and tenant names", () => {
    const prompt = buildTranscriptionPrompt({
      unitCodes: ["4A", "1A", "3B"],
      tenantNames: ["Rahim Uddin"]
    });
    expect(prompt).toContain("4A, 1A, 3B");
    expect(prompt).toContain("Rahim Uddin");
  });

  it("auto-selects single property or returns ambiguous for multiple properties", () => {
    const single = resolvePropertyEntity([{ property_id: "p1", name: "Shanti Nibash" }]);
    expect(single.status).toBe("resolved");

    const multi = resolvePropertyEntity([
      { property_id: "p1", name: "Shanti Nibash" },
      { property_id: "p2", name: "Green View" }
    ]);
    expect(multi.status).toBe("ambiguous");
  });
});

describe("Google Gemini Structured Intent Extractor", () => {
  it("parses valid JSON response into typed record_rent_payment", async () => {
    const mockFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: '{"intent":"record_rent_payment","amount_bdt":8000,"tenant_name_query":"Rahim","unit_code_query":"3B","payment_method":"bkash"}'
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200 }
        )
    ) as unknown as typeof fetch;

    const { payload, modelUsed } = await extractVoiceIntent({
      transcript: "Flat 3B er Rahim bhai 8000 taka bKash korse",
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch
    });

    expect(payload.intent).toBe("record_rent_payment");
    expect(modelUsed).toBe("gemini:gemini-3.5-flash-lite");
    if (payload.intent === "record_rent_payment") {
      expect(payload.amount_bdt).toBe(8000);
      expect(payload.payment_method).toBe("bkash");
    }
  });

  it("rejects negative amounts cleanly via Zod -> returns unknown intent", async () => {
    const mockFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        intent: "record_rent_payment",
                        amount_bdt: -500,
                        unit_code_query: "3B"
                      })
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200 }
        )
    ) as unknown as typeof fetch;

    const { payload } = await extractVoiceIntent({
      transcript: "invalid",
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch
    });

    expect(payload.intent).toBe("unknown");
  });

  it("automatically fails over to next pinned Gemini model when primary returns HTTP 429", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: 429, message: "Rate limited" } }), {
          status: 429
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        intent: "get_monthly_collection"
                      })
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200 }
        )
      ) as unknown as typeof fetch;

    const { payload, modelUsed } = await extractVoiceIntent({
      transcript: "Ei mashe koto bhara adai hoise?",
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch
    });

    expect(payload.intent).toBe("get_monthly_collection");
    expect(modelUsed).toBe("gemini:gemini-3.1-flash-lite");
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [, secondInit] = (mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[1] as [
      string,
      RequestInit
    ];
    const secondBody = JSON.parse(String(secondInit.body)) as {
      generationConfig?: { maxOutputTokens?: number; responseMimeType?: string };
    };
    expect(secondBody.generationConfig?.responseMimeType).toBe("application/json");
    expect(secondBody.generationConfig?.maxOutputTokens).toBeGreaterThanOrEqual(1024);
  });

  it("uses safe deterministic fallback for structured unit rent commands when all remote models return 503", async () => {
    const mockFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { code: 503, message: "High demand" } }), {
          status: 503
        })
    ) as unknown as typeof fetch;

    const withAmount = await extractVoiceIntent({
      transcript: "Flat 4A 4000 paid rent",
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch
    });
    expect(withAmount.modelUsed).toBe("deterministic:fallback");
    expect(withAmount.payload).toMatchObject({
      intent: "record_rent_payment",
      unit_code_query: "4A",
      amount_bdt: 4000,
      payment_method: "cash"
    });

    const fullDue = await extractVoiceIntent({
      transcript: "Unit 1 A Paid Rent",
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch
    });
    expect(fullDue.modelUsed).toBe("deterministic:fallback");
    expect(fullDue.payload).toMatchObject({
      intent: "record_rent_payment",
      unit_code_query: "1A",
      use_full_due: true,
      payment_method: "cash"
    });
  });

  it("ignores model thought parts and extracts the clean JSON text part", async () => {
    const mockFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { thought: true, text: "Let me parse this Bangla utterance..." },
                    { text: '{"intent":"get_outstanding_rent"}' }
                  ]
                }
              }
            ]
          }),
          { status: 200 }
        )
    ) as unknown as typeof fetch;

    const { payload } = await extractVoiceIntent({
      transcript: "এই মাসে কত ভাড়া বাকি আছে?",
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch
    });
    expect(payload.intent).toBe("get_outstanding_rent");
  });
});

describe("Web Crypto HMAC & SMS Builders", () => {
  it("produces valid 64-char hex SHA-256 HMAC signature", async () => {
    const sig = await signRelayPayloadWebCrypto("my-secret", "1763812800", '{"hello":"world"}');
    expect(sig).toMatch(/^[a-f0-9]{64}$/);
  });

  it("formats Bangla & English SMS receipts and reminders with exact BDT", () => {
    const receiptBn = buildPaymentReceiptSms({
      tenantName: "Rahim Uddin",
      unitCode: "3B",
      paidPaisa: 800_000,
      remainingPaisa: 400_000,
      billingMonth: "2026-11",
      language: "bn"
    });
    expect(receiptBn).toContain("3B");
    expect(receiptBn).toContain("৳");

    const reminderEn = buildRentReminderSms({
      tenantName: "Rahim Uddin",
      unitCode: "3B",
      outstandingPaisa: 400_000,
      billingMonth: "2026-11",
      language: "en"
    });
    expect(reminderEn).toContain("৳4,000");
  });
});

describe("Protected API Auth Enforcement", () => {
  it("rejects unauthenticated requests to domain & voice routes with 401", async () => {
    const app = createApiApp();
    const sampleUuid = "11111111-1111-4111-8111-111111111111";
    const endpoints = [
      ["GET", "/api/profile"],
      ["PATCH", "/api/profile"],
      ["GET", "/api/dashboard"],
      ["GET", "/api/properties"],
      ["PATCH", `/api/properties/${sampleUuid}`],
      ["PATCH", `/api/units/${sampleUuid}`],
      ["PATCH", `/api/tenants/${sampleUuid}`],
      ["PATCH", `/api/tenancies/${sampleUuid}/end`],
      ["POST", "/api/payments"],
      ["PATCH", `/api/expenses/${sampleUuid}/void`],
      ["GET", "/api/deposits"],
      ["POST", "/api/deposits"],
      ["PATCH", `/api/deposits/${sampleUuid}`],
      ["GET", "/api/maintenance/notes"],
      ["POST", `/api/maintenance/${sampleUuid}/notes`],
      ["GET", "/api/account/export"],
      ["POST", "/api/account/request-closure"],
      ["GET", "/api/notifications/reminder-queue"],
      ["GET", "/api/reports/annual?year=2026"],
      ["POST", "/api/auth/otp/request"],
      ["POST", "/api/auth/otp/verify"],
      ["GET", `/api/media?entity_type=property&entity_id=${sampleUuid}`],
      ["POST", "/api/media/upload"],
      ["DELETE", `/api/media/${sampleUuid}`],
      ["POST", "/api/notifications/send"],
      ["GET", "/api/voice/actions"],
      ["POST", "/api/voice/interpret"],
      ["POST", `/api/voice/actions/${sampleUuid}/confirm`]
    ] as const;

    for (const [method, path] of endpoints) {
      const res = await app.request(path, { method });
      expect(res.status).toBe(401);
    }
  });
});
