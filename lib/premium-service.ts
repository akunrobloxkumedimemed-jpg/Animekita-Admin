import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";

/**
 * ─── PREMIUM ANIMEKITA ───
 * Paket + isi halaman Premium diatur Admin (Admin → Premium) dan disimpan di
 * system_configs (key `premium_plans` & `premium_content`), sama seperti paket top up Crystal.
 * Pembelian memakai saldo Crystal lewat RPC `purchase_premium_plan` (harga dibaca server).
 */

export interface PremiumPlan {
  id: string;
  name: string;
  /** Lama aktif dalam hari */
  durationDays: number;
  /** Harga dalam Crystal */
  crystalPrice: number;
  tag?: string;
  tagColor?: string;
  /** Keterangan singkat di kartu paket (opsional) */
  perks?: string;
  active: boolean;
}

export interface PremiumContent {
  headline: string;
  subtitle: string;
  benefits: string[];
}

export interface PremiumStatus {
  isPremium: boolean;
  premiumUntil: string | null;
}

export const STORAGE_PREMIUM_PLANS = "animeplay.admin.premium_plans";
export const STORAGE_PREMIUM_CONTENT = "animeplay.admin.premium_content";

export const DEFAULT_PREMIUM_CONTENT: PremiumContent = {
  headline: "Animekita Premium",
  subtitle: "Buka fitur eksklusif Animekita",
  benefits: [
    "Bonus XP +30% di semua aktivitas",
    "Title Premium di profil & chat",
    "Badge Premium di profil & chat",
    "Prioritas dukungan dari admin",
    "Akses lebih awal fitur baru",
  ],
};

export const DEFAULT_PREMIUM_PLANS: PremiumPlan[] = [
  { id: "premium-7", name: "Premium 7 Hari", durationDays: 7, crystalPrice: 2500, active: true },
  { id: "premium-30", name: "Premium 30 Hari", durationDays: 30, crystalPrice: 8000, tag: "POPULER", tagColor: "#38BDF8", active: true },
  { id: "premium-90", name: "Premium 90 Hari", durationDays: 90, crystalPrice: 20000, tag: "HEMAT", tagColor: "#F59E0B", active: true },
];

export function formatDuration(days: number): string {
  const d = Math.max(0, Math.round(days));
  if (d >= 365 && d % 365 === 0) return `${d / 365} tahun`;
  if (d >= 30 && d % 30 === 0) return `${d / 30} bulan`;
  return `${d} hari`;
}

export function formatPremiumDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}

function parseJson(v: unknown): any {
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }
  return v;
}

function normalizePlan(p: any, i: number): PremiumPlan {
  return {
    id: String(p?.id || `premium-${Date.now()}-${i}`),
    name: String(p?.name || "Premium"),
    durationDays: Math.max(1, Math.round(Number(p?.durationDays ?? p?.duration_days) || 30)),
    crystalPrice: Math.max(0, Math.round(Number(p?.crystalPrice ?? p?.crystal_price) || 0)),
    tag: p?.tag ? String(p.tag) : undefined,
    tagColor: p?.tagColor || p?.tag_color || undefined,
    perks: p?.perks ? String(p.perks) : undefined,
    active: p?.active !== false,
  };
}

function normalizeContent(c: any): PremiumContent {
  const benefits = Array.isArray(c?.benefits)
    ? c.benefits.map((b: any) => String(b).trim()).filter(Boolean)
    : DEFAULT_PREMIUM_CONTENT.benefits;
  return {
    headline: String(c?.headline || DEFAULT_PREMIUM_CONTENT.headline),
    subtitle: String(c?.subtitle ?? DEFAULT_PREMIUM_CONTENT.subtitle),
    benefits,
  };
}

