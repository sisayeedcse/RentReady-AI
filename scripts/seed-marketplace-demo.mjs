import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const requireFromWeb = createRequire(resolve(process.cwd(), "apps/web/package.json"));
const { createClient } = requireFromWeb("@supabase/supabase-js");

const DEMO_EMAIL = process.env.SEED_MARKETPLACE_EMAIL?.trim() || "marketplace.demo@rentready.test";
const DEMO_PASSWORD = process.env.SEED_MARKETPLACE_PASSWORD;
const DEMO_NAME = process.env.SEED_MARKETPLACE_NAME?.trim() || "Haji Md. Rafiqul Islam (Demo Owner)";
const DEMO_PHONE = "+8801900000099"; // Synthetic Banglalink test number (AppQuest Booklet p. 17)

if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 8) {
  console.error("Set SEED_MARKETPLACE_PASSWORD (min 8 chars) before running seed-marketplace-demo.mjs.");
  process.exit(1);
}

function parseEnvFile(filePath) {
  const out = {};
  if (!existsSync(filePath)) return out;
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    out[key] = val;
  }
  return out;
}

const env = parseEnvFile(resolve(process.cwd(), "apps/web/.env.local"));
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in apps/web/.env.local");
  process.exit(1);
}

const isLocalSupabase = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(supabaseUrl);
if (!isLocalSupabase && process.env.ALLOW_DEMO_SEED !== "true") {
  console.error("Refusing to seed remote Supabase without ALLOW_DEMO_SEED=true.");
  process.exit(1);
}

const LISTING_FIXTURES = [
  {
    property: {
      name: "Greenview Residency",
      address: "House 24, Road 9/A, Dhanmondi",
      area_name: "Dhanmondi",
      city: "Dhaka",
      lat_e6: 23_746_500,
      lng_e6: 90_376_000
    },
    unit: {
      unit_code: "4B",
      floor_label: "4th Floor",
      size_sqft: 1350,
      default_rent_paisa: 2_200_000, // ৳22,000
      status: "vacant",
      is_listed_public: true,
      listing_category: "family",
      bedrooms: 3,
      bathrooms: 2,
      seats_available: null,
      available_from: "2027-01-01",
      amenities: ["gas", "lift", "generator", "parking", "cctv"],
      listing_description:
        "South-facing airy 3-bed family apartment near Dhanmondi 9/A. 24/7 lift, backup generator, Titas gas line, CCTV security & dedicated parking."
    }
  },
  {
    property: {
      name: "Scholars Haven Student Dorm",
      address: "Plot 112, Block C, Bashundhara R/A",
      area_name: "Bashundhara",
      city: "Dhaka",
      lat_e6: 23_815_100,
      lng_e6: 90_425_500
    },
    unit: {
      unit_code: "S-204",
      floor_label: "2nd Floor",
      size_sqft: 280,
      default_rent_paisa: 450_000, // ৳4,500 / seat
      status: "vacant",
      is_listed_public: true,
      listing_category: "student_dorm",
      bedrooms: 1,
      bathrooms: 1,
      seats_available: 3,
      available_from: "2027-01-01",
      amenities: ["wifi", "meal_included", "generator", "cctv", "furnished"],
      listing_description:
        "5-minute walk to NSU & IUB Gate. Quiet furnished 2-seat student dorm room with high-speed Wi-Fi, 3 hygienic meals included, backup power & study desk."
    }
  },
  {
    property: {
      name: "Noor Mahal Ladies Hostel",
      address: "House 18, Road 4, Sector B, Aftabnagar, Badda",
      area_name: "Badda",
      city: "Dhaka",
      lat_e6: 23_774_600,
      lng_e6: 90_426_600
    },
    unit: {
      unit_code: "L-302",
      floor_label: "3rd Floor",
      size_sqft: 240,
      default_rent_paisa: 420_000, // ৳4,200 / seat
      status: "vacant",
      is_listed_public: true,
      listing_category: "student_dorm",
      bedrooms: 1,
      bathrooms: 1,
      seats_available: 2,
      available_from: "2026-12-15",
      amenities: ["female_only", "wifi", "meal_included", "cctv", "lift"],
      listing_description:
        "Safe female-only university student hostel near BRAC University & EWU. Biometric gate, 24/7 female warden, lift, Wi-Fi & homely meals."
    }
  },
  {
    property: {
      name: "Shapla Garden",
      address: "House 42, Road 6, Section 10, Mirpur",
      area_name: "Mirpur",
      city: "Dhaka",
      lat_e6: 23_806_900,
      lng_e6: 90_368_700
    },
    unit: {
      unit_code: "3A",
      floor_label: "3rd Floor",
      size_sqft: 980,
      default_rent_paisa: 1_450_000, // ৳14,500
      status: "vacant",
      is_listed_public: true,
      listing_category: "family",
      bedrooms: 2,
      bathrooms: 2,
      seats_available: null,
      available_from: "2027-01-01",
      amenities: ["gas", "lift", "cctv"],
      listing_description:
        "3-minute walk from Mirpur 10 Metro Rail station. Bright 2-bedroom family flat with prepaid gas meter, lift & 2 balconies. Zero broker fee."
    }
  },
  {
    property: {
      name: "Tajmahal Heights",
      address: "House 9/B, Tajmahal Road, Mohammadpur",
      area_name: "Mohammadpur",
      city: "Dhaka",
      lat_e6: 23_766_200,
      lng_e6: 90_358_900
    },
    unit: {
      unit_code: "5C",
      floor_label: "5th Floor",
      size_sqft: 850,
      default_rent_paisa: 1_100_000, // ৳11,000
      status: "vacant",
      is_listed_public: true,
      listing_category: "bachelor",
      bedrooms: 2,
      bathrooms: 2,
      seats_available: null,
      available_from: "2027-01-01",
      amenities: ["gas", "wifi", "generator"],
      listing_description:
        "Clean 2-bed bachelor apartment for university students or young job-holders in Mohammadpur. High-speed fiber Wi-Fi ready, Titas gas & generator."
    }
  },
  {
    property: {
      name: "Polashi View",
      address: "House 31, Azimpur Road, Lalbagh",
      area_name: "Azimpur",
      city: "Dhaka",
      lat_e6: 23_727_500,
      lng_e6: 90_386_800
    },
    unit: {
      unit_code: "2D",
      floor_label: "2nd Floor",
      size_sqft: 320,
      default_rent_paisa: 650_000, // ৳6,500
      status: "vacant",
      is_listed_public: true,
      listing_category: "sublet",
      bedrooms: 1,
      bathrooms: 1,
      seats_available: null,
      available_from: "2026-12-20",
      amenities: ["gas", "wifi", "furnished"],
      listing_description:
        "Furnished single sublet room 5 minutes from BUET & Dhaka University. Quiet family building with attached balcony & Wi-Fi."
    }
  },
  {
    property: {
      name: "Uttara Plaza Annex",
      address: "House 15, Road 12, Sector 7, Uttara",
      area_name: "Uttara",
      city: "Dhaka",
      lat_e6: 23_875_900,
      lng_e6: 90_379_500
    },
    unit: {
      unit_code: "G-01",
      floor_label: "Ground Floor",
      size_sqft: 720,
      default_rent_paisa: 2_400_000, // ৳24,000
      status: "vacant",
      is_listed_public: true,
      listing_category: "commercial",
      bedrooms: 0,
      bathrooms: 1,
      seats_available: null,
      available_from: "2027-01-01",
      amenities: ["lift", "generator", "parking", "cctv"],
      listing_description:
        "Ground-floor commercial space / startup & coaching office near Uttara Sector 7 main road with generator backup & parking."
    }
  }
];

