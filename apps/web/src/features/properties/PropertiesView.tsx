import {
  BOOST_CATALOG,
  type BoostPackageCode,
  degreesToE6,
  type ListingCategory,
  MARKETPLACE_AMENITIES,
  type MarketplaceAmenity
} from "@rentready/shared/marketplace";
import { addPaisa, bdtToPaisa, formatBdt, paisaToBdtString } from "@rentready/shared/money";
import type { EvaluatedSubscription } from "@rentready/shared/subscription";
import { Archive, Building2, Crosshair, Crown, Home, MapPin, Pencil, Plus, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { MediaGallery } from "../../components/MediaGallery";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Field, Input, Select } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import {
  AlertBanner,
  EmptyState,
  PageHeader,
  SearchInput,
  SkeletonCards
} from "../../components/ui/States";
import { FilterPills } from "../../components/ui/Tabs";
import { apiFetch } from "../../lib/api";
import { toFriendlyError } from "../../lib/friendlyError";
import { type Locale, t } from "../../lib/i18n";

interface PropertyRow {
  id: string;
  name: string;
  address: string;
  city: string;
  area_name?: string | null;
  lat_e6?: number | null;
  lng_e6?: number | null;
  caretaker_name?: string | null;
  caretaker_phone?: string | null;
}

interface UnitRow {
  id: string;
  property_id: string;
  unit_code: string;
  floor_label: string | null;
  size_sqft?: number | null;
  default_rent_paisa: number;
  status: string;
  is_listed_public?: boolean;
  listing_description?: string | null;
  listing_category?: ListingCategory | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  seats_available?: number | null;
  available_from?: string | null;
  amenities?: MarketplaceAmenity[] | null;
  is_featured?: boolean;
  featured_until?: string | null;
  properties: { name: string } | null;
}

