/**
 * Minimal Zero-Dependency Office Open XML (.pptx) Presentation Builder
 *
 * Generates standards-compliant 16:9 widescreen PowerPoint (.pptx) files
 * directly in the browser (compatible with PowerPoint, Google Slides, Keynote,
 * and LibreOffice Impress) using uncompressed ZIP (store method 0) + CRC32.
 */

const EMU_PER_INCH = 914400;
const SLIDE_W_IN = 13.333333;
const SLIDE_H_IN = 7.5;
const SLIDE_W_EMU = Math.round(SLIDE_W_IN * EMU_PER_INCH); // 12192000
const SLIDE_H_EMU = Math.round(SLIDE_H_IN * EMU_PER_INCH); // 6858000

const textEncoder = new TextEncoder();

// ---- CRC32 & Store-Method ZIP Writer ----

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBlob(entries) {
  // entries: Array<{ name: string, data: Uint8Array }>
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = textEncoder.encode(name);
    const crc = crc32(data);
    const size = data.length;

    // Local file header (30 bytes + name)
    const lh = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // compression: store
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x21, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra len
    new Uint8Array(lh, 30).set(nameBytes);

    localParts.push(new Uint8Array(lh), data);

    // Central directory header (46 bytes + name)
    const ch = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // store
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(ch, 46).set(nameBytes);

    centralParts.push(new Uint8Array(ch));
    offset += 30 + nameBytes.length + size;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}

// ---- XML Helpers ----

function xmlEsc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function inToEmu(inches) {
  return Math.round(inches * EMU_PER_INCH);
}

