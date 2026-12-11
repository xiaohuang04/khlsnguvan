import crypto from "node:crypto";

function normalizeSupabaseUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    if (u.hostname === "supabase.com" || u.hostname === "app.supabase.com") {
      const m = u.pathname.match(/\/project\/([a-z0-9]+)/i);
      if (m) return `https://${m[1]}.supabase.co`;
    }
    return u.origin;
  } catch {
    return s.replace(/\/+$/, "");
  }
}

const SUPABASE_URL = normalizeSupabaseUrl(process.env.SUPABASE_URL);
const SUPABASE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

const ALLOWED_PHOTO_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".jfif"]);
const ALLOWED_DOC_EXT = new Set([
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
  ".txt", ".md", ".csv", ".zip", ".rar", ".jpg", ".jpeg", ".png", ".webp",
]);

/* -------------------- Helpers -------------------- */
function getRealtimeSchoolYearInfo() {
  // Vietnam timezone UTC+7
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const day = now.getUTCDate();

  const startY = month > 9 || (month === 9 && day >= 5) ? year : year - 1;
  const currentYear = `${startY} - ${startY + 1}`;
  const isSem1 = month > 9 || (month === 9 && day >= 5) || (month === 1 && day <= 15);
  const currentSem = isSem1 ? "Học kỳ I" : "Học kỳ II";

  const baseStart = Math.min(2023, startY);
  const years = [];
  for (let y = startY; y >= baseStart; y--) {
    years.push(`${y} - ${y + 1}`);
  }
  return {
    current_school_year: currentYear,
    current_semester: currentSem,
    available_school_years: years,
  };
}

function stripAccents(str) {
  return String(str || "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

function makeSchoolUsername(schoolName, existingSet) {
  const cleaned = String(schoolName || "")
    .trim()
    .replace(/^(trường|truong)\s+/i, "")
    .replace(/\bchuyên\b|\bchuyen\b/gi, "");
  const words = stripAccents(cleaned).toLowerCase().match(/[a-z0-9]+/g) || [];
  const base = words.length ? words.join("").slice(0, 24) : "truongdn";

  let cand = base;
  let n = 2;
  while (existingSet.has(cand)) {
    cand = `${base}${n}`;
    n += 1;
  }
  existingSet.add(cand);
  return cand;
}

function hashPassword(password, salt = null) {
  const s = salt || crypto.randomBytes(16).toString("hex");
  const dk = crypto.pbkdf2Sync(String(password), s, 100000, 32, "sha256");
  return `${s}$${dk.toString("hex")}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes("$")) return false;
  const [salt, hexHash] = stored.split("$", 2);
  if (!salt || !hexHash) return false;
  const dk = crypto.pbkdf2Sync(String(password), salt, 100000, 32, "sha256");
  const expected = Buffer.from(hexHash, "hex");
  if (dk.length !== expected.length) return false;
  return crypto.timingSafeEqual(dk, expected);
}

function sanitizeFilename(filename) {
  const raw = String(filename || "file").split(/[\\/]/).pop() || "file";
  const dot = raw.lastIndexOf(".");
  const ext = dot > 0 ? raw.slice(dot).toLowerCase() : "";
  const stem = dot > 0 ? raw.slice(0, dot) : raw;
  const asciiStem = stripAccents(stem)
    .replace(/[^a-zA-Z0-9_\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 56) || "file";
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  const rand = crypto.randomBytes(3).toString("hex");
  return `${stamp}_${rand}_${asciiStem}${ext}`;
}

function getExt(filename) {
  const raw = String(filename || "");
  const dot = raw.lastIndexOf(".");
  return dot > 0 ? raw.slice(dot).toLowerCase() : "";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sendJson(res, data, status = 200, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

function sendHtml(res, htmlStr, status = 200) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(htmlStr);
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const chunks = [];
  for await (const ch of req) chunks.push(ch);
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/* -------------------- Supabase REST & Storage Client (Zero Dependencies) -------------------- */
function sbHeaders(extra = {}) {
  const h = { apikey: SUPABASE_KEY, ...extra };
  if (SUPABASE_KEY && !SUPABASE_KEY.startsWith("sb_secret_")) {
    h.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  return h;
}

async function sbQuery(table, query = "", { method = "GET", body = null, prefer = null } = {}) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Thiếu cấu hình SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trên Vercel.");
  }
  const url = `${SUPABASE_URL}/rest/v1/${table}${query ? `?${query}` : ""}`;
  const headers = sbHeaders({ "Content-Type": "application/json" });
  if (prefer) headers.Prefer = prefer;
  const resp = await fetch(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!resp.ok) {
    const msg =
      (parsed && typeof parsed === "object" && (parsed.message || parsed.error || parsed.details)) ||
      `Supabase error (${resp.status})`;
    const err = new Error(msg);
    err.status = resp.status;
    err.code = parsed && parsed.code;
    throw err;
  }
  return parsed;
}

async function sbCreateSignedUpload(bucket, objectPath) {
  const url = `${SUPABASE_URL}/storage/v1/object/upload/sign/${bucket}/${objectPath}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: sbHeaders({ "Content-Type": "application/json", "x-upsert": "true" }),
    body: JSON.stringify({}),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.url) {
    throw new Error(data.message || data.error || `Không thể tạo link tải lên bucket '${bucket}'.`);
  }
  const signedUrl = data.url.startsWith("http")
    ? data.url
    : `${SUPABASE_URL}/storage/v1${data.url.startsWith("/") ? "" : "/"}${data.url}`;
  const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${objectPath}`;
  return { signedUrl, publicUrl, token: data.token || "" };
}

async function sbUploadDirectBuffer(bucket, objectPath, buffer, contentType) {
  const url = `${SUPABASE_URL}/storage/v1/object/${bucket}/${objectPath}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: sbHeaders({
      "Content-Type": contentType || "application/octet-stream",
      "x-upsert": "true",
    }),
    body: buffer,
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    throw new Error(`Tải tệp lên Supabase Storage thất bại (${resp.status}): ${txt.slice(0, 140)}`);
  }
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${objectPath}`;
}

async function sbListBucketStats(bucket) {
  try {
    const resp = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${bucket}`, {
      method: "POST",
      headers: sbHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefix: "", limit: 1000, offset: 0 }),
    });
    const arr = await resp.json().catch(() => []);
    if (!resp.ok || !Array.isArray(arr)) return { count: 0, bytes: 0 };
    let count = 0;
    let bytes = 0;
    for (const item of arr) {
      if (item && item.id) {
        count += 1;
        bytes += Number((item.metadata && item.metadata.size) || 0);
      }
    }
    return { count, bytes };
  } catch {
    return { count: 0, bytes: 0 };
  }
}

async function sbDeleteStorageByPublicUrl(publicUrl) {
  if (!publicUrl || !SUPABASE_URL) return;
  const prefix = `${SUPABASE_URL}/storage/v1/object/public/`;
  if (!publicUrl.startsWith(prefix)) return;
  const rest = publicUrl.slice(prefix.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return;
  const bucket = rest.slice(0, slash);
  const objPath = decodeURIComponent(rest.slice(slash + 1));
  try {
    await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: sbHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: [objPath] }),
    });
  } catch {
    // non-fatal
  }
}

async function logAction(user, action, detail = "") {
  try {
    await sbQuery("audit_logs", "", {
      method: "POST",
      body: {
        user_name: user.full_name,
        user_role: user.role,
        action,
        detail,
      },
    });
  } catch {
    // non-fatal
  }
}

