import { CompletedOrder, OrderStatus, Product } from '../types';
import { INITIAL_PRODUCTS, formatRupiah } from '../data/initialProducts';

/**
 * Konfigurasi integrasi Google Sheets.
 * Isi kedua nilai berikut setelah deploy Apps Script sebagai Web App.
 */
export const GOOGLE_SHEETS_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbyqBjxdSDN-RYGVVoTMz-V7lGUQodAeTJIEbh9yq1ciZPUBxm0U0k9R1WbAzQiWoHlh/exec';
export const GOOGLE_SHEETS_TOKEN = 'ASHLYN_EDU_SECRET_TOKEN_2026';

export function getActiveGoogleSheetsConfig() {
  const customUrl =
    typeof localStorage !== 'undefined' ? localStorage.getItem('ashlyn_google_sheets_url') || '' : '';
  const customToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('ashlyn_google_sheets_token') || '' : '';
  return {
    url: customUrl || GOOGLE_SHEETS_WEB_APP_URL,
    token: customToken || GOOGLE_SHEETS_TOKEN
  };
}

export function sendOrderToGoogleSheets(message: string): void {
  const { url, token } = getActiveGoogleSheetsConfig();

  if (
    !url ||
    !url.startsWith('https://script.google.com/macros/s/') ||
    token.startsWith('TEMPEL_')
  ) {
    console.warn('[Ashlyn Edu] Integrasi Google Sheets belum dikonfigurasi.');
    return;
  }

  try {
    void fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token, action: 'createOrder', pesan: message }),
      keepalive: true
    }).catch((error) => {
      console.error('[Ashlyn Edu] Pengiriman ke Google Sheets gagal:', error);
    });
  } catch (error) {
    console.error('[Ashlyn Edu] Pengiriman ke Google Sheets gagal:', error);
  }
}

export function updateOrderStatusInGoogleSheets(
  order: CompletedOrder,
  products: Product[] = INITIAL_PRODUCTS
): void {
  const { url, token } = getActiveGoogleSheetsConfig();
  if (!url || !url.startsWith('https://script.google.com/macros/s/')) return;

  const productMap = new Map<string, string>();
  products.forEach((p) => {
    if (p.accessLink) {
      productMap.set(String(p.id), p.accessLink);
      productMap.set(p.name.trim().toLowerCase(), p.accessLink);
    }
  });

  const accessLinksSummary = order.items
    .map((item) => {
      const link =
        item.accessLink ||
        productMap.get(String(item.id)) ||
        productMap.get(item.name.trim().toLowerCase());
      return link ? `${item.name}: ${link}` : '';
    })
    .filter(Boolean)
    .join('\n');

  const itemsSummary = order.items.map((i) => `${i.name} (${i.qty}x)`).join('; ');

  try {
    void fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token,
        action: 'updateStatus',
        orderId: order.orderId,
        status: order.status,
        customerName: order.customer.name,
        customerPhone: order.customer.phone,
        customerEmail: order.customer.email || '-',
        itemsSummary,
        totalAmount: order.totalAmount,
        totalFormatted: formatRupiah(order.totalAmount),
        paymentMethod: order.customer.paymentMethod,
        assignedLicense: order.assignedLicense || null,
        accessLinksSummary: accessLinksSummary || '-'
      }),
      keepalive: true
    }).catch((error) => {
      console.error('[Ashlyn Edu] Update status ke Google Sheets gagal:', error);
    });
  } catch (error) {
    console.error('[Ashlyn Edu] Update status ke Google Sheets gagal:', error);
  }
}

interface RawSheetOrder {
  rowNumber?: number;
  orderId?: string;
  date?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  itemsSummary?: string;
  totalText?: string;
  paymentMethod?: string;
  rawMessage?: string;
  statusBayar?: string;
  statusKirim?: string;
  links?: string;
}

function parseRupiahNumber(text: string): number {
  const digits = String(text || '').replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}

function mapSheetStatusToOrderStatus(statusBayar: string): OrderStatus {
  const s = (statusBayar || '').toLowerCase();
  if (s.includes('lunas')) return 'Lunas';
  if (s.includes('selesai')) return 'Selesai';
  if (s.includes('batal')) return 'Dibatalkan';
  if (s.includes('kirim')) return 'Dikirim';
  if (s.includes('proses')) return 'Diproses';
  return 'Menunggu Konfirmasi';
}