function cleanHex(hex) {
  return String(hex || "000000")
    .replace(/^#/, "")
    .toUpperCase()
    .slice(0, 6);
}

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(",")[1] || "";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

// ---- Slide Builder ----

class PptxSlide {
  constructor(bgHex = "060B17") {
    this.bgHex = cleanHex(bgHex);
    this.shapes = [];
    this.images = []; // { rId, mediaName, bytes }
    this._nextShapeId = 2;
  }

  addRect({ x, y, w, h, fill, border, borderPt = 1 }) {
    const id = this._nextShapeId++;
    const fillXml = fill
      ? `<a:solidFill><a:srgbClr val="${cleanHex(fill)}"/></a:solidFill>`
      : `<a:noFill/>`;
    const lnXml = border
      ? `<a:ln w="${Math.round(borderPt * 12700)}"><a:solidFill><a:srgbClr val="${cleanHex(
          border
        )}"/></a:solidFill></a:ln>`
      : `<a:ln><a:noFill/></a:ln>`;

    this.shapes.push(`
      <p:sp>
        <p:nvSpPr>
          <p:cNvPr id="${id}" name="Rect ${id}"/>
          <p:cNvSpPr/>
          <p:nvPr/>
        </p:nvSpPr>
        <p:spPr>
          <a:xfrm>
            <a:off x="${inToEmu(x)}" y="${inToEmu(y)}"/>
            <a:ext cx="${inToEmu(w)}" cy="${inToEmu(h)}"/>
          </a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 4000"/></a:avLst></a:prstGeom>
          ${fillXml}
          ${lnXml}
        </p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody>
      </p:sp>`);
  }

  addText({
    x,
    y,
    w,
    h,
    lines, // string | Array<{ text, size?, color?, bold?, font?, align?, spaceAfter? }>
    fill = null,
    border = null,
    valign = "t",
    pad = 0.06,
  }) {
    const id = this._nextShapeId++;
    const items = Array.isArray(lines) ? lines : [{ text: String(lines) }];
    const fillXml = fill
      ? `<a:solidFill><a:srgbClr val="${cleanHex(fill)}"/></a:solidFill>`
      : `<a:noFill/>`;
    const lnXml = border
      ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${cleanHex(
          border
        )}"/></a:solidFill></a:ln>`
      : `<a:ln><a:noFill/></a:ln>`;
    const padEmu = inToEmu(pad);

    const parasXml = items
      .map((item) => {
        const sz = Math.round((item.size || 12) * 100);
        const col = cleanHex(item.color || "F1F5F9");
        const bold = item.bold ? ` b="1"` : "";
        const font = xmlEsc(item.font || "Calibri");
        const algn = item.align || "l";
        const spcAft = item.spaceAfter
          ? `<a:spcAft><a:spcPts val="${Math.round(item.spaceAfter * 100)}"/></a:spcAft>`
          : "";
        return `
          <a:p>
            <a:pPr algn="${algn}">${spcAft}</a:pPr>
            <a:r>
              <a:rPr lang="en-US" sz="${sz}"${bold} dirty="0">
                <a:solidFill><a:srgbClr val="${col}"/></a:solidFill>
                <a:latin typeface="${font}"/>
              </a:rPr>
              <a:t>${xmlEsc(item.text)}</a:t>
            </a:r>
          </a:p>`;
      })
      .join("");

    this.shapes.push(`
      <p:sp>
        <p:nvSpPr>
          <p:cNvPr id="${id}" name="Text ${id}"/>
          <p:cNvSpPr txBox="1"/>
          <p:nvPr/>
        </p:nvSpPr>
        <p:spPr>
          <a:xfrm>
            <a:off x="${inToEmu(x)}" y="${inToEmu(y)}"/>
            <a:ext cx="${inToEmu(w)}" cy="${inToEmu(h)}"/>
          </a:xfrm>
          <a:prstGeom prst="${fill || border ? "roundRect" : "rect"}"><a:avLst/></a:prstGeom>
          ${fillXml}
          ${lnXml}
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" anchor="${valign}" lIns="${padEmu}" rIns="${padEmu}" tIns="${padEmu}" bIns="${padEmu}"/>
          <a:lstStyle/>
          ${parasXml}
        </p:txBody>
      </p:sp>`);
  }

  addImage({ x, y, w, h, dataUrl }, mediaAllocator) {
    const id = this._nextShapeId++;
    const mediaName = mediaAllocator();
    const rId = `rIdImg${this.images.length + 1}`;
    this.images.push({ rId, mediaName, bytes: dataUrlToBytes(dataUrl) });

    this.shapes.push(`
      <p:pic>
        <p:nvPicPr>
          <p:cNvPr id="${id}" name="Image ${id}"/>
          <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
          <p:nvPr/>
        </p:nvPicPr>
        <p:blipFill>
          <a:blip r:embed="${rId}"/>
          <a:stretch><a:fillRect/></a:stretch>
        </p:blipFill>
        <p:spPr>
          <a:xfrm>
            <a:off x="${inToEmu(x)}" y="${inToEmu(y)}"/>
            <a:ext cx="${inToEmu(w)}" cy="${inToEmu(h)}"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
      </p:pic>`);
  }

  addTable({
    x,
    y,
    colWidths, // inches[]
    rowHeight = 0.34,
    headerHeight = 0.38,
    headers, // string[]
    rows, // string[][]
    style = {},
  }) {
    const id = this._nextShapeId++;
    const totalW = colWidths.reduce((a, b) => a + b, 0);
    const totalH = headerHeight + rows.length * rowHeight;

    const headerBg = cleanHex(style.headerBg || "0F172A");
    const headerFg = cleanHex(style.headerFg || "F8FAFC");
    const rowBgEven = cleanHex(style.rowBgEven || "0C1427");
    const rowBgOdd = cleanHex(style.rowBgOdd || "111D36");
    const rowFg = cleanHex(style.rowFg || "E2E8F0");
    const borderCol = cleanHex(style.border || "1E293B");
    const fontSize = Math.round((style.fontSize || 9) * 100);
    const headerFontSize = Math.round((style.headerFontSize || 9) * 100);

    const gridColsXml = colWidths
      .map((cw) => `<a:gridCol w="${inToEmu(cw)}"/>`)
      .join("");

    const makeCell = (text, bg, fg, sz, bold = false, align = "l") => `
      <a:tc>
        <a:txBody>
          <a:bodyPr anchor="ctr" lIns="54000" rIns="54000" tIns="24000" bIns="24000"/>
          <a:lstStyle/>
          <a:p>
            <a:pPr algn="${align}"/>
            <a:r>
              <a:rPr lang="en-US" sz="${sz}"${bold ? ' b="1"' : ""} dirty="0">
                <a:solidFill><a:srgbClr val="${fg}"/></a:solidFill>
                <a:latin typeface="Calibri"/>
              </a:rPr>
              <a:t>${xmlEsc(text)}</a:t>
            </a:r>
          </a:p>
        </a:txBody>
        <a:tcPr anchor="ctr">
          <a:lnL w="6350"><a:solidFill><a:srgbClr val="${borderCol}"/></a:solidFill></a:lnL>
          <a:lnR w="6350"><a:solidFill><a:srgbClr val="${borderCol}"/></a:solidFill></a:lnR>
          <a:lnT w="6350"><a:solidFill><a:srgbClr val="${borderCol}"/></a:solidFill></a:lnT>
          <a:lnB w="6350"><a:solidFill><a:srgbClr val="${borderCol}"/></a:solidFill></a:lnB>
          <a:solidFill><a:srgbClr val="${bg}"/></a:solidFill>
        </a:tcPr>
      </a:tc>`;

    const headerRowXml = `
      <a:tr h="${inToEmu(headerHeight)}">
        ${headers
          .map((h) => makeCell(h, headerBg, headerFg, headerFontSize, true))
          .join("")}
      </a:tr>`;

    const dataRowsXml = rows
      .map((row, rIdx) => {
        const bg = rIdx % 2 === 0 ? rowBgEven : rowBgOdd;
        return `
          <a:tr h="${inToEmu(rowHeight)}">
            ${row
              .map((cell, cIdx) =>
                makeCell(
                  cell,
                  bg,
                  rowFg,
                  fontSize,
                  cIdx === 1,
                  cIdx === row.length - 1 ? "ctr" : "l"
                )
              )
              .join("")}
          </a:tr>`;
      })
      .join("");

    this.shapes.push(`
      <p:graphicFrame>
        <p:nvGraphicFramePr>
          <p:cNvPr id="${id}" name="Table ${id}"/>
          <p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr>
          <p:nvPr/>
        </p:nvGraphicFramePr>
        <p:xfrm>
          <a:off x="${inToEmu(x)}" y="${inToEmu(y)}"/>
          <a:ext cx="${inToEmu(totalW)}" cy="${inToEmu(totalH)}"/>
        </p:xfrm>
        <a:graphic>
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
            <a:tbl>
              <a:tblPr firstRow="1" bandRow="1"/>
              <a:tblGrid>${gridColsXml}</a:tblGrid>
              ${headerRowXml}
              ${dataRowsXml}
            </a:tbl>
          </a:graphicData>
        </a:graphic>
      </p:graphicFrame>`);
  }

  toXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
       xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg>
      <p:bgPr>
        <a:solidFill><a:srgbClr val="${this.bgHex}"/></a:solidFill>
        <a:effectLst/>
      </p:bgPr>
    </p:bg>
    <p:spTree>
      <p:nvGrpSpPr>
        <p:cNvPr id="1" name=""/>
        <p:cNvGrpSpPr/>
        <p:nvPr/>
      </p:nvGrpSpPr>
      <p:grpSpPr>
        <a:xfrm>
          <a:off x="0" y="0"/><a:ext cx="0" cy="0"/>
          <a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/>
        </a:xfrm>
      </p:grpSpPr>
      ${this.shapes.join("\n")}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
  }

  toRelsXml() {
    const imgRels = this.images
      .map(
        (img) =>
          `<Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${img.mediaName}"/>`
      )
      .join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  ${imgRels}
</Relationships>`;
  }
}

// ---- Presentation Container ----

export class PptxPresentation {
  constructor() {
    this.slides = [];
    this._mediaCounter = 1;
  }

  addSlide(bgHex = "060B17") {
    const slide = new PptxSlide(bgHex);
    this.slides.push(slide);
    return slide;
  }

  allocateMediaName() {
    return `image${this._mediaCounter++}.png`;
  }

  buildBlob() {
    const entries = [];
    const addTextEntry = (name, xml) =>
      entries.push({ name, data: textEncoder.encode(xml) });

    // [Content_Types].xml
    const slideOverrides = this.slides
      .map(
        (_, i) =>
          `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
      )
      .join("");

    addTextEntry(
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideOverrides}
</Types>`
    );

    // _rels/.rels
    addTextEntry(
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
    );

    // ppt/presentation.xml
    const sldIdLst = this.slides
      .map((_, i) => `<p:sldId id="${256 + i}" r:id="rIdSld${i + 1}"/>`)
      .join("");

    addTextEntry(
      "ppt/presentation.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
                xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdLst}</p:sldIdLst>
  <p:sldSz cx="${SLIDE_W_EMU}" cy="${SLIDE_H_EMU}" type="screen16x9"/>
  <p:notesSz cx="${SLIDE_H_EMU}" cy="${SLIDE_W_EMU}"/>
</p:presentation>`
    );

    // ppt/_rels/presentation.xml.rels
    const sldRels = this.slides
      .map(
        (_, i) =>
          `<Relationship Id="rIdSld${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
      )
      .join("");

    addTextEntry(
      "ppt/_rels/presentation.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdMaster1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rIdTheme1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
  ${sldRels}
</Relationships>`
    );

    // Minimal Slide Master, Slide Layout & Theme
    addTextEntry(
      "ppt/slideMasters/slideMaster1.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
             xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
             xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rIdLayout1"/></p:sldLayoutIdLst>
</p:sldMaster>`
    );

    addTextEntry(
      "ppt/slideMasters/_rels/slideMaster1.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rIdTheme1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
    );

    addTextEntry(
      "ppt/slideLayouts/slideLayout1.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
             xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
             xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
             type="blank" preserve="1">
  <p:cSld name="Blank">
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`
    );

    addTextEntry(
      "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdMaster1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
    );

    addTextEntry(
      "ppt/theme/theme1.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="FullMoonTheatre">
  <a:themeElements>
    <a:clrScheme name="FullMoon">
      <a:dk1><a:srgbClr val="0F172A"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2>
      <a:lt2><a:srgbClr val="F1F5F9"/></a:lt2>
      <a:accent1><a:srgbClr val="FBBF24"/></a:accent1>
      <a:accent2><a:srgbClr val="38BDF8"/></a:accent2>
      <a:accent3><a:srgbClr val="34D399"/></a:accent3>
      <a:accent4><a:srgbClr val="E879F9"/></a:accent4>
      <a:accent5><a:srgbClr val="FB923C"/></a:accent5>
      <a:accent6><a:srgbClr val="94A3B8"/></a:accent6>
      <a:hlink><a:srgbClr val="38BDF8"/></a:hlink>
      <a:folHlink><a:srgbClr val="A78BFA"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Standard">
      <a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Standard">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`
    );

    // Slides & media
    this.slides.forEach((slide, idx) => {
      const num = idx + 1;
      addTextEntry(`ppt/slides/slide${num}.xml`, slide.toXml());
      addTextEntry(`ppt/slides/_rels/slide${num}.xml.rels`, slide.toRelsXml());
      for (const img of slide.images) {
        entries.push({ name: `ppt/media/${img.mediaName}`, data: img.bytes });
      }
    });

    return buildZipBlob(entries);
  }
}
