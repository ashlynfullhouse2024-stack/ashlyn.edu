import React, { useEffect, useMemo, useState } from 'react';
import { 
  X, 
  FileText, 
  Trash2, 
  Download, 
  Search, 
  FileSpreadsheet, 
  ExternalLink, 
  Check, 
  Copy, 
  ChevronDown, 
  ChevronUp, 
  Sparkles, 
  Send, 
  Clock, 
  Link as LinkIcon,
  Eye,
  Key,
  AlertTriangle,
  RefreshCw,
  UserPlus,
  CheckCircle2
} from 'lucide-react';
import { CompletedOrder, OrderStatus, Product, StoreSettings } from '../types';
import { 
  formatRupiah, 
  cleanWaPhone, 
  generateAccessFulfillmentMessage, 
  generatePendingReminderMessage, 
  isOrderPendingOver24Hours,
  getOrderAgeText,
  DEFAULT_STORE_SETTINGS,
  getPkkmLicenseSummary,
  orderHasPkkmProduct,
  calculateBundlingDiscount,
  isPkkmItem
} from '../data/initialProducts';
import { fetchOrdersFromGoogleSheets } from '../lib/googleSheets';
import codeGsV2 from '../../docs/Code.gs?raw';

const STATUSES: OrderStatus[] = ['Menunggu Konfirmasi', 'Lunas', 'Diproses', 'Dikirim', 'Selesai', 'Dibatalkan'];
const PAYMENT_METHODS = ['QRIS', 'BCA', 'Mandiri', 'Dana/E-Wallet'];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  orders: CompletedOrder[];
  onChangeStatus: (orderId: string, status: OrderStatus) => void;
  onDelete: (orderId: string) => void;
  onOpenInvoice: (order: CompletedOrder) => void;
  products?: Product[];
  settings?: StoreSettings;
  onUpdateOrder?: (order: CompletedOrder) => void;
  onCreateOrder?: (order: CompletedOrder) => void;
  onMergeSheetOrders?: (orders: CompletedOrder[]) => { added: number; updated: number };
}

