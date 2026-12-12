import { getDhakaDateString } from "@rentready/shared/date";
import {
  computeDistanceKmFromE6,
  degreesToE6,
  DHAKA_LANDMARK_PRESETS,
  type ListingCategory,
  type MarketplaceAmenity
} from "@rentready/shared/marketplace";
import { formatBdt } from "@rentready/shared/money";
import { normalizeBdPhone } from "@rentready/shared/phone";
import {
  ArrowLeft,
  Bath,
  BedDouble,
  Building2,
  Calendar,
  CheckCircle2,
  Crosshair,
  Globe,
  GraduationCap,
  Home,
  MapPin,
  Mic,
  MicOff,
  Moon,
  Phone,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  Type,
  User,
  Users,
  Volume2,
  VolumeX
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Field, Input, Textarea } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { AlertBanner, EmptyState, SkeletonCards } from "../../components/ui/States";
import { type Locale, t } from "../../lib/i18n";
import { isTtsSupported, speakText, stopSpeaking } from "../../lib/speech";

interface PublicFlatListing {
  unit_id: string;
  unit_code: string;
  floor_label: string | null;
  size_sqft: number | null;
  default_rent_paisa: number;
  listing_description: string | null;
  listing_category?: ListingCategory | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  seats_available?: number | null;
  available_from?: string | null;
  amenities?: MarketplaceAmenity[] | null;
  is_featured_active?: boolean;
  property_name: string;
  address: string;
  city: string;
  area_name?: string | null;
  lat_e6?: number | null;
  lng_e6?: number | null;
  landlord_nid_verified: boolean;
  landlord_phone_verified: boolean;
}

type CategoryFilter = "all" | ListingCategory;
type BudgetFilter = "all" | "under_5k" | "5k_12k" | "12k_20k" | "over_20k";

const CATEGORY_META: Record<
  ListingCategory,
  { en: string; bn: string; sub_en: string; sub_bn: string; tone: "emerald" | "blue" | "amber" | "neutral" }
> = {
  family: {
    en: "Family Flat",
    bn: "ফ্যামিলি ফ্ল্যাট",
    sub_en: "Apartments for families",
    sub_bn: "পরিবারের জন্য বাসা",
    tone: "emerald"
  },
  student_dorm: {
    en: "Student Dorm / Mess",
    bn: "ছাত্রাবাস / মেস / সিট",
    sub_en: "Seats & rooms near campus",
    sub_bn: "বিশ্ববিদ্যালয়ের কাছে সিট",
    tone: "blue"
  },
  bachelor: {
    en: "Bachelor Flat",
    bn: "ব্যাচেলর ফ্ল্যাট",
    sub_en: "Shared & job-holder flats",
    sub_bn: "চাকরিজীবী ও ব্যাচেলর",
    tone: "amber"
  },
  sublet: {
    en: "Sublet Room",
    bn: "সাবলেট রুম",
    sub_en: "Single rooms & sublets",
    sub_bn: "একক রুম ও সাবলেট",
    tone: "neutral"
  },
  commercial: {
    en: "Office / Shop",
    bn: "অফিস / দোকান",
    sub_en: "Commercial spaces",
    sub_bn: "বাণিজ্যিক স্পেস",
    tone: "neutral"
  }
};

