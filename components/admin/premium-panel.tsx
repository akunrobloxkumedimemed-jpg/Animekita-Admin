import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { AppIcon } from "@/components/app-icon";
import { hapticLight, hapticSuccess, hapticWarning } from "@/lib/haptics";
import { getAdminUsersList, logAdminAction, type AdminUser, type AdminUserListItem } from "@/lib/admin-service";
import {
  DEFAULT_PREMIUM_CONTENT,
  adminSetUserPremium,
  fetchPremiumContent,
  formatDuration,
  getAllPremiumPlans,
  savePremiumContent,
  savePremiumPlans,
  type PremiumContent,
  type PremiumPlan,
} from "@/lib/premium-service";
import { formatCrystalAmount, formatRupiah } from "@/lib/topup-service";

const GOLD = "#FBBF24";
type Tab = "plans" | "content" | "grant";

function notify(title: string, msg: string) {
  if (Platform.OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

function confirmAsync(title: string, msg: string): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(typeof window !== "undefined" ? window.confirm(`${title}\n\n${msg}`) : false);
  return new Promise((resolve) =>
    Alert.alert(title, msg, [
      { text: "Batal", style: "cancel", onPress: () => resolve(false) },
      { text: "Ya", style: "destructive", onPress: () => resolve(true) },
    ])
  );
}

const ADMIN: AdminUser = { id: "admin-super", email: "finance@animekita.com", username: "Finance Admin", role: "finance_admin" };

export function PremiumPanel() {
  const [tab, setTab] = useState<Tab>("plans");
  const [loading, setLoading] = useState(true);

  // Paket
  const [plans, setPlans] = useState<PremiumPlan[]>([]);
  const [editing, setEditing] = useState<PremiumPlan | null>(null);
  const [isNew, setIsNew] = useState(false);

  // Isi halaman
  const [content, setContent] = useState<PremiumContent>(DEFAULT_PREMIUM_CONTENT);
  const [benefitsText, setBenefitsText] = useState(DEFAULT_PREMIUM_CONTENT.benefits.join("\n"));
  const [savingContent, setSavingContent] = useState(false);

  // Beri / cabut premium
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<AdminUserListItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<AdminUserListItem | null>(null);
  const [days, setDays] = useState("30");
  const [granting, setGranting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, c] = await Promise.all([getAllPremiumPlans(), fetchPremiumContent()]);
      setPlans(p);
      setContent(c);
      setBenefitsText(c.benefits.join("\n"));
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // ── Paket ──
  const openNew = () => {
    hapticLight();
    setIsNew(true);
    setEditing({ id: `premium-${Date.now().toString(36)}`, name: "", durationDays: 30, crystalPrice: 5000, active: true });
  };
  const openEdit = (p: PremiumPlan) => {
    hapticLight();
    setIsNew(false);
    setEditing({ ...p });
  };

  const persistPlans = async (next: PremiumPlan[], action: string, targetId: string) => {
    await savePremiumPlans(next);
    setPlans(next);
    try {
      await logAdminAction({ admin: ADMIN, action, targetType: "premium_plans", targetId, details: { total: next.length } });
    } catch {}
  };

  const savePlan = async () => {
    if (!editing) return;
    if (!editing.name.trim()) return notify("Nama kosong", "Isi nama paket dulu.");
    if (editing.durationDays < 1) return notify("Durasi salah", "Durasi minimal 1 hari.");
    const clean: PremiumPlan = { ...editing, name: editing.name.trim(), tag: editing.tag?.trim() || undefined, perks: editing.perks?.trim() || undefined };
    const next = isNew ? [...plans, clean] : plans.map((p) => (p.id === clean.id ? clean : p));
    try {
      await persistPlans(next, "UPDATE_PREMIUM_PLANS", clean.id);
      hapticSuccess();
      setEditing(null);
    } catch (e: any) {
      hapticWarning();
      notify("Gagal menyimpan", e?.message || "Tidak bisa menyimpan paket Premium.");
    }
  };

  const deletePlan = async (p: PremiumPlan) => {
    hapticWarning();
    if (!(await confirmAsync("Hapus paket?", `"${p.name}" akan hilang dari halaman Premium pengguna.`))) return;
    try {
      await persistPlans(plans.filter((x) => x.id !== p.id), "DELETE_PREMIUM_PLAN", p.id);
      setEditing(null);
    } catch (e: any) {
      notify("Gagal menghapus", e?.message || "Coba lagi.");
    }
  };

  const toggleActive = async (p: PremiumPlan, value: boolean) => {
    try {
      await persistPlans(plans.map((x) => (x.id === p.id ? { ...x, active: value } : x)), "UPDATE_PREMIUM_PLANS", p.id);
    } catch (e: any) {
      notify("Gagal", e?.message || "Coba lagi.");
    }
  };

  // ── Isi halaman ──
  const saveContent = async () => {
    const next: PremiumContent = {
      headline: content.headline.trim() || DEFAULT_PREMIUM_CONTENT.headline,
      subtitle: content.subtitle.trim(),
      benefits: benefitsText.split("\n").map((l) => l.trim()).filter(Boolean),
    };
    setSavingContent(true);
    try {
      await savePremiumContent(next);
      setContent(next);
      try {
        await logAdminAction({ admin: ADMIN, action: "UPDATE_PREMIUM_CONTENT", targetType: "premium_content", targetId: "page", details: { benefits: next.benefits.length } });
      } catch {}
      hapticSuccess();
      notify("Tersimpan", "Isi halaman Premium sudah diperbarui.");
    } catch (e: any) {
      hapticWarning();
      notify("Gagal menyimpan", e?.message || "Coba lagi.");
    }
    setSavingContent(false);
  };

  // ── Beri / cabut ──
  const doSearch = async () => {
    const q = search.trim();
    if (!q) return;
    setSearching(true);
    try {
      const list = await getAdminUsersList(q, { forceRefresh: true });
      const lower = q.toLowerCase();
      setResults(
        list
          .filter((u) => u.username?.toLowerCase().includes(lower) || u.displayName?.toLowerCase().includes(lower) || u.email?.toLowerCase().includes(lower) || u.id === q)
          .slice(0, 8)
      );
    } catch {
      setResults([]);
    }
    setSearching(false);
  };

  const runGrant = async (n: number) => {
    if (!picked) return;
    setGranting(true);
    const res = await adminSetUserPremium(picked.id, n);
    setGranting(false);
    if (!res.success) {
      hapticWarning();
      return notify("Gagal", res.message?.includes("admin_set_user_premium") ? "Migrasi SQL Premium belum dijalankan di Supabase." : res.message || "Coba lagi.");
    }
    try {
      await logAdminAction({
        admin: ADMIN,
        action: n > 0 ? "GRANT_PREMIUM" : "REVOKE_PREMIUM",
        targetType: "user",
        targetId: picked.id,
        details: { username: picked.username, days: n },
      });
    } catch {}
    hapticSuccess();
    notify("Berhasil", n > 0 ? `@${picked.username} dapat Premium ${formatDuration(n)}.` : `Premium @${picked.username} dicabut.`);
  };

  const grant = () => {
    const n = parseInt(days.replace(/\D/g, ""), 10);
    if (!n || n < 1) return notify("Durasi salah", "Isi jumlah hari minimal 1.");
    void runGrant(n);
  };

  const revoke = async () => {
    if (!picked) return;
    if (await confirmAsync("Cabut Premium?", `Premium @${picked.username} akan dicabut sekarang.`)) void runGrant(0);
  };

  const TABS: { key: Tab; label: string; icon: string }[] = [
    { key: "plans", label: "Paket", icon: "package-variant" },
    { key: "content", label: "Isi Halaman", icon: "pencil-outline" },
    { key: "grant", label: "Beri Premium", icon: "crown" },
  ];

  return (
    <View>
      <View style={styles.tabRow}>
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            onPress={() => {
              hapticLight();
              setTab(t.key);
            }}
            style={[styles.tabBtn, tab === t.key && styles.tabBtnActive]}
          >
            <AppIcon name={t.icon} size={15} color={tab === t.key ? GOLD : "#94A3B8"} />
            <Text style={[styles.tabText, tab === t.key && { color: GOLD }]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator color={GOLD} style={{ marginTop: 30 }} />
      ) : tab === "plans" ? (
        <View style={{ gap: 10 }}>
          <View style={styles.headRow}>
            <Text style={styles.sectionSub}>Harga dalam Rupiah. Pengguna bayar lewat alur Top Up (QRIS/e-wallet), Premium aktif setelah admin menyetujui di Finance & Top Up.</Text>
            <Pressable onPress={openNew} style={styles.addBtn}>
              <AppIcon name="plus" size={14} color="#181818" />
              <Text style={styles.addBtnText}>Tambah Paket</Text>
            </Pressable>
          </View>
          {plans.length === 0 && <Text style={styles.empty}>Belum ada paket. Tambah satu dulu.</Text>}
          {plans.map((p) => (
            <View key={p.id} style={[styles.planCard, !p.active && { opacity: 0.55 }]}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.planName}>
                  {p.name}
                  {p.tag ? `  ·  ${p.tag}` : ""}
                </Text>
                <Text style={styles.planMeta}>
                  {formatDuration(p.durationDays)}  ·  {formatRupiah(p.crystalPrice)}
                </Text>
                {!!p.perks && <Text style={styles.planMeta}>{p.perks}</Text>}
              </View>
              <Switch value={p.active} onValueChange={(v) => void toggleActive(p, v)} trackColor={{ true: GOLD, false: "#374151" }} />
              <Pressable onPress={() => openEdit(p)} hitSlop={8} style={styles.iconBtn}>
                <AppIcon name="pencil" size={16} color="#E5E7EB" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : tab === "content" ? (
        <View style={styles.formCard}>
          <Text style={styles.label}>Judul</Text>
          <TextInput value={content.headline} onChangeText={(t) => setContent({ ...content, headline: t })} style={styles.input} placeholderTextColor="#64748B" />
          <Text style={styles.label}>Sub judul</Text>
          <TextInput value={content.subtitle} onChangeText={(t) => setContent({ ...content, subtitle: t })} style={styles.input} placeholderTextColor="#64748B" />
          <Text style={styles.label}>Keuntungan Premium (satu baris = satu poin)</Text>
          <TextInput
            value={benefitsText}
            onChangeText={setBenefitsText}
            multiline
            style={[styles.input, { minHeight: 140, textAlignVertical: "top" }]}
            placeholder={"Badge Premium di profil\nPrioritas dukungan"}
            placeholderTextColor="#64748B"
          />
          <Pressable onPress={() => void saveContent()} disabled={savingContent} style={[styles.saveBtn, savingContent && { opacity: 0.6 }]}>
            {savingContent ? <ActivityIndicator color="#181818" /> : <Text style={styles.saveBtnText}>Simpan Isi Halaman</Text>}
          </Pressable>
        </View>
      ) : (
        <View style={styles.formCard}>
          <Text style={styles.label}>Cari pengguna (username, nama, email, atau ID)</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              onSubmitEditing={() => void doSearch()}
              returnKeyType="search"
              style={[styles.input, { flex: 1 }]}
              placeholder="mis. bubblisious"
              placeholderTextColor="#64748B"
              autoCapitalize="none"
            />
            <Pressable onPress={() => void doSearch()} style={styles.searchBtn}>
              {searching ? <ActivityIndicator color="#181818" /> : <AppIcon name="magnify" size={18} color="#181818" />}
            </Pressable>
          </View>
          {results.map((u) => (
            <Pressable key={u.id} onPress={() => setPicked(u)} style={[styles.userRow, picked?.id === u.id && styles.userRowActive]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.userName}>{u.displayName || u.username}</Text>
                <Text style={styles.planMeta}>@{u.username}  ·  Lv.{u.level}{u.isVip ? "  ·  Premium" : ""}</Text>
              </View>
              {picked?.id === u.id && <AppIcon name="check-circle" size={18} color={GOLD} />}
            </Pressable>
          ))}
          {picked && (
            <>
              <Text style={styles.label}>Durasi (hari) untuk @{picked.username}</Text>
              <TextInput value={days} onChangeText={setDays} keyboardType="numeric" style={styles.input} placeholderTextColor="#64748B" />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable onPress={grant} disabled={granting} style={[styles.saveBtn, { flex: 1 }, granting && { opacity: 0.6 }]}>
                  {granting ? <ActivityIndicator color="#181818" /> : <Text style={styles.saveBtnText}>Beri Premium</Text>}
                </Pressable>
                <Pressable onPress={() => void revoke()} disabled={granting} style={styles.revokeBtn}>
                  <Text style={styles.revokeText}>Cabut</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      )}

      <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={styles.backdrop}>
          <ScrollView contentContainerStyle={styles.backdropScroll} keyboardShouldPersistTaps="handled">
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{isNew ? "Tambah Paket Premium" : "Edit Paket Premium"}</Text>
              {editing && (
                <>
                  <Text style={styles.label}>Nama paket</Text>
                  <TextInput value={editing.name} onChangeText={(t) => setEditing({ ...editing, name: t })} style={styles.input} placeholder="Premium 30 Hari" placeholderTextColor="#64748B" />
                  <Text style={styles.label}>Durasi (hari)</Text>
                  <TextInput
                    value={String(editing.durationDays)}
                    keyboardType="numeric"
                    onChangeText={(t) => setEditing({ ...editing, durationDays: parseInt(t.replace(/\D/g, ""), 10) || 0 })}
                    style={styles.input}
                  />
                  <Text style={styles.label}>Harga (Rp)</Text>
                  <TextInput
                    value={String(editing.crystalPrice)}
                    keyboardType="numeric"
                    onChangeText={(t) => setEditing({ ...editing, crystalPrice: parseInt(t.replace(/\D/g, ""), 10) || 0 })}
                    style={styles.input}
                  />
                  <Text style={styles.label}>Label (opsional, mis. POPULER / HEMAT)</Text>
                  <TextInput value={editing.tag ?? ""} onChangeText={(t) => setEditing({ ...editing, tag: t })} style={styles.input} placeholderTextColor="#64748B" />
                  <Text style={styles.label}>Warna label (hex, opsional)</Text>
                  <TextInput value={editing.tagColor ?? ""} onChangeText={(t) => setEditing({ ...editing, tagColor: t })} style={styles.input} placeholder="#38BDF8" placeholderTextColor="#64748B" autoCapitalize="none" />
                  <Text style={styles.label}>Keterangan singkat (opsional)</Text>
                  <TextInput value={editing.perks ?? ""} onChangeText={(t) => setEditing({ ...editing, perks: t })} style={styles.input} placeholderTextColor="#64748B" />
                  <View style={styles.switchRow}>
                    <Text style={styles.label}>Tampilkan di halaman Premium</Text>
                    <Switch value={editing.active} onValueChange={(v) => setEditing({ ...editing, active: v })} trackColor={{ true: GOLD, false: "#374151" }} />
                  </View>
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                    {!isNew && (
                      <Pressable onPress={() => void deletePlan(editing)} style={styles.revokeBtn}>
                        <Text style={styles.revokeText}>Hapus</Text>
                      </Pressable>
                    )}
                    <View style={{ flex: 1 }} />
                    <Pressable onPress={() => setEditing(null)} style={styles.cancelBtn}>
                      <Text style={styles.cancelText}>Batal</Text>
                    </Pressable>
                    <Pressable onPress={() => void savePlan()} style={styles.saveBtn}>
                      <Text style={styles.saveBtnText}>Simpan</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  tabRow: { flexDirection: "row", gap: 8, marginBottom: 14, flexWrap: "wrap" },
  tabBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.04)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  tabBtnActive: { backgroundColor: "rgba(251,191,36,0.12)", borderColor: "rgba(251,191,36,0.45)" },
  tabText: { fontFamily: "Nunito-Bold", fontSize: 12.5, color: "#94A3B8" },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sectionSub: { flex: 1, fontFamily: "Nunito-SemiBold", fontSize: 12, color: "#94A3B8" },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 10, backgroundColor: GOLD },
  addBtnText: { fontFamily: "Nunito-Black", fontSize: 12, color: "#181818" },
  empty: { fontFamily: "Nunito-SemiBold", fontSize: 13, color: "#94A3B8", textAlign: "center", paddingVertical: 24 },
  planCard: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.04)", borderWidth: 1, borderColor: "rgba(255,255,255,0.09)" },
  planName: { fontFamily: "Nunito-ExtraBold", fontSize: 14, color: "#FFFFFF" },
  planMeta: { fontFamily: "Nunito-SemiBold", fontSize: 12, color: "#9CA3AF" },
  iconBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.08)" },
  formCard: { padding: 16, borderRadius: 12, gap: 8, backgroundColor: "rgba(255,255,255,0.03)", borderWidth: 1, borderColor: "rgba(255,255,255,0.09)" },
  label: { fontFamily: "Nunito-Bold", fontSize: 11.5, color: "#CBD5E1", marginTop: 4 },
  input: { backgroundColor: "rgba(255,255,255,0.03)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontFamily: "Nunito-Regular", fontSize: 13, color: "#FFFFFF" },
  saveBtn: { minHeight: 40, paddingHorizontal: 18, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: GOLD, marginTop: 6 },
  saveBtnText: { fontFamily: "Nunito-Black", fontSize: 13, color: "#181818" },
  cancelBtn: { minHeight: 40, paddingHorizontal: 16, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.08)", marginTop: 6 },
  cancelText: { fontFamily: "Nunito-Bold", fontSize: 13, color: "#E5E7EB" },
  revokeBtn: { minHeight: 40, paddingHorizontal: 16, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(239,68,68,0.14)", borderWidth: 1, borderColor: "rgba(239,68,68,0.4)", marginTop: 6 },
  revokeText: { fontFamily: "Nunito-Bold", fontSize: 13, color: "#F87171" },
  searchBtn: { width: 42, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: GOLD },
  userRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.03)", borderWidth: 1, borderColor: "rgba(255,255,255,0.07)" },
  userRowActive: { borderColor: "rgba(251,191,36,0.55)", backgroundColor: "rgba(251,191,36,0.08)" },
  userName: { fontFamily: "Nunito-ExtraBold", fontSize: 13.5, color: "#FFFFFF" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)" },
  backdropScroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 16 },
  modalCard: { width: "100%", maxWidth: 460, backgroundColor: "#0D1117", borderRadius: 14, padding: 20, gap: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)" },
  modalTitle: { fontFamily: "Nunito-Black", fontSize: 15, color: "#FFFFFF", marginBottom: 4 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 },
});