function parseSheetItems(itemsSummary: string, products: Product[]): CompletedOrder['items'] {
  const rawParts = String(itemsSummary || '')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s && s !== '-');

  const catalog = products.length > 0 ? products : INITIAL_PRODUCTS;

  if (rawParts.length === 0) {
    return [
      {
        ...catalog[0],
        qty: 1
      }
    ];
  }

  return rawParts.map((part, idx) => {
    const cleanName = part
      .replace(/^[0-9]+\.\s*/, '')
      .replace(/\s*-\s*(Rp[\d.\s]+|Gratis)$/i, '')
      .replace(/\s*\(\d+x\)$/i, '')
      .trim();
    const qtyMatch = part.match(/\((\d+)x\)/i) || part.match(/×(\d+)/i);
    const qty = qtyMatch ? Number(qtyMatch[1]) || 1 : 1;
    const priceMatch = part.match(/Rp\s*([\d.]+)/i);
    const parsedPrice = priceMatch ? parseRupiahNumber(priceMatch[1]) : undefined;

    const matched = catalog.find(
      (p) =>
        p.name.toLowerCase() === cleanName.toLowerCase() ||
        cleanName.toLowerCase().includes(p.name.toLowerCase()) ||
        p.name.toLowerCase().includes(cleanName.toLowerCase())
    );

    if (matched) {
      return {
        ...matched,
        qty
      };
    }

    return {
      id: 9000 + idx,
      name: cleanName || 'Produk Digital',
      category: 'Aplikasi & Administrasi',
      price: parsedPrice || 0,
      rating: 5,
      reviews: 10,
      image: '/assets/aistudio/01_pkkm-bikin-stres.webp',
      description: '',
      qty
    };
  });
}

export async function fetchOrdersFromGoogleSheets(
  products: Product[] = INITIAL_PRODUCTS
): Promise<
  | { ok: true; orders: CompletedOrder[] }
  | { ok: false; needsScriptUpdate?: boolean; message: string }
> {
  const { url, token } = getActiveGoogleSheetsConfig();
  if (!url || !url.startsWith('https://script.google.com/macros/s/')) {
    return { ok: false, message: 'URL Web App Google Sheets belum diisi.' };
  }

  try {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${sep}action=listOrders&token=${encodeURIComponent(token)}`, {
      method: 'GET'
    });
    const text = await res.text();

    if (!text.trim().startsWith('{')) {
      return {
        ok: false,
        needsScriptUpdate: true,
        message:
          'Google Sheets masih memakai Apps Script versi lama (baru 1 arah: kirim dari web ke Sheet). Copy kode terbaru dari docs/Code.gs dan Deploy "New version" di Apps Script agar sinkronisasi 2 arah aktif.'
      };
    }

    const parsed = JSON.parse(text) as {
      status?: string;
      message?: string;
      orders?: RawSheetOrder[];
    };

    if (parsed.status !== 'success' || !Array.isArray(parsed.orders)) {
      return {
        ok: false,
        message: parsed.message || 'Gagal membaca data pesanan dari Google Sheets.'
      };
    }

    const mappedOrders: CompletedOrder[] = parsed.orders
      .filter((r) => r.customerName && r.customerName !== '-')
      .map((r) => {
        const items = parseSheetItems(r.itemsSummary || '', products);
        const totalAmount = parseRupiahNumber(r.totalText || '');
        const cleanEmail =
          r.customerEmail && r.customerEmail !== '-' ? r.customerEmail.trim() : undefined;

        return {
          orderId: r.orderId || `SHEET-ROW-${r.rowNumber || Date.now()}`,
          date: r.date || 'Dari Google Sheets',
          createdAt: Date.now() - (r.rowNumber ? 0 : 1000),
          customer: {
            name: String(r.customerName || 'Pembeli').trim(),
            phone: String(r.customerPhone || '-').trim(),
            email: cleanEmail,
            paymentMethod: String(r.paymentMethod || 'QRIS').trim()
          },
          items,
          totalAmount,
          status: mapSheetStatusToOrderStatus(r.statusBayar || ''),
          isQuestionOnly: false
        };
      });

    return { ok: true, orders: mappedOrders };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? `Gagal terhubung ke Google Sheets: ${error.message}`
          : 'Gagal terhubung ke Google Sheets.'
    };
  }
}
