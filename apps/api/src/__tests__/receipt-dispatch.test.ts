import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  dispatchConfirmedPaymentReceiptSms,
  formatReceiptCodeFromPayment
} from "../modules/notifications/receiptDispatch.js";

function createMockSupabase(opts: {
  phoneE164: string;
  remainingPaisa: number;
  duplicateNotif?: boolean;
}) {
  const insertedLogs: Array<Record<string, unknown>> = [];
  const insertedAudits: Array<Record<string, unknown>> = [];
  const updatedNotifStatuses: string[] = [];

  const mock = {
    from(table: string) {
      if (table === "tenancies") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: "t-1", tenant_id: "ten-1", unit_id: "u-1" },
                error: null
              })
            })
          })
        };
      }
      if (table === "tenants") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: "ten-1", full_name: "Md. Rahim", phone_e164: opts.phoneE164 },
                error: null
              })
            })
          })
        };
      }
      if (table === "units") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { unit_code: "3B" },
                error: null
              })
            })
          })
        };
      }
      if (table === "v_obligation_balances") {
        const chain = {
          eq: () => chain,
          order: () => ({
            limit: async () => ({
              data: [
                {
                  obligation_id: "obl-1",
                  billing_month: "2026-12-01",
                  outstanding_paisa: opts.remainingPaisa
                }
              ],
              error: null
            })
          })
        };
        return { select: () => chain };
      }
      if (table === "notifications") {
        return {
          insert: () => ({
            select: () => ({
              single: async () =>
                opts.duplicateNotif
                  ? { data: null, error: { code: "23505", message: "duplicate key" } }
                  : { data: { id: "notif-1" }, error: null }
            })
          }),
          update: (patch: { status: string }) => ({
            eq: async () => {
              updatedNotifStatuses.push(patch.status);
              return { error: null };
            }
          })
        };
      }
      if (table === "notification_logs") {
        return {
          insert: async (row: Record<string, unknown>) => {
            insertedLogs.push(row);
            return { error: null };
          }
        };
      }
      if (table === "audit_logs") {
        return {
          insert: async (row: Record<string, unknown>) => {
            insertedAudits.push(row);
            return { error: null };
          }
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }
  };

  return {
    supabase: mock as unknown as SupabaseClient,
    insertedLogs,
    insertedAudits,
    updatedNotifStatuses
  };
}

describe("Confirmed Payment Auto-Receipt AppLink SMS", () => {
  it("formats deterministic RR-YYYYMM-XXXXXX receipt codes in Asia/Dhaka", () => {
    // 2026-11-30T19:30:00Z is 2026-12-01 in Asia/Dhaka
    expect(
      formatReceiptCodeFromPayment(
        "a1b2c3d4-1111-4111-8111-111111111111",
        "2026-11-30T19:30:00Z"
      )
    ).toBe("RR-202612-A1B2C3");
  });

  it("skips non-Banglalink numbers cleanly without calling the AppLink relay", async () => {
    const { supabase } = createMockSupabase({
      phoneE164: "+8801711000111",
      remainingPaisa: 400_000
    });
    const fetchMock = vi.fn();

    const res = await dispatchConfirmedPaymentReceiptSms({
      supabase,
      landlordId: "landlord-1",
      paymentId: "a1b2c3d4-1111-4111-8111-111111111111",
      tenancyId: "t-1",
      obligationId: "obl-1",
      amountPaisa: 800_000,
      language: "en",
      source: "ui",
      env: {
        APPLINK_RELAY_URL: "https://relay.example.com",
        RELAY_SHARED_SECRET: "test-secret-0123456789"
      },
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    expect(res.attempted).toBe(false);
    expect(res.skipped_reason).toBe("non_banglalink_number");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("dispatches signed AppLink SMS to Banglalink tenants and records S1000 logs", async () => {
    const { supabase, insertedLogs, insertedAudits, updatedNotifStatuses } = createMockSupabase({
      phoneE164: "+8801924112064",
      remainingPaisa: 400_000
    });

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as {
        message: string;
        destinationAddresses: string[];
      };
      expect(parsed.destinationAddresses).toEqual(["tel:+8801924112064"]);
      expect(parsed.message).toContain("৳8,000");
      expect(parsed.message).toContain("৳4,000");
      expect(parsed.message).toContain("ID: RR-");
      return new Response(
        JSON.stringify({
          ok: true,
          httpStatus: 200,
          statusCode: "S1000",
          statusDetail: "Request was successfully processed.",
          requestId: "REQ_TEST_S1000",
          errorCategory: "none"
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });

    const res = await dispatchConfirmedPaymentReceiptSms({
      supabase,
      landlordId: "landlord-1",
      paymentId: "a1b2c3d4-1111-4111-8111-111111111111",
      tenancyId: "t-1",
      obligationId: "obl-1",
      amountPaisa: 800_000,
      referenceNo: "BK9A82C1",
      language: "en",
      source: "ui",
      env: {
        APPLINK_RELAY_URL: "https://relay.example.com",
        RELAY_SHARED_SECRET: "test-secret-0123456789"
      },
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    expect(res.attempted).toBe(true);
    expect(res.ok).toBe(true);
    expect(res.status_code).toBe("S1000");
    expect(res.request_id).toBe("REQ_TEST_S1000");
    expect(updatedNotifStatuses).toEqual(["sent"]);
    expect(insertedLogs).toHaveLength(1);
    expect(insertedLogs[0]?.provider_status_code).toBe("S1000");
    expect(insertedAudits).toHaveLength(1);
    expect(insertedAudits[0]?.action).toBe("send_payment_receipt_sms");
  });

  it("prevents duplicate receipt SMS on idempotency replay (23505)", async () => {
    const { supabase } = createMockSupabase({
      phoneE164: "+8801924112064",
      remainingPaisa: 0,
      duplicateNotif: true
    });
    const fetchMock = vi.fn();

    const res = await dispatchConfirmedPaymentReceiptSms({
      supabase,
      landlordId: "landlord-1",
      paymentId: "a1b2c3d4-1111-4111-8111-111111111111",
      tenancyId: "t-1",
      amountPaisa: 1_200_000,
      language: "bn",
      source: "voice",
      env: {
        APPLINK_RELAY_URL: "https://relay.example.com",
        RELAY_SHARED_SECRET: "test-secret-0123456789"
      },
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    expect(res.attempted).toBe(true);
    expect(res.ok).toBe(true);
    expect(res.idempotent_replay).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
