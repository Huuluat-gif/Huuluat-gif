(() => {
  'use strict';

  const encoder = new TextEncoder();

  // Precomputed IEEE 802.3 CRC-32 table
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function escapeXml(str) {
    return String(str ?? '')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function deflateRaw(bytes) {
    if (typeof CompressionStream === 'undefined' || bytes.length < 128) {
      return { data: bytes, method: 0 };
    }
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      const writePromise = writer.write(bytes).then(() => writer.close());
      const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      await writePromise;
      if (compressed.length > 0 && compressed.length < bytes.length) {
        return { data: compressed, method: 8 };
      }
    } catch {
      // Fall back safely to STORE (uncompressed) if deflate-raw is unsupported
    }
    return { data: bytes, method: 0 };
  }

  async function buildZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const now = new Date();
    const dosTime =
      ((now.getHours() & 0x1f) << 11) |
      ((now.getMinutes() & 0x3f) << 5) |
      ((now.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
      (((now.getMonth() + 1) & 0x0f) << 5) |
      (now.getDate() & 0x1f);

    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.name);
      const rawBytes =
        entry.data instanceof Uint8Array
          ? entry.data
          : encoder.encode(String(entry.data ?? ''));
      const crc = crc32(rawBytes);
      const compressed = entry.storeOnly
        ? { data: rawBytes, method: 0 }
        : await deflateRaw(rawBytes);
      const compBytes = compressed.data;
      const method = compressed.method;

      // Local File Header (30 bytes + name)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true); // version needed 2.0
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, method, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, compBytes.length, true);
      lv.setUint32(22, rawBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true); // extra length
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, compBytes);

      // Central Directory Header (46 bytes + name)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true); // version made by
      cv.setUint16(6, 20, true); // version needed
      cv.setUint16(8, 0x0800, true); // UTF-8 flag
      cv.setUint16(10, method, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, compBytes.length, true);
      cv.setUint32(24, rawBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true); // extra len
      cv.setUint16(32, 0, true); // comment len
      cv.setUint16(34, 0, true); // disk start
      cv.setUint16(36, 0, true); // internal attrs
      cv.setUint32(38, 0, true); // external attrs
      cv.setUint32(42, offset, true); // local header offset
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + compBytes.length;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const part of centralParts) centralSize += part.length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralOffset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], {
      type: 'application/epub+zip',
    });
  }

  async function tryFetchCover(coverUrl) {
    if (!coverUrl) return null;
    try {
      const res = await fetch(coverUrl, { mode: 'cors', cache: 'force-cache' });
      if (!res.ok) return null;
      const ct = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
      if (!ct.startsWith('image/') || ct.includes('svg')) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length < 1500 || bytes.length > 4 * 1024 * 1024) return null;
      const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      return { bytes, ext, mime };
    } catch {
      return null;
    }
  }

  function buildEpubStyle() {
    return [
      'body{font-family:Georgia,"Times New Roman",serif;line-height:1.72;margin:5% 6%;color:#1f1c18;}',
      'h1,h2{font-weight:700;line-height:1.3;margin:0 0 1em;text-align:center;}',
      'h1{font-size:1.45em;margin-top:0.4em;}',
      'p{margin:0 0 0.85em;text-indent:1.4em;text-align:justify;}',
      'p.first,p.meta{text-indent:0;}',
      '.titlepage{text-align:center;margin-top:18%;}',
      '.titlepage .author{font-size:1.05em;font-style:italic;margin-top:0.6em;opacity:0.8;}',
      '.titlepage .brand{font-size:0.82em;letter-spacing:0.12em;text-transform:uppercase;margin-top:3em;opacity:0.55;}',
      '.cover-wrap{text-align:center;margin:0;padding:0;}',
      '.cover-wrap img{max-width:100%;max-height:95vh;height:auto;}',
      'nav ol{padding-left:1.2em;}',
      'nav li{margin:0.45em 0;}',
    ].join('\n');
  }

  async function buildEpubBlob(payload) {
    const meta = payload.meta || {};
    const chapters = Array.isArray(payload.chapters) ? payload.chapters : [];
    const title = String(meta.title || 'Lowf Book').trim();
    const author = String(meta.author || 'Lowf Library').trim();
    const lang = String(meta.language || 'vi').trim().toLowerCase().startsWith('en') ? 'en' : 'vi';
    const uid = `urn:lowf:book:${String(meta.id || Date.now()).replace(/[^a-zA-Z0-9._-]/g, '-')}`;
    const modified = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    const cover = await tryFetchCover(meta.coverUrl);

    const entries = [];
    // 1. Mandatory uncompressed mimetype FIRST (EPUB 3 specification)
    entries.push({ name: 'mimetype', data: 'application/epub+zip', storeOnly: true });

    // 2. META-INF/container.xml
    entries.push({
      name: 'META-INF/container.xml',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
    });

    // 3. Stylesheet
    entries.push({ name: 'OEBPS/style.css', data: buildEpubStyle() });

    const manifestItems = [
      '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
      '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
      '<item id="css" href="style.css" media-type="text/css"/>',
    ];
    const spineItems = [];
    const navLinks = [];
    const ncxPoints = [];
    let playOrder = 1;

    // 4. Optional real cover page
    if (cover) {
      const coverFile = `cover.${cover.ext}`;
      entries.push({ name: `OEBPS/${coverFile}`, data: cover.bytes, storeOnly: true });
      entries.push({
        name: 'OEBPS/cover.xhtml',
        data: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><meta charset="utf-8"/><title>${escapeXml(title)}</title><link rel="stylesheet" href="style.css"/></head>
<body class="cover-wrap"><img src="${coverFile}" alt="${escapeXml(title)}"/></body>
</html>`,
      });
      manifestItems.push(
        `<item id="cover-image" href="${coverFile}" media-type="${cover.mime}" properties="cover-image"/>`,
        '<item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>'
      );
      spineItems.push('<itemref idref="cover-page"/>');
    }

    // 5. Title page
    entries.push({
      name: 'OEBPS/titlepage.xhtml',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><meta charset="utf-8"/><title>${escapeXml(title)}</title><link rel="stylesheet" href="style.css"/></head>
<body>
  <div class="titlepage">
    <h1>${escapeXml(title)}</h1>
    <p class="author meta">${escapeXml(author)}</p>
    ${meta.description ? `<p class="meta" style="margin-top:2em;font-size:0.92em;text-align:center;">${escapeXml(String(meta.description).slice(0, 600))}</p>` : ''}
    <p class="brand meta">Lowf Library · lowflibray.com</p>
  </div>
</body>
</html>`,
    });
    manifestItems.push('<item id="titlepage" href="titlepage.xhtml" media-type="application/xhtml+xml"/>');
    spineItems.push('<itemref idref="titlepage"/>');

    // 6. Chapters
    chapters.forEach((ch, idx) => {
      const num = String(idx + 1).padStart(3, '0');
      const id = `ch${num}`;
      const href = `${id}.xhtml`;
      const chTitle = String(ch?.title || `Chương ${idx + 1}`).trim();
      const paras = Array.isArray(ch?.paragraphs) ? ch.paragraphs : [];
      const bodyHtml = paras
        .map((p, pi) => {
          const text = String(p ?? '').trim();
          if (!text) return '';
          return `<p${pi === 0 ? ' class="first"' : ''}>${escapeXml(text)}</p>`;
        })
        .filter(Boolean)
        .join('\n');

      entries.push({
        name: `OEBPS/${href}`,
        data: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><meta charset="utf-8"/><title>${escapeXml(chTitle)}</title><link rel="stylesheet" href="style.css"/></head>
<body>
  <h2>${escapeXml(chTitle)}</h2>
  ${bodyHtml || '<p class="first"></p>'}
</body>
</html>`,
      });
      manifestItems.push(`<item id="${id}" href="${href}" media-type="application/xhtml+xml"/>`);
      spineItems.push(`<itemref idref="${id}"/>`);
      navLinks.push(`<li><a href="${href}">${escapeXml(chTitle)}</a></li>`);
      ncxPoints.push(
        `<navPoint id="nav-${num}" playOrder="${playOrder++}"><navLabel><text>${escapeXml(chTitle)}</text></navLabel><content src="${href}"/></navPoint>`
      );
    });

    // 7. EPUB 3 Navigation Document
    entries.push({
      name: 'OEBPS/nav.xhtml',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}">
<head><meta charset="utf-8"/><title>${escapeXml(title)}</title><link rel="stylesheet" href="style.css"/></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Mục lục</h1>
    <ol>
      ${navLinks.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`,
    });

    // 8. EPUB 2 NCX (for Kindle / legacy readers)
    entries.push({
      name: 'OEBPS/toc.ncx',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(uid)}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${escapeXml(title)}</text></docTitle>
  <navMap>
    ${ncxPoints.join('\n    ')}
  </navMap>
</ncx>`,
    });

    // 9. OPF Package Document
    entries.push({
      name: 'OEBPS/content.opf',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${escapeXml(uid)}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:language>${lang}</dc:language>
    <dc:publisher>Lowf Library</dc:publisher>
    <meta property="dcterms:modified">${modified}</meta>
    ${cover ? '<meta name="cover" content="cover-image"/>' : ''}
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`,
    });

    return buildZip(entries);
  }

  async function downloadEpub(payload) {
    const blob = await buildEpubBlob(payload);
    const filename = String(payload.filename || 'lowf-book.epub');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
    return { size: blob.size, filename };
  }

  window.LowfEpubExport = { buildEpubBlob, downloadEpub };
})();