/* -------------------- Auth Helper -------------------- */
function extractToken(req) {
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  const cookieHeader = req.headers.cookie || "";
  const m = cookieHeader.match(/(?:^|;\s*)nv_hls_token=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

async function getCurrentUser(req) {
  const token = extractToken(req);
  if (!token) return null;
  // Fast single-RTT joined lookup via PostgREST FK embedding (sessions -> users -> schools)
  try {
    const joined = await sbQuery(
      "sessions",
      `token=eq.${encodeURIComponent(token)}&select=user_id,users(id,username,full_name,role,title,email,school_id,active,schools(code,name,short_name,cluster,district,address,contact_name,bio,avatar_url,avatar_color))&limit=1`
    );
    if (!joined || !joined.length) return null;
    const rawU = joined[0].users;
    const uRow = Array.isArray(rawU) ? rawU[0] : rawU;
    if (!uRow || !uRow.active) return null;
    const scRaw = uRow.schools;
    const sc = Array.isArray(scRaw) ? scRaw[0] : scRaw;
    const u = {
      id: uRow.id,
      username: uRow.username,
      full_name: uRow.full_name,
      role: uRow.role,
      title: uRow.title,
      email: uRow.email,
      school_id: uRow.school_id,
    };
    if (sc) {
      u.school_code = sc.code;
      u.school_name = sc.name;
      u.school_short_name = sc.short_name;
      u.school_cluster = sc.cluster;
      u.district = sc.district;
      u.school_address = sc.address;
      u.contact_name = sc.contact_name;
      u.bio = sc.bio;
      u.avatar_url = sc.avatar_url;
      u.avatar_color = sc.avatar_color;
    }
    return u;
  } catch {
    // Fallback if PostgREST relationship cache is cold
    const sessions = await sbQuery("sessions", `token=eq.${encodeURIComponent(token)}&select=user_id&limit=1`);
    if (!sessions || !sessions.length) return null;
    const uid = sessions[0].user_id;
    const users = await sbQuery(
      "users",
      `id=eq.${uid}&active=eq.1&select=id,username,full_name,role,title,email,school_id&limit=1`
    );
    if (!users || !users.length) return null;
    const u = users[0];
    if (u.school_id) {
      const scs = await sbQuery(
        "schools",
        `id=eq.${u.school_id}&select=code,name,short_name,cluster,district,address,contact_name,bio,avatar_url,avatar_color&limit=1`
      );
      if (scs && scs.length) {
        const sc = scs[0];
        u.school_code = sc.code;
        u.school_name = sc.name;
        u.school_short_name = sc.short_name;
        u.school_cluster = sc.cluster;
        u.district = sc.district;
        u.school_address = sc.address;
        u.contact_name = sc.contact_name;
        u.bio = sc.bio;
        u.avatar_url = sc.avatar_url;
        u.avatar_color = sc.avatar_color;
      }
    }
    return u;
  }
}

/* -------------------- Document Multi-File + Google Drive Helpers -------------------- */
function parseDocFiles(doc) {
  if (!doc) return [];
  const rawUrl = String(doc.file_url || "").trim();
  if (rawUrl.startsWith("[")) {
    try {
      const arr = JSON.parse(rawUrl);
      if (Array.isArray(arr)) {
        return arr
          .filter((x) => x && x.url)
          .map((x) => ({
            name: String(x.name || "Tệp đính kèm"),
            url: String(x.url),
            size: Number(x.size || 0),
          }));
      }
    } catch {}
  }
  if (rawUrl) {
    return [{ name: String(doc.file_name || "Tệp đính kèm"), url: rawUrl, size: Number(doc.file_size || 0) }];
  }
  return [];
}

function serializeDocFiles(files) {
  const clean = (Array.isArray(files) ? files : [])
    .filter((x) => x && x.url)
    .map((x) => ({
      name: String(x.name || "Tệp đính kèm").trim(),
      url: String(x.url).trim(),
      size: Number(x.size || 0),
    }));
  if (!clean.length) return { file_name: "", file_url: "", file_size: 0, files: [] };
  if (clean.length === 1) {
    return { file_name: clean[0].name, file_url: clean[0].url, file_size: clean[0].size, files: clean };
  }
  const totalSize = clean.reduce((s, f) => s + f.size, 0);
  return {
    file_name: `${clean[0].name} (+${clean.length - 1} tệp)`,
    file_url: JSON.stringify(clean),
    file_size: totalSize,
    files: clean,
  };
}

function getDriveEmbedUrl(url) {
  const u = String(url || "").trim();
  if (!/^https?:\/\//i.test(u)) return null;
  const mFile = u.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (mFile) return `https://drive.google.com/file/d/${mFile[1]}/preview`;
  const mOpen = u.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/);
  if (mOpen) return `https://drive.google.com/file/d/${mOpen[1]}/preview`;
  const mFolder = u.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/);
  if (mFolder) return `https://drive.google.com/embeddedfolderview?id=${mFolder[1]}#list`;
  const mDoc = u.match(/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/);
  if (mDoc) return `https://docs.google.com/${mDoc[1]}/d/${mDoc[2]}/preview`;
  return null;
}

function getDirectDownloadUrl(fileUrl, fileName = "tailieu") {
  const u = String(fileUrl || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) {
    const mFile = u.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (mFile) return `https://drive.google.com/uc?export=download&id=${mFile[1]}`;
    const mOpen = u.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/);
    if (mOpen) return `https://drive.google.com/uc?export=download&id=${mOpen[1]}`;
    const mDoc = u.match(/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/);
    if (mDoc) {
      const fmtMap = { document: "docx", spreadsheets: "xlsx", presentation: "pptx" };
      return `https://docs.google.com/${mDoc[1]}/d/${mDoc[2]}/export?format=${fmtMap[mDoc[1]]}`;
    }
    // Supabase Storage public URLs support `?download=<filename>` natively!
    if (SUPABASE_URL && u.startsWith(`${SUPABASE_URL}/storage/v1/object/public/`)) {
      const sep = u.includes("?") ? "&" : "?";
      return `${u}${sep}download=${encodeURIComponent(fileName || "tailieu")}`;
    }
    return u;
  }
  return `${u}?download=1&name=${encodeURIComponent(fileName || "tailieu")}`;
}

function parseDriveLinksArray(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const url = String(item.url || "").trim();
    if (!/^https?:\/\//i.test(url)) continue;
    let name = String(item.name || "").trim();
    if (!name) {
      if (url.includes("docs.google.com/document")) name = "Tài liệu Google Docs";
      else if (url.includes("docs.google.com/spreadsheets")) name = "Bảng tính Google Sheets";
      else if (url.includes("docs.google.com/presentation")) name = "Bài trình chiếu Google Slides";
      else if (url.includes("drive.google.com/drive/folders")) name = "Thư mục Google Drive";
      else name = "Tài liệu đính kèm";
    }
    out.push({ name, url, size: 0 });
  }
  return out;
}

