import { getDhakaDateString } from "@rentready/shared/date";
import { formatBdt } from "@rentready/shared/money";
import { normalizeBdPhone } from "@rentready/shared/phone";
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Globe,
  Home,
  MapPin,
  Moon,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Sun,
  Type,
  User,
  Volume2,
  VolumeX
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
  property_name: string;
  address: string;
  city: string;
  landlord_nid_verified: boolean;
  landlord_phone_verified: boolean;
}

export function ExploreFlatsView({
  locale,
  theme,
  largeText,
  onToggleLocale,
  onToggleTheme,
  onToggleLargeText,
  onBackHome
}: {
  locale: Locale;
  theme: "light" | "dark";
  largeText: boolean;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onToggleLargeText: () => void;
  onBackHome: () => void;
}) {
  const [flats, setFlats] = useState<PublicFlatListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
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
        throw new Error(json?.error ?? "Unable to load available flats");
      }
      setFlats(json?.data ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : locale === "bn"
            ? "খালি ফ্ল্যাটের তালিকা লোড করা যায়নি।"
            : "Could not load available flats."
      );
    } finally {
      setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    void load();
    return () => stopSpeaking();
  }, [load]);

  const filtered = flats.filter((f) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${f.property_name} ${f.address} ${f.city} ${f.unit_code} ${f.listing_description ?? ""}`
      .toLowerCase()
      .includes(q);
  });

  function toggleReadFlat(flat: PublicFlatListing) {
    if (!ttsAvailable) return;
    if (speakingUnitId === flat.unit_id) {
      stopSpeaking();
      setSpeakingUnitId(null);
      return;
    }
    const rentStr = formatBdt(flat.default_rent_paisa, locale);
    const text =
      locale === "bn"
        ? `${flat.property_name}, ফ্ল্যাট ${flat.unit_code}, ঠিকানা ${flat.address}, ${flat.city}। মাসিক ভাড়া ${rentStr}। ${flat.size_sqft ? `আয়তন ${flat.size_sqft} বর্গফুট। ` : ""}${flat.listing_description ?? ""}`
        : `${flat.property_name}, Flat ${flat.unit_code}, located at ${flat.address}, ${flat.city}. Monthly rent is ${rentStr}. ${flat.size_sqft ? `Size ${flat.size_sqft} square feet. ` : ""}${flat.listing_description ?? ""}`;
    setSpeakingUnitId(flat.unit_id);
    speakText(text, locale, (active) => {
      if (!active) setSpeakingUnitId(null);
    });
  }

  async function handleSubmitLeaseRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFlat) return;
    setSubmitError(null);

    let normalizedPhone: string;
    try {
      normalizedPhone = normalizeBdPhone(applicantPhone.trim());
    } catch {
      setSubmitError(
        locale === "bn"
          ? "সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 019XXXXXXXX)"
          : "Enter a valid Bangladesh mobile number (e.g. 019XXXXXXXX)"
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/lease-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unit_id: selectedFlat.unit_id,
          applicant_name: applicantName.trim(),
          applicant_phone: normalizedPhone,
          preferred_move_in: moveInDate,
          message: message.trim() || undefined
        })
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error ?? "Could not submit lease request");
      }
      setSubmittedFlatCode(`${selectedFlat.property_name} — ${selectedFlat.unit_code}`);
      setSelectedFlat(null);
      setApplicantName("");
      setApplicantPhone("");
      setMessage("");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not submit request");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Top Accessible Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Button variant="secondary" size="sm" onClick={onBackHome}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {locale === "bn" ? "মালিক লগইন" : "Landlord Login"}
            </Button>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#046c4e] text-white">
                <Building2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-extrabold tracking-tight">RentReady</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={largeText ? "primary" : "secondary"}
              size="sm"
              onClick={onToggleLargeText}
              aria-pressed={largeText}
            >
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? (largeText ? "বড় লেখা ✓" : "বড় লেখা") : largeText ? "A+ On" : "Text A+"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Light Mode" : "Dark Mode"}
            >
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
            <Button variant="secondary" size="sm" onClick={onToggleLocale}>
              <Globe className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              {t(locale, "switchLang")}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Hero Banner */}
        <section className="rounded-2xl bg-gradient-to-br from-[#0c231c] via-[#046c4e] to-[#0b5c45] p-6 text-white shadow-md">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-emerald-100">
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === "bn" ? "যাচাইকৃত খালি ফ্ল্যাট খুঁজুন" : "Verified Vacant Flat Discovery"}
          </span>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
            {locale === "bn"
              ? "পছন্দের ফ্ল্যাট দেখুন ও সরাসরি ভাড়ার আবেদন করুন"
              : "Browse Available Flats & Request a Lease Directly"}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-emerald-100">
            {locale === "bn"
              ? "কোনো দালাল বা অ্যাকাউন্ট ছাড়াই বাড়িওয়ালার তালিকাভুক্ত খালি ফ্ল্যাট দেখুন, শুনুন এবং ১ ক্লিকে ভাড়ার অনুরোধ পাঠান।"
              : "Browse landlord-listed vacant flats with zero brokerage, tap Listen for Bangla/English voice readout, and submit a lease request in 1 step."}
          </p>

          <div className="mt-4 max-w-md">
            <label htmlFor="explore-city-search" className="sr-only">
              {locale === "bn" ? "এলাকা বা শহর খুঁজুন" : "Search area, building, or city"}
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-emerald-900"
                aria-hidden="true"
              />
              <input
                id="explore-city-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  locale === "bn"
                    ? "মিরপুর, ধানমন্ডি, উত্তরা বা বাড়ির নাম খুঁজুন..."
                    : "Search Mirpur, Dhanmondi, Uttara, or building..."
                }
                className="min-h-11 w-full rounded-xl border border-white/25 bg-white! py-2.5 pr-4 pl-10 text-sm font-medium text-[#0c231c]! placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-300 focus:outline-none"
              />
            </div>
          </div>
        </section>

        {submittedFlatCode && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#046c4e]" aria-hidden="true" />
              <div>
                <p className="text-sm font-extrabold">
                  {locale === "bn"
                    ? "আপনার ভাড়ার আবেদন সফলভাবে বাড়িওয়ালার কাছে পৌঁছেছে!"
                    : "Your lease request has been sent to the landlord!"}
                </p>
                <p className="mt-0.5 text-xs">
                  {submittedFlatCode} —{" "}
                  {locale === "bn"
                    ? "বাড়িওয়ালা যাচাই করে আপনার মোবাইলে যোগাযোগ করবেন।"
                    : "The landlord will review your request and contact your mobile number."}
                </p>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setSubmittedFlatCode(null)}>
              {locale === "bn" ? "ঠিক আছে" : "Dismiss"}
            </Button>
          </div>
        )}

        {error && <AlertBanner tone="error" message={error} onRetry={() => void load()} />}

        {loading ? (
          <SkeletonCards count={4} cols="sm:grid-cols-2" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Home className="h-6 w-6" />}
            title={locale === "bn" ? "কোনো খালি ফ্ল্যাট তালিকাভুক্ত নেই" : "No public vacant flats listed yet"}
            description={
              locale === "bn"
                ? "বাড়িওয়ালারা তাঁদের খালি ফ্ল্যাট পাবলিক তালিকায় যুক্ত করলে এখানে দেখা যাবে।"
                : "When landlords mark vacant flats as available in Properties, they appear here automatically."
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {filtered.map((flat) => {
              const isSpeaking = speakingUnitId === flat.unit_id;
              return (
                <article
                  key={flat.unit_id}
                  className="surface-card flex flex-col justify-between rounded-2xl p-5 transition-all hover:border-[#046c4e]/60"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="emerald" dot>
                            {locale === "bn" ? "খালি আছে" : "Available Now"}
                          </Badge>
                          {flat.landlord_nid_verified && (
                            <Badge tone="blue">
                              <ShieldCheck className="mr-0.5 inline h-3 w-3" aria-hidden="true" />
                              {locale === "bn" ? "NID যাচাইকৃত মালিক" : "NID Verified Owner"}
                            </Badge>
                          )}
                          {flat.landlord_phone_verified && (
                            <Badge tone="emerald">OTP ✓</Badge>
                          )}
                        </div>
                        <h2 className="mt-2 text-lg font-extrabold text-[var(--ink-primary)]">
                          {flat.property_name} ·{" "}
                          {locale === "bn" ? `ফ্ল্যাট ${flat.unit_code}` : `Flat ${flat.unit_code}`}
                        </h2>
                        <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)]">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#046c4e]" aria-hidden="true" />
                          <span>
                            {flat.address}, {flat.city}
                          </span>
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="tabular-nums text-xl font-extrabold text-[#046c4e]">
                          {formatBdt(flat.default_rent_paisa, locale)}
                        </p>
                        <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                          /{locale === "bn" ? "মাস" : "month"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
                      {flat.floor_label && (
                        <span className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1">
                          {locale === "bn" ? `তলা: ${flat.floor_label}` : `Floor: ${flat.floor_label}`}
                        </span>
                      )}
                      {flat.size_sqft && (
                        <span className="tabular-nums rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1">
                          {flat.size_sqft} sq ft
                        </span>
                      )}
                    </div>

                    {flat.listing_description && (
                      <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {flat.listing_description}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3.5">
                    <Button
                      variant="primary"
                      size="lg"
                      className="flex-1"
                      onClick={() => {
                        setSelectedFlat(flat);
                        setSubmitError(null);
                      }}
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      {locale === "bn" ? "ভাড়ার আবেদন করুন" : "Request Lease"}
                    </Button>
                    {ttsAvailable && (
                      <Button
                        variant={isSpeaking ? "primary" : "secondary"}
                        size="lg"
                        onClick={() => toggleReadFlat(flat)}
                        aria-label={locale === "bn" ? "বিস্তারিত শুনুন" : "Listen to flat details"}
                      >
                        {isSpeaking ? (
                          <VolumeX className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>{isSpeaking ? (locale === "bn" ? "থামান" : "Stop") : locale === "bn" ? "শুনুন" : "Listen"}</span>
                      </Button>
                    )}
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
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close"}
        title={
          <span className="inline-flex items-center gap-2">
            <Home className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "ফ্ল্যাট ভাড়ার আবেদন" : "Submit Lease Request"}
          </span>
        }
        subtitle={
          selectedFlat
            ? `${selectedFlat.property_name} · ${locale === "bn" ? `ফ্ল্যাট ${selectedFlat.unit_code}` : `Flat ${selectedFlat.unit_code}`} (${formatBdt(selectedFlat.default_rent_paisa, locale)}/mo)`
            : undefined
        }
      >
        <form onSubmit={handleSubmitLeaseRequest} className="space-y-4">
          <Field
            id="req-applicant-name"
            label={locale === "bn" ? "আপনার পূর্ণ নাম" : "Your Full Name"}
            required
          >
            <Input
              id="req-applicant-name"
              required
              minLength={2}
              maxLength={120}
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              placeholder={locale === "bn" ? "যেমন: তানভীর আহমেদ" : "e.g. Tanvir Ahmed"}
              leftIcon={<User className="h-4 w-4" />}
            />
          </Field>

          <Field
            id="req-applicant-phone"
            label={locale === "bn" ? "মোবাইল নম্বর (বাংলাদেশ)" : "Bangladesh Mobile Number"}
            required
          >
            <Input
              id="req-applicant-phone"
              type="tel"
              required
              maxLength={20}
              value={applicantPhone}
              onChange={(e) => setApplicantPhone(e.target.value)}
              placeholder="019XXXXXXXX"
              leftIcon={<Phone className="h-4 w-4" />}
            />
          </Field>

          <Field
            id="req-move-in"
            label={locale === "bn" ? "সম্ভাব্য ওঠার তারিখ" : "Preferred Move-In Date"}
            required
          >
            <Input
              id="req-move-in"
              type="date"
              required
              value={moveInDate}
              onChange={(e) => setMoveInDate(e.target.value)}
              leftIcon={<Calendar className="h-4 w-4" />}
            />
          </Field>

          <Field
            id="req-message"
            label={locale === "bn" ? "বাড়িওয়ালার জন্য বার্তা (ঐচ্ছিক)" : "Note for Landlord (Optional)"}
          >
            <Textarea
              id="req-message"
              rows={3}
              maxLength={500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                locale === "bn"
                  ? "পরিবারের সদস্য সংখ্যা, পেশা বা ফ্ল্যাট দেখার সময় লিখুন..."
                  : "Family size, occupation, or preferred flat viewing time..."
              }
            />
          </Field>

          {submitError && <AlertBanner tone="error" message={submitError} />}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setSelectedFlat(null)}>
              {t(locale, "cancel")}
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "আবেদন পাঠান" : "Send Lease Request"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
