import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  RefreshCw,
  ShieldCheck,
  LogOut,
  ShoppingBag,
  ArrowRight,
  Check,
  Settings,
  MessageSquare,
  ClipboardList,
  AlertTriangle,
  Key,
  Cloud
} from 'lucide-react';
import { Product, CartItem, ProductCategory, OrderCustomerInfo, CompletedOrder, StoreSettings, OrderStatus } from './types';
import { hasAdminSession, clearAdminSession } from './lib/adminAuth';
import { sendOrderToGoogleSheets, updateOrderStatusInGoogleSheets } from './lib/googleSheets';
import {
  auth,
  onAuthStateChanged,
  User,
  isFirebaseAdminUser,
  signInAdminWithGoogle,
  signOutFirebaseAdmin,
  subscribeToFirestoreOrders,
  saveOrderToFirestore,
  updateOrderInFirestore,
  deleteOrderFromFirestore
} from './lib/firebase';
import { OrdersModal } from './components/OrdersModal';
import { INITIAL_PRODUCTS, CATEGORIES, formatRupiah, DEFAULT_STORE_SETTINGS, calculateBundlingDiscount, cleanWaPhone, generateWaOrderText, fixImg, getPkkmLicenseSummary, isPkkmItem } from './data/initialProducts';
import { Navbar } from './components/Navbar';
import { HeroBanner } from './components/HeroBanner';
import { BundlingShowcase } from './components/BundlingShowcase';
import { CategoryFilter } from './components/CategoryFilter';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { OrderCheckoutModal } from './components/OrderCheckoutModal';
import { OrderSuccessModal } from './components/OrderSuccessModal';
import { InvoiceModal } from './components/InvoiceModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminProductModal } from './components/AdminProductModal';
import { WhatsAppSimulatorModal } from './components/WhatsAppSimulatorModal';
import { Footer } from './components/Footer';