async function main() {
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  // 1. Sign in or create showcase landlord account
  let { data: authData, error: signInErr } = await supabase.auth.signInWithPassword({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD
  });

  if (signInErr || !authData.session) {
    const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      options: { data: { full_name: DEMO_NAME, phone_e164: DEMO_PHONE } }
    });
    if (signUpErr) {
      console.error("Marketplace demo signup failed:", signUpErr.message);
      process.exit(1);
    }
    if (!signUpData.session) {
      console.error("Email confirmation is still enabled — turn Confirm email OFF and retry.");
      process.exit(1);
    }
    authData = signUpData;
  }

  const userId = authData.user.id;
  const token = authData.session.access_token;
  const scoped = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });

  // 2. Activate one-time 30-day Free Pro Trial (so this showcase owner can list 7 properties/units)
  await scoped.rpc("start_free_trial_subscription");

  // 3. PDPA-safe hashed NID verification via live API (synthetic test NID -> salted SHA-256 only)
  const nidRes = await fetch("https://rentready-ai.thenerds.workers.dev/api/profile/verify-nid", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ nid_number: "1990123456", date_of_birth: "1990-05-15" })
  }).catch(() => null);
  if (nidRes?.ok) {
    console.log("Showcase landlord NID verified (PDPA-safe SHA-256 hash).");
  }

  // 4. Upsert all 7 Dhaka Marketplace Showcase Properties & Vacant Units idempotently
  let createdCount = 0;
  let skippedCount = 0;

  for (const item of LISTING_FIXTURES) {
    const { data: existingProp } = await scoped
      .from("properties")
      .select("id")
      .eq("name", item.property.name)
      .eq("is_archived", false)
      .maybeSingle();

    let propertyId = existingProp?.id;
    let buildingId;

    if (!propertyId) {
      const { data: prop, error: pErr } = await scoped
        .from("properties")
        .insert({ ...item.property, landlord_id: userId })
        .select("id")
        .single();
      if (pErr) throw pErr;
      propertyId = prop.id;

      const { data: bldg, error: bErr } = await scoped
        .from("buildings")
        .insert({ landlord_id: userId, property_id: propertyId, name: "Main Building" })
        .select("id")
        .single();
      if (bErr) throw bErr;
      buildingId = bldg.id;
    } else {
      await scoped
        .from("properties")
        .update({
          area_name: item.property.area_name,
          lat_e6: item.property.lat_e6,
          lng_e6: item.property.lng_e6
        })
        .eq("id", propertyId);
      const { data: bldg } = await scoped
        .from("buildings")
        .select("id")
        .eq("property_id", propertyId)
        .limit(1)
        .maybeSingle();
      buildingId = bldg?.id;
    }

    const { data: existingUnit } = await scoped
      .from("units")
      .select("id")
      .eq("property_id", propertyId)
      .eq("unit_code", item.unit.unit_code)
      .maybeSingle();

    if (existingUnit) {
      skippedCount += 1;
      continue;
    }

    const { error: uErr } = await scoped.from("units").insert({
      ...item.unit,
      landlord_id: userId,
      property_id: propertyId,
      building_id: buildingId
    });
    if (uErr) throw uErr;
    createdCount += 1;
    console.log(
      `Seeded [${item.unit.listing_category}] ${item.property.name} (${item.property.area_name}) — Unit ${item.unit.unit_code} — ৳${item.unit.default_rent_paisa / 100}`
    );
  }

  console.log(`\nDONE! Created ${createdCount} new marketplace listings (${skippedCount} already existed).`);
}

main().catch((err) => {
  console.error("Marketplace seed failed:", err.message || err);
  process.exit(1);
});
