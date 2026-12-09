import React, { useEffect, useState, useMemo } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { AdminLayout } from "@/components/admin/admin-layout";
import { AppIcon } from "@/components/app-icon";
import { PremiumPanel } from "@/components/admin/premium-panel";
import { Image } from "expo-image";
import { hapticLight, hapticSuccess, hapticWarning } from "@/lib/haptics";
import {
  type TopUpTransaction,
  type TopUpStatus,
  type AdminUser,
  type PaymentGatewaysConfig,
  type CrystalPackage,
  getAllTransactionsForAdmin,
  adminApproveTransaction,
  adminRejectTransaction,
  adminReverseTransaction,
  getCrystalBalance,
  getPaymentGatewaysConfig,
  savePaymentGatewaysConfig,
  getAdminCrystalPackages,
  saveAdminCrystalPackages,
  deleteAdminCrystalPackage,
  formatRupiah,
  formatCrystalAmount,
} from "@/lib/admin-service";

// ─── HELPERS ───────────────────────────────────────────────────────────────
function formatRupiahShort(val: number): string {
  return `Rp ${Math.round(val || 0).toLocaleString("id-ID")}`;
}

type PeriodFilter = "today" | "week" | "month" | "all";
type KindFilter = "all" | "crystal" | "premium";

// Transaksi Premium disimpan di tabel yang sama dengan Top Up Crystal (package_id = "premium:<id>").
const isPremiumTx = (tx: { packageId?: string | null }) => String(tx?.packageId || "").startsWith("premium:");
const txKindLabel = (tx: TopUpTransaction) => (isPremiumTx(tx) ? "Premium" : "Crystal");
const txPackageLabel = (tx: TopUpTransaction) =>
  isPremiumTx(tx) ? tx.packageName || "Premium" : `${tx.crystalAmount.toLocaleString("id-ID")} Crystal`;