export const OrdersModal: React.FC<Props> = ({ 
  isOpen, 
  onClose, 
  orders, 
  onChangeStatus, 
  onDelete, 
  onOpenInvoice,
  products = [],
  settings = DEFAULT_STORE_SETTINGS,
  onUpdateOrder,
  onCreateOrder,
  onMergeSheetOrders
}) => {
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Semua' | OrderStatus>('Semua');
  const [showSheetsGuide, setShowSheetsGuide] = useState(false);
  const [showPkkmPool, setShowPkkmPool] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [previewOrder, setPreviewOrder] = useState<CompletedOrder | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedCodeGs, setCopiedCodeGs] = useState(false);
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);
  const [sheetSyncInfo, setSheetSyncInfo] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
    needsScriptUpdate?: boolean;
  } | null>(null);
  const [lastLunasAction, setLastLunasAction] = useState<{
    order: CompletedOrder;
    waUrl: string;
    message: string;
  } | null>(null);

  // Manual order entry state
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualPayment, setManualPayment] = useState('QRIS');
  const [manualSelectedIds, setManualSelectedIds] = useState<number[]>([]);
  const [manualCustomTotal, setManualCustomTotal] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const [sheetsUrl, setSheetsUrl] = useState(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('ashlyn_google_sheets_url')) || '';
  });
  const [sheetsToken, setSheetsToken] = useState(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('ashlyn_google_sheets_token')) || '';
  });
  const [savedSheetsConfig, setSavedSheetsConfig] = useState(false);

  const pkkmSummary = useMemo(() => getPkkmLicenseSummary(orders), [orders]);

  const manualSelectedProducts = useMemo(
    () => products.filter((p) => manualSelectedIds.includes(p.id)),
    [products, manualSelectedIds]
  );

  const manualDiscount = useMemo(
    () => calculateBundlingDiscount(manualSelectedProducts.map((p) => ({ ...p, qty: 1 }))),
    [manualSelectedProducts]
  );

  const handleSyncFromSheets = async (silent = false) => {
    if (isSyncingSheets) return;
    setIsSyncingSheets(true);
    try {
      const res = await fetchOrdersFromGoogleSheets(products);
      if (res.ok) {
        const merged = onMergeSheetOrders ? onMergeSheetOrders(res.orders) : { added: 0, updated: 0 };
        if (!silent || merged.added > 0 || merged.updated > 0) {
          setSheetSyncInfo({
            type: 'success',
            message:
              merged.added > 0 || merged.updated > 0
                ? `Sinkronisasi berhasil: ${merged.added} pesanan baru ditarik, ${merged.updated} status diperbarui dari Google Sheets.`
                : `Data sudah sinkron (${res.orders.length} pesanan terbaca di Google Sheets).`
          });
        } else {
          setSheetSyncInfo(null);
        }
      } else {
        setSheetSyncInfo({
          type: res.needsScriptUpdate ? 'warning' : 'error',
          message: res.message,
          needsScriptUpdate: res.needsScriptUpdate
        });
      }
    } finally {
      setIsSyncingSheets(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void handleSyncFromSheets(true);
    } else {
      setLastLunasAction(null);
      setManualError(null);
    }
  }, [isOpen]);

  // Map product names / IDs to access links
  const productAccessMap = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => {
      if (p.accessLink) {
        map.set(p.name.trim().toLowerCase(), p.accessLink);
        map.set(String(p.id), p.accessLink);
      }
    });
    return map;
  }, [products]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return orders.filter((o) =>
      (statusFilter === 'Semua' || o.status === statusFilter) &&
      (!t || o.orderId.toLowerCase().includes(t) || o.customer.name.toLowerCase().includes(t) || o.customer.phone.includes(t))
    );
  }, [orders, q, statusFilter]);

  const revenue = orders
    .filter((o) => !o.isQuestionOnly && o.status !== 'Dibatalkan')
    .reduce((s, o) => s + o.totalAmount, 0);

  if (!isOpen) return null;

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['ID', 'Tanggal', 'Nama', 'WhatsApp', 'Email', 'Jenis', 'Status', 'Item', 'Link Akses', 'Total']];
    orders.forEach((o) => {
      const links = o.items
        .map((i) => {
          const l = i.accessLink || productAccessMap.get(i.name.trim().toLowerCase()) || '';
          return l ? `${i.name}: ${l}` : '';
        })
        .filter(Boolean)
        .join('; ');

      const licText = o.assignedLicense
        ? ` [PKKM Login: ${o.assignedLicense.username} / ${o.assignedLicense.password}]`
        : '';

      rows.push([
        o.orderId, o.date, o.customer.name, o.customer.phone, o.customer.email || '-',
        o.isQuestionOnly ? 'Pertanyaan' : 'Pesanan', o.status,
        o.items.map((i) => `${i.name} x${i.qty}`).join('; '),
        (links || '-') + licText,
        String(o.totalAmount)
      ]);
    });
    const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `pesanan-ashlyn-edu-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // Ensure a PKKM order gets a unique 1-buyer-1-license account locked when confirmed/fulfilled
  const ensureLicenseForOrder = (order: CompletedOrder, nextStatus?: OrderStatus): CompletedOrder => {
    const targetStatus = nextStatus || order.status;
    if (!orderHasPkkmProduct(order) || targetStatus === 'Dibatalkan') {
      const plainUpdated = nextStatus ? { ...order, status: nextStatus } : order;
      if (nextStatus) {
        if (onUpdateOrder) onUpdateOrder(plainUpdated);
        else onChangeStatus(order.orderId, nextStatus);
      }
      return plainUpdated;
    }
    if (order.assignedLicense) {
      const updated = nextStatus ? { ...order, status: nextStatus } : order;
      if (nextStatus) {
        if (onUpdateOrder) onUpdateOrder(updated);
        else onChangeStatus(order.orderId, nextStatus);
      }
      return updated;
    }
    if (pkkmSummary.nextAvailable) {
      const updated: CompletedOrder = {
        ...order,
        status: nextStatus || (order.status === 'Menunggu Konfirmasi' ? 'Lunas' : order.status),
        assignedLicense: {
          username: pkkmSummary.nextAvailable.username,
          password: pkkmSummary.nextAvailable.password,
          licenseCode: `PKKM-${String(pkkmSummary.nextAvailable.no).padStart(2, '0')}`,
          productName: 'PKKM Bikin Stres???'
        }
      };
      if (onUpdateOrder) {
        onUpdateOrder(updated);
      } else if (nextStatus) {
        onChangeStatus(order.orderId, nextStatus);
      }
      return updated;
    }
    const fallbackUpdated = nextStatus ? { ...order, status: nextStatus } : order;
    if (nextStatus) {
      if (onUpdateOrder) onUpdateOrder(fallbackUpdated);
      else onChangeStatus(order.orderId, nextStatus);
    }
    return fallbackUpdated;
  };

  const confirmLunasAndPrepareWa = (order: CompletedOrder, autoOpenWa: boolean) => {
    const updated = ensureLicenseForOrder(order, 'Lunas');
    const fallbackLic =
      orderHasPkkmProduct(updated) && !updated.assignedLicense ? pkkmSummary.nextAvailable : null;
    const msg = generateAccessFulfillmentMessage(updated, products, settings, fallbackLic);
    const customerPhone = cleanWaPhone(updated.customer.phone);
    const waUrl = `https://wa.me/${customerPhone}?text=${encodeURIComponent(msg)}`;
    setLastLunasAction({ order: updated, waUrl, message: msg });
    if (autoOpenWa) {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
    return { updated, waUrl, msg };
  };

  const markAsLunasAndSendWa = (order: CompletedOrder) => {
    confirmLunasAndPrepareWa(order, true);
  };

  const copyAccessMessage = (order: CompletedOrder) => {
    const prepared = ensureLicenseForOrder(order);
    const msg = generateAccessFulfillmentMessage(prepared, products, settings, pkkmSummary.nextAvailable);
    navigator.clipboard.writeText(msg);
    setCopiedId(order.orderId);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const handleCopyCodeGs = () => {
    navigator.clipboard.writeText(codeGsV2);
    setCopiedCodeGs(true);
    setTimeout(() => setCopiedCodeGs(false), 3000);
  };

  const handleToggleManualProduct = (pid: number) => {
    setManualSelectedIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const handleSubmitManualOrder = (markLunasNow: boolean) => {
    const cleanName = manualName.trim();
    const cleanPhone = manualPhone.trim();
    if (!cleanName) {
      setManualError('Nama pembeli wajib diisi.');
      return;
    }
    if (!cleanPhone || cleanPhone.replace(/[^0-9]/g, '').length < 8) {
      setManualError('Nomor WhatsApp pembeli wajib diisi (minimal 8 digit).');
      return;
    }
    if (manualSelectedProducts.length === 0) {
      setManualError('Pilih minimal 1 produk yang dibeli.');
      return;
    }

    const d = new Date();
    const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const existingIds = new Set(orders.map((o) => o.orderId));
    let newOrderId = '';
    do {
      newOrderId = `ASH-${stamp}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    } while (existingIds.has(newOrderId));

    const hasPkkm = manualSelectedProducts.some((p) => isPkkmItem(p));
    const assignedLicense =
      hasPkkm && pkkmSummary.nextAvailable
        ? {
            username: pkkmSummary.nextAvailable.username,
            password: pkkmSummary.nextAvailable.password,
            licenseCode: `PKKM-${String(pkkmSummary.nextAvailable.no).padStart(2, '0')}`,
            productName: 'PKKM Bikin Stres???'
          }
        : undefined;

    const customNum = Number(manualCustomTotal.replace(/[^0-9]/g, ''));
    const finalTotal = manualCustomTotal.trim() !== '' && !Number.isNaN(customNum)
      ? customNum
      : manualDiscount.total;

    const newOrder: CompletedOrder = {
      orderId: newOrderId,
      date: new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }),
      createdAt: Date.now(),
      customer: {
        name: cleanName,
        phone: cleanPhone,
        email: manualEmail.trim() || undefined,
        paymentMethod: manualPayment
      },
      items: manualSelectedProducts.map((p) => ({ ...p, qty: 1 })),
      subtotalAmount: manualDiscount.subtotal,
      discountAmount: manualCustomTotal.trim() !== '' ? 0 : manualDiscount.discountAmount,
      discountLabel: manualCustomTotal.trim() !== '' ? undefined : manualDiscount.discountLabel,
      totalAmount: finalTotal,
      status: markLunasNow ? 'Lunas' : 'Menunggu Konfirmasi',
      isQuestionOnly: false,
      assignedLicense
    };

    if (onCreateOrder) {
      onCreateOrder(newOrder);
    }

    if (markLunasNow) {
      const msg = generateAccessFulfillmentMessage(newOrder, products, settings, assignedLicense || null);
      const waUrl = `https://wa.me/${cleanWaPhone(newOrder.customer.phone)}?text=${encodeURIComponent(msg)}`;
      setLastLunasAction({ order: newOrder, waUrl, message: msg });
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }

    setManualName('');
    setManualPhone('');
    setManualEmail('');
    setManualSelectedIds([]);
    setManualCustomTotal('');
    setManualError(null);
    setShowManualForm(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/40 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative z-10 bg-white w-full max-w-3xl max-h-[92vh] rounded-3xl border-2 border-[#E9899F]/30 shadow-2xl flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-4 border-b border-[#E9899F]/20 flex items-start justify-between gap-2 bg-[#FAF2E6]/60">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-brand text-lg font-bold text-[#D9574F]">Riwayat Pesanan & Akses Digital</h3>
              <span className="text-[10px] font-bold bg-[#E9899F]/30 text-[#D9574F] px-2 py-0.5 rounded-full">
                Auto-Link Siap
              </span>
            </div>
            <p className="text-[11px] text-stone-600 mt-0.5">
              {orders.length} pesanan • Total Omzet {formatRupiah(revenue)} • Kirim link akses instan saat pembayaran terkonfirmasi
            </p>
          </div>
          <button onClick={onClose} className="cursor-pointer p-1.5 rounded-full hover:bg-stone-100" aria-label="Tutup">
            <X className="w-4 h-4 text-stone-500" />
          </button>
        </div>

        {/* Toolbar Pencarian & Filter */}
        <div className="p-3 flex flex-wrap gap-2 text-xs border-b border-stone-100 bg-white">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-stone-400" />
            <input 
              value={q} 
              onChange={(e) => setQ(e.target.value)} 
              placeholder="Cari ID, nama pemesan, atau nomor WA..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 outline-none focus:border-[#E9899F]" 
            />
          </div>
          <select 
            value={statusFilter} 
            onChange={(e) => setStatusFilter(e.target.value as 'Semua' | OrderStatus)}
            className="px-2.5 py-2 rounded-xl border border-stone-200 bg-white font-medium cursor-pointer"
          >
            <option>Semua</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <button
            type="button"
            onClick={() => {
              setShowManualForm(!showManualForm);
              setManualError(null);
            }}
            className={`cursor-pointer px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 transition ${
              showManualForm
                ? 'bg-[#D9574F] text-white'
                : 'bg-[#D9574F]/10 text-[#D9574F] border border-[#D9574F]/40 hover:bg-[#D9574F]/20'
            }`}
            title="Catat pesanan dari WhatsApp/Sheets secara manual lalu langsung tandai Lunas"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>+ Catat Pesanan</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSyncFromSheets(false)}
            disabled={isSyncingSheets}
            className="cursor-pointer px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300 font-bold flex items-center gap-1.5 disabled:opacity-60 transition"
            title="Tarik pesanan terbaru dari Google Sheets ke Admin"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingSheets ? 'animate-spin' : ''}`} />
            <span>{isSyncingSheets ? 'Menyinkronkan...' : 'Sinkronkan Sheets'}</span>
          </button>
          <button 
            onClick={exportCsv} 
            disabled={orders.length === 0}
            className="cursor-pointer px-3 py-2 rounded-xl bg-[#8FA477] hover:bg-[#7e9267] text-white font-bold flex items-center gap-1.5 disabled:opacity-40 transition"
            title="Download CSV lengkap dengan Link Akses untuk dibuka di Google Sheets atau Excel"
          >
            <Download className="w-3.5 h-3.5" /> CSV + Link
          </button>
          <button
            type="button"
            onClick={() => setShowPkkmPool(!showPkkmPool)}
            className={`cursor-pointer px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 transition ${
              pkkmSummary.isExhausted
                ? 'bg-red-600 text-white animate-pulse'
                : showPkkmPool
                ? 'bg-[#D9574F] text-white'
                : 'bg-[#FAF2E6] text-[#D9574F] border border-[#E9899F]/50 hover:bg-[#F8EBD8]'
            }`}
            title="Lihat Daftar 10 Akun Lisensi Pembeli Aplikasi PKKM"
          >
            <Key className="w-3.5 h-3.5" />
            <span>Lisensi PKKM ({pkkmSummary.remainingCount}/{pkkmSummary.total})</span>
            {showPkkmPool ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() => setShowSheetsGuide(!showSheetsGuide)}
            className={`cursor-pointer px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 transition ${
              showSheetsGuide ? 'bg-[#0F9D58] text-white' : 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100'
            }`}
            title="Panduan & Pengaturan Google Sheets"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Google Sheets</span>
            {showSheetsGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {/* Status Banner Sinkronisasi Google Sheets */}
        {sheetSyncInfo && (
          <div
            className={`px-4 py-2.5 border-b text-xs flex items-start justify-between gap-3 flex-wrap ${
              sheetSyncInfo.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : sheetSyncInfo.type === 'warning'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex-1 min-w-[220px] space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                {sheetSyncInfo.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>{sheetSyncInfo.message}</span>
              </div>
              {sheetSyncInfo.needsScriptUpdate && (
                <div className="text-[11px] text-amber-900 flex items-center gap-2 flex-wrap pt-0.5">
                  <span>
                    Sementara menunggu update Apps Script, gunakan tombol <strong>"+ Catat Pesanan"</strong> di atas untuk langsung mencatat pembeli & menandai <strong>Lunas</strong>.
                  </span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {sheetSyncInfo.needsScriptUpdate && (
                <button
                  type="button"
                  onClick={handleCopyCodeGs}
                  className="cursor-pointer px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] flex items-center gap-1"
                >
                  {copiedCodeGs ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCodeGs ? 'Kode Code.gs Tersalin!' : 'Salin Kode Code.gs V2'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSheetSyncInfo(null)}
                className="cursor-pointer p-1 rounded-lg hover:bg-black/5"
                aria-label="Tutup info sinkronisasi"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Panel + Catat Pesanan Manual */}
        {showManualForm && (
          <div className="bg-[#FAF2E6] border-b-2 border-[#E9899F]/40 p-3.5 sm:p-4 text-xs space-y-3 max-h-80 overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="font-brand font-bold text-[#D9574F] text-sm flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4" />
                  <span>Catat Pesanan Pembeli Baru (Manual / Dari WA & Sheets)</span>
                </h4>
                <p className="text-[11px] text-stone-600">
                  Isi data pembeli lalu klik <strong>Simpan &amp; Tandai LUNAS</strong> agar status Lunas, link akses, dan sinkronisasi Sheets langsung berjalan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualForm(false)}
                className="cursor-pointer p-1 rounded-full hover:bg-stone-200/60"
              >
                <X className="w-4 h-4 text-stone-500" />
              </button>
            </div>

            {manualError && (
              <div className="bg-red-50 border border-red-300 text-red-800 px-3 py-2 rounded-xl font-semibold text-[11px]">
                ⚠️ {manualError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Nama Pembeli *"
                className="bg-white border border-stone-200 rounded-xl px-3 py-2 outline-none focus:border-[#D9574F]"
              />
              <input
                type="tel"
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                placeholder="No. WhatsApp (08...) *"
                className="bg-white border border-stone-200 rounded-xl px-3 py-2 outline-none focus:border-[#D9574F]"
              />
              <input
                type="email"
                value={manualEmail}
                onChange={(e) => setManualEmail(e.target.value)}
                placeholder="Email (opsional)"
                className="bg-white border border-stone-200 rounded-xl px-3 py-2 outline-none focus:border-[#D9574F]"
              />
              <select
                value={manualPayment}
                onChange={(e) => setManualPayment(e.target.value)}
                className="bg-white border border-stone-200 rounded-xl px-3 py-2 font-semibold outline-none cursor-pointer"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-stone-700">
                Pilih Produk yang Dibeli ({manualSelectedIds.length} dipilih):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 max-h-32 overflow-y-auto p-2 bg-white rounded-xl border border-stone-200 custom-scrollbar">
                {products.map((p) => {
                  const checked = manualSelectedIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`flex items-center justify-between gap-2 p-1.5 rounded-lg border cursor-pointer text-[11px] transition ${
                        checked ? 'bg-[#FAF2E6] border-[#D9574F] font-bold text-[#D9574F]' : 'border-stone-100 hover:bg-stone-50 text-stone-700'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleManualProduct(p.id)}
                          className="accent-[#D9574F]"
                        />
                        <span className="truncate">{p.name}</span>
                      </span>
                      <span className="shrink-0 text-[10px] text-stone-500">
                        {p.price === 0 ? 'Gratis' : formatRupiah(p.price)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] text-stone-600">
                  Total Otomatis:{' '}
                  <strong className="text-[#D9574F] text-sm">{formatRupiah(manualDiscount.total)}</strong>
                  {manualDiscount.discountAmount > 0 && (
                    <span className="ml-1 text-[10px] text-emerald-700 font-bold">
                      (Hemat {formatRupiah(manualDiscount.discountAmount)})
                    </span>
                  )}
                </span>
                <input
                  type="number"
                  value={manualCustomTotal}
                  onChange={(e) => setManualCustomTotal(e.target.value)}
                  placeholder="Atau isi nominal manual"
                  className="w-40 bg-white border border-stone-200 rounded-lg px-2.5 py-1 text-[11px] outline-none focus:border-[#D9574F]"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSubmitManualOrder(false)}
                  className="cursor-pointer px-3 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 font-bold text-stone-700"
                >
                  Simpan Pending
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmitManualOrder(true)}
                  className="cursor-pointer px-3.5 py-2 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5 fill-white text-[#25D366]" />
                  <span>✅ Simpan &amp; Tandai LUNAS + Kirim WA</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Warning Banner when PKKM License Stock is Exhausted or Low */}
        {pkkmSummary.isExhausted ? (
          <div className="bg-red-50 border-b-2 border-red-300 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-red-800">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <div>
                <strong className="font-bold">PERINGATAN STOK HABIS (0/{pkkmSummary.total}):</strong> Seluruh 10 Akun Lisensi Aplikasi PKKM telah terpakai! Produk PKKM otomatis ditandai <em>Stok Habis</em> di katalog.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPkkmPool(true)}
              className="cursor-pointer px-2.5 py-1 rounded-lg bg-red-600 text-white font-bold text-[11px] shrink-0"
            >
              Cek Daftar Akun
            </button>
          </div>
        ) : pkkmSummary.remainingCount <= 3 ? (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Stok Lisensi PKKM Menipis:</strong> Tersisa <strong>{pkkmSummary.remainingCount}</strong> dari {pkkmSummary.total} akun lisensi pembeli baru.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPkkmPool(!showPkkmPool)}
              className="cursor-pointer text-[11px] font-bold text-amber-800 underline"
            >
              {showPkkmPool ? 'Tutup' : 'Lihat Akun'}
            </button>
          </div>
        ) : null}

        {/* Panel Daftar 10 Akun Lisensi PKKM */}
        {showPkkmPool && (
          <div className="bg-[#FAF2E6] border-b border-[#E9899F]/30 p-3 sm:p-4 text-xs space-y-2.5 max-h-60 overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h4 className="font-bold text-[#D9574F] flex items-center gap-1.5 text-sm">
                  <Key className="w-4 h-4" />
                  <span>📋 Daftar 10 Akun Lisensi Pembeli Baru (PKKM Bikin Stres???)</span>
                </h4>
                <p className="text-[11px] text-stone-600">
                  Sistem otomatis membagikan 1 Username & Password unik untuk setiap 1 pembeli saat pembayaran PKKM dikonfirmasi.
                </p>
              </div>
              <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${
                pkkmSummary.isExhausted ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'
              }`}>
                Tersedia: {pkkmSummary.remainingCount} / {pkkmSummary.total} Akun
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {pkkmSummary.accountsWithStatus.map((acc) => (
                <div
                  key={acc.no}
                  className={`p-2 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${
                    acc.isUsed
                      ? 'bg-stone-100 border-stone-300 text-stone-500'
                      : 'bg-white border-emerald-200 text-stone-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-mono font-bold truncate">
                      {acc.no}. {acc.username}
                    </div>
                    <div className="font-mono text-[10px] text-stone-500">
                      Pass: <span className="font-semibold text-stone-700">{acc.password}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {acc.isUsed && acc.usedBy ? (
                      <span className="inline-block bg-stone-200 text-stone-700 px-2 py-0.5 rounded-md text-[10px] font-bold">
                        Terpakai ({acc.usedBy.customerName})
                      </span>
                    ) : (
                      <span className="inline-block bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md text-[10px] font-bold">
                        ✓ Tersedia
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Panel Panduan & Koneksi Google Sheets */}
        {showSheetsGuide && (
          <div className="bg-emerald-50/80 border-b border-emerald-200 p-3 sm:p-4 text-xs space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-bold text-emerald-900 flex items-center gap-1.5 text-sm">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                  <span>Koneksi Google Sheets & Pengiriman Akses</span>
                </h4>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Setiap pesanan otomatis tercatat di Google Sheets lengkap dengan nomor WhatsApp dan tautan produk.
                </p>
              </div>
              <a
                href="https://sheets.new"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 bg-white text-emerald-800 border border-emerald-300 rounded-lg font-bold text-[11px] flex items-center gap-1 shadow-2xs hover:bg-emerald-100 shrink-0"
              >
                <span>Buka Google Sheets</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <div className="bg-white p-3 rounded-2xl border border-emerald-200 space-y-1.5 shadow-2xs">
                <span className="font-bold text-emerald-800 text-xs block">
                  1. Download CSV Instan
                </span>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  Klik tombol <strong>CSV + Link</strong> di atas, lalu import ke Google Sheets Anda. Kolom link akses produk otomatis terisi sesuai dengan apa yang dibeli pelanggan.
                </p>
              </div>

              <div className="bg-white p-3 rounded-2xl border border-emerald-200 space-y-2 shadow-2xs">
                <span className="font-bold text-emerald-800 text-xs block">
                  2. Webhook Otomatis (Apps Script)
                </span>
                <input
                  type="url"
                  value={sheetsUrl}
                  onChange={(e) => setSheetsUrl(e.target.value)}
                  placeholder="URL Web App Google Sheets (/exec)"
                  className="w-full bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 text-[11px] outline-none focus:border-emerald-600 font-mono"
                />
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.setItem('ashlyn_google_sheets_url', sheetsUrl.trim());
                      localStorage.setItem('ashlyn_google_sheets_token', sheetsToken.trim());
                      setSavedSheetsConfig(true);
                      setTimeout(() => setSavedSheetsConfig(false), 2000);
                    }}
                    className="cursor-pointer px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold text-[11px]"
                  >
                    {savedSheetsConfig ? '✓ Tersimpan!' : 'Simpan URL Webhook'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyCodeGs}
                    className="cursor-pointer px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[11px] flex items-center gap-1"
                    title="Salin isi docs/Code.gs V2 untuk ditempel ke Google Apps Script"
                  >
                    {copiedCodeGs ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCodeGs ? 'Code.gs V2 Tersalin!' : 'Salin Code.gs V2'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* List of Orders */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 custom-scrollbar bg-stone-50/50">
          {/* Banner Konfirmasi Instan saat Admin Tandai Lunas */}
          {lastLunasAction && (
            <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-3.5 text-xs text-emerald-950 space-y-2 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-emerald-900">
                      ✅ Pesanan #{lastLunasAction.order.orderId} ({lastLunasAction.order.customer.name}) Berhasil Ditandai LUNAS!
                    </div>
                    <p className="text-[11px] text-emerald-800">
                      Status sudah diperbarui di Admin dan dikirim ke Google Sheets. Jika jendela WhatsApp belum terbuka otomatis, klik tombol hijau di bawah ini:
                    </p>
                    {lastLunasAction.order.assignedLicense && (
                      <div className="bg-white border border-emerald-300 rounded-xl px-2.5 py-1.5 text-[11px] font-mono">
                        🔐 Akun PKKM Terkunci: <strong>{lastLunasAction.order.assignedLicense.username}</strong> / <strong>{lastLunasAction.order.assignedLicense.password}</strong>
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLastLunasAction(null)}
                  className="cursor-pointer p-1 rounded-full hover:bg-emerald-100 text-emerald-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap pl-7">
                <a
                  href={lastLunasAction.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white font-bold flex items-center gap-1.5 shadow-2xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Buka WhatsApp Pelanggan</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(lastLunasAction.message);
                    setCopiedId(lastLunasAction.order.orderId);
                    setTimeout(() => setCopiedId(null), 2500);
                  }}
                  className="cursor-pointer px-3 py-1.5 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 font-bold flex items-center gap-1.5"
                >
                  {copiedId === lastLunasAction.order.orderId ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Pesan Lunas Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Pesan Lunas</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {shown.length === 0 && (
            <div className="text-center py-12 space-y-2">
              <p className="text-sm font-bold text-stone-600">Belum ada pesanan yang cocok.</p>
              <p className="text-xs text-stone-400">
                Klik <strong>Sinkronkan Sheets</strong> untuk menarik pesanan dari Google Sheets atau gunakan <strong>+ Catat Pesanan</strong>.
              </p>
            </div>
          )}

          {shown.map((o) => {
            const hasPkkm = orderHasPkkmProduct(o);
            const pendingMsg = generatePendingReminderMessage(o, settings);
            const customerPhone = cleanWaPhone(o.customer.phone);
            const isPendingOver24h = isOrderPendingOver24Hours(o);
            const ageText = getOrderAgeText(o);

            return (
              <div 
                key={o.orderId} 
                className={`bg-white border rounded-2xl p-3.5 sm:p-4 text-xs space-y-3 shadow-2xs transition hover:border-[#E9899F]/50 ${
                  isPendingOver24h ? 'border-amber-300 ring-1 ring-amber-200' : 'border-stone-200'
                }`}
              >
                {/* Header row */}
                <div className="flex justify-between items-start gap-2 flex-wrap">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-brand font-bold text-stone-900 text-sm">#{o.orderId}</span>
                      {o.isQuestionOnly && (
                        <span className="text-[10px] bg-sky-100 text-sky-800 font-bold px-2 py-0.5 rounded-full">
                          💬 Pertanyaan
                        </span>
                      )}
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        o.status === 'Lunas' || o.status === 'Selesai' ? 'bg-emerald-100 text-emerald-800' :
                        o.status === 'Diproses' || o.status === 'Dikirim' ? 'bg-blue-100 text-blue-800' :
                        o.status === 'Dibatalkan' ? 'bg-red-100 text-red-800' :
                        'bg-amber-100 text-amber-800'
                      }`}>
                        {o.status === 'Lunas' ? '✅ Lunas' : o.status}
                      </span>
                      {isPendingOver24h && (
                        <span className="text-[10px] bg-amber-500 text-white font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-2xs animate-pulse">
                          <Clock className="w-3 h-3" />
                          <span>Perlu Follow-up ({ageText})</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-stone-500 flex items-center gap-1.5 flex-wrap">
                      <span>{o.date}</span>
                      <span>•</span>
                      <strong className="text-stone-700">{o.customer.name}</strong>
                      <span>•</span>
                      <span className="font-mono">{o.customer.phone}</span>
                      {o.customer.email && (
                        <>
                          <span>•</span>
                          <span className="text-stone-600">{o.customer.email}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-brand font-bold text-[#D9574F] text-base">
                      {formatRupiah(o.totalAmount)}
                    </div>
                    <div className="text-[10px] text-stone-400">
                      {o.customer.paymentMethod}
                    </div>
                  </div>
                </div>

                {/* Items & Access Links */}
                <div className="bg-[#FAF2E6]/60 p-2.5 rounded-xl border border-[#E9899F]/20 space-y-2">
                  <div className="text-[11px] font-semibold text-stone-700">
                    Item Dipesan:
                  </div>
                  <div className="space-y-1">
                    {o.items.map((i, idx) => {
                      const link = i.accessLink || productAccessMap.get(i.name.trim().toLowerCase());
                      return (
                        <div key={idx} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-stone-800 font-medium">
                            • {i.name} <strong className="text-stone-500">×{i.qty}</strong>
                          </span>
                          {link ? (
                            <a
                              href={link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-lg border border-emerald-200 flex items-center gap-1 font-semibold shrink-0"
                              title="Buka link materi / aplikasi produk ini"
                            >
                              <LinkIcon className="w-3 h-3 text-emerald-600" />
                              <span>Link Akses</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ) : (
                            <span className="text-[10px] text-stone-400 italic">
                              Link via chat
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* PKKM License Info Box inside Order Card */}
                  {hasPkkm && (
                    <div className={`p-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 flex-wrap ${
                      o.assignedLicense
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : pkkmSummary.isExhausted
                        ? 'bg-red-50 border-red-300 text-red-800'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}>
                      {o.assignedLicense ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Key className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span>
                            <strong>Akun Lisensi PKKM ({o.assignedLicense.licenseCode}):</strong> Username <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono font-bold">{o.assignedLicense.username}</code> • Pass <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono font-bold">{o.assignedLicense.password}</code>
                          </span>
                        </div>
                      ) : pkkmSummary.isExhausted ? (
                        <div className="flex items-center gap-1.5 font-bold">
                          <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                          <span>Stok 10 Akun Lisensi PKKM Habis! Tidak ada akun tersisa untuk pesanan ini.</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Key className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span>
                            Siap dialokasikan saat Lunas: <strong className="font-mono">{pkkmSummary.nextAvailable?.username}</strong> / <strong className="font-mono">{pkkmSummary.nextAvailable?.password}</strong>
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Action Buttons Row */}
                <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-stone-100">
                  {/* Status Dropdown */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-stone-500">Status:</span>
                    <select 
                      value={o.status} 
                      onChange={(e) => {
                        const newStat = e.target.value as OrderStatus;
                        if (newStat === 'Lunas') {
                          markAsLunasAndSendWa(o);
                        } else if (hasPkkm && (newStat === 'Diproses' || newStat === 'Dikirim' || newStat === 'Selesai') && !o.assignedLicense) {
                          ensureLicenseForOrder(o, newStat);
                        } else {
                          onChangeStatus(o.orderId, newStat);
                        }
                      }}
                      className="px-2 py-1 rounded-lg border border-stone-200 text-[11px] font-bold bg-white cursor-pointer"
                    >
                      {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>

                  {/* Tombol Utama: Tandai Lunas & Kirim Notifikasi WA Otomatis */}
                  <button
                    type="button"
                    onClick={() => {
                      confirmLunasAndPrepareWa(o, true);
                    }}
                    className="cursor-pointer px-3 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white flex items-center gap-1.5 text-[11px] font-bold shadow-xs active:scale-95 transition"
                    title="Tandai pesanan sebagai Lunas, sinkronkan ke Sheets & Firestore, serta kirim WA berisi detail pesanan, link akses, dan akun lisensi PKKM"
                  >
                    <Sparkles className="w-3.5 h-3.5 fill-white text-[#25D366]" />
                    <span>
                      {o.status === 'Lunas'
                        ? hasPkkm
                          ? 'Kirim Ulang WA Lunas + Akun PKKM'
                          : 'Kirim Ulang WA Lunas'
                        : hasPkkm
                        ? 'Tandai Lunas & Kirim WA + Akun PKKM'
                        : 'Tandai Lunas & Kirim WA'}
                    </span>
                    <ExternalLink className="w-3 h-3 opacity-80" />
                  </button>

                  {/* Tombol Salin Pesan Akses */}
                  <button 
                    onClick={() => copyAccessMessage(o)}
                    className="cursor-pointer px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center gap-1 text-[11px] font-semibold transition"
                    title="Salin teks pesan akses ke clipboard"
                  >
                    {copiedId === o.orderId ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-700 font-bold">Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-stone-500" />
                        <span>Salin Teks Akses</span>
                      </>
                    )}
                  </button>

                  {/* Tombol Preview Pesan */}
                  <button
                    onClick={() => setPreviewOrder(o)}
                    className="cursor-pointer px-2 py-1.5 rounded-xl text-stone-600 hover:bg-stone-100 flex items-center gap-1 text-[11px]"
                    title="Lihat isi teks balasan yang akan dikirim"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Pratinjau</span>
                  </button>

                  {/* Tombol Follow Up untuk Pending >24h */}
                  {isPendingOver24h && (
                    <a 
                      href={`https://wa.me/${customerPhone}?text=${encodeURIComponent(pendingMsg)}`}
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="cursor-pointer px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white flex items-center gap-1 text-[11px] font-bold shadow-2xs"
                      title="Kirim pengingat transfer sopan ke WhatsApp pembeli"
                    >
                      <Clock className="w-3 h-3" />
                      <span>Ingatkan Transfer</span>
                    </a>
                  )}

                  {/* Invoice */}
                  <button 
                    onClick={() => onOpenInvoice(o)} 
                    className="cursor-pointer px-2.5 py-1.5 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 flex items-center gap-1 text-[11px] font-semibold text-stone-700"
                  >
                    <FileText className="w-3 h-3 text-stone-500" />
                    <span>Invoice</span>
                  </button>

                  {/* Delete Button */}
                  <button 
                    onClick={() => window.confirm(`Hapus catatan pesanan ${o.orderId}?`) && onDelete(o.orderId)}
                    className="cursor-pointer ml-auto p-1.5 rounded-xl text-stone-400 hover:text-red-500 hover:bg-red-50 transition" 
                    aria-label="Hapus pesanan"
                    title="Hapus dari catatan browser"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal Pratinjau Teks Balasan WA */}
      {previewOrder && (
        <div className="fixed inset-0 z-60 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full space-y-3 shadow-2xl border-2 border-[#E9899F]/30">
            <div className="flex justify-between items-center border-b border-stone-200 pb-2">
              <h4 className="font-brand font-bold text-[#D9574F] text-base flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D9574F]" />
                <span>Pratinjau Pesan Konfirmasi & Akses</span>
              </h4>
              <button 
                onClick={() => setPreviewOrder(null)}
                className="cursor-pointer p-1 rounded-full hover:bg-stone-100 text-stone-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-stone-500">
              Pesan ini otomatis memuat nama pembeli, status lunas, dan tautan akses resmi khusus untuk produk yang dibeli:
            </p>

            <pre className="text-[11px] text-stone-800 font-mono whitespace-pre-wrap bg-[#FAF2E6] p-3 rounded-2xl border border-[#E9899F]/30 max-h-64 overflow-y-auto leading-relaxed custom-scrollbar">
              {generateAccessFulfillmentMessage(
                previewOrder,
                products,
                settings,
                orderHasPkkmProduct(previewOrder) && !previewOrder.assignedLicense ? pkkmSummary.nextAvailable : null
              )}
            </pre>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => {
                  const prepared = ensureLicenseForOrder(previewOrder);
                  navigator.clipboard.writeText(
                    generateAccessFulfillmentMessage(prepared, products, settings, pkkmSummary.nextAvailable)
                  );
                  setCopiedId(previewOrder.orderId);
                  setTimeout(() => setCopiedId(null), 2000);
                }}
                className="cursor-pointer px-3 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 font-bold text-xs text-stone-700 flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Teks</span>
              </button>

              <a
                href={`https://wa.me/${cleanWaPhone(previewOrder.customer.phone)}?text=${encodeURIComponent(
                  generateAccessFulfillmentMessage(
                    previewOrder,
                    products,
                    settings,
                    orderHasPkkmProduct(previewOrder) && !previewOrder.assignedLicense ? pkkmSummary.nextAvailable : null
                  )
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  const { updated } = confirmLunasAndPrepareWa(previewOrder, false);
                  setPreviewOrder(updated);
                }}
                className="cursor-pointer px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Buka di WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