const AMENITY_LABELS: Record<MarketplaceAmenity, { en: string; bn: string }> = {
  gas: { en: "Gas Line", bn: "গ্যাস লাইন" },
  lift: { en: "Lift", bn: "লিফট" },
  generator: { en: "Generator", bn: "জেনারেটর" },
  wifi: { en: "Wi-Fi", bn: "ওয়াই-ফাই" },
  parking: { en: "Parking", bn: "পার্কিং" },
  cctv: { en: "CCTV", bn: "সিসিটিভি" },
  furnished: { en: "Furnished", bn: "ফার্নিশড" },
  female_only: { en: "Female Only", bn: "শুধু মহিলা" },
  meal_included: { en: "Meals Included", bn: "খাবারসহ" }
};

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function ExploreFlatsView({
  locale,
  theme,
  largeText,
  accessToken,
  embedded = false,
  onToggleLocale,
  onToggleTheme,
  onToggleLargeText,
  onBackHome,
  onRequestSubmitted
}: {
  locale: Locale;
  theme: "light" | "dark";
  largeText: boolean;
  accessToken?: string;
  embedded?: boolean;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onToggleLargeText: () => void;
  onBackHome: () => void;
  onRequestSubmitted?: () => void;
}) {
  const [flats, setFlats] = useState<PublicFlatListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [budget, setBudget] = useState<BudgetFilter>("all");
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string>("all");
  const [userCoords, setUserCoords] = useState<{ lat_e6: number; lng_e6: number } | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [speakingUnitId, setSpeakingUnitId] = useState<string | null>(null);

  // Lease Request modal state
  const [selectedFlat, setSelectedFlat] = useState<PublicFlatListing | null>(null);
  const [applicantName, setApplicantName] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [moveInDate, setMoveInDate] = useState(() => getDhakaDateString());
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedFlatCode, setSubmittedFlatCode] = useState<string | null>(null);

  const ttsAvailable = isTtsSupported();
  const voiceSearchAvailable = Boolean(getSpeechRecognitionCtor());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/public/flats");
      const json = (await res.json().catch(() => null)) as {
        data?: PublicFlatListing[];
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(json?.error ?? "Unable to load marketplace listings");
      }
      setFlats(json?.data ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : locale === "bn"
            ? "মার্কেটপ্লেসের ফ্ল্যাট তালিকা লোড করা যায়নি।"
            : "Could not load marketplace listings."
      );
    } finally {
      setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    void load();
    return () => {
      stopSpeaking();
      recognitionRef.current?.stop();
    };
  }, [load]);

  function handleNearMe() {
    if (userCoords) {
      setUserCoords(null);
      setGeoMessage(null);
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoMessage(
        locale === "bn"
          ? "আপনার ব্রাউজারে লোকেশন সুবিধা নেই — নিচের এলাকার বাটন ব্যবহার করুন।"
          : "GPS is not available in this browser — tap an area button below instead."
      );
      return;
    }
    setGeoLoading(true);
    setGeoMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat_e6: degreesToE6(pos.coords.latitude),
          lng_e6: degreesToE6(pos.coords.longitude)
        });
        setSelectedLandmarkId("all");
        setGeoLoading(false);
        setGeoMessage(
          locale === "bn"
            ? "আপনার কাছাকাছি বাসাগুলো আগে দেখানো হচ্ছে।"
            : "Showing nearest GPS-pinned rentals first."
        );
      },
      () => {
        setGeoLoading(false);
        setGeoMessage(
          locale === "bn"
            ? "লোকেশন অনুমতি পাওয়া যায়নি — নিচের এলাকা বা বিশ্ববিদ্যালয় বাছাই করুন।"
            : "Location permission denied — tap an area or university chip below."
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
    );
  }

  function handleVoiceSearch() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (voiceListening) {
      recognitionRef.current?.stop();
      setVoiceListening(false);
      return;
    }
    const rec = new Ctor();
    rec.lang = locale === "bn" ? "bn-BD" : "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const spoken = ev.results[0]?.[0]?.transcript?.trim() ?? "";
      if (spoken) {
        setSearch(spoken);
        // Helpful auto-category detection for non-tech voice seekers
        if (/student|dorm|mess|hostel|seat|ছাত্র|মেস|সিট|হোস্টেল/i.test(spoken)) {
          setCategory("student_dorm");
        } else if (/family|ফ্যামিলি|পরিবার/i.test(spoken)) {
          setCategory("family");
        } else if (/bachelor|ব্যাচেলর/i.test(spoken)) {
          setCategory("bachelor");
        } else if (/sublet|সাবলেট/i.test(spoken)) {
          setCategory("sublet");
        }
      }
      setVoiceListening(false);
    };
    rec.onerror = () => setVoiceListening(false);
    rec.onend = () => setVoiceListening(false);
    recognitionRef.current = rec;
    setVoiceListening(true);
    try {
      rec.start();
    } catch {
      setVoiceListening(false);
    }
  }

  const processedFlats = useMemo(() => {
    const q = search.trim().toLowerCase();
    const landmark = DHAKA_LANDMARK_PRESETS.find((l) => l.id === selectedLandmarkId) ?? null;

    const enriched = flats
      .filter((f) => {
        const cat: ListingCategory = f.listing_category ?? "family";
        if (category !== "all" && cat !== category) return false;

        if (budget === "under_5k" && f.default_rent_paisa > 500_000) return false;
        if (
          budget === "5k_12k" &&
          (f.default_rent_paisa < 500_000 || f.default_rent_paisa > 1_200_000)
        )
          return false;
        if (
          budget === "12k_20k" &&
          (f.default_rent_paisa < 1_200_000 || f.default_rent_paisa > 2_000_000)
        )
          return false;
        if (budget === "over_20k" && f.default_rent_paisa < 2_000_000) return false;

        if (landmark) {
          const hay = `${f.area_name ?? ""} ${f.address} ${f.property_name} ${f.listing_description ?? ""}`.toLowerCase();
          const textMatches = hay.includes(landmark.query);
          const nearByCoords =
            f.lat_e6 != null &&
            f.lng_e6 != null &&
            computeDistanceKmFromE6(landmark.lat_e6, landmark.lng_e6, f.lat_e6, f.lng_e6) <= 4.5;
          if (!textMatches && !nearByCoords) return false;
        }

        if (q) {
          const hay = `${f.property_name} ${f.address} ${f.city} ${f.area_name ?? ""} ${f.unit_code} ${f.listing_description ?? ""} ${(f.amenities ?? []).join(" ")}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((f) => {
        const refLat = userCoords?.lat_e6 ?? landmark?.lat_e6 ?? null;
        const refLng = userCoords?.lng_e6 ?? landmark?.lng_e6 ?? null;
        const distanceKm =
          refLat != null && refLng != null && f.lat_e6 != null && f.lng_e6 != null
            ? computeDistanceKmFromE6(refLat, refLng, f.lat_e6, f.lng_e6)
            : null;
        return { ...f, distanceKm };
      });

    enriched.sort((a, b) => {
      // Featured verified listings stay pinned first unless explicit Near Me GPS sorting is active
      if (userCoords) {
        if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm != null) return -1;
        if (b.distanceKm != null) return 1;
      }
      const featDiff = Number(Boolean(b.is_featured_active)) - Number(Boolean(a.is_featured_active));
      if (featDiff !== 0) return featDiff;
      return 0;
    });

    return enriched;
  }, [flats, category, budget, selectedLandmarkId, search, userCoords]);

  function toggleReadFlat(flat: PublicFlatListing & { distanceKm: number | null }) {
    if (!ttsAvailable) return;
    if (speakingUnitId === flat.unit_id) {
      stopSpeaking();
      setSpeakingUnitId(null);
      return;
    }
    const rentFormatted = formatBdt(flat.default_rent_paisa, locale);
    const cat = flat.listing_category ?? "family";
    const catLabel = locale === "bn" ? CATEGORY_META[cat].bn : CATEGORY_META[cat].en;
    const verifiedNote = flat.landlord_nid_verified
      ? locale === "bn"
        ? "বাড়িওয়ালার এনআইডি যাচাইকৃত।"
        : "Landlord NID verified."
      : "";
    const detailPart =
      cat === "student_dorm" && flat.seats_available
        ? locale === "bn"
          ? `${flat.seats_available}টি সিট খালি।`
          : `${flat.seats_available} seats available.`
        : flat.bedrooms
          ? locale === "bn"
            ? `${flat.bedrooms} বেডরুম।`
            : `${flat.bedrooms} bedrooms.`
          : "";
    const distPart =
      flat.distanceKm != null
        ? locale === "bn"
          ? `দূরত্ব প্রায় ${flat.distanceKm} কিলোমিটার।`
          : `Approximately ${flat.distanceKm} kilometers away.`
        : "";
    const text =
      locale === "bn"
        ? `${catLabel}। ${flat.property_name}, ফ্ল্যাট ${flat.unit_code}। ঠিকানা: ${flat.area_name ? `${flat.area_name}, ` : ""}${flat.address}, ${flat.city}। মাসিক ভাড়া ${rentFormatted}। ${detailPart} ${distPart} ${verifiedNote} ${flat.listing_description ?? ""}`
        : `${catLabel}. ${flat.property_name}, Unit ${flat.unit_code}. Address: ${flat.area_name ? `${flat.area_name}, ` : ""}${flat.address}, ${flat.city}. Monthly rent ${rentFormatted}. ${detailPart} ${distPart} ${verifiedNote} ${flat.listing_description ?? ""}`;

    setSpeakingUnitId(flat.unit_id);
    speakText(text, locale, () => setSpeakingUnitId(null));
  }

  function buildWhatsAppShareUrl(flat: PublicFlatListing): string {
    const rent = formatBdt(flat.default_rent_paisa, locale);
    const cat = CATEGORY_META[flat.listing_category ?? "family"];
    const origin = typeof window !== "undefined" ? window.location.origin : "https://rentready-ai.thenerds.workers.dev";
    const msg =
      locale === "bn"
        ? `RentReady যাচাইকৃত ভাড়া (${cat.bn}): ${flat.property_name} — ফ্ল্যাট ${flat.unit_code}, ${flat.area_name ?? flat.address}, ${flat.city}। ভাড়া: ${rent}/মাস (০% দালাল কমিশন)। দেখুন: ${origin}/explore`
        : `RentReady Verified Rental (${cat.en}): ${flat.property_name} — Unit ${flat.unit_code}, ${flat.area_name ?? flat.address}, ${flat.city}. Rent: ${rent}/mo (0% broker commission). View: ${origin}/explore`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }

  async function submitLeaseRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFlat) return;
    setSubmitError(null);
    try {
      normalizeBdPhone(applicantPhone);
    } catch {
      setSubmitError(
        locale === "bn"
          ? "সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 019XXXXXXXX)।"
          : "Please enter a valid Bangladesh mobile number (e.g. 019XXXXXXXX)."
      );
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const res = await fetch("/api/public/lease-requests", {
        method: "POST",
        headers,
        body: JSON.stringify({
          unit_id: selectedFlat.unit_id,
          applicant_name: applicantName.trim(),
          applicant_phone: applicantPhone.trim(),
          preferred_move_in: moveInDate,
          message: message.trim() || undefined
        })
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error ?? "Unable to send lease request.");
      }
      setSubmittedFlatCode(`${selectedFlat.property_name} — ${selectedFlat.unit_code}`);
      setSelectedFlat(null);
      setApplicantName("");
      setApplicantPhone("");
      setMessage("");
      onRequestSubmitted?.();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to submit lease request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={embedded ? "text-[var(--ink-primary)]" : "min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]"}>
      {/* Sticky Frosted Native App Bar (hidden when embedded inside Tenant Portal) */}
      {!embedded && (
      <header className="glass-bar sticky top-0 z-30 border-b border-[var(--border-subtle)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onBackHome}
              className="flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--ink-secondary)] hover:border-[#046c4e] hover:text-[#046c4e]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">
                {locale === "bn" ? "মালিক লগইন" : "Landlord Login"}
              </span>
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold sm:text-base">
                <span>{locale === "bn" ? "রেন্টরেডি" : "RentReady"}</span>
                <span className="hidden sm:inline">
                  {locale === "bn" ? " মার্কেটপ্লেস" : " Marketplace"}
                </span>
              </h1>
              <p className="hidden truncate text-[11px] text-[var(--ink-muted)] sm:block">
                {locale === "bn"
                  ? "০% দালাল কমিশন · এনআইডি যাচাইকৃত বাড়িওয়ালা · ফ্যামিলি ও ছাত্রাবাস"
                  : "0% Broker Commission · NID-Verified Landlords · Families & Student Dorms"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleLargeText}
              aria-pressed={largeText}
              title={locale === "bn" ? "বড় লেখা (সহজ পাঠ)" : "Toggle Large Text (A+)"}
              className={`flex min-h-10 min-w-10 cursor-pointer items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-extrabold ${
                largeText
                  ? "border-[#046c4e] bg-[#046c4e] text-white"
                  : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
              }`}
            >
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
              A+
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleLocale}
              className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--ink-secondary)]"
            >
              <Globe className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
              {locale === "bn" ? "EN" : "বাংলা"}
            </button>
          </div>
        </div>
      </header>
      )}

      <main className={embedded ? "space-y-5" : "mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6"}>
        {/* Non-Tech Friendly Native Wallet-Style Marketplace Hero */}
        <section className="wallet-hero rounded-3xl p-5 text-white sm:p-6">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-100">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "দালালমুক্ত · সরাসরি বাড়িওয়ালা" : "Zero Brokers · Direct Owners"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1">
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "ভয়েস সার্চ ও বাংলা অডিও রিডার" : "Voice Search & Bangla Audio Reader"}
            </span>
          </div>
          <h2 className="mt-3 text-xl font-extrabold leading-tight sm:text-2xl">
            {locale === "bn"
              ? "আপনার পছন্দের যাচাইকৃত ফ্ল্যাট বা ছাত্রাবাস খুঁজুন — লগইন ছাড়াই"
              : "Find Verified Family Flats & Student Dorms Near You — No Login Needed"}
          </h2>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-emerald-50/95 sm:text-sm">
            {locale === "bn"
              ? "কোনো লগইন বা ফর্মের ঝামেলা নেই। নিচে ধরন বাছাই করুন, 'আমার কাছাকাছি' চাপুন অথবা মুখে বলে খুঁজুন — সরাসরি বাড়িওয়ালার ইনবক্সে ভিজিট/ভাড়ার আবেদন পাঠান।"
              : "Pick Family or Student Dorm below, tap 'Find Near Me' or speak in Bangla, listen to any listing out loud, and send your visit or lease request directly to the verified owner."}
          </p>

          {/* Search + Voice + Near Me Bar */}
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  locale === "bn"
                    ? "এলাকা, বিশ্ববিদ্যালয় বা বাসার নাম লিখুন (যেমন: মিরপুর, বসুন্ধরা, NSU)..."
                    : "Search area, university, or building (e.g. Mirpur, Bashundhara, NSU)..."
                }
                className="min-h-12 w-full rounded-xl border-0 bg-white pr-12 pl-10 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-300 focus:outline-none"
              />
              {voiceSearchAvailable && (
                <button
                  type="button"
                  onClick={handleVoiceSearch}
                  aria-label={locale === "bn" ? "মুখে বলে খুঁজুন" : "Voice search"}
                  title={locale === "bn" ? "মুখে বলে খুঁজুন" : "Tap to search by voice"}
                  className={`absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                    voiceListening
                      ? "animate-pulse bg-rose-600 text-white"
                      : "bg-emerald-50 text-[#046c4e] hover:bg-emerald-100"
                  }`}
                >
                  {voiceListening ? (
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={geoLoading}
              onClick={handleNearMe}
              className={`inline-flex min-h-12 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold shadow-xs transition-colors ${
                userCoords
                  ? "bg-amber-300 text-slate-950 hover:bg-amber-200"
                  : "bg-white text-[#046c4e] hover:bg-emerald-50"
              }`}
            >
              <Crosshair className="h-4 w-4" aria-hidden="true" />
              {geoLoading
                ? locale === "bn"
                  ? "লোকেশন খোঁজা হচ্ছে..."
                  : "Locating..."
                : userCoords
                  ? locale === "bn"
                    ? "কাছাকাছি চালু ✓"
                    : "Near Me Active ✓"
                  : locale === "bn"
                    ? "আমার কাছাকাছি খুঁজুন"
                    : "Find Near Me"}
            </button>
          </div>
          {geoMessage && <p className="mt-2 text-xs font-semibold text-amber-200">{geoMessage}</p>}
        </section>

        {/* Snap-Scrolling Visual Category Tiles on Mobile, 5-Col Grid on Desktop */}
        <section aria-label={locale === "bn" ? "ভাড়ার ধরন নির্বাচন" : "Rental categories"}>
          <div className="no-scrollbar flex snap-x gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-5 sm:overflow-visible">
            {(
              [
                {
                  id: "all" as const,
                  icon: Home,
                  en: "All Verified",
                  bn: "সব বাসা ও সিট",
                  sub_en: loading ? "Loading..." : `${flats.length} live`,
                  sub_bn: loading ? "লোড হচ্ছে..." : `${flats.length}টি উপলব্ধ`
                },
                {
                  id: "family" as const,
                  icon: Users,
                  en: CATEGORY_META.family.en,
                  bn: CATEGORY_META.family.bn,
                  sub_en: CATEGORY_META.family.sub_en,
                  sub_bn: CATEGORY_META.family.sub_bn
                },
                {
                  id: "student_dorm" as const,
                  icon: GraduationCap,
                  en: CATEGORY_META.student_dorm.en,
                  bn: CATEGORY_META.student_dorm.bn,
                  sub_en: CATEGORY_META.student_dorm.sub_en,
                  sub_bn: CATEGORY_META.student_dorm.sub_bn
                },
                {
                  id: "bachelor" as const,
                  icon: User,
                  en: CATEGORY_META.bachelor.en,
                  bn: CATEGORY_META.bachelor.bn,
                  sub_en: CATEGORY_META.bachelor.sub_en,
                  sub_bn: CATEGORY_META.bachelor.sub_bn
                },
                {
                  id: "commercial" as const,
                  icon: Store,
                  en: CATEGORY_META.commercial.en,
                  bn: CATEGORY_META.commercial.bn,
                  sub_en: CATEGORY_META.commercial.sub_en,
                  sub_bn: CATEGORY_META.commercial.sub_bn
                }
              ] as const
            ).map((tile) => {
              const Icon = tile.icon;
              const active = category === tile.id;
              return (
                <button
                  key={tile.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(tile.id)}
                  className={`flex min-h-20 min-w-[144px] shrink-0 snap-start cursor-pointer flex-col items-start justify-between rounded-2xl border-2 p-3 text-left transition-all active:scale-[0.97] sm:min-w-0 ${
                    active
                      ? "border-[#046c4e] bg-emerald-50/80 shadow-xs"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[#046c4e]/50"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                        active ? "bg-[#046c4e] text-white" : "bg-[var(--bg-subtle)] text-[#046c4e]"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    {active && <CheckCircle2 className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />}
                  </div>
                  <div className="mt-2">
                    <p className="text-xs font-extrabold text-[var(--ink-primary)] sm:text-sm">
                      {locale === "bn" ? tile.bn : tile.en}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      {locale === "bn" ? tile.sub_bn : tile.sub_en}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 1-Tap Area / University Landmark Chips + Budget Presets */}
        <section className="surface-card space-y-3 rounded-2xl p-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              {locale === "bn"
                ? "এলাকা বা বিশ্ববিদ্যালয়ের পাশে খুঁজুন (১ ট্যাপে)"
                : "Popular Areas & University Corridors (1-Tap)"}
            </p>
            <div className="no-scrollbar flex snap-x gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
              <button
                type="button"
                onClick={() => setSelectedLandmarkId("all")}
                className={`min-h-11 shrink-0 snap-start cursor-pointer rounded-full border px-3.5 text-xs font-bold transition-all active:scale-95 ${
                  selectedLandmarkId === "all"
                    ? "border-[#046c4e] bg-[#046c4e] text-white"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[#046c4e]"
                }`}
              >
                {locale === "bn" ? "সব এলাকা" : "All Areas"}
              </button>
              {DHAKA_LANDMARK_PRESETS.map((lm) => {
                const active = selectedLandmarkId === lm.id;
                return (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => setSelectedLandmarkId(active ? "all" : lm.id)}
                    className={`min-h-11 shrink-0 snap-start cursor-pointer rounded-full border px-3.5 text-xs font-bold transition-all active:scale-95 ${
                      active
                        ? "border-[#046c4e] bg-[#046c4e] text-white"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[#046c4e]"
                    }`}
                  >
                    {locale === "bn" ? lm.label_bn : lm.label_en}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              {locale === "bn" ? "মাসিক বাজেট বাছাই করুন" : "Monthly Budget Preset"}
            </p>
            <div className="no-scrollbar flex snap-x gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
              {(
                [
                  { id: "all" as const, en: "Any Budget", bn: "সব বাজেট" },
                  { id: "under_5k" as const, en: "Under ৳5,000 (Seat)", bn: "৳৫,০০০-এর নিচে (সিট)" },
                  { id: "5k_12k" as const, en: "৳5,000 – ৳12,000", bn: "৳৫,০০০ – ৳১২,০০০" },
                  { id: "12k_20k" as const, en: "৳12,000 – ৳20,000", bn: "৳১২,০০০ – ৳২০,০০০" },
                  { id: "over_20k" as const, en: "৳20,000+", bn: "৳২০,০০০+" }
                ] as const
              ).map((b) => {
                const active = budget === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBudget(b.id)}
                    className={`min-h-11 shrink-0 snap-start cursor-pointer rounded-full border px-3.5 text-xs font-bold transition-all active:scale-95 ${
                      active
                        ? "border-[#046c4e] bg-[#046c4e] text-white"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[#046c4e]"
                    }`}
                  >
                    {locale === "bn" ? b.bn : b.en}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {submittedFlatCode && (
          <AlertBanner
            tone="success"
            message={
              locale === "bn"
                ? `আপনার ভাড়ার / ভিজিট আবেদন সফলভাবে পাঠানো হয়েছে (${submittedFlatCode})! বাড়িওয়ালা আপনার মোবাইলে যোগাযোগ করবেন।`
                : `Your visit / lease request for ${submittedFlatCode} has been sent directly to the verified landlord!`
            }
            onDismiss={() => setSubmittedFlatCode(null)}
          />
        )}

        {error && <AlertBanner tone="error" message={error} onRetry={() => void load()} />}

        {/* Results Header */}
        {!loading && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <p className="font-semibold">
              {locale === "bn"
                ? `${processedFlats.length}টি যাচাইকৃত ফ্ল্যাট / সিট পাওয়া গেছে`
                : `Showing ${processedFlats.length} verified rental listing${processedFlats.length === 1 ? "" : "s"}`}
            </p>
            {(category !== "all" || budget !== "all" || selectedLandmarkId !== "all" || search) && (
              <button
                type="button"
                onClick={() => {
                  setCategory("all");
                  setBudget("all");
                  setSelectedLandmarkId("all");
                  setSearch("");
                }}
                className="cursor-pointer font-bold text-[#046c4e] underline"
              >
                {locale === "bn" ? "সব ফিল্টার মুছুন" : "Reset all filters"}
              </button>
            )}
          </div>
        )}

        {/* Listings Grid */}
        {loading ? (
          <SkeletonCards count={6} />
        ) : processedFlats.length === 0 ? (
          <EmptyState
            icon={<Home className="h-6 w-6" aria-hidden="true" />}
            title={
              locale === "bn"
                ? "এই ফিল্টারে কোনো খালি বাসা বা সিট পাওয়া যায়নি"
                : "No verified rentals match these filters"
            }
            description={
              locale === "bn"
                ? "অন্য এলাকা বা বাজেট বাছাই করুন। বাড়িওয়ালারা নতুন ফ্ল্যাট পাবলিশ করলেই সাথে সাথে এখানে দেখা যাবে।"
                : "Try another area or budget preset. Listings appear here in real time whenever verified landlords publish a vacant flat or student dorm seat."
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {processedFlats.map((flat) => {
              const isSpeaking = speakingUnitId === flat.unit_id;
              const cat: ListingCategory = flat.listing_category ?? "family";
              const catMeta = CATEGORY_META[cat];
              const amenities = Array.isArray(flat.amenities) ? flat.amenities : [];
              return (
                <article
                  key={flat.unit_id}
                  className={`surface-card flex flex-col justify-between rounded-3xl p-5 transition-all hover:shadow-md active:scale-[0.99] ${
                    flat.is_featured_active
                      ? "border-2 border-amber-400/90 ring-1 ring-amber-200/50"
                      : "hover:border-[#046c4e]"
                  }`}
                >
                  <div>
                    {/* Trust & Featured Badges */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {flat.is_featured_active && (
                        <Badge tone="amber">
                          <Sparkles className="mr-0.5 inline h-3 w-3" aria-hidden="true" />
                          {locale === "bn" ? "ফিচার্ড" : "Featured"}
                        </Badge>
                      )}
                      <Badge tone={catMeta.tone}>
                        {locale === "bn" ? catMeta.bn : catMeta.en}
                      </Badge>
                      {flat.landlord_nid_verified && (
                        <Badge tone="emerald">
                          <ShieldCheck className="mr-0.5 inline h-3 w-3" aria-hidden="true" />
                          {locale === "bn" ? "NID যাচাইকৃত" : "NID Verified"}
                        </Badge>
                      )}
                      {flat.distanceKm != null && (
                        <Badge tone="blue">
                          {locale === "bn"
                            ? `${flat.distanceKm} কিমি দূরে`
                            : `${flat.distanceKm} km away`}
                        </Badge>
                      )}
                    </div>

                    {/* Title & Rent */}
                    <div className="mt-3 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-extrabold text-[var(--ink-primary)]">
                          {flat.property_name}
                        </h3>
                        <p className="mt-0.5 text-xs font-bold text-[#046c4e]">
                          {cat === "student_dorm"
                            ? locale === "bn"
                              ? `রুম/সিট ${flat.unit_code}`
                              : `Room / Seat ${flat.unit_code}`
                            : locale === "bn"
                              ? `ফ্ল্যাট ${flat.unit_code}`
                              : `Unit ${flat.unit_code}`}
                          {flat.floor_label ? ` · ${flat.floor_label}` : ""}
                          {flat.size_sqft ? ` · ${flat.size_sqft} sqft` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="tabular-nums text-lg font-extrabold text-[#046c4e]">
                          {formatBdt(flat.default_rent_paisa, locale)}
                        </p>
                        <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                          {cat === "student_dorm"
                            ? locale === "bn"
                              ? "/ মাস (সিট)"
                              : "/ month (seat)"
                            : locale === "bn"
                              ? "/ মাস"
                              : "/ month"}
                        </p>
                      </div>
                    </div>

                    {/* Address */}
                    <p className="mt-2.5 flex items-start gap-1.5 text-xs text-[var(--ink-secondary)]">
                      <MapPin
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                        aria-hidden="true"
                      />
                      <span>
                        {flat.area_name ? `${flat.area_name} · ` : ""}
                        {flat.address}, {flat.city}
                      </span>
                    </p>

                    {/* Beds / Baths / Seats / Available From */}
                    {(flat.bedrooms != null ||
                      flat.bathrooms != null ||
                      flat.seats_available != null ||
                      flat.available_from) && (
                      <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
                        {flat.seats_available != null && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1">
                            <GraduationCap className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                            {flat.seats_available} {locale === "bn" ? "সিট খালি" : "seats"}
                          </span>
                        )}
                        {flat.bedrooms != null && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1">
                            <BedDouble className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                            {flat.bedrooms} {locale === "bn" ? "বেড" : "Bed"}
                          </span>
                        )}
                        {flat.bathrooms != null && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1">
                            <Bath className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                            {flat.bathrooms} {locale === "bn" ? "বাথ" : "Bath"}
                          </span>
                        )}
                        {flat.available_from && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1">
                            <Calendar className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                            {flat.available_from}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Amenities */}
                    {amenities.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {amenities.map((am) => (
                          <span
                            key={am}
                            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]"
                          >
                            {AMENITY_LABELS[am]
                              ? locale === "bn"
                                ? AMENITY_LABELS[am].bn
                                : AMENITY_LABELS[am].en
                              : am}
                          </span>
                        ))}
                      </div>
                    )}

                    {flat.listing_description && (
                      <p className="mt-2.5 line-clamp-3 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {flat.listing_description}
                      </p>
                    )}
                  </div>

                  {/* Accessible Big Action Bar */}
                  <div className="mt-4 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-3.5">
                    {ttsAvailable && (
                      <Button
                        type="button"
                        variant={isSpeaking ? "primary" : "secondary"}
                        size="sm"
                        onClick={() => toggleReadFlat(flat)}
                        aria-label={
                          locale === "bn" ? "এই ফ্ল্যাটের তথ্য শুনুন" : "Listen to flat details"
                        }
                        className="min-h-11 shrink-0"
                      >
                        {isSpeaking ? (
                          <VolumeX className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
                        )}
                        {isSpeaking
                          ? locale === "bn"
                            ? "থামান"
                            : "Stop"
                          : locale === "bn"
                            ? "শুনুন"
                            : "Listen"}
                      </Button>
                    )}

                    <a
                      href={buildWhatsAppShareUrl(flat)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={locale === "bn" ? "হোয়াটসঅ্যাপে শেয়ার করুন" : "Share on WhatsApp"}
                      title={locale === "bn" ? "হোয়াটসঅ্যাপে শেয়ার" : "Share on WhatsApp"}
                      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[#046c4e] hover:text-[#046c4e]"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                    </a>

                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setSelectedFlat(flat);
                        setSubmitError(null);
                      }}
                      className="min-h-11 flex-1 font-bold"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      {locale === "bn" ? "ভিজিট / আবেদন" : "Request Lease"}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Public Lease Request Modal */}
      <Modal
        open={Boolean(selectedFlat)}
        onClose={() => setSelectedFlat(null)}
        titleId="public-lease-request-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "সরাসরি ভাড়ার / ভিজিট আবেদন" : "Request Lease / Visit"}
          </span>
        }
      >
        {selectedFlat && (
          <form onSubmit={submitLeaseRequest} className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
              <p className="font-bold">
                {selectedFlat.property_name} —{" "}
                {locale === "bn"
                  ? `ফ্ল্যাট ${selectedFlat.unit_code}`
                  : `Unit ${selectedFlat.unit_code}`}
              </p>
              <p className="mt-0.5">
                {formatBdt(selectedFlat.default_rent_paisa, locale)}{" "}
                {locale === "bn" ? "/ মাস" : "/ month"} ·{" "}
                {selectedFlat.area_name ? `${selectedFlat.area_name}, ` : ""}
                {selectedFlat.city}
              </p>
            </div>

            {submitError && <AlertBanner tone="error" message={submitError} />}

            <Field
              id="req-applicant-name"
              label={locale === "bn" ? "আপনার পূর্ণ নাম" : "Your Full Name"}
              required
            >
              <div className="relative">
                <User
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="req-applicant-name"
                  required
                  minLength={2}
                  maxLength={120}
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder={locale === "bn" ? "যেমন: তানভীর আহমেদ" : "e.g. Tanvir Ahmed"}
                  className="pl-9"
                />
              </div>
            </Field>

            <Field
              id="req-applicant-phone"
              label={locale === "bn" ? "আপনার মোবাইল নম্বর" : "Your Mobile Number"}
              required
            >
              <div className="relative">
                <Phone
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="req-applicant-phone"
                  required
                  type="tel"
                  value={applicantPhone}
                  onChange={(e) => setApplicantPhone(e.target.value)}
                  placeholder="019XXXXXXXX"
                  className="pl-9 tabular-nums"
                />
              </div>
            </Field>

            <Field
              id="req-move-in-date"
              label={locale === "bn" ? "কবে থেকে উঠতে চান?" : "Preferred Move-In Date"}
              required
            >
              <div className="relative">
                <Calendar
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="req-move-in-date"
                  required
                  type="date"
                  value={moveInDate}
                  onChange={(e) => setMoveInDate(e.target.value)}
                  className="pl-9"
                />
              </div>
            </Field>

            <Field
              id="req-message"
              label={
                locale === "bn"
                  ? "পরিচয় বা অতিরিক্ত তথ্য (ঐচ্ছিক)"
                  : "Short Note (Family / University / Occupation)"
              }
            >
              <Textarea
                id="req-message"
                rows={2}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  locale === "bn"
                    ? "যেমন: আমরা ছোট পরিবার / আমি NSU-এর ছাত্র..."
                    : "e.g. Small family of 3 / NSU student looking for quiet room..."
                }
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setSelectedFlat(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" variant="primary" loading={submitting}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {locale === "bn" ? "আবেদন পাঠান" : "Send Request"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