/* -------------------- Inline & Standalone Document Viewer HTML -------------------- */
function buildDocViewerHtml(doc, activeIdx = 0, embedded = false) {
  const title = escapeHtml(doc.title || "Xem tài liệu");
  const summary = escapeHtml(doc.summary || "");
  const content = escapeHtml(doc.content || "");
  const schoolName = escapeHtml(doc.school_name || doc.uploaded_by_name || "");
  const category = escapeHtml(doc.category || "");
  const schoolYear = escapeHtml(doc.school_year || "");
  const files = parseDocFiles(doc);
  const idx = files.length ? Math.max(0, Math.min(Number(activeIdx) || 0, files.length - 1)) : 0;
  const activeFile = files[idx] || null;
  const fileName = activeFile ? activeFile.name : "";
  const fileUrl = activeFile ? activeFile.url : "";
  const ext = getExt(fileName);

  let viewerBody = "";
  let dlHref = "";
  if (fileUrl) {
    const driveEmbed = getDriveEmbedUrl(fileUrl);
    dlHref = getDirectDownloadUrl(fileUrl, fileName);
    if (driveEmbed) {
      viewerBody = `<iframe class="pdf-frame" src="${escapeHtml(driveEmbed)}" allow="autoplay"></iframe>`;
    } else if (ext === ".pdf") {
      viewerBody = `<iframe class="pdf-frame" src="${escapeHtml(fileUrl)}"></iframe>`;
    } else if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".jfif"].includes(ext)) {
      viewerBody = `<div class="img-wrap"><img src="${escapeHtml(fileUrl)}" alt="${escapeHtml(fileName)}" /></div>`;
    } else if ([".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx"].includes(ext) && /^https?:\/\//i.test(fileUrl)) {
      const officeUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fileUrl)}`;
      viewerBody = `<iframe class="pdf-frame" src="${escapeHtml(officeUrl)}"></iframe>`;
    } else {
      viewerBody = `
        <div class="sheet">
          <div class="meta-line">${category} • Năm học ${schoolYear} • ${schoolName}</div>
          <h1>${title}</h1>
          <div class="file-banner">
            <div><strong>Tệp đính kèm:</strong> ${escapeHtml(fileName)}</div>
            <a class="btn-dl" href="${escapeHtml(dlHref)}" target="_blank" rel="noopener">⬇ Tải tệp về máy</a>
          </div>
          ${summary ? `<p class="summary"><strong>Tóm tắt:</strong> ${summary}</p>` : ""}
          <pre class="doc-text">${content || "Nhấn nút ở trên để tải tệp đính kèm về máy."}</pre>
        </div>`;
    }
  } else {
    viewerBody = `
      <div class="sheet">
        <div class="meta-line">${category} • Năm học ${schoolYear} • ${schoolName}</div>
        <h1>${title}</h1>
        ${summary ? `<p class="summary"><strong>Tóm tắt:</strong> ${summary}</p>` : ""}
        <pre class="doc-text">${content || "(Chưa có nội dung văn bản chi tiết.)"}</pre>
      </div>`;
  }

  const showTopbar = Boolean(fileUrl) && !embedded;
  let tabsBar = "";
  if (showTopbar) {
    const leftHtml =
      files.length > 1
        ? files
            .map(
              (f, i) =>
                `<a class="file-tab ${i === idx ? "active" : ""}" href="/doc-viewer/${doc.id}?file=${i}" title="${escapeHtml(f.name)}">${i + 1}. ${escapeHtml(f.name)}</a>`
            )
            .join("")
        : `<span class="file-title-pill" title="${escapeHtml(fileName)}">${escapeHtml(fileName)}</span>`;
    const dlBtn = dlHref
      ? `<a class="top-dl-btn" href="${escapeHtml(dlHref)}" download="${escapeHtml(fileName)}" title="Tải xuống trực tiếp">⬇ Tải xuống</a>`
      : "";
    tabsBar = `<nav class="file-tabs"><div class="file-tabs-left">${leftHtml}</div>${dlBtn}</nav>`;
  }

  const vhOffset = showTopbar ? "48px" : "0px";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} – Kho học liệu số môn Ngữ văn cấp THPT thành phố Đà Nẵng</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=1" />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; font-family: "Be Vietnam Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0f1b33; color: #0f1b33; }
    body.text-only { background: #f4f8ff; }
    .file-tabs { position: sticky; top: 0; z-index: 20; height: 48px; background: #1e293b; border-bottom: 1px solid #334155; padding: 0 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .file-tabs-left { display: flex; align-items: center; gap: 6px; overflow-x: auto; min-width: 0; flex: 1; }
    .file-title-pill { color: #f8fafc; font-size: 0.86rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .file-tab { flex-shrink: 0; max-width: 280px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 6px 13px; border-radius: 7px; font-size: 0.8rem; font-weight: 600; color: #cbd5e1; text-decoration: none; }
    .file-tab:hover { background: #334155; color: #ffffff; }
    .file-tab.active { background: #1e5bd8; color: #fff; }
    .top-dl-btn { flex-shrink: 0; background: #1e5bd8; color: #ffffff; text-decoration: none; padding: 7px 14px; border-radius: 8px; font-size: 0.82rem; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; }
    .top-dl-btn:hover { background: #2f6df0; }
    .btn-dl { background: #1e5bd8; color: #fff; text-decoration: none; padding: 9px 16px; border-radius: 8px; font-size: 0.85rem; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; }
    .btn-dl:hover { background: #1747b0; }
    .pdf-frame { display: block; width: 100%; height: calc(100vh - ${vhOffset}); border: none; background: #1e293b; }
    .img-wrap { width: 100%; min-height: calc(100vh - ${vhOffset}); display: grid; place-items: center; padding: 20px; background: #0f1b33; }
    .img-wrap img { max-width: 100%; max-height: calc(100vh - ${showTopbar ? "88px" : "40px"}); border-radius: 8px; }
    .sheet { max-width: 860px; width: calc(100% - 32px); margin: 32px auto; background: #ffffff; border: 1px solid #d5e1f3; border-radius: 14px; padding: 34px 38px; }
    .meta-line { font-size: 0.8rem; font-weight: 700; color: #1e5bd8; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 10px; }
    .sheet h1 { margin: 0 0 18px; font-size: 1.55rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.35; color: #0f1b33; }
    .file-banner { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 14px 16px; background: #eef4ff; border: 1px solid #dbe8ff; border-radius: 10px; margin-bottom: 18px; font-size: 0.9rem; }
    .summary { background: #f2f9ff; border-left: 3px solid #0284c7; padding: 12px 15px; border-radius: 6px; font-size: 0.92rem; color: #243350; }
    .doc-text { white-space: pre-wrap; font-family: inherit; font-size: 0.96rem; line-height: 1.85; color: #243350; margin: 18px 0 0; }
    @media (max-width: 640px) {
      .file-tabs { height: 46px; padding: 0 10px; gap: 8px; }
      .file-title-pill { font-size: 0.78rem; }
      .file-tab { max-width: 170px; padding: 5px 10px; font-size: 0.74rem; }
      .top-dl-btn { padding: 6px 10px; font-size: 0.76rem; }
      .sheet { width: calc(100% - 20px); margin: 14px auto; padding: 18px 16px; border-radius: 12px; }
      .sheet h1 { font-size: 1.2rem; }
      .doc-text { font-size: 0.9rem; line-height: 1.7; }
    }
  </style>
</head>
<body class="${fileUrl ? "" : "text-only"}">
  ${tabsBar}
  ${viewerBody}
</body>
</html>`;
}

