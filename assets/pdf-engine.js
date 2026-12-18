/**
 * Mesin PDF Vektor SIGURU (jsPDF 2.5.1 + autoTable 3.8.2)
 * - Memuat aset Drive (Kop Surat, Logo, TTD Kepsek, TTD Guru, Bukti Foto) melalui endpoint proxy getAssetDataUrl (bebas CORS canvas)
 * - Render Kop Surat proporsional via doc.getImageProperties() pada orientasi Portrait & Landscape
 * - Anotasi hyperlink penuh doc.link(x, y, w, h, { url }) agar tautan panjang tidak terpotong baris (cegah 404)
 * - Blok tanda tangan resmi: Kiri = Kepala Sekolah, Kanan = Guru / Pengajar beserta baris NIP. <nomor> atau NIP. -
 */
(function (global) {
  'use strict';

  var assetCache = {};

  function toPdfSafeText(val) {
    if (val === null || val === undefined || val === '') return '-';
    return String(val)
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ')
      .trim() || '-';
  }

  function extractDriveId(val) {
    var s = String(val || '').trim();
    if (!s) return '';
    var m = s.match(/\/d\/([a-zA-Z0-9_-]{15,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
    if (m && m[1]) return m[1];
    if (/^[a-zA-Z0-9_-]{20,}$/.test(s)) return s;
    return '';
  }

  async function fetchAssetBase64(fileIdOrUrl) {
    if (!fileIdOrUrl) return null;
    var s = String(fileIdOrUrl).trim();
    if (s.indexOf('data:image/') === 0) return s;
    if (assetCache[s]) return assetCache[s];

    var fid = extractDriveId(s);
    if (fid || /^https?:\/\//i.test(s)) {
      try {
        var res = await global.AppCore.apiCall('getAssetDataUrl', { fileId: fid || s }, { method: 'GET', timeoutMs: 20000 });
        if (res && res.ok && res.dataUrl) {
          assetCache[s] = res.dataUrl;
          return res.dataUrl;
        }
      } catch (e) {}
    }
    return null;
  }

  function detectImageFormat(dataUrl) {
    if (!dataUrl) return 'JPEG';
    if (dataUrl.indexOf('image/png') !== -1) return 'PNG';
    if (dataUrl.indexOf('image/webp') !== -1) return 'WEBP';
    return 'JPEG';
  }

  function drawProportionalImage(doc, imgData, x, y, maxW, maxH, centerX) {
    if (!imgData || String(imgData).indexOf('data:image/') !== 0) return { w: 0, h: 0 };
    try {
      var fmt = detectImageFormat(imgData);
      var props = typeof doc.getImageProperties === 'function' ? doc.getImageProperties(imgData) : null;
      var natW = (props && props.width) ? props.width : maxW;
      var natH = (props && props.height) ? props.height : maxH;
      var scale = Math.min(maxW / natW, maxH / natH);
      var w = natW * scale;
      var h = natH * scale;
      var drawX = centerX ? (x + Math.max(0, (maxW - w) / 2)) : x;
      var drawY = y + Math.max(0, (maxH - h) / 2);
      doc.addImage(imgData, fmt, drawX, drawY, w, h, undefined, 'FAST');
      return { w: w, h: h };
    } catch (e) {
      return { w: 0, h: 0 };
    }
  }

  async function drawKopSurat(doc, settings) {
    var cfg = global.APP_CONFIG || {};
    settings = settings || {};
    var pageW = doc.internal.pageSize.getWidth();
    var kopRef = settings.kopSurat || settings.kopFileId || cfg.DEFAULT_KOP_ID || '';
    var logoRef = settings.logoUrl || settings.logoFileId || cfg.DEFAULT_LOGO_ID || '';

    var isKopImg = /^(https?:|data:image\/)/i.test(kopRef) || !!extractDriveId(kopRef);
    if (kopRef && isKopImg) {
      var kopData = await fetchAssetBase64(kopRef);
      if (kopData) {
        try {
          var fmtKop = detectImageFormat(kopData);
          var props = typeof doc.getImageProperties === 'function' ? doc.getImageProperties(kopData) : null;
          var natW = (props && props.width) ? props.width : 1200;
          var natH = (props && props.height) ? props.height : 240;
          var maxW = Math.min(pageW - 28, pageW > 240 ? 220 : 182);
          var maxH = 30;
          var scale = Math.min(maxW / natW, maxH / natH);
          var drawW = natW * scale;
          var drawH = natH * scale;
          var drawX = (pageW - drawW) / 2;
          doc.addImage(kopData, fmtKop, drawX, 9, drawW, drawH, undefined, 'FAST');
          var lineY = 9 + drawH + 2.5;
          doc.setDrawColor(15, 118, 110);
          doc.setLineWidth(0.6);
          doc.line(14, lineY, pageW - 14, lineY);
          return lineY + 5;
        } catch (e) {}
      }
    }

    // Fallback: Logo + Nama Sekolah / Teks Kop Surat Manual
    var logoData = logoRef ? await fetchAssetBase64(logoRef) : null;
    if (logoData) {
      drawProportionalImage(doc, logoData, 14, 10, 20, 20, false);
    }

    var namaSekolah = toPdfSafeText(settings.namaSekolah || cfg.DEFAULT_NAMA_SEKOLAH || 'SMK Negeri FYJ Channel');
    var kopLines = (!isKopImg && kopRef)
      ? String(kopRef).replace(/<[^>]+>/g, '\n').split('\n').map(function (l) { return l.trim(); }).filter(Boolean)
      : [];

    if (kopLines.length) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(15, 23, 42);
      doc.text(toPdfSafeText(kopLines[0]).toUpperCase(), pageW / 2 + 4, 16, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      kopLines.slice(1, 4).forEach(function (ln, idx) {
        doc.text(toPdfSafeText(ln), pageW / 2 + 4, 21 + idx * 4.2, { align: 'center' });
      });
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text(namaSekolah.toUpperCase(), pageW / 2 + 4, 17, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(71, 85, 105);
      if (settings.alamatSekolah) doc.text(toPdfSafeText(settings.alamatSekolah), pageW / 2 + 4, 22.5, { align: 'center' });
      if (settings.kontakSekolah) doc.text(toPdfSafeText(settings.kontakSekolah), pageW / 2 + 4, 27.2, { align: 'center' });
    }

    doc.setDrawColor(15, 118, 110);
    doc.setLineWidth(0.7);
    doc.line(14, 34, pageW - 14, 34);
    return 40;
  }

  function wrapTextStrict(doc, text, maxWidthMm) {
    var safe = toPdfSafeText(text);
    if (!safe || safe === '-') return ['-'];
    var rawLines = String(safe).split('\n');
    var out = [];
    var breakChars = '/?&=-_#.,:;';

    rawLines.forEach(function (rawLn) {
      var words = rawLn.trim().split(/\s+/).filter(Boolean);
      if (!words.length) return;
      var cur = '';

      function flushLine() {
        if (cur) { out.push(cur); cur = ''; }
      }

      function pushLongToken(tok) {
        var i = 0;
        while (i < tok.length) {
          var end = tok.length;
          while (end > i + 1 && doc.getTextWidth(tok.slice(i, end)) > maxWidthMm) {
            end--;
          }
          if (end < tok.length && end - i > 6) {
            var bestBreak = -1;
            for (var k = end - 1; k >= i + Math.floor((end - i) * 0.55); k--) {
              if (breakChars.indexOf(tok.charAt(k)) !== -1) {
                bestBreak = k + 1;
                break;
              }
            }
            if (bestBreak > i) end = bestBreak;
          }
          out.push(tok.slice(i, end));
          i = end;
        }
      }

      words.forEach(function (w) {
        var cand = cur ? (cur + ' ' + w) : w;
        if (doc.getTextWidth(cand) <= maxWidthMm) {
          cur = cand;
        } else {
          flushLine();
          if (doc.getTextWidth(w) <= maxWidthMm) {
            cur = w;
          } else {
            pushLongToken(w);
          }
        }
      });
      flushLine();
    });

    return out.length ? out : ['-'];
  }

  function drawHeaderWithWrappedLinks(doc, startY, opts) {
    opts = opts || {};
    var pageW = doc.internal.pageSize.getWidth();
    var centerX = pageW / 2;
    var maxW = pageW - 28;
    var y = startY;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(toPdfSafeText(opts.title), centerX, y + 1, { align: 'center' });
    y += 5.5;

    if (opts.categoryText) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 118, 110);
      var catLines = wrapTextStrict(doc, opts.categoryText, maxW);
      catLines.forEach(function (ln) {
        doc.text(ln, centerX, y, { align: 'center' });
        y += 4.3;
      });
    }

    if (opts.filterText) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(71, 85, 105);
      var fltLines = wrapTextStrict(doc, opts.filterText, maxW);
      fltLines.forEach(function (ln) {
        doc.text(ln, centerX, y, { align: 'center' });
        y += 4.0;
      });
    }

    var sumber = String(opts.sumberUrl || '').trim();
    if (sumber) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(3, 105, 161);
      var sumberLbl = 'Sumber Data: ' + toPdfSafeText(sumber);
      var sumLines = wrapTextStrict(doc, sumberLbl, maxW);
      var isHttp = /^https?:\/\//i.test(sumber);
      sumLines.forEach(function (ln) {
        doc.text(ln, centerX, y + 0.5, { align: 'center' });
        if (isHttp && typeof doc.link === 'function') {
          var lw = doc.getTextWidth(ln);
          doc.link(centerX - lw / 2, y - 2.8, lw, 3.8, { url: sumber });
        }
        y += 3.9;
      });
    }

    return y + 3.5;
  }

  function addFooterPageNumbers(doc) {
    var total = doc.internal.getNumberOfPages();
    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    for (var i = 1; i <= total; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text('Dicetak melalui SIGURU · ' + new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }), 14, pageH - 8);
      doc.text('Halaman ' + i + ' / ' + total, pageW - 14, pageH - 8, { align: 'right' });
    }
  }

  function openPendingPreviewTab(title) {
    try {
      var win = window.open('', '_blank');
      if (win && win.document) {
        win.document.open();
        win.document.write(
          '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + (title || 'Memuat PDF') + '</title>' +
          '<style>body{margin:0;font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;gap:12px}' +
          '.sp{width:36px;height:36px;border:4px solid #ccfbf1;border-top-color:#0f766e;border-radius:50%;animation:r .8s linear infinite}@keyframes r{to{transform:rotate(360deg)}}</style></head>' +
          '<body><div class="sp"></div><div style="font-weight:700;font-size:15px">Menyiapkan Dokumen PDF...</div><div style="font-size:12px;color:#64748b">Mengunduh kop surat, tanda tangan &amp; lampiran foto</div></body></html>'
        );
        win.document.close();
      }
      return win;
    } catch (e) {
      return null;
    }
  }

  function showInlinePdfModal(blobUrl, fname, doc) {
    var prev = document.getElementById('siguru-pdf-modal');
    if (prev) prev.remove();
    var bd = document.createElement('div');
    bd.id = 'siguru-pdf-modal';
    bd.className = 'morph-backdrop open';
    bd.style.zIndex = '135';
    bd.innerHTML =
      '<div class="morph-modal max-w-5xl w-full p-4 space-y-3" style="height:88dvh;display:flex;flex-direction:column;">' +
        '<div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">' +
          '<div class="text-sm font-extrabold text-slate-900 truncate">' + global.AppCore.escapeHtml(fname) + '</div>' +
          '<div class="flex items-center gap-2">' +
            '<button type="button" id="siguru-pdf-dl" class="flat-btn flat-btn-primary text-xs py-1.5 px-3">Unduh PDF</button>' +
            '<button type="button" id="siguru-pdf-close" class="flat-btn flat-btn-secondary text-xs py-1.5 px-3">Tutup</button>' +
          '</div>' +
        '</div>' +
        '<iframe src="' + blobUrl + '" class="w-full flex-1 rounded-xl border border-slate-200 bg-slate-100"></iframe>' +
      '</div>';
    document.body.appendChild(bd);
    document.getElementById('siguru-pdf-dl').addEventListener('click', function () { doc.save(fname); });
    document.getElementById('siguru-pdf-close').addEventListener('click', function () { bd.remove(); });
  }

  function outputPdf(doc, fname, isPreview, previewWin) {
    if (isPreview) {
      try {
        var blobUrl = doc.output('bloburl');
        if (previewWin && !previewWin.closed) {
          previewWin.location.href = blobUrl;
          return fname;
        }
        var win = window.open(blobUrl, '_blank');
        if (!win) {
          showInlinePdfModal(blobUrl, fname, doc);
        }
        return fname;
      } catch (e) {
        if (previewWin && !previewWin.closed) { try { previewWin.close(); } catch (err) {} }
        doc.save(fname);
        return fname;
      }
    }
    doc.save(fname);
    return fname;
  }

  function drawBoldUnderlinedName(doc, text, x, y) {
    var safe = toPdfSafeText(text);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(safe, x, y);
    var tw = doc.getTextWidth(safe);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.32);
    doc.line(x, y + 0.9, x + tw, y + 0.9);
  }

  async function drawDualSignatures(doc, startY, settings, teacherInfo) {
    var cfg = global.APP_CONFIG || {};
    settings = settings || {};
    var tInfo = teacherInfo || {};
    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var fy = startY + 8;
    if (fy > pageH - 56) {
      doc.addPage();
      fy = 20;
    }

    var leftX = pageW > 240 ? 28 : 20;
    var rightX = pageW > 240 ? 208 : 130;

    var kepsekRef = '';
    if (!settings.ttdKepsekDisabled && settings.ttdKepalaSekolah !== '-' && settings.ttdKepalaSekolah !== 'NONE') {
      kepsekRef = settings.ttdKepalaSekolah || settings.ttdKepsekFileId || cfg.DEFAULT_TTD_KEPSEK_URL || cfg.DEFAULT_TTD_KEPSEK_ID || '';
    }
    var kepsekImg = kepsekRef ? await fetchAssetBase64(kepsekRef) : null;

    var guruImg = null;
    if (tInfo.ttdDataUrl) {
      guruImg = String(tInfo.ttdDataUrl).indexOf('data:image/') === 0
        ? tInfo.ttdDataUrl
        : await fetchAssetBase64(tInfo.ttdDataUrl);
    }

    var namaSekolahRaw = toPdfSafeText(settings.namaSekolah || '');
    var kepsekTitle = (namaSekolahRaw && namaSekolahRaw !== '-' && namaSekolahRaw.length <= 34)
      ? ('Kepala ' + namaSekolahRaw + ',')
      : 'Kepala Sekolah,';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Mengetahui,', leftX, fy);
    doc.text(kepsekTitle, leftX, fy + 4.5);

    doc.text(toPdfSafeText(tInfo.dateText || ('Tanggal: ' + new Date().toLocaleDateString('id-ID'))), rightX, fy);
    doc.text(toPdfSafeText(tInfo.roleLabel || 'Guru Mata Pelajaran,'), rightX, fy + 4.5);

    if (kepsekImg && String(kepsekImg).indexOf('data:image/') === 0) {
      drawProportionalImage(doc, kepsekImg, Math.max(12, leftX - 4), fy + 6, 48, 24, false);
    }
    if (guruImg && String(guruImg).indexOf('data:image/') === 0) {
      drawProportionalImage(doc, guruImg, rightX, fy + 6.5, 42, 22, false);
    }

    var nameY = fy + 33;
    drawBoldUnderlinedName(doc, settings.kepalaSekolah || 'Kepala Sekolah', leftX, nameY);
    drawBoldUnderlinedName(doc, (tInfo.name && tInfo.name !== '-') ? tInfo.name : '........................................', rightX, nameY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    var nipKepsekRaw = settings.nipKepalaSekolah ? String(settings.nipKepalaSekolah).trim() : '';
    var nipKepsek = (nipKepsekRaw && nipKepsekRaw !== '-') ? toPdfSafeText(nipKepsekRaw) : '-';
    doc.text('NIP. ' + nipKepsek, leftX, nameY + 4.8);

    var nipGuruRaw = tInfo.nip ? String(tInfo.nip).trim() : '';
    var nipGuru = (nipGuruRaw && nipGuruRaw !== '-') ? toPdfSafeText(nipGuruRaw) : '-';
    doc.text('NIP. ' + nipGuru, rightX, nameY + 4.8);

    return nameY + 10;
  }

  function resolveBuktiUrl(b) {
    if (!b) return '';
    var u = String(b.url || '').trim();
    if (/^https?:\/\//i.test(u)) return u;
    var fid = String(b.fileId || '').trim();
    if (fid) return 'https://drive.google.com/file/d/' + fid + '/view';
    return '';
  }

  async function drawEvidenceImagesGrid(doc, startY, groups, sectionTitle) {
    var validGroups = (groups || []).filter(function (g) { return g.bukti && g.bukti.length > 0; });
    if (!validGroups.length) return startY;

    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var margin = 14;
    var gap = 5;
    var cols = pageW > 240 ? 4 : 3;
    var cardW = Math.floor((pageW - margin * 2 - gap * (cols - 1)) / cols);

    var y = startY + 8;
    if (y > pageH - 42) { doc.addPage(); y = 18; }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 118, 110);
    doc.text(toPdfSafeText(sectionTitle || 'LAMPIRAN BUKTI FOTO KEGIATAN'), margin, y);
    y += 3;
    doc.setDrawColor(15, 118, 110);
    doc.setLineWidth(0.4);
    doc.line(margin, y, pageW - margin, y);
    y += 4.5;

    // Kumpulkan & preload seluruh item bukti secara berkesinambungan agar tidak menyisakan ruang kosong
    var flatItems = [];
    var refs = [];
    validGroups.forEach(function (g) {
      g.bukti.forEach(function (b, bi) {
        var ref = b.fileId || b.url || b.thumbnailUrl;
        if (ref && refs.indexOf(ref) === -1) refs.push(ref);
        flatItems.push({
          heading: g.heading || '',
          b: b,
          idxInGroup: bi + 1,
          ref: ref,
          linkUrl: resolveBuktiUrl(b)
        });
      });
    });

    await Promise.all(refs.map(function (r) { return fetchAssetBase64(r); }));
    for (var fi = 0; fi < flatItems.length; fi++) {
      var img = await fetchAssetBase64(flatItems[fi].ref);
      flatItems[fi].imgData = (img && String(img).indexOf('data:image/') === 0) ? img : null;
    }

    // Gambar kartu per baris (cols kartu per baris) dengan tinggi adaptif
    for (var rStart = 0; rStart < flatItems.length; rStart += cols) {
      var rowSlice = flatItems.slice(rStart, rStart + cols);
      var rowHasImg = rowSlice.some(function (it) { return !!it.imgData; });
      var headerH = 5.5;
      var bodyH = rowHasImg ? 29 : 16;
      var footerH = 5.5;
      var cardH = headerH + bodyH + footerH;

      if (y + cardH > pageH - 14) {
        doc.addPage();
        y = 18;
      }

      for (var ci = 0; ci < rowSlice.length; ci++) {
        var it = rowSlice[ci];
        var x = margin + ci * (cardW + gap);
        var linkUrl = it.linkUrl;

        doc.setDrawColor(linkUrl ? 3 : 203, linkUrl ? 105 : 213, linkUrl ? 161 : 225);
        doc.setFillColor(248, 250, 252);
        doc.rect(x, y, cardW, cardH, 'FD');

        // Header strip identitas jurnal di dalam kartu
        doc.setFillColor(226, 232, 240);
        doc.rect(x, y, cardW, headerH, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(15, 23, 42);
        var headMeta = toPdfSafeText(it.heading).slice(0, 42);
        doc.text(headMeta, x + 2, y + 3.8);

        if (it.imgData) {
          drawProportionalImage(doc, it.imgData, x + 1.5, y + headerH + 1, cardW - 3, bodyH - 2, true);
        } else if (linkUrl) {
          doc.setFillColor(239, 246, 255);
          doc.rect(x + 1.5, y + headerH + 1, cardW - 3, bodyH - 1.5, 'F');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.2);
          doc.setTextColor(3, 105, 161);
          doc.text('Buka Tautan Bukti', x + cardW / 2, y + headerH + 4.6, { align: 'center' });
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.5);
          doc.setTextColor(71, 85, 105);
          var disp = linkUrl.replace(/^https?:\/\//i, '');
          var wrapped = wrapTextStrict(doc, disp, cardW - 5);
          doc.text(wrapped.slice(0, 3), x + 2.5, y + headerH + 8.0);
        }

        if (linkUrl && typeof doc.link === 'function') {
          doc.link(x, y, cardW, cardH, { url: linkUrl });
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.6);
        doc.setTextColor(15, 23, 42);
        var cap = toPdfSafeText(it.b.label || it.b.fileName || ('Lampiran ' + it.idxInGroup)).slice(0, 32);
        doc.text(cap, x + cardW / 2, y + headerH + bodyH + 3.8, { align: 'center' });
      }
      y += cardH + 4;
    }
    return y;
  }

  function summarizeAbsenByStudent(rows) {
    var studentMap = {};
    (rows || []).forEach(function (r) {
      var key = (r.kelas || '') + '||' + (r.nama || '');
      if (!studentMap[key]) {
        studentMap[key] = { nama: r.nama, kelas: r.kelas, nisn: r.nisn, Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0, Dispen: 0, total: 0 };
      }
      var st = studentMap[key];
      if (st[r.keterangan] !== undefined) st[r.keterangan]++;
      st.total++;
    });
    return Object.keys(studentMap).sort().map(function (k, idx) {
      var s = studentMap[k];
      var pct = s.total > 0 ? Math.round((s.Hadir / s.total) * 100) : 0;
      return {
        no: idx + 1,
        nama: s.nama,
        kelas: s.kelas,
        Hadir: s.Hadir,
        Sakit: s.Sakit,
        Izin: s.Izin,
        Alpa: s.Alpa,
        Dispen: s.Dispen,
        pctText: pct + '%'
      };
    });
  }

  async function prepareJurnalRowMeta(rows, sigMap, teacherInfo) {
    sigMap = sigMap || {};
    teacherInfo = teacherInfo || {};
    return await Promise.all((rows || []).map(async function (r) {
      var bArr = Array.isArray(r.buktiList) ? r.buktiList : [];
      var linkUrl = bArr.length ? resolveBuktiUrl(bArr[0]) : (r.bukti && /^https?:\/\//i.test(r.bukti) ? r.bukti.split(/[\n,]+/)[0].trim() : '');
      var guruKey = String(r.namaGuru || '').trim().toLowerCase();
      var rawTtdRef = (r.ttdDataUrl === '@profile') ? '' : r.ttdDataUrl;
      var ttdRef = rawTtdRef || sigMap[guruKey] || (teacherInfo.name && guruKey === String(teacherInfo.name).trim().toLowerCase() ? (teacherInfo.ttdDataUrl || '') : '');
      var ttdImg = null;
      if (ttdRef) {
        ttdImg = String(ttdRef).indexOf('data:image/') === 0 ? ttdRef : await fetchAssetBase64(ttdRef);
      }
      return { bArr: bArr, linkUrl: linkUrl, ttdImg: (ttdImg && String(ttdImg).indexOf('data:image/') === 0) ? ttdImg : null };
    }));
  }

  function resolveSignatureTextMeta(settings, teacherInfo) {
    var cfg = global.APP_CONFIG || {};
    settings = settings || {};
    teacherInfo = teacherInfo || {};
    var kepsekRef = '';
    if (!settings.ttdKepsekDisabled && settings.ttdKepalaSekolah !== '-' && settings.ttdKepalaSekolah !== 'NONE') {
      kepsekRef = settings.ttdKepalaSekolah || settings.ttdKepsekFileId || cfg.DEFAULT_TTD_KEPSEK_URL || cfg.DEFAULT_TTD_KEPSEK_ID || '';
    }
    var namaSekolahRaw = toPdfSafeText(settings.namaSekolah || '');
    var kepsekTitle = (namaSekolahRaw && namaSekolahRaw !== '-' && namaSekolahRaw.length <= 34)
      ? ('Kepala ' + namaSekolahRaw + ',')
      : 'Kepala Sekolah,';
    var nipKepsekRaw = settings.nipKepalaSekolah ? String(settings.nipKepalaSekolah).trim() : '';
    var nipKepsek = (nipKepsekRaw && nipKepsekRaw !== '-') ? toPdfSafeText(nipKepsekRaw) : '-';
    var nipGuruRaw = teacherInfo.nip ? String(teacherInfo.nip).trim() : '';
    var nipGuru = (nipGuruRaw && nipGuruRaw !== '-') ? toPdfSafeText(nipGuruRaw) : '-';
    return {
      kepsekRef: kepsekRef,
      kepsekTitle: kepsekTitle,
      kepsekName: settings.kepalaSekolah || 'Kepala Sekolah',
      nipKepsek: nipKepsek,
      dateText: toPdfSafeText(teacherInfo.dateText || ('Tanggal: ' + new Date().toLocaleDateString('id-ID'))),
      roleLabel: toPdfSafeText(teacherInfo.roleLabel || 'Guru Mata Pelajaran,'),
      guruName: (teacherInfo.name && teacherInfo.name !== '-') ? teacherInfo.name : '........................................',
      nipGuru: nipGuru
    };
  }

  /* ==================== 1. PDF REKAP ABSENSI MURID ==================== */
  async function generateRekapAbsenPdf(opts) {
    if (typeof window.jspdf === 'undefined') throw new Error('Library jsPDF belum termuat.');
    opts = opts || {};
    var rows = opts.rows || [];
    var settings = opts.settings || {};
    var filterSummary = opts.filterSummary || 'Semua Data';
    var teacherInfo = opts.teacherInfo || {};
    var previewWin = openPendingPreviewTab('Rekap Presensi Murid');

    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    var y = await drawKopSurat(doc, settings);

    var startTblY = drawHeaderWithWrappedLinks(doc, y, {
      title: 'LAPORAN REKAPITULASI KEHADIRAN SISWA',
      filterText: filterSummary,
      sumberUrl: settings.linkHasilAbsen
    });

    // Ringkasan per siswa
    var summaryArr = summarizeAbsenByStudent(rows).map(function (s) {
      return [s.no, toPdfSafeText(s.nama), toPdfSafeText(s.kelas), s.Hadir, s.Sakit, s.Izin, s.Alpa, s.Dispen, s.pctText];
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 118, 110);
    doc.text('1. Ringkasan Persentase Kehadiran Per Siswa', 14, startTblY);

    doc.autoTable({
      startY: startTblY + 2.5,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8 },
      styles: { fontSize: 7.8, cellPadding: 1.8 },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        2: { cellWidth: 22, halign: 'center' },
        3: { cellWidth: 12, halign: 'center' },
        4: { cellWidth: 12, halign: 'center' },
        5: { cellWidth: 12, halign: 'center' },
        6: { cellWidth: 12, halign: 'center' },
        7: { cellWidth: 14, halign: 'center' },
        8: { cellWidth: 15, halign: 'center', fontStyle: 'bold' }
      },
      head: [['No', 'Nama Siswa', 'Kelas', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Dispen', '% Hadir']],
      body: summaryArr.length ? summaryArr : [['-', 'Tidak ada data presensi.', '-', 0, 0, 0, 0, 0, '0%']]
    });

    if (!opts.summaryOnly) {
      var fy = doc.lastAutoTable.finalY + 7;
      if (fy > 240) { doc.addPage(); fy = 18; }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 118, 110);
      doc.text('2. Rincian Histori Presensi Harian', 14, fy);

      doc.autoTable({
        startY: fy + 2.5,
        margin: { left: 14, right: 14 },
        theme: 'grid',
        headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7.6 },
        styles: { fontSize: 7.4, cellPadding: 1.6 },
        head: [['No', 'NISN', 'Nama Siswa', 'L/P', 'Kelas', 'Tanggal', 'Status', 'Mata Pelajaran', 'Smt / TA']],
        body: rows.length
          ? rows.map(function (r, idx) {
              var dispMapel = (r._isAdapted && r._adaptedMapel) ? r._adaptedMapel : r.mapel;
              return [
                idx + 1,
                toPdfSafeText(r.nisn),
                toPdfSafeText(r.nama),
                toPdfSafeText(r.jk),
                toPdfSafeText(r.kelas),
                toPdfSafeText(r.tanggal),
                toPdfSafeText(r.keterangan),
                toPdfSafeText(dispMapel),
                toPdfSafeText((r.semester || '-') + ' ' + (r.tahunAjaran || ''))
              ];
            })
          : [['-', '-', 'Tidak ada rincian data.', '-', '-', '-', '-', '-', '-']]
      });
    }

    await drawDualSignatures(doc, doc.lastAutoTable.finalY + 4, settings, teacherInfo);
    addFooterPageNumbers(doc);
    return outputPdf(doc, 'Rekap_Absensi_SIGURU.pdf', true, previewWin);
  }

  /* ==================== 2. PDF REKAP JURNAL MENGAJAR (LANDSCAPE) ==================== */
  async function generateRekapJurnalPdf(opts) {
    if (typeof window.jspdf === 'undefined') throw new Error('Library jsPDF belum termuat.');
    opts = opts || {};
    var rows = opts.rows || [];
    var settings = opts.settings || {};
    var filterSummary = opts.filterSummary || 'Semua Data';
    var effSummary = opts.effSummary || '';
    var teacherInfo = opts.teacherInfo || {};
    var sigMap = opts.signaturesMap || {};
    var previewWin = openPendingPreviewTab('Rekap Jurnal Mengajar KBM');

    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    var y = await drawKopSurat(doc, settings);

    var subText = toPdfSafeText(filterSummary) + (effSummary ? ('  |  ' + toPdfSafeText(effSummary)) : '');
    var startTblY = drawHeaderWithWrappedLinks(doc, y, {
      title: 'LAPORAN JURNAL KEGIATAN BELAJAR MENGAJAR (KBM)',
      filterText: subText,
      sumberUrl: settings.linkHasilJurnal
    });

    var rowMeta = await prepareJurnalRowMeta(rows, sigMap, teacherInfo);

    doc.autoTable({
      startY: startTblY,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7.4 },
      styles: { fontSize: 7.2, cellPadding: 1.5, minCellHeight: 12, valign: 'middle' },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 19 },
        2: { cellWidth: 28 },
        3: { cellWidth: 16, halign: 'center' },
        4: { cellWidth: 12, halign: 'center' },
        5: { cellWidth: 10, halign: 'center' },
        6: { cellWidth: 24 },
        7: { cellWidth: 38 },
        8: { cellWidth: 32 },
        9: { cellWidth: 19, halign: 'center' },
        10: { cellWidth: 26 },
        11: { cellWidth: 17, halign: 'center' },
        12: { cellWidth: 20, halign: 'center' }
      },
      head: [['No', 'Tanggal', 'Mata Pelajaran', 'Kelas', 'Jam', 'Pert.', 'Model', 'Materi Pembelajaran', 'Murid Tdk Hadir', 'Ketuntasan', 'Nama Guru', 'Bukti', 'TTD']],
      body: rows.length
        ? rows.map(function (r, idx) {
            var meta = rowMeta[idx] || {};
            var bArr = meta.bArr || [];
            var buktiLabel = '-';
            if (meta.linkUrl) {
              buktiLabel = bArr.length > 1 ? ('Buka (' + bArr.length + ')') : 'Buka Link';
            } else if (bArr.length) {
              buktiLabel = bArr.length + ' file';
            }
            return [
              idx + 1,
              toPdfSafeText(r.tanggal),
              toPdfSafeText(r.mapel),
              toPdfSafeText(r.kelas),
              toPdfSafeText(r.jamKe),
              toPdfSafeText(r.pertemuanKe),
              toPdfSafeText(r.modelPembelajaran),
              toPdfSafeText(r.materi),
              toPdfSafeText(r.muridTidakHadir || 'Nihil'),
              toPdfSafeText(r.ketuntasan),
              toPdfSafeText(r.namaGuru),
              buktiLabel,
              meta.ttdImg ? '' : '-'
            ];
          })
        : [['-', '-', '-', '-', '-', '-', '-', 'Belum ada catatan jurnal.', '-', '-', '-', '-', '-']],
      didParseCell: function (data) {
        if (data.section === 'body' && data.column.index === 11) {
          var meta = rowMeta[data.row.index];
          if (meta && meta.linkUrl) {
            data.cell.styles.textColor = [3, 105, 161];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      didDrawCell: function (data) {
        if (data.section !== 'body') return;
        var meta = rowMeta[data.row.index];
        if (!meta) return;
        if (data.column.index === 11 && meta.linkUrl && typeof doc.link === 'function') {
          doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url: meta.linkUrl });
        }
        if (data.column.index === 12 && meta.ttdImg) {
          drawProportionalImage(doc, meta.ttdImg, data.cell.x + 1.5, data.cell.y + 1, data.cell.width - 3, data.cell.height - 2, true);
        }
      }
    });

    var groups = rows.map(function (r) {
      return {
        heading: toPdfSafeText(r.tanggal) + ' | ' + toPdfSafeText(r.mapel) + ' (' + toPdfSafeText(r.kelas) + ') - ' + toPdfSafeText(r.namaGuru),
        bukti: Array.isArray(r.buktiList) ? r.buktiList : []
      };
    });

    var fy = await drawEvidenceImagesGrid(doc, doc.lastAutoTable.finalY + 4, groups, 'LAMPIRAN DOKUMENTASI BUKTI KEGIATAN KBM');
    await drawDualSignatures(doc, fy, settings, teacherInfo);
    addFooterPageNumbers(doc);
    return outputPdf(doc, 'Rekap_Jurnal_KBM_SIGURU.pdf', true, previewWin);
  }

  /* ==================== 3. PDF REKAP KEHADIRAN (PERINGKAT ALPA/SAKIT/IZIN/DISPEN) ==================== */
  async function generateRekapKehadiranPdf(opts) {
    if (typeof window.jspdf === 'undefined') throw new Error('Library jsPDF belum termuat.');
    opts = opts || {};
    var rows = opts.rows || [];
    var settings = opts.settings || {};
    var filterSummary = opts.filterSummary || 'Semua Data';
    var categoryLabel = opts.categoryLabel || 'Semua (Alpa, Sakit, Izin, Dispen)';
    var teacherInfo = opts.teacherInfo || {};
    var previewWin = openPendingPreviewTab('Rekap Kehadiran Siswa');

    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    var y = await drawKopSurat(doc, settings);

    var startTblY = drawHeaderWithWrappedLinks(doc, y, {
      title: 'REKAPITULASI PERINGKAT KETIDAKHADIRAN SISWA',
      categoryText: 'Kategori: ' + toPdfSafeText(categoryLabel),
      filterText: filterSummary,
      sumberUrl: settings.linkHasilAbsen
    });
    doc.autoTable({
      startY: startTblY,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8 },
      styles: { fontSize: 7.8, cellPadding: 2 },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 26 },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 12, halign: 'center' },
        5: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: 15, halign: 'center' },
        7: { cellWidth: 15, halign: 'center' },
        8: { cellWidth: 15, halign: 'center' }
      },
      head: [['No', 'NISN', 'Nama Siswa', 'Kelas', 'L/P', 'Alpa', 'Sakit', 'Izin', 'Dispen']],
      body: rows.length
        ? rows.map(function (r, idx) {
            return [
              idx + 1,
              toPdfSafeText(r.nisn || '-'),
              toPdfSafeText(r.nama || '-'),
              toPdfSafeText(r.kelas || '-'),
              toPdfSafeText(r.jk || '-'),
              Number(r.alpa || 0),
              Number(r.sakit || 0),
              Number(r.izin || 0),
              Number(r.dispen || 0)
            ];
          })
        : [['-', '-', 'Tidak ada data murid sesuai filter.', '-', '-', 0, 0, 0, 0]]
    });

    await drawDualSignatures(doc, doc.lastAutoTable.finalY + 4, settings, teacherInfo);
    addFooterPageNumbers(doc);
    return outputPdf(doc, 'Rekap_Kehadiran_Murid_SIGURU.pdf', true, previewWin);
  }

  /* ==================== 4. PDF HASIL JURNAL MURID (LANDSCAPE) ==================== */
  async function generateRekapJurnalMuridPdf(opts) {
    if (typeof window.jspdf === 'undefined') throw new Error('Library jsPDF belum termuat.');
    opts = opts || {};
    var rows = opts.rows || [];
    var settings = opts.settings || {};
    var filterSummary = opts.filterSummary || 'Semua Data';
    var teacherInfo = opts.teacherInfo || {};
    var previewWin = openPendingPreviewTab('Hasil Jurnal Keseharian Murid');

    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    var y = await drawKopSurat(doc, settings);

    var startTblY = drawHeaderWithWrappedLinks(doc, y, {
      title: 'LAPORAN JURNAL KESEHARIAN MURID',
      filterText: filterSummary,
      sumberUrl: settings.linkHasilJurnalMurid
    });

    var rowMeta = rows.map(function (r) {
      var bArr = Array.isArray(r.buktiList) ? r.buktiList : [];
      var linkUrl = bArr.length ? resolveBuktiUrl(bArr[0]) : (r.bukti && /^https?:\/\//i.test(r.bukti) ? r.bukti.split(/[\n,]+/)[0].trim() : '');
      return { bArr: bArr, linkUrl: linkUrl };
    });

    doc.autoTable({
      startY: startTblY,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7.8 },
      styles: { fontSize: 7.5, cellPadding: 1.8, valign: 'middle' },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 21 },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 16, halign: 'center' },
        4: { cellWidth: 20, halign: 'center' },
        5: { cellWidth: 36 },
        6: { cellWidth: 42 },
        7: { cellWidth: 83 },
        8: { cellWidth: 22, halign: 'center' }
      },
      head: [['No', 'Tanggal', 'TA', 'Semester', 'Kelas', 'Pembuat Jurnal', 'Ketidakhadiran', 'Deskripsi Jurnal', 'Bukti']],
      body: rows.length
        ? rows.map(function (r, idx) {
            var meta = rowMeta[idx] || {};
            var bArr = meta.bArr || [];
            var buktiLabel = '-';
            if (meta.linkUrl) {
              buktiLabel = bArr.length > 1 ? ('Buka (' + bArr.length + ')') : 'Buka Link';
            } else if (bArr.length) {
              buktiLabel = bArr.length + ' file';
            } else if (r.bukti) {
              buktiLabel = toPdfSafeText(r.bukti).slice(0, 20);
            }
            return [
              idx + 1,
              toPdfSafeText(r.tanggal),
              toPdfSafeText(r.tahunAjaran),
              toPdfSafeText(r.semester),
              toPdfSafeText(r.kelas),
              toPdfSafeText(r.namaPembuat),
              toPdfSafeText(r.ketidakhadiran || 'Hadir Semua'),
              toPdfSafeText(r.deskripsi),
              buktiLabel
            ];
          })
        : [['-', '-', '-', '-', '-', '-', '-', 'Belum ada catatan jurnal murid.', '-']],
      didParseCell: function (data) {
        if (data.section === 'body' && data.column.index === 8) {
          var meta = rowMeta[data.row.index];
          if (meta && meta.linkUrl) {
            data.cell.styles.textColor = [3, 105, 161];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      didDrawCell: function (data) {
        if (data.section !== 'body') return;
        var meta = rowMeta[data.row.index];
        if (data.column.index === 8 && meta && meta.linkUrl && typeof doc.link === 'function') {
          doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url: meta.linkUrl });
        }
      }
    });

    var groups = rows.map(function (r) {
      return {
        heading: toPdfSafeText(r.tanggal) + ' | ' + toPdfSafeText(r.kelas) + ' - ' + toPdfSafeText(r.namaPembuat),
        bukti: Array.isArray(r.buktiList) ? r.buktiList : []
      };
    });
    var fy = await drawEvidenceImagesGrid(doc, doc.lastAutoTable.finalY + 4, groups, 'LAMPIRAN DOKUMENTASI BUKTI KEGIATAN MURID');
    await drawDualSignatures(doc, fy, settings, teacherInfo);
    addFooterPageNumbers(doc);
    return outputPdf(doc, 'Hasil_Jurnal_Murid_SIGURU.pdf', true, previewWin);
  }

  global.PdfEngine = {
    generateRekapAbsenPdf: generateRekapAbsenPdf,
    generateRekapJurnalPdf: generateRekapJurnalPdf,
    generateRekapKehadiranPdf: generateRekapKehadiranPdf,
    generateRekapJurnalMuridPdf: generateRekapJurnalMuridPdf,
    _shared: {
      toSafeText: toPdfSafeText,
      extractDriveId: extractDriveId,
      fetchAssetBase64: fetchAssetBase64,
      resolveBuktiUrl: resolveBuktiUrl,
      summarizeAbsenByStudent: summarizeAbsenByStudent,
      prepareJurnalRowMeta: prepareJurnalRowMeta,
      resolveSignatureTextMeta: resolveSignatureTextMeta
    }
  };
})(window);