export default function App() {
  // Products state with localStorage persistence (merging latest accessLink and new INITIAL_PRODUCTS)
  const [products, setProducts] = useState<Product[]>(() => {
    const initialMap = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));
    const saved = localStorage.getItem('ashlyn_edu_products_v5_14_curated');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Product[];
        const existingIds = new Set(parsed.map((p) => p.id));
        const merged = parsed.map((p) => {
          const init = initialMap.get(p.id);
          if (p.id === 29 && init && p.price === 49000) {
            return { ...init, image: fixImg(init.image) };
          }
          return {
            ...p,
            image: fixImg(p.image),
            accessLink: p.accessLink || init?.accessLink
          };
        });
        const newlyAdded = INITIAL_PRODUCTS.filter((p) => !existingIds.has(p.id)).map((p) => ({
          ...p,
          image: fixImg(p.image)
        }));
        return [...merged, ...newlyAdded];
      } catch (e) {
        return INITIAL_PRODUCTS.map((p) => ({ ...p, image: fixImg(p.image) }));
      }
    }
    return INITIAL_PRODUCTS.map((p) => ({ ...p, image: fixImg(p.image) }));
  });

  // Cart state with localStorage persistence (filtered against current catalog)
  const [cart, setCart] = useState<CartItem[]>(() => {
    const validIds = new Set(INITIAL_PRODUCTS.map((p) => p.id));
    const saved = localStorage.getItem('ashlyn_bloom_cart');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as CartItem[];
        return parsed.filter((item) => validIds.has(item.id));
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  // Filter & Search states
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('featured');

  // Admin Mode state
  const [isAdmin, setIsAdmin] = useState(() => hasAdminSession());
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isOrdersOpen, setIsOrdersOpen] = useState(false);
  const [orders, setOrders] = useState<CompletedOrder[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ashlyn_edu_orders_v1') || '[]');
    } catch {
      return [];
    }
  });
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);
  const [isAdminProductOpen, setIsAdminProductOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);

  // Modals state
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [completedOrder, setCompletedOrder] = useState<CompletedOrder | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<CompletedOrder | null>(null);
  const [isWaSimulatorOpen, setIsWaSimulatorOpen] = useState(false);

  // Store Settings (WhatsApp number, bank accounts, QRIS, template)
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(() => {
    const saved = localStorage.getItem('ashlyn_edu_store_settings_v6');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (
          !parsed.whatsappNumber ||
          parsed.whatsappNumber === '081234567890' ||
          parsed.whatsappNumber === '087895131563'
        ) {
          parsed.whatsappNumber = '0881012516667';
        }
        return { ...DEFAULT_STORE_SETTINGS, ...parsed };
      } catch (e) {
        return DEFAULT_STORE_SETTINGS;
      }
    }
    return DEFAULT_STORE_SETTINGS;
  });

  // Real-time Firebase Auth & Firestore Order Sync
  useEffect(() => {
    let unsubOrders: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (unsubOrders) {
        unsubOrders();
        unsubOrders = null;
      }
      if (user) {
        if (isFirebaseAdminUser(user)) {
          setIsAdmin(true);
        }
        unsubOrders = subscribeToFirestoreOrders(user, (remoteOrders) => {
          setOrders((prev) => {
            const byId = new Map<string, CompletedOrder>();
            prev.forEach((o) => byId.set(o.orderId, o));
            remoteOrders.forEach((ro) => byId.set(ro.orderId, ro));
            return Array.from(byId.values()).sort(
              (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
            );
          });
        });
      }
    });
    return () => {
      unsubAuth();
      if (unsubOrders) unsubOrders();
    };
  }, []);

  const pkkmSummary = useMemo(() => getPkkmLicenseSummary(orders), [orders]);

  // Automatically mark PKKM product out of stock when all 10 licenses are exhausted
  useEffect(() => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === 1 && p.inStock === pkkmSummary.isExhausted
          ? { ...p, inStock: !pkkmSummary.isExhausted }
          : p
      )
    );
  }, [pkkmSummary.isExhausted]);

  // Toast feedback state
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  // Sync products to localStorage
  useEffect(() => {
    localStorage.setItem('ashlyn_edu_products_v5_14_curated', JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    localStorage.setItem('ashlyn_edu_orders_v1', JSON.stringify(orders));
  }, [orders]);

  // Sync cart to localStorage
  useEffect(() => {
    localStorage.setItem('ashlyn_bloom_cart', JSON.stringify(cart));
  }, [cart]);

  // Filter and sort products
  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        const matchesCategory =
          selectedCategory === 'Semua' || p.category === selectedCategory;
        const matchesSearch =
          searchQuery.trim() === '' ||
          p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (p.curriculum && p.curriculum.toLowerCase().includes(searchQuery.toLowerCase()));

        return matchesCategory && matchesSearch;
      })
      .sort((a, b) => {
        if (sortBy === 'price-low') return a.price - b.price;
        if (sortBy === 'price-high') return b.price - a.price;
        if (sortBy === 'rating') return b.rating - a.rating;
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        return (b.reviews || 0) - (a.reviews || 0);
      });
  }, [products, selectedCategory, searchQuery, sortBy]);

  // Cart operations
  const handleAddToCart = (product: Product, qty: number = 1) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id ? { ...item, qty: item.qty + qty } : item
        );
      }
      return [...prev, { ...product, qty }];
    });
    showToast(`🌸 "${product.name}" masuk keranjang!`);
  };

  const handleBuyNow = (product: Product, qty: number = 1) => {
    handleAddToCart(product, qty);
    setDetailProduct(null);
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  const handleUpdateQty = (id: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const newQty = item.qty + delta;
            return newQty > 0 ? { ...item, qty: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveFromCart = (id: number) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
    showToast('Item dihapus dari keranjang.');
  };

  const handleClearCart = () => {
    setCart([]);
    showToast('Keranjang telah dikosongkan.');
  };

  // Admin toggling & Password
  const handleToggleAdmin = () => {
    if (isAdmin) {
      clearAdminSession();
      setIsAdmin(false);
      showToast('Keluar dari Mode Admin.');
    } else {
      setIsAdminLoginOpen(true);
    }
  };

  const handleAdminLoginSuccess = () => {
    setIsAdmin(true);
    setIsAdminLoginOpen(false);
    showToast('🌸 Mode Admin aktif!');
  };

  // Product CRUD
  const handleOpenAddProduct = () => {
    setProductToEdit(null);
    setIsAdminProductOpen(true);
  };

  const handleEditProduct = (product: Product) => {
    setProductToEdit(product);
    setIsAdminProductOpen(true);
  };

  const handleDeleteProduct = (id: number) => {
    if (window.confirm('Hapus produk ini dari katalog?')) {
      setProducts((prev) => prev.filter((p) => p.id !== id));
      showToast('Produk dihapus.');
    }
  };

  const handleSaveProduct = (
    rawData: Omit<Product, 'id'>,
    editId?: number
  ) => {
    const productData = { ...rawData, image: fixImg(rawData.image) };
    if (editId) {
      setProducts((prev) =>
        prev.map((p) => (p.id === editId ? { ...productData, id: editId } : p))
      );
      showToast('🌸 Perubahan produk disimpan!');
    } else {
      const newProduct: Product = {
        ...productData,
        id: Date.now()
      };
      setProducts((prev) => [newProduct, ...prev]);
      showToast('🌸 Produk baru & foto berhasil ditambahkan!');
    }
    setIsAdminProductOpen(false);
    setProductToEdit(null);
  };

  const handleResetCatalog = () => {
    if (window.confirm('Kembalikan semua produk ke katalog awal?')) {
      setProducts(INITIAL_PRODUCTS);
      localStorage.setItem('ashlyn_edu_products_v5_14_curated', JSON.stringify(INITIAL_PRODUCTS));
      showToast('Katalog di-reset ke awal.');
    }
  };

  const handleAddBundle = (productIds: number[], title: string) => {
    const productsToAdd = products.filter((p) => productIds.includes(p.id) && p.inStock !== false);
    if (productsToAdd.length === 0) return;

    setCart((prev) => {
      let updated = [...prev];
      productsToAdd.forEach((product) => {
        const existingIndex = updated.findIndex((item) => item.id === product.id);
        if (existingIndex >= 0) {
          // already in cart, keep it
        } else {
          updated.push({ ...product, qty: 1 });
        }
      });
      return updated;
    });

    showToast(`🌺 ${title} masuk ke keranjang!`);
    setIsCartOpen(true);
  };

  // Order Submission with Discount Support & 1-Buyer-1-License PKKM Assignment
  const handleSubmitOrder = (
    customerInfo: OrderCustomerInfo,
    discountData?: ReturnType<typeof calculateBundlingDiscount>
  ) => {
    const existingIds = new Set(orders.map((o) => o.orderId));
    const d = new Date();
    const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    let newOrderId = '';
    do {
      newOrderId = `ASH-${stamp}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    } while (existingIds.has(newOrderId));
    const finalDiscount = discountData || calculateBundlingDiscount(cart);

    const hasPkkmInCart = !customerInfo.isQuestionOnly && cart.some((item) => isPkkmItem(item));
    const assignedLicense =
      hasPkkmInCart && pkkmSummary.nextAvailable
        ? {
            username: pkkmSummary.nextAvailable.username,
            password: pkkmSummary.nextAvailable.password,
            licenseCode: `PKKM-${String(pkkmSummary.nextAvailable.no).padStart(2, '0')}`,
            productName: 'PKKM Bikin Stres???'
          }
        : undefined;

    const newOrder: CompletedOrder = {
      orderId: newOrderId,
      date: new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }),
      createdAt: Date.now(),
      customer: customerInfo,
      items: [...cart],
      subtotalAmount: finalDiscount.subtotal,
      discountAmount: finalDiscount.discountAmount,
      discountLabel: finalDiscount.discountLabel,
      totalAmount: finalDiscount.total,
      status: 'Menunggu Konfirmasi',
      isQuestionOnly: customerInfo.isQuestionOnly,
      assignedLicense
    };

    setOrders((prev) => [newOrder, ...prev]);
    if (firebaseUser) {
      saveOrderToFirestore(newOrder).catch(() => {
        // Handled by handleFirestoreError
      });
    }
    setCompletedOrder(newOrder);
    setIsCheckoutOpen(false);
    setCart([]);

    // Buka WhatsApp admin langsung (masih dalam aksi klik pengguna, jadi tidak diblokir popup).
    const adminPhone = cleanWaPhone(storeSettings.whatsappNumber);
    if (adminPhone.length >= 10) {
      const text = generateWaOrderText(newOrder, storeSettings);

      // Hanya checkout pesanan yang dikirim ke sheet. Mode pertanyaan tetap ke WhatsApp saja.
      if (!newOrder.isQuestionOnly) {
        sendOrderToGoogleSheets(text);
      }

      window.open(`https://wa.me/${adminPhone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    } else {
      showToast('Nomor WhatsApp toko belum diisi di Pengaturan.');
    }
  };

  const handleChangeOrderStatus = (id: string, status: OrderStatus) => {
    const existing = orders.find((o) => o.orderId === id);
    if (!existing) return;
    const updated: CompletedOrder = { ...existing, status };
    setOrders((prev) => prev.map((o) => (o.orderId === id ? updated : o)));
    if (firebaseUser && isFirebaseAdminUser(firebaseUser)) {
      updateOrderInFirestore(updated).catch(() => {});
    }
    if (!updated.isQuestionOnly) {
      updateOrderStatusInGoogleSheets(updated, products);
    }
    showToast(
      status === 'Lunas'
        ? `✅ Pesanan #${id} ditandai Lunas & disinkronkan!`
        : `Status pesanan #${id} diubah ke ${status}.`
    );
  };

  const handleUpdateOrder = (updatedOrder: CompletedOrder) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.orderId === updatedOrder.orderId);
      return exists
        ? prev.map((o) => (o.orderId === updatedOrder.orderId ? updatedOrder : o))
        : [updatedOrder, ...prev];
    });
    if (firebaseUser && isFirebaseAdminUser(firebaseUser)) {
      updateOrderInFirestore(updatedOrder).catch(() => {});
    }
    if (!updatedOrder.isQuestionOnly) {
      updateOrderStatusInGoogleSheets(updatedOrder, products);
    }
    if (updatedOrder.status === 'Lunas') {
      showToast(`✅ Pesanan #${updatedOrder.orderId} LUNAS & dikirim ke Google Sheets!`);
    }
  };

  const handleCreateManualOrder = (newOrder: CompletedOrder) => {
    setOrders((prev) => [newOrder, ...prev]);
    if (firebaseUser && isFirebaseAdminUser(firebaseUser)) {
      saveOrderToFirestore(newOrder).catch(() => {});
    }
    if (!newOrder.isQuestionOnly) {
      if (newOrder.status === 'Lunas' || newOrder.status === 'Selesai') {
        updateOrderStatusInGoogleSheets(newOrder, products);
      } else {
        sendOrderToGoogleSheets(generateWaOrderText(newOrder, storeSettings));
      }
    }
    showToast(
      newOrder.status === 'Lunas'
        ? `✅ Pesanan #${newOrder.orderId} dicatat LUNAS & disinkronkan!`
        : `📝 Pesanan #${newOrder.orderId} berhasil dicatat!`
    );
  };

  const handleMergeSheetOrders = (
    sheetOrders: CompletedOrder[]
  ): { added: number; updated: number } => {
    const existingById = new Map(orders.map((o) => [o.orderId, o]));
    let added = 0;
    let updated = 0;

    sheetOrders.forEach((so) => {
      const existing = existingById.get(so.orderId);
      if (!existing) {
        added++;
      } else if (
        existing.status === 'Menunggu Konfirmasi' &&
        (so.status === 'Lunas' || so.status === 'Selesai')
      ) {
        updated++;
      }
    });

    setOrders((prev) => {
      const byId = new Map<string, CompletedOrder>();
      prev.forEach((o) => byId.set(o.orderId, o));
      sheetOrders.forEach((so) => {
        const existing = byId.get(so.orderId);
        if (existing) {
          if (
            existing.status === 'Menunggu Konfirmasi' &&
            (so.status === 'Lunas' || so.status === 'Selesai')
          ) {
            byId.set(so.orderId, { ...existing, status: so.status });
          }
        } else {
          byId.set(so.orderId, so);
        }
      });
      return Array.from(byId.values()).sort(
        (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
      );
    });

    if (added > 0 || updated > 0) {
      showToast(`🔄 Sinkronisasi Sheets: ${added} baru, ${updated} diperbarui.`);
    }
    return { added, updated };
  };

  const cartDiscount = useMemo(() => calculateBundlingDiscount(cart), [cart]);
  const cartTotalAmount = cartDiscount.total;
  const cartTotalCount = cart.reduce((sum, item) => sum + item.qty, 0);

  return (
    <div className="bg-[#F8EBD8] min-h-screen flex flex-col antialiased text-[#3b3533]">
      {/* Toast Notification Lilnami style */}
      {toastMessage && (
        <div className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 bg-[#3b3533] text-white text-xs font-bold px-4 py-2 rounded-2xl shadow-lg flex items-center gap-2 border border-white/20 animate-fade-in">
          <Check className="w-3.5 h-3.5 text-[#EFC653]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Admin Mode Bar (Khusus Mode Admin) */}
      {isAdmin && (
        <div className="bg-[#2e2927] text-white py-2.5 px-3 sm:px-4 border-b-2 border-[#8FA477] sticky top-0 z-45 text-xs shadow-md">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#25D366] animate-pulse" />
              <span className="flex items-center gap-1.5 font-brand text-[#EFC653] font-bold">
                <ShieldCheck className="w-4 h-4 text-[#8FA477]" />
                <span>Dashboard Mode Admin</span>
              </span>
            </div>

            <div className="flex items-center space-x-1.5 sm:space-x-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    if (firebaseUser) {
                      await signOutFirebaseAdmin();
                      showToast('Koneksi Cloud Firebase diputus.');
                    } else {
                      const u = await signInAdminWithGoogle();
                      showToast(`☁️ Cloud Real-Time Aktif (${u.email})`);
                    }
                  } catch {
                    showToast('Login Google dibatalkan.');
                  }
                }}
                className={`cursor-pointer px-2.5 sm:px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 text-[11px] shadow-xs active:scale-95 transition ${
                  firebaseUser
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                }`}
                title="Sinkronisasi Pesanan & Lisensi PKKM ke Firebase Cloud Real-Time"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{firebaseUser ? 'Cloud Aktif' : 'Hubungkan Cloud'}</span>
              </button>

              {/* WhatsApp Feature Button inside Admin Mode */}
              <button
                type="button"
                onClick={() => setIsWaSimulatorOpen(true)}
                className="cursor-pointer bg-[#25D366] hover:bg-[#20ba59] text-white px-2.5 sm:px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 text-[11px] shadow-xs active:scale-95 transition"
                title="Buka Fitur Pesan WhatsApp & Pengaturan Rekening"
              >
                <MessageSquare className="w-3.5 h-3.5 fill-white text-[#25D366]" />
                <span>Fitur Pesan WA</span>
              </button>

              <button
                type="button"
                onClick={() => setIsOrdersOpen(true)}
                className="cursor-pointer bg-[#8FA477] hover:bg-[#7d9366] text-white px-2.5 sm:px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 text-[11px] shadow-xs active:scale-95 transition"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Pesanan ({orders.length})</span>
              </button>

              {/* Add Product with Direct Image Upload */}
              <button
                type="button"
                onClick={handleOpenAddProduct}
                className="cursor-pointer bg-[#D9574F] hover:bg-[#c34c44] text-white px-2.5 sm:px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 text-[11px] shadow-xs active:scale-95 transition"
                title="Tambah produk baru & upload foto langsung"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Produk</span>
              </button>

              <button
                type="button"
                onClick={handleResetCatalog}
                className="cursor-pointer bg-white/10 hover:bg-white/20 text-stone-300 hover:text-white px-2 py-1.5 rounded-xl text-[11px] transition"
                title="Kembalikan katalog produk bawaan"
              >
                Reset
              </button>

              <button
                type="button"
                onClick={() => { clearAdminSession(); setIsAdmin(false); }}
                className="cursor-pointer bg-stone-700 hover:bg-stone-600 text-stone-200 hover:text-white px-2 sm:px-2.5 py-1.5 rounded-xl text-[11px] flex items-center gap-1 transition"
                title="Keluar dari Mode Admin"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Navbar */}
      <Navbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        cartCount={cartTotalCount}
        cartTotal={cartTotalAmount}
        onOpenCart={() => setIsCartOpen(true)}
        isAdmin={isAdmin}
        onToggleAdmin={handleToggleAdmin}
        onSelectCategory={(cat) => {
          setSelectedCategory(cat);
          setSearchQuery('');
        }}
      />

      {/* Main Container */}
      <main className="flex-grow max-w-5xl w-full mx-auto p-3 sm:p-4 md:p-6 pb-24">
        {/* Admin Quick Action Card (Tampil saat Admin Aktif) */}
        {isAdmin && (
          <div className="mb-4 bg-white rounded-3xl border-2 border-[#8FA477]/50 p-4 shadow-sm space-y-3 retro-box">
            {pkkmSummary.isExhausted ? (
              <div className="bg-red-50 border-2 border-red-400 rounded-2xl p-3 text-xs text-red-900 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 animate-bounce" />
                  <div>
                    <strong className="font-bold block text-red-700 text-sm">
                      ⚠️ PERINGATAN STOK HABIS: Akun Lisensi Aplikasi PKKM (0/{pkkmSummary.total} Tersisa)
                    </strong>
                    <span>
                      Seluruh 10 username & password lisensi PKKM telah terpakai oleh pembeli. Produk <strong>"PKKM Bikin Stres???"</strong> otomatis ditandai <em>Stok Habis</em>.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOrdersOpen(true)}
                  className="cursor-pointer bg-red-600 hover:bg-red-700 text-white font-bold px-3 py-1.5 rounded-xl text-xs shrink-0"
                >
                  Lihat Pemakai Lisensi
                </button>
              </div>
            ) : (
              <div className="bg-[#FAF2E6] border border-[#E9899F]/40 rounded-2xl p-2.5 text-xs text-stone-700 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Key className="w-4 h-4 text-[#D9574F] shrink-0" />
                  <span>
                    <strong>Stok Lisensi Aplikasi PKKM:</strong> Tersedia <strong className="text-emerald-700">{pkkmSummary.remainingCount} dari {pkkmSummary.total} akun</strong> (1 pembeli = 1 username & password otomatis saat konfirmasi pembayaran).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOrdersOpen(true)}
                  className="cursor-pointer text-[11px] font-bold text-[#D9574F] hover:underline"
                >
                  Cek Daftar 10 Akun →
                </button>
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#8FA477]/20 text-[#4d5e3c] flex items-center justify-center font-bold">
                  ⚡
                </div>
                <div>
                  <h3 className="font-brand text-xs sm:text-sm font-bold text-[#D9574F]">
                    Mode Admin Aktif • Kontrol Penuh Toko
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Fitur pesan WhatsApp dan formulir upload gambar produk langsung siap digunakan.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsWaSimulatorOpen(true)}
                  className="cursor-pointer bg-[#25D366] hover:bg-[#20ba59] text-white px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
                >
                  <MessageSquare className="w-3.5 h-3.5 fill-white" />
                  <span>Buka Fitur Pesan WA</span>
                </button>
                <button
                  onClick={handleOpenAddProduct}
                  className="cursor-pointer bg-[#D9574F] hover:bg-[#c34c44] text-white px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Upload Produk Baru</span>
                </button>
              </div>
            </div>

            {/* Hint Box Upload Gambar */}
            <div className="bg-[#F8EBD8]/50 border border-[#E9899F]/30 rounded-2xl p-2.5 text-[11px] text-stone-600 flex items-start gap-2">
              <span className="text-base leading-none">📷</span>
              <div>
                <strong className="text-stone-800">Cara Upload Gambar Langsung:</strong> Klik tombol <em>"+ Upload Produk Baru"</em> atau tombol edit (ikon pensil kuning) pada kartu produk, lalu klik tombol <em>"Pilih File Foto dari HP / Laptop"</em>. Foto Anda otomatis diproses dan langsung tampil di katalog!
              </div>
            </div>
          </div>
        )}

        {/* Hero Banner */}
        <HeroBanner
          onExploreCatalog={() => {
            const el = document.getElementById('katalog');
            el?.scrollIntoView({ behavior: 'smooth' });
          }}
        />

        {/* Bundling Packages Showcase */}
        <BundlingShowcase onAddBundle={handleAddBundle} />

        {/* Category Chips & Sort */}
        <CategoryFilter
          categories={CATEGORIES}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          products={products}
          sortBy={sortBy}
          onSortChange={setSortBy}
        />

        {/* Products Grid: 2 cols on mobile, 3 on md, 4 on lg */}
        {filteredProducts.length === 0 ? (
          <div className="col-span-full py-12 text-center space-y-2 bg-white/60 rounded-3xl border-2 border-dashed border-[#E9899F]/40">
            <div className="text-4xl">🌸</div>
            <p className="font-brand text-[#D9574F] text-sm font-bold">Produk tidak ditemukan</p>
            <p className="text-xs text-stone-500">Coba cari kata kunci lain atau pilih kategori Semua.</p>
            <button
              onClick={() => {
                setSelectedCategory('Semua');
                setSearchQuery('');
              }}
              className="mt-2 px-4 py-2 bg-[#D9574F] text-white font-bold text-xs rounded-xl"
            >
              Lihat Semua Produk
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isAdmin={isAdmin}
                onAddToCart={(p) => handleAddToCart(p, 1)}
                onViewProduct={(p) => setDetailProduct(p)}
                onEditProduct={handleEditProduct}
                onDeleteProduct={handleDeleteProduct}
              />
            ))}
          </div>
        )}
      </main>

      {/* Sticky Bottom Cart Bar on Mobile for Easy Ordering */}
      {cart.length > 0 && (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t-2 border-[#E9899F]/40 p-2.5 shadow-xl">
          <div className="flex items-center justify-between gap-3 max-w-5xl mx-auto">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-stone-500 block leading-tight">
                  {cartTotalCount} produk
                </span>
                {cartDiscount.discountAmount > 0 && (
                  <span className="text-[9px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.2 rounded-full">
                    Hemat {formatRupiah(cartDiscount.discountAmount)}
                  </span>
                )}
              </div>
              <span className="font-brand text-sm font-bold text-[#D9574F] leading-tight">
                {formatRupiah(cartTotalAmount)}
              </span>
            </div>

            <button
              onClick={() => setIsCartOpen(true)}
              className="bg-[#D9574F] hover:bg-[#c34c44] text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 retro-box active:scale-95 transition"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Lihat Keranjang</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Footer */}
      <Footer />

      {/* Modals */}
      {/* 1. Detail Modal */}
      <ProductDetailModal
        product={detailProduct}
        onClose={() => setDetailProduct(null)}
        onAddToCart={(p, qty) => handleAddToCart(p, qty)}
        onBuyNow={handleBuyNow}
        isAdmin={isAdmin}
        onEditProduct={handleEditProduct}
      />

      {/* 2. Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cart={cart}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveFromCart}
        onClearCart={handleClearCart}
        onProceedCheckout={() => {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
        onAddBundle={(ids) => handleAddBundle(ids, 'Paket Bundling')}
      />

      {/* 3. Checkout Modal */}
      <OrderCheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        onBackToCart={() => {
          setIsCheckoutOpen(false);
          setIsCartOpen(true);
        }}
        cart={cart}
        settings={storeSettings}
        onSubmitOrder={handleSubmitOrder}
      />

      {/* 4. Success Modal */}
      <OrderSuccessModal
        order={completedOrder}
        onClose={() => setCompletedOrder(null)}
        onOpenInvoice={(order) => setInvoiceOrder(order)}
        settings={storeSettings}
      />

      {/* 5. Printable Invoice Modal */}
      <InvoiceModal
        order={invoiceOrder}
        onClose={() => setInvoiceOrder(null)}
      />

      {/* 6. Admin Login Modal */}
      <AdminLoginModal
        isOpen={isAdminLoginOpen}
        onClose={() => setIsAdminLoginOpen(false)}
        onSuccess={handleAdminLoginSuccess}
      />

      {/* 7. Admin Add/Edit Modal */}
      <AdminProductModal
        isOpen={isAdminProductOpen}
        onClose={() => {
          setIsAdminProductOpen(false);
          setProductToEdit(null);
        }}
        productToEdit={productToEdit}
        onSave={handleSaveProduct}
      />

      <OrdersModal
        isOpen={isOrdersOpen}
        onClose={() => setIsOrdersOpen(false)}
        orders={orders}
        onChangeStatus={handleChangeOrderStatus}
        onUpdateOrder={handleUpdateOrder}
        onCreateOrder={handleCreateManualOrder}
        onMergeSheetOrders={handleMergeSheetOrders}
        onDelete={(id) => {
          setOrders((prev) => prev.filter((o) => o.orderId !== id));
          if (firebaseUser && isFirebaseAdminUser(firebaseUser)) {
            deleteOrderFromFirestore(id).catch(() => {});
          }
        }}
        onOpenInvoice={(o) => setInvoiceOrder(o)}
        products={products}
        settings={storeSettings}
      />

      {/* 8. WhatsApp Simulator & Store Settings Modal */}
      <WhatsAppSimulatorModal
        isOpen={isWaSimulatorOpen}
        onClose={() => setIsWaSimulatorOpen(false)}
        settings={storeSettings}
        onSaveSettings={(newSettings) => {
          setStoreSettings(newSettings);
          localStorage.setItem('ashlyn_edu_store_settings_v6', JSON.stringify(newSettings));
          showToast('🌸 Pengaturan WhatsApp, Bank & QRIS berhasil disimpan!');
        }}
      />
    </div>
  );
}
