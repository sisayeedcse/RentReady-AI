import { z } from "zod";
import { isValidIsoCalendarDate } from "../date.js";
import { MaintenancePrioritySchema, PaymentMethodSchema } from "./actions.js";

export const MAX_SAFE_AMOUNT_PAISA = 10_000_000_000; // 100,000,000 BDT

export const UuidSchema = z.string().uuid();

const ValidIsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine(isValidIsoCalendarDate, "Invalid calendar date");

const PositivePaisaSchema = z
  .number()
  .int("Amount must be an integer in paisa")
  .positive("Amount must be greater than 0")
  .max(MAX_SAFE_AMOUNT_PAISA, "Amount exceeds maximum allowed limit");

const NonNegativePaisaSchema = z
  .number()
  .int("Amount must be an integer in paisa")
  .min(0, "Amount cannot be negative")
  .max(MAX_SAFE_AMOUNT_PAISA, "Amount exceeds maximum allowed limit");

const IdempotencyKeySchema = z
  .string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/, "idempotency_key contains disallowed characters");

export const ListingCategorySchema = z.enum([
  "family",
  "student_dorm",
  "bachelor",
  "sublet",
  "commercial"
]);

export const MarketplaceAmenitySchema = z.enum([
  "gas",
  "lift",
  "generator",
  "wifi",
  "parking",
  "cctv",
  "furnished",
  "female_only",
  "meal_included"
]);

export const CreatePropertySchema = z.object({
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().min(1).max(300),
  city: z.string().trim().min(1).max(80).default("Dhaka"),
  area_name: z.string().trim().max(80).nullable().optional(),
  lat_e6: z.number().int().min(-90_000_000).max(90_000_000).nullable().optional(),
  lng_e6: z.number().int().min(-180_000_000).max(180_000_000).nullable().optional(),
  caretaker_name: z.string().trim().max(120).nullable().optional(),
  caretaker_phone: z.string().trim().max(20).nullable().optional(),
  notes: z.string().trim().max(500).optional()
});

export const UpdatePropertySchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    address: z.string().trim().min(1).max(300).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    area_name: z.string().trim().max(80).nullable().optional(),
    lat_e6: z.number().int().min(-90_000_000).max(90_000_000).nullable().optional(),
    lng_e6: z.number().int().min(-180_000_000).max(180_000_000).nullable().optional(),
    caretaker_name: z.string().trim().max(120).nullable().optional(),
    caretaker_phone: z.string().trim().max(20).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    is_archived: z.boolean().optional()
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one property field is required"
  });

export const CreateUnitSchema = z.object({
  property_id: UuidSchema,
  unit_code: z.string().trim().min(1).max(40),
  floor_label: z.string().trim().max(40).optional(),
  size_sqft: z.number().int().positive().max(50000).optional(),
  default_rent_paisa: PositivePaisaSchema
});

export const UpdateUnitSchema = z
  .object({
    unit_code: z.string().trim().min(1).max(40).optional(),
    floor_label: z.string().trim().max(40).nullable().optional(),
    size_sqft: z.number().int().positive().max(50000).nullable().optional(),
    default_rent_paisa: PositivePaisaSchema.optional(),
    status: z.enum(["vacant", "occupied", "maintenance"]).optional(),
    is_listed_public: z.boolean().optional(),
    listing_description: z.string().trim().max(500).nullable().optional(),
    listing_category: ListingCategorySchema.optional(),
    bedrooms: z.number().int().min(0).max(20).nullable().optional(),
    bathrooms: z.number().int().min(0).max(20).nullable().optional(),
    seats_available: z.number().int().min(1).max(50).nullable().optional(),
    available_from: ValidIsoDateSchema.nullable().optional(),
    amenities: z.array(MarketplaceAmenitySchema).max(9).optional()
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one unit field is required"
  });

export const CreateTenantSchema = z.object({
  full_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(10).max(20),
  email: z.string().email().max(254).optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional()
});

export const ApplinkSubscriberIdSchema = z
  .string()
  .trim()
  .regex(/^tel:[^\s]{3,200}$/, "AppLink Subscriber ID must start with tel: (no spaces)");

