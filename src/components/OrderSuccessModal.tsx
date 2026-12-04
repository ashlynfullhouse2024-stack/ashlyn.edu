import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';
import { 
  CheckCircle2, 
  MessageSquare, 
  FileText, 
  Copy, 
  Check, 
  ExternalLink, 
  X,
  QrCode,
  Download
} from 'lucide-react';
import { CompletedOrder, StoreSettings } from '../types';
import { formatRupiah, generateWaOrderText, cleanWaPhone, DEFAULT_STORE_SETTINGS, formatPaymentMethodName } from '../data/initialProducts';

interface OrderSuccessModalProps {
  order: CompletedOrder | null;
  onClose: () => void;
  onOpenInvoice: (order: CompletedOrder) => void;
  settings?: StoreSettings;
}

export const OrderSuccessModal: React.FC<OrderSuccessModalProps> = ({
  order,
  onClose,
  onOpenInvoice,
  settings = DEFAULT_STORE_SETTINGS
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (order) {
      try {
        confetti({
          particleCount: 70,
          spread: 60,
          origin: { y: 0.6 }
        });
      } catch (e) {
        // ignore
      }
    }
  }, [order]);

  const plainTextMessage = order ? generateWaOrderText(order, settings) : '';
  const targetPhone = cleanWaPhone(settings.whatsappNumber);
  const waUrl = `https://wa.me/${targetPhone}?text=${encodeURIComponent(plainTextMessage)}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(plainTextMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <AnimatePresence>
      {order && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          {/* Backdrop with motion */}
          <motion.div 
            key="success-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
            className="fixed inset-0 bg-stone-900/40 backdrop-blur-xs"
            onClick={onClose}
          />

          <motion.div
            key="success-panel"
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 16 }}
            transition={{ type: 'spring', damping: 25, stiffness: 320 }}
            className="relative bg-white w-full max-w-md rounded-3xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto border-2 border-[#E9899F]/30 shadow-2xl z-10 custom-scrollbar"
          >
        {/* Header */}
        <div className="text-center space-y-1">
          <div className="w-14 h-14 bg-[#E9899F]/20 text-[#D9574F] rounded-2xl flex items-center justify-center mx-auto text-2xl border-2 border-[#E9899F]/40 mb-2">
            {order.isQuestionOnly ? '💬' : '🌸'}
          </div>
          <h3 className="font-brand text-xl text-[#D9574F] font-bold">
            {order.isQuestionOnly ? 'Pesan Pertanyaan Siap Dikirim!' : 'Pesanan Siap Dikirim ke WA!'}
          </h3>
          <p className="text-xs text-stone-500">
            {order.isQuestionOnly
              ? 'Tinggal klik tombol di bawah untuk terhubung ke WhatsApp Admin'
              : `Total Tagihan: ${formatRupiah(order.totalAmount)}`}
          </p>
        </div>

        {/* WhatsApp Direct Action Button */}
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="cursor-pointer w-full py-3 px-4 rounded-2xl bg-[#25D366] hover:bg-[#20ba59] text-white text-xs sm:text-sm font-bold active:scale-95 transition flex items-center justify-center gap-2 shadow-sm text-center"
        >
          <MessageSquare className="w-4 h-4 fill-white text-[#25D366]" />
          <span>
            {order.isQuestionOnly
              ? 'Buka WhatsApp & Kirim Pertanyaan 💬'
              : 'Buka WhatsApp & Konfirmasi Pembayaran 🌸'}
          </span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>

        {/* QRIS Scan Card if customer selected QRIS */}
        {!order.isQuestionOnly &&
          formatPaymentMethodName(order.customer.paymentMethod) === 'QRIS' &&
          settings.qrisImage && (
            <div className="bg-[#FAF2E6] border-2 border-[#E9899F]/40 rounded-2xl p-3.5 space-y-2 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#D9574F]">
                <QrCode className="w-4 h-4" />
                <span>Scan QRIS • {settings.qrisMerchantName || 'AshlynEdu, Service'}</span>
              </div>
              <p className="text-[10px] font-mono text-stone-500">
                NMID: {settings.qrisNmid || 'ID1026650822343'}
              </p>
              <img
                src={settings.qrisImage}
                alt="QRIS AshlynEdu, Service"
                className="w-52 max-w-full mx-auto rounded-xl border border-stone-200 bg-white p-1.5 shadow-xs"
              />
              <a
                href={settings.qrisImage}
                download="QRIS-AshlynEdu-Service.jpg"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D9574F] bg-white px-3 py-1 rounded-lg border border-[#E9899F]/40 hover:bg-[#F8EBD8]/50"
              >
                <Download className="w-3 h-3" />
                <span>Simpan Gambar QRIS</span>
              </a>
            </div>
          )}

        {/* PKKM Reserved License Notice (Credentials hidden until Admin confirms payment) */}
        {order.assignedLicense && !order.isQuestionOnly && (
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-900 flex items-center gap-1.5">
                <span>🔐</span>
                <span>Kuota Lisensi PKKM Diamankan</span>
              </span>
              <span className="text-[10px] font-bold bg-amber-200 text-amber-900 px-2 py-0.5 rounded-full">
                Kode Booking: {order.assignedLicense.licenseCode}
              </span>
            </div>
            <div className="bg-white rounded-xl p-2.5 border border-amber-200 space-y-1 text-[11px] text-stone-700">
              <div className="flex justify-between">
                <span className="text-stone-500">Status Lisensi:</span>
                <strong className="text-amber-800">Menunggu Konfirmasi Transfer</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Username & Password:</span>
                <span className="font-mono font-bold text-stone-500">🔒 Dikirim Setelah Lunas</span>
              </div>
            </div>
            <p className="text-[10px] text-amber-900 leading-relaxed">
              ✓ 1 Akun Lisensi eksklusif telah dikunci untuk pesanan Anda. Admin akan mengirimkan <strong>Link Aplikasi, Username, dan Password</strong> langsung ke WhatsApp Anda segera setelah pembayaran terverifikasi.
            </p>
          </div>
        )}

        {/* Text Preview Box */}
        <div className="bg-[#F8EBD8]/50 border border-[#E9899F]/30 rounded-2xl p-3 space-y-1.5">
          <div className="flex justify-between items-center text-xs">
            <span className="font-bold text-stone-700 flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-[#D9574F]" />
              Format Teks WhatsApp:
            </span>
            <button
              onClick={handleCopy}
              className="text-[11px] font-bold text-[#D9574F] hover:underline flex items-center gap-1 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600" />
                  <span className="text-emerald-700">Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Salin Teks</span>
                </>
              )}
            </button>
          </div>
          <pre className="text-[10px] sm:text-[11px] text-stone-700 font-mono whitespace-pre-wrap bg-white p-2.5 rounded-xl border border-[#E9899F]/20 max-h-36 overflow-y-auto no-scrollbar">
            {plainTextMessage}
          </pre>
        </div>

        {/* Close Button */}
        <button
          onClick={onClose}
          className="cursor-pointer w-full py-2.5 rounded-xl border-2 border-stone-200 text-stone-600 text-xs font-bold hover:bg-stone-50"
        >
          Selesai & Tutup
        </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