export default function AdminFinanceScreen() {
  const [activeTab, setActiveTab] = useState<"queue" | "gateways" | "packages" | "reports" | "premium">("queue");
  const [loading, setLoading] = useState(true);

  // Transactions queue
  const [transactions, setTransactions] = useState<TopUpTransaction[]>([]);
  const [selectedTx, setSelectedTx] = useState<TopUpTransaction | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showReverseModal, setShowReverseModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseLoading, setReverseLoading] = useState(false);
  const [userBalForReverse, setUserBalForReverse] = useState<number | null>(null);
  const [filterStatus, setFilterStatus] = useState<TopUpStatus | "all">("all");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Gateway config
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewaysConfig | null>(null);
  const [gatewaySaving, setGatewaySaving] = useState(false);

  // Crystal packages
  const [packages, setPackages] = useState<CrystalPackage[]>([]);
  const [editingPkg, setEditingPkg] = useState<CrystalPackage | null>(null);
  const [showPkgModal, setShowPkgModal] = useState(false);

  // Report Period Filter
  const [reportPeriod, setReportPeriod] = useState<PeriodFilter>("month");
  const [copySuccess, setCopySuccess] = useState(false);

  const { width } = useWindowDimensions();
  const isWide = width >= 860;

  const mockAdmin: AdminUser = {
    id: "admin-super",
    email: "finance@animeplay.com",
    username: "Finance Admin",
    role: "finance_admin",
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const txs = await getAllTransactionsForAdmin({
        status: filterStatus,
        search: searchQuery,
      });
      setTransactions(txs);

      const gw = await getPaymentGatewaysConfig();
      setGatewayConfig(gw);

      const pkgs = await getAdminCrystalPackages();
      setPackages(pkgs);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    setCurrentPage(1);
    loadData();
  }, [filterStatus, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [pageSize, kindFilter]);

  // Handle Approve
  const handleApprove = async (tx: TopUpTransaction) => {
    hapticLight();
    const res = await adminApproveTransaction({
      transactionId: tx.id,
      admin: mockAdmin,
    });

    if (res.success && res.transaction) {
      hapticSuccess();
      setTransactions((prev) =>
        prev.map((t) => (t.id === tx.id ? res.transaction! : t))
      );
      Alert.alert("Berhasil", `Transaksi ${tx.id} berhasil disetujui.`);
    } else {
      Alert.alert("Gagal", res.error || "Gagal menyetujui transaksi.");
    }
  };

  // Handle Reject
  const handleConfirmReject = async () => {
    if (!selectedTx) return;
    if (!rejectReason.trim()) {
      Alert.alert("Alasan Wajib", "Masukkan alasan penolakan secara jelas.");
      return;
    }

    hapticLight();
    const res = await adminRejectTransaction({
      transactionId: selectedTx.id,
      reason: rejectReason.trim(),
      admin: mockAdmin,
    });

    if (res.success && res.transaction) {
      hapticWarning();
      setTransactions((prev) =>
        prev.map((t) => (t.id === selectedTx.id ? res.transaction! : t))
      );
      setShowRejectModal(false);
      setSelectedTx(null);
      setRejectReason("");
      Alert.alert("Ditolak", `Transaksi ${selectedTx.id} telah ditolak.`);
    } else {
      Alert.alert("Gagal", res.error || "Gagal menolak transaksi.");
    }
  };

  // Handle Open Reverse Modal
  const handleOpenReverse = async (tx: TopUpTransaction) => {
    hapticLight();
    setSelectedTx(tx);
    setReverseReason("");
    setUserBalForReverse(null);
    setShowReverseModal(true);

    try {
      const bal = await getCrystalBalance(tx.userId);
      setUserBalForReverse(bal);
    } catch {
      setUserBalForReverse(0);
    }
  };

  // Handle Confirm Reversal
  const handleConfirmReverse = async () => {
    if (!selectedTx) return;
    if (!reverseReason.trim()) {
      Alert.alert("Alasan Wajib", "Masukkan alasan penarikan kembali secara spesifik.");
      return;
    }

    setReverseLoading(true);
    try {
      const res = await adminReverseTransaction({
        transactionId: selectedTx.id,
        reason: reverseReason.trim(),
        admin: mockAdmin,
      });

      if (res.success && res.transaction) {
        hapticSuccess();
        setTransactions((prev) =>
          prev.map((t) => (t.id === selectedTx.id ? res.transaction! : t))
        );
        setShowReverseModal(false);
        setSelectedTx(null);
        setReverseReason("");
        Alert.alert(
          "Berhasil Ditarik",
          `Dylan Crystal untuk transaksi ${selectedTx.id} berhasil ditarik kembali.`
        );
      } else {
        Alert.alert("Gagal", res.error || "Gagal melakukan penarikan transaksi.");
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Terjadi kesalahan internal.");
    } finally {
      setReverseLoading(false);
    }
  };

  // Handle Save Gateway Config
  const handleSaveGateways = async () => {
    if (!gatewayConfig) return;
    setGatewaySaving(true);
    hapticLight();

    try {
      await savePaymentGatewaysConfig(gatewayConfig, mockAdmin);
      hapticSuccess();
      Alert.alert("Tersimpan", "Konfigurasi metode pembayaran berhasil diperbarui.");
    } catch {
      Alert.alert("Gagal", "Tidak dapat menyimpan konfigurasi pembayaran.");
    } finally {
      setGatewaySaving(false);
    }
  };

  // Handle Save Package
  const handleSavePackage = async () => {
    if (!editingPkg) return;
    hapticLight();

    const exists = packages.some((p) => p.id === editingPkg.id);
    const updated = exists
      ? packages.map((p) => (p.id === editingPkg.id ? editingPkg : p))
      : [...packages, editingPkg];

    try {
      await saveAdminCrystalPackages(updated, mockAdmin);
      hapticSuccess();
      setPackages(updated);
      setShowPkgModal(false);
      setEditingPkg(null);
      Alert.alert("Tersimpan", "Paket Crystal berhasil diperbarui.");
    } catch {
      Alert.alert("Gagal", "Tidak dapat menyimpan paket Crystal.");
    }
  };

  // Handle Delete Package
  const handleDeletePackage = (pkg: CrystalPackage) => {
    hapticWarning();
    const confirmMsg = `Hapus paket "${pkg.name}" (${pkg.amountFormatted} Crystal - ${pkg.priceFormatted})?\n\nTindakan ini akan menghapus paket dari daftar top up di aplikasi secara real-time.`;

    const executeDelete = async () => {
      try {
        const res = await deleteAdminCrystalPackage(pkg.id, mockAdmin);
        if (res.success) {
          hapticSuccess();
          setPackages(res.packages);
          if (editingPkg?.id === pkg.id) {
            setShowPkgModal(false);
            setEditingPkg(null);
          }
          Alert.alert("Berhasil Dihapus", `Paket "${pkg.name}" telah dihapus.`);
        } else {
          Alert.alert("Gagal", res.error || "Tidak dapat menghapus paket Crystal.");
        }
      } catch (err: any) {
        Alert.alert("Gagal", err?.message || "Terjadi kesalahan saat menghapus paket.");
      }
    };

    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm(confirmMsg)) {
        void executeDelete();
      }
    } else {
      Alert.alert(
        "Hapus Paket Crystal",
        confirmMsg,
        [
          { text: "Batal", style: "cancel" },
          {
            text: "Hapus",
            style: "destructive",
            onPress: () => void executeDelete(),
          },
        ]
      );
    }
  };

  // Handle Open Detail Modal
  const handleOpenDetail = (tx: TopUpTransaction) => {
    hapticLight();
    setSelectedTx(tx);
    setShowDetailModal(true);
  };

  // ─── PAGINATION ──────────────────────────────────────────────────────────────
  const visibleTransactions = useMemo(
    () =>
      kindFilter === "all"
        ? transactions
        : transactions.filter((t) => (kindFilter === "premium" ? isPremiumTx(t) : !isPremiumTx(t))),
    [transactions, kindFilter]
  );
  const crystalTxCount = transactions.filter((t) => !isPremiumTx(t)).length;
  const premiumTxCount = transactions.length - crystalTxCount;
  const totalPages = Math.max(1, Math.ceil(visibleTransactions.length / pageSize));
  const paginatedTransactions = useMemo(
    () => visibleTransactions.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [visibleTransactions, currentPage, pageSize]
  );

  // ─── FILTERED TRANSACTIONS FOR REPORTS ─────────────────────────────────────
  const filteredReportTxs = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return transactions.filter((t) => {
      const time = new Date(t.createdAt).getTime();
      if (reportPeriod === "today") return time >= startOfToday;
      if (reportPeriod === "week") return time >= startOfWeek;
      if (reportPeriod === "month") return time >= startOfMonth;
      return true;
    });
  }, [transactions, reportPeriod]);

  // Report Metrics Computation
  const reportMetrics = useMemo(() => {
    const success = filteredReportTxs.filter((t) => t.status === "berhasil");
    const pending = filteredReportTxs.filter(
      (t) => t.status === "menunggu_verifikasi" || t.status === "menunggu_konfirmasi"
    );
    const rejected = filteredReportTxs.filter((t) => t.status === "ditolak");

    const grossRevenue = success.reduce((acc, t) => acc + t.totalPayment, 0);
    const estGatewayFee = Math.round(grossRevenue * 0.015); // 1.5% MDR
    const netRevenue = grossRevenue - estGatewayFee;
    const totalCrystals = success.filter((t) => !isPremiumTx(t)).reduce((acc, t) => acc + t.crystalAmount, 0);
    const crystalRevenue = success.filter((t) => !isPremiumTx(t)).reduce((acc, t) => acc + t.totalPayment, 0);
    const premiumRevenue = grossRevenue - crystalRevenue;
    const premiumSuccessCount = success.filter((t) => isPremiumTx(t)).length;
    const aov = success.length > 0 ? Math.round(grossRevenue / success.length) : 0;
    const successRate =
      filteredReportTxs.length > 0
        ? ((success.length / filteredReportTxs.length) * 100).toFixed(1)
        : "0.0";

    // 7-day revenue trend for chart
    const dailyTrend = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const dayEnd = dayStart + 86400000;
      const dayTxs = transactions.filter(
        (t) =>
          t.status === "berhasil" &&
          new Date(t.createdAt).getTime() >= dayStart &&
          new Date(t.createdAt).getTime() < dayEnd
      );
      const total = dayTxs.reduce((sum, t) => sum + t.totalPayment, 0);
      const label = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"][d.getDay()];
      const dateStr = `${d.getDate()}/${d.getMonth() + 1}`;
      return { label, dateStr, total, count: dayTxs.length };
    });

    // Payment Method Breakdown
    const pmStats: Record<string, { count: number; total: number }> = {};
    success.forEach((t) => {
      const pm = t.paymentMethod || "lainnya";
      if (!pmStats[pm]) pmStats[pm] = { count: 0, total: 0 };
      pmStats[pm].count++;
      pmStats[pm].total += t.totalPayment;
    });

    const topGateways = Object.entries(pmStats)
      .map(([name, data]) => ({
        name,
        count: data.count,
        total: data.total,
        pct: grossRevenue > 0 ? ((data.total / grossRevenue) * 100).toFixed(0) : "0",
      }))
      .sort((a, b) => b.total - a.total);

    // Crystal Package Breakdown
    const pkgStats: Record<string, { count: number; totalRev: number; crystals: number }> = {};
    success.forEach((t) => {
      const key = isPremiumTx(t) ? `Premium: ${t.packageName || "Paket"}` : `${t.crystalAmount} Crystal`;
      if (!pkgStats[key]) pkgStats[key] = { count: 0, totalRev: 0, crystals: 0 };
      pkgStats[key].count++;
      pkgStats[key].totalRev += t.totalPayment;
      pkgStats[key].crystals += isPremiumTx(t) ? 0 : t.crystalAmount;
    });

    const topPackages = Object.entries(pkgStats)
      .map(([name, data]) => ({
        name,
        count: data.count,
        totalRev: data.totalRev,
        crystals: data.crystals,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      successCount: success.length,
      pendingCount: pending.length,
      rejectedCount: rejected.length,
      totalCount: filteredReportTxs.length,
      grossRevenue,
      estGatewayFee,
      netRevenue,
      totalCrystals,
      crystalRevenue,
      premiumRevenue,
      premiumSuccessCount,
      aov,
      successRate,
      dailyTrend,
      topGateways,
      topPackages,
    };
  }, [filteredReportTxs, transactions]);

  const globalSuccessTxs = transactions.filter((t) => t.status === "berhasil");
  const globalTotalRevenue = globalSuccessTxs.reduce((acc, t) => acc + t.totalPayment, 0);
  const globalPendingCount = transactions.filter(
    (t) => t.status === "menunggu_verifikasi" || t.status === "menunggu_konfirmasi"
  ).length;

  // Handle Export CSV
  const handleExportCSV = () => {
    hapticLight();
    const targetTxs = activeTab === "reports" ? filteredReportTxs : visibleTransactions;
    const headers = [
      "ID Transaksi",
      "User ID",
      "Username",
      "Jenis",
      "Paket",
      "Jumlah Crystal",
      "Metode Pembayaran",
      "Total Bayar (IDR)",
      "Status",
      "Crystal Diberikan",
      "Catatan",
      "Tanggal Dibuat",
    ];

    const rows = targetTxs.map((t) => [
      t.id,
      t.userId,
      t.username,
      txKindLabel(t),
      `"${(t.packageName || "").replace(/"/g, '""')}"`,
      isPremiumTx(t) ? 0 : t.crystalAmount,
      t.paymentMethod,
      t.totalPayment,
      t.status,
      t.crystalsGranted ? "Ya" : "Tidak",
      `"${(t.statusNote || "").replace(/"/g, '""')}"`,
      new Date(t.createdAt).toLocaleString("id-ID"),
    ]);

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

    if (Platform.OS === "web") {
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Laporan-Keuangan-Animekita-${reportPeriod}-${Date.now()}.csv`;
      a.click();
    } else {
      Alert.alert("Ekspor CSV", "Data transaksi berhasil diekspor ke format CSV.");
    }
  };

  // Handle Copy Report Summary
  const handleCopySummary = () => {
    hapticLight();
    const periodLabel = {
      today: "Hari Ini",
      week: "7 Hari Terakhir",
      month: "Bulan Ini",
      all: "Semua Waktu",
    }[reportPeriod];

    const text = `📊 *REKAP KEUANGAN ANIMEKITA (${periodLabel})*
----------------------------------------
💰 *Omset Bruto:* ${formatRupiah(reportMetrics.grossRevenue)}
🛡️ *Est. Biaya Gateway (1.5%):* -${formatRupiah(reportMetrics.estGatewayFee)}
✨ *Omset Bersih:* ${formatRupiah(reportMetrics.netRevenue)}
💎 *Crystal Terjual:* ${reportMetrics.totalCrystals.toLocaleString("id-ID")} Dylan Crystal
👑 *Omset Premium:* ${formatRupiah(reportMetrics.premiumRevenue)} (${reportMetrics.premiumSuccessCount} transaksi)
🎯 *Rata-rata Order (AOV):* ${formatRupiah(reportMetrics.aov)}
📈 *Tingkat Keberhasilan:* ${reportMetrics.successRate}%
📦 *Total Transaksi Berhasil:* ${reportMetrics.successCount} transaksi
⏳ *Antrean Pending Saat Ini:* ${reportMetrics.pendingCount} transaksi
----------------------------------------
_Laporan digenerate dari Admin Portal Animekita_`;

    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2500);
    } else {
      Alert.alert("Ringkasan Laporan", text);
    }
  };

  return (
    <AdminLayout
      title="Finance & Top Up Crystal"
      mobileTitle="Finance & Top Up"
      subtitle="Kelola verifikasi transaksi, pembayaran, paket Crystal, dan rekap omset keuangan"
      mobileSubtitle="Kelola verifikasi & keuangan"
      activeKey="finance"
    >
      {/* ─── QUICK KPI STRIP ─── */}
      {isWide ? (
        <View style={styles.kpiStrip}>
          <View style={styles.kpiStripItem}>
            <View style={[styles.kpiStripIcon, { backgroundColor: "rgba(16, 185, 129, 0.15)" }]}>
              <AppIcon name="cash" size={18} color="#10B981" />
            </View>
            <View>
              <Text style={styles.kpiStripLabel}>Total Omset Sah</Text>
              <Text style={styles.kpiStripVal}>{formatRupiahShort(globalTotalRevenue)}</Text>
            </View>
          </View>

          <View style={styles.kpiStripDivider} />

          <View style={styles.kpiStripItem}>
            <View
              style={[
                styles.kpiStripIcon,
                {
                  backgroundColor:
                    globalPendingCount > 0 ? "rgba(245, 158, 11, 0.15)" : "rgba(255, 255, 255, 0.05)",
                },
              ]}
            >
              <AppIcon
                name="clock-outline"
                size={18}
                color={globalPendingCount > 0 ? "#F59E0B" : "#94A3B8"}
              />
            </View>
            <View>
              <Text style={styles.kpiStripLabel}>Menunggu Verifikasi</Text>
              <Text
                style={[
                  styles.kpiStripVal,
                  globalPendingCount > 0 && { color: "#F59E0B" },
                ]}
              >
                {globalPendingCount} Transaksi
              </Text>
            </View>
          </View>

          <View style={styles.kpiStripDivider} />

          <View style={styles.kpiStripItem}>
            <View style={[styles.kpiStripIcon, { backgroundColor: "rgba(56, 189, 248, 0.15)" }]}>
              <AppIcon name="check-circle-outline" size={18} color="#38BDF8" />
            </View>
            <View>
              <Text style={styles.kpiStripLabel}>Transaksi Sukses</Text>
              <Text style={styles.kpiStripVal}>{globalSuccessTxs.length}</Text>
            </View>
          </View>

          <View style={styles.kpiStripDivider} />

          <View style={styles.kpiStripItem}>
            <View style={[styles.kpiStripIcon, { backgroundColor: "rgba(140, 87, 255, 0.15)" }]}>
              <AppIcon name="crystal-ball" size={18} color="#8C57FF" />
            </View>
            <View>
              <Text style={styles.kpiStripLabel}>Katalog Paket</Text>
              <Text style={styles.kpiStripVal}>{packages.length} Tier</Text>
            </View>
          </View>
        </View>
      ) : (
        <View style={[styles.kpiStrip, styles.kpiStripMobile]}>
          <View style={[styles.kpiStripItem, styles.kpiStripItemMobile]}>
            <View style={[styles.kpiStripIcon, { backgroundColor: "rgba(16, 185, 129, 0.15)" }]}>
              <AppIcon name="cash" size={18} color="#10B981" />
            </View>
            <View style={styles.kpiStripTextWrap}>
              <Text style={styles.kpiStripLabel} numberOfLines={1}>Total Omset</Text>
              <Text style={styles.kpiStripVal} numberOfLines={1}>{formatRupiahShort(globalTotalRevenue)}</Text>
            </View>
          </View>

          <View style={[styles.kpiStripItem, styles.kpiStripItemMobile]}>
            <View
              style={[
                styles.kpiStripIcon,
                {
                  backgroundColor:
                    globalPendingCount > 0 ? "rgba(245, 158, 11, 0.15)" : "rgba(255, 255, 255, 0.05)",
                },
              ]}
            >
              <AppIcon
                name="clock-outline"
                size={18}
                color={globalPendingCount > 0 ? "#F59E0B" : "#94A3B8"}
              />
            </View>
            <View style={styles.kpiStripTextWrap}>
              <Text style={styles.kpiStripLabel} numberOfLines={1}>Menunggu</Text>
              <Text
                style={[
                  styles.kpiStripVal,
                  globalPendingCount > 0 && { color: "#F59E0B" },
                ]}
                numberOfLines={1}
              >
                {globalPendingCount} Tx
              </Text>
            </View>
          </View>

          <View style={[styles.kpiStripItem, styles.kpiStripItemMobile]}>
            <View style={[styles.kpiStripIcon, { backgroundColor: "rgba(56, 189, 248, 0.15)" }]}>
              <AppIcon name="check-circle-outline" size={18} color="#38BDF8" />
            </View>
            <View style={styles.kpiStripTextWrap}>
              <Text style={styles.kpiStripLabel} numberOfLines={1}>Sukses</Text>
              <Text style={styles.kpiStripVal} numberOfLines={1}>{globalSuccessTxs.length}</Text>
            </View>
          </View>

          <View style={[styles.kpiStripItem, styles.kpiStripItemMobile]}>
            <View style={[styles.kpiStripIcon, { backgroundColor: "rgba(140, 87, 255, 0.15)" }]}>
              <AppIcon name="crystal-ball" size={18} color="#8C57FF" />
            </View>
            <View style={styles.kpiStripTextWrap}>
              <Text style={styles.kpiStripLabel} numberOfLines={1}>Katalog</Text>
              <Text style={styles.kpiStripVal} numberOfLines={1}>{packages.length} Tier</Text>
            </View>
          </View>
        </View>
      )}

      {/* ─── SUB TABS NAVIGATION ─── */}
      {isWide ? (
        <View style={styles.tabNavRow}>
          {[
            { key: "queue", label: "Antrean Verifikasi", icon: "clipboard-check-outline", badge: globalPendingCount },
            { key: "reports", label: "Laporan & Omset", icon: "file-chart-outline" },
            { key: "packages", label: "Paket Crystal", icon: "package-variant" },
            { key: "premium", label: "Paket Premium", icon: "crown" },
            { key: "gateways", label: "Konfigurasi Gateway", icon: "cog-outline" },
          ].map((tab) => (
            <Pressable
              key={tab.key}
              onPress={() => {
                hapticLight();
                setActiveTab(tab.key as any);
              }}
              style={[styles.tabNavBtn, activeTab === tab.key && styles.tabNavBtnActive]}
            >
              <AppIcon
                name={tab.icon}
                size={16}
                color={activeTab === tab.key ? "#FFFFFF" : "#94A3B8"}
              />
              <Text
                style={[
                  styles.tabNavBtnText,
                  activeTab === tab.key && styles.tabNavBtnTextActive,
                ]}
              >
                {tab.label}
              </Text>
              {tab.badge !== undefined && tab.badge > 0 && (
                <View style={styles.tabBadge}>
                  <Text style={styles.tabBadgeText}>{tab.badge}</Text>
                </View>
              )}
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.tabNavGridMobile}>
          {[
            { key: "queue", label: "Antrean Verifikasi", icon: "clipboard-check-outline", badge: globalPendingCount },
            { key: "reports", label: "Laporan & Omset", icon: "file-chart-outline" },
            { key: "packages", label: "Paket Crystal", icon: "package-variant" },
            { key: "premium", label: "Paket Premium", icon: "crown" },
            { key: "gateways", label: "Konfigurasi Gateway", icon: "cog-outline" },
          ].map((tab) => (
            <Pressable
              key={tab.key}
              onPress={() => {
                hapticLight();
                setActiveTab(tab.key as any);
              }}
              style={[
                styles.tabNavBtnGridMobile,
                activeTab === tab.key && styles.tabNavBtnGridMobileActive,
              ]}
            >
              <AppIcon
                name={tab.icon}
                size={16}
                color={activeTab === tab.key ? "#FFFFFF" : "#94A3B8"}
              />
              <Text
                style={[
                  styles.tabNavBtnGridMobileText,
                  activeTab === tab.key && styles.tabNavBtnGridMobileTextActive,
                ]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
              {tab.badge !== undefined && tab.badge > 0 && (
                <View style={styles.tabBadge}>
                  <Text style={styles.tabBadgeText}>{tab.badge}</Text>
                </View>
              )}
            </Pressable>
          ))}
        </View>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 1: ANTREAN TRANSAKSI (VERIFIKASI TOP UP)
         ══════════════════════════════════════════════════════ */}
      {activeTab === "queue" && (
        <View style={styles.tabContentWrap}>
          {/* Filter Bar */}
          {isWide ? (
            <View style={styles.filterBar}>
              <View style={styles.searchInputWrap}>
                <AppIcon name="magnify" size={18} color="#94A3B8" />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Cari ID transaksi atau username..."
                  placeholderTextColor="#64748B"
                  style={styles.searchInput}
                />
              </View>

              <View style={styles.filterChipRow}>
                {[
                  { key: "all", label: "Semua" },
                  { key: "menunggu_verifikasi", label: "Pending" },
                  { key: "berhasil", label: "Berhasil" },
                  { key: "ditolak", label: "Ditolak" },
                  { key: "reversed", label: "Ditarik" },
                ].map((f) => (
                  <Pressable
                    key={f.key}
                    onPress={() => {
                      hapticLight();
                      setFilterStatus(f.key as any);
                    }}
                    style={[
                      styles.filterChip,
                      filterStatus === f.key && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        filterStatus === f.key && styles.filterChipTextActive,
                      ]}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View style={[styles.filterBar, styles.filterBarMobile]}>
              <View style={[styles.searchInputWrap, styles.searchInputWrapMobile]}>
                <AppIcon name="magnify" size={18} color="#94A3B8" />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Cari ID transaksi atau username..."
                  placeholderTextColor="#64748B"
                  style={styles.searchInput}
                />
              </View>

              <View style={styles.filterChipGridMobile}>
                {[
                  { key: "all", label: "Semua", icon: "view-grid-outline" },
                  { key: "menunggu_verifikasi", label: "Pending", icon: "clock-outline", color: "#F59E0B" },
                  { key: "berhasil", label: "Berhasil", icon: "check-circle-outline", color: "#10B981" },
                  { key: "ditolak", label: "Ditolak", icon: "close-circle-outline", color: "#EF4444" },
                  { key: "reversed", label: "Ditarik", icon: "history", color: "#F97316" },
                ].map((f, idx) => {
                  const isActive = filterStatus === f.key;
                  const isLastOdd = idx === 4;
                  return (
                    <Pressable
                      key={f.key}
                      onPress={() => {
                        hapticLight();
                        setFilterStatus(f.key as any);
                      }}
                      style={[
                        styles.filterChipGridBtn,
                        isLastOdd && styles.filterChipGridBtnLast,
                        isActive && styles.filterChipGridBtnActive,
                        isActive && f.color ? { borderColor: f.color, backgroundColor: `${f.color}22` } : undefined,
                      ]}
                    >
                      <AppIcon
                        name={f.icon}
                        size={14}
                        color={isActive ? (f.color || "#38BDF8") : "#94A3B8"}
                      />
                      <Text
                        style={[
                          styles.filterChipGridBtnText,
                          isActive && styles.filterChipGridBtnTextActive,
                          isActive && f.color ? { color: f.color } : undefined,
                        ]}
                      >
                        {f.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* Jenis pembayaran: Crystal dan Premium dipisah */}
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            {([
              { key: "all", label: `Semua (${transactions.length})`, color: "#38BDF8", icon: "view-grid-outline" },
              { key: "crystal", label: `Top Up Crystal (${crystalTxCount})`, color: "#8C57FF", icon: "crystal-ball" },
              { key: "premium", label: `Premium (${premiumTxCount})`, color: "#FBBF24", icon: "crown" },
            ] as const).map((k) => {
              const active = kindFilter === k.key;
              return (
                <Pressable
                  key={k.key}
                  onPress={() => {
                    hapticLight();
                    setKindFilter(k.key);
                  }}
                  style={[
                    styles.filterChip,
                    { flexDirection: "row", alignItems: "center", gap: 6 },
                    active && { borderColor: k.color, backgroundColor: `${k.color}22` },
                  ]}
                >
                  <AppIcon name={k.icon} size={13} color={active ? k.color : "#94A3B8"} />
                  <Text style={[styles.filterChipText, active && { color: k.color }]}>{k.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Tabel Transaksi */}
          <View style={[styles.cardBox, !isWide && styles.cardBoxMobile]}>
            <View style={[styles.cardBoxHeader, !isWide && styles.cardBoxHeaderMobile]}>
              <View style={!isWide ? { flex: 1, minWidth: 160 } : undefined}>
                <Text style={styles.cardBoxTitle}>
                  Daftar Transaksi ({visibleTransactions.length})
                </Text>
                <Text style={styles.cardBoxSubtitle} numberOfLines={!isWide ? 2 : undefined}>
                  Klik Detail untuk melihat bukti transfer dan informasi lengkap
                </Text>
              </View>
              <Pressable onPress={handleExportCSV} style={styles.exportBtn}>
                <AppIcon name="file-download-outline" size={15} color="#10B981" />
                <Text style={styles.exportBtnText}>Ekspor CSV</Text>
              </Pressable>
            </View>

            {loading ? (
              <ActivityIndicator size="small" color="#E2E8F0" style={{ padding: 24 }} />
            ) : visibleTransactions.length === 0 ? (
              <View style={styles.emptyWrap}>
                <AppIcon name="credit-card" size={36} color="#334155" />
                <Text style={styles.emptyText}>Tidak ada transaksi yang cocok.</Text>
                <Pressable
                  onPress={loadData}
                  style={[styles.smallBtn, { backgroundColor: "#38BDF8", marginTop: 12, paddingHorizontal: 16, paddingVertical: 8 }]}
                >
                  <AppIcon name="refresh" size={14} color="#0F172A" />
                  <Text style={[styles.smallBtnText, { color: "#0F172A", fontFamily: "Nunito-Bold" }]}>Muat Ulang Transaksi</Text>
                </Pressable>
              </View>
            ) : isWide ? (
              /* DESKTOP TABLE — FIXED HEIGHT ROWS AREA SO PAGINATION STAYS VISIBLE */
              <View style={styles.tableWrap}>
                <View style={styles.thRow}>
                  <Text style={[styles.th, { flex: 1.8 }]}>ID PESANAN</Text>
                  <Text style={[styles.th, { flex: 1.5 }]}>PENGGUNA</Text>
                  <Text style={[styles.th, { flex: 1.4 }]}>PAKET</Text>
                  <Text style={[styles.th, { flex: 1.1 }]}>METODE</Text>
                  <Text style={[styles.th, { flex: 1.4 }]}>TOTAL</Text>
                  <Text style={[styles.th, { flex: 1.3 }]}>STATUS</Text>
                  <Text style={[styles.th, { flex: 2.2, textAlign: "right" }]}>AKSI</Text>
                </View>

                {/* Fixed-height scrollable rows — max 5 rows visible, pagination always in view */}
                <ScrollView
                  style={{ maxHeight: pageSize <= 5 ? 5 * 52 : pageSize <= 10 ? 10 * 52 : 480 }}
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled
                >
                {paginatedTransactions.map((tx) => (
                  <View key={tx.id} style={styles.trRow}>
                    <Text style={[styles.tdBold, { flex: 1.8 }]} numberOfLines={1}>
                      {tx.id}
                    </Text>
                    <Text style={[styles.td, { flex: 1.5 }]} numberOfLines={1}>
                      {tx.username}
                    </Text>
                    <Text style={[styles.td, { flex: 1.4 }]} numberOfLines={1}>
                      {txPackageLabel(tx)}
                    </Text>
                    <Text style={[styles.td, { flex: 1.1 }]}>
                      {tx.paymentMethod.replace(/_/g, " ").toUpperCase()}
                    </Text>
                    <Text style={[styles.tdBold, { flex: 1.4, color: "#38BDF8" }]}>
                      {formatRupiahShort(tx.totalPayment)}
                    </Text>
                    <View style={{ flex: 1.3 }}>
                      <View
                        style={[
                          styles.statusBadge,
                          tx.status === "berhasil"
                            ? styles.bgSuccess
                            : tx.status === "ditolak"
                            ? styles.bgDanger
                            : tx.status === "reversed"
                            ? styles.bgReversed
                            : styles.bgWarning,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            tx.status === "berhasil"
                              ? styles.textSuccess
                              : tx.status === "ditolak"
                              ? styles.textDanger
                              : tx.status === "reversed"
                              ? styles.textReversed
                              : styles.textWarning,
                          ]}
                          numberOfLines={1}
                        >
                          {tx.status === "berhasil"
                            ? "Berhasil"
                            : tx.status === "ditolak"
                            ? "Ditolak"
                            : tx.status === "reversed"
                            ? "Ditarik"
                            : "Menunggu"}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.actionBtnGroup, { flex: 2.2, justifyContent: "flex-end" }]}>
                      {/* Tombol Detail */}
                      <Pressable
                        onPress={() => handleOpenDetail(tx)}
                        style={[styles.smallBtn, styles.btnDetail]}
                      >
                        <AppIcon name="information-outline" size={12} color="#38BDF8" />
                        <Text style={[styles.smallBtnText, { color: "#38BDF8" }]}>Detail</Text>
                      </Pressable>

                      {/* Status Pending: Tombol Setujui & Tolak */}
                      {(tx.status === "menunggu_verifikasi" || tx.status === "menunggu_konfirmasi") && (
                        <>
                          <Pressable
                            onPress={() => handleApprove(tx)}
                            style={[styles.smallBtn, styles.btnApprove]}
                          >
                            <AppIcon name="check" size={12} color="#FFFFFF" />
                            <Text style={styles.smallBtnText}>Setujui</Text>
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              setSelectedTx(tx);
                              setRejectReason("");
                              setShowRejectModal(true);
                            }}
                            style={[styles.smallBtn, styles.btnReject]}
                          >
                            <AppIcon name="close" size={12} color="#FFFFFF" />
                            <Text style={styles.smallBtnText}>Tolak</Text>
                          </Pressable>
                        </>
                      )}

                      {/* Status Berhasil: Tombol Tarik Kembali Crystal */}
                      {tx.status === "berhasil" && !isPremiumTx(tx) && (
                        <Pressable
                          onPress={() => handleOpenReverse(tx)}
                          style={[styles.smallBtn, styles.btnReverse]}
                        >
                          <AppIcon name="history" size={12} color="#FFFFFF" />
                          <Text style={styles.smallBtnText}>Tarik</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                ))}
                </ScrollView>

                {/* ─── DESKTOP PAGINATION ─── */}
                {visibleTransactions.length > 0 && (
                  <View style={styles.paginationRow}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <Text style={styles.paginationInfo}>
                        Menampilkan {visibleTransactions.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} -{" "}
                        {Math.min(currentPage * pageSize, visibleTransactions.length)} dari {visibleTransactions.length} transaksi
                        {" "}(Halaman {currentPage} dari {totalPages})
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Text style={[styles.paginationInfo, { fontSize: 11 }]}>Per hal:</Text>
                        {[5, 10, 20, 50].map((sz) => (
                          <Pressable
                            key={sz}
                            onPress={() => {
                              hapticLight();
                              setPageSize(sz);
                            }}
                            style={[
                              styles.pageSizeBtn,
                              pageSize === sz && styles.pageSizeBtnActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.pageSizeText,
                                pageSize === sz && styles.pageSizeTextActive,
                              ]}
                            >
                              {sz}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                    <View style={styles.paginationBtns}>
                      <Pressable
                        onPress={() => {
                          hapticLight();
                          setCurrentPage((p) => Math.max(1, p - 1));
                        }}
                        style={[styles.pageBtn, currentPage === 1 && styles.pageBtnDisabled]}
                        disabled={currentPage === 1}
                      >
                        <AppIcon name="chevron-left" size={16} color={currentPage === 1 ? "#334155" : "#94A3B8"} />
                        <Text style={[styles.pageBtnText, currentPage === 1 && styles.pageBtnTextDisabled]}>Prev</Text>
                      </Pressable>
                      {/* Smart ellipsis pagination: 1 2 ... 5  or  1 ... 3 ... 7 */}
                      {(() => {
                        const items: (number | "dot")[] = [];
                        if (totalPages <= 3) {
                          for (let i = 1; i <= totalPages; i++) items.push(i);
                        } else {
                          items.push(1);
                          if (currentPage > 2) items.push("dot");
                          if (currentPage !== 1 && currentPage !== totalPages) items.push(currentPage);
                          if (currentPage < totalPages - 1) items.push("dot");
                          items.push(totalPages);
                        }
                        return items.map((item, idx) =>
                          item === "dot" ? (
                            <Text key={`dot-${idx}`} style={styles.paginationDot}>…</Text>
                          ) : (
                            <Pressable
                              key={item}
                              onPress={() => { hapticLight(); setCurrentPage(item); }}
                              style={[styles.pageNumBtn, currentPage === item && styles.pageNumBtnActive]}
                            >
                              <Text style={[styles.pageNumText, currentPage === item && styles.pageNumTextActive]}>{item}</Text>
                            </Pressable>
                          )
                        );
                      })()}

                      <Pressable
                        onPress={() => {
                          hapticLight();
                          setCurrentPage((p) => Math.min(totalPages, p + 1));
                        }}
                        style={[styles.pageBtn, currentPage === totalPages && styles.pageBtnDisabled]}
                        disabled={currentPage === totalPages}
                      >
                        <Text style={[styles.pageBtnText, currentPage === totalPages && styles.pageBtnTextDisabled]}>Next</Text>
                        <AppIcon name="chevron-right" size={16} color={currentPage === totalPages ? "#334155" : "#94A3B8"} />
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            ) : (
              /* MOBILE CARDS — FIXED HEIGHT SO PAGINATION STAYS VISIBLE */
              <View style={styles.mobileTxList}>
                {/* Fixed-height scrollable card list */}
                <ScrollView
                  style={{ maxHeight: pageSize <= 5 ? 5 * 140 : 600 }}
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled
                >
                {paginatedTransactions.map((tx) => (
                  <View key={tx.id} style={styles.mobileTxCard}>
                    <View style={styles.mobileTxHeader}>
                      <View style={styles.mobileTxIdWrap}>
                        <AppIcon name="receipt" size={14} color="#38BDF8" />
                        <Text style={styles.mobileTxIdText} numberOfLines={1}>{tx.id}</Text>
                      </View>
                      <View
                        style={[
                          styles.statusBadge,
                          tx.status === "berhasil"
                            ? styles.bgSuccess
                            : tx.status === "ditolak"
                            ? styles.bgDanger
                            : tx.status === "reversed"
                            ? styles.bgReversed
                            : styles.bgWarning,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            tx.status === "berhasil"
                              ? styles.textSuccess
                              : tx.status === "ditolak"
                              ? styles.textDanger
                              : tx.status === "reversed"
                              ? styles.textReversed
                              : styles.textWarning,
                          ]}
                          numberOfLines={1}
                        >
                          {tx.status === "berhasil"
                            ? "Berhasil"
                            : tx.status === "ditolak"
                            ? "Ditolak"
                            : tx.status === "reversed"
                            ? "Ditarik"
                            : "Menunggu"}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.mobileTxBody}>
                      <View style={styles.mobileTxRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.mobileTxLabel}>PENGGUNA</Text>
                          <Text style={styles.mobileTxUserVal} numberOfLines={1}>{tx.username}</Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text style={styles.mobileTxLabel}>METODE</Text>
                          <View style={styles.mobileTxMethodBadge}>
                            <Text style={styles.mobileTxMethodText}>
                              {tx.paymentMethod.replace(/_/g, " ").toUpperCase()}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View style={[styles.mobileTxRow, styles.mobileTxDividerRow]}>
                        <View>
                          <Text style={styles.mobileTxLabel}>{isPremiumTx(tx) ? "PAKET PREMIUM" : "PAKET CRYSTAL"}</Text>
                          <Text style={[styles.mobileTxCrystalVal, isPremiumTx(tx) && { color: "#FBBF24" }]}>
                            {txPackageLabel(tx)}
                          </Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text style={styles.mobileTxLabel}>TOTAL PEMBAYARAN</Text>
                          <Text style={styles.mobileTxTotalVal}>
                            {formatRupiahShort(tx.totalPayment)}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.mobileTxActionRow}>
                      <Pressable
                        onPress={() => handleOpenDetail(tx)}
                        style={[styles.mobileActionBtn, styles.mobileBtnDetail]}
                      >
                        <AppIcon name="information-outline" size={13} color="#38BDF8" />
                        <Text style={[styles.mobileActionBtnText, { color: "#38BDF8" }]}>Detail</Text>
                      </Pressable>

                      {(tx.status === "menunggu_verifikasi" || tx.status === "menunggu_konfirmasi") && (
                        <>
                          <Pressable
                            onPress={() => handleApprove(tx)}
                            style={[styles.mobileActionBtn, styles.mobileBtnApprove]}
                          >
                            <AppIcon name="check" size={13} color="#FFFFFF" />
                            <Text style={styles.mobileActionBtnText}>Setujui</Text>
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              setSelectedTx(tx);
                              setRejectReason("");
                              setShowRejectModal(true);
                            }}
                            style={[styles.mobileActionBtn, styles.mobileBtnReject]}
                          >
                            <AppIcon name="close" size={13} color="#FFFFFF" />
                            <Text style={styles.mobileActionBtnText}>Tolak</Text>
                          </Pressable>
                        </>
                      )}

                      {tx.status === "berhasil" && !isPremiumTx(tx) && (
                        <Pressable
                          onPress={() => handleOpenReverse(tx)}
                          style={[styles.mobileActionBtn, styles.mobileBtnReverse]}
                        >
                          <AppIcon name="history" size={13} color="#FFFFFF" />
                          <Text style={styles.mobileActionBtnText}>Tarik Crystal</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                ))}
                </ScrollView>

                {/* ─── MOBILE PAGINATION ─── */}
                {visibleTransactions.length > 0 && (
                  <View style={styles.paginationRowMobile}>
                    <View>
                      <Text style={styles.paginationInfo}>
                        Hal {currentPage}/{totalPages} ({visibleTransactions.length} item)
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
                        {[5, 10, 20].map((sz) => (
                          <Pressable
                            key={sz}
                            onPress={() => {
                              hapticLight();
                              setPageSize(sz);
                            }}
                            style={[
                              styles.pageSizeBtn,
                              pageSize === sz && styles.pageSizeBtnActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.pageSizeText,
                                pageSize === sz && styles.pageSizeTextActive,
                              ]}
                            >
                              {sz}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                    <View style={styles.paginationBtns}>
                      <Pressable
                        onPress={() => {
                          hapticLight();
                          setCurrentPage((p) => Math.max(1, p - 1));
                        }}
                        style={[styles.pageBtn, currentPage === 1 && styles.pageBtnDisabled]}
                        disabled={currentPage === 1}
                      >
                        <AppIcon name="chevron-left" size={16} color={currentPage === 1 ? "#334155" : "#94A3B8"} />
                        <Text style={[styles.pageBtnText, currentPage === 1 && styles.pageBtnTextDisabled]}>Prev</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          hapticLight();
                          setCurrentPage((p) => Math.min(totalPages, p + 1));
                        }}
                        style={[styles.pageBtn, currentPage === totalPages && styles.pageBtnDisabled]}
                        disabled={currentPage === totalPages}
                      >
                        <Text style={[styles.pageBtnText, currentPage === totalPages && styles.pageBtnTextDisabled]}>Next</Text>
                        <AppIcon name="chevron-right" size={16} color={currentPage === totalPages ? "#334155" : "#94A3B8"} />
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>
          {/* Bottom Breathing Spacer */}
          <View style={{ height: isWide ? 16 : 32 }} />
        </View>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 2: LAPORAN & OMSET (SUPER CHARGED & BEAUTIFUL)
         ══════════════════════════════════════════════════════ */}
      {activeTab === "reports" && (
        <View style={styles.tabContentWrap}>
          {/* Header Action & Period Filter */}
          <View style={[styles.reportHeaderCard, !isWide && styles.reportHeaderCardMobile]}>
            <View style={{ flex: 1, minWidth: isWide ? undefined : "100%" }}>
              <Text style={styles.reportHeaderTitle}>Analitik Keuangan & Omset</Text>
              <Text style={styles.reportHeaderSubtitle}>
                Ringkasan performa finansial, konversi Crystal, dan estimasi laba bersih
              </Text>
            </View>

            {/* Time Filter Pills */}
            <View style={[styles.periodPillRow, !isWide && styles.periodPillRowMobile]}>
              {[
                { key: "today", label: "Hari Ini" },
                { key: "week", label: "7 Hari" },
                { key: "month", label: "Bulan Ini" },
                { key: "all", label: "Semua" },
              ].map((p) => (
                <Pressable
                  key={p.key}
                  onPress={() => {
                    hapticLight();
                    setReportPeriod(p.key as any);
                  }}
                  style={[
                    styles.periodPill,
                    !isWide && styles.periodPillMobile,
                    reportPeriod === p.key && styles.periodPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.periodPillText,
                      reportPeriod === p.key && styles.periodPillTextActive,
                    ]}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* ─── 4 MAIN FINANCIAL KPI BOXES ─── */}
          <View style={[styles.reportMetricGrid, !isWide && styles.reportMetricGridMobile]}>
            {/* Omset Bruto */}
            <View style={[styles.reportCard, !isWide && styles.reportCardMobile, { borderTopColor: "#10B981" }]}>
              <View style={styles.reportCardTop}>
                <View style={[styles.reportIconWrap, { backgroundColor: "rgba(16, 185, 129, 0.15)" }]}>
                  <AppIcon name="cash" size={20} color="#10B981" />
                </View>
                <View style={[styles.badgePill, { backgroundColor: "rgba(16, 185, 129, 0.15)" }]}>
                  <Text style={[styles.badgePillText, { color: "#10B981" }]}>Bruto</Text>
                </View>
              </View>
              <Text style={[styles.reportValText, !isWide && styles.reportValTextMobile]}>{formatRupiahShort(reportMetrics.grossRevenue)}</Text>
              <Text style={styles.reportLabelText}>Total Pemasukan Kotor</Text>
              <Text style={styles.reportFootnote}>
                Dari {reportMetrics.successCount} transaksi berhasil
              </Text>
            </View>

            {/* Omset Bersih (Net Revenue) */}
            <View style={[styles.reportCard, !isWide && styles.reportCardMobile, { borderTopColor: "#8C57FF" }]}>
              <View style={styles.reportCardTop}>
                <View style={[styles.reportIconWrap, { backgroundColor: "rgba(140, 87, 255, 0.15)" }]}>
                  <AppIcon name="shield-check" size={20} color="#8C57FF" />
                </View>
                <View style={[styles.badgePill, { backgroundColor: "rgba(140, 87, 255, 0.15)" }]}>
                  <Text style={[styles.badgePillText, { color: "#8C57FF" }]}>Netto</Text>
                </View>
              </View>
              <Text style={[styles.reportValText, !isWide && styles.reportValTextMobile]}>{formatRupiahShort(reportMetrics.netRevenue)}</Text>
              <Text style={styles.reportLabelText}>Estimasi Omset Bersih</Text>
              <Text style={styles.reportFootnote}>
                Potongan MDR ~1.5% (-{formatRupiahShort(reportMetrics.estGatewayFee)})
              </Text>
            </View>

            {/* Dylan Crystal Terjual */}
            <View style={[styles.reportCard, !isWide && styles.reportCardMobile, { borderTopColor: "#EC4899" }]}>
              <View style={styles.reportCardTop}>
                <View style={[styles.reportIconWrap, { backgroundColor: "rgba(236, 72, 153, 0.15)" }]}>
                  <AppIcon name="crystal-ball" size={20} color="#EC4899" />
                </View>
                <View style={[styles.badgePill, { backgroundColor: "rgba(236, 72, 153, 0.15)" }]}>
                  <Text style={[styles.badgePillText, { color: "#EC4899" }]}>Crystal</Text>
                </View>
              </View>
              <Text style={[styles.reportValText, !isWide && styles.reportValTextMobile]}>
                {(reportMetrics.totalCrystals || 0).toLocaleString("id-ID")}
              </Text>
              <Text style={styles.reportLabelText}>Dylan Crystal Diterbitkan</Text>
              <Text style={styles.reportFootnote}>
                Omset Crystal: {formatRupiahShort(reportMetrics.crystalRevenue)}
              </Text>
              <Text style={[styles.reportFootnote, { color: "#FBBF24" }]}>
                Omset Premium: {formatRupiahShort(reportMetrics.premiumRevenue)} ({reportMetrics.premiumSuccessCount} transaksi)
              </Text>
            </View>

            {/* AOV & Success Rate */}
            <View style={[styles.reportCard, !isWide && styles.reportCardMobile, { borderTopColor: "#38BDF8" }]}>
              <View style={styles.reportCardTop}>
                <View style={[styles.reportIconWrap, { backgroundColor: "rgba(56, 189, 248, 0.15)" }]}>
                  <AppIcon name="chart-bar" size={20} color="#38BDF8" />
                </View>
                <View style={[styles.badgePill, { backgroundColor: "rgba(56, 189, 248, 0.15)" }]}>
                  <Text style={[styles.badgePillText, { color: "#38BDF8" }]}>{reportMetrics.successRate}% OK</Text>
                </View>
              </View>
              <Text style={[styles.reportValText, !isWide && styles.reportValTextMobile]}>{formatRupiahShort(reportMetrics.aov)}</Text>
              <Text style={styles.reportLabelText}>Rata-rata Order (AOV)</Text>
              <Text style={styles.reportFootnote}>
                {reportMetrics.pendingCount} menunggu · {reportMetrics.rejectedCount} ditolak
              </Text>
            </View>
          </View>

          {/* ─── ROW: DAILY REVENUE CHART + PAYMENT BREAKDOWN ─── */}
          <View style={[styles.analyticsRow, !isWide && { flexDirection: "column" }]}>
            {/* Visual Bar Chart 7 Hari */}
            <View style={[styles.chartCard, !isWide && styles.chartCardMobile, { flex: 1.6 }]}>
              <View style={styles.cardBoxHeader}>
                <View>
                  <Text style={styles.cardBoxTitle}>Tren Omset 7 Hari Terakhir</Text>
                  <Text style={styles.cardBoxSubtitle}>Fluktuasi pendapatan harian sukses</Text>
                </View>
                <View style={[styles.badgePill, { backgroundColor: "rgba(16, 185, 129, 0.15)" }]}>
                  <AppIcon name="trending-up" size={13} color="#10B981" />
                  <Text style={[styles.badgePillText, { color: "#10B981" }]}>Live Trend</Text>
                </View>
              </View>

              <View style={{ gap: 10, marginTop: 4 }}>
                {reportMetrics.dailyTrend.map((d, i) => {
                  const max = Math.max(...reportMetrics.dailyTrend.map((t) => t.total), 1);
                  const pct = d.total / max;
                  const isToday = i === reportMetrics.dailyTrend.length - 1;
                  return (
                    <View key={i} style={styles.trendBarRow}>
                      <View style={{ width: 62 }}>
                        <Text style={styles.trendBarDay}>{d.label}</Text>
                        <Text style={styles.trendBarDate}>{d.dateStr}</Text>
                      </View>
                      <View style={styles.trendBarBg}>
                        <View
                          style={[
                            styles.trendBarFill,
                            {
                              width: `${Math.max(pct * 100, d.total > 0 ? 4 : 0)}%`,
                              backgroundColor: isToday ? "#10B981" : "rgba(16, 185, 129, 0.45)",
                            },
                          ]}
                        />
                      </View>
                      <View style={{ minWidth: 70, alignItems: "flex-end" }}>
                        <Text style={[styles.trendBarVal, isToday && { color: "#10B981" }]}>
                          {d.total > 0 ? formatRupiahShort(d.total) : "—"}
                        </Text>
                        <Text style={styles.trendBarCount}>{d.count} tx</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Metode Pembayaran Terpopuler */}
            <View style={[styles.chartCard, !isWide && styles.chartCardMobile, { flex: 1 }]}>
              <View style={styles.cardBoxHeader}>
                <View>
                  <Text style={styles.cardBoxTitle}>Metode Pembayaran</Text>
                  <Text style={styles.cardBoxSubtitle}>Pangsa revenue channel</Text>
                </View>
              </View>

              {reportMetrics.topGateways.length > 0 ? (
                <View style={{ gap: 14, marginTop: 4 }}>
                  {reportMetrics.topGateways.map((gw, idx) => {
                    const colors = ["#8C57FF", "#38BDF8", "#10B981", "#F59E0B", "#EC4899"];
                    const col = colors[idx % colors.length];
                    return (
                      <View key={gw.name} style={{ gap: 5 }}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: col }} />
                            <Text style={styles.pmTitle}>{gw.name.replace(/_/g, " ").toUpperCase()}</Text>
                          </View>
                          <Text style={[styles.pmPct, { color: col }]}>{gw.pct}% ({formatRupiahShort(gw.total)})</Text>
                        </View>
                        <View style={styles.progressTrack}>
                          <View style={[styles.progressFill, { width: `${gw.pct}%` as any, backgroundColor: col }]} />
                        </View>
                        <Text style={styles.pmSub}>{gw.count} transaksi berhasil</Text>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={styles.emptyCenter}>
                  <AppIcon name="chart-bar" size={32} color="#334155" />
                  <Text style={styles.emptyText}>Belum ada data pembayaran</Text>
                </View>
              )}
            </View>
          </View>

          {/* ─── ROW: TOP PACKAGES SOLD & REPORT ACTIONS ─── */}
          <View style={[styles.analyticsRow, !isWide && { flexDirection: "column" }]}>
            {/* Paket Crystal Terlaris */}
            <View style={[styles.chartCard, !isWide && styles.chartCardMobile, { flex: 1.5 }]}>
              <View style={styles.cardBoxHeader}>
                <View>
                  <Text style={styles.cardBoxTitle}>Paket Crystal Terlaris</Text>
                  <Text style={styles.cardBoxSubtitle}>Peringkat volume pembelian user</Text>
                </View>
              </View>

              {reportMetrics.topPackages.length > 0 ? (
                <View style={{ gap: 8, marginTop: 4 }}>
                  {reportMetrics.topPackages.map((pkg, i) => (
                    <View key={pkg.name} style={styles.pkgStatRow}>
                      <View style={styles.pkgRankBadge}>
                        <Text style={styles.pkgRankText}>#{i + 1}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.pkgStatName}>{pkg.name}</Text>
                        <Text style={styles.pkgStatSub}>
                          {pkg.count} pesanan · {pkg.crystals.toLocaleString("id-ID")} Crystal
                        </Text>
                      </View>
                      <Text style={styles.pkgStatRev}>{formatRupiahShort(pkg.totalRev)}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyCenter}>
                  <AppIcon name="package-variant" size={32} color="#334155" />
                  <Text style={styles.emptyText}>Belum ada paket terjual pada periode ini</Text>
                </View>
              )}
            </View>

            {/* Quick Actions & Ekspor */}
            <View style={[styles.chartCard, !isWide && styles.chartCardMobile, { flex: 1 }]}>
              <Text style={styles.cardBoxTitle}>Aksi Laporan & Rekonsiliasi</Text>
              <Text style={styles.cardBoxSubtitle}>Unduh rekap atau bagikan ke tim manajemen</Text>

              <View style={{ gap: 10, marginTop: 6 }}>
                <Pressable
                  onPress={handleExportCSV}
                  style={({ pressed }) => [
                    styles.reportActionBtn,
                    !isWide && styles.reportActionBtnMobile,
                    pressed && styles.reportActionBtnPressed,
                  ]}
                >
                  <View style={[styles.reportActionIcon, { backgroundColor: "rgba(16, 185, 129, 0.15)" }]}>
                    <AppIcon name="file-download-outline" size={18} color="#10B981" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reportActionTitle}>Unduh Rekap CSV</Text>
                    <Text style={styles.reportActionSub}>Format spreadsheet detail</Text>
                  </View>
                  <AppIcon name="chevron-right" size={14} color="#94A3B8" />
                </Pressable>

                <Pressable
                  onPress={handleCopySummary}
                  style={({ pressed }) => [
                    styles.reportActionBtn,
                    !isWide && styles.reportActionBtnMobile,
                    pressed && styles.reportActionBtnPressed,
                  ]}
                >
                  <View style={[styles.reportActionIcon, { backgroundColor: "rgba(140, 87, 255, 0.15)" }]}>
                    <AppIcon name="content-copy" size={18} color="#8C57FF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reportActionTitle}>
                      {copySuccess ? "Tersalin ke Clipboard!" : "Salin Ringkasan Teks"}
                    </Text>
                    <Text style={styles.reportActionSub}>Format WhatsApp & Telegram</Text>
                  </View>
                  <AppIcon name="chevron-right" size={14} color="#94A3B8" />
                </Pressable>

                <View style={[styles.auditReconBox, !isWide && styles.auditReconBoxMobile]}>
                  <View style={styles.auditReconHeader}>
                    <View style={styles.auditReconIconWrap}>
                      <AppIcon name="shield-account" size={17} color="#38BDF8" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.auditReconTitle}>Status Audit Finansial</Text>
                      <Text style={styles.auditReconBadge}>Terlindungi & Permanen</Text>
                    </View>
                  </View>
                  <Text style={styles.auditReconText}>
                    Semua transaksi tercatat permanen di audit log. Penarikan saldo memerlukan konfirmasi admin super.
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* Bottom Breathing Spacer */}
          <View style={{ height: isWide ? 16 : 32 }} />
        </View>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 3: PAKET CRYSTAL CRUD
         ══════════════════════════════════════════════════════ */}
      {activeTab === "premium" && <PremiumPanel />}

      {activeTab === "packages" && (
        <View style={[styles.cardBox, !isWide && styles.cardBoxMobile]}>
          <View style={[styles.cardBoxHeader, !isWide && styles.cardBoxHeaderMobile]}>
            <View style={!isWide ? { flex: 1, minWidth: 160 } : undefined}>
              <Text style={styles.cardBoxTitle}>Katalog Paket Dylan Crystal</Text>
              <Text style={styles.cardBoxSubtitle}>
                Daftar harga dan tier paket Dylan Crystal yang dapat dibeli oleh pengguna
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setEditingPkg({
                  id: `pkg_${Date.now()}`,
                  name: "Paket Baru",
                  amount: 2000,
                  amountFormatted: "2.000",
                  price: 2000,
                  priceFormatted: "Rp2.000",
                });
                setShowPkgModal(true);
              }}
              style={[styles.addBtn, !isWide && styles.addBtnMobile]}
            >
              <AppIcon name="plus" size={16} color="#FFFFFF" />
              <Text style={styles.addBtnText}>Tambah Paket</Text>
            </Pressable>
          </View>

          <View style={styles.packageGrid}>
            {packages.map((pkg) => (
              <View key={pkg.id} style={[styles.packageCard, !isWide && styles.packageCardMobile]}>
                <View style={styles.packageCardTop}>
                  <View style={styles.packageCrystalIcon}>
                    <Image
                      source={require("@/assets/images/dylan-crystal.png")}
                      style={{ width: 28, height: 28 }}
                      contentFit="contain"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.packageName}>{pkg.name}</Text>
                    <Text style={styles.packageAmount}>{pkg.amountFormatted} Crystal</Text>
                  </View>
                </View>
                <View style={styles.packagePriceRow}>
                  <Text style={styles.packagePrice}>{pkg.priceFormatted}</Text>
                  <View style={styles.packageActions}>
                    <Pressable
                      onPress={() => {
                        setEditingPkg({ ...pkg });
                        setShowPkgModal(true);
                      }}
                      style={[styles.editBtn, !isWide && styles.editBtnMobile]}
                    >
                      <AppIcon name="pencil" size={13} color="#FFFFFF" />
                      <Text style={styles.editBtnText}>Edit</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleDeletePackage(pkg)}
                      style={[styles.deletePkgBtn, !isWide && styles.deletePkgBtnMobile]}
                    >
                      <AppIcon name="trash-can-outline" size={13} color="#EF4444" />
                      <Text style={styles.deletePkgBtnText}>Hapus</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ))}
          </View>
          {/* Bottom Breathing Spacer */}
          <View style={{ height: isWide ? 16 : 32 }} />
        </View>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 4: KONFIGURASI GATEWAY PEMBAYARAN
         ══════════════════════════════════════════════════════ */}
      {activeTab === "gateways" && gatewayConfig && (
        <View style={[styles.cardBox, !isWide && styles.cardBoxMobile]}>
          <View>
            <Text style={styles.cardBoxTitle}>Konfigurasi Akun & Metode Pembayaran</Text>
            <Text style={styles.cardBoxSubtitle}>
              Pengaturan ini langsung tersinkronisasi ke aplikasi tanpa mengharuskan pengguna
              membangun ulang (rebuild) file APK.
            </Text>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>Nomor WhatsApp Admin (Verifikasi):</Text>
            <TextInput
              value={gatewayConfig.adminWhatsapp}
              onChangeText={(t) => setGatewayConfig({ ...gatewayConfig, adminWhatsapp: t })}
              placeholder="Contoh: 628xxxxxxxxxx"
              placeholderTextColor="#64748B"
              style={styles.fieldInput}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>URL Gambar Kode QRIS Resmi:</Text>
            <TextInput
              value={gatewayConfig.qrisUrl}
              onChangeText={(t) => setGatewayConfig({ ...gatewayConfig, qrisUrl: t })}
              placeholder="https://.../qris-resmi.png"
              placeholderTextColor="#64748B"
              style={styles.fieldInput}
            />
            {gatewayConfig.qrisUrl?.startsWith("http") ? (
              <View style={styles.qrisPreviewBox}>
                <Text style={styles.qrisPreviewLabel}>Preview QRIS:</Text>
                <Image
                  source={{ uri: gatewayConfig.qrisUrl }}
                  style={styles.qrisPreviewImage}
                  contentFit="contain"
                />
              </View>
            ) : null}
          </View>

          <View style={styles.formDivider} />

          <Text style={styles.subSectionTitle}>Nomor & Nama Tujuan E-Wallet:</Text>

          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>Nomor ShopeePay:</Text>
            <TextInput
              value={gatewayConfig.shopeepayNumber}
              onChangeText={(t) => setGatewayConfig({ ...gatewayConfig, shopeepayNumber: t })}
              placeholder="Nomor akun ShopeePay"
              placeholderTextColor="#64748B"
              style={styles.fieldInput}
            />
            <TextInput
              value={gatewayConfig.shopeepayName}
              onChangeText={(t) => setGatewayConfig({ ...gatewayConfig, shopeepayName: t })}
              placeholder="Nama pemilik ShopeePay"
              placeholderTextColor="#64748B"
              style={[styles.fieldInput, { marginTop: 6 }]}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>Nomor GoPay:</Text>
            <TextInput
              value={gatewayConfig.gopayNumber}
              onChangeText={(t) => setGatewayConfig({ ...gatewayConfig, gopayNumber: t })}
              placeholder="Nomor akun GoPay"
              placeholderTextColor="#64748B"
              style={styles.fieldInput}
            />
            <TextInput
              value={gatewayConfig.gopayName}
              onChangeText={(t) => setGatewayConfig({ ...gatewayConfig, gopayName: t })}
              placeholder="Nama pemilik GoPay"
              placeholderTextColor="#64748B"
              style={[styles.fieldInput, { marginTop: 6 }]}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>Nomor DANA:</Text>
            <TextInput
              value={gatewayConfig.danaNumber}
              onChangeText={(t) => setGatewayConfig({ ...gatewayConfig, danaNumber: t })}
              placeholder="Nomor akun DANA"
              placeholderTextColor="#64748B"
              style={styles.fieldInput}
            />
            <TextInput
              value={gatewayConfig.danaName}
              onChangeText={(t) => setGatewayConfig({ ...gatewayConfig, danaName: t })}
              placeholder="Nama pemilik DANA"
              placeholderTextColor="#64748B"
              style={[styles.fieldInput, { marginTop: 6 }]}
            />
          </View>

          <Pressable
            disabled={gatewaySaving}
            onPress={handleSaveGateways}
            style={[styles.saveBtn, !isWide && styles.saveBtnMobile, gatewaySaving && { opacity: 0.6 }]}
          >
            <AppIcon name="content-save-outline" size={18} color="#FFFFFF" />
            <Text style={styles.saveBtnText}>
              {gatewaySaving ? "Menyimpan..." : "Simpan Konfigurasi Gateway"}
            </Text>
          </Pressable>
          {/* Bottom Breathing Spacer */}
          <View style={{ height: isWide ? 16 : 32 }} />
        </View>
      )}

      {/* ─── MODAL TOLAK TRANSAKSI ─── */}
      <Modal visible={showRejectModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, !isWide && styles.modalCardMobile]}>
            <Text style={styles.modalTitle}>Tolak Transaksi {selectedTx?.id}</Text>
            <Text style={styles.modalSub}>
              Masukkan alasan penolakan secara jelas. Status akan diperbarui dan saldo Crystal
              TIDAK akan ditambahkan.
            </Text>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="Contoh: Bukti transfer buram / nominal tidak sesuai"
              placeholderTextColor="#64748B"
              style={[styles.fieldInput, { height: 80, textAlignVertical: "top" }]}
              multiline
            />
            <View style={[styles.modalActionRow, !isWide && styles.modalActionRowMobile]}>
              <Pressable
                onPress={() => setShowRejectModal(false)}
                style={[styles.modalCancelBtn, !isWide && styles.modalBtnMobile]}
              >
                <Text style={styles.modalCancelText}>Batal</Text>
              </Pressable>
              <Pressable onPress={handleConfirmReject} style={[styles.modalRejectBtn, !isWide && styles.modalBtnMobile]}>
                <Text style={styles.modalRejectText}>Tolak Transaksi</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ─── MODAL EDIT PAKET CRYSTAL ─── */}
      <Modal visible={showPkgModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, !isWide && styles.modalCardMobile]}>
            <Text style={styles.modalTitle}>Kelola Paket Crystal</Text>
            {editingPkg && (
              <>
                <View style={styles.formGroup}>
                  <Text style={styles.fieldLabel}>Nama Paket:</Text>
                  <TextInput
                    value={editingPkg.name}
                    onChangeText={(t) => setEditingPkg({ ...editingPkg, name: t })}
                    style={styles.fieldInput}
                  />
                </View>
                <View style={styles.formGroup}>
                  <Text style={styles.fieldLabel}>Jumlah Crystal:</Text>
                  <TextInput
                    value={String(editingPkg.amount)}
                    keyboardType="numeric"
                    onChangeText={(t) => {
                      const num = parseInt(t, 10) || 0;
                      setEditingPkg({
                        ...editingPkg,
                        amount: num,
                        amountFormatted: formatCrystalAmount(num),
                      });
                    }}
                    style={styles.fieldInput}
                  />
                </View>
                <View style={styles.formGroup}>
                  <Text style={styles.fieldLabel}>Harga (Rp):</Text>
                  <TextInput
                    value={String(editingPkg.price)}
                    keyboardType="numeric"
                    onChangeText={(t) => {
                      const num = parseInt(t, 10) || 0;
                      setEditingPkg({
                        ...editingPkg,
                        price: num,
                        priceFormatted: formatRupiah(num),
                      });
                    }}
                    style={styles.fieldInput}
                  />
                </View>
              </>
            )}
            <View style={[styles.modalActionRow, !isWide && styles.modalActionRowMobile]}>
              {editingPkg && packages.some((p) => p.id === editingPkg.id) && (
                <Pressable
                  onPress={() => handleDeletePackage(editingPkg)}
                  style={[styles.modalDeleteBtn, !isWide && styles.modalBtnMobile]}
                >
                  <AppIcon name="trash-can-outline" size={14} color="#EF4444" />
                  <Text style={styles.modalDeleteText}>Hapus Paket</Text>
                </Pressable>
              )}
              {isWide && <View style={{ flex: 1 }} />}
              <Pressable
                onPress={() => setShowPkgModal(false)}
                style={[styles.modalCancelBtn, !isWide && styles.modalBtnMobile]}
              >
                <Text style={styles.modalCancelText}>Batal</Text>
              </Pressable>
              <Pressable onPress={handleSavePackage} style={[styles.modalSaveBtn, !isWide && styles.modalBtnMobile]}>
                <Text style={styles.modalSaveText}>Simpan Paket</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ─── MODAL DETAIL TRANSAKSI ─── */}
      <Modal visible={showDetailModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, !isWide && styles.modalCardMobile]}>
            <Text style={styles.modalTitle}>Detail Transaksi</Text>
            {selectedTx && (
              <View style={styles.detailGrid}>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>ID Transaksi:</Text>
                  <Text style={styles.detailItemValBold}>{selectedTx.id}</Text>
                </View>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Pengguna:</Text>
                  <Text style={styles.detailItemVal}>
                    {selectedTx.username} ({selectedTx.userId})
                  </Text>
                </View>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>{isPremiumTx(selectedTx) ? "Paket Premium:" : "Jumlah Crystal:"}</Text>
                  <Text style={[styles.detailItemValBold, { color: isPremiumTx(selectedTx) ? "#FBBF24" : "#8C57FF" }]}>
                    {txPackageLabel(selectedTx)}
                  </Text>
                </View>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Metode Pembayaran:</Text>
                  <Text style={styles.detailItemVal}>
                    {selectedTx.paymentMethod.replace(/_/g, " ").toUpperCase()}
                  </Text>
                </View>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Total Bayar:</Text>
                  <Text style={styles.detailItemValHighlight}>
                    Rp{selectedTx.totalPayment.toLocaleString("id-ID")}
                  </Text>
                </View>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Status:</Text>
                  <View
                    style={[
                      styles.statusBadge,
                      selectedTx.status === "berhasil"
                        ? styles.bgSuccess
                        : selectedTx.status === "ditolak"
                        ? styles.bgDanger
                        : selectedTx.status === "reversed"
                        ? styles.bgReversed
                        : styles.bgWarning,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        selectedTx.status === "berhasil"
                          ? styles.textSuccess
                          : selectedTx.status === "ditolak"
                          ? styles.textDanger
                          : selectedTx.status === "reversed"
                          ? styles.textReversed
                          : styles.textWarning,
                      ]}
                    >
                      {selectedTx.status === "berhasil"
                        ? "Berhasil (Disetujui)"
                        : selectedTx.status === "ditolak"
                        ? "Ditolak"
                        : selectedTx.status === "reversed"
                        ? "Ditarik (Reversed)"
                        : "Menunggu Verifikasi"}
                    </Text>
                  </View>
                </View>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Crystal Diberikan:</Text>
                  <Text
                    style={[
                      styles.detailItemVal,
                      { color: selectedTx.crystalsGranted ? "#10B981" : "#F59E0B" },
                    ]}
                  >
                    {selectedTx.crystalsGranted ? "Ya (Saldo Masuk)" : "Tidak (Belum Masuk)"}
                  </Text>
                </View>
                {selectedTx.statusNote ? (
                  <View style={{ gap: 4, marginTop: 4 }}>
                    <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Catatan / Alasan:</Text>
                    <Text style={styles.detailNoteText}>{selectedTx.statusNote}</Text>
                  </View>
                ) : null}
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Dibuat Pada:</Text>
                  <Text style={styles.detailItemValMuted}>
                    {new Date(selectedTx.createdAt).toLocaleString("id-ID")}
                  </Text>
                </View>
                {selectedTx.verifiedAt && (
                  <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                    <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Diverifikasi Pada:</Text>
                    <Text style={styles.detailItemValMuted}>
                      {new Date(selectedTx.verifiedAt).toLocaleString("id-ID")}
                    </Text>
                  </View>
                )}
              </View>
            )}
            <View style={[styles.modalActionRow, !isWide && styles.modalActionRowMobile]}>
              <Pressable
                onPress={() => setShowDetailModal(false)}
                style={[styles.modalCloseBtn, !isWide && styles.modalBtnMobile]}
              >
                <Text style={styles.modalCloseBtnText}>Tutup</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ─── MODAL TARIK KEMBALI CRYSTAL (REVERSAL) ─── */}
      <Modal visible={showReverseModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, !isWide && styles.modalCardMobile]}>
            <Text style={[styles.modalTitle, { color: "#F97316" }]}>
              Konfirmasi Tarik Kembali Dylan Crystal
            </Text>
            <Text style={styles.modalSub}>
              Aksi koreksi ini akan mengurangi saldo Crystal pengguna sesuai jumlah transaksi ini secara atomik. Riwayat transaksi tidak akan dihapus.
            </Text>

            {selectedTx && (
              <View style={styles.detailGrid}>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>ID Transaksi:</Text>
                  <Text style={styles.detailItemValBold}>{selectedTx.id}</Text>
                </View>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Pengguna:</Text>
                  <Text style={styles.detailItemVal}>
                    {selectedTx.username} ({selectedTx.userId})
                  </Text>
                </View>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Crystal yang Ditarik:</Text>
                  <Text style={[styles.detailItemValBold, { color: "#F97316" }]}>
                    -{selectedTx.crystalAmount.toLocaleString("id-ID")} Dylan Crystal
                  </Text>
                </View>
                <View style={[styles.detailItemRow, !isWide && styles.detailItemRowMobile]}>
                  <Text style={[styles.detailItemLabel, !isWide && styles.detailItemLabelMobile]}>Saldo Pengguna Saat Ini:</Text>
                  <Text style={[styles.detailItemValBold, { color: "#38BDF8" }]}>
                    {userBalForReverse !== null
                      ? `${userBalForReverse.toLocaleString("id-ID")} Crystal`
                      : "Memeriksa saldo..."}
                  </Text>
                </View>
              </View>
            )}

            {userBalForReverse !== null &&
              selectedTx &&
              userBalForReverse < selectedTx.crystalAmount && (
                <View style={styles.reversalWarningBox}>
                  <AppIcon name="alert-circle" size={18} color="#EF4444" />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.reversalWarningTitle}>
                      Saldo Pengguna Tidak Mencukupi!
                    </Text>
                    <Text style={styles.reversalWarningText}>
                      Saldo saat ini ({userBalForReverse.toLocaleString("id-ID")} Crystal) lebih kecil daripada nominal transaksi ({selectedTx.crystalAmount.toLocaleString("id-ID")} Crystal). Penarikan dicegah agar saldo tidak menjadi negatif.
                    </Text>
                  </View>
                </View>
              )}

            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Alasan Penarikan Kembali (Wajib Diisi):</Text>
              <TextInput
                value={reverseReason}
                onChangeText={setReverseReason}
                placeholder="Contoh: Pembayaran di-chargeback / koreksi transaksi keliru oleh admin"
                placeholderTextColor="#64748B"
                style={[styles.fieldInput, { height: 75, textAlignVertical: "top" }]}
                multiline
              />
            </View>

            <View style={[styles.modalActionRow, !isWide && styles.modalActionRowMobile]}>
              <Pressable
                onPress={() => setShowReverseModal(false)}
                style={[styles.modalCancelBtn, !isWide && styles.modalBtnMobile]}
              >
                <Text style={styles.modalCancelText}>Batal</Text>
              </Pressable>
              <Pressable
                disabled={
                  reverseLoading ||
                  !reverseReason.trim() ||
                  (userBalForReverse !== null &&
                    selectedTx !== null &&
                    userBalForReverse < selectedTx.crystalAmount)
                }
                onPress={handleConfirmReverse}
                style={[
                  styles.modalReverseBtn,
                  !isWide && styles.modalBtnMobile,
                  (reverseLoading ||
                    !reverseReason.trim() ||
                    (userBalForReverse !== null &&
                      selectedTx !== null &&
                      userBalForReverse < selectedTx.crystalAmount)) && {
                    opacity: 0.5,
                  },
                ]}
              >
                {reverseLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalReverseText}>Konfirmasi Tarik Kembali</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </AdminLayout>
  );
}

// ─── STYLES ─────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  // ── KPI Top Strip
  kpiStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0D1117",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
    borderRadius: 14,
    padding: 16,
    gap: 16,
    marginBottom: 16,
  },
  kpiStripMobile: {
    flexWrap: "wrap",
    gap: 12,
  },
  kpiStripItem: {
    flex: 1,
    minWidth: 140,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  kpiStripIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiStripLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 10.5,
    color: "#64748B",
  },
  kpiStripVal: {
    fontFamily: "Nunito-Black",
    fontSize: 15,
    color: "#FFFFFF",
    marginTop: 2,
  },
  kpiStripDivider: {
    width: 1,
    height: 32,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
  },

  // ── Tabs
  tabNavRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  tabNavBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
  },
  tabNavBtnActive: {
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderColor: "rgba(255, 255, 255, 0.32)",
    shadowOpacity: 0,
    elevation: 0,
  },
  tabNavBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#94A3B8",
  },
  tabNavBtnTextActive: {
    color: "#FFFFFF",
    fontFamily: "Nunito-Black",
  },
  tabBadge: {
    backgroundColor: "#EF4444",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  tabBadgeText: {
    fontFamily: "Nunito-Black",
    fontSize: 9,
    color: "#FFFFFF",
  },

  tabContentWrap: {
    gap: 16,
  },

  // ── Filter Bar
  filterBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  searchInputWrap: {
    flex: 1,
    minWidth: 260,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#0D1117",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  searchInput: {
    flex: 1,
    fontFamily: "Nunito-Regular",
    fontSize: 13,
    color: "#FFFFFF",
  },
  filterChipRow: {
    flexDirection: "row",
    gap: 6,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  filterChipActive: {
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderColor: "rgba(255, 255, 255, 0.30)",
    shadowOpacity: 0,
    elevation: 0,
  },
  filterChipText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#94A3B8",
  },
  filterChipTextActive: {
    color: "#FFFFFF",
  },

  // ── Card Box
  cardBox: {
    backgroundColor: "#0D1117",
    borderRadius: 14,
    padding: 20,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
    gap: 14,
  },
  cardBoxHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardBoxTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 15,
    color: "#FFFFFF",
  },
  cardBoxSubtitle: {
    fontFamily: "Nunito-Regular",
    fontSize: 11.5,
    color: "#64748B",
    marginTop: 2,
  },
  exportBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.3)",
  },
  exportBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#10B981",
  },

  // ── Table
  tableWrap: {
    gap: 2,
  },
  thRow: {
    flexDirection: "row",
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255, 255, 255, 0.02)",
    borderRadius: 6,
  },
  th: {
    fontFamily: "Nunito-Bold",
    fontSize: 10.5,
    color: "#64748B",
  },
  trRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.04)",
  },
  td: {
    fontFamily: "Nunito-Regular",
    fontSize: 12,
    color: "#CBD5E1",
  },
  tdBold: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#FFFFFF",
  },
  statusBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusBadgeText: {
    fontFamily: "Nunito-Bold",
    fontSize: 10,
  },
  bgSuccess: { backgroundColor: "rgba(16, 185, 129, 0.15)" },
  textSuccess: { color: "#10B981" },
  bgWarning: { backgroundColor: "rgba(245, 158, 11, 0.15)" },
  textWarning: { color: "#F59E0B" },
  bgDanger: { backgroundColor: "rgba(239, 68, 68, 0.15)" },
  textDanger: { color: "#EF4444" },
  bgReversed: { backgroundColor: "rgba(249, 115, 22, 0.15)" },
  textReversed: { color: "#F97316" },

  actionBtnGroup: {
    flexDirection: "row",
    gap: 6,
  },
  smallBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 5,
  },
  btnDetail: {
    backgroundColor: "rgba(56, 189, 248, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.25)",
  },
  btnApprove: {
    backgroundColor: "#10B981",
  },
  btnReject: {
    backgroundColor: "#EF4444",
  },
  btnReverse: {
    backgroundColor: "#F97316",
  },
  smallBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 10.5,
    color: "#FFFFFF",
  },

  // ── Reports Header Card
  reportHeaderCard: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#0D1117",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
    gap: 12,
  },
  reportHeaderTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 15,
    color: "#FFFFFF",
  },
  reportHeaderSubtitle: {
    fontFamily: "Nunito-Regular",
    fontSize: 11.5,
    color: "#64748B",
    marginTop: 2,
  },
  periodPillRow: {
    flexDirection: "row",
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: 8,
    padding: 3,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  periodPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 6,
  },
  periodPillActive: {
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.32)",
    shadowOpacity: 0,
    elevation: 0,
  },
  periodPillText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#94A3B8",
  },
  periodPillTextActive: {
    color: "#FFFFFF",
  },

  // ── Report Metrics Grid
  reportMetricGrid: {
    flexDirection: "row",
    gap: 14,
  },
  reportCard: {
    flex: 1,
    minWidth: 160,
    backgroundColor: "#0D1117",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
    borderTopWidth: 3,
    gap: 6,
  },
  reportCardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  reportIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  reportValText: {
    fontFamily: "Nunito-Black",
    fontSize: 20,
    color: "#FFFFFF",
    letterSpacing: -0.5,
  },
  reportLabelText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#64748B",
  },
  reportFootnote: {
    fontFamily: "Nunito-Regular",
    fontSize: 10,
    color: "#94A3B8",
    marginTop: 2,
  },
  badgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  badgePillText: {
    fontFamily: "Nunito-Black",
    fontSize: 9.5,
  },

  // ── Analytics Row
  analyticsRow: {
    flexDirection: "row",
    gap: 14,
  },
  chartCard: {
    backgroundColor: "#0D1117",
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
    gap: 14,
  },
  chartCardMobile: {
    padding: 13,
    borderRadius: 12,
    gap: 12,
  },

  // ── Daily Trend Bar
  trendBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  trendBarDay: {
    fontFamily: "Nunito-Black",
    fontSize: 11,
    color: "#FFFFFF",
  },
  trendBarDate: {
    fontFamily: "Nunito-Regular",
    fontSize: 9.5,
    color: "#64748B",
  },
  trendBarBg: {
    flex: 1,
    height: 18,
    borderRadius: 4,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    overflow: "hidden",
  },
  trendBarFill: {
    height: "100%",
    borderRadius: 4,
  },
  trendBarVal: {
    fontFamily: "Nunito-Black",
    fontSize: 11,
    color: "#FFFFFF",
  },
  trendBarCount: {
    fontFamily: "Nunito-Regular",
    fontSize: 9.5,
    color: "#64748B",
  },

  // ── Payment method stats
  pmTitle: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#CBD5E1",
  },
  pmPct: {
    fontFamily: "Nunito-Black",
    fontSize: 10.5,
  },
  pmSub: {
    fontFamily: "Nunito-Regular",
    fontSize: 9.5,
    color: "#64748B",
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 3,
  },

  // ── Packages ranking
  packageGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  packageCard: {
    flex: 1,
    minWidth: 220,
    backgroundColor: "rgba(255, 255, 255, 0.02)",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    gap: 12,
  },
  packageCardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  packageCrystalIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "rgba(140, 87, 255, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  packageName: {
    fontFamily: "Nunito-Black",
    fontSize: 13,
    color: "#FFFFFF",
  },
  packageAmount: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#38BDF8",
    marginTop: 2,
  },
  packagePriceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.04)",
  },
  packagePrice: {
    fontFamily: "Nunito-Black",
    fontSize: 14,
    color: "#FFFFFF",
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.20)",
  },
  editBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#FFFFFF",
  },
  packageActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  deletePkgBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.35)",
  },
  deletePkgBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#EF4444",
  },
  modalDeleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.4)",
  },
  modalDeleteText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#EF4444",
  },

  // ── Package Stat Rows in Reports
  pkgStatRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 6,
  },
  pkgRankBadge: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  pkgRankText: {
    fontFamily: "Nunito-Black",
    fontSize: 10.5,
    color: "#CBD5E1",
  },
  pkgStatName: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#FFFFFF",
  },
  pkgStatSub: {
    fontFamily: "Nunito-Regular",
    fontSize: 10,
    color: "#64748B",
    marginTop: 1,
  },
  pkgStatRev: {
    fontFamily: "Nunito-Black",
    fontSize: 12,
    color: "#10B981",
  },

  // ── Report Action Buttons
  reportActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  reportActionBtnPressed: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderColor: "rgba(255, 255, 255, 0.20)",
    transform: [{ scale: 0.99 }],
  },
  reportActionIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  reportActionTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 13,
    color: "#FFFFFF",
  },
  reportActionSub: {
    fontFamily: "Nunito-Regular",
    fontSize: 10.5,
    color: "#94A3B8",
    marginTop: 2,
  },
  auditReconBox: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: "rgba(56, 189, 248, 0.07)",
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.22)",
    gap: 8,
    marginTop: 6,
    marginBottom: 6,
  },
  auditReconBoxMobile: {
    padding: 12,
    gap: 7,
    marginTop: 4,
    marginBottom: 8,
  },
  auditReconHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  auditReconIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: "rgba(56, 189, 248, 0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  auditReconTitle: {
    fontFamily: "Nunito-Bold",
    fontSize: 12.5,
    color: "#38BDF8",
  },
  auditReconBadge: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 9.5,
    color: "#7DD3FC",
  },
  auditReconText: {
    fontFamily: "Nunito-Regular",
    fontSize: 11,
    color: "#94A3B8",
    lineHeight: 16,
  },

  // ── Forms & Gateways
  formGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#CBD5E1",
  },
  fieldInput: {
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: "Nunito-Regular",
    fontSize: 13,
    color: "#FFFFFF",
  },
  formDivider: {
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    marginVertical: 6,
  },
  subSectionTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 13.5,
    color: "#E2E8F0",
  },
  qrisPreviewBox: {
    marginTop: 8,
    padding: 10,
    backgroundColor: "rgba(255, 255, 255, 0.02)",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.25)",
    alignItems: "center",
    gap: 8,
  },
  qrisPreviewLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#38BDF8",
  },
  qrisPreviewImage: {
    width: 180,
    height: 180,
    borderRadius: 6,
    backgroundColor: "#FFFFFF",
  },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.30)",
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 8,
    shadowOpacity: 0,
    elevation: 0,
  },
  saveBtnText: {
    fontFamily: "Nunito-Black",
    fontSize: 13,
    color: "#FFFFFF",
    letterSpacing: 0.3,
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.25)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    shadowOpacity: 0,
    elevation: 0,
  },
  addBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#FFFFFF",
  },

  // ── Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.8)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 460,
    backgroundColor: "#0D1117",
    borderRadius: 14,
    padding: 20,
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
  },
  modalTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 15,
    color: "#FFFFFF",
  },
  modalSub: {
    fontFamily: "Nunito-Regular",
    fontSize: 11.5,
    color: "#94A3B8",
    lineHeight: 16,
  },
  modalActionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 8,
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
  },
  modalCancelText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#94A3B8",
  },
  modalRejectBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "#EF4444",
  },
  modalRejectText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#FFFFFF",
  },
  modalSaveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.30)",
    shadowOpacity: 0,
    elevation: 0,
  },
  modalSaveText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#FFFFFF",
    letterSpacing: 0.3,
  },
  detailGrid: {
    gap: 10,
    backgroundColor: "rgba(255, 255, 255, 0.02)",
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  detailItemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  detailItemLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#94A3B8",
  },
  detailItemVal: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#E2E8F0",
  },
  detailItemValBold: {
    fontFamily: "Nunito-Black",
    fontSize: 12,
    color: "#FFFFFF",
  },
  detailItemValHighlight: {
    fontFamily: "Nunito-Black",
    fontSize: 13,
    color: "#38BDF8",
  },
  detailItemValMuted: {
    fontFamily: "Nunito-Regular",
    fontSize: 11,
    color: "#94A3B8",
  },
  detailNoteText: {
    fontFamily: "Nunito-Regular",
    fontSize: 11.5,
    color: "#CBD5E1",
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    padding: 8,
    borderRadius: 6,
    borderLeftWidth: 3,
    borderLeftColor: "#8C57FF",
  },
  modalCloseBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "#8C57FF",
  },
  modalCloseBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#FFFFFF",
  },
  modalReverseBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "#F97316",
  },
  modalReverseText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#FFFFFF",
  },
  reversalWarningBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 10,
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.25)",
  },
  reversalWarningTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 11.5,
    color: "#EF4444",
  },
  reversalWarningText: {
    fontFamily: "Nunito-Regular",
    fontSize: 11,
    color: "#FCA5A5",
    lineHeight: 15,
  },

  // ── Empties
  emptyWrap: {
    padding: 30,
    alignItems: "center",
    gap: 10,
  },
  emptyText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12.5,
    color: "#475569",
  },
  emptyCenter: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 24,
    gap: 10,
  },
  // ── Mobile Specific Overrides & Touch Friendly Adjustments (Active strictly when !isWide)
  kpiStripItemMobile: {
    flexBasis: "47%",
    minWidth: 130,
    gap: 8,
  },
  kpiStripTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  tabNavRowMobile: {
    paddingRight: 16,
    gap: 8,
  },
  tabNavBtnMobile: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tabNavGridMobile: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
    width: "100%",
  },
  tabNavBtnGridMobile: {
    width: "48.7%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
    minHeight: 44,
  },
  tabNavBtnGridMobileActive: {
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderColor: "rgba(255, 255, 255, 0.32)",
  },
  tabNavBtnGridMobileText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#94A3B8",
  },
  tabNavBtnGridMobileTextActive: {
    color: "#FFFFFF",
    fontFamily: "Nunito-Black",
  },
  filterBarMobile: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: 10,
  },
  searchInputWrapMobile: {
    minWidth: "100%",
  },
  filterChipScroll: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 2,
  },
  filterChipGridMobile: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    width: "100%",
  },
  filterChipGridBtn: {
    width: "48.7%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
    minHeight: 40,
  },
  filterChipGridBtnLast: {
    width: "100%",
  },
  filterChipGridBtnActive: {
    backgroundColor: "rgba(56, 189, 248, 0.16)",
    borderColor: "#38BDF8",
  },
  filterChipGridBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#94A3B8",
  },
  filterChipGridBtnTextActive: {
    color: "#FFFFFF",
    fontFamily: "Nunito-Black",
  },
  cardBoxMobile: {
    padding: 12,
    borderRadius: 12,
    gap: 10,
  },
  cardBoxHeaderMobile: {
    flexWrap: "wrap",
    gap: 8,
    alignItems: "flex-start",
  },
  reportHeaderCardMobile: {
    padding: 12,
    gap: 10,
  },
  periodPillRowMobile: {
    width: "100%",
  },
  periodPillMobile: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  reportMetricGridMobile: {
    flexDirection: "column",
    gap: 12,
    width: "100%",
  },
  reportCardMobile: {
    width: "100%",
    minWidth: "100%",
    flexBasis: "100%",
    padding: 16,
    borderRadius: 12,
    gap: 8,
  },
  reportValTextMobile: {
    fontSize: 20,
    letterSpacing: -0.3,
  },
  packageCardMobile: {
    minWidth: "100%",
    padding: 14,
  },
  editBtnMobile: {
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  deletePkgBtnMobile: {
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  addBtnMobile: {
    minHeight: 34,
  },
  saveBtnMobile: {
    minHeight: 46,
  },
  reportActionBtnMobile: {
    minHeight: 46,
  },
  modalCardMobile: {
    padding: 14,
    borderRadius: 12,
    maxHeight: "88%",
    gap: 10,
  },
  modalActionRowMobile: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  modalBtnMobile: {
    flex: 1,
    minHeight: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  detailItemRowMobile: {
    alignItems: "flex-start",
    gap: 8,
  },
  detailItemLabelMobile: {
    minWidth: 95,
  },
  mobileTxList: {
    gap: 10,
  },
  mobileTxCard: {
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    padding: 14,
    gap: 12,
    marginBottom: 8,
  },
  mobileTxHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  mobileTxIdWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  mobileTxIdText: {
    fontFamily: "Nunito-Black",
    fontSize: 12.5,
    color: "#FFFFFF",
    flex: 1,
  },
  mobileTxBody: {
    backgroundColor: "transparent",
    borderRadius: 0,
    paddingVertical: 8,
    paddingHorizontal: 0,
    gap: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.05)",
  },
  mobileTxRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  mobileTxDividerRow: {
    marginTop: 2,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.04)",
  },
  mobileTxLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 10,
    color: "#64748B",
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  mobileTxUserVal: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#E2E8F0",
  },
  mobileTxMethodBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 2,
  },
  mobileTxMethodText: {
    fontFamily: "Nunito-Bold",
    fontSize: 10,
    color: "#94A3B8",
  },
  mobileTxCrystalVal: {
    fontFamily: "Nunito-Black",
    fontSize: 12.5,
    color: "#C084FC",
    marginTop: 2,
  },
  mobileTxTotalVal: {
    fontFamily: "Nunito-Black",
    fontSize: 13,
    color: "#38BDF8",
    marginTop: 2,
  },
  mobileTxActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  mobileActionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 7,
    minHeight: 38,
  },
  mobileActionBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#FFFFFF",
  },
  mobileBtnDetail: {
    backgroundColor: "rgba(56, 189, 248, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.25)",
  },
  mobileBtnApprove: {
    backgroundColor: "#10B981",
    flex: 1.2,
  },
  mobileBtnReject: {
    backgroundColor: "#EF4444",
  },
  mobileBtnReverse: {
    backgroundColor: "#F97316",
    flex: 1.2,
  },

  // ─── Pagination Styles ───
  paginationRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 16,
    paddingBottom: 4,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.06)",
    marginTop: 8,
  },
  paginationRowMobile: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 14,
    paddingBottom: 4,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.06)",
    marginTop: 6,
  },
  paginationInfo: {
    fontFamily: "Nunito-Regular",
    fontSize: 12,
    color: "#94A3B8",
  },
  paginationBtns: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  pageBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  pageBtnDisabled: {
    opacity: 0.4,
    backgroundColor: "rgba(255, 255, 255, 0.02)",
    borderColor: "rgba(255, 255, 255, 0.04)",
  },
  pageBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#E2E8F0",
  },
  pageBtnTextDisabled: {
    color: "#64748B",
  },
  pageNumBtn: {
    minWidth: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    paddingHorizontal: 6,
  },
  pageNumBtnActive: {
    backgroundColor: "#38BDF8",
  },
  pageNumText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#94A3B8",
  },
  pageNumTextActive: {
    color: "#0F172A",
    fontFamily: "Nunito-Black",
  },
  pageSizeBtn: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  pageSizeBtnActive: {
    backgroundColor: "rgba(56, 189, 248, 0.20)",
    borderColor: "#38BDF8",
  },
  pageSizeText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#94A3B8",
  },
  pageSizeTextActive: {
    color: "#38BDF8",
  },
  paginationDot: {
    fontFamily: "Nunito-Bold",
    fontSize: 13,
    color: "#475569",
    paddingHorizontal: 4,
    alignSelf: "center",
  },
});