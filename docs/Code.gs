/**
 * =====================================================================
 * GOOGLE APPS SCRIPT - ASHLYN EDU WEB ORDER & 2-WAY SYNC (V2)
 * =====================================================================
 *
 * FITUR LENGKAP:
 * 1. Menerima pesanan baru otomatis dari web toko ke tab "Kirim Pesan"
 * 2. Menyinkronkan perubahan status "Lunas" & akun lisensi PKKM dari Admin ke Sheet
 * 3. Mengirim daftar pesanan dari Google Sheets kembali ke Dashboard Admin (2-arah)
 * 4. Memasukkan link akses produk digital ke Kolom K secara otomatis
 * 5. Menghitung usia pesanan & menandai pesanan "Menunggu Pembayaran" > 24 jam
 *
 * CARA UPDATE SCRIPT:
 * 1. Buka Google Sheets Anda > Extensions (Ekstensi) > Apps Script
 * 2. Ganti seluruh isi Code.gs dengan kode ini lalu klik Save (Simpan)
 * 3. Klik Deploy (Terapkan) > Manage deployments (Kelola penerapan)
 * 4. Klik ikon pensil (Edit) > Version: "New version" > Deploy (Terapkan)
 *    (Atau Deploy > New deployment lalu tempel URL baru ke Mode Admin > Google Sheets)
 */

const TOKEN = "ASHLYN_EDU_SECRET_TOKEN_2026";
const SHEET_NAME = "Kirim Pesan";

// Database Link Akses Resmi Produk Digital (Semua 16 Produk)
const PRODUCT_ACCESS_LINKS = {
  "pkkm bikin stres???": "https://generator-pkkm.pages.dev/",
  "aplikasi pembuat rpp guru": "https://edusuite-ai.pages.dev/",
  "study notes": "https://studynotes-miniest.pages.dev/",
  "lkpd gamification ai": "https://lkpd-gamification.toko-ashlyn.workers.dev/",
  "asisten guru pintar: guru mapel, wali kelas, guru ekskul harus coba!!": "https://asistenguru.toko-ashlyn.workers.dev/",
  "asisten guru pintar": "https://asistenguru.toko-ashlyn.workers.dev/",
  "prompt lkpd sekali beli untuk selamanya": "https://lkpd-ai.pages.dev/",
  "aplikasi guru piket": "https://portalgurupiket.toko-ashlyn.workers.dev/",
  "inklusi studio untuk guru bk": "https://inklusistudio.pages.dev/",
  "prompt generator rpp all-in (semua jenjang)": "https://rpp-newgen.pages.dev/",
  "prompt generator rpp all-in": "https://rpp-newgen.pages.dev/",
  "prompt ai rpp kbc+pm (smp only)": "https://rpp-pmkbc.pages.dev/",
  "prompt ai rpp kbc+pm": "https://rpp-pmkbc.pages.dev/",
  "template jurnal guru editable canva": "https://canva.link/3lyazu7potpxw37",
  "teacher planner tema blue aesthetic": "https://canva.link/bbh1dzhoaydc8me",
  "prompt generator untuk cover aesthetic": "https://cover-sosmed.pages.dev/",
  "narrative text: imaginative story": "https://canva.link/9nf0tfv0zqvh4uf",
  "threads affiliate ai": "https://threads-affiliate.ai.studio/"
};

function getOrCreateSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow([
      "Tanggal & Waktu",
      "Nama Pemesan",
      "Nomor WhatsApp",
      "Email",
      "Rincian Produk",
      "Total Bayar",
      "Metode Pembayaran",
      "Pesan Lengkap (Raw)",
      "Status Bayar",
      "Status Kirim Akses",
      "Link Akses Produk",
      "Status Pengingat 24 Jam"
    ]);
    sheet.getRange("A1:L1").setFontWeight("bold").setBackground("#F4ECE1");
  }
  return sheet;
}

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput_({ status: "error", message: "No data received" });
    }

    const data = JSON.parse(e.postData.contents);

    if (data.token !== TOKEN) {
      return jsonOutput_({ status: "error", message: "Unauthorized token" });
    }

    const sheet = getOrCreateSheet_();

    // MODE UPDATE STATUS (Dari Dashboard Admin saat tandai Lunas / Selesai / Batal)
    if (data.action === "updateStatus") {
      const targetOrderId = String(data.orderId || "").trim();
      const targetName = String(data.customerName || "").trim().toLowerCase();
      const targetPhone = String(data.customerPhone || "").replace(/[^0-9]/g, "");
      const newStatus = String(data.status || "Lunas").trim();
      const isPaid = newStatus === "Lunas" || newStatus === "Selesai";

      const lastRow = sheet.getLastRow();
      let matchedRow = -1;

      if (lastRow > 1) {
        const values = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
        for (let i = values.length - 1; i >= 0; i--) {
          const row = values[i];
          const rowNama = String(row[1] || "").trim().toLowerCase();
          const rowWa = String(row[2] || "").replace(/[^0-9]/g, "");
          const rowRaw = String(row[7] || "");

          if (targetOrderId && rowRaw.indexOf("#" + targetOrderId) !== -1) {
            matchedRow = i + 2;
            break;
          }
          if (targetName && targetPhone && rowNama === targetName && rowWa.slice(-8) === targetPhone.slice(-8)) {
            matchedRow = i + 2;
            break;
          }
        }
      }

      const statusBayarText =
        newStatus === "Lunas" ? "Lunas ✅" :
        newStatus === "Selesai" ? "Selesai ✅" :
        newStatus === "Dibatalkan" ? "Dibatalkan ❌" :
        newStatus;
      const statusKirimText = isPaid ? "Sudah Dikirim" : "Belum Dikirim";

      let licenseNote = "";
      if (data.assignedLicense && data.assignedLicense.username) {
        licenseNote = "\nPKKM Login (" + (data.assignedLicense.licenseCode || "PKKM") + "): " +
          data.assignedLicense.username + " / " + data.assignedLicense.password;
      }

      if (matchedRow > 1) {
        sheet.getRange(matchedRow, 9).setValue(statusBayarText);
        sheet.getRange(matchedRow, 10).setValue(statusKirimText);
        if (licenseNote) {
          const prevLinks = String(sheet.getRange(matchedRow, 11).getValue() || "");
          if (prevLinks.indexOf(data.assignedLicense.username) === -1) {
            sheet.getRange(matchedRow, 11).setValue((prevLinks === "-" ? "" : prevLinks) + licenseNote);
          }
        }
        if (isPaid) {
          sheet.getRange(matchedRow, 1, 1, 12).setBackground("#D1FAE5");
        } else if (newStatus === "Dibatalkan") {
          sheet.getRange(matchedRow, 1, 1, 12).setBackground("#FEE2E2");
        }
        return jsonOutput_({ status: "success", updatedRow: matchedRow, message: "Status pesanan diperbarui di Sheet." });
      } else {
        // Jika belum ada baris di Sheet (misal order dicatat manual), tambahkan baris baru sekalian Lunas
        const now = new Date();
        const formattedDate = Utilities.formatDate(now, "Asia/Jakarta", "dd/MM/yyyy HH:mm:ss");
        const rawSummary = (targetOrderId ? "ID Pesanan: #" + targetOrderId + "\n" : "") +
          "Nama: " + (data.customerName || "-") + "\nWhatsApp: " + (data.customerPhone || "-");
        sheet.appendRow([
          formattedDate,
          data.customerName || "-",
          data.customerPhone || "-",
          data.customerEmail || "-",
          data.itemsSummary || "-",
          data.totalFormatted || String(data.totalAmount || 0),
          data.paymentMethod || "-",
          rawSummary,
          statusBayarText,
          statusKirimText,
          (data.accessLinksSummary || "-") + licenseNote,
          "Normal (< 24 Jam)"
        ]);
        const appendedRow = sheet.getLastRow();
        if (isPaid) {
          sheet.getRange(appendedRow, 1, 1, 12).setBackground("#D1FAE5");
        }
        return jsonOutput_({ status: "success", createdRow: appendedRow, message: "Baris Lunas baru ditambahkan ke Sheet." });
      }
    }

    // MODE ORDER BARU (Default dari checkout web)
    const rawMessage = data.pesan || "";
    const now = new Date();
    const formattedDate = Utilities.formatDate(now, "Asia/Jakarta", "dd/MM/yyyy HH:mm:ss");

    let nama = "-";
    let wa = "-";
    let email = "-";
    let total = "-";
    let paymentMethod = "-";

    const namaMatch = rawMessage.match(/Nama:\s*(.+)/i);
    if (namaMatch) nama = namaMatch[1].trim();

    const waMatch = rawMessage.match(/WhatsApp:\s*([0-9+]+)/i);
    if (waMatch) wa = waMatch[1].trim();

    const emailMatch = rawMessage.match(/Email Akses:\s*(.+)/i);
    if (emailMatch) email = emailMatch[1].trim();

    const totalMatch = rawMessage.match(/TOTAL BAYAR:\s*(.+)/i) || rawMessage.match(/TOTAL:\s*(.+)/i);
    if (totalMatch) total = totalMatch[1].trim();

    const payMatch = rawMessage.match(/Metode Bayar:\s*(.+)/i);
    if (payMatch) paymentMethod = payMatch[1].trim();

    let produkList = [];
    let linkAksesList = [];
    const lines = rawMessage.split("\n");
    let capturingItems = false;
    for (let line of lines) {
      if (line.includes("Rincian Pesanan:")) {
        capturingItems = true;
        continue;
      }
      if (capturingItems && line.startsWith("━")) {
        capturingItems = false;
        break;
      }
      if (capturingItems && line.trim() && /^[0-9]+\./.test(line.trim())) {
        const itemLine = line.trim();
        produkList.push(itemLine);

        const cleanedName = itemLine.replace(/^[0-9]+\.\s*/, "").split("(")[0].trim().toLowerCase();
        for (let key in PRODUCT_ACCESS_LINKS) {
          if (cleanedName.includes(key) || key.includes(cleanedName)) {
            linkAksesList.push(itemLine.split("(")[0].trim() + ": " + PRODUCT_ACCESS_LINKS[key]);
            break;
          }
        }
      }
    }
    const rincianProduk = produkList.length > 0 ? produkList.join("; ") : "-";
    const directLinks = linkAksesList.length > 0 ? linkAksesList.join("\n") : "-";

    sheet.appendRow([
      formattedDate,
      nama,
      wa,
      email,
      rincianProduk,
      total,
      paymentMethod,
      rawMessage,
      "Menunggu Pembayaran",
      "Belum Dikirim",
      directLinks,
      "Normal (< 24 Jam)"
    ]);

    return jsonOutput_({
      status: "success",
      message: "Pesanan berhasil dicatat dan link akses telah ditautkan."
    });

  } catch (error) {
    return jsonOutput_({ status: "error", message: error.toString() });
  }
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (params.action === "listOrders") {
      if (params.token !== TOKEN) {
        return jsonOutput_({ status: "error", message: "Unauthorized token" });
      }
      const sheet = getOrCreateSheet_();
      const lastRow = sheet.getLastRow();
      const orders = [];
      if (lastRow > 1) {
        const values = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
        for (let i = 0; i < values.length; i++) {
          const row = values[i];
          const raw = String(row[7] || "");
          const idMatch = raw.match(/ID Pesanan:\s*#?([A-Za-z0-9_-]+)/i);
          const orderId = idMatch ? idMatch[1].trim() : ("SHEET-ROW-" + (i + 2));
          orders.push({
            rowNumber: i + 2,
            orderId: orderId,
            date: String(row[0] || ""),
            customerName: String(row[1] || ""),
            customerPhone: String(row[2] || ""),
            customerEmail: String(row[3] || ""),
            itemsSummary: String(row[4] || ""),
            totalText: String(row[5] || ""),
            paymentMethod: String(row[6] || ""),
            rawMessage: raw,
            statusBayar: String(row[8] || ""),
            statusKirim: String(row[9] || ""),
            links: String(row[10] || "")
          });
        }
      }
      return jsonOutput_({ status: "success", version: 2, orders: orders.reverse() });
    }
  } catch (error) {
    return jsonOutput_({ status: "error", message: error.toString() });
  }

  return ContentService.createTextOutput(
    "Webhook Google Sheets Ashlyn Edu aktif (V2 - 2 Arah Siap)."
  ).setMimeType(ContentService.MimeType.TEXT);
}

function cekDanTandaiPesananMenggantung24Jam() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return;

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;

  const data = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
  const now = new Date().getTime();

  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const dateStr = row[0];
    const statusBayar = String(row[8] || "").trim();

    if (statusBayar === "Menunggu Pembayaran") {
      const parsedDate = new Date(dateStr);
      let orderTime = parsedDate.getTime();

      if (isNaN(orderTime) && typeof dateStr === "string") {
        const parts = dateStr.split(" ");
        if (parts.length >= 2) {
          const dParts = parts[0].split("/");
          const tParts = parts[1].split(":");
          if (dParts.length === 3 && tParts.length >= 2) {
            orderTime = new Date(dParts[2], dParts[1] - 1, dParts[0], tParts[0], tParts[1]).getTime();
          }
        }
      }

      if (!isNaN(orderTime)) {
        const diffHours = (now - orderTime) / (1000 * 60 * 60);
        if (diffHours >= 24) {
          sheet.getRange(i + 2, 12).setValue("⚠️ PERLU DIINGATKAN (>24 Jam)");
          sheet.getRange(i + 2, 1, 1, 12).setBackground("#FFF3CD");
        }
      }
    }
  }
}