/* ==================== MAIN HANDLER ==================== */
export default async function handler(req, res) {
  try {
    const u = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const path = u.pathname;
    const method = req.method || "GET";

    /* -------------------- GET -------------------- */
    if (method === "GET") {
      const mViewer = path.match(/^\/doc-viewer\/(\d+)$/);
      if (mViewer) {
        const user = await getCurrentUser(req);
        if (!user) {
          return sendHtml(
            res,
            "<!DOCTYPE html><html lang='vi'><body style='font-family:sans-serif;padding:40px;text-align:center;'><h2>Vui lòng đăng nhập để xem tài liệu</h2><p><a href='/'>Quay lại trang chủ</a></p></body></html>",
            401
          );
        }
        const rows = await sbQuery("documents", `id=eq.${mViewer[1]}&limit=1`);
        if (!rows || !rows.length) return sendHtml(res, "<h3>Không tìm thấy tài liệu.</h3>", 404);
        const fileIdx = Number(u.searchParams.get("file") || 0);
        const embedded = ["1", "true", "yes"].includes(String(u.searchParams.get("embed") || "").toLowerCase());
        return sendHtml(res, buildDocViewerHtml(rows[0], fileIdx, embedded));
      }

      if (path === "/api/public/overview") {
        const realtime = getRealtimeSchoolYearInfo();
        const [settingsRows, activities, docFolders, schools, schoolUsers, photos, docsCountRows] = await Promise.all([
          sbQuery("settings", "select=key,value"),
          sbQuery("activities", "select=*&order=sort_order.asc,id.asc"),
          sbQuery("doc_folders", "select=*&order=sort_order.asc,id.asc"),
          sbQuery("schools", "select=*&order=sort_order.asc,id.asc"),
          sbQuery("users", "role=eq.school&select=school_id,username"),
          sbQuery("photos", "select=*&order=event_date.desc,id.desc"),
          sbQuery("documents", "select=id"),
        ]);
        const settings = {};
        for (const r of settingsRows || []) settings[r.key] = r.value;

        // One-time cloud DB casing normalization: "Kho học liệu số môn Ngữ văn cấp THPT thành phố Đà Nẵng"
        if (!settings.title_casing_v1) {
          const normalizeStr = (val) =>
            String(val || "")
              .replace(/Kho Học Liệu Số Môn Ngữ Văn Cấp THPT/g, "Kho học liệu số môn Ngữ văn cấp THPT")
              .replace(/Kho Học Liệu Số Môn Ngữ Văn/g, "Kho học liệu số môn Ngữ văn")
              .replace(/Ngữ Văn/g, "Ngữ văn")
              .replace(/Cấp THPT/g, "cấp THPT")
              .replace(/Thành phố Đà Nẵng/g, "thành phố Đà Nẵng");

          const upserts = [{ key: "title_casing_v1", value: "1" }];
          for (const k of ["site_name", "city_label", "organizer_name", "address", "about_title", "hero_desc", "intro", "about_quote"]) {
            if (typeof settings[k] === "string") {
              const nextVal = normalizeStr(settings[k]);
              if (nextVal !== settings[k]) {
                settings[k] = nextVal;
                upserts.push({ key: k, value: nextVal });
              }
            }
          }
          settings.title_casing_v1 = "1";
          const migTasks = [
            sbQuery("settings", "on_conflict=key", {
              method: "POST",
              prefer: "resolution=merge-duplicates",
              body: upserts,
            }),
          ];
          for (const act of activities || []) {
            const nd = normalizeStr(act.description || "");
            if (nd !== (act.description || "")) {
              act.description = nd;
              migTasks.push(sbQuery("activities", `id=eq.${act.id}`, { method: "PATCH", body: { description: nd } }));
            }
          }
          for (const ph of photos || []) {
            const nt = normalizeStr(ph.title || "");
            const nd = normalizeStr(ph.description || "");
            if (nt !== (ph.title || "") || nd !== (ph.description || "")) {
              ph.title = nt;
              ph.description = nd;
              migTasks.push(sbQuery("photos", `id=eq.${ph.id}`, { method: "PATCH", body: { title: nt, description: nd } }));
            }
          }
          await Promise.all(migTasks).catch(() => {});
        }

        // One-time cloud DB folder addition: ensure "Kế hoạch bài dạy" exists alongside live folders
        if (!settings.khbd_folder_v1) {
          const hasKhbd = (docFolders || []).some((f) => String(f.name || "").trim().toLowerCase() === "kế hoạch bài dạy");
          const tasks = [
            sbQuery("settings", "on_conflict=key", {
              method: "POST",
              prefer: "resolution=merge-duplicates",
              body: [{ key: "khbd_folder_v1", value: "1" }],
            }),
          ];
          if (!hasKhbd) {
            const maxOrder = (docFolders || []).reduce((m, f) => Math.max(m, Number(f.sort_order) || 0), 0);
            tasks.push(
              sbQuery("doc_folders", "", {
                method: "POST",
                prefer: "return=representation",
                body: { name: "Kế hoạch bài dạy", sort_order: maxOrder + 1 },
              }).then((created) => {
                if (created && created[0]) docFolders.push(created[0]);
              })
            );
          }
          settings.khbd_folder_v1 = "1";
          await Promise.all(tasks).catch(() => {});
        }

        settings.school_year = realtime.current_school_year;

        const unameBySchool = new Map();
        for (const su of schoolUsers || []) {
          if (su.school_id) unameBySchool.set(Number(su.school_id), su.username);
        }
        const enrichedSchools = (schools || []).map((sc) => ({
          ...sc,
          account_username: unameBySchool.get(Number(sc.id)) || "",
        }));

        return sendJson(res, {
          cloud_mode: true,
          settings,
          realtime,
          stats: {
            schools_count: enrichedSchools.length,
            folders_count: (docFolders || []).length,
            documents_count: (docsCountRows || []).length,
            photos_count: (photos || []).length,
          },
          schools: enrichedSchools,
          activities: activities || [],
          doc_folders: docFolders || [],
          photos: photos || [],
        });
      }

      if (path === "/api/auth/me") {
        const user = await getCurrentUser(req);
        return sendJson(res, { user });
      }

      if (path === "/api/documents") {
        const user = await getCurrentUser(req);
        if (!user) return sendJson(res, { error: "Vui lòng đăng nhập để truy cập Kho học liệu." }, 401);
        const [documents, schools] = await Promise.all([
          sbQuery("documents", "select=*&order=school_year.desc,doc_date.desc,id.desc"),
          sbQuery("schools", "select=id,cluster"),
        ]);
        const clusterMap = new Map((schools || []).map((s) => [Number(s.id), s.cluster || ""]));
        const enriched = (documents || []).map((d) => ({
          ...d,
          school_cluster: d.school_id ? clusterMap.get(Number(d.school_id)) || "" : "",
          files: parseDocFiles(d),
        }));
        return sendJson(res, { documents: enriched });
      }

      if (path === "/api/admin/storage-stats") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền xem thống kê dung lượng." }, 403);
        }
        const [avSt, phSt, docSt, schools, users, photos, documents, logs] = await Promise.all([
          sbListBucketStats("avatars"),
          sbListBucketStats("photos"),
          sbListBucketStats("docs"),
          sbQuery("schools", "select=id"),
          sbQuery("users", "select=id"),
          sbQuery("photos", "select=id,image_url"),
          sbQuery("documents", "select=id"),
          sbQuery("audit_logs", "select=id"),
        ]);
        return sendJson(res, {
          mode: "cloud",
          storage_limit_bytes: 1024 * 1024 * 1024,
          db_limit_bytes: 500 * 1024 * 1024,
          buckets: { avatars: avSt, photos: phSt, docs: docSt },
          total_storage_bytes: avSt.bytes + phSt.bytes + docSt.bytes,
          db_bytes: 0,
          counts: {
            schools: (schools || []).length,
            users: (users || []).length,
            photos: (photos || []).length,
            documents: (documents || []).length,
            logs: (logs || []).length,
          },
        });
      }

      if (path === "/api/admin/users") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Quản trị viên (Admin) mới có quyền truy cập." }, 403);
        }
        const [users, logs] = await Promise.all([
          sbQuery("users", "select=id,username,full_name,role,title,email,school_id,active,created_at&order=id.asc"),
          sbQuery("audit_logs", "select=*&order=id.desc&limit=60"),
        ]);
        const roleRank = { admin: 1, guest: 2, school: 3 };
        const sortedUsers = (users || []).sort(
          (a, b) => (roleRank[a.role] || 9) - (roleRank[b.role] || 9) || a.id - b.id
        );
        return sendJson(res, { users: sortedUsers, logs: logs || [] });
      }

      return sendJson(res, { error: "Endpoint không tồn tại." }, 404);
    }

    /* -------------------- POST -------------------- */
    if (method === "POST") {
      // Direct signed upload URL for Supabase Storage (supports up to 50MB!)
      if (path === "/api/storage/sign-upload") {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "school"].includes(user.role)) {
          return sendJson(res, { error: "Bạn không có quyền tải tệp lên." }, 403);
        }
        const data = await readJsonBody(req);
        const bucket = data.bucket;
        if (!["avatars", "photos", "docs"].includes(bucket)) {
          return sendJson(res, { error: "Bucket lưu trữ không hợp lệ." }, 400);
        }
        const origName = data.filename || "file";
        const ext = getExt(origName);
        if ((bucket === "avatars" || bucket === "photos") && !ALLOWED_PHOTO_EXT.has(ext)) {
          return sendJson(res, { error: `Định dạng ảnh ${ext} không hỗ trợ.` }, 400);
        }
        if (bucket === "docs" && ext && !ALLOWED_DOC_EXT.has(ext)) {
          return sendJson(res, { error: `Định dạng tài liệu ${ext} không hỗ trợ.` }, 400);
        }
        const safeName = sanitizeFilename(origName);
        const signed = await sbCreateSignedUpload(bucket, safeName);
        return sendJson(res, { directUpload: true, signedUrl: signed.signedUrl, publicUrl: signed.publicUrl, safeName });
      }

      // Base64 server-side upload fallback (for compressed images / small files <= 3.2MB)
      if (path === "/api/storage/upload") {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "school"].includes(user.role)) {
          return sendJson(res, { error: "Bạn không có quyền tải tệp lên." }, 403);
        }
        const data = await readJsonBody(req);
        const bucket = data.bucket;
        if (!["avatars", "photos", "docs"].includes(bucket)) {
          return sendJson(res, { error: "Bucket lưu trữ không hợp lệ." }, 400);
        }
        const origName = data.filename || "file.webp";
        const ext = getExt(origName);
        if ((bucket === "avatars" || bucket === "photos") && !ALLOWED_PHOTO_EXT.has(ext)) {
          return sendJson(res, { error: `Định dạng ảnh ${ext} không hỗ trợ.` }, 400);
        }
        if (bucket === "docs" && ext && !ALLOWED_DOC_EXT.has(ext)) {
          return sendJson(res, { error: `Định dạng tài liệu ${ext} không hỗ trợ.` }, 400);
        }
        const b64 = String(data.base64 || "");
        if (!b64) return sendJson(res, { error: "Dữ liệu tệp trống." }, 400);
        const buf = Buffer.from(b64, "base64");
        const safeName = sanitizeFilename(origName);
        const publicUrl = await sbUploadDirectBuffer(bucket, safeName, buf, data.contentType);
        return sendJson(res, { publicUrl, safeName, fileSize: buf.length });
      }

      // Login
      if (path === "/api/auth/login") {
        const data = await readJsonBody(req);
        const username = String(data.username || "").trim().toLowerCase();
        const password = String(data.password || "");
        const rows = await sbQuery("users", `username=ilike.${encodeURIComponent(username)}&limit=5`);
        const row = (rows || []).find((r) => r.username.toLowerCase() === username);
        if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
          return sendJson(res, { error: "Tên đăng nhập hoặc mật khẩu không chính xác." }, 401);
        }
        const token = crypto.randomBytes(24).toString("hex");
        await sbQuery("sessions", "", { method: "POST", body: { token, user_id: row.id } });
        await logAction(row, "Đăng nhập hệ thống", `Vai trò: ${row.role}`);

        const fakeReq = { headers: { authorization: `Bearer ${token}` } };
        const fullUser = await getCurrentUser(fakeReq);
        const cookieVal = `nv_hls_token=${token}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=2592000`;
        return sendJson(res, { token, user: fullUser }, 200, { "Set-Cookie": cookieVal });
      }

      // Logout
      if (path === "/api/auth/logout") {
        const token = extractToken(req);
        if (token) {
          await sbQuery("sessions", `token=eq.${encodeURIComponent(token)}`, { method: "DELETE" });
        }
        return sendJson(res, { ok: true }, 200, {
          "Set-Cookie": "nv_hls_token=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0",
        });
      }

      // Self-service Profile Update
      if (path === "/api/profile") {
        const user = await getCurrentUser(req);
        if (!user || user.role === "guest") {
          return sendJson(res, { error: "Bạn không có quyền cập nhật hồ sơ." }, 403);
        }
        const data = await readJsonBody(req);
        const fullName = String(data.full_name || user.full_name).trim();
        const email = data.email !== undefined ? String(data.email).trim() : user.email || "";
        await sbQuery("users", `id=eq.${user.id}`, {
          method: "PATCH",
          body: { full_name: fullName, email },
        });
        if (user.school_id) {
          const scs = await sbQuery("schools", `id=eq.${user.school_id}&limit=1`);
          if (scs && scs.length) {
            const cur = scs[0];
            const clearAvatar = data.clear_avatar === true || data.clear_avatar === "1" || data.clear_avatar === "true";
            let newAvatarUrl = cur.avatar_url || "";
            if (clearAvatar && !data.avatar_url) {
              if (cur.avatar_url) await sbDeleteStorageByPublicUrl(cur.avatar_url);
              newAvatarUrl = "";
            } else if (data.avatar_url) {
              newAvatarUrl = String(data.avatar_url).trim();
              if (cur.avatar_url && cur.avatar_url !== newAvatarUrl) {
                await sbDeleteStorageByPublicUrl(cur.avatar_url);
              }
            }
            const shortName = fullName.replace(/^Trường\s+/i, "").trim() || fullName;
            await sbQuery("schools", `id=eq.${user.school_id}`, {
              method: "PATCH",
              body: {
                name: fullName,
                short_name: shortName,
                district: data.district !== undefined ? String(data.district).trim() : cur.district,
                address: data.address !== undefined ? String(data.address).trim() : cur.address,
                email,
                bio: data.bio !== undefined ? String(data.bio).trim() : cur.bio,
                avatar_url: newAvatarUrl,
              },
            });
            await sbQuery("documents", `school_id=eq.${user.school_id}`, {
              method: "PATCH",
              body: { school_name: fullName, uploaded_by_name: fullName },
            });
          }
        }
        await logAction(user, "Cập nhật hồ sơ đơn vị", fullName);
        const updatedUser = await getCurrentUser(req);
        return sendJson(res, { user: updatedUser });
      }

      // Change password
      if (path === "/api/profile/password") {
        const user = await getCurrentUser(req);
        if (!user) return sendJson(res, { error: "Vui lòng đăng nhập." }, 401);
        const data = await readJsonBody(req);
        const curPwd = String(data.current_password || "");
        const newPwd = String(data.new_password || "");
        if (newPwd.length < 4) return sendJson(res, { error: "Mật khẩu mới phải có ít nhất 4 ký tự." }, 400);
        const rows = await sbQuery("users", `id=eq.${user.id}&select=password_hash&limit=1`);
        if (!rows || !rows.length || !verifyPassword(curPwd, rows[0].password_hash)) {
          return sendJson(res, { error: "Mật khẩu hiện tại chưa chính xác." }, 400);
        }
        await sbQuery("users", `id=eq.${user.id}`, {
          method: "PATCH",
          body: { password_hash: hashPassword(newPwd) },
        });
        await logAction(user, "Đổi mật khẩu", user.username);
        return sendJson(res, { ok: true });
      }

      // Admin: Reorder document folders
      if (path === "/api/doc-folders/reorder") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền sắp xếp thư mục." }, 403);
        const data = await readJsonBody(req);
        const ids = (data.ids || []).map((x) => Number(x)).filter(Boolean);
        await Promise.all(
          ids.map((fid, idx) => sbQuery("doc_folders", `id=eq.${fid}`, { method: "PATCH", body: { sort_order: idx + 1 } }))
        );
        return sendJson(res, { ok: true });
      }

      // Admin: Create document folder
      if (path === "/api/doc-folders") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền tạo thư mục." }, 403);
        const data = await readJsonBody(req);
        const name = String(data.name || "").trim();
        if (!name) return sendJson(res, { error: "Vui lòng nhập tên thư mục." }, 400);
        const all = await sbQuery("doc_folders", "select=sort_order&order=sort_order.desc&limit=1");
        const nextOrder = all && all.length ? (all[0].sort_order || 10) + 1 : 1;
        try {
          const created = await sbQuery("doc_folders", "", {
            method: "POST",
            prefer: "return=representation",
            body: { name, sort_order: nextOrder },
          });
          await logAction(user, "Tạo thư mục học liệu", name);
          return sendJson(res, { folder: created[0] }, 201);
        } catch {
          return sendJson(res, { error: `Thư mục '${name}' đã tồn tại.` }, 409);
        }
      }

      // Admin: Rename document folder
      const mUpdFolder = path.match(/^\/api\/doc-folders\/(\d+)$/);
      if (mUpdFolder) {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền đổi tên thư mục." }, 403);
        const fid = Number(mUpdFolder[1]);
        const data = await readJsonBody(req);
        const newName = String(data.name || "").trim();
        if (!newName) return sendJson(res, { error: "Tên thư mục không được để trống." }, 400);
        const rows = await sbQuery("doc_folders", `id=eq.${fid}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy thư mục." }, 404);
        const oldName = rows[0].name;
        try {
          const updated = await sbQuery("doc_folders", `id=eq.${fid}`, {
            method: "PATCH",
            prefer: "return=representation",
            body: { name: newName },
          });
          if (newName !== oldName) {
            await sbQuery("documents", `category=eq.${encodeURIComponent(oldName)}`, {
              method: "PATCH",
              body: { category: newName },
            });
          }
          await logAction(user, "Đổi tên thư mục học liệu", `${oldName} -> ${newName}`);
          return sendJson(res, { folder: updated[0] });
        } catch {
          return sendJson(res, { error: `Tên thư mục '${newName}' đã tồn tại.` }, 409);
        }
      }

      // Admin: Reorder activities
      if (path === "/api/activities/reorder") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền sắp xếp." }, 403);
        const data = await readJsonBody(req);
        const ids = (data.ids || []).map((x) => Number(x)).filter(Boolean);
        await Promise.all(
          ids.map((aid, idx) => sbQuery("activities", `id=eq.${aid}`, { method: "PATCH", body: { sort_order: idx + 1 } }))
        );
        return sendJson(res, { ok: true });
      }

      // Admin: Create activity
      if (path === "/api/activities") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền tạo đợt mới." }, 403);
        const data = await readJsonBody(req);
        const name = String(data.name || "").trim();
        const description = String(data.description || "").trim();
        const displayMode = data.display_mode === "marquee" ? "marquee" : "bento";
        if (!name) return sendJson(res, { error: "Vui lòng nhập tên đợt sinh hoạt." }, 400);
        const all = await sbQuery("activities", "select=sort_order&order=sort_order.desc&limit=1");
        const nextOrder = all && all.length ? (all[0].sort_order || 10) + 1 : 1;
        try {
          const created = await sbQuery("activities", "", {
            method: "POST",
            prefer: "return=representation",
            body: { name, description, display_mode: displayMode, sort_order: nextOrder },
          });
          await logAction(user, "Tạo đợt sinh hoạt mới", name);
          return sendJson(res, { activity: created[0] }, 201);
        } catch {
          return sendJson(res, { error: `Đợt '${name}' đã tồn tại.` }, 409);
        }
      }

      // Admin: Update activity (name, description, display_mode)
      const mUpdAct = path.match(/^\/api\/activities\/(\d+)$/);
      if (mUpdAct) {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền chỉnh sửa." }, 403);
        const aid = Number(mUpdAct[1]);
        const rows = await sbQuery("activities", `id=eq.${aid}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy đợt sinh hoạt." }, 404);
        const cur = rows[0];
        const data = await readJsonBody(req);
        const newName = String(data.name || cur.name).trim();
        const description = data.description !== undefined ? String(data.description).trim() : cur.description;
        const displayMode =
          data.display_mode !== undefined
            ? data.display_mode === "marquee"
              ? "marquee"
              : "bento"
            : cur.display_mode || "bento";
        try {
          const updated = await sbQuery("activities", `id=eq.${aid}`, {
            method: "PATCH",
            prefer: "return=representation",
            body: { name: newName, description, display_mode: displayMode },
          });
          if (newName !== cur.name) {
            await sbQuery("photos", `category=eq.${encodeURIComponent(cur.name)}`, {
              method: "PATCH",
              body: { category: newName },
            });
          }
          await logAction(user, "Cập nhật hiển thị chuyên mục ảnh", `${newName} (${displayMode})`);
          return sendJson(res, { activity: updated[0] });
        } catch {
          return sendJson(res, { error: `Tên đợt '${newName}' đã tồn tại.` }, 409);
        }
      }

      // Batch update / delete photos
      if (path === "/api/photos/batch") {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "school"].includes(user.role)) {
          return sendJson(res, { error: "Bạn không có quyền chỉnh sửa hình ảnh." }, 403);
        }
        const data = await readJsonBody(req);
        const updates = (data.updates || []).filter((x) => x && x.id);
        const deleteIds = (data.delete_ids || []).map((x) => Number(x)).filter(Boolean);
        const allIds = Array.from(new Set([...updates.map((x) => Number(x.id)), ...deleteIds]));
        const existingMap = new Map();
        if (allIds.length) {
          const rows = await sbQuery("photos", `id=in.(${allIds.join(",")})&select=*`);
          for (const r of rows || []) existingMap.set(Number(r.id), r);
        }

        const tasks = [];
        for (const item of updates) {
          const cur = existingMap.get(Number(item.id));
          if (!cur) continue;
          if (user.role !== "admin" && cur.uploaded_by !== user.id) continue;
          tasks.push(
            sbQuery("photos", `id=eq.${cur.id}`, {
              method: "PATCH",
              body: {
                title: String(item.title || cur.title).trim(),
                description: item.description !== undefined ? String(item.description).trim() : cur.description,
                event_date: String(item.event_date || cur.event_date).trim(),
                school_year: String(item.school_year || cur.school_year).trim(),
              },
            })
          );
        }
        for (const pid of deleteIds) {
          const cur = existingMap.get(pid);
          if (!cur) continue;
          if (user.role !== "admin" && cur.uploaded_by !== user.id) continue;
          tasks.push(
            (async () => {
              await sbDeleteStorageByPublicUrl(cur.image_url);
              await sbQuery("photos", `id=eq.${pid}`, { method: "DELETE" });
            })()
          );
        }
        if (tasks.length) {
          await Promise.all(tasks);
          await logAction(user, "Cập nhật hình ảnh hoạt động", `Sửa ${updates.length} ảnh, xóa ${deleteIds.length} ảnh`);
        }
        return sendJson(res, { ok: true, updated: updates.length, deleted: deleteIds.length });
      }

      // Save newly uploaded activity photos (JSON array after direct Supabase Storage upload)
      if (path === "/api/photos") {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "school"].includes(user.role)) {
          return sendJson(res, { error: "Chỉ tài khoản Trường hoặc Admin mới có quyền tải ảnh lên." }, 403);
        }
        const data = await readJsonBody(req);
        const items = data.items || [];
        if (!items.length) return sendJson(res, { error: "Vui lòng chọn ít nhất một tệp hình ảnh." }, 400);
        const rt = getRealtimeSchoolYearInfo();
        const baseTitle = String(data.title || "").trim();
        const category = String(data.category || "Sinh hoạt cụm – Đợt tháng 12/2026").trim();
        const schoolYear = String(data.school_year || rt.current_school_year).trim();
        const description = String(data.description || "").trim();
        const eventDate = String(data.event_date || new Date().toISOString().slice(0, 10)).trim();

        const rowsToInsert = items.map((it) => {
          const stem = String(it.file_name || "anh").replace(/\.[^.]+$/, "");
          return {
            title: baseTitle || `${category} – ${stem}`,
            category,
            slot_key: "",
            school_year: schoolYear,
            school_name: user.school_name || "",
            description,
            event_date: eventDate,
            image_url: it.image_url,
            is_featured: 1,
            uploaded_by: user.id,
            uploaded_by_name: user.role === "admin" ? "Quản trị viên" : user.full_name,
          };
        });
        const created = await sbQuery("photos", "", {
          method: "POST",
          prefer: "return=representation",
          body: rowsToInsert,
        });
        await logAction(user, "Tải lên ảnh sinh hoạt cụm", `[${category}] ${created.length} ảnh`);
        return sendJson(res, { photos: created, count: created.length }, 201);
      }

      // Create document (supports both direct uploaded files & Google Drive links!)
      if (path === "/api/documents") {
        const [user, data] = await Promise.all([getCurrentUser(req), readJsonBody(req)]);
        if (!user || !["admin", "school"].includes(user.role)) {
          return sendJson(res, { error: "Chỉ tài khoản Trường hoặc Admin mới có quyền đăng tải tài liệu." }, 403);
        }
        const title = String(data.title || "").trim();
        if (!title) return sendJson(res, { error: "Vui lòng nhập tiêu đề tài liệu." }, 400);
        const rt = getRealtimeSchoolYearInfo();

        const uploadedFiles = Array.isArray(data.files) ? data.files : [];
        const driveLinks = parseDriveLinksArray(data.drive_links);
        const ser = serializeDocFiles([...uploadedFiles, ...driveLinks]);

        let schoolId = user.school_id || null;
        let schoolName = user.school_name || (user.role === "admin" ? "Quản trị viên" : user.full_name);
        if (user.role === "admin" && data.school_id) {
          const scs = await sbQuery("schools", `id=eq.${Number(data.school_id)}&select=id,name&limit=1`);
          if (scs && scs.length) {
            schoolId = scs[0].id;
            schoolName = scs[0].name;
          }
        }

        const [created] = await Promise.all([
          sbQuery("documents", "", {
            method: "POST",
            prefer: "return=representation",
            body: {
              code: String(data.code || "").trim(),
              title,
              category: String(data.category || "Hoạt động sáng kiến").trim(),
              school_year: String(data.school_year || rt.current_school_year).trim(),
              doc_date: String(data.doc_date || new Date().toISOString().slice(0, 10)).trim(),
              summary: String(data.summary || "").trim(),
              content: String(data.content || "").trim(),
              file_name: ser.file_name,
              file_url: ser.file_url,
              file_size: ser.file_size,
              school_id: schoolId,
              school_name: schoolName,
              uploaded_by: user.id,
              uploaded_by_name: user.role === "admin" ? schoolName : user.full_name,
            },
          }),
          logAction(user, "Đăng tài liệu mới", title),
        ]);
        return sendJson(res, { document: { ...created[0], files: ser.files } }, 201);
      }

      // Update document (Fast parallel path: 2 RTTs total when editing without uploading new files!)
      const mUpdDoc = path.match(/^\/api\/documents\/(\d+)$/);
      if (mUpdDoc) {
        const did = Number(mUpdDoc[1]);
        const [user, rows, data] = await Promise.all([
          getCurrentUser(req),
          sbQuery("documents", `id=eq.${did}&limit=1`),
          readJsonBody(req),
        ]);
        if (!user || !["admin", "school"].includes(user.role)) {
          return sendJson(res, { error: "Bạn không có quyền chỉnh sửa tài liệu." }, 403);
        }
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy tài liệu." }, 404);
        const cur = rows[0];
        if (user.role !== "admin" && cur.uploaded_by !== user.id) {
          return sendJson(res, { error: "Đơn vị trường chỉ được chỉnh sửa tài liệu do trường mình đăng tải." }, 403);
        }
        const oldFiles = parseDocFiles(cur);
        const baseFiles = Array.isArray(data.files) ? data.files : oldFiles;
        const driveLinks = parseDriveLinksArray(data.drive_links);
        const ser = serializeDocFiles([...baseFiles, ...driveLinks]);
        const keepUrlSet = new Set(ser.files.map((f) => f.url));
        const removedUrls = oldFiles.map((f) => f.url).filter((u) => u && !keepUrlSet.has(u));

        let newSchoolId = cur.school_id;
        let newSchoolName = cur.school_name;
        let newUploadedByName = cur.uploaded_by_name;
        if (user.role === "admin" && data.school_id !== undefined) {
          const rawSid = String(data.school_id || "").trim();
          const curSidStr = cur.school_id ? String(cur.school_id) : "";
          if (rawSid !== curSidStr) {
            if (!rawSid) {
              newSchoolId = null;
              newSchoolName = "Quản trị viên";
              newUploadedByName = "Quản trị viên";
            } else {
              const scs = await sbQuery("schools", `id=eq.${Number(rawSid)}&select=id,name&limit=1`);
              if (scs && scs.length) {
                newSchoolId = scs[0].id;
                newSchoolName = scs[0].name;
                newUploadedByName = scs[0].name;
              }
            }
          }
        }

        const nextTitle = String(data.title || cur.title).trim();
        const bgTasks = [
          sbQuery("documents", `id=eq.${did}`, {
            method: "PATCH",
            prefer: "return=representation",
            body: {
              code: data.code !== undefined ? String(data.code).trim() : cur.code || "",
              title: nextTitle,
              category: String(data.category || cur.category).trim(),
              school_year: String(data.school_year || cur.school_year).trim(),
              doc_date: String(data.doc_date || cur.doc_date).trim(),
              summary: data.summary !== undefined ? String(data.summary).trim() : cur.summary,
              content: data.content !== undefined ? String(data.content).trim() : cur.content,
              file_name: ser.file_name,
              file_url: ser.file_url,
              file_size: ser.file_size,
              school_id: newSchoolId,
              school_name: newSchoolName,
              uploaded_by_name: newUploadedByName,
            },
          }),
          logAction(user, "Chỉnh sửa tài liệu", nextTitle),
          ...removedUrls.map((u) => sbDeleteStorageByPublicUrl(u)),
        ];
        const [updated] = await Promise.all(bgTasks);
        return sendJson(res, { document: { ...updated[0], files: ser.files } });
      }

      // Admin: Add new School (+ auto-create school account pwd 12345)
      if (path === "/api/schools") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền thêm đơn vị trường." }, 403);
        }
        const data = await readJsonBody(req);
        const name = String(data.name || "").trim();
        if (!name) return sendJson(res, { error: "Vui lòng nhập tên trường." }, 400);
        const words = stripAccents(name).match(/[A-Za-z0-9]+/g) || ["DN"];
        const code =
          String(data.code || "").trim().toUpperCase() ||
          `THPT-${words.slice(-3).map((w) => w[0].toUpperCase()).join("")}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
        const shortName = name.replace(/^Trường\s+/i, "").trim() || name;
        const colors = ["#1e5bd8", "#0284c7", "#0369a1", "#0f766e", "#1d4ed8", "#1e3a8a"];
        const color = data.avatar_color || colors[name.length % colors.length];
        const maxRows = await sbQuery("schools", "select=sort_order&order=sort_order.desc&limit=1");
        const nextOrder = maxRows && maxRows.length ? (maxRows[0].sort_order || 10) + 1 : 1;

        let sc;
        try {
          const created = await sbQuery("schools", "", {
            method: "POST",
            prefer: "return=representation",
            body: {
              code,
              name,
              short_name: shortName,
              cluster: "Cụm 1",
              district: String(data.district || "").trim(),
              address: String(data.address || "").trim(),
              contact_name: "",
              email: String(data.email || "").trim(),
              bio: String(data.bio || "").trim(),
              avatar_url: String(data.avatar_url || "").trim(),
              avatar_color: color,
              sort_order: nextOrder,
            },
          });
          sc = created[0];
        } catch {
          return sendJson(res, { error: `Mã trường '${code}' đã tồn tại.` }, 409);
        }

        const allUsers = await sbQuery("users", "select=username");
        const existingSet = new Set((allUsers || []).map((x) => x.username.toLowerCase()));
        const uname = makeSchoolUsername(name, existingSet);
        const initPwd = String(data.password || "12345").trim() || "12345";
        await sbQuery("users", "", {
          method: "POST",
          body: {
            username: uname,
            password_hash: hashPassword(initPwd),
            full_name: name,
            role: "school",
            title: "Trường THPT",
            email: String(data.email || "").trim(),
            school_id: sc.id,
            active: 1,
          },
        });
        await logAction(user, "Thêm trường THPT & tài khoản", `${name} -> TK: ${uname} / ${initPwd}`);
        return sendJson(res, { school: { ...sc, account_username: uname }, created_account: { username: uname, password: initPwd } }, 201);
      }

      // Update School
      const mUpdSchool = path.match(/^\/api\/schools\/(\d+)$/);
      if (mUpdSchool) {
        const user = await getCurrentUser(req);
        const sid = Number(mUpdSchool[1]);
        if (!user || (user.role !== "admin" && user.school_id !== sid)) {
          return sendJson(res, { error: "Bạn không có quyền cập nhật thông tin trường này." }, 403);
        }
        const rows = await sbQuery("schools", `id=eq.${sid}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy đơn vị trường." }, 404);
        const cur = rows[0];
        const data = await readJsonBody(req);
        const name = String(data.name || cur.name).trim();
        const shortName = name.replace(/^Trường\s+/i, "").trim() || name;
        const clearAvatar = data.clear_avatar === true || data.clear_avatar === "1" || data.clear_avatar === "true";
        let newAvatarUrl = cur.avatar_url || "";
        if (clearAvatar && !data.avatar_url) {
          if (cur.avatar_url) await sbDeleteStorageByPublicUrl(cur.avatar_url);
          newAvatarUrl = "";
        } else if (data.avatar_url) {
          newAvatarUrl = String(data.avatar_url).trim();
          if (cur.avatar_url && cur.avatar_url !== newAvatarUrl) {
            await sbDeleteStorageByPublicUrl(cur.avatar_url);
          }
        }
        const email = data.email !== undefined ? String(data.email).trim() : cur.email;
        const updated = await sbQuery("schools", `id=eq.${sid}`, {
          method: "PATCH",
          prefer: "return=representation",
          body: {
            name,
            short_name: shortName,
            district: data.district !== undefined ? String(data.district).trim() : cur.district,
            address: data.address !== undefined ? String(data.address).trim() : cur.address,
            email,
            bio: data.bio !== undefined ? String(data.bio).trim() : cur.bio,
            avatar_url: newAvatarUrl,
          },
        });
        await sbQuery("users", `school_id=eq.${sid}`, {
          method: "PATCH",
          body: { full_name: name, title: "Trường THPT", email },
        });
        await sbQuery("documents", `school_id=eq.${sid}`, {
          method: "PATCH",
          body: { school_name: name, uploaded_by_name: name },
        });
        await logAction(user, "Cập nhật thông tin trường", name);
        return sendJson(res, { school: updated[0] });
      }

      // Admin: Create extra user account
      if (path === "/api/admin/users") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền tạo tài khoản." }, 403);
        const data = await readJsonBody(req);
        const username = String(data.username || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
        const password = String(data.password || "12345");
        const fullName = String(data.full_name || "").trim();
        const role = data.role || "guest";
        if (!username || password.length < 4 || !fullName || !["admin", "school", "guest"].includes(role)) {
          return sendJson(res, { error: "Thông tin tài khoản chưa hợp lệ (mật khẩu tối thiểu 4 ký tự)." }, 400);
        }
        try {
          const created = await sbQuery("users", "", {
            method: "POST",
            prefer: "return=representation",
            body: {
              username,
              password_hash: hashPassword(password),
              full_name: fullName,
              role,
              title: String(data.title || "").trim(),
              email: String(data.email || "").trim(),
              active: 1,
            },
          });
          await logAction(user, "Cấp tài khoản mới", `${username} (${role})`);
          const uObj = created[0];
          delete uObj.password_hash;
          return sendJson(res, { user: uObj }, 201);
        } catch {
          return sendJson(res, { error: "Tên đăng nhập đã tồn tại." }, 409);
        }
      }

      // Admin: Edit user account
      const mUpdUser = path.match(/^\/api\/admin\/users\/(\d+)$/);
      if (mUpdUser) {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền sửa tài khoản." }, 403);
        const uid = Number(mUpdUser[1]);
        const rows = await sbQuery("users", `id=eq.${uid}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy tài khoản." }, 404);
        const cur = rows[0];
        const data = await readJsonBody(req);
        const newUsername = String(data.username || cur.username).trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
        if (!newUsername) return sendJson(res, { error: "Tên đăng nhập không hợp lệ." }, 400);
        const patch = {
          username: newUsername,
          full_name: String(data.full_name || cur.full_name).trim(),
          title: data.title !== undefined ? String(data.title).trim() : cur.title,
        };
        const newPwd = String(data.password || "").trim();
        if (newPwd) {
          if (newPwd.length < 4) return sendJson(res, { error: "Mật khẩu mới tối thiểu 4 ký tự." }, 400);
          patch.password_hash = hashPassword(newPwd);
        }
        try {
          const updated = await sbQuery("users", `id=eq.${uid}`, {
            method: "PATCH",
            prefer: "return=representation",
            body: patch,
          });
          await logAction(user, "Cập nhật tài khoản", `${cur.username} -> ${newUsername}`);
          const uObj = updated[0];
          delete uObj.password_hash;
          return sendJson(res, { user: uObj });
        } catch {
          return sendJson(res, { error: `Tên đăng nhập '${newUsername}' đã tồn tại.` }, 409);
        }
      }

      // Admin: Update settings
      if (path === "/api/admin/settings") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền cập nhật cấu hình." }, 403);
        const data = await readJsonBody(req);
        const allowed = new Set([
          "site_name", "city_label", "organizer_name", "slogan", "address",
          "phone", "email", "hero_desc", "about_title", "intro", "about_quote",
        ]);
        const upserts = [];
        for (const [k, v] of Object.entries(data)) {
          if (allowed.has(k) && typeof v === "string") upserts.push({ key: k, value: v.trim() });
        }
        if (upserts.length) {
          await sbQuery("settings", "on_conflict=key", {
            method: "POST",
            prefer: "resolution=merge-duplicates",
            body: upserts,
          });
        }
        await logAction(user, "Cập nhật cấu hình hệ thống", "Lưu cấu hình trang & nội dung giới thiệu");
        const rows = await sbQuery("settings", "select=key,value");
        const settings = {};
        for (const r of rows || []) settings[r.key] = r.value;
        settings.school_year = getRealtimeSchoolYearInfo().current_school_year;
        return sendJson(res, { settings });
      }

      return sendJson(res, { error: "Endpoint không tồn tại." }, 404);
    }

    /* -------------------- DELETE -------------------- */
    if (method === "DELETE") {
      const user = await getCurrentUser(req);
      if (!user) return sendJson(res, { error: "Vui lòng đăng nhập." }, 401);

      const mFolder = path.match(/^\/api\/doc-folders\/(\d+)$/);
      if (mFolder) {
        if (user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền xóa thư mục." }, 403);
        const fid = Number(mFolder[1]);
        const rows = await sbQuery("doc_folders", `id=eq.${fid}&limit=1`);
        if (rows && rows.length) {
          const fname = rows[0].name;
          const docs = await sbQuery("documents", `category=eq.${encodeURIComponent(fname)}&select=id&limit=1`);
          if (docs && docs.length) {
            return sendJson(res, { error: `Không thể xóa thư mục '${fname}' vì vẫn còn tài liệu bên trong.` }, 400);
          }
          await sbQuery("doc_folders", `id=eq.${fid}`, { method: "DELETE" });
          await logAction(user, "Xóa thư mục học liệu", fname);
        }
        return sendJson(res, { ok: true });
      }

      const mAct = path.match(/^\/api\/activities\/(\d+)$/);
      if (mAct) {
        if (user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền xóa đợt sinh hoạt." }, 403);
        const aid = Number(mAct[1]);
        const rows = await sbQuery("activities", `id=eq.${aid}&limit=1`);
        if (rows && rows.length) {
          const aname = rows[0].name;
          const phs = await sbQuery("photos", `category=eq.${encodeURIComponent(aname)}&select=id&limit=1`);
          if (phs && phs.length) {
            return sendJson(res, { error: `Không thể xóa '${aname}' vì vẫn còn ảnh bên trong.` }, 400);
          }
          await sbQuery("activities", `id=eq.${aid}`, { method: "DELETE" });
          await logAction(user, "Xóa đợt sinh hoạt", aname);
        }
        return sendJson(res, { ok: true });
      }

      const mPhoto = path.match(/^\/api\/photos\/(\d+)$/);
      if (mPhoto) {
        if (!["admin", "school"].includes(user.role)) return sendJson(res, { error: "Bạn không có quyền xóa ảnh." }, 403);
        const pid = Number(mPhoto[1]);
        const rows = await sbQuery("photos", `id=eq.${pid}&limit=1`);
        if (rows && rows.length) {
          if (user.role !== "admin" && rows[0].uploaded_by !== user.id) {
            return sendJson(res, { error: "Bạn không có quyền xóa ảnh này." }, 403);
          }
          await sbDeleteStorageByPublicUrl(rows[0].image_url);
          await sbQuery("photos", `id=eq.${pid}`, { method: "DELETE" });
          await logAction(user, "Xóa ảnh hoạt động", rows[0].title);
        }
        return sendJson(res, { ok: true });
      }

      const mDoc = path.match(/^\/api\/documents\/(\d+)$/);
      if (mDoc) {
        const did = Number(mDoc[1]);
        const rows = await sbQuery("documents", `id=eq.${did}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy tài liệu." }, 404);
        const cur = rows[0];
        if (user.role !== "admin" && cur.uploaded_by !== user.id) {
          return sendJson(res, { error: "Đơn vị trường chỉ có quyền xóa tài liệu do trường mình đăng." }, 403);
        }
        await Promise.all([
          sbQuery("documents", `id=eq.${did}`, { method: "DELETE" }),
          logAction(user, "Xóa tài liệu", cur.title),
          ...parseDocFiles(cur).map((f) => sbDeleteStorageByPublicUrl(f.url)),
        ]);
        return sendJson(res, { ok: true });
      }

      const mSchool = path.match(/^\/api\/schools\/(\d+)$/);
      if (mSchool) {
        if (user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền xóa đơn vị trường." }, 403);
        const sid = Number(mSchool[1]);
        const rows = await sbQuery("schools", `id=eq.${sid}&limit=1`);
        if (rows && rows.length) {
          await sbDeleteStorageByPublicUrl(rows[0].avatar_url);
          await sbQuery("users", `school_id=eq.${sid}&role=eq.school`, { method: "DELETE" });
          await sbQuery("schools", `id=eq.${sid}`, { method: "DELETE" });
          await logAction(user, "Xóa đơn vị trường", rows[0].name);
        }
        return sendJson(res, { ok: true });
      }

      const mUser = path.match(/^\/api\/admin\/users\/(\d+)$/);
      if (mUser) {
        if (user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền xóa tài khoản." }, 403);
        const uid = Number(mUser[1]);
        if (uid === user.id) return sendJson(res, { error: "Không thể tự xóa tài khoản đang đăng nhập." }, 400);
        await sbQuery("users", `id=eq.${uid}`, { method: "DELETE" });
        await logAction(user, "Xóa tài khoản", `ID #${uid}`);
        return sendJson(res, { ok: true });
      }

      return sendJson(res, { error: "Endpoint không tồn tại." }, 404);
    }

    return sendJson(res, { error: "Method not allowed." }, 405);
  } catch (err) {
    console.error("[API ERROR]", err);
    return sendJson(res, { error: err.message || "Lỗi máy chủ nội bộ." }, err.status || 500);
  }
}