interface BoostRequestRow {
  id: string;
  unit_id: string;
  package_code: BoostPackageCode;
  duration_days: number;
  amount_paisa: number;
  payment_method: string;
  reference_no: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

const AMENITY_OPTION_LABELS: Record<MarketplaceAmenity, { en: string; bn: string }> = {
  gas: { en: "Gas Line", bn: "গ্যাস" },
  lift: { en: "Lift", bn: "লিফট" },
  generator: { en: "Generator", bn: "জেনারেটর" },
  wifi: { en: "Wi-Fi", bn: "ওয়াই-ফাই" },
  parking: { en: "Parking", bn: "পার্কিং" },
  cctv: { en: "CCTV", bn: "সিসিটিভি" },
  furnished: { en: "Furnished", bn: "ফার্নিশড" },
  female_only: { en: "Female Only", bn: "শুধু মহিলা" },
  meal_included: { en: "Meals Incl.", bn: "খাবারসহ" }
};

export function PropertiesView({
  accessToken,
  locale,
  subscription,
  onOpenSubscription,
  onSubscriptionRefresh,
  onToast
}: {
  accessToken: string;
  locale: Locale;
  subscription?: EvaluatedSubscription | null;
  onOpenSubscription?: () => void;
  onSubscriptionRefresh?: () => void;
  onToast?: (msg: string) => void;
}) {
  const [properties, setProperties] = useState<PropertyRow[]>([]);
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "occupied" | "vacant">("all");
  const [activePropertyId, setActivePropertyId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [, startTransition] = useTransition();

  const [openModal, setOpenModal] = useState<"none" | "property" | "unit">("none");
  const [propName, setPropName] = useState("");
  const [propAddress, setPropAddress] = useState("");
  const [propCity, setPropCity] = useState("Dhaka");
  const [propArea, setPropArea] = useState("");
  const [propLatE6, setPropLatE6] = useState<number | null>(null);
  const [propLngE6, setPropLngE6] = useState<number | null>(null);
  const [propCaretakerName, setPropCaretakerName] = useState("");
  const [propCaretakerPhone, setPropCaretakerPhone] = useState("");
  const [selectedPropId, setSelectedPropId] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [floorLabel, setFloorLabel] = useState("");
  const [unitSizeSqft, setUnitSizeSqft] = useState("");
  const [unitRentBdt, setUnitRentBdt] = useState("12000");

  // Edit Property modal state
  const [editingProperty, setEditingProperty] = useState<PropertyRow | null>(null);
  const [editPropName, setEditPropName] = useState("");
  const [editPropAddress, setEditPropAddress] = useState("");
  const [editPropCity, setEditPropCity] = useState("");
  const [editPropArea, setEditPropArea] = useState("");
  const [editPropLatE6, setEditPropLatE6] = useState<number | null>(null);
  const [editPropLngE6, setEditPropLngE6] = useState<number | null>(null);
  const [editPropCaretakerName, setEditPropCaretakerName] = useState("");
  const [editPropCaretakerPhone, setEditPropCaretakerPhone] = useState("");
  const [confirmArchiveProp, setConfirmArchiveProp] = useState(false);

  // Edit Unit modal state
  const [editingUnit, setEditingUnit] = useState<UnitRow | null>(null);
  const [editUnitCode, setEditUnitCode] = useState("");
  const [editUnitFloor, setEditUnitFloor] = useState("");
  const [editUnitSizeSqft, setEditUnitSizeSqft] = useState("");
  const [editUnitRentBdt, setEditUnitRentBdt] = useState("");
  const [editUnitStatus, setEditUnitStatus] = useState<"vacant" | "occupied" | "maintenance">("vacant");
  const [editUnitListedPublic, setEditUnitListedPublic] = useState(false);
  const [editUnitListingDesc, setEditUnitListingDesc] = useState("");
  const [editUnitCategory, setEditUnitCategory] = useState<ListingCategory>("family");
  const [editUnitBedrooms, setEditUnitBedrooms] = useState("");
  const [editUnitBathrooms, setEditUnitBathrooms] = useState("");
  const [editUnitSeats, setEditUnitSeats] = useState("");
  const [editUnitAvailableFrom, setEditUnitAvailableFrom] = useState("");
  const [editUnitAmenities, setEditUnitAmenities] = useState<MarketplaceAmenity[]>([]);

  // Marketplace Boost modal state
  const [boostRequests, setBoostRequests] = useState<BoostRequestRow[]>([]);
  const [boostingUnit, setBoostingUnit] = useState<UnitRow | null>(null);
  const [boostPkg, setBoostPkg] = useState<BoostPackageCode>("featured_7d");
  const [boostMethod, setBoostMethod] = useState<"bkash" | "nagad" | "bank">("bkash");
  const [boostRefNo, setBoostRefNo] = useState("");
  const [pinningGps, setPinningGps] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [pRes, uRes, bRes] = await Promise.all([
        apiFetch<{ data: PropertyRow[] }>("/api/properties", accessToken),
        apiFetch<{ data: UnitRow[] }>("/api/units", accessToken),
        apiFetch<{ data: BoostRequestRow[] }>("/api/marketplace/boost-requests", accessToken).catch(
          () => ({ data: [] })
        )
      ]);
      setProperties(pRes.data);
      setUnits(uRes.data);
      setBoostRequests(bRes.data ?? []);
      const firstId = pRes.data[0]?.id ?? "";
      if (firstId) {
        setSelectedPropId((prev) => prev || firstId);
      }
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [accessToken, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  function captureCurrentGps(target: "create" | "edit") {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError(
        locale === "bn"
          ? "এই ব্রাউজারে GPS সাপোর্ট নেই।"
          : "GPS location is not available in this browser."
      );
      return;
    }
    setPinningGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = degreesToE6(pos.coords.latitude);
        const lng = degreesToE6(pos.coords.longitude);
        if (target === "create") {
          setPropLatE6(lat);
          setPropLngE6(lng);
        } else {
          setEditPropLatE6(lat);
          setEditPropLngE6(lng);
        }
        setPinningGps(false);
        onToast?.(
          locale === "bn"
            ? "GPS লোকেশন পিন করা হয়েছে (Near Me সার্চে দেখাবে)!"
            : "GPS location pinned for Near Me marketplace search!"
        );
      },
      () => {
        setPinningGps(false);
        setError(
          locale === "bn"
            ? "GPS অনুমতি পাওয়া যায়নি।"
            : "Could not read GPS location permission."
        );
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  async function addProperty(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/properties", accessToken, {
        method: "POST",
        body: JSON.stringify({
          name: propName,
          address: propAddress,
          city: propCity.trim() || "Dhaka",
          area_name: propArea.trim() || null,
          lat_e6: propLatE6,
          lng_e6: propLngE6,
          caretaker_name: propCaretakerName.trim() || null,
          caretaker_phone: propCaretakerPhone.trim() || null
        })
      });
      setPropName("");
      setPropAddress("");
      setPropCity("Dhaka");
      setPropArea("");
      setPropLatE6(null);
      setPropLngE6(null);
      setPropCaretakerName("");
      setPropCaretakerPhone("");
      setOpenModal("none");
      onToast?.(locale === "bn" ? "নতুন বাড়ি যুক্ত হয়েছে!" : "Property added!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function savePropertyEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProperty) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/properties/${editingProperty.id}`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({
          name: editPropName,
          address: editPropAddress,
          city: editPropCity.trim() || "Dhaka",
          area_name: editPropArea.trim() || null,
          lat_e6: editPropLatE6,
          lng_e6: editPropLngE6,
          caretaker_name: editPropCaretakerName.trim() || null,
          caretaker_phone: editPropCaretakerPhone.trim() || null
        })
      });
      setEditingProperty(null);
      setConfirmArchiveProp(false);
      onToast?.(locale === "bn" ? "বাড়ির তথ্য আপডেট হয়েছে!" : "Property updated!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function archiveProperty() {
    if (!editingProperty) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/properties/${editingProperty.id}`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({ is_archived: true })
      });
      if (activePropertyId === editingProperty.id) setActivePropertyId("all");
      setEditingProperty(null);
      setConfirmArchiveProp(false);
      onToast?.(locale === "bn" ? "বাড়ি আর্কাইভ করা হয়েছে!" : "Property archived!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function addUnit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const parsedSqft = unitSizeSqft.trim() ? Number.parseInt(unitSizeSqft.trim(), 10) : undefined;
      await apiFetch("/api/units", accessToken, {
        method: "POST",
        body: JSON.stringify({
          property_id: selectedPropId,
          unit_code: unitCode,
          floor_label: floorLabel || undefined,
          size_sqft: parsedSqft && parsedSqft > 0 ? parsedSqft : undefined,
          default_rent_paisa: bdtToPaisa(unitRentBdt)
        })
      });
      setUnitCode("");
      setFloorLabel("");
      setUnitSizeSqft("");
      setOpenModal("none");
      onToast?.(locale === "bn" ? "নতুন ফ্ল্যাট যুক্ত হয়েছে!" : "Unit added!");
      onSubscriptionRefresh?.();
      await load();
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      if (/Free Plan is limited|subscription has expired|plan limit/i.test(raw)) {
        setOpenModal("none");
        onOpenSubscription?.();
      }
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function saveUnitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUnit) return;
    setSaving(true);
    setError(null);
    try {
      const parsedSqft = editUnitSizeSqft.trim()
        ? Number.parseInt(editUnitSizeSqft.trim(), 10)
        : null;
      const parsedBeds = editUnitBedrooms.trim()
        ? Number.parseInt(editUnitBedrooms.trim(), 10)
        : null;
      const parsedBaths = editUnitBathrooms.trim()
        ? Number.parseInt(editUnitBathrooms.trim(), 10)
        : null;
      const parsedSeats = editUnitSeats.trim()
        ? Number.parseInt(editUnitSeats.trim(), 10)
        : null;
      await apiFetch(`/api/units/${editingUnit.id}`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({
          unit_code: editUnitCode,
          floor_label: editUnitFloor.trim() || null,
          size_sqft: parsedSqft && parsedSqft > 0 ? parsedSqft : null,
          default_rent_paisa: bdtToPaisa(editUnitRentBdt),
          status: editUnitStatus,
          is_listed_public: editUnitStatus === "vacant" ? editUnitListedPublic : false,
          listing_description: editUnitListingDesc.trim() || null,
          listing_category: editUnitCategory,
          bedrooms: parsedBeds !== null && !Number.isNaN(parsedBeds) ? parsedBeds : null,
          bathrooms: parsedBaths !== null && !Number.isNaN(parsedBaths) ? parsedBaths : null,
          seats_available: parsedSeats && parsedSeats > 0 ? parsedSeats : null,
          available_from: editUnitAvailableFrom.trim() || null,
          amenities: editUnitAmenities
        })
      });
      setEditingUnit(null);
      onToast?.(locale === "bn" ? "ফ্ল্যাটের তথ্য আপডেট হয়েছে!" : "Unit updated!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function submitBoostRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!boostingUnit) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/marketplace/boost-requests", accessToken, {
        method: "POST",
        body: JSON.stringify({
          unit_id: boostingUnit.id,
          package_code: boostPkg,
          payment_method: boostMethod,
          reference_no: boostRefNo.trim()
        })
      });
      setBoostingUnit(null);
      setBoostRefNo("");
      onToast?.(
        locale === "bn"
          ? "ফিচার্ড বুস্ট আবেদন জমা হয়েছে! অ্যাডমিন যাচাই করলে শীর্ষে দেখাবে।"
          : "Featured boost request submitted! Admin will verify your TrxID shortly."
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  const propertyStats = useMemo(() => {
    const map = new Map<string, { total: number; occupied: number; rentPaisa: number }>();
    for (const u of units) {
      const curr = map.get(u.property_id) ?? { total: 0, occupied: 0, rentPaisa: 0 };
      curr.total += 1;
      if (u.status === "occupied") curr.occupied += 1;
      curr.rentPaisa = addPaisa(curr.rentPaisa, u.default_rent_paisa);
      map.set(u.property_id, curr);
    }
    return map;
  }, [units]);

  const scopedUnits = useMemo(
    () =>
      activePropertyId === "all"
        ? units
        : units.filter((u) => u.property_id === activePropertyId),
    [units, activePropertyId]
  );

  const occupiedCount = useMemo(
    () => scopedUnits.filter((u) => u.status === "occupied").length,
    [scopedUnits]
  );
  const vacantCount = useMemo(
    () => scopedUnits.filter((u) => u.status === "vacant").length,
    [scopedUnits]
  );

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedUnits.filter((u) => {
      if (filter !== "all" && u.status !== filter) return false;
      if (!q) return true;
      return (
        u.unit_code.toLowerCase().includes(q) ||
        (u.floor_label ?? "").toLowerCase().includes(q) ||
        (u.properties?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [scopedUnits, filter, search]);

  return (
    <div className="space-y-5">
      <PageHeader
        title={locale === "bn" ? "বাড়ি ও ফ্ল্যাট তালিকা" : "Properties & Units"}
        subtitle={
          locale === "bn"
            ? `${properties.length}টি বাড়ি · ${units.length}টি ফ্ল্যাট (${occupiedCount}টি ভাড়া, ${vacantCount}টি খালি)`
            : `${properties.length} properties · ${units.length} units (${occupiedCount} occupied, ${vacantCount} vacant)`
        }
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpenModal("property")}>
              <Plus className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
              {locale === "bn" ? "নতুন বাড়ি" : "Add Property"}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={properties.length === 0}
              onClick={() => {
                if (subscription && !subscription.can_add_unit && onOpenSubscription) {
                  onOpenSubscription();
                  return;
                }
                if (activePropertyId !== "all") setSelectedPropId(activePropertyId);
                setOpenModal("unit");
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "নতুন ফ্ল্যাট" : "Add Unit"}
            </Button>
          </>
        }
      />

      {subscription && onOpenSubscription && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            !subscription.can_add_unit || subscription.status === "expired"
              ? "border-amber-300 bg-amber-50/90 text-amber-950"
              : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
          }`}
        >
          <div className="flex items-center gap-2">
            <Crown className="h-4 w-4 shrink-0 text-[#046c4e]" aria-hidden="true" />
            <span>
              <strong className="font-bold text-[var(--ink-primary)]">
                {subscription.plan_tier === "free"
                  ? locale === "bn"
                    ? "ফ্রি প্ল্যান"
                    : "Free Plan"
                  : subscription.plan_tier === "pro"
                    ? locale === "bn"
                      ? "৩০ দিনের প্রো প্ল্যান"
                      : "30-Day Pro Plan"
                    : locale === "bn"
                      ? "মাল্টি-বিল্ডিং প্ল্যান"
                      : "Multi-Building Plan"}
              </strong>
              {" · "}
              <span className="tabular-nums font-semibold">
                {units.length} / {subscription.unit_limit >= 999 ? "∞" : subscription.unit_limit}{" "}
                {locale === "bn" ? "ফ্ল্যাট ব্যবহৃত" : "flats used"}
              </span>
              {subscription.days_remaining !== null && subscription.plan_tier !== "free" && (
                <>
                  {" · "}
                  <span>
                    {subscription.status === "expired"
                      ? locale === "bn"
                        ? "মেয়াদ শেষ — রিনিউ করুন"
                        : "Expired — renewal required"
                      : locale === "bn"
                        ? `${subscription.days_remaining} দিন বাকি`
                        : `${subscription.days_remaining}d remaining`}
                  </span>
                </>
              )}
            </span>
          </div>
          <Button
            variant={!subscription.can_add_unit ? "primary" : "secondary"}
            size="sm"
            onClick={onOpenSubscription}
          >
            {subscription.plan_tier === "free"
              ? locale === "bn"
                ? "প্রো প্ল্যান আপগ্রেড (৩০ দিন)"
                : "Upgrade to 30-Day Pro"
              : locale === "bn"
                ? "সাবস্ক্রিপশন / রিনিউ"
                : "Manage / Renew 30d"}
          </Button>
        </div>
      )}

      {error && (
        <AlertBanner
          tone="error"
          message={error}
          onRetry={() => void load()}
          onDismiss={() => setError(null)}
        />
      )}

      {loading ? (
        <SkeletonCards count={6} />
      ) : (
        <>
          {/* Interactive Property Filter Strip */}
          {properties.length > 0 && (
            <div
              role="group"
              aria-label={locale === "bn" ? "বাড়ি নির্বাচন ফিল্টার" : "Filter by property"}
              className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1"
            >
              <button
                type="button"
                aria-pressed={activePropertyId === "all"}
                onClick={() => startTransition(() => setActivePropertyId("all"))}
                className={`min-w-[160px] shrink-0 snap-start cursor-pointer rounded-2xl border p-3.5 text-left transition-all active:scale-[0.98] ${
                  activePropertyId === "all"
                    ? "border-[#046c4e] bg-[#ecfdf5]/70"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                }`}
              >
                <p className="text-xs font-bold text-[var(--ink-primary)]">
                  {locale === "bn" ? "সব বাড়ি" : "All Properties"}
                </p>
                <p className="tabular-nums mt-1 text-[11px] text-[var(--ink-muted)]">
                  {locale === "bn"
                    ? `${properties.length}টি বাড়ি · ${units.length}টি ফ্ল্যাট`
                    : `${properties.length} properties · ${units.length} units`}
                </p>
              </button>

              {properties.map((p) => {
                const st = propertyStats.get(p.id) ?? { total: 0, occupied: 0, rentPaisa: 0 };
                const active = activePropertyId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`flex min-w-[240px] shrink-0 snap-start items-start justify-between gap-2 rounded-2xl border p-3.5 transition-all ${
                      active
                        ? "border-[#046c4e] bg-[#ecfdf5]/70"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => startTransition(() => setActivePropertyId(p.id))}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <p className="truncate text-xs font-bold text-[var(--ink-primary)]">
                        {p.name}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-[var(--ink-muted)]">
                        <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{p.address}</span>
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge tone={st.occupied === st.total && st.total > 0 ? "emerald" : "neutral"}>
                        <span className="tabular-nums">
                          {st.occupied}/{st.total}
                        </span>
                      </Badge>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProperty(p);
                          setEditPropName(p.name);
                          setEditPropAddress(p.address);
                          setEditPropCity(p.city);
                          setEditPropArea(p.area_name ?? "");
                          setEditPropLatE6(p.lat_e6 ?? null);
                          setEditPropLngE6(p.lng_e6 ?? null);
                          setEditPropCaretakerName(p.caretaker_name ?? "");
                          setEditPropCaretakerPhone(p.caretaker_phone ?? "");
                          setConfirmArchiveProp(false);
                        }}
                        aria-label={
                          locale === "bn" ? `${p.name} সম্পাদনা করুন` : `Edit ${p.name}`
                        }
                        title={locale === "bn" ? "বাড়ি সম্পাদনা করুন" : "Edit property"}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-white hover:text-[#046c4e]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Filter & Search Toolbar */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <FilterPills
              ariaLabel={locale === "bn" ? "ফ্ল্যাট অবস্থা ফিল্টার" : "Filter units by status"}
              value={filter}
              onChange={(next) => startTransition(() => setFilter(next))}
              options={[
                { id: "all", label: t(locale, "all"), count: scopedUnits.length },
                { id: "occupied", label: t(locale, "occupied"), count: occupiedCount },
                { id: "vacant", label: t(locale, "vacant"), count: vacantCount }
              ]}
            />
            <SearchInput
              value={search}
              onChange={(v) => startTransition(() => setSearch(v))}
              placeholder={
                locale === "bn" ? "ফ্ল্যাট নম্বর বা তলা খুঁজুন..." : "Search unit code or floor..."
              }
              ariaLabel={locale === "bn" ? "ফ্ল্যাট খুঁজুন" : "Search units"}
              className="sm:w-64"
            />
          </div>

          {/* Units Grid */}
          {filteredUnits.length === 0 ? (
            <EmptyState
              icon={<Home className="h-5 w-5" aria-hidden="true" />}
              title={t(locale, "noData")}
              description={
                properties.length === 0
                  ? locale === "bn"
                    ? "শুরু করতে প্রথমে একটি নতুন বাড়ি যুক্ত করুন।"
                    : "Start by adding your first property, then add its rental units."
                  : undefined
              }
              action={
                properties.length === 0 ? (
                  <Button variant="primary" size="sm" onClick={() => setOpenModal("property")}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {locale === "bn" ? "প্রথম বাড়ি যুক্ত করুন" : "Add First Property"}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredUnits.map((u) => {
                const isOccupied = u.status === "occupied";
                const isMaint = u.status === "maintenance";
                return (
                  <div
                    key={u.id}
                    className="surface-card rounded-2xl p-4 transition-all hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-base font-bold text-[var(--ink-primary)]">
                          {locale === "bn" ? `ফ্ল্যাট ${u.unit_code}` : `Unit ${u.unit_code}`}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
                          {u.properties?.name}
                          {u.floor_label ? ` · ${u.floor_label}` : ""}
                          {u.size_sqft ? ` · ${u.size_sqft} sqft` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Badge tone={isOccupied ? "emerald" : isMaint ? "amber" : "neutral"} dot>
                          {isOccupied
                            ? t(locale, "occupied")
                            : isMaint
                              ? locale === "bn"
                                ? "মেরামতাধীন"
                                : "Maintenance"
                              : t(locale, "vacant")}
                        </Badge>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUnit(u);
                            setEditUnitCode(u.unit_code);
                            setEditUnitFloor(u.floor_label ?? "");
                            setEditUnitSizeSqft(u.size_sqft ? String(u.size_sqft) : "");
                            setEditUnitRentBdt(paisaToBdtString(u.default_rent_paisa));
                            setEditUnitStatus(
                              u.status === "occupied" || u.status === "maintenance"
                                ? u.status
                                : "vacant"
                            );
                            setEditUnitListedPublic(Boolean(u.is_listed_public));
                            setEditUnitListingDesc(u.listing_description ?? "");
                            setEditUnitCategory(u.listing_category ?? "family");
                            setEditUnitBedrooms(u.bedrooms != null ? String(u.bedrooms) : "");
                            setEditUnitBathrooms(u.bathrooms != null ? String(u.bathrooms) : "");
                            setEditUnitSeats(u.seats_available != null ? String(u.seats_available) : "");
                            setEditUnitAvailableFrom(u.available_from ?? "");
                            setEditUnitAmenities(Array.isArray(u.amenities) ? u.amenities : []);
                          }}
                          aria-label={
                            locale === "bn"
                              ? `ফ্ল্যাট ${u.unit_code} সম্পাদনা করুন`
                              : `Edit Unit ${u.unit_code}`
                          }
                          title={locale === "bn" ? "ফ্ল্যাট সম্পাদনা" : "Edit unit"}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[#046c4e]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-4 flex items-baseline justify-between border-t border-[var(--border-subtle)] pt-3">
                      <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                        {locale === "bn" ? "নির্ধারিত মাসিক ভাড়া" : "Default Monthly Rent"}
                      </span>
                      <span className="tabular-nums text-base font-bold text-[#046c4e]">
                        {formatBdt(u.default_rent_paisa, locale)}
                      </span>
                    </div>
                    {!isOccupied && !isMaint && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                        {u.is_featured && (!u.featured_until || Date.parse(u.featured_until) > Date.now()) ? (
                          <Badge tone="amber">
                            <Sparkles className="mr-0.5 inline h-3 w-3" aria-hidden="true" />
                            {locale === "bn" ? "ফিচার্ড চালু" : "Featured Active"}
                          </Badge>
                        ) : boostRequests.some((b) => b.unit_id === u.id && b.status === "pending") ? (
                          <Badge tone="blue">
                            {locale === "bn" ? "বুস্ট যাচাই হচ্ছে" : "Boost Pending"}
                          </Badge>
                        ) : u.is_listed_public ? (
                          <Badge tone="emerald">
                            {locale === "bn" ? "মার্কেটপ্লেসে লাইভ" : "Live on Marketplace"}
                          </Badge>
                        ) : (
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            {locale === "bn" ? "মার্কেটপ্লেসে নেই" : "Not listed publicly"}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setBoostingUnit(u);
                            setBoostPkg("featured_7d");
                            setBoostRefNo("");
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          {locale === "bn" ? "বুস্ট করুন" : "Boost Listing"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ADD PROPERTY MODAL */}
      <Modal
        open={openModal === "property"}
        onClose={() => setOpenModal("none")}
        titleId="add-property-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "নতুন বাড়ির তথ্য দিন" : "Add New Property"}
          </span>
        }
      >
        <form onSubmit={addProperty} className="space-y-4">
          <Field
            id="prop-name-input"
            label={locale === "bn" ? "বাড়ির নাম" : "Property Name"}
            required
          >
            <Input
              id="prop-name-input"
              required
              value={propName}
              onChange={(e) => setPropName(e.target.value)}
              placeholder={
                locale === "bn" ? "যেমন: শান্তি নিবাস" : "e.g. Shanti Nibash"
              }
            />
          </Field>

          <Field
            id="prop-address-input"
            label={locale === "bn" ? "ঠিকানা" : "Address"}
            required
          >
            <Input
              id="prop-address-input"
              required
              value={propAddress}
              onChange={(e) => setPropAddress(e.target.value)}
              placeholder={
                locale === "bn"
                  ? "যেমন: ধানমন্ডি ৯/এ, ঢাকা"
                  : "e.g. House 14, Road 9/A, Dhanmondi"
              }
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="prop-area-input" label={locale === "bn" ? "এলাকা / ল্যান্ডমার্ক" : "Area / Landmark"}>
              <Input
                id="prop-area-input"
                value={propArea}
                onChange={(e) => setPropArea(e.target.value)}
                placeholder={locale === "bn" ? "যেমন: বসুন্ধরা, মিরপুর, ধানমন্ডি" : "e.g. Bashundhara, Mirpur"}
              />
            </Field>
            <Field id="prop-city-input" label={locale === "bn" ? "শহর" : "City"}>
              <Input
                id="prop-city-input"
                value={propCity}
                onChange={(e) => setPropCity(e.target.value)}
                placeholder="Dhaka"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="prop-caretaker-name" label={locale === "bn" ? "কেয়ারটেকারের নাম (ঐচ্ছিক)" : "Caretaker Name (Optional)"}>
              <Input
                id="prop-caretaker-name"
                value={propCaretakerName}
                onChange={(e) => setPropCaretakerName(e.target.value)}
                placeholder={locale === "bn" ? "যেমন: মোঃ রফিক" : "e.g. Md. Rafiq"}
              />
            </Field>
            <Field id="prop-caretaker-phone" label={locale === "bn" ? "কেয়ারটেকারের ফোন" : "Caretaker Phone"}>
              <Input
                id="prop-caretaker-phone"
                type="tel"
                value={propCaretakerPhone}
                onChange={(e) => setPropCaretakerPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
              />
            </Field>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs">
            <span className="text-[var(--ink-secondary)]">
              {propLatE6 != null && propLngE6 != null
                ? locale === "bn"
                  ? "GPS লোকেশন পিন করা আছে ✓"
                  : "GPS location pinned ✓"
                : locale === "bn"
                  ? "Near Me সার্চের জন্য GPS পিন (ঐচ্ছিক)"
                  : "Pin GPS for Near Me search (optional)"}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={pinningGps}
              onClick={() => captureCurrentGps("create")}
            >
              <Crosshair className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
              {locale === "bn" ? "GPS পিন" : "Pin GPS"}
            </Button>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setOpenModal("none")}>
              {t(locale, "cancel")}
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {locale === "bn" ? "বাড়ি সেভ করুন" : "Save Property"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ADD UNIT MODAL */}
      <Modal
        open={openModal === "unit"}
        onClose={() => setOpenModal("none")}
        titleId="add-unit-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Home className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "নতুন ফ্ল্যাট / ইউনিট যোগ করুন" : "Add New Unit / Flat"}
          </span>
        }
      >
        <form onSubmit={addUnit} className="space-y-4">
          <Field
            id="unit-prop-select"
            label={locale === "bn" ? "বাড়ি নির্বাচন করুন" : "Property"}
            required
          >
            <Select
              id="unit-prop-select"
              required
              value={selectedPropId}
              onChange={(e) => setSelectedPropId(e.target.value)}
            >
              <option value="">
                {locale === "bn" ? "বাড়ি বাছাই করুন" : "Select property"}
              </option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="unit-code-input"
              label={locale === "bn" ? "ফ্ল্যাট নম্বর" : "Unit Code"}
              required
            >
              <Input
                id="unit-code-input"
                required
                value={unitCode}
                onChange={(e) => setUnitCode(e.target.value)}
                placeholder={locale === "bn" ? "যেমন: 3B" : "e.g. 3B"}
              />
            </Field>
            <Field
              id="unit-floor-input"
              label={locale === "bn" ? "তলা (ঐচ্ছিক)" : "Floor (Optional)"}
            >
              <Input
                id="unit-floor-input"
                value={floorLabel}
                onChange={(e) => setFloorLabel(e.target.value)}
                placeholder={locale === "bn" ? "যেমন: ৩য় তলা" : "e.g. 3rd Floor"}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="unit-rent-input"
              label={locale === "bn" ? "মাসিক ভাড়া (টাকা)" : "Default Monthly Rent (BDT)"}
              required
            >
              <Input
                id="unit-rent-input"
                required
                type="number"
                min="1"
                step="0.01"
                value={unitRentBdt}
                onChange={(e) => setUnitRentBdt(e.target.value)}
                className="tabular-nums font-semibold"
              />
            </Field>
            <Field
              id="unit-size-input"
              label={locale === "bn" ? "আয়তন (বর্গফুট, ঐচ্ছিক)" : "Size (Sqft, Optional)"}
            >
              <Input
                id="unit-size-input"
                type="number"
                min="1"
                max="50000"
                value={unitSizeSqft}
                onChange={(e) => setUnitSizeSqft(e.target.value)}
                placeholder="1250"
                className="tabular-nums"
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setOpenModal("none")}>
              {t(locale, "cancel")}
            </Button>
            <Button type="submit" variant="primary" loading={saving} disabled={!selectedPropId}>
              {locale === "bn" ? "ফ্ল্যাট সেভ করুন" : "Save Unit"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT PROPERTY MODAL */}
      <Modal
        open={Boolean(editingProperty)}
        onClose={() => {
          setEditingProperty(null);
          setConfirmArchiveProp(false);
        }}
        titleId="edit-property-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "বাড়ির তথ্য সম্পাদনা" : "Edit Property"}
          </span>
        }
      >
        {editingProperty && (
          <form onSubmit={savePropertyEdit} className="space-y-4">
            <Field
              id="edit-prop-name"
              label={locale === "bn" ? "বাড়ির নাম" : "Property Name"}
              required
            >
              <Input
                id="edit-prop-name"
                required
                value={editPropName}
                onChange={(e) => setEditPropName(e.target.value)}
              />
            </Field>
            <Field
              id="edit-prop-address"
              label={locale === "bn" ? "ঠিকানা" : "Address"}
              required
            >
              <Input
                id="edit-prop-address"
                required
                value={editPropAddress}
                onChange={(e) => setEditPropAddress(e.target.value)}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="edit-prop-area" label={locale === "bn" ? "এলাকা / ল্যান্ডমার্ক" : "Area / Landmark"}>
                <Input
                  id="edit-prop-area"
                  value={editPropArea}
                  onChange={(e) => setEditPropArea(e.target.value)}
                  placeholder="Bashundhara, Mirpur..."
                />
              </Field>
              <Field id="edit-prop-city" label={locale === "bn" ? "শহর" : "City"}>
                <Input
                  id="edit-prop-city"
                  value={editPropCity}
                  onChange={(e) => setEditPropCity(e.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="edit-prop-caretaker-name" label={locale === "bn" ? "কেয়ারটেকারের নাম (ঐচ্ছিক)" : "Caretaker Name (Optional)"}>
                <Input
                  id="edit-prop-caretaker-name"
                  value={editPropCaretakerName}
                  onChange={(e) => setEditPropCaretakerName(e.target.value)}
                  placeholder={locale === "bn" ? "যেমন: মোঃ রফিক" : "e.g. Md. Rafiq"}
                />
              </Field>
              <Field id="edit-prop-caretaker-phone" label={locale === "bn" ? "কেয়ারটেকারের ফোন" : "Caretaker Phone"}>
                <Input
                  id="edit-prop-caretaker-phone"
                  type="tel"
                  value={editPropCaretakerPhone}
                  onChange={(e) => setEditPropCaretakerPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                />
              </Field>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs">
              <span className="text-[var(--ink-secondary)]">
                {editPropLatE6 != null && editPropLngE6 != null
                  ? locale === "bn"
                    ? "GPS লোকেশন পিন করা আছে ✓"
                    : "GPS location pinned ✓"
                  : locale === "bn"
                    ? "Near Me সার্চের জন্য GPS পিন (ঐচ্ছিক)"
                    : "Pin GPS for Near Me search (optional)"}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={pinningGps}
                onClick={() => captureCurrentGps("edit")}
              >
                <Crosshair className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                {locale === "bn" ? "GPS পিন" : "Pin GPS"}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
              {!confirmArchiveProp ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmArchiveProp(true)}
                  className="text-rose-700! hover:bg-rose-50!"
                >
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  {locale === "bn" ? "আর্কাইভ করুন" : "Archive"}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={saving}
                  onClick={() => void archiveProperty()}
                >
                  {locale === "bn" ? "হ্যাঁ, আর্কাইভ নিশ্চিত" : "Confirm Archive"}
                </Button>
              )}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditingProperty(null);
                    setConfirmArchiveProp(false);
                  }}
                >
                  {t(locale, "cancel")}
                </Button>
                <Button type="submit" variant="primary" loading={saving}>
                  {locale === "bn" ? "আপডেট সেভ করুন" : "Save Changes"}
                </Button>
              </div>
            </div>

            <MediaGallery
              accessToken={accessToken}
              locale={locale}
              entityType="property"
              entityId={editingProperty.id}
              onToast={onToast}
            />
          </form>
        )}
      </Modal>

      {/* EDIT UNIT MODAL */}
      <Modal
        open={Boolean(editingUnit)}
        onClose={() => setEditingUnit(null)}
        titleId="edit-unit-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Home className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "ফ্ল্যাটের তথ্য সম্পাদনা" : "Edit Unit / Flat"}
          </span>
        }
      >
        {editingUnit && (
          <form onSubmit={saveUnitEdit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                id="edit-unit-code"
                label={locale === "bn" ? "ফ্ল্যাট নম্বর" : "Unit Code"}
                required
              >
                <Input
                  id="edit-unit-code"
                  required
                  value={editUnitCode}
                  onChange={(e) => setEditUnitCode(e.target.value)}
                />
              </Field>
              <Field
                id="edit-unit-floor"
                label={locale === "bn" ? "তলা" : "Floor"}
              >
                <Input
                  id="edit-unit-floor"
                  value={editUnitFloor}
                  onChange={(e) => setEditUnitFloor(e.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                id="edit-unit-rent"
                label={locale === "bn" ? "নির্ধারিত ভাড়া (টাকা)" : "Default Rent (BDT)"}
                required
              >
                <Input
                  id="edit-unit-rent"
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={editUnitRentBdt}
                  onChange={(e) => setEditUnitRentBdt(e.target.value)}
                  className="tabular-nums font-semibold"
                />
              </Field>
              <Field
                id="edit-unit-size"
                label={locale === "bn" ? "আয়তন (বর্গফুট)" : "Size (Sqft)"}
              >
                <Input
                  id="edit-unit-size"
                  type="number"
                  min="1"
                  max="50000"
                  value={editUnitSizeSqft}
                  onChange={(e) => setEditUnitSizeSqft(e.target.value)}
                  className="tabular-nums"
                />
              </Field>
            </div>
            <Field
              id="edit-unit-status"
              label={locale === "bn" ? "ফ্ল্যাটের অবস্থা" : "Unit Status"}
            >
              <Select
                id="edit-unit-status"
                value={editUnitStatus}
                onChange={(e) => setEditUnitStatus(e.target.value as typeof editUnitStatus)}
              >
                <option value="vacant">{t(locale, "vacant")}</option>
                <option value="occupied">{t(locale, "occupied")}</option>
                <option value="maintenance">
                  {locale === "bn" ? "মেরামতাধীন" : "Under Maintenance"}
                </option>
              </Select>
            </Field>
            {editUnitStatus === "vacant" && (
              <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-emerald-950">
                  <input
                    type="checkbox"
                    checked={editUnitListedPublic}
                    onChange={(e) => setEditUnitListedPublic(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#046c4e]"
                  />
                  <span>
                    <strong className="block font-bold">
                      {locale === "bn"
                        ? "খালি ফ্ল্যাটটি পাবলিক তালিকায় দেখান (/explore)"
                        : "List this vacant flat publicly on /explore"}
                    </strong>
                    <span className="text-[11px] opacity-85">
                      {locale === "bn"
                        ? "আগ্রহী ভাড়াটিয়ারা ফ্ল্যাটটি দেখে সরাসরি ভাড়ার আবেদন পাঠাতে পারবে।"
                        : "Prospective tenants can discover this flat and submit a lease request."}
                    </span>
                  </span>
                </label>
                {editUnitListedPublic && (
                  <div className="space-y-3 border-t border-emerald-200/80 pt-2.5">
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <Field
                        id="edit-unit-category"
                        label={locale === "bn" ? "ভাড়ার ধরন" : "Listing Category"}
                      >
                        <Select
                          id="edit-unit-category"
                          value={editUnitCategory}
                          onChange={(e) => setEditUnitCategory(e.target.value as ListingCategory)}
                        >
                          <option value="family">{locale === "bn" ? "ফ্যামিলি ফ্ল্যাট" : "Family Flat"}</option>
                          <option value="student_dorm">{locale === "bn" ? "ছাত্রাবাস / মেস / সিট" : "Student Dorm / Mess"}</option>
                          <option value="bachelor">{locale === "bn" ? "ব্যাচেলর ফ্ল্যাট" : "Bachelor Flat"}</option>
                          <option value="sublet">{locale === "bn" ? "সাবলেট রুম" : "Sublet Room"}</option>
                          <option value="commercial">{locale === "bn" ? "অফিস / দোকান" : "Commercial / Shop"}</option>
                        </Select>
                      </Field>
                      <Field
                        id="edit-unit-avail-from"
                        label={locale === "bn" ? "কবে থেকে খালি" : "Available From"}
                      >
                        <Input
                          id="edit-unit-avail-from"
                          type="date"
                          value={editUnitAvailableFrom}
                          onChange={(e) => setEditUnitAvailableFrom(e.target.value)}
                        />
                      </Field>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <Field id="edit-unit-beds" label={locale === "bn" ? "বেডরুম" : "Beds"}>
                        <Input
                          id="edit-unit-beds"
                          type="number"
                          min="0"
                          max="20"
                          value={editUnitBedrooms}
                          onChange={(e) => setEditUnitBedrooms(e.target.value)}
                          placeholder="3"
                        />
                      </Field>
                      <Field id="edit-unit-baths" label={locale === "bn" ? "বাথরুম" : "Baths"}>
                        <Input
                          id="edit-unit-baths"
                          type="number"
                          min="0"
                          max="20"
                          value={editUnitBathrooms}
                          onChange={(e) => setEditUnitBathrooms(e.target.value)}
                          placeholder="2"
                        />
                      </Field>
                      <Field id="edit-unit-seats" label={locale === "bn" ? "সিট (মেস)" : "Seats (Dorm)"}>
                        <Input
                          id="edit-unit-seats"
                          type="number"
                          min="1"
                          max="50"
                          value={editUnitSeats}
                          onChange={(e) => setEditUnitSeats(e.target.value)}
                          placeholder="2"
                        />
                      </Field>
                    </div>

                    <div>
                      <p className="mb-1.5 text-[11px] font-bold text-emerald-950">
                        {locale === "bn" ? "সুবিধাসমূহ নির্বাচন করুন" : "Amenities & Facilities"}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {MARKETPLACE_AMENITIES.map((am) => {
                          const active = editUnitAmenities.includes(am);
                          return (
                            <button
                              key={am}
                              type="button"
                              onClick={() =>
                                setEditUnitAmenities((prev) =>
                                  prev.includes(am) ? prev.filter((x) => x !== am) : [...prev, am]
                                )
                              }
                              className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                active
                                  ? "border-[#046c4e] bg-[#046c4e] text-white"
                                  : "border-emerald-300 bg-white text-emerald-950 hover:bg-emerald-100"
                              }`}
                            >
                              {locale === "bn" ? AMENITY_OPTION_LABELS[am].bn : AMENITY_OPTION_LABELS[am].en}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <Field
                      id="edit-unit-listing-desc"
                      label={locale === "bn" ? "ফ্ল্যাটের সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)" : "Listing Highlights (Optional)"}
                    >
                      <Input
                        id="edit-unit-listing-desc"
                        maxLength={500}
                        value={editUnitListingDesc}
                        onChange={(e) => setEditUnitListingDesc(e.target.value)}
                        placeholder={
                          locale === "bn"
                            ? "যেমন: ৩ বেড, ২ বাথ, দক্ষিণমুখী, লিফট ও গ্যাস আছে"
                            : "e.g. 3 Bed, 2 Bath, South-facing, Lift & Gas available"
                        }
                      />
                    </Field>
                  </div>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingUnit(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {locale === "bn" ? "আপডেট সেভ করুন" : "Save Changes"}
              </Button>
            </div>

            <MediaGallery
              accessToken={accessToken}
              locale={locale}
              entityType="unit"
              entityId={editingUnit.id}
              onToast={onToast}
            />
          </form>
        )}
      </Modal>

      {/* MARKETPLACE BOOST MODAL */}
      <Modal
        open={Boolean(boostingUnit)}
        onClose={() => setBoostingUnit(null)}
        titleId="boost-unit-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
            {locale === "bn" ? "মার্কেটপ্লেস ফিচার্ড বুস্ট" : "Boost Listing on Marketplace"}
          </span>
        }
      >
        {boostingUnit && (
          <form onSubmit={submitBoostRequest} className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
              <p className="font-bold">
                {boostingUnit.properties?.name} —{" "}
                {locale === "bn" ? `ফ্ল্যাট ${boostingUnit.unit_code}` : `Unit ${boostingUnit.unit_code}`}
              </p>
              <p className="mt-0.5 opacity-90">
                {locale === "bn"
                  ? "বুস্ট করলে ফ্ল্যাটটি /explore মার্কেটপ্লেসের শীর্ষে ফিচার্ড ব্যাজসহ দেখাবে।"
                  : "Boosting pins your listing to the top of /explore with a Featured Verified badge."}
              </p>
            </div>

            <div className="space-y-2">
              {(Object.keys(BOOST_CATALOG) as BoostPackageCode[]).map((code) => {
                const pkg = BOOST_CATALOG[code];
                const active = boostPkg === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setBoostPkg(code)}
                    className={`flex w-full cursor-pointer items-start justify-between gap-2 rounded-xl border-2 p-3 text-left transition-colors ${
                      active
                        ? "border-[#046c4e] bg-emerald-50/70"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[#046c4e]/50"
                    }`}
                  >
                    <div>
                      <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                        {locale === "bn" ? pkg.label_bn : pkg.label_en}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                        {locale === "bn" ? pkg.tagline_bn : pkg.tagline_en}
                      </p>
                    </div>
                    <span className="tabular-nums shrink-0 text-sm font-extrabold text-[#046c4e]">
                      {formatBdt(pkg.amount_paisa, locale)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="boost-method" label={locale === "bn" ? "পেমেন্ট মাধ্যম" : "Payment Method"}>
                <Select
                  id="boost-method"
                  value={boostMethod}
                  onChange={(e) => setBoostMethod(e.target.value as "bkash" | "nagad" | "bank")}
                >
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                  <option value="bank">Bank Transfer</option>
                </Select>
              </Field>
              <Field
                id="boost-ref"
                label={locale === "bn" ? "TrxID / রেফারেন্স" : "Payment TrxID"}
                required
              >
                <Input
                  id="boost-ref"
                  required
                  minLength={4}
                  maxLength={80}
                  value={boostRefNo}
                  onChange={(e) => setBoostRefNo(e.target.value)}
                  placeholder="e.g. BK8X91M2"
                />
              </Field>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setBoostingUnit(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === "bn" ? "বুস্ট আবেদন জমা দিন" : "Submit Boost Request"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
