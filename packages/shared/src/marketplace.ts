export type ListingCategory = "family" | "student_dorm" | "bachelor" | "sublet" | "commercial";

export type MarketplaceAmenity =
  | "gas"
  | "lift"
  | "generator"
  | "wifi"
  | "parking"
  | "cctv"
  | "furnished"
  | "female_only"
  | "meal_included";

export type BoostPackageCode = "featured_7d" | "featured_30d" | "promo_pack_30d";

export const MARKETPLACE_CATEGORIES: readonly ListingCategory[] = [
  "family",
  "student_dorm",
  "bachelor",
  "sublet",
  "commercial"
] as const;

export const MARKETPLACE_AMENITIES: readonly MarketplaceAmenity[] = [
  "gas",
  "lift",
  "generator",
  "wifi",
  "parking",
  "cctv",
  "furnished",
  "female_only",
  "meal_included"
] as const;

export interface BoostPackageSpec {
  code: BoostPackageCode;
  duration_days: number;
  amount_paisa: number;
  label_en: string;
  label_bn: string;
  tagline_en: string;
  tagline_bn: string;
}

export const BOOST_CATALOG: Record<BoostPackageCode, BoostPackageSpec> = {
  featured_7d: {
    code: "featured_7d",
    duration_days: 7,
    amount_paisa: 19_900, // ৳199
    label_en: "7-Day Featured Pin",
    label_bn: "৭ দিনের ফিচার্ড পিন",
    tagline_en: "Pinned at top of area search with Featured Verified badge",
    tagline_bn: "এলাকার সার্চের শীর্ষে থাকবে + ফিচার্ড ভেরিফায়েড ব্যাজ"
  },
  featured_30d: {
    code: "featured_30d",
    duration_days: 30,
    amount_paisa: 49_900, // ৳499
    label_en: "30-Day Featured Pin",
    label_bn: "৩০ দিনের ফিচার্ড পিন",
    tagline_en: "Full-month top placement for faster family & student bookings",
    tagline_bn: "পুরো মাস শীর্ষে থাকুন — দ্রুত ফ্যামিলি ও স্টুডেন্ট ভাড়াটিয়া পান"
  },
  promo_pack_30d: {
    code: "promo_pack_30d",
    duration_days: 30,
    amount_paisa: 99_900, // ৳999
    label_en: "30-Day Featured + Local Promo Pack",
    label_bn: "৩০ দিন ফিচার্ড + লোকাল প্রোমো প্যাক",
    tagline_en: "Top placement + managed campus/local social boost into your inbox",
    tagline_bn: "শীর্ষ প্লেসমেন্ট + স্থানীয় ও ক্যাম্পাস সোশ্যাল বুস্ট সরাসরি ইনবক্সে"
  }
};

export interface LandmarkPreset {
  id: string;
  query: string;
  label_en: string;
  label_bn: string;
  lat_e6: number;
  lng_e6: number;
}

export const DHAKA_LANDMARK_PRESETS: readonly LandmarkPreset[] = [
  {
    id: "bashundhara",
    query: "bashundhara",
    label_en: "Bashundhara (NSU / IUB)",
    label_bn: "বসুন্ধরা (NSU / IUB)",
    lat_e6: 23_815_100,
    lng_e6: 90_425_500
  },
  {
    id: "dhanmondi",
    query: "dhanmondi",
    label_en: "Dhanmondi (DIU / UIU)",
    label_bn: "ধানমন্ডি (DIU / UIU)",
    lat_e6: 23_746_500,
    lng_e6: 90_376_000
  },
  {
    id: "mirpur",
    query: "mirpur",
    label_en: "Mirpur",
    label_bn: "মিরপুর",
    lat_e6: 23_806_900,
    lng_e6: 90_368_700
  },
  {
    id: "uttara",
    query: "uttara",
    label_en: "Uttara",
    label_bn: "উত্তরা",
    lat_e6: 23_875_900,
    lng_e6: 90_379_500
  },
  {
    id: "mohammadpur",
    query: "mohammadpur",
    label_en: "Mohammadpur",
    label_bn: "মোহাম্মদপুর",
    lat_e6: 23_766_200,
    lng_e6: 90_358_900
  },
  {
    id: "badda",
    query: "badda",
    label_en: "Badda / Aftabnagar (BRAC / EWU)",
    label_bn: "বাড্ডা / আফতাবনগর (BRAC / EWU)",
    lat_e6: 23_774_600,
    lng_e6: 90_426_600
  },
  {
    id: "azimpur",
    query: "azimpur",
    label_en: "Azimpur (DU / BUET)",
    label_bn: "আজিমপুর (ঢাবি / বুয়েট)",
    lat_e6: 23_727_500,
    lng_e6: 90_386_800
  }
] as const;

export function degreesToE6(deg: number): number {
  if (!Number.isFinite(deg)) {
    throw new RangeError("Coordinate must be finite");
  }
  return Math.round(deg * 1_000_000);
}

/**
 * Computes approximate great-circle distance in kilometers (rounded to 1 decimal)
 * from integer micro-degree coordinates (lat_e6 / lng_e6).
 */
export function computeDistanceKmFromE6(
  lat1E6: number,
  lng1E6: number,
  lat2E6: number,
  lng2E6: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const lat1 = lat1E6 / 1_000_000;
  const lng1 = lng1E6 / 1_000_000;
  const lat2 = lat2E6 / 1_000_000;
  const lng2 = lng2E6 / 1_000_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const km = 6371 * c;
  return Math.round(km * 10) / 10;
}