export const UpdateTenantSchema = z
  .object({
    full_name: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().min(10).max(20).optional(),
    email: z.string().email().max(254).nullable().optional().or(z.literal("")),
    notes: z.string().trim().max(500).nullable().optional(),
    is_active: z.boolean().optional(),
    applink_subscriber_id: ApplinkSubscriberIdSchema.nullable().optional().or(z.literal(""))
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one tenant field is required"
  });

export const CreateTenancySchema = z.object({
  unit_id: UuidSchema,
  tenant_id: UuidSchema,
  start_date: ValidIsoDateSchema,
  monthly_rent_paisa: PositivePaisaSchema,
  rent_due_day: z.number().int().min(1).max(28).default(5)
});

export const EndTenancySchema = z.object({
  end_date: ValidIsoDateSchema
});

export const GenerateObligationsSchema = z.object({
  billing_month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])(-01)?$/, "billing_month must be YYYY-MM or YYYY-MM-01")
    .optional()
});

export const RecordPaymentRequestSchema = z.object({
  tenancy_id: UuidSchema,
  amount_paisa: PositivePaisaSchema,
  payment_method: PaymentMethodSchema.default("cash"),
  obligation_id: UuidSchema.optional(),
  reference_no: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(500).optional(),
  idempotency_key: IdempotencyKeySchema,
  send_receipt_sms: z.boolean().optional(),
  receipt_sms_language: z.enum(["bn", "en"]).optional()
});

export const CheckPaymentWarningsSchema = z.object({
  tenancy_id: UuidSchema,
  amount_paisa: PositivePaisaSchema,
  obligation_id: UuidSchema.optional(),
  reference_no: z.string().trim().max(80).optional()
});

export const UpdateObligationUtilitySchema = z.object({
  utility_charges_paisa: z
    .number()
    .int("Utility charge must be an integer in paisa")
    .min(0, "Utility charge cannot be negative")
    .max(MAX_SAFE_AMOUNT_PAISA, "Utility charge exceeds maximum allowed limit")
});

export const ReversePaymentRequestSchema = z.object({
  reason: z.string().trim().min(3).max(300),
  idempotency_key: IdempotencyKeySchema
});

export const CreateExpenseRequestSchema = z.object({
  property_id: UuidSchema,
  unit_id: UuidSchema.optional(),
  maintenance_request_id: UuidSchema.optional(),
  category_name: z.string().trim().min(1).max(80),
  amount_paisa: PositivePaisaSchema,
  incurred_on: ValidIsoDateSchema,
  description: z.string().trim().min(1).max(500),
  idempotency_key: IdempotencyKeySchema
});

export const CreateDepositSchema = z.object({
  tenancy_id: UuidSchema,
  amount_paisa: PositivePaisaSchema,
  notes: z.string().trim().max(500).optional()
});

export const UpdateDepositSchema = z.object({
  held_paisa: NonNegativePaisaSchema,
  status: z.enum(["held", "partially_refunded", "refunded", "forfeited"]),
  notes: z.string().trim().max(500).optional()
});

export const CreateMaintenanceSchema = z.object({
  property_id: UuidSchema,
  unit_id: UuidSchema.optional(),
  tenant_id: UuidSchema.optional(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(1000),
  priority: MaintenancePrioritySchema.default("medium")
});

export const AddMaintenanceNoteSchema = z.object({
  note: z.string().trim().min(2).max(1000)
});

export const AccountRoleSchema = z.enum(["landlord", "tenant"]);

export const UpdateProfileSchema = z.object({
  full_name: z.string().trim().min(2, "Full name must be at least 2 characters").max(120),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  preferred_lang: z.enum(["bn", "en"]).optional(),
  account_role: AccountRoleSchema.optional(),
  payout_bkash: z.string().trim().max(30).nullable().optional().or(z.literal("")),
  payout_nagad: z.string().trim().max(30).nullable().optional().or(z.literal("")),
  payout_bank_details: z.string().trim().max(300).nullable().optional().or(z.literal(""))
});

export const SendSmsRequestSchema = z.object({
  tenant_id: UuidSchema,
  template_type: z.enum(["rent_reminder", "payment_receipt"]),
  message_body: z.string().trim().min(5).max(480),
  confirmed: z.literal(true),
  idempotency_key: IdempotencyKeySchema
});

export const RequestAccountClosureSchema = z.object({
  confirm_phrase: z.literal("CLOSE MY ACCOUNT"),
  reason: z.string().trim().max(500).optional()
});

export const RequestOtpSchema = z.object({
  phone: z.string().trim().min(10).max(20)
});

export const VerifyOtpSchema = z.object({
  reference_no: z.string().trim().min(3).max(120),
  otp: z.string().trim().regex(/^\d{4,8}$/, "OTP must be 4 to 8 digits"),
  tenant_id: UuidSchema.optional(),
  phone: z.string().trim().min(10).max(20).optional()
});

export const ReceiptCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^RR-\d{6}-[A-F0-9]{6}$/, "Receipt code must match RR-YYYYMM-XXXXXX");

