/**
 * Mesin DOCX SIGURU (docx@9.18.0 client-side OOXML generator)
 * Menghasilkan dokumen Word (.docx) yang layout, Kop Surat, tabel, hyperlink,
 * lampiran gambar, tanda tangan Kepala Sekolah & Guru, NIP, dan orientasinya
 * persis mengikuti Mesin PDF SIGURU (assets/pdf-engine.js).
 */
(function (global) {
  'use strict';

  var DOCX_CDN_URLS = [
    'https://cdn.jsdelivr.net/npm/docx@9.18.0/dist/index.iife.js',
    'https://unpkg.com/docx@9.18.0/dist/index.iife.js'
  ];
  var PX_PER_MM = 96 / 25.4;
  var imagePrepCache = {};

  function shared() {
    if (global.PdfEngine && global.PdfEngine._shared) return global.PdfEngine._shared;
    return {
      toSafeText: function (val) {
        if (val === null || val === undefined || val === '') return '-';
        return String(val).trim() || '-';
      },
      extractDriveId: function (val) {
        var s = String(val || '').trim();
        if (!s) return '';
        var m = s.match(/\/d\/([a-zA-Z0-9_-]{15,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
        if (m && m[1]) return m[1];
        return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : '';
      },
      fetchAssetBase64: async function () { return null; },
      resolveBuktiUrl: function (b) {
        if (!b) return '';
        var u = String(b.url || '').trim();
        if (/^https?:\/\//i.test(u)) return u;
        return b.fileId ? ('https://drive.google.com/file/d/' + b.fileId + '/view') : '';
      },
      summarizeAbsenByStudent: function () { return []; },
      prepareJurnalRowMeta: async function () { return []; },
      resolveSignatureTextMeta: function () {
        return { kepsekRef: '', kepsekTitle: 'Kepala Sekolah,', kepsekName: 'Kepala Sekolah', nipKepsek: '-', dateText: '-', roleLabel: 'Guru Mata Pelajaran,', guruName: '........................................', nipGuru: '-' };
      }
    };
  }

  function toDocText(val) {
    return shared().toSafeText(val);
  }

  function resolveSafeHttpUrl(url) {
    var s = String(url || '').trim().replace(/\s+/g, '');
    return /^https?:\/\/[^\s<>"']+$/i.test(s) ? s : '';
  }

  function loadScriptOnce(url) {
    return new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = url;
      sc.async = true;
      sc.onload = function () { resolve(); };
      sc.onerror = function () { reject(new Error('Gagal memuat ' + url)); };
      document.head.appendChild(sc);
    });
  }

  async function ensureDocxLibrary() {
    if (global.docx && global.docx.Document && global.docx.Packer) return global.docx;
    for (var i = 0; i < DOCX_CDN_URLS.length; i++) {
      try {
        await loadScriptOnce(DOCX_CDN_URLS[i]);
        if (global.docx && global.docx.Document && global.docx.Packer) return global.docx;
      } catch (e) {}
    }
    throw new Error('Library DOCX gagal dimuat. Periksa koneksi internet Anda lalu coba lagi.');
  }

  function dataUriToUint8Array(dataUrl) {
    var idx = dataUrl.indexOf(';base64,');
    var b64 = (idx !== -1 ? dataUrl.slice(idx + 8) : dataUrl).replace(/\s+/g, '');
    if (typeof atob === 'function') {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(b64, 'base64'));
    }
    return new Uint8Array(0);
  }

  function detectImageBytesInfo(bytes) {
    if (!bytes || bytes.length < 24) return null;
    // PNG magic: 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at offsets 16..23
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
      var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      var pw = dv.getUint32(16, false);
      var ph = dv.getUint32(20, false);
      if (pw > 0 && ph > 0) return { type: 'png', natW: pw, natH: ph };
    }
    // JPEG magic: FF D8 FF
    if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
      var i = 2;
      while (i + 9 < bytes.length) {
        if (bytes[i] !== 0xFF) break;
        var marker = bytes[i + 1];
        if (marker === 0xD9 || marker === 0xDA) break;
        var segLen = (bytes[i + 2] << 8) | bytes[i + 3];
        if (segLen < 2) break;
        var isSof = (marker >= 0xC0 && marker <= 0xC3) || (marker >= 0xC5 && marker <= 0xC7) ||
                    (marker >= 0xC9 && marker <= 0xCB) || (marker >= 0xCD && marker <= 0xCF);
        if (isSof && i + 8 < bytes.length) {
          var jh = (bytes[i + 5] << 8) | bytes[i + 6];
          var jw = (bytes[i + 7] << 8) | bytes[i + 8];
          if (jw > 0 && jh > 0) return { type: 'jpg', natW: jw, natH: jh };
        }
        i += 2 + segLen;
      }
      return { type: 'jpg', natW: 0, natH: 0 };
    }
    return null;
  }

  function rasterizeViaCanvas(dataUrl, maxDimPx) {
    return new Promise(function (resolve) {
      if (typeof Image === 'undefined' || typeof document === 'undefined') { resolve(null); return; }
      var img = new Image();
      img.onload = function () {
        var nw = img.naturalWidth || 400;
        var nh = img.naturalHeight || 200;
        var outW = nw;
        var outH = nh;
        if (maxDimPx && (nw > maxDimPx || nh > maxDimPx)) {
          var sc = Math.min(maxDimPx / nw, maxDimPx / nh);
          outW = Math.max(1, Math.round(nw * sc));
          outH = Math.max(1, Math.round(nh * sc));
        }
        try {
          var cv = document.createElement('canvas');
          cv.width = outW;
          cv.height = outH;
          var ctx = cv.getContext('2d');
          ctx.drawImage(img, 0, 0, outW, outH);
          var pngUrl = cv.toDataURL('image/png');
          var bytes = dataUriToUint8Array(pngUrl);
          resolve(bytes.length > 24 ? { data: bytes, type: 'png', natW: outW, natH: outH } : null);
        } catch (e) {
          resolve(null);
        }
      };
      img.onerror = function () { resolve(null); };
      img.src = dataUrl;
    });
  }

  function getImageDimsViaDom(dataUrl) {
    return new Promise(function (resolve) {
      if (typeof Image === 'undefined') { resolve(null); return; }
      var img = new Image();
      img.onload = function () { resolve({ natW: img.naturalWidth || 400, natH: img.naturalHeight || 200 }); };
      img.onerror = function () { resolve(null); };
      img.src = dataUrl;
    });
  }

  async function prepareDocxImage(dataUrl) {
    if (!dataUrl || String(dataUrl).indexOf('data:image/') !== 0) return null;
    if (imagePrepCache[dataUrl]) return imagePrepCache[dataUrl];

    var bytes = dataUriToUint8Array(dataUrl);
    var parsed = detectImageBytesInfo(bytes);
    if (parsed) {
      var natW = parsed.natW;
      var natH = parsed.natH;
      if (!natW || !natH) {
        var domDims = await getImageDimsViaDom(dataUrl);
        natW = domDims ? domDims.natW : 600;
        natH = domDims ? domDims.natH : 300;
      }
      var res = { data: bytes, type: parsed.type, natW: natW, natH: natH };
      imagePrepCache[dataUrl] = res;
      return res;
    }

    // Fallback (WebP / GIF / SVG / unusual MIME): rasterize cleanly ke PNG
    var pngRes = await rasterizeViaCanvas(dataUrl, 1200);
    if (pngRes) imagePrepCache[dataUrl] = pngRes;
    return pngRes;
  }

  function scaleImagePx(img, maxMmW, maxMmH) {
    var maxPxW = maxMmW * PX_PER_MM;
    var maxPxH = maxMmH * PX_PER_MM;
    var scale = Math.min(maxPxW / (img.natW || 100), maxPxH / (img.natH || 100));
    return {
      width: Math.max(8, Math.round((img.natW || 100) * scale)),
      height: Math.max(6, Math.round((img.natH || 100) * scale))
    };
  }

  function makeImageRun(D, img, maxMmW, maxMmH, altTitle) {
    var dims = scaleImagePx(img, maxMmW, maxMmH);
    return new D.ImageRun({
      type: img.type,
      data: img.data,
      transformation: { width: dims.width, height: dims.height },
      altText: altTitle ? { title: altTitle, description: altTitle, name: altTitle } : undefined
    });
  }

  function mm(val) {
    return Math.round(val * 56.6929133858);
  }

  var NO_BORDER = { style: 'none', size: 0, color: 'auto' };
  var NONE_BORDERS = { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER };

  function makeGridBorders(colorHex, size) {
    var b = { style: 'single', size: size || 4, color: colorHex || 'CBD5E1' };
    return { top: b, bottom: b, left: b, right: b, insideHorizontal: b, insideVertical: b };
  }

  function makeStyledCell(D, opts) {
    opts = opts || {};
    var padV = opts.padV !== undefined ? opts.padV : 65;
    var padH = opts.padH !== undefined ? opts.padH : 80;
    var cellChildren = opts.children;
    if (!cellChildren) {
      var run = null;
      var safeUrl = opts.linkUrl ? resolveSafeHttpUrl(opts.linkUrl) : '';
      if (safeUrl) {
        run = new D.ExternalHyperlink({
          link: safeUrl,
          children: [new D.TextRun({
            text: toDocText(opts.text),
            bold: true,
            color: opts.color || '0369A1',
            underline: {},
            size: opts.fontSize || 15
          })]
        });
      } else {
        run = new D.TextRun({
          text: String(opts.text !== undefined && opts.text !== null ? opts.text : '-'),
          bold: !!opts.bold,
          color: opts.color || '0F172A',
          size: opts.fontSize || 15
        });
      }
      cellChildren = [new D.Paragraph({
        alignment: opts.align || D.AlignmentType.LEFT,
        spacing: { before: 0, after: 0, line: 240 },
        children: [run]
      })];
    }

    return new D.TableCell({
      width: opts.widthMm ? { size: mm(opts.widthMm), type: D.WidthType.DXA } : undefined,
      verticalAlign: opts.verticalAlign || D.VerticalAlign.CENTER,
      shading: opts.fill ? { fill: opts.fill, type: D.ShadingType.CLEAR, color: 'auto' } : undefined,
      borders: opts.borders || undefined,
      margins: { top: padV, bottom: padV, left: padH, right: padH },
      children: cellChildren
    });
  }

  function buildDataTable(D, colWidthsMm, headers, bodyRows, opts) {
    opts = opts || {};
    var headFontSize = opts.headFontSize || 15;
    var bodyFontSize = opts.bodyFontSize || 15;
    var alignMap = opts.alignMap || {};
    var boldCols = opts.boldCols || {};
    var totalMm = colWidthsMm.reduce(function (a, b) { return a + b; }, 0);

    var headerRow = new D.TableRow({
      tableHeader: true,
      cantSplit: true,
      children: headers.map(function (h, ci) {
        return makeStyledCell(D, {
          text: h,
          bold: true,
          color: 'FFFFFF',
          fill: '0F766E',
          fontSize: headFontSize,
          align: alignMap[ci] || D.AlignmentType.LEFT,
          widthMm: colWidthsMm[ci],
          padV: 85,
          padH: 75
        });
      })
    });

    var rows = [headerRow];
    bodyRows.forEach(function (rowArr, ri) {
      var altFill = (ri % 2 === 1) ? 'F8FAFC' : undefined;
      rows.push(new D.TableRow({
        cantSplit: true,
        children: rowArr.map(function (cellVal, ci) {
          var widthMm = colWidthsMm[ci];
          var align = alignMap[ci] || D.AlignmentType.LEFT;
          if (cellVal && typeof cellVal === 'object' && cellVal.__image) {
            return makeStyledCell(D, {
              widthMm: widthMm,
              fill: altFill,
              padV: 50,
              padH: 50,
              children: [new D.Paragraph({
                alignment: D.AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [makeImageRun(D, cellVal.__image, cellVal.maxMmW || 16, cellVal.maxMmH || 10, 'TTD Guru')]
              })]
            });
          }
          if (cellVal && typeof cellVal === 'object' && cellVal.__linkText !== undefined) {
            return makeStyledCell(D, {
              text: cellVal.__linkText,
              linkUrl: cellVal.__linkUrl,
              color: cellVal.__linkUrl ? '0369A1' : '0F172A',
              bold: !!cellVal.__linkUrl,
              fontSize: bodyFontSize,
              align: align,
              fill: altFill,
              widthMm: widthMm
            });
          }
          return makeStyledCell(D, {
            text: cellVal,
            bold: !!boldCols[ci],
            fontSize: bodyFontSize,
            align: align,
            fill: altFill,
            widthMm: widthMm
          });
        })
      }));
    });

    return new D.Table({
      width: { size: mm(totalMm), type: D.WidthType.DXA },
      layout: D.TableLayoutType.FIXED,
      columnWidths: colWidthsMm.map(mm),
      borders: makeGridBorders('CBD5E1', 4),
      rows: rows
    });
  }

  async function buildKopSuratBlocks(D, settings, isLandscape) {
    var sh = shared();
    var cfg = global.APP_CONFIG || {};
    settings = settings || {};
    var usableW = isLandscape ? 269 : 182;
    var kopRef = settings.kopSurat || settings.kopFileId || cfg.DEFAULT_KOP_ID || '';
    var logoRef = settings.logoUrl || settings.logoFileId || cfg.DEFAULT_LOGO_ID || '';
    var isKopImg = /^(https?:|data:image\/)/i.test(kopRef) || !!sh.extractDriveId(kopRef);

    if (kopRef && isKopImg) {
      var kopRaw = await sh.fetchAssetBase64(kopRef);
      var kopImg = await prepareDocxImage(kopRaw);
      if (kopImg) {
        return [
          new D.Paragraph({
            alignment: D.AlignmentType.CENTER,
            spacing: { before: 0, after: 80 },
            border: { bottom: { style: 'single', size: 12, color: '0F766E', space: 6 } },
            children: [makeImageRun(D, kopImg, isLandscape ? 220 : 182, 30, 'Kop Surat Sekolah')]
          })
        ];
      }
    }

    // Fallback: Logo + Nama Sekolah / Teks Kop Surat Manual
    var logoRaw = logoRef ? await sh.fetchAssetBase64(logoRef) : null;
    var logoImg = await prepareDocxImage(logoRaw);
    var namaSekolah = toDocText(settings.namaSekolah || cfg.DEFAULT_NAMA_SEKOLAH || 'SMK Negeri FYJ Channel');
    var kopLines = (!isKopImg && kopRef)
      ? String(kopRef).replace(/<[^>]+>/g, '\n').split('\n').map(function (l) { return l.trim(); }).filter(Boolean)
      : [];

    var rightParas = [];
    if (kopLines.length) {
      rightParas.push(new D.Paragraph({
        alignment: D.AlignmentType.CENTER,
        spacing: { before: 0, after: 40 },
        children: [new D.TextRun({ text: toDocText(kopLines[0]).toUpperCase(), bold: true, size: 25, color: '0F172A' })]
      }));
      kopLines.slice(1, 4).forEach(function (ln) {
        rightParas.push(new D.Paragraph({
          alignment: D.AlignmentType.CENTER,
          spacing: { before: 0, after: 20 },
          children: [new D.TextRun({ text: toDocText(ln), size: 17, color: '475569' })]
        }));
      });
    } else {
      rightParas.push(new D.Paragraph({
        alignment: D.AlignmentType.CENTER,
        spacing: { before: 0, after: 40 },
        children: [new D.TextRun({ text: namaSekolah.toUpperCase(), bold: true, size: 26, color: '0F172A' })]
      }));
      if (settings.alamatSekolah) {
        rightParas.push(new D.Paragraph({
          alignment: D.AlignmentType.CENTER,
          spacing: { before: 0, after: 20 },
          children: [new D.TextRun({ text: toDocText(settings.alamatSekolah), size: 17, color: '475569' })]
        }));
      }
      if (settings.kontakSekolah) {
        rightParas.push(new D.Paragraph({
          alignment: D.AlignmentType.CENTER,
          spacing: { before: 0, after: 20 },
          children: [new D.TextRun({ text: toDocText(settings.kontakSekolah), size: 17, color: '475569' })]
        }));
      }
    }

    var kopTable = new D.Table({
      width: { size: mm(usableW), type: D.WidthType.DXA },
      layout: D.TableLayoutType.FIXED,
      columnWidths: [mm(24), mm(usableW - 24)],
      borders: { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      rows: [
        new D.TableRow({
          cantSplit: true,
          children: [
            makeStyledCell(D, {
              widthMm: 24,
              borders: NONE_BORDERS,
              padV: 20,
              padH: 20,
              children: [new D.Paragraph({
                alignment: D.AlignmentType.CENTER,
                children: logoImg ? [makeImageRun(D, logoImg, 20, 20, 'Logo Sekolah')] : []
              })]
            }),
            makeStyledCell(D, {
              widthMm: usableW - 24,
              borders: NONE_BORDERS,
              padV: 20,
              padH: 40,
              children: rightParas
            })
          ]
        })
      ]
    });

    return [
      kopTable,
      new D.Paragraph({
        spacing: { before: 20, after: 80 },
        border: { bottom: { style: 'single', size: 14, color: '0F766E', space: 4 } },
        children: []
      })
    ];
  }

  function wrapStringStrict(str, maxChars) {
    var text = String(str || '').trim();
    if (!text) return [];
    maxChars = maxChars || 76;
    var breakChars = '/?&=-_#.,:;';
    var lines = [];
    text.split('\n').forEach(function (para) {
      var words = para.trim().split(/\s+/).filter(Boolean);
      var cur = '';
      words.forEach(function (w) {
        var cand = cur ? (cur + ' ' + w) : w;
        if (cand.length <= maxChars) {
          cur = cand;
        } else {
          if (cur) { lines.push(cur); cur = ''; }
          if (w.length <= maxChars) {
            cur = w;
          } else {
            var i = 0;
            while (i < w.length) {
              var end = Math.min(w.length, i + maxChars);
              if (end < w.length) {
                var bestBreak = -1;
                for (var k = end - 1; k >= i + Math.floor(maxChars * 0.5); k--) {
                  if (breakChars.indexOf(w.charAt(k)) !== -1) {
                    bestBreak = k + 1;
                    break;
                  }
                }
                if (bestBreak > i) end = bestBreak;
              }
              lines.push(w.slice(i, end));
              i = end;
            }
          }
        }
      });
      if (cur) lines.push(cur);
    });
    return lines;
  }

  function makeWrappedTextRuns(D, text, maxChars, runOpts) {
    var lines = wrapStringStrict(text, maxChars);
    if (!lines.length) return [new D.TextRun(Object.assign({ text: '-' }, runOpts || {}))];
    return lines.map(function (ln, idx) {
      return new D.TextRun(Object.assign({ text: ln, break: idx > 0 ? 1 : 0 }, runOpts || {}));
    });
  }

  function buildSumberDataParagraph(D, url, isLandscape) {
    var s = String(url || '').trim();
    if (!s) return null;
    var safeUrl = resolveSafeHttpUrl(s);
    var label = 'Sumber Data: ' + toDocText(s);
    var maxChars = isLandscape ? 115 : 74;
    var runStyle = safeUrl
      ? { size: 16, color: '0369A1', underline: {} }
      : { size: 16, color: '0369A1' };
    var runs = makeWrappedTextRuns(D, label, maxChars, runStyle);
    return new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 20, after: 120, line: 240 },
      children: safeUrl
        ? [new D.ExternalHyperlink({ link: safeUrl, children: runs })]
        : runs
    });
  }

  async function buildDualSignaturesTable(D, settings, teacherInfo, isLandscape) {
    var sh = shared();
    var meta = sh.resolveSignatureTextMeta(settings, teacherInfo);
    var rawKepsek = meta.kepsekRef ? await sh.fetchAssetBase64(meta.kepsekRef) : null;
    var kepsekImg = await prepareDocxImage(rawKepsek);

    var rawGuru = null;
    if (teacherInfo && teacherInfo.ttdDataUrl) {
      rawGuru = String(teacherInfo.ttdDataUrl).indexOf('data:image/') === 0
        ? teacherInfo.ttdDataUrl
        : await sh.fetchAssetBase64(teacherInfo.ttdDataUrl);
    }
    var guruImg = await prepareDocxImage(rawGuru);

    var usableW = isLandscape ? 269 : 182;
    var leftW = isLandscape ? 140 : 94;
    var rightW = usableW - leftW;
    var leftIndentTw = mm(isLandscape ? 14 : 6);
    var rightIndentTw = mm(isLandscape ? 32 : 16);

    function makeSigCell(colW, indentTw, topLine, titleLine, imgObj, maxImgW, maxImgH, signerName, nipText) {
      var imgPara = imgObj
        ? new D.Paragraph({
            indent: { left: indentTw },
            spacing: { before: 80, after: 60 },
            children: [makeImageRun(D, imgObj, maxImgW, maxImgH, 'Tanda Tangan')]
          })
        : new D.Paragraph({
            indent: { left: indentTw },
            spacing: { before: 420, after: 320 },
            children: [new D.TextRun({ text: '', size: 18 })]
          });

      return makeStyledCell(D, {
        widthMm: colW,
        borders: NONE_BORDERS,
        verticalAlign: D.VerticalAlign.TOP,
        padV: 40,
        padH: 40,
        children: [
          new D.Paragraph({ indent: { left: indentTw }, spacing: { before: 0, after: 20 }, children: [new D.TextRun({ text: topLine, size: 18, color: '0F172A' })] }),
          new D.Paragraph({ indent: { left: indentTw }, spacing: { before: 0, after: 40 }, children: [new D.TextRun({ text: titleLine, size: 18, color: '0F172A' })] }),
          imgPara,
          new D.Paragraph({
            indent: { left: indentTw },
            spacing: { before: 40, after: 20 },
            children: [new D.TextRun({ text: toDocText(signerName), bold: true, underline: {}, size: 18, color: '0F172A' })]
          }),
          new D.Paragraph({
            indent: { left: indentTw },
            spacing: { before: 0, after: 0 },
            children: [new D.TextRun({ text: 'NIP. ' + nipText, size: 16, color: '334155' })]
          })
        ]
      });
    }

    return new D.Table({
      width: { size: mm(usableW), type: D.WidthType.DXA },
      layout: D.TableLayoutType.FIXED,
      columnWidths: [mm(leftW), mm(rightW)],
      borders: { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      rows: [
        new D.TableRow({
          cantSplit: true,
          children: [
            makeSigCell(leftW, leftIndentTw, 'Mengetahui,', meta.kepsekTitle, kepsekImg, 48, 22, meta.kepsekName, meta.nipKepsek),
            makeSigCell(rightW, rightIndentTw, meta.dateText, meta.roleLabel, guruImg, 42, 20, meta.guruName, meta.nipGuru)
          ]
        })
      ]
    });
  }

  async function buildEvidenceGridBlocks(D, groups, sectionTitle, isLandscape) {
    var sh = shared();
    var validGroups = (groups || []).filter(function (g) { return g.bukti && g.bukti.length > 0; });
    if (!validGroups.length) return [];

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
          linkUrl: resolveSafeHttpUrl(sh.resolveBuktiUrl(b))
        });
      });
    });

    await Promise.all(refs.map(function (r) { return sh.fetchAssetBase64(r); }));
    for (var fi = 0; fi < flatItems.length; fi++) {
      var raw = await sh.fetchAssetBase64(flatItems[fi].ref);
      flatItems[fi].imgData = await prepareDocxImage(raw);
    }

    var usableW = isLandscape ? 269 : 182;
    var cols = isLandscape ? 4 : 3;
    var gapMm = 3;
    var cardW = Math.floor((usableW - gapMm * (cols - 1)) / cols);
    var totalCardsAndGaps = cardW * cols + gapMm * (cols - 1);
    var extraMm = usableW - totalCardsAndGaps;
    var gridWidths = [];
    for (var c = 0; c < cols; c++) {
      if (c > 0) gridWidths.push(gapMm);
      gridWidths.push(c === cols - 1 ? (cardW + extraMm) : cardW);
    }

    var rows = [];
    for (var rStart = 0; rStart < flatItems.length; rStart += cols) {
      if (rStart > 0) {
        rows.push(new D.TableRow({
          height: { value: mm(3), rule: 'exact' },
          children: gridWidths.map(function (gw) {
            return makeStyledCell(D, { widthMm: gw, borders: NONE_BORDERS, padV: 0, padH: 0, children: [new D.Paragraph({ spacing: { before: 0, after: 0 }, children: [] })] });
          })
        }));
      }
      var cells = [];
      for (var ci = 0; ci < cols; ci++) {
        if (ci > 0) {
          cells.push(makeStyledCell(D, { widthMm: gapMm, borders: NONE_BORDERS, padV: 0, padH: 0, children: [new D.Paragraph({ children: [] })] }));
        }
        var it = flatItems[rStart + ci];
        var wMm = gridWidths[ci * 2];
        if (!it) {
          cells.push(makeStyledCell(D, { widthMm: wMm, borders: NONE_BORDERS, children: [new D.Paragraph({ children: [] })] }));
          continue;
        }
        var cardColor = it.linkUrl ? '0369A1' : 'CBD5E1';
        var cardBorder = { style: 'single', size: 6, color: cardColor };
        var headMeta = toDocText(it.heading).slice(0, 42);
        var cap = toDocText(it.b.label || it.b.fileName || ('Lampiran ' + it.idxInGroup)).slice(0, 32);

        var cardParas = [
          new D.Paragraph({
            shading: { fill: 'E2E8F0', type: D.ShadingType.CLEAR, color: 'auto' },
            spacing: { before: 20, after: 60 },
            children: [new D.TextRun({ text: ' ' + headMeta, bold: true, size: 13, color: '0F172A' })]
          })
        ];

        if (it.imgData) {
          var imgRun = makeImageRun(D, it.imgData, wMm - 6, 28, cap);
          cardParas.push(new D.Paragraph({
            alignment: D.AlignmentType.CENTER,
            spacing: { before: 40, after: 60 },
            children: [
              it.linkUrl
                ? new D.ExternalHyperlink({ link: it.linkUrl, children: [imgRun] })
                : imgRun
            ]
          }));
        } else if (it.linkUrl) {
          cardParas.push(new D.Paragraph({
            alignment: D.AlignmentType.CENTER,
            shading: { fill: 'EFF6FF', type: D.ShadingType.CLEAR, color: 'auto' },
            spacing: { before: 40, after: 30 },
            children: [new D.ExternalHyperlink({
              link: it.linkUrl,
              children: [new D.TextRun({ text: 'Buka Tautan Bukti', bold: true, size: 15, color: '0369A1', underline: {} })]
            })]
          }));
          cardParas.push(new D.Paragraph({
            alignment: D.AlignmentType.CENTER,
            shading: { fill: 'EFF6FF', type: D.ShadingType.CLEAR, color: 'auto' },
            spacing: { before: 0, after: 50, line: 220 },
            children: makeWrappedTextRuns(D, toDocText(it.linkUrl.replace(/^https?:\/\//i, '')), 32, { size: 11, color: '475569' })
          }));
        }

        cardParas.push(new D.Paragraph({
          alignment: D.AlignmentType.CENTER,
          spacing: { before: 20, after: 30 },
          children: [
            it.linkUrl
              ? new D.ExternalHyperlink({ link: it.linkUrl, children: [new D.TextRun({ text: cap, bold: true, size: 14, color: '0F172A' })] })
              : new D.TextRun({ text: cap, bold: true, size: 14, color: '0F172A' })
          ]
        }));

        cells.push(makeStyledCell(D, {
          widthMm: wMm,
          fill: 'F8FAFC',
          borders: { top: cardBorder, bottom: cardBorder, left: cardBorder, right: cardBorder },
          verticalAlign: D.VerticalAlign.TOP,
          padV: 40,
          padH: 45,
          children: cardParas
        }));
      }
      rows.push(new D.TableRow({ cantSplit: true, children: cells }));
    }

    var headingPara = new D.Paragraph({
      spacing: { before: 200, after: 100 },
      border: { bottom: { style: 'single', size: 8, color: '0F766E', space: 3 } },
      children: [new D.TextRun({ text: toDocText(sectionTitle || 'LAMPIRAN BUKTI FOTO KEGIATAN'), bold: true, size: 20, color: '0F766E' })]
    });

    var gridTable = new D.Table({
      width: { size: mm(usableW), type: D.WidthType.DXA },
      layout: D.TableLayoutType.FIXED,
      columnWidths: gridWidths.map(mm),
      borders: { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      rows: rows
    });

    return [headingPara, gridTable];
  }

  function buildFooter(D, isLandscape) {
    var usableW = isLandscape ? 269 : 182;
    var leftW = Math.round(usableW * 0.72);
    var rightW = usableW - leftW;
    var dateStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    return new D.Footer({
      children: [
        new D.Table({
          width: { size: mm(usableW), type: D.WidthType.DXA },
          layout: D.TableLayoutType.FIXED,
          columnWidths: [mm(leftW), mm(rightW)],
          borders: { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
          rows: [
            new D.TableRow({
              children: [
                makeStyledCell(D, {
                  widthMm: leftW,
                  borders: NONE_BORDERS,
                  padV: 0,
                  padH: 0,
                  children: [new D.Paragraph({
                    alignment: D.AlignmentType.LEFT,
                    children: [new D.TextRun({ text: 'Dicetak melalui SIGURU \u00b7 ' + dateStr, size: 16, color: '64748B' })]
                  })]
                }),
                makeStyledCell(D, {
                  widthMm: rightW,
                  borders: NONE_BORDERS,
                  padV: 0,
                  padH: 0,
                  children: [new D.Paragraph({
                    alignment: D.AlignmentType.RIGHT,
                    children: [
                      new D.TextRun({ text: 'Halaman ', size: 16, color: '64748B' }),
                      new D.TextRun({ children: [D.PageNumber.CURRENT], size: 16, color: '64748B' }),
                      new D.TextRun({ text: ' / ', size: 16, color: '64748B' }),
                      new D.TextRun({ children: [D.PageNumber.TOTAL_PAGES], size: 16, color: '64748B' })
                    ]
                  })]
                })
              ]
            })
          ]
        })
      ]
    });
  }

  function buildDocSection(D, children, isLandscape) {
    return {
      properties: {
        page: {
          size: {
            width: mm(210),
            height: mm(297),
            orientation: isLandscape ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT
          },
          margin: { top: mm(10), bottom: mm(12), left: mm(14), right: mm(14) }
        }
      },
      footers: { default: buildFooter(D, isLandscape) },
      children: children
    };
  }

  async function saveDocxDocument(D, doc, filename) {
    var blob = await D.Packer.toBlob(doc);
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { document.body.removeChild(a); } catch (e) {}
      try { URL.revokeObjectURL(url); } catch (e) {}
    }, 4000);
    return filename;
  }

  /* ==================== 1. DOCX REKAP ABSENSI MURID ==================== */
  async function generateRekapAbsenDocx(opts) {
    var D = await ensureDocxLibrary();
    var sh = shared();
    opts = opts || {};
    var rows = opts.rows || [];
    var settings = opts.settings || {};
    var filterSummary = opts.filterSummary || 'Semua Data';
    var teacherInfo = opts.teacherInfo || {};

    var children = await buildKopSuratBlocks(D, settings, false);
    children.push(new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 80, after: 40 },
      children: [new D.TextRun({ text: 'LAPORAN REKAPITULASI KEHADIRAN SISWA', bold: true, size: 24, color: '0F172A' })]
    }));
    children.push(new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 0, after: 40, line: 240 },
      children: makeWrappedTextRuns(D, toDocText(filterSummary), 82, { size: 17, color: '475569' })
    }));
    var sumberPara = buildSumberDataParagraph(D, settings.linkHasilAbsen, false);
    if (sumberPara) children.push(sumberPara);

    var summaryList = sh.summarizeAbsenByStudent(rows);
    var summaryBody = summaryList.length
      ? summaryList.map(function (s) {
          return [s.no, toDocText(s.nama), toDocText(s.kelas), s.Hadir, s.Sakit, s.Izin, s.Alpa, s.Dispen, s.pctText];
        })
      : [['-', 'Tidak ada data presensi.', '-', 0, 0, 0, 0, 0, '0%']];

    children.push(new D.Paragraph({
      spacing: { before: 100, after: 60 },
      children: [new D.TextRun({ text: '1. Ringkasan Persentase Kehadiran Per Siswa', bold: true, size: 19, color: '0F766E' })]
    }));
    children.push(buildDataTable(
      D,
      [9, 73, 22, 12, 12, 12, 12, 14, 16],
      ['No', 'Nama Siswa', 'Kelas', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Dispen', '% Hadir'],
      summaryBody,
      {
        headFontSize: 16,
        bodyFontSize: 15,
        boldCols: { 8: true },
        alignMap: {
          0: D.AlignmentType.CENTER, 2: D.AlignmentType.CENTER, 3: D.AlignmentType.CENTER,
          4: D.AlignmentType.CENTER, 5: D.AlignmentType.CENTER, 6: D.AlignmentType.CENTER,
          7: D.AlignmentType.CENTER, 8: D.AlignmentType.CENTER
        }
      }
    ));

    if (!opts.summaryOnly) {
      children.push(new D.Paragraph({
        spacing: { before: 180, after: 60 },
        children: [new D.TextRun({ text: '2. Rincian Histori Presensi Harian', bold: true, size: 19, color: '0F766E' })]
      }));
      var detailBody = rows.length
        ? rows.map(function (r, idx) {
            var dispMapel = (r._isAdapted && r._adaptedMapel) ? r._adaptedMapel : r.mapel;
            return [
              idx + 1,
              toDocText(r.nisn),
              toDocText(r.nama),
              toDocText(r.jk),
              toDocText(r.kelas),
              toDocText(r.tanggal),
              toDocText(r.keterangan),
              toDocText(dispMapel),
              toDocText((r.semester || '-') + ' ' + (r.tahunAjaran || ''))
            ];
          })
        : [['-', '-', 'Tidak ada rincian data.', '-', '-', '-', '-', '-', '-']];

      children.push(buildDataTable(
        D,
        [8, 21, 32, 8, 17, 19, 14, 37, 26],
        ['No', 'NISN', 'Nama Siswa', 'L/P', 'Kelas', 'Tanggal', 'Status', 'Mata Pelajaran', 'Smt / TA'],
        detailBody,
        {
          headFontSize: 15,
          bodyFontSize: 14,
          alignMap: { 0: D.AlignmentType.CENTER, 3: D.AlignmentType.CENTER, 4: D.AlignmentType.CENTER, 6: D.AlignmentType.CENTER }
        }
      ));
    }

    children.push(new D.Paragraph({ spacing: { before: 160, after: 0 }, children: [] }));
    children.push(await buildDualSignaturesTable(D, settings, teacherInfo, false));

    var doc = new D.Document({
      styles: { default: { document: { run: { font: 'Arial', size: 16, color: '0F172A' } } } },
      sections: [buildDocSection(D, children, false)]
    });
    return await saveDocxDocument(D, doc, 'Rekap_Absensi_SIGURU.docx');
  }

  /* ==================== 2. DOCX REKAP KEHADIRAN (PERINGKAT ALPA/SAKIT/IZIN/DISPEN) ==================== */
  async function generateRekapKehadiranDocx(opts) {
    var D = await ensureDocxLibrary();
    opts = opts || {};
    var rows = opts.rows || [];
    var settings = opts.settings || {};
    var filterSummary = opts.filterSummary || 'Semua Data';
    var categoryLabel = opts.categoryLabel || 'Semua (Alpa, Sakit, Izin, Dispen)';
    var teacherInfo = opts.teacherInfo || {};

    var children = await buildKopSuratBlocks(D, settings, false);
    children.push(new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 80, after: 30 },
      children: [new D.TextRun({ text: 'REKAPITULASI PERINGKAT KETIDAKHADIRAN SISWA', bold: true, size: 24, color: '0F172A' })]
    }));
    children.push(new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 0, after: 30 },
      children: [new D.TextRun({ text: 'Kategori: ' + toDocText(categoryLabel), bold: true, size: 18, color: '0F766E' })]
    }));
    children.push(new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 0, after: settings.linkHasilAbsen ? 40 : 120, line: 240 },
      children: makeWrappedTextRuns(D, toDocText(filterSummary), 82, { size: 16, color: '475569' })
    }));
    var sumberKehadiranPara = buildSumberDataParagraph(D, settings.linkHasilAbsen, false);
    if (sumberKehadiranPara) children.push(sumberKehadiranPara);

    var bodyRows = rows.length
      ? rows.map(function (r, idx) {
          return [
            idx + 1,
            toDocText(r.nisn || '-'),
            toDocText(r.nama || '-'),
            toDocText(r.kelas || '-'),
            toDocText(r.jk || '-'),
            Number(r.alpa || 0),
            Number(r.sakit || 0),
            Number(r.izin || 0),
            Number(r.dispen || 0)
          ];
        })
      : [['-', '-', 'Tidak ada data murid sesuai filter.', '-', '-', 0, 0, 0, 0]];

    children.push(buildDataTable(
      D,
      [10, 26, 52, 22, 12, 15, 15, 15, 15],
      ['No', 'NISN', 'Nama Siswa', 'Kelas', 'L/P', 'Alpa', 'Sakit', 'Izin', 'Dispen'],
      bodyRows,
      {
        headFontSize: 16,
        bodyFontSize: 15,
        boldCols: { 5: true },
        alignMap: {
          0: D.AlignmentType.CENTER, 3: D.AlignmentType.CENTER, 4: D.AlignmentType.CENTER,
          5: D.AlignmentType.CENTER, 6: D.AlignmentType.CENTER, 7: D.AlignmentType.CENTER, 8: D.AlignmentType.CENTER
        }
      }
    ));

    children.push(new D.Paragraph({ spacing: { before: 160, after: 0 }, children: [] }));
    children.push(await buildDualSignaturesTable(D, settings, teacherInfo, false));

    var doc = new D.Document({
      styles: { default: { document: { run: { font: 'Arial', size: 16, color: '0F172A' } } } },
      sections: [buildDocSection(D, children, false)]
    });
    return await saveDocxDocument(D, doc, 'Rekap_Kehadiran_Murid_SIGURU.docx');
  }

  /* ==================== 3. DOCX REKAP JURNAL MENGAJAR (LANDSCAPE) ==================== */
  async function generateRekapJurnalDocx(opts) {
    var D = await ensureDocxLibrary();
    var sh = shared();
    opts = opts || {};
    var rows = opts.rows || [];
    var settings = opts.settings || {};
    var filterSummary = opts.filterSummary || 'Semua Data';
    var effSummary = opts.effSummary || '';
    var teacherInfo = opts.teacherInfo || {};
    var sigMap = opts.signaturesMap || {};

    var children = await buildKopSuratBlocks(D, settings, true);
    children.push(new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 80, after: 30 },
      children: [new D.TextRun({ text: 'LAPORAN JURNAL KEGIATAN BELAJAR MENGAJAR (KBM)', bold: true, size: 24, color: '0F172A' })]
    }));
    var subText = toDocText(filterSummary) + (effSummary ? ('  |  ' + toDocText(effSummary)) : '');
    children.push(new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 0, after: 40, line: 240 },
      children: makeWrappedTextRuns(D, subText, 125, { size: 17, color: '475569' })
    }));
    var sumberPara = buildSumberDataParagraph(D, settings.linkHasilJurnal, true);
    if (sumberPara) children.push(sumberPara);

    var rowMeta = await sh.prepareJurnalRowMeta(rows, sigMap, teacherInfo);
    var preparedTtds = await Promise.all(rowMeta.map(function (m) {
      return m.ttdImg ? prepareDocxImage(m.ttdImg) : Promise.resolve(null);
    }));

    var bodyRows = rows.length
      ? rows.map(function (r, idx) {
          var meta = rowMeta[idx] || {};
          var bArr = meta.bArr || [];
          var buktiLabel = '-';
          if (meta.linkUrl) {
            buktiLabel = bArr.length > 1 ? ('Buka (' + bArr.length + ')') : 'Buka Link';
          } else if (bArr.length) {
            buktiLabel = bArr.length + ' file';
          }
          var ttdObj = preparedTtds[idx];
          return [
            idx + 1,
            toDocText(r.tanggal),
            toDocText(r.mapel),
            toDocText(r.kelas),
            toDocText(r.jamKe),
            toDocText(r.pertemuanKe),
            toDocText(r.modelPembelajaran),
            toDocText(r.materi),
            toDocText(r.muridTidakHadir || 'Nihil'),
            toDocText(r.ketuntasan),
            toDocText(r.namaGuru),
            { __linkText: buktiLabel, __linkUrl: meta.linkUrl || '' },
            ttdObj ? { __image: ttdObj, maxMmW: 16, maxMmH: 10 } : '-'
          ];
        })
      : [['-', '-', '-', '-', '-', '-', '-', 'Belum ada catatan jurnal.', '-', '-', '-', '-', '-']];

    children.push(buildDataTable(
      D,
      [8, 19, 28, 16, 12, 10, 24, 38, 32, 19, 26, 17, 20],
      ['No', 'Tanggal', 'Mata Pelajaran', 'Kelas', 'Jam', 'Pert.', 'Model', 'Materi Pembelajaran', 'Murid Tdk Hadir', 'Ketuntasan', 'Nama Guru', 'Bukti', 'TTD'],
      bodyRows,
      {
        headFontSize: 15,
        bodyFontSize: 14,
        alignMap: {
          0: D.AlignmentType.CENTER, 3: D.AlignmentType.CENTER, 4: D.AlignmentType.CENTER,
          5: D.AlignmentType.CENTER, 9: D.AlignmentType.CENTER, 11: D.AlignmentType.CENTER, 12: D.AlignmentType.CENTER
        }
      }
    ));

    var groups = rows.map(function (r) {
      return {
        heading: toDocText(r.tanggal) + ' | ' + toDocText(r.mapel) + ' (' + toDocText(r.kelas) + ') - ' + toDocText(r.namaGuru),
        bukti: Array.isArray(r.buktiList) ? r.buktiList : []
      };
    });
    var evidenceBlocks = await buildEvidenceGridBlocks(D, groups, 'LAMPIRAN DOKUMENTASI BUKTI KEGIATAN KBM', true);
    evidenceBlocks.forEach(function (blk) { children.push(blk); });

    children.push(new D.Paragraph({ spacing: { before: 160, after: 0 }, children: [] }));
    children.push(await buildDualSignaturesTable(D, settings, teacherInfo, true));

    var doc = new D.Document({
      styles: { default: { document: { run: { font: 'Arial', size: 15, color: '0F172A' } } } },
      sections: [buildDocSection(D, children, true)]
    });
    return await saveDocxDocument(D, doc, 'Rekap_Jurnal_KBM_SIGURU.docx');
  }

  /* ==================== 4. DOCX HASIL JURNAL MURID (LANDSCAPE) ==================== */
  async function generateRekapJurnalMuridDocx(opts) {
    var D = await ensureDocxLibrary();
    var sh = shared();
    opts = opts || {};
    var rows = opts.rows || [];
    var settings = opts.settings || {};
    var filterSummary = opts.filterSummary || 'Semua Data';
    var teacherInfo = opts.teacherInfo || {};

    var children = await buildKopSuratBlocks(D, settings, true);
    children.push(new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 80, after: 30 },
      children: [new D.TextRun({ text: 'LAPORAN JURNAL KESEHARIAN MURID', bold: true, size: 24, color: '0F172A' })]
    }));
    children.push(new D.Paragraph({
      alignment: D.AlignmentType.CENTER,
      spacing: { before: 0, after: 40, line: 240 },
      children: makeWrappedTextRuns(D, toDocText(filterSummary), 125, { size: 17, color: '475569' })
    }));
    var sumberPara = buildSumberDataParagraph(D, settings.linkHasilJurnalMurid, true);
    if (sumberPara) children.push(sumberPara);

    var bodyRows = rows.length
      ? rows.map(function (r, idx) {
          var bArr = Array.isArray(r.buktiList) ? r.buktiList : [];
          var linkUrl = bArr.length ? sh.resolveBuktiUrl(bArr[0]) : (r.bukti && /^https?:\/\//i.test(r.bukti) ? r.bukti.split(/[\n,]+/)[0].trim() : '');
          var buktiLabel = '-';
          if (linkUrl) {
            buktiLabel = bArr.length > 1 ? ('Buka (' + bArr.length + ')') : 'Buka Link';
          } else if (bArr.length) {
            buktiLabel = bArr.length + ' file';
          } else if (r.bukti) {
            buktiLabel = toDocText(r.bukti).slice(0, 20);
          }
          return [
            idx + 1,
            toDocText(r.tanggal),
            toDocText(r.tahunAjaran),
            toDocText(r.semester),
            toDocText(r.kelas),
            toDocText(r.namaPembuat),
            toDocText(r.ketidakhadiran || 'Hadir Semua'),
            toDocText(r.deskripsi),
            { __linkText: buktiLabel, __linkUrl: linkUrl || '' }
          ];
        })
      : [['-', '-', '-', '-', '-', '-', '-', 'Belum ada catatan jurnal murid.', '-']];

    children.push(buildDataTable(
      D,
      [9, 21, 20, 16, 20, 36, 42, 83, 22],
      ['No', 'Tanggal', 'TA', 'Semester', 'Kelas', 'Pembuat Jurnal', 'Ketidakhadiran', 'Deskripsi Jurnal', 'Bukti'],
      bodyRows,
      {
        headFontSize: 15,
        bodyFontSize: 14,
        alignMap: {
          0: D.AlignmentType.CENTER, 2: D.AlignmentType.CENTER, 3: D.AlignmentType.CENTER,
          4: D.AlignmentType.CENTER, 8: D.AlignmentType.CENTER
        }
      }
    ));

    var groups = rows.map(function (r) {
      return {
        heading: toDocText(r.tanggal) + ' | ' + toDocText(r.kelas) + ' - ' + toDocText(r.namaPembuat),
        bukti: Array.isArray(r.buktiList) ? r.buktiList : []
      };
    });
    var evidenceBlocks = await buildEvidenceGridBlocks(D, groups, 'LAMPIRAN DOKUMENTASI BUKTI KEGIATAN MURID', true);
    evidenceBlocks.forEach(function (blk) { children.push(blk); });

    children.push(new D.Paragraph({ spacing: { before: 160, after: 0 }, children: [] }));
    children.push(await buildDualSignaturesTable(D, settings, teacherInfo, true));

    var doc = new D.Document({
      styles: { default: { document: { run: { font: 'Arial', size: 15, color: '0F172A' } } } },
      sections: [buildDocSection(D, children, true)]
    });
    return await saveDocxDocument(D, doc, 'Hasil_Jurnal_Murid_SIGURU.docx');
  }

  global.DocxEngine = {
    generateRekapAbsenDocx: generateRekapAbsenDocx,
    generateRekapKehadiranDocx: generateRekapKehadiranDocx,
    generateRekapJurnalDocx: generateRekapJurnalDocx,
    generateRekapJurnalMuridDocx: generateRekapJurnalMuridDocx
  };
})(window);