async function readConfig(key: string, storageKey: string): Promise<any> {
  try {
    const { data, error } = await supabase.from("system_configs").select("value").eq("key", key).maybeSingle();
    if (!error && data?.value != null) {
      const val = parseJson(data.value);
      if (val != null) {
        await AsyncStorage.setItem(storageKey, JSON.stringify(val));
        return val;
      }
    }
  } catch {}
  try {
    const raw = await AsyncStorage.getItem(storageKey);
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}

/** Semua paket (termasuk yang nonaktif) — dipakai halaman Admin. */
export async function getAllPremiumPlans(): Promise<PremiumPlan[]> {
  const val = await readConfig("premium_plans", STORAGE_PREMIUM_PLANS);
  if (Array.isArray(val) && val.length > 0) return val.map(normalizePlan);
  return DEFAULT_PREMIUM_PLANS;
}

/** Paket aktif — dipakai halaman Premium pengguna. */
export async function fetchPremiumPlans(): Promise<PremiumPlan[]> {
  return (await getAllPremiumPlans()).filter((p) => p.active);
}

export async function fetchPremiumContent(): Promise<PremiumContent> {
  const val = await readConfig("premium_content", STORAGE_PREMIUM_CONTENT);
  return val && typeof val === "object" ? normalizeContent(val) : DEFAULT_PREMIUM_CONTENT;
}

async function saveConfig(key: string, storageKey: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(storageKey, JSON.stringify(value));
  let ok = false;
  try {
    const { data, error } = await supabase.rpc("admin_set_system_config", { p_key: key, p_value: value, p_admin_id: null });
    ok = !error && !!(data as any)?.success;
  } catch {}
  if (!ok) {
    const { error } = await supabase
      .from("system_configs")
      .upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) throw error;
  }
}

export async function savePremiumPlans(plans: PremiumPlan[]): Promise<void> {
  await saveConfig("premium_plans", STORAGE_PREMIUM_PLANS, plans.map(normalizePlan));
}

export async function savePremiumContent(content: PremiumContent): Promise<void> {
  await saveConfig("premium_content", STORAGE_PREMIUM_CONTENT, normalizeContent(content));
}

/** Status premium akun (sekalian merapikan yang sudah kedaluwarsa). */
export async function fetchPremiumStatus(userId?: string | null): Promise<PremiumStatus> {
  if (!userId) return { isPremium: false, premiumUntil: null };
  try {
    const { data, error } = await supabase.rpc("refresh_premium_status", { p_user_id: userId });
    if (!error && data) {
      const until = (data as any).premium_until ?? null;
      const active = Boolean((data as any).is_vip) && (!until || new Date(until).getTime() > Date.now());
      return { isPremium: active, premiumUntil: until };
    }
  } catch {}
  try {
    const { data } = await supabase.from("profiles").select("is_vip, premium_until").eq("id", userId).maybeSingle();
    const until = (data as any)?.premium_until ?? null;
    const active = Boolean((data as any)?.is_vip) && (!until || new Date(until).getTime() > Date.now());
    return { isPremium: active, premiumUntil: until };
  } catch {
    return { isPremium: false, premiumUntil: null };
  }
}

export interface PurchasePremiumResult {
  success: boolean;
  message?: string;
  premiumUntil?: string;
  newBalance?: number;
}

export async function purchasePremiumPlan(userId: string, planId: string): Promise<PurchasePremiumResult> {
  try {
    const { data, error } = await supabase.rpc("purchase_premium_plan", { p_user_id: userId, p_plan_id: planId });
    if (error) {
      const msg = String(error.message || "");
      if (/function .*purchase_premium_plan/i.test(msg) || error.code === "PGRST202") {
        return { success: false, message: "Fitur Premium belum aktif di server. Admin perlu menjalankan migrasi SQL terbaru." };
      }
      return { success: false, message: msg || "Gagal membeli Premium." };
    }
    const r: any = data;
    return { success: true, premiumUntil: r?.premium_until, newBalance: Number(r?.new_balance) };
  } catch (e: any) {
    return { success: false, message: e?.message || "Gagal membeli Premium." };
  }
}

/** Admin: beri (days > 0) atau cabut (days <= 0) Premium manual untuk satu akun. */
export async function adminSetUserPremium(userId: string, days: number): Promise<{ success: boolean; message?: string; premiumUntil?: string | null }> {
  try {
    const { data, error } = await supabase.rpc("admin_set_user_premium", { p_user_id: userId, p_days: Math.round(days), p_admin_id: null });
    if (error) return { success: false, message: error.message };
    return { success: true, premiumUntil: (data as any)?.premium_until ?? null };
  } catch (e: any) {
    return { success: false, message: e?.message || "Gagal mengubah Premium." };
  }
}