export const PlanTierSchema = z.enum(["free", "pro", "multi_building"]);

export const UpdateLandlordPlanSchema = z.object({
  plan_tier: PlanTierSchema,
  duration_days: z.number().int().min(1).max(365).optional()
});

export const ActivateSubscriptionSchema = z.object({
  plan_tier: z.enum(["pro", "multi_building"]),
  duration_days: z.number().int().min(1).max(365).default(30),
  payment_ref: z.string().trim().max(80).optional()
});

export const SubmitSubscriptionRenewalSchema = z.object({
  plan_tier: z.enum(["pro", "multi_building"]),
  payment_method: z.enum(["bkash", "nagad", "bank"]).default("bkash"),
  reference_no: z.string().trim().min(4, "Payment TrxID / reference must be at least 4 characters").max(80)
});

export const ReviewSubscriptionRequestSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  admin_note: z.string().trim().max(300).optional()
});

export const VerifyNidSchema = z.object({
  nid_number: z
    .string()
    .trim()
    .regex(/^(\d{10}|\d{13}|\d{17})$/, "Bangladesh NID must be 10, 13, or 17 digits"),
  date_of_birth: z
    .string()
    .trim()
    .refine(isValidIsoCalendarDate, "Valid date of birth (YYYY-MM-DD) is required")
});

export const SubmitPublicLeaseRequestSchema = z.object({
  unit_id: UuidSchema,
  applicant_name: z.string().trim().min(2).max(120),
  applicant_phone: z.string().trim().min(10).max(20),
  preferred_move_in: z
    .string()
    .trim()
    .refine(isValidIsoCalendarDate, "Valid move-in date (YYYY-MM-DD) is required"),
  message: z.string().trim().max(500).optional()
});

export const DecideLeaseRequestSchema = z.object({
  action: z.enum(["approve", "decline"])
});

export const SubmitBoostRequestSchema = z.object({
  unit_id: UuidSchema,
  package_code: z.enum(["featured_7d", "featured_30d", "promo_pack_30d"]),
  payment_method: z.enum(["bkash", "nagad", "bank"]).default("bkash"),
  reference_no: z.string().trim().min(4, "Payment TrxID / reference must be at least 4 characters").max(80)
});

export const ReviewBoostRequestSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  admin_note: z.string().trim().max(300).optional()
});

// 3-Portal Schemas (Tenant Portal, Payment Claims, Building Notices, Admin Moderation)
export const ClaimTenantLinkSchema = z.object({
  invite_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{5,16}$/, "Invite code must be 5 to 16 letters or numbers")
});

export const SubmitTenantPaymentClaimSchema = z.object({
  tenancy_id: UuidSchema,
  obligation_id: UuidSchema.optional(),
  amount_paisa: PositivePaisaSchema,
  payment_method: PaymentMethodSchema.default("bkash"),
  reference_no: z.string().trim().min(3, "TrxID or reference is required").max(80),
  note: z.string().trim().max(500).optional(),
  idempotency_key: IdempotencyKeySchema
});

export const ReviewTenantPaymentClaimSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  landlord_note: z.string().trim().max(300).optional(),
  send_receipt_sms: z.boolean().optional(),
  receipt_sms_language: z.enum(["bn", "en"]).optional()
});

export const SubmitTenantMaintenanceSchema = z.object({
  tenancy_id: UuidSchema,
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(1000),
  priority: MaintenancePrioritySchema.default("medium")
});

export const CreateBuildingNoticeSchema = z.object({
  property_id: UuidSchema,
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(2).max(1500),
  is_pinned: z.boolean().optional()
});

export const ModerateListingSchema = z.object({
  is_listed_public: z.boolean(),
  reason: z.string().trim().max(240).optional()
});

export const MarkNotificationReadSchema = z.object({
  notification_id: UuidSchema.optional()
});
