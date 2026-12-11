/* ==========================================================================
   KHO HỌC LIỆU SỐ MÔN NGỮ VĂN – THÀNH PHỐ ĐÀ NẴNG
   Frontend Application Logic (School-based Multi-Account Architecture)
   ========================================================================== */

const state = {
  currentRoute: "trang-chu",
  user: null,
  token: localStorage.getItem("nv_hls_token") || null,
  editMode: false,

  cloudMode: false,
  settings: {},
  stats: { schools_count: 5, folders_count: 5, documents_count: 0, photos_count: 0 },
  realtime: {
    current_school_year: "2026 - 2027",
    current_semester: "Học kỳ I",
    available_school_years: ["2026 - 2027", "2025 - 2026", "2024 - 2025", "2023 - 2024"],
  },
  schools: [],
  activities: [],
  docFolders: [],
  photos: [],
  documents: [],
  adminUsers: [],
  adminLogs: [],

  // Home slider & strips
  homeSlideIdx: 0,
  homeSlideTimer: null,
  activeHomeCategory: "",

  // Kho học liệu filters
  docScopeFilter: "all",
  docYearFilter: "all",
  docCatFilter: "all",
  docKtdkTermFilter: "all",
  docKhbdGradeFilter: "all",
  docKtdgType: "Hướng dẫn ôn tập",
  docKtdgGrade: "Khối 10",
  docSearch: "",

  // Admin school table filters
  adminSchoolCluster: "all",
  adminSchoolSearch: "",

  // Document file queue (unified ordered list supporting drag-and-drop & up/down reordering)
  docEditItems: [],
  docAttachMode: "file",

  // Activity photo editor
  edDeleteIds: new Set(),

  // Avatar cropper
  cropper: { target: null, img: null, circleDia: 216, scale: 1, minScale: 1, x: 0, y: 0, dragging: false, startX: 0, startY: 0 },
  croppedBlobs: { school: null, profile: null },

  // Lightbox
  lightboxList: [],
  lightboxIdx: 0,
};

const VALID_ROUTES = ["trang-chu", "kho-hoc-lieu", "quan-tri"];
const KTDK_TERMS = ["Giữa kì", "Cuối kì"];
const KHBD_GRADES = ["Khối 10", "Khối 11", "Khối 12"];
const KTDG_TYPES = ["Hướng dẫn ôn tập", "Đề kiểm tra & Đáp án"];
const KTDG_GRADES = ["Khối 10", "Khối 11", "Khối 12"];

const HERO_SLOTS_DEF = [
  {
    key: "hero-1",
    code: "Khung 01 • Ảnh bìa chính",
    title: "Toàn cảnh Hội nghị / Sinh hoạt chuyên môn Ngữ văn cấp THPT",
    ratio: "Tỉ lệ 16:10 • Khuyến nghị 1600×1000px",
    cls: "is-hero-main",
  },
  {
    key: "hero-2",
    code: "Khung 02 • Ảnh nổi bật ngang",
    title: "Báo cáo chuyên đề đổi mới dạy học Ngữ văn GDPT 2018",
    ratio: "Tỉ lệ 16:9 • Khuyến nghị 1280×720px",
    cls: "is-hero-top",
  },
  {
    key: "hero-3",
    code: "Khung 03 • Góc dự giờ",
    title: "Tiết dạy minh họa liên trường",
    ratio: "Tỉ lệ 4:3",
    cls: "is-hero-mini",
  },
  {
    key: "hero-4",
    code: "Khung 04 • Văn hóa đọc",
    title: "Ngày hội Sách & HSG Ngữ văn",
    ratio: "Tỉ lệ 4:3",
    cls: "is-hero-mini",
  },
];

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const ICON_PENCIL = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`;
const ICON_EYE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const ICON_X = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
const ICON_FRAME = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>`;

/* -------------------- Helpers -------------------- */
function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getInitials(name) {
  const cleaned = String(name || "")
    .replace(/^(trường|thpt|thcs|chuyên)\s+/gi, "")
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (!parts.length) return "ĐN";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatDateVN(isoDate) {
  if (!isoDate) return "";
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatBytesVN(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function roleLabel(role) {
  if (role === "admin") return "Admin";
  if (role === "school") return "Trường";
  return "Khách";
}

function formatSchoolClusterLabel(schoolName) {
  return String(schoolName || "").trim();
}

function isAdminUser() {
  return !!(state.user && state.user.role === "admin");
}

function isSchoolUser() {
  return !!(state.user && state.user.role === "school");
}

function isHomeEditMode() {
  return isAdminUser() && state.editMode;
}

function populateSchoolYearSelect(selectEl, selectedYear = null) {
  const years = [...(state.realtime.available_school_years || [state.realtime.current_school_year])];
  if (selectedYear && !years.includes(selectedYear)) years.push(selectedYear);
  years.sort((a, b) => b.localeCompare(a));
  selectEl.innerHTML = years
    .map((y) => `<option value="${escapeHtml(y)}">Năm học ${escapeHtml(y)}</option>`)
    .join("");
  selectEl.value = selectedYear || state.realtime.current_school_year;
}

function showToast(msg, type = "info") {
  const wrap = $("#toastContainer");
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(8px)";
    el.style.transition = "0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3600);
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (state.token) headers.set("Authorization", `Bearer ${state.token}`);
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Lỗi máy chủ (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || "");
      const idx = s.indexOf(",");
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    reader.onerror = () => reject(new Error("Không thể đọc dữ liệu tệp."));
    reader.readAsDataURL(blob);
  });
}

async function uploadDirectToSupabase(bucket, fileOrBlob, filename) {
  const fname = filename || fileOrBlob.name || "file.bin";
  const ctype = fileOrBlob.type || "application/octet-stream";

  // 1) Try direct signed PUT to Supabase Storage (supports up to 50MB, bypasses Vercel 4.5MB body limit)
  try {
    const sig = await apiFetch("/api/storage/sign-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bucket, filename: fname, contentType: ctype }),
    });
    if (sig && sig.signedUrl) {
      const putRes = await fetch(sig.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": ctype, "x-upsert": "true" },
        body: fileOrBlob,
      });
      if (putRes.ok) {
        return { publicUrl: sig.publicUrl, safeName: sig.safeName, fileSize: fileOrBlob.size || 0 };
      }
    }
  } catch (e) {
    if (fileOrBlob.size > 3.2 * 1024 * 1024) {
      throw new Error(`Không thể tải tệp lớn lên đám mây (${e.message || "lỗi kết nối"}).`);
    }
  }

  // 2) Fallback: base64 JSON upload via Vercel Function for small files (<= 3.2MB)
  if (fileOrBlob.size > 3.2 * 1024 * 1024) {
    throw new Error("Tệp vượt quá 3.2MB khi dùng chế độ dự phòng. Vui lòng thử lại hoặc gắn link Google Drive.");
  }
  const base64 = await blobToBase64(fileOrBlob);
  return apiFetch("/api/storage/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bucket, filename: fname, contentType: ctype, base64 }),
  });
}

function resetDocSearch() {
  state.docSearch = "";
  const inp = $("#docSearchInput");
  if (inp) inp.value = "";
}

function resetAdminSearch() {
  state.adminSchoolSearch = "";
  const inp = $("#adminSchoolSearch");
  if (inp) inp.value = "";
}

/* -------------------- Router -------------------- */
function navigateTo(route, updateHash = true) {
  if (!VALID_ROUTES.includes(route)) route = "trang-chu";
  if (route === "kho-hoc-lieu" && !state.user) route = "trang-chu";
  if (route === "quan-tri" && !isAdminUser()) route = "trang-chu";

  if (route !== state.currentRoute) {
    resetDocSearch();
    resetAdminSearch();
  }
  state.currentRoute = route;
  if (updateHash && window.location.hash !== `#${route}`) {
    window.location.hash = `#${route}`;
  }

  $$(".page-view").forEach((view) => {
    view.classList.toggle("active", view.id === `page-${route}`);
  });
  $$("#navLinks .nav-link").forEach((link) => {
    link.classList.toggle("active", link.dataset.route === route);
  });

  $("#navLinks").classList.remove("mobile-open");
  $("#accountDropdown").classList.remove("open");
  window.scrollTo({ top: 0, behavior: "instant" });

  renderAuthUI();

  if (route === "quan-tri" && isAdminUser()) {
    renderAdminPanel();
    loadAdminData();
  }
  if (route === "kho-hoc-lieu" && state.user) {
    if (!state.documents.length) loadDocuments();
    else renderDocuments();
  }
}

/* -------------------- Bulletproof Modal Scroll Lock & Slim Top Progress Bar -------------------- */
let _isBodyScrollLocked = false;
let _lockedScrollY = 0;

function syncBodyModalLock() {
  const hasOpen =
    $$(".modal-backdrop.open").length > 0 ||
    ($("#lightbox") && $("#lightbox").classList.contains("open"));

  if (hasOpen && !_isBodyScrollLocked) {
    _lockedScrollY = window.scrollY || 0;
    const sbWidth = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.classList.add("modal-open");
    document.body.classList.add("modal-open");
    document.body.style.position = "fixed";
    document.body.style.top = `-${_lockedScrollY}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
    if (sbWidth > 0) document.body.style.paddingRight = `${sbWidth}px`;
    _isBodyScrollLocked = true;
  } else if (!hasOpen && _isBodyScrollLocked) {
    document.documentElement.classList.remove("modal-open");
    document.body.classList.remove("modal-open");
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    document.body.style.paddingRight = "";
    _isBodyScrollLocked = false;
    window.scrollTo({ top: _lockedScrollY, behavior: "instant" });
  }
}

function guardModalWheel(e) {
  if (!_isBodyScrollLocked) return;
  const scrollable = e.target.closest(".modal-body");
  if (!scrollable || scrollable.scrollHeight <= scrollable.clientHeight + 1) {
    e.preventDefault();
    return;
  }
  const atTop = scrollable.scrollTop <= 0 && e.deltaY < 0;
  const atBottom = scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 && e.deltaY > 0;
  if (atTop || atBottom) e.preventDefault();
}

const _modalProgTimers = new Map();
function ensureModalProgressBar(modalId) {
  const box = document.querySelector(`#${modalId} .modal-box`);
  if (!box) return null;
  let wrap = box.querySelector(".modal-top-progress");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = "modal-top-progress";
    wrap.innerHTML = `<div class="modal-top-progress-bar"></div>`;
    box.insertBefore(wrap, box.firstChild);
  }
  return wrap;
}

const modalProgress = {
  start(modalId, initialPct = 20) {
    const wrap = ensureModalProgressBar(modalId);
    if (!wrap) return;
    clearInterval(_modalProgTimers.get(modalId));
    const bar = wrap.querySelector(".modal-top-progress-bar");
    let cur = initialPct;
    wrap.classList.add("active");
    bar.style.width = `${cur}%`;
    const t = setInterval(() => {
      if (cur < 86) {
        cur += Math.max(1.5, (86 - cur) * 0.14);
        bar.style.width = `${cur.toFixed(1)}%`;
      }
    }, 180);
    _modalProgTimers.set(modalId, t);
  },
  set(modalId, pct) {
    const wrap = ensureModalProgressBar(modalId);
    if (!wrap) return;
    wrap.classList.add("active");
    wrap.querySelector(".modal-top-progress-bar").style.width = `${Math.max(0, Math.min(100, pct))}%`;
  },
  done(modalId) {
    clearInterval(_modalProgTimers.get(modalId));
    _modalProgTimers.delete(modalId);
    const wrap = ensureModalProgressBar(modalId);
    if (!wrap) return;
    const bar = wrap.querySelector(".modal-top-progress-bar");
    bar.style.width = "100%";
    setTimeout(() => {
      wrap.classList.remove("active");
      setTimeout(() => {
        if (!wrap.classList.contains("active")) bar.style.width = "0%";
      }, 220);
    }, 180);
  },
  fail(modalId) {
    clearInterval(_modalProgTimers.get(modalId));
    _modalProgTimers.delete(modalId);
    const wrap = ensureModalProgressBar(modalId);
    if (!wrap) return;
    wrap.classList.remove("active");
    wrap.querySelector(".modal-top-progress-bar").style.width = "0%";
  },
};

function openModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.add("open");
    const body = el.querySelector(".modal-body");
    if (body) body.scrollTop = 0;
    syncBodyModalLock();
  }
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove("open");
    if (id === "docDetailModal") {
      clearDocViewerPool();
    }
    syncBodyModalLock();
  }
}

let _confirmResolver = null;
function askConfirm({ title = "Xác nhận xóa", message = "Bạn có chắc chắn muốn xóa mục này?", confirmText = "Xác nhận xóa" } = {}) {
  return new Promise((resolve) => {
    _confirmResolver = resolve;
    const titleEl = $("#confirmDialogTitle");
    const msgEl = $("#confirmDialogMsg");
    const okEl = $("#confirmOkBtn");
    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    if (okEl) okEl.textContent = confirmText;
    openModal("confirmDialogModal");
  });
}

function resolveConfirmDialog(result) {
  closeModal("confirmDialogModal");
  if (_confirmResolver) {
    const fn = _confirmResolver;
    _confirmResolver = null;
    fn(!!result);
  }
}

/* -------------------- Render: Settings & Branding -------------------- */
function renderSettings() {
  const s = state.settings;
  const siteName = s.site_name || "Kho học liệu số môn Ngữ văn cấp THPT";
  const city = s.city_label || "thành phố Đà Nẵng";
  const year = state.realtime.current_school_year || s.school_year || "2026 - 2027";
  const fullTitle = [siteName, city].filter(Boolean).join(" ");

  document.title = fullTitle;
  $("#headerSiteName").textContent = siteName;
  $("#headerCityLabel").textContent = city;

  if ($("#heroYearBadge")) $("#heroYearBadge").textContent = `Năm học ${year} • ${city}`;
  if ($("#heroMainTitle")) $("#heroMainTitle").textContent = siteName;
  if ($("#heroCityAccent")) $("#heroCityAccent").textContent = city;
  if ($("#heroDescText") && s.hero_desc) $("#heroDescText").textContent = s.hero_desc;

  if ($("#homeAboutHeading")) $("#homeAboutHeading").textContent = s.about_title || "Sở Giáo dục và Đào tạo thành phố Đà Nẵng";
  if ($("#homeAboutText")) $("#homeAboutText").textContent = s.intro || "";
  if ($("#homeAboutQuote")) {
    const qText = (s.about_quote || "").replace(/^[“"]|[”"]$/g, "");
    $("#homeAboutQuote").textContent = qText;
    $("#homeAboutQuote").classList.toggle("hidden", !qText);
  }

  $("#footerSiteName").textContent = siteName;
  $("#footerCityLabel").textContent = city;
  $("#footerSlogan").textContent = s.slogan || "GÌN GIỮ TINH HOA NGÔN NGỮ – KẾT NỐI CHUYÊN MÔN – LAN TỎA VĂN HÓA ĐỌC";
  $("#footerCopyright").textContent = `© 2026 ${fullTitle}`;

  if ($("#setSiteName")) {
    $("#setSiteName").value = siteName;
    $("#setSchoolYear").value = year;
    $("#setCityLabel").value = city;
    $("#setSlogan").value = s.slogan || "";
    $("#setIntro").value = s.intro || "";
  }
}

/* -------------------- Render: Tab 1 — Hero Photo Slider -------------------- */
function goToHomeSlide(idx) {
  const slides = $$("#homeHeroSlider .home-slide");
  const dots = $$("#homeSliderDots .home-slider-dot");
  if (!slides.length) return;
  state.homeSlideIdx = (idx + slides.length) % slides.length;
  slides.forEach((s, i) => s.classList.toggle("active", i === state.homeSlideIdx));
  dots.forEach((d, i) => d.classList.toggle("active", i === state.homeSlideIdx));
}

function renderHeroMosaic() {
  const slider = $("#homeHeroSlider");
  const dotsWrap = $("#homeSliderDots");
  if (!slider || !dotsWrap) return;

  if (state.homeSlideTimer) {
    clearInterval(state.homeSlideTimer);
    state.homeSlideTimer = null;
  }

  slider.querySelectorAll(".home-slide").forEach((el) => el.remove());
  dotsWrap.innerHTML = "";

  const featured = state.photos.filter((p) => p.image_url).slice(0, 6);
  const prevBtn = $("#homeSliderPrev");
  const nextBtn = $("#homeSliderNext");
  if (prevBtn) prevBtn.classList.toggle("hidden", featured.length <= 1);
  if (nextBtn) nextBtn.classList.toggle("hidden", featured.length <= 1);

  if (!featured.length) {
    const emptySlide = document.createElement("div");
    emptySlide.className = "home-slide active";
    emptySlide.innerHTML = `
      <div class="empty-frame-center" style="height:100%;">
        <div class="empty-frame-icon">${ICON_FRAME}</div>
        <div class="empty-frame-title">Chưa có ảnh sinh hoạt cụm</div>
      </div>
    `;
    slider.insertBefore(emptySlide, slider.firstChild);
    return;
  }

  featured.forEach((p, idx) => {
    const slide = document.createElement("div");
    slide.className = `home-slide${idx === 0 ? " active" : ""}`;
    slide.innerHTML = `
      <img src="${p.image_url}" alt="${escapeHtml(p.title)}" />
      <div class="home-slide-caption">
        <span class="home-slide-title">${escapeHtml(p.title)}</span>
        <span class="home-slide-tag">${escapeHtml(p.category || "")}</span>
      </div>
    `;
    slide.addEventListener("click", () => openLightbox(featured, idx));
    slider.insertBefore(slide, slider.firstChild);

    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = `home-slider-dot${idx === 0 ? " active" : ""}`;
    dot.setAttribute("aria-label", `Ảnh ${idx + 1}`);
    dot.addEventListener("click", () => goToHomeSlide(idx));
    dotsWrap.appendChild(dot);
  });

  state.homeSlideIdx = 0;
  if (featured.length > 1) {
    state.homeSlideTimer = setInterval(() => goToHomeSlide(state.homeSlideIdx + 1), 4500);
  }
}

/* -------------------- Render: Tab 1 — 5 Schools Strip -------------------- */
function renderHomeSchools() {
  const wrap = $("#homeSchoolsGrid");
  if (!wrap) return;
  wrap.innerHTML = state.schools
    .map((sc) => {
      const av = sc.avatar_url
        ? `<img src="${sc.avatar_url}" alt="${escapeHtml(sc.name)}" />`
        : escapeHtml(getInitials(sc.name));
      return `
        <article class="school-chip-card">
          <div class="school-chip-top">
            <div class="school-monogram" style="background:${escapeHtml(sc.avatar_color || "#881337")}">${av}</div>
            <div>
              <span class="school-code-badge">${escapeHtml(sc.code)}</span>
              <div class="school-chip-district">${escapeHtml(sc.district || "TP. Đà Nẵng")}</div>
            </div>
          </div>
          <h3 class="school-chip-name">${escapeHtml(sc.name)}</h3>
        </article>
      `;
    })
    .join("");
}

/* -------------------- Render: Tab 1 — Per-Section Admin-Configured Layout (Lưới ảnh / Banner chạy) -------------------- */
function renderHomeCategoryShowcase() {
  const wrap = $("#homePhotoStrips");
  if (!wrap) return;
  const showEdit = isHomeEditMode();

  if (!state.activities.length) {
    wrap.innerHTML = `<div class="container"><div class="empty-state-box">Chưa có đợt sinh hoạt cụm nào.</div></div>`;
    return;
  }

  let marqueeCount = 0;

  wrap.innerHTML = state.activities
    .map((act) => {
      const catPhotos = state.photos.filter((p) => !p.slot_key && p.category === act.name);
      const mode = act.display_mode === "marquee" ? "marquee" : "bento";
      const editBtn = showEdit
        ? `<button type="button" class="icon-edit-square" data-edit-cat="${escapeHtml(act.name)}" title="Chỉnh sửa ảnh ${escapeHtml(act.name)}">${ICON_PENCIL}</button>`
        : "";

      const headerHtml = `
        <div class="strip-head">
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <h3 class="strip-title">${escapeHtml(act.name)}</h3>
            <span class="strip-count">${catPhotos.length} ảnh</span>
          </div>
          ${editBtn}
        </div>
      `;

      if (catPhotos.length === 0) {
        return `
          <div class="strip-block">
            <div class="container">
              ${headerHtml}
              <div class="empty-state-box" style="padding:26px 20px;">
                Chưa có ảnh cho <strong>${escapeHtml(act.name)}</strong>.
              </div>
            </div>
          </div>
        `;
      }

      // Admin selected "Banner chạy" for this section (marquee for >= 4 photos; Bento fallback if <= 3)
      if (mode === "marquee" && catPhotos.length >= 4) {
        const reverseCls = marqueeCount % 2 === 1 ? "reverse" : "";
        marqueeCount += 1;
        const cardsHtml = catPhotos
          .map(
            (p, idx) => `
            <div class="marquee-card" data-strip-cat="${escapeHtml(act.name)}" data-strip-idx="${idx}">
              <img src="${p.image_url}" alt="${escapeHtml(p.title)}" loading="lazy" />
              <div class="marquee-card-cap">${escapeHtml(p.title)}</div>
            </div>
          `
          )
          .join("");
        const durSec = Math.max(26, catPhotos.length * 6);
        return `
          <div class="strip-block" data-section-mode="marquee">
            <div class="container">${headerHtml}</div>
            <div class="marquee-viewport">
              <div class="marquee-track ${reverseCls}" style="--marquee-dur:${durSec}s;">
                <div class="marquee-group">${cardsHtml}</div>
                <div class="marquee-group" aria-hidden="true">${cardsHtml}</div>
              </div>
            </div>
          </div>
        `;
      }

      // Admin selected "Lưới ảnh" (Editorial Bento Grid: 1 Large Left + Symmetric 2x2 Right)
      const shown = catPhotos.slice(0, 5);
      const countCls = shown.length < 5 ? `count-${shown.length}` : "";
      const remaining = catPhotos.length - shown.length;
      const tilesHtml = shown
        .map((p, idx) => {
          const isLead = idx === 0 && shown.length >= 3;
          const isLastWithMore = idx === shown.length - 1 && remaining > 0;
          return `
            <div class="bento-tile ${isLead ? "is-lead" : ""}" data-strip-cat="${escapeHtml(act.name)}" data-strip-idx="${idx}">
              <img src="${p.image_url}" alt="${escapeHtml(p.title)}" loading="lazy" />
              ${
                isLastWithMore
                  ? `<div class="bento-more-overlay">+${remaining}<span>Xem tất cả ${catPhotos.length} ảnh</span></div>`
                  : `<div class="bento-tile-cap">${escapeHtml(p.title)}</div>`
              }
            </div>
          `;
        })
        .join("");

      return `
        <div class="strip-block" data-section-mode="bento">
          <div class="container">
            ${headerHtml}
            <div class="bento-editorial-grid ${countCls}">${tilesHtml}</div>
          </div>
        </div>
      `;
    })
    .join("");

  wrap.querySelectorAll("[data-edit-cat]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openActivityEditor(btn.dataset.editCat);
    });
  });

  // Click any photo card (Bento or Marquee) -> open Lightbox
  wrap.querySelectorAll("[data-strip-cat]").forEach((card) => {
    card.addEventListener("click", () => {
      const cat = card.dataset.stripCat;
      const idx = Number(card.dataset.stripIdx) || 0;
      const list = state.photos.filter((p) => !p.slot_key && p.category === cat);
      if (list.length) openLightbox(list, idx);
    });
  });
}

/* -------------------- Render: Auth UI & Role Permissions -------------------- */
function renderAuthUI() {
  const u = state.user;
  const isAdmin = isAdminUser();
  const isSchool = isSchoolUser();
  const homeEditActive = isHomeEditMode();

  if (!u) {
    $("#openLoginBtn").classList.remove("hidden");
    $("#avatarMenuWrap").classList.add("hidden");
    $("#editModeToggleBtn").classList.add("hidden");
    $("#navLinks").classList.add("hidden");
    $("#mobileMenuBtn").classList.add("hidden");
    $("#navDocsLink").classList.add("hidden");
    $("#navAdminLink").classList.add("hidden");

    $("#openHomeEditorBtn")?.classList.add("hidden");
    $("#openActivityEditorBtn")?.classList.add("hidden");
    $("#openUploadDocBtn")?.classList.add("hidden");
    $("#openFolderManagerBtn")?.classList.add("hidden");

    if (state.currentRoute === "kho-hoc-lieu" || state.currentRoute === "quan-tri") {
      navigateTo("trang-chu");
    }
    return;
  }

  $("#openLoginBtn").classList.add("hidden");
  $("#avatarMenuWrap").classList.remove("hidden");
  $("#navLinks").classList.remove("hidden");
  $("#mobileMenuBtn").classList.remove("hidden");

  const avHtml = u.avatar_url
    ? `<img src="${u.avatar_url}" alt="${escapeHtml(u.full_name)}" />`
    : escapeHtml(getInitials(u.full_name));
  $("#avatarTriggerInner").innerHTML = avHtml;
  if ($("#ddPopBadge")) $("#ddPopBadge").innerHTML = avHtml;

  const chipLabel =
    u.role === "school"
      ? formatSchoolClusterLabel(u.school_name || u.full_name, u.school_cluster)
      : u.full_name;
  if ($("#chipUserName")) $("#chipUserName").textContent = chipLabel;

  $("#ddUserName").textContent = u.full_name;
  $("#ddUserHandle").textContent = `@${u.username}`;
  $("#ddAdminBtn").classList.toggle("hidden", !isAdmin);
  $("#ddStorageBtn").classList.toggle("hidden", !isAdmin);
  $("#ddProfileBtn").classList.toggle("hidden", u.role === "guest");
  $("#ddMyDocsBtn")?.classList.toggle("hidden", !(isAdmin || isSchool));

  // Pencil <-> Eye Edit Mode Toggle ONLY on Trang chủ for Admin
  const editBtn = $("#editModeToggleBtn");
  const showHeaderToggle = isAdmin && state.currentRoute === "trang-chu";
  editBtn.classList.toggle("hidden", !showHeaderToggle);
  editBtn.classList.toggle("active", state.editMode);
  if (state.editMode) {
    $("#editModeIcon").innerHTML = ICON_EYE;
    $("#editModeLabel").textContent = "Xem hiển thị";
    editBtn.title = "Quay lại giao diện hiển thị";
  } else {
    $("#editModeIcon").innerHTML = ICON_PENCIL;
    $("#editModeLabel").textContent = "";
    editBtn.title = "Bật chế độ chỉnh sửa Trang chủ";
  }

  $("#navDocsLink").classList.remove("hidden");
  $("#navAdminLink").classList.toggle("hidden", !isAdmin);

  // Trang chủ edit controls appear ONLY in Admin Edit Mode
  $("#openHomeEditorBtn")?.classList.toggle("hidden", !homeEditActive);
  $("#openActivityEditorBtn")?.classList.toggle("hidden", !homeEditActive);

  // Kho học liệu is ALWAYS edit-ready by default for Admin & School accounts
  $("#openUploadDocBtn").classList.toggle("hidden", !(isAdmin || isSchool));
  $("#openFolderManagerBtn").classList.toggle("hidden", !isAdmin);

  if (state.currentRoute === "quan-tri" && !isAdmin) {
    navigateTo("trang-chu");
  }
}

/* -------------------- Render: Tab 2 — Kho Học Liệu (Ribbon + Rail + Cards/Table) -------------------- */
function isKtdgCategory(cat) {
  const s = String(cat || "").toLowerCase();
  return s.includes("kiểm tra") && s.includes("đánh giá");
}

function isKtdkCategory(cat) {
  const s = String(cat || "").toLowerCase();
  if (isKtdgCategory(s)) return false;
  return (
    s.includes("ktđk") ||
    s.includes("ktdk") ||
    (s.includes("kiểm tra") && (s.includes("định kì") || s.includes("định kỳ")))
  );
}

function parseKtdkTerm(code) {
  const s = String(code || "").trim().toLowerCase();
  if (!s) return "";
  if (s.includes("giữa") || s === "gk") return "Giữa kì";
  if (s.includes("cuối") || s === "ck") return "Cuối kì";
  return "";
}

function isKhbdCategory(cat) {
  const s = String(cat || "").toLowerCase();
  return s.includes("kế hoạch bài dạy") || s.includes("khbd");
}

function parseKhbdGrade(code) {
  const s = String(code || "").trim().toLowerCase();
  if (!s) return "";
  if (s.includes("10")) return "Khối 10";
  if (s.includes("11")) return "Khối 11";
  if (s.includes("12")) return "Khối 12";
  return "";
}

function khbdGradeBadgeClass(grade) {
  if (grade === "Khối 11") return "badge-grade is-g11";
  if (grade === "Khối 12") return "badge-grade is-g12";
  return "badge-grade";
}

function parseKtdgCode(code) {
  const parts = String(code || "").split("|").map((x) => x.trim());
  const type = KTDG_TYPES.includes(parts[0]) ? parts[0] : KTDG_TYPES[0];
  const grade = KTDG_GRADES.includes(parts[1]) ? parts[1] : KTDG_GRADES[0];
  return { type, grade };
}

function getDocFolderNames() {
  return state.docFolders.length
    ? state.docFolders.map((f) => f.name)
    : ["Hoạt động sáng kiến", "Sinh hoạt chuyên đề", "Ngân hàng đề thi", "Ngân hàng đề kiểm tra định kì", "Kế hoạch bài dạy"];
}

function getDocFiles(d) {
  if (!d) return [];
  if (Array.isArray(d.files)) return d.files;
  const rawUrl = String(d.file_url || "").trim();
  if (rawUrl.startsWith("[")) {
    try {
      const arr = JSON.parse(rawUrl);
      if (Array.isArray(arr)) return arr.filter((x) => x && x.url);
    } catch {}
  }
  if (rawUrl) return [{ name: String(d.file_name || "Tệp đính kèm"), url: rawUrl, size: Number(d.file_size || 0) }];
  return [];
}

function isAdminAuthoredDoc(d) {
  if (!d) return false;
  if (d.school_id) return false;
  const name = String(d.school_name || d.uploaded_by_name || "").trim().toLowerCase();
  return !name || name.includes("quản trị");
}

function upsertDocumentInState(rawDoc) {
  if (!rawDoc || !rawDoc.id) return;
  const sc = rawDoc.school_id ? state.schools.find((s) => Number(s.id) === Number(rawDoc.school_id)) : null;
  const doc = {
    ...rawDoc,
    school_cluster: rawDoc.school_cluster || (sc ? sc.cluster || "" : ""),
    files: getDocFiles(rawDoc),
  };
  const idx = state.documents.findIndex((x) => Number(x.id) === Number(doc.id));
  if (idx >= 0) state.documents[idx] = doc;
  else state.documents.unshift(doc);
  state.documents.sort(
    (a, b) =>
      String(b.school_year || "").localeCompare(String(a.school_year || "")) ||
      String(b.doc_date || "").localeCompare(String(a.doc_date || "")) ||
      Number(b.id) - Number(a.id)
  );
  renderDocuments();
}

function isMyUploadedDoc(d) {
  if (!state.user || !d) return false;
  if (isSchoolUser()) {
    return (state.user.school_id && d.school_id === state.user.school_id) || d.uploaded_by === state.user.id;
  }
  if (isAdminUser()) {
    return d.uploaded_by === state.user.id || (!d.school_id && (d.school_name || "") === "Quản trị viên");
  }
  return false;
}

function renderDocuments() {
  if (!state.user) return;
  const docs = state.documents;

  // 1. Scope Toggle Pills (Tất cả học liệu | Học liệu của tôi — for School & Admin)
  const canHaveMyDocs = isAdminUser() || isSchoolUser();
  if (!canHaveMyDocs) state.docScopeFilter = "all";
  const scopeEl = $("#docScopePills");
  if (scopeEl) {
    if (canHaveMyDocs) {
      const myCount = docs.filter(isMyUploadedDoc).length;
      scopeEl.classList.remove("hidden");
      scopeEl.innerHTML = `
        <button type="button" class="year-pill-btn ${state.docScopeFilter === "all" ? "active" : ""}" data-doc-scope="all">Tất cả học liệu</button>
        <button type="button" class="year-pill-btn ${state.docScopeFilter === "mine" ? "active" : ""}" data-doc-scope="mine">Học liệu của tôi (${myCount})</button>
      `;
      scopeEl.querySelectorAll("[data-doc-scope]").forEach((b) => {
        b.addEventListener("click", () => {
          state.docScopeFilter = b.dataset.docScope;
          resetDocSearch();
          renderDocuments();
        });
      });
    } else {
      scopeEl.classList.add("hidden");
      scopeEl.innerHTML = "";
    }
  }

  // 2. Year Filter Dropdown (Default: "Tất cả năm học"; auto-adds new academic year every Sept 5)
  const years = Array.from(
    new Set([...(state.realtime.available_school_years || []), ...docs.map((d) => d.school_year || state.realtime.current_school_year)])
  ).sort((a, b) => b.localeCompare(a));

  const yrSel = $("#docYearFilterSelect");
  if (yrSel) {
    const curYrVal = state.docYearFilter;
    const yrOpts = [`<option value="all">Tất cả năm học</option>`];
    years.forEach((yr) => {
      yrOpts.push(`<option value="${escapeHtml(yr)}">Năm học ${escapeHtml(yr)}</option>`);
    });
    yrSel.innerHTML = yrOpts.join("");
    yrSel.value = curYrVal === "all" || years.includes(curYrVal) ? curYrVal : "all";
  }

  // Base list filtered by Scope & Year
  const baseByYearSchool = docs.filter((d) => {
    if (state.docScopeFilter === "mine" && !isMyUploadedDoc(d)) return false;
    if (state.docYearFilter !== "all" && (d.school_year || state.realtime.current_school_year) !== state.docYearFilter) return false;
    return true;
  });

  // 3. Left Category Rail (clean folders, no cluster switches)
  const folderNames = getDocFolderNames();
  const railEl = $("#docCategoryRail");
  const allFolders = [{ key: "all", label: "Tất cả học liệu" }, ...folderNames.map((name) => ({ key: name, label: name }))];

  railEl.innerHTML = allFolders
    .map((f) => {
      const isAct = state.docCatFilter === f.key;
      const cnt = baseByYearSchool.filter((d) => f.key === "all" || d.category === f.key).length;
      return `
        <div class="rail-node">
          <button type="button" class="rail-item ${isAct ? "active" : ""}" data-rail-cat="${escapeHtml(f.key)}">
            <span class="rail-item-name" title="${escapeHtml(f.label)}">${escapeHtml(f.label)}</span>
            <span class="rail-badge">${cnt}</span>
          </button>
        </div>
      `;
    })
    .join("");

  const autoPickPopulatedKtdg = (folderKey) => {
    if (!isKtdgCategory(folderKey)) return;
    const inCat = baseByYearSchool.filter((d) => d.category === folderKey);
    const hasCurrent = inCat.some((d) => {
      const p = parseKtdgCode(d.code);
      return p.type === state.docKtdgType && p.grade === state.docKtdgGrade;
    });
    if (!hasCurrent && inCat.length) {
      const p = parseKtdgCode(inCat[0].code);
      state.docKtdgType = p.type;
      state.docKtdgGrade = p.grade;
    }
  };

  railEl.querySelectorAll("[data-rail-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.docCatFilter = btn.dataset.railCat;
      state.docKtdkTermFilter = "all";
      state.docKhbdGradeFilter = "all";
      resetDocSearch();
      autoPickPopulatedKtdg(state.docCatFilter);
      renderDocuments();
    });
  });

  // 4. Sub-filter bar (KTĐK: Tất cả / Giữa kì / Cuối kì; KHBD: Tất cả / Khối 10 / Khối 11 / Khối 12; or KTĐG)
  const inKtdg = isKtdgCategory(state.docCatFilter);
  const inKtdk = isKtdkCategory(state.docCatFilter);
  const inKhbd = isKhbdCategory(state.docCatFilter);
  const ktdgBar = $("#docKtdgSubbar");
  const baseInFolder = baseByYearSchool.filter(
    (d) => state.docCatFilter === "all" || d.category === state.docCatFilter
  );

  if (inKtdk) {
    ktdgBar.classList.remove("hidden");
    const gkCount = baseInFolder.filter((d) => parseKtdkTerm(d.code) === "Giữa kì").length;
    const ckCount = baseInFolder.filter((d) => parseKtdkTerm(d.code) === "Cuối kì").length;
    const termOpts = [
      { key: "all", label: `Tất cả (${baseInFolder.length})` },
      { key: "Giữa kì", label: `Giữa kì (${gkCount})` },
      { key: "Cuối kì", label: `Cuối kì (${ckCount})` },
    ];
    ktdgBar.innerHTML = `<div class="ktdg-group">${termOpts
      .map(
        (opt) =>
          `<button type="button" class="ktdg-btn ${state.docKtdkTermFilter === opt.key ? "active" : ""}" data-ktdk-term-filter="${escapeHtml(opt.key)}">${escapeHtml(opt.label)}</button>`
      )
      .join("")}</div>`;
    ktdgBar.querySelectorAll("[data-ktdk-term-filter]").forEach((b) =>
      b.addEventListener("click", () => {
        state.docKtdkTermFilter = b.dataset.ktdkTermFilter;
        resetDocSearch();
        renderDocuments();
      })
    );
  } else if (inKhbd) {
    ktdgBar.classList.remove("hidden");
    const gradeOpts = [
      { key: "all", label: `Tất cả (${baseInFolder.length})` },
      ...KHBD_GRADES.map((g) => ({
        key: g,
        label: `${g} (${baseInFolder.filter((d) => parseKhbdGrade(d.code) === g).length})`,
      })),
    ];
    ktdgBar.innerHTML = `<div class="ktdg-group">${gradeOpts
      .map(
        (opt) =>
          `<button type="button" class="ktdg-btn ${state.docKhbdGradeFilter === opt.key ? "active" : ""}" data-khbd-grade-filter="${escapeHtml(opt.key)}">${escapeHtml(opt.label)}</button>`
      )
      .join("")}</div>`;
    ktdgBar.querySelectorAll("[data-khbd-grade-filter]").forEach((b) =>
      b.addEventListener("click", () => {
        state.docKhbdGradeFilter = b.dataset.khbdGradeFilter;
        resetDocSearch();
        renderDocuments();
      })
    );
  } else if (inKtdg) {
    ktdgBar.classList.remove("hidden");
    const typeBtns = KTDG_TYPES.map((t) => {
      const cnt = baseInFolder.filter((d) => parseKtdgCode(d.code).type === t).length;
      return `<button type="button" class="ktdg-btn ${state.docKtdgType === t ? "active" : ""}" data-ktdg-type="${escapeHtml(t)}">${escapeHtml(t)} (${cnt})</button>`;
    }).join("");
    const gradeBtns = KTDG_GRADES.map((g) => {
      const cnt = baseInFolder.filter((d) => {
        const p = parseKtdgCode(d.code);
        return p.type === state.docKtdgType && p.grade === g;
      }).length;
      return `<button type="button" class="ktdg-btn ${state.docKtdgGrade === g ? "active" : ""}" data-ktdg-grade="${escapeHtml(g)}">${escapeHtml(g)} (${cnt})</button>`;
    }).join("");

    ktdgBar.innerHTML = `<div class="ktdg-group">${typeBtns}</div><div class="ktdg-group">${gradeBtns}</div>`;
    ktdgBar.querySelectorAll("[data-ktdg-type]").forEach((b) =>
      b.addEventListener("click", () => {
        state.docKtdgType = b.dataset.ktdgType;
        renderDocuments();
      })
    );
    ktdgBar.querySelectorAll("[data-ktdg-grade]").forEach((b) =>
      b.addEventListener("click", () => {
        state.docKtdgGrade = b.dataset.ktdgGrade;
        renderDocuments();
      })
    );
  } else {
    ktdgBar.classList.add("hidden");
    ktdgBar.innerHTML = "";
  }

  // 5. Final search filter
  const q = state.docSearch.trim().toLowerCase();
  const filtered = baseInFolder.filter((d) => {
    if (inKtdk && state.docKtdkTermFilter !== "all") {
      if (parseKtdkTerm(d.code) !== state.docKtdkTermFilter) return false;
    }
    if (inKhbd && state.docKhbdGradeFilter !== "all") {
      if (parseKhbdGrade(d.code) !== state.docKhbdGradeFilter) return false;
    }
    if (inKtdg) {
      const p = parseKtdgCode(d.code);
      if (p.type !== state.docKtdgType || p.grade !== state.docKtdgGrade) return false;
    }
    if (q) {
      const scBadge = formatSchoolClusterLabel(d.school_name || d.uploaded_by_name, d.school_cluster);
      const hay = `${d.title} ${d.summary} ${d.school_name} ${scBadge} ${d.uploaded_by_name} ${d.category} ${d.school_year} ${d.code || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const listWrap = $("#docListContainer");
  if (!filtered.length) {
    listWrap.innerHTML = `
      <div class="empty-state-box">
        <h4 style="margin:0 0 6px; font-family:var(--font-serif);">Chưa có học liệu phù hợp</h4>
        <p style="margin:0; font-size:0.88rem;">Hãy thử chọn năm học, trường hoặc danh mục khác, hoặc nhấn "Đăng tải học liệu" để đóng góp tài liệu mới.</p>
      </div>
    `;
    return;
  }

  listWrap.innerHTML = `
    <div class="doc-cards-grid">
      ${filtered
        .map((d) => {
          const canMod = isAdminUser() || (isSchoolUser() && d.uploaded_by === state.user.id);
          const files = getDocFiles(d);
          const schoolDisplay = formatSchoolClusterLabel(d.school_name || d.uploaded_by_name, d.school_cluster);
          const hideAuthor = isAdminAuthoredDoc(d);
          const ktdkTerm = isKtdkCategory(d.category) ? parseKtdkTerm(d.code) : "";
          const khbdGrade = isKhbdCategory(d.category) ? parseKhbdGrade(d.code) : "";
          return `
            <article class="doc-card">
              <div class="doc-card-body">
                <div class="doc-badges">
                  <span class="badge badge-cat">${escapeHtml(d.category)}</span>
                  ${ktdkTerm ? `<span class="badge badge-term ${ktdkTerm === "Cuối kì" ? "is-ck" : ""}">${escapeHtml(ktdkTerm)}</span>` : ""}
                  ${khbdGrade ? `<span class="badge ${khbdGradeBadgeClass(khbdGrade)}">${escapeHtml(khbdGrade)}</span>` : ""}
                  ${files.length > 0 ? `<span class="badge badge-files">${files.length} tệp</span>` : ""}
                </div>
                <h4 class="doc-title" data-open-doc="${d.id}">${escapeHtml(d.title)}</h4>
                ${d.summary ? `<p class="doc-summary">${escapeHtml(d.summary)}</p>` : ""}
                <div class="doc-date-meta" style="margin-top:9px;">
                  ${hideAuthor ? "" : `<strong class="doc-meta-author">${escapeHtml(schoolDisplay)}</strong> • `}Năm học ${escapeHtml(d.school_year)}${d.doc_date ? " • " + formatDateVN(d.doc_date) : ""}
                </div>
              </div>
              <div class="doc-card-side">
                <button type="button" class="doc-view-icon-btn" data-open-doc="${d.id}" title="Xem tài liệu" aria-label="Xem tài liệu">${ICON_EYE}</button>
                ${
                  canMod
                    ? `<button type="button" class="tbl-icon-btn" data-edit-doc="${d.id}" title="Chỉnh sửa">${ICON_PENCIL}</button>
                       <button type="button" class="tbl-icon-btn danger" data-del-doc="${d.id}" title="Xóa">${ICON_X}</button>`
                    : ""
                }
              </div>
            </article>
          `;
        })
        .join("")}
    </div>
  `;

  listWrap.querySelectorAll("[data-open-doc]").forEach((el) =>
    el.addEventListener("click", () => openDocDetail(Number(el.dataset.openDoc)))
  );
  listWrap.querySelectorAll("[data-edit-doc]").forEach((btn) =>
    btn.addEventListener("click", () => openDocModal(Number(btn.dataset.editDoc)))
  );
  listWrap.querySelectorAll("[data-del-doc]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const ok = await askConfirm({
        title: "Xóa tài liệu này?",
        message: "Tài liệu và tệp đính kèm sẽ bị xóa khỏi Kho học liệu và không thể khôi phục.",
        confirmText: "Xóa tài liệu",
      });
      if (!ok) return;
      try {
        const delId = Number(btn.dataset.delDoc);
        await apiFetch(`/api/documents/${delId}`, { method: "DELETE" });
        state.documents = state.documents.filter((x) => Number(x.id) !== delId);
        renderDocuments();
        showToast("Đã xóa tài liệu.", "success");
      } catch (e) {
        showToast(e.message, "error");
      }
    })
  );
}

function getFileDirectDownloadUrl(fileObj) {
  if (!fileObj || !fileObj.url) return "";
  const u = String(fileObj.url).trim();
  const fname = String(fileObj.name || "tailieu").trim();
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
    if (u.includes("/storage/v1/object/public/")) {
      const sep = u.includes("?") ? "&" : "?";
      return `${u}${sep}download=${encodeURIComponent(fname)}`;
    }
    return u;
  }
  return `${u}?download=1&name=${encodeURIComponent(fname)}`;
}

function getDriveEmbedUrlClient(rawUrl) {
  const u = String(rawUrl || "").trim();
  if (!/^https?:\/\//i.test(u)) return "";
  let m = u.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return `https://drive.google.com/file/d/${m[1]}/preview`;
  m = u.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/);
  if (m) return `https://drive.google.com/file/d/${m[1]}/preview`;
  m = u.match(/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return `https://docs.google.com/${m[1]}/d/${m[2]}/preview`;
  m = u.match(/drive\.google\.com\/drive\/folders\/([a-zA-Z0-9_-]+)/);
  if (m) return `https://drive.google.com/embeddedfolderview?id=${m[1]}#list`;
  return "";
}

function getFileEmbedDescriptor(fileObj) {
  if (!fileObj || !fileObj.url) return { type: "card" };
  const fileUrl = String(fileObj.url).trim();
  const fileName = String(fileObj.name || "").trim();
  const extractExt = (s) => {
    const clean = String(s || "").split(/[?#]/)[0];
    const dot = clean.lastIndexOf(".");
    return dot > 0 ? clean.slice(dot).toLowerCase() : "";
  };
  const ext = extractExt(fileName) || extractExt(fileUrl);

  const driveEmbed = getDriveEmbedUrlClient(fileUrl);
  if (driveEmbed) return { type: "iframe", src: driveEmbed };
  if (ext === ".pdf") return { type: "iframe", src: fileUrl };
  if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".jfif"].includes(ext)) return { type: "image", src: fileUrl };
  if ([".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx"].includes(ext) && /^https?:\/\//i.test(fileUrl)) {
    return { type: "iframe", src: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fileUrl)}` };
  }
  return { type: "card" };
}

let _docViewerSessionId = 0;
let _docViewerPanes = new Map();
let _docViewerPreloadTimers = [];

function clearDocViewerPool() {
  _docViewerSessionId += 1;
  _docViewerPreloadTimers.forEach((t) => clearTimeout(t));
  _docViewerPreloadTimers = [];
  _docViewerPanes.clear();
  const frameWrap = $("#detailDocFrameWrap");
  if (frameWrap) frameWrap.innerHTML = "";
}

function openDocDetail(docId, initialFileIdx = 0) {
  const d = state.documents.find((x) => x.id === docId);
  if (!d) return;
  const files = getDocFiles(d);
  const schoolDisplay = formatSchoolClusterLabel(d.school_name || d.uploaded_by_name, d.school_cluster);

  clearDocViewerPool();
  const sessionId = _docViewerSessionId;

  const ktdkTerm = isKtdkCategory(d.category) ? parseKtdkTerm(d.code) : "";
  const khbdGrade = isKhbdCategory(d.category) ? parseKhbdGrade(d.code) : "";
  $("#detailDocBadges").innerHTML = `
    <span class="badge badge-cat">${escapeHtml(d.category)}</span>
    ${ktdkTerm ? `<span class="badge badge-term ${ktdkTerm === "Cuối kì" ? "is-ck" : ""}">${escapeHtml(ktdkTerm)}</span>` : ""}
    ${khbdGrade ? `<span class="badge ${khbdGradeBadgeClass(khbdGrade)}">${escapeHtml(khbdGrade)}</span>` : ""}
    <span class="badge badge-year">Năm học ${escapeHtml(d.school_year)}</span>
  `;
  const hideAuthor = isAdminAuthoredDoc(d);
  $("#detailDocTitle").textContent = d.title;
  $("#detailDocMeta").innerHTML = `
    ${hideAuthor ? "" : `<span>Đơn vị đóng góp: <strong>${escapeHtml(schoolDisplay)}</strong></span>`}
    ${d.doc_date ? `<span>Ngày đăng: <strong>${formatDateVN(d.doc_date)}</strong></span>` : ""}
  `;

  const box = $("#docDetailBox");
  const tabsWrap = $("#detailDocFileTabs");
  const frameWrap = $("#detailDocFrameWrap");
  const contentSheet = $("#detailDocContent");
  const extLink = $("#detailDocExtLink");
  const dlBtn = $("#detailDocDownloadBtn");

  if (files.length > 0) {
    const safeIdx = Math.max(0, Math.min(initialFileIdx, files.length - 1));
    box?.classList.add("has-inline-viewer");
    frameWrap?.classList.remove("hidden");
    contentSheet?.classList.add("hidden");

    const ensurePane = (idx) => {
      if (_docViewerPanes.has(idx)) return _docViewerPanes.get(idx);
      const fileObj = files[idx];
      const pane = document.createElement("div");
      pane.className = "doc-viewer-pane";
      pane.dataset.paneIdx = String(idx);

      const desc = getFileEmbedDescriptor(fileObj);
      if (desc.type === "iframe") {
        const loader = document.createElement("div");
        loader.className = "doc-pane-loader";
        loader.innerHTML = `<div class="doc-pane-spinner"></div><span>Đang tải xem trước...</span>`;
        const iframe = document.createElement("iframe");
        iframe.className = "doc-inline-frame";
        iframe.setAttribute("allow", "autoplay");
        const finishLoad = () => {
          loader.classList.add("done");
          setTimeout(() => loader.remove(), 220);
        };
        iframe.addEventListener("load", finishLoad, { once: true });
        iframe.src = desc.src;
        pane.appendChild(loader);
        pane.appendChild(iframe);
      } else if (desc.type === "image") {
        pane.innerHTML = `<div class="doc-inline-img-wrap"><img src="${escapeHtml(desc.src)}" alt="${escapeHtml(fileObj.name)}" /></div>`;
      } else {
        const dlHref = getFileDirectDownloadUrl(fileObj);
        const textBody = d.content || d.summary || "Nhấn nút Tải xuống ở trên để mở tệp trực tiếp trên thiết bị.";
        pane.innerHTML = `
          <div class="doc-inline-fallback">
            <div class="doc-inline-fallback-card">
              <div class="doc-inline-fallback-banner">
                <div><strong>Tệp đính kèm:</strong> ${escapeHtml(fileObj.name || "Tài liệu")}</div>
                <a class="btn-viewer-dl" href="${escapeHtml(dlHref)}" download="${escapeHtml(fileObj.name || "tailieu")}" ${/^https?:\/\//i.test(dlHref) ? 'target="_blank" rel="noopener"' : ""}>⬇ Tải tệp về máy</a>
              </div>
              <div style="white-space:pre-wrap; font-size:0.93rem; line-height:1.78; color:var(--ink-800);">${escapeHtml(textBody)}</div>
            </div>
          </div>
        `;
      }

      frameWrap?.appendChild(pane);
      _docViewerPanes.set(idx, pane);
      return pane;
    };

    const scheduleNeighborsPreload = (centerIdx) => {
      const candidates = [centerIdx + 1, centerIdx + 2, centerIdx - 1].filter(
        (i) => i >= 0 && i < files.length && !_docViewerPanes.has(i)
      );
      candidates.forEach((targetIdx, step) => {
        const timer = setTimeout(() => {
          if (sessionId !== _docViewerSessionId) return;
          ensurePane(targetIdx);
        }, 450 + step * 350);
        _docViewerPreloadTimers.push(timer);
      });
    };

    const activateInlineFile = (idx) => {
      const activeFile = files[idx];
      const activePane = ensurePane(idx);
      _docViewerPanes.forEach((pane, pIdx) => pane.classList.toggle("active", pIdx === idx));

      if (extLink) {
        extLink.href = `/doc-viewer/${d.id}?file=${idx}`;
        extLink.classList.remove("hidden");
      }
      if (dlBtn && activeFile) {
        const dlHref = getFileDirectDownloadUrl(activeFile);
        dlBtn.href = dlHref;
        dlBtn.setAttribute("download", activeFile.name || "tailieu");
        if (/^https?:\/\//i.test(dlHref)) {
          dlBtn.target = "_blank";
          dlBtn.rel = "noopener";
        } else {
          dlBtn.removeAttribute("target");
          dlBtn.removeAttribute("rel");
        }
        dlBtn.classList.remove("hidden");
      }
      tabsWrap?.querySelectorAll(".doc-inline-tab-btn").forEach((b, i) => {
        const isAct = i === idx;
        b.classList.toggle("active", isAct);
        if (isAct) b.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
      });

      // Preload adjacent tabs silently once active tab loads (or after short idle)
      const activeIframe = activePane.querySelector("iframe");
      if (activeIframe && !activePane.dataset.preloadedNeighbors) {
        activePane.dataset.preloadedNeighbors = "1";
        let triggered = false;
        const triggerOnce = () => {
          if (triggered || sessionId !== _docViewerSessionId) return;
          triggered = true;
          scheduleNeighborsPreload(idx);
        };
        activeIframe.addEventListener("load", triggerOnce, { once: true });
        _docViewerPreloadTimers.push(setTimeout(triggerOnce, 1200));
      } else {
        scheduleNeighborsPreload(idx);
      }
    };

    if (files.length > 1 && tabsWrap) {
      tabsWrap.classList.remove("hidden");
      tabsWrap.innerHTML = files
        .map(
          (f, idx) =>
            `<button type="button" class="doc-inline-tab-btn ${idx === safeIdx ? "active" : ""}" data-inline-file-idx="${idx}" title="${escapeHtml(f.name)}">${idx + 1}. ${escapeHtml(f.name)}</button>`
        )
        .join("");
      tabsWrap.querySelectorAll("[data-inline-file-idx]").forEach((btn) => {
        const idx = Number(btn.dataset.inlineFileIdx);
        btn.addEventListener("click", () => activateInlineFile(idx));
        // Hover/touch warm-prefetch before the click even finishes!
        btn.addEventListener("pointerenter", () => {
          if (sessionId === _docViewerSessionId && !_docViewerPanes.has(idx)) ensurePane(idx);
        }, { passive: true });
      });
    } else if (tabsWrap) {
      tabsWrap.classList.add("hidden");
      tabsWrap.innerHTML = "";
    }

    activateInlineFile(safeIdx);
  } else {
    box?.classList.remove("has-inline-viewer");
    tabsWrap?.classList.add("hidden");
    frameWrap?.classList.add("hidden");
    if (extLink) extLink.classList.add("hidden");
    if (dlBtn) dlBtn.classList.add("hidden");
    contentSheet?.classList.remove("hidden");
    const textBody = d.content || d.summary || "";
    contentSheet.innerHTML = textBody
      ? `<div style="white-space:pre-wrap;">${escapeHtml(textBody)}</div>`
      : `<div style="color:var(--ink-400);">(Chưa có nội dung mô tả chi tiết.)</div>`;
  }

  openModal("docDetailModal");
}

/* -------------------- Document Upload / Edit Modal -------------------- */
function syncKtdgModalFields(cat) {
  $("#docKtdgFields").classList.toggle("hidden", !isKtdgCategory(cat));
  $("#docKtdkFields")?.classList.toggle("hidden", !isKtdkCategory(cat));
  $("#docKhbdFields")?.classList.toggle("hidden", !isKhbdCategory(cat));
}

function setDocKtdkTerm(v) {
  const val = KTDK_TERMS.includes(v) ? v : KTDK_TERMS[0];
  if ($("#docKtdkTermInput")) $("#docKtdkTermInput").value = val;
  $$("#docKtdkTermSegs .seg-opt").forEach((b) => b.classList.toggle("active", b.dataset.ktdkTermOpt === val));
}

function setDocKhbdGrade(v) {
  const val = KHBD_GRADES.includes(v) ? v : KHBD_GRADES[0];
  if ($("#docKhbdGradeInput")) $("#docKhbdGradeInput").value = val;
  $$("#docKhbdGradeSegs .seg-opt").forEach((b) => b.classList.toggle("active", b.dataset.khbdGradeOpt === val));
}

function setDocCategorySeg(cat) {
  $("#docCategoryInput").value = cat;
  $$("#docCategorySegs .seg-opt").forEach((b) => b.classList.toggle("active", b.dataset.docCatOpt === cat));
  syncKtdgModalFields(cat);
}

function setDocKtdgType(v) {
  const val = KTDG_TYPES.includes(v) ? v : KTDG_TYPES[0];
  $("#docKtdgTypeInput").value = val;
  $$("#docKtdgTypeSegs .seg-opt").forEach((b) => b.classList.toggle("active", b.dataset.ktdgTypeOpt === val));
}

function setDocKtdgGrade(v) {
  const val = KTDG_GRADES.includes(v) ? v : KTDG_GRADES[0];
  $("#docKtdgGradeInput").value = val;
  $$("#docKtdgGradeSegs .seg-opt").forEach((b) => b.classList.toggle("active", b.dataset.ktdgGradeOpt === val));
}

function setDocAttachMode(mode) {
  const m = mode === "drive" ? "drive" : "file";
  state.docAttachMode = m;
  $$("[data-attach-mode]").forEach((b) => b.classList.toggle("active", b.dataset.attachMode === m));
  $("#docUploadFilePane")?.classList.toggle("hidden", m !== "file");
  $("#docUploadDrivePane")?.classList.toggle("hidden", m !== "drive");
}

function defaultDriveFileName(url) {
  const u = String(url || "").toLowerCase();
  if (u.includes("docs.google.com/document")) return "Tài liệu Google Docs";
  if (u.includes("docs.google.com/spreadsheets")) return "Bảng tính Google Sheets";
  if (u.includes("docs.google.com/presentation")) return "Bài trình chiếu Google Slides";
  if (u.includes("drive.google.com/drive/folders")) return "Thư mục Google Drive";
  return "Tài liệu đính kèm";
}

function addDriveLinkFromInputs(silent = false) {
  const urlEl = $("#docDriveUrlInput");
  const nameEl = $("#docDriveNameInput");
  const errEl = $("#uploadDocError");
  const url = (urlEl?.value || "").trim();
  if (!url) {
    if (!silent && errEl) {
      errEl.textContent = "Vui lòng dán liên kết Google Drive trước khi thêm.";
      errEl.classList.remove("hidden");
    }
    return false;
  }
  if (!/^https?:\/\//i.test(url)) {
    if (errEl) {
      errEl.textContent = "Liên kết phải bắt đầu bằng https:// hoặc http://";
      errEl.classList.remove("hidden");
    }
    return false;
  }
  if (errEl) errEl.classList.add("hidden");
  const titleHint = ($("#docTitleInput")?.value || "").trim();
  const customName = (nameEl?.value || "").trim();
  const displayName = customName || (titleHint ? `${titleHint}.pdf` : defaultDriveFileName(url));
  state.docEditItems.push({ kind: "drive", name: displayName, url });
  if (urlEl) urlEl.value = "";
  if (nameEl) nameEl.value = "";
  renderDocModalFileList(Number($("#docIdInput").value) || null);
  return true;
}

function moveDocEditItem(fromIdx, toIdx, docId = null) {
  const items = state.docEditItems || [];
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= items.length || toIdx >= items.length) return;
  const [moved] = items.splice(fromIdx, 1);
  items.splice(toIdx, 0, moved);
  renderDocModalFileList(docId);
}

function renderDocModalFileList(docId = null) {
  const bar = $("#docCurrentFileBar");
  const items = state.docEditItems || [];
  if (!items.length) {
    bar.classList.add("hidden");
    bar.innerHTML = "";
    return;
  }
  bar.classList.remove("hidden");
  const total = items.length;
  const hintHtml = total > 1 ? `<div class="doc-file-order-hint">Kéo thả hoặc bấm ▲ ▼ để thay đổi thứ tự hiển thị các tệp</div>` : "";
  const rows = items.map((item, idx) => {
    const isExisting = item.kind === "existing";
    const viewHref = isExisting ? item.url : item.kind === "drive" ? item.url : "";
    const tagCls = isExisting ? "" : "is-new";
    const tagTxt = isExisting ? "Đã lưu" : "Mới chọn";
    return `
      <div class="doc-file-preview-row" data-doc-item-idx="${idx}" ${total > 1 ? 'draggable="true"' : ""}>
        <div style="display:flex; align-items:center; gap:7px; min-width:0; flex:1;">
          ${total > 1 ? `<span class="doc-file-drag-handle" title="Kéo để đổi vị trí">⋮⋮</span>` : ""}
          ${
            total > 1
              ? `<div class="reorder-btns">
                  <button type="button" class="reorder-btn" data-move-doc-item="${idx}" data-dir="-1" title="Đưa lên" ${idx === 0 ? "disabled" : ""}>▲</button>
                  <button type="button" class="reorder-btn" data-move-doc-item="${idx}" data-dir="1" title="Đưa xuống" ${idx === total - 1 ? "disabled" : ""}>▼</button>
                </div>`
              : ""
          }
          <span class="doc-file-order-num">${idx + 1}.</span>
          <span class="doc-file-preview-tag ${tagCls}">${tagTxt}</span>
          <span class="doc-file-preview-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
        </div>
        <div class="doc-file-preview-actions">
          ${viewHref ? `<a class="btn-modal-cancel" style="padding:3px 9px; font-size:0.76rem;" href="${escapeHtml(viewHref)}" target="_blank" rel="noopener">Xem</a>` : ""}
          <button type="button" class="tbl-icon-btn danger" data-rm-doc-item="${idx}" title="Xóa tệp">${ICON_X}</button>
        </div>
      </div>
    `;
  });
  bar.innerHTML = hintHtml + rows.join("");

  bar.querySelectorAll("[data-move-doc-item]").forEach((b) =>
    b.addEventListener("click", () => {
      const idx = Number(b.dataset.moveDocItem);
      const dir = Number(b.dataset.dir);
      moveDocEditItem(idx, idx + dir, docId);
    })
  );
  bar.querySelectorAll("[data-rm-doc-item]").forEach((b) =>
    b.addEventListener("click", () => {
      state.docEditItems.splice(Number(b.dataset.rmDocItem), 1);
      renderDocModalFileList(docId);
    })
  );

  // Drag & drop reordering for desktop
  if (total > 1) {
    let dragFromIdx = -1;
    bar.querySelectorAll(".doc-file-preview-row").forEach((row) => {
      row.addEventListener("dragstart", (e) => {
        dragFromIdx = Number(row.dataset.docItemIdx);
        row.classList.add("is-dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(dragFromIdx));
        }
      });
      row.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        row.classList.add("is-drag-over");
      });
      row.addEventListener("dragleave", () => row.classList.remove("is-drag-over"));
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        row.classList.remove("is-drag-over");
        const toIdx = Number(row.dataset.docItemIdx);
        if (dragFromIdx >= 0 && toIdx >= 0 && dragFromIdx !== toIdx) {
          moveDocEditItem(dragFromIdx, toIdx, docId);
        }
      });
      row.addEventListener("dragend", () => {
        dragFromIdx = -1;
        bar.querySelectorAll(".doc-file-preview-row").forEach((r) => r.classList.remove("is-dragging", "is-drag-over"));
      });
    });
  }
}

function openDocModal(docId = null) {
  $("#uploadDocForm").reset();
  $("#uploadDocError").classList.add("hidden");
  state.docEditItems = [];
  setDocAttachMode("file");

  const cats = getDocFolderNames();
  const wrap = $("#docCategorySegs");
  wrap.innerHTML = cats
    .map((c) => `<button type="button" class="seg-opt" data-doc-cat-opt="${escapeHtml(c)}">${escapeHtml(c)}</button>`)
    .join("");
  wrap.querySelectorAll(".seg-opt").forEach((b) => b.addEventListener("click", () => setDocCategorySeg(b.dataset.docCatOpt)));

  // School / uploader selector for Admin (available on BOTH create and edit!)
  const adminPickWrap = $("#docAdminSchoolPickWrap");
  if (isAdminUser()) {
    adminPickWrap.classList.remove("hidden");
    $("#docAdminSchoolSelect").innerHTML =
      `<option value="">Quản trị viên</option>` +
      state.schools.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
  } else {
    adminPickWrap.classList.add("hidden");
  }

  if (docId) {
    const d = state.documents.find((x) => x.id === docId);
    if (!d) return;
    $("#docModalTitle").textContent = "Chỉnh sửa tài liệu";
    $("#docSubmitBtn").textContent = "Lưu cập nhật";
    $("#docIdInput").value = d.id;
    if (isAdminUser()) {
      $("#docAdminSchoolSelect").value = d.school_id ? String(d.school_id) : "";
    }
    setDocCategorySeg(d.category || cats[0]);
    const p = parseKtdgCode(d.code);
    setDocKtdgType(p.type);
    setDocKtdgGrade(p.grade);
    setDocKtdkTerm(parseKtdkTerm(d.code) || KTDK_TERMS[0]);
    setDocKhbdGrade(parseKhbdGrade(d.code) || KHBD_GRADES[0]);
    $("#docTitleInput").value = d.title || "";
    populateSchoolYearSelect($("#docYearInput"), d.school_year || state.realtime.current_school_year);
    $("#docSummaryInput").value = d.summary || "";
    $("#docContentInput").value = d.content || "";
    state.docEditItems = getDocFiles(d).map((f) => ({ kind: "existing", name: f.name, url: f.url, size: Number(f.size || 0) }));
  } else {
    $("#docModalTitle").textContent = "Đăng tải học liệu mới";
    $("#docSubmitBtn").textContent = "Lưu vào Kho học liệu";
    $("#docIdInput").value = "";
    setDocCategorySeg(state.docCatFilter !== "all" ? state.docCatFilter : cats[0]);
    setDocKtdgType(state.docKtdgType);
    setDocKtdgGrade(state.docKtdgGrade);
    setDocKtdkTerm(state.docKtdkTermFilter !== "all" ? state.docKtdkTermFilter : KTDK_TERMS[0]);
    setDocKhbdGrade(state.docKhbdGradeFilter !== "all" ? state.docKhbdGradeFilter : KHBD_GRADES[0]);
    populateSchoolYearSelect($("#docYearInput"), state.docYearFilter !== "all" ? state.docYearFilter : state.realtime.current_school_year);
  }
  renderDocModalFileList(docId);
  openModal("uploadDocModal");
}

/* -------------------- Activity & Photo Frames Editor Modal -------------------- */
function openActivityEditor(presetTarget = null) {
  state.edDeleteIds = new Set();
  const isAdmin = isAdminUser();
  $("#edTabManageBtn").classList.toggle("hidden", !isAdmin);

  $$("#activityEditorTabs .pill-btn").forEach((b) => b.classList.toggle("active", b.dataset.edTab === "content"));
  $("#edPaneContent").classList.remove("hidden");
  $("#edPaneManage").classList.add("hidden");
  $("#edSaveAllBtn").classList.remove("hidden");

  const sel = $("#edActivitySelect");
  sel.innerHTML = state.activities
    .map((a) => `<option value="cat:${escapeHtml(a.name)}">${escapeHtml(a.name)}</option>`)
    .join("");

  if (presetTarget && state.activities.some((a) => a.name === presetTarget)) {
    sel.value = `cat:${presetTarget}`;
  } else if (state.activeHomeCategory && state.activities.some((a) => a.name === state.activeHomeCategory)) {
    sel.value = `cat:${state.activeHomeCategory}`;
  }

  $("#edNewDate").value = new Date().toISOString().slice(0, 10);
  $("#edNewTitle").value = "";
  $("#edNewDesc").value = "";
  $("#edNewFiles").value = "";

  renderEditorPhotosList();
  renderEditorActivitiesManage();
  openModal("activityEditorModal");
}

function renderEditorPhotosList() {
  const val = $("#edActivitySelect").value || "";
  const target = val.startsWith("cat:") ? val.slice(4) : val;

  const items = state.photos.filter((p) => !p.slot_key && p.category === target);

  const list = $("#edPhotosList");
  if (!items.length) {
    list.innerHTML = `<div class="empty-state-box" style="padding:18px;">Đợt này chưa có ảnh nào. Chọn tệp ảnh ở trên để tải ảnh sinh hoạt cụm lên.</div>`;
    return;
  }

  list.innerHTML = items
    .map((p) => {
      const marked = state.edDeleteIds.has(p.id);
      return `
        <div class="editor-photo-row ${marked ? "marked-delete" : ""}" data-ed-photo-id="${p.id}">
          <img class="editor-photo-thumb" src="${p.image_url}" alt="" />
          <div class="form-grid" style="gap:7px;">
            <div class="field"><label style="font-size:0.74rem;">Tiêu đề ảnh</label><input class="ed-p-title" value="${escapeHtml(p.title)}" /></div>
            <div class="field"><label style="font-size:0.74rem;">Mô tả ngắn</label><input class="ed-p-desc" value="${escapeHtml(p.description || "")}" /></div>
          </div>
          <button type="button" class="tbl-icon-btn danger" data-ed-toggle-del="${p.id}" title="${marked ? "Hoàn tác" : "Đánh dấu xóa"}">${marked ? "↩" : ICON_X}</button>
        </div>
      `;
    })
    .join("");

  list.querySelectorAll("[data-ed-toggle-del]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = Number(b.dataset.edToggleDel);
      if (state.edDeleteIds.has(id)) state.edDeleteIds.delete(id);
      else state.edDeleteIds.add(id);
      renderEditorPhotosList();
    })
  );
}

function renderEditorActivitiesManage() {
  if (!isAdminUser()) return;
  const wrap = $("#edActivitiesManageList");
  const total = state.activities.length;
  wrap.innerHTML = state.activities
    .map(
      (a, idx) => `
      <div class="activity-manage-row" data-act-row="${a.id}">
        <div class="reorder-btns">
          <button type="button" class="reorder-btn" data-move-act="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""}>▲</button>
          <button type="button" class="reorder-btn" data-move-act="${idx}" data-dir="1" ${idx === total - 1 ? "disabled" : ""}>▼</button>
        </div>
        <div style="flex:1; display:flex; flex-direction:column; gap:6px;">
          <div style="display:grid; grid-template-columns:1fr auto; gap:8px;">
            <input class="act-edit-name" value="${escapeHtml(a.name)}" style="padding:7px 10px; border:1px solid var(--border-warm); border-radius:8px; font-weight:700;" />
            <select class="act-edit-mode" style="padding:7px 10px; border:1px solid var(--border-warm); border-radius:8px; font-size:0.82rem; font-weight:600; background:#fff;">
              <option value="bento" ${(a.display_mode || "bento") === "bento" ? "selected" : ""}>Lưới ảnh</option>
              <option value="marquee" ${a.display_mode === "marquee" ? "selected" : ""}>Banner chạy</option>
            </select>
          </div>
          <input class="act-edit-desc" value="${escapeHtml(a.description || "")}" placeholder="Mô tả ngắn..." style="padding:6px 10px; border:1px solid var(--border-warm); border-radius:8px; font-size:0.82rem;" />
        </div>
        <div class="tbl-actions">
          <button type="button" class="tbl-icon-btn" data-save-act="${a.id}" title="Lưu">✓</button>
          <button type="button" class="tbl-icon-btn danger" data-del-act="${a.id}" title="Xóa">${ICON_X}</button>
        </div>
      </div>
    `
    )
    .join("");

  wrap.querySelectorAll("[data-move-act]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const i = Number(btn.dataset.moveAct);
      const j = i + Number(btn.dataset.dir);
      if (j < 0 || j >= state.activities.length) return;
      const arr = [...state.activities];
      [arr[i], arr[j]] = [arr[j], arr[i]];
      state.activities = arr;
      renderEditorActivitiesManage();
      renderAdminActivityModes();
      renderHomeCategoryShowcase();
      await apiFetch("/api/activities/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: arr.map((x) => x.id) }),
      });
    })
  );

  wrap.querySelectorAll("[data-save-act]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.saveAct);
      const row = btn.closest("[data-act-row]");
      try {
        await apiFetch(`/api/activities/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: row.querySelector(".act-edit-name").value.trim(),
            description: row.querySelector(".act-edit-desc").value.trim(),
            display_mode: row.querySelector(".act-edit-mode").value,
          }),
        });
        await loadPublicData();
        renderEditorActivitiesManage();
        showToast("Đã lưu cài đặt đợt sinh hoạt!", "success");
      } catch (e) {
        showToast(e.message, "error");
      }
    })
  );

  wrap.querySelectorAll("[data-del-act]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const ok = await askConfirm({
        title: "Xóa đợt sinh hoạt này?",
        message: "Đợt sinh hoạt sẽ bị gỡ khỏi Trang chủ (chỉ xóa được khi chưa có ảnh).",
        confirmText: "Xóa đợt",
      });
      if (!ok) return;
      try {
        await apiFetch(`/api/activities/${btn.dataset.delAct}`, { method: "DELETE" });
        await loadPublicData();
        renderEditorActivitiesManage();
        showToast("Đã xóa chuyên mục.", "success");
      } catch (e) {
        showToast(e.message, "error");
      }
    })
  );
}

/* -------------------- Folder Manager Modal (Admin) -------------------- */
function openFolderManagerModal() {
  renderFolderManagerList();
  $("#newFolderNameInput").value = "";
  openModal("folderManagerModal");
}

function renderFolderManagerList() {
  const wrap = $("#folderManagerList");
  const total = state.docFolders.length;
  wrap.innerHTML = state.docFolders
    .map(
      (f, idx) => `
      <div class="activity-manage-row" data-folder-row="${f.id}">
        <div class="reorder-btns">
          <button type="button" class="reorder-btn" data-move-folder="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""}>▲</button>
          <button type="button" class="reorder-btn" data-move-folder="${idx}" data-dir="1" ${idx === total - 1 ? "disabled" : ""}>▼</button>
        </div>
        <input class="folder-edit-name" value="${escapeHtml(f.name)}" style="flex:1; padding:7px 10px; border:1px solid var(--border-warm); border-radius:8px; font-weight:600;" />
        <div class="tbl-actions">
          <button type="button" class="tbl-icon-btn" data-save-folder="${f.id}" title="Lưu">✓</button>
          <button type="button" class="tbl-icon-btn danger" data-del-folder="${f.id}" title="Xóa">${ICON_X}</button>
        </div>
      </div>
    `
    )
    .join("");

  wrap.querySelectorAll("[data-move-folder]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const i = Number(btn.dataset.moveFolder);
      const j = i + Number(btn.dataset.dir);
      if (j < 0 || j >= state.docFolders.length) return;
      const arr = [...state.docFolders];
      [arr[i], arr[j]] = [arr[j], arr[i]];
      state.docFolders = arr;
      renderFolderManagerList();
      renderDocuments();
      await apiFetch("/api/doc-folders/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: arr.map((x) => x.id) }),
      });
    })
  );

  wrap.querySelectorAll("[data-save-folder]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.saveFolder);
      const name = btn.closest("[data-folder-row]").querySelector(".folder-edit-name").value.trim();
      try {
        await apiFetch(`/api/doc-folders/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        await Promise.all([loadPublicData(), loadDocuments()]);
        renderFolderManagerList();
        showToast("Đã đổi tên thư mục!", "success");
      } catch (e) {
        showToast(e.message, "error");
      }
    })
  );

  wrap.querySelectorAll("[data-del-folder]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const ok = await askConfirm({
        title: "Xóa thư mục học liệu?",
        message: "Bạn có chắc muốn xóa thư mục này khỏi danh sách danh mục?",
        confirmText: "Xóa thư mục",
      });
      if (!ok) return;
      try {
        await apiFetch(`/api/doc-folders/${btn.dataset.delFolder}`, { method: "DELETE" });
        state.docCatFilter = "all";
        await Promise.all([loadPublicData(), loadDocuments()]);
        renderFolderManagerList();
        showToast("Đã xóa thư mục.", "success");
      } catch (e) {
        showToast(e.message, "error");
      }
    })
  );
}

/* -------------------- Admin Panel Rendering -------------------- */
function openSchoolModal(schoolId = null) {
  $("#schoolForm").reset();
  $("#schoolFormError").classList.add("hidden");
  state.croppedBlobs.school = null;
  $("#schoolClearAvatar").value = "0";
  const prev = $("#schoolAvatarPreview");
  const delBtn = $("#schoolDeleteAvatarBtn");

  if (schoolId) {
    const sc = state.schools.find((x) => x.id === schoolId);
    if (!sc) return;
    $("#schoolModalTitle").textContent = "Chỉnh sửa thông tin Trường";
    $("#schoolIdInput").value = sc.id;
    $("#schoolNameInput").value = sc.name || "";
    $("#schoolDistrictInput").value = sc.district || "";
    $("#schoolEmailInput").value = sc.email || "";
    $("#schoolAddressInput").value = sc.address || "";
    $("#schoolBioInput").value = sc.bio || "";
    if (sc.avatar_url) {
      prev.innerHTML = `<img src="${sc.avatar_url}" alt="" />`;
      delBtn.classList.remove("hidden");
    } else {
      prev.textContent = getInitials(sc.name);
      delBtn.classList.add("hidden");
    }
  } else {
    $("#schoolModalTitle").textContent = "Thêm đơn vị Trường mới";
    $("#schoolIdInput").value = "";
    prev.textContent = "TR";
    delBtn.classList.add("hidden");
  }
  openModal("schoolModal");
}

function openEditUserModal(uid) {
  const u = state.adminUsers.find((x) => x.id === uid);
  if (!u) return;
  $("#editUserForm").reset();
  $("#editUserError").classList.add("hidden");
  $("#editUserId").value = u.id;
  $("#editUserUsername").value = u.username || "";
  $("#editUserFullName").value = u.full_name || "";
  $("#editUserTitle").value = u.title || "";
  openModal("editUserModal");
}

function renderAdminActivityModes() {
  const wrap = $("#settingsActivityModesList");
  if (!wrap || !isAdminUser()) return;
  if (!state.activities.length) {
    wrap.innerHTML = `<div style="font-size:0.84rem; color:var(--ink-400);">Chưa có phần ảnh nào trên Trang chủ.</div>`;
    return;
  }
  wrap.innerHTML = state.activities
    .map((act, idx) => {
      const mode = act.display_mode === "marquee" ? "marquee" : "bento";
      const cnt = state.photos.filter((p) => !p.slot_key && p.category === act.name).length;
      return `
        <div class="settings-mode-row" data-adm-mode-row="${act.id}">
          <div class="settings-mode-info">
            <span class="settings-mode-part">Phần ${idx + 1}</span>
            <span class="settings-mode-name" title="${escapeHtml(act.name)}">${escapeHtml(act.name)}</span>
            <span class="settings-mode-meta">(${cnt} ảnh)</span>
          </div>
          <div class="gallery-mode-switch" role="group" aria-label="Kiểu hiển thị ${escapeHtml(act.name)}">
            <button type="button" class="gallery-mode-btn ${mode === "bento" ? "active" : ""}" data-set-act-mode="${act.id}" data-mode="bento">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="8" height="18" rx="2"/><rect x="14" y="3" width="7" height="8" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>
              <span>Lưới ảnh</span>
            </button>
            <button type="button" class="gallery-mode-btn ${mode === "marquee" ? "active" : ""}" data-set-act-mode="${act.id}" data-mode="marquee">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="2" y="5" width="7" height="14" rx="2"/><rect x="11" y="5" width="7" height="14" rx="2"/><path d="M21 5v14"/></svg>
              <span>Banner chạy</span>
            </button>
          </div>
        </div>
      `;
    })
    .join("");

  wrap.querySelectorAll("[data-set-act-mode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.setActMode);
      const mode = btn.dataset.mode === "marquee" ? "marquee" : "bento";
      const act = state.activities.find((a) => a.id === id);
      if (!act || (act.display_mode || "bento") === mode) return;
      try {
        await apiFetch(`/api/activities/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ display_mode: mode }),
        });
        await loadPublicData();
        renderAdminActivityModes();
        showToast(`Đã đổi "${act.name}" sang ${mode === "marquee" ? "Banner chạy" : "Lưới ảnh"}.`, "success");
      } catch (e) {
        showToast(e.message, "error");
      }
    });
  });
}

function renderAdminPanel() {
  if (!isAdminUser()) return;
  renderAdminActivityModes();

  if ($("#admScTotalCnt")) $("#admScTotalCnt").textContent = state.schools.length;

  const scQuery = (state.adminSchoolSearch || "").trim().toLowerCase();
  const filteredSchools = state.schools.filter((sc) => {
    if (scQuery) {
      const hay = `${sc.name} ${sc.code} ${sc.account_username || ""} ${sc.district || ""}`.toLowerCase();
      if (!hay.includes(scQuery)) return false;
    }
    return true;
  });

  $("#adminSchoolsTbody").innerHTML = filteredSchools
    .map((sc) => {
      const av = sc.avatar_url
        ? `<img class="table-avatar-mini" src="${sc.avatar_url}" alt="" />`
        : `<span class="table-avatar-mini" style="background:${escapeHtml(sc.avatar_color || "#1e5bd8")}">${escapeHtml(getInitials(sc.name))}</span>`;
      return `
        <tr>
          <td>${av}<strong>${escapeHtml(sc.name)}</strong></td>
          <td><code style="font-weight:700; color:var(--burgundy-900);">${escapeHtml(sc.account_username || "-")}</code></td>
          <td>
            <div class="tbl-actions">
              <button type="button" class="tbl-icon-btn" data-edit-school="${sc.id}" title="Chỉnh sửa">${ICON_PENCIL}</button>
              <button type="button" class="tbl-icon-btn danger" data-del-school="${sc.id}" title="Xóa trường">${ICON_X}</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  $$("[data-edit-school]").forEach((b) => b.addEventListener("click", () => openSchoolModal(Number(b.dataset.editSchool))));
  $$("[data-del-school]").forEach((b) =>
    b.addEventListener("click", async () => {
      const ok = await askConfirm({
        title: "Xóa đơn vị trường THPT?",
        message: "Trường THPT này và tài khoản đăng nhập liên kết sẽ bị xóa khỏi hệ thống.",
        confirmText: "Xóa trường",
      });
      if (!ok) return;
      try {
        await apiFetch(`/api/schools/${b.dataset.delSchool}`, { method: "DELETE" });
        await Promise.all([loadPublicData(), loadAdminData()]);
        showToast("Đã xóa đơn vị trường.", "success");
      } catch (e) {
        showToast(e.message, "error");
      }
    })
  );

  $("#adminUsersTbody").innerHTML = state.adminUsers
    .map(
      (u) => `
      <tr>
        <td><code style="font-weight:700; color:var(--burgundy-900);">${escapeHtml(u.username)}</code></td>
        <td><strong>${escapeHtml(u.full_name)}</strong></td>
        <td><span class="account-dd-role-pill role-${u.role}">${roleLabel(u.role)}</span></td>
        <td>${escapeHtml(u.title || u.district || "-")}</td>
        <td>
          <div class="tbl-actions">
            <button type="button" class="tbl-icon-btn" data-edit-user="${u.id}" title="Sửa tài khoản">${ICON_PENCIL}</button>
            ${
              u.id === state.user.id
                ? ""
                : `<button type="button" class="tbl-icon-btn danger" data-del-user="${u.id}" title="Xóa tài khoản">${ICON_X}</button>`
            }
          </div>
        </td>
      </tr>
    `
    )
    .join("");

  $$("[data-edit-user]").forEach((b) => b.addEventListener("click", () => openEditUserModal(Number(b.dataset.editUser))));
  $$("[data-del-user]").forEach((b) =>
    b.addEventListener("click", async () => {
      const ok = await askConfirm({
        title: "Xóa tài khoản này?",
        message: "Tài khoản sẽ bị xóa vĩnh viễn và không thể đăng nhập lại.",
        confirmText: "Xóa tài khoản",
      });
      if (!ok) return;
      try {
        await apiFetch(`/api/admin/users/${b.dataset.delUser}`, { method: "DELETE" });
        await loadAdminData();
        showToast("Đã xóa tài khoản.", "success");
      } catch (e) {
        showToast(e.message, "error");
      }
    })
  );

  $("#adminLogsTbody").innerHTML = state.adminLogs
    .map(
      (l) => `
      <tr>
        <td style="white-space:nowrap;">${escapeHtml(l.created_at)}</td>
        <td><strong>${escapeHtml(l.user_name)}</strong></td>
        <td>${roleLabel(l.user_role)}</td>
        <td>${escapeHtml(l.action)}</td>
        <td>${escapeHtml(l.detail)}</td>
      </tr>
    `
    )
    .join("");
}

/* -------------------- Storage Stats, Profile & Home Editor -------------------- */
async function loadStorageStats() {
  const body = $("#storageStatsBody");
  try {
    const st = await apiFetch("/api/admin/storage-stats");
    const used = st.total_storage_bytes || 0;
    const limit = st.storage_limit_bytes || 1024 * 1024 * 1024;
    const pct = Math.min(100, (used / limit) * 100);
    body.innerHTML = `
      <div class="storage-card">
        <div style="display:flex; justify-content:space-between; align-items:baseline; gap:10px; flex-wrap:wrap;">
          <strong>${st.mode === "cloud" ? "Kho tệp Đám mây (Supabase Storage)" : "Kho tệp Tải lên (Local Server)"}</strong>
          <span style="font-weight:800; color:var(--burgundy-900);">${formatBytesVN(used)} / 1.024 MB (${pct.toFixed(2)}%)</span>
        </div>
        <div class="storage-bar-track"><div class="storage-bar-fill" style="width:${Math.max(pct, used > 0 ? 1.5 : 0)}%;"></div></div>
        <div class="storage-buckets-grid">
          <div class="storage-mini-box"><div class="storage-mini-label">Logo Trường</div><div class="storage-mini-val">${formatBytesVN(st.buckets?.avatars?.bytes)}</div><div class="storage-mini-sub">${st.buckets?.avatars?.count || 0} tệp</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Ảnh Hoạt động</div><div class="storage-mini-val">${formatBytesVN(st.buckets?.photos?.bytes)}</div><div class="storage-mini-sub">${st.buckets?.photos?.count || 0} tệp</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Tệp Học liệu</div><div class="storage-mini-val">${formatBytesVN(st.buckets?.docs?.bytes)}</div><div class="storage-mini-sub">${st.buckets?.docs?.count || 0} tệp</div></div>
        </div>
      </div>
      <div class="storage-card">
        <div style="display:flex; justify-content:space-between; align-items:baseline;">
          <strong>Cơ sở dữ liệu (${st.mode === "cloud" ? "PostgreSQL" : "SQLite"})</strong>
          <span style="font-weight:700; color:var(--sage-700);">${st.db_bytes ? formatBytesVN(st.db_bytes) : "Nhẹ (< 1 MB)"}</span>
        </div>
        <div class="storage-db-grid">
          <div class="storage-mini-box"><div class="storage-mini-label">Trường</div><div class="storage-mini-val">${st.counts?.schools || 0}</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Tài khoản</div><div class="storage-mini-val">${st.counts?.users || 0}</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Ảnh</div><div class="storage-mini-val">${st.counts?.photos || 0}</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Học liệu</div><div class="storage-mini-val">${st.counts?.documents || 0}</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Nhật ký</div><div class="storage-mini-val">${st.counts?.logs || 0}</div></div>
        </div>
      </div>
    `;
  } catch (err) {
    body.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
  }
}

function openProfileModal() {
  const u = state.user;
  if (!u || u.role === "guest") return;
  $("#profileForm").reset();
  $("#profileError").classList.add("hidden");
  state.croppedBlobs.profile = null;
  $("#profileClearAvatar").value = "0";
  $("#profileUsername").value = u.username || "";
  $("#profileFullName").value = u.full_name || "";
  $("#profileEmail").value = u.email || "";

  const isLinkedSchool = !!u.school_id;
  $("#profileAvatarBox").classList.toggle("hidden", !isLinkedSchool);
  $("#profileDistrictField")?.classList.toggle("hidden", !isLinkedSchool);
  $("#profileAddressField").classList.toggle("hidden", !isLinkedSchool);
  $("#profileBioField").classList.toggle("hidden", !isLinkedSchool);

  if (isLinkedSchool) {
    $("#profileDistrict").value = u.district || "";
    $("#profileAddress").value = u.school_address || "";
    $("#profileBio").value = u.bio || "";
    const prev = $("#profileAvatarPreview");
    const delBtn = $("#profileDeleteAvatarBtn");
    if (u.avatar_url) {
      prev.innerHTML = `<img src="${u.avatar_url}" alt="" />`;
      delBtn.classList.remove("hidden");
    } else {
      prev.textContent = getInitials(u.full_name);
      delBtn.classList.add("hidden");
    }
  }
  $("#accountDropdown").classList.remove("open");
  openModal("profileModal");
}

function openHomeEditorModal() {
  const s = state.settings;
  $("#heSiteName").value = s.site_name || "";
  $("#heCityLabel").value = s.city_label || "";
  $("#heHeroDesc").value = s.hero_desc || "";
  $("#heAboutTitle").value = s.about_title || "";
  $("#heIntro").value = s.intro || "";
  $("#heAboutQuote").value = s.about_quote || "";
  $("#heSlogan").value = s.slogan || "";
  openModal("homeEditorModal");
}

/* -------------------- Image Compression, Cropper & Lightbox -------------------- */
function compressImageFile(file, { maxSide = 1920, quality = 0.84 } = {}) {
  return new Promise((resolve) => {
    if (!file || !file.type || !file.type.startsWith("image/") || file.type === "image/gif") {
      resolve(file);
      return;
    }
    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(imgUrl);
            if (!blob || (scale >= 1 && blob.size >= file.size)) {
              resolve(file);
              return;
            }
            const base = (file.name || "photo").replace(/\.[^.]+$/, "");
            resolve(new File([blob], `${base}.webp`, { type: "image/webp" }));
          },
          "image/webp",
          quality
        );
      } catch {
        URL.revokeObjectURL(imgUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(imgUrl);
      resolve(file);
    };
    img.src = imgUrl;
  });
}

function openAvatarCropper(file, targetKind) {
  const reader = new FileReader();
  reader.onload = () => {
    const imgEl = $("#cropSourceImg");
    imgEl.onload = () => {
      const circleDia = 216;
      const baseScale = Math.max(circleDia / (imgEl.naturalWidth || 300), circleDia / (imgEl.naturalHeight || 300));
      state.cropper = { target: targetKind, img: imgEl, circleDia, scale: baseScale, minScale: baseScale, x: 0, y: 0, dragging: false, startX: 0, startY: 0 };
      $("#cropZoomSlider").value = "1";
      updateCropperTransform();
      openModal("avatarCropModal");
    };
    imgEl.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function updateCropperTransform() {
  const c = state.cropper;
  if (!c.img) return;
  const r = c.circleDia / 2;
  const maxX = Math.max(0, (c.img.naturalWidth * c.scale) / 2 - r);
  const maxY = Math.max(0, (c.img.naturalHeight * c.scale) / 2 - r);
  c.x = Math.max(-maxX, Math.min(maxX, c.x));
  c.y = Math.max(-maxY, Math.min(maxY, c.y));
  c.img.style.transform = `translate(calc(-50% + ${c.x}px), calc(-50% + ${c.y}px)) scale(${c.scale})`;
}

function applyCroppedAvatar() {
  const c = state.cropper;
  if (!c.img || !c.target) return;
  const outSize = 640;
  const ratio = outSize / c.circleDia;
  const canvas = document.createElement("canvas");
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outSize, outSize);
  const dw = c.img.naturalWidth * c.scale * ratio;
  const dh = c.img.naturalHeight * c.scale * ratio;
  ctx.drawImage(c.img, outSize / 2 + c.x * ratio - dw / 2, outSize / 2 + c.y * ratio - dh / 2, dw, dh);
  canvas.toBlob(
    (blob) => {
      state.croppedBlobs[c.target] = blob;
      const prevEl = c.target === "school" ? $("#schoolAvatarPreview") : $("#profileAvatarPreview");
      if (prevEl) prevEl.innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="Logo" />`;
      const clr = c.target === "school" ? $("#schoolClearAvatar") : $("#profileClearAvatar");
      if (clr) clr.value = "0";
      const del = c.target === "school" ? $("#schoolDeleteAvatarBtn") : $("#profileDeleteAvatarBtn");
      if (del) del.classList.remove("hidden");
      closeModal("avatarCropModal");
    },
    "image/webp",
    0.92
  );
}

function openLightbox(list, idx) {
  state.lightboxList = list;
  state.lightboxIdx = idx;
  updateLightboxView();
  $("#lightbox").classList.add("open");
  syncBodyModalLock();
}

function updateLightboxView() {
  const item = state.lightboxList[state.lightboxIdx];
  if (!item) return;
  $("#lightboxImg").src = item.image_url;
  $("#lightboxTitle").textContent = `${item.title} (${item.category} • Năm học ${item.school_year || state.realtime.current_school_year})`;
  $("#lightboxDesc").textContent = `${item.description || ""} ${item.event_date ? "• " + formatDateVN(item.event_date) : ""}`;
}

function closeLightbox() {
  $("#lightbox").classList.remove("open");
  syncBodyModalLock();
}

/* -------------------- Data Loaders & Instant Cache Hydration -------------------- */
function cacheAuthUser(user) {
  try {
    if (user) localStorage.setItem("nv_hls_user", JSON.stringify(user));
    else localStorage.removeItem("nv_hls_user");
  } catch {}
}

function hydrateCachedAuth() {
  if (!state.token) return;
  try {
    const u = JSON.parse(localStorage.getItem("nv_hls_user") || "null");
    if (u && u.username) {
      state.user = u;
      renderAuthUI();
    }
  } catch {}
}

function applyOverviewData(data) {
  if (!data) return;
  state.cloudMode = !!data.cloud_mode;
  state.settings = data.settings || {};
  state.stats = data.stats || state.stats;
  state.schools = data.schools || [];
  state.activities = data.activities || [];
  state.docFolders = data.doc_folders || [];
  state.photos = data.photos || [];
  if (data.realtime) state.realtime = data.realtime;

  renderSettings();
  renderHeroMosaic();
  renderHomeSchools();
  renderHomeCategoryShowcase();
  if (state.currentRoute === "quan-tri") renderAdminPanel();
  if (state.currentRoute === "kho-hoc-lieu" && state.user) renderDocuments();
}

function hydrateCachedOverview() {
  try {
    const data = JSON.parse(sessionStorage.getItem("nv_hls_overview_v1") || "null");
    if (data && data.settings) applyOverviewData(data);
  } catch {}
}

async function loadPublicData() {
  const data = await apiFetch("/api/public/overview");
  try {
    sessionStorage.setItem("nv_hls_overview_v1", JSON.stringify(data));
  } catch {}
  applyOverviewData(data);
}

async function loadDocuments() {
  if (!state.user) return;
  try {
    const data = await apiFetch("/api/documents");
    state.documents = data.documents || [];
    renderDocuments();
  } catch (e) {
    if (e.status === 401) {
      state.user = null;
      state.token = null;
      localStorage.removeItem("nv_hls_token");
      cacheAuthUser(null);
      renderAuthUI();
    }
  }
}

async function loadAdminData() {
  if (!isAdminUser()) return;
  try {
    const data = await apiFetch("/api/admin/users");
    state.adminUsers = data.users || [];
    state.adminLogs = data.logs || [];
    renderAdminPanel();
  } catch {}
}

async function checkSession() {
  if (!state.token) {
    state.user = null;
    cacheAuthUser(null);
    renderAuthUI();
    return;
  }
  try {
    const res = await apiFetch("/api/auth/me");
    state.user = res.user || null;
  } catch {
    state.user = null;
  }
  cacheAuthUser(state.user);
  if (!state.user) {
    state.token = null;
    localStorage.removeItem("nv_hls_token");
  }
  renderAuthUI();
  if (state.user) {
    const tasks = [loadDocuments()];
    if (isAdminUser()) tasks.push(loadAdminData());
    await Promise.all(tasks);
  }
}

/* -------------------- Event Bindings -------------------- */
function bindEvents() {
  window.addEventListener("wheel", guardModalWheel, { passive: false });
  window.addEventListener("touchmove", (e) => {
    if (_isBodyScrollLocked && !e.target.closest(".modal-body")) e.preventDefault();
  }, { passive: false });

  window.addEventListener("scroll", () => $("#siteHeader").classList.toggle("scrolled", window.scrollY > 10));
  window.addEventListener("hashchange", () => navigateTo(window.location.hash.replace(/^#\/?/, "") || "trang-chu", false));

  document.addEventListener("click", (e) => {
    const routeEl = e.target.closest("[data-route]");
    if (routeEl) {
      e.preventDefault();
      navigateTo(routeEl.dataset.route);
    }
    if (!e.target.closest("#avatarMenuWrap")) $("#accountDropdown").classList.remove("open");
    if (!e.target.closest("#navLinks") && !e.target.closest("#mobileMenuBtn")) $("#navLinks").classList.remove("mobile-open");
  });

  $("#mobileMenuBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    $("#accountDropdown").classList.remove("open");
    $("#navLinks").classList.toggle("mobile-open");
  });

  $("#avatarTriggerBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    $("#navLinks").classList.remove("mobile-open");
    $("#accountDropdown").classList.toggle("open");
  });

  // Modals close ONLY via explicit close buttons
  $$("[data-close-modal]").forEach((btn) => btn.addEventListener("click", () => closeModal(btn.dataset.closeModal)));
  $("#confirmCancelBtn")?.addEventListener("click", () => resolveConfirmDialog(false));
  $("#confirmOkBtn")?.addEventListener("click", () => resolveConfirmDialog(true));

  // Dropdown actions
  $("#ddMyDocsBtn")?.addEventListener("click", () => {
    state.docScopeFilter = "mine";
    state.docCatFilter = "all";
    $("#accountDropdown").classList.remove("open");
    navigateTo("kho-hoc-lieu");
    renderDocuments();
  });
  $("#ddProfileBtn").addEventListener("click", openProfileModal);
  $("#ddPasswordBtn").addEventListener("click", () => {
    $("#passwordForm").reset();
    $("#passwordError").classList.add("hidden");
    $("#accountDropdown").classList.remove("open");
    openModal("passwordModal");
  });
  $("#ddAdminBtn").addEventListener("click", () => navigateTo("quan-tri"));
  $("#ddStorageBtn").addEventListener("click", () => {
    $("#accountDropdown").classList.remove("open");
    openModal("storageStatsModal");
    loadStorageStats();
  });
  $("#refreshStorageStatsBtn").addEventListener("click", loadStorageStats);

  // Admin Edit Mode Toggle
  $("#editModeToggleBtn").addEventListener("click", () => {
    state.editMode = !state.editMode;
    renderAuthUI();
    renderHeroMosaic();
    renderHomeCategoryShowcase();
    showToast(state.editMode ? "Đã bật chế độ chỉnh sửa Trang chủ." : "Đã quay lại giao diện hiển thị.");
  });

  // Homepage Hero Slider prev/next buttons + touch swipe on mobile
  $("#homeSliderPrev")?.addEventListener("click", (e) => {
    e.stopPropagation();
    goToHomeSlide(state.homeSlideIdx - 1);
  });
  $("#homeSliderNext")?.addEventListener("click", (e) => {
    e.stopPropagation();
    goToHomeSlide(state.homeSlideIdx + 1);
  });
  (() => {
    const sliderEl = $("#homeHeroSlider");
    if (!sliderEl) return;
    let sx = 0;
    let sy = 0;
    sliderEl.addEventListener("touchstart", (e) => {
      if (!e.touches || !e.touches[0]) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    sliderEl.addEventListener("touchend", (e) => {
      if (!e.changedTouches || !e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        goToHomeSlide(state.homeSlideIdx + (dx < 0 ? 1 : -1));
      }
    }, { passive: true });
  })();

  // Lightbox touch swipe left/right on mobile
  (() => {
    const lbEl = $("#lightbox");
    if (!lbEl) return;
    let sx = 0;
    let sy = 0;
    lbEl.addEventListener("touchstart", (e) => {
      if (!e.touches || !e.touches[0]) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    lbEl.addEventListener("touchend", (e) => {
      if (!e.changedTouches || !e.changedTouches[0] || !state.lightboxList.length) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        state.lightboxIdx = (state.lightboxIdx + (dx < 0 ? 1 : -1) + state.lightboxList.length) % state.lightboxList.length;
        updateLightboxView();
      }
    }, { passive: true });
  })();

  // Homepage Editor triggers
  $("#openHomeEditorBtn")?.addEventListener("click", openHomeEditorModal);
  $("#openActivityEditorBtn")?.addEventListener("click", () => openActivityEditor());
  $("#openUploadDocBtn")?.addEventListener("click", () => openDocModal(null));
  $("#openFolderManagerBtn")?.addEventListener("click", openFolderManagerModal);
  $("#adminOpenAddSchoolBtn")?.addEventListener("click", () => openSchoolModal(null));

  // Login modal + local-only quick-fill demo accounts (Admin, 5 Schools, Guest!)
  $("#openLoginBtn").addEventListener("click", () => {
    $("#loginPassword").type = "password";
    openModal("loginModal");
  });
  $("#loginPwdToggleBtn").addEventListener("click", () => {
    const p = $("#loginPassword");
    p.type = p.type === "password" ? "text" : "password";
  });

  const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  const demoBox = $("#demoAccountsBox");
  if (isLocalHost && demoBox) {
    demoBox.innerHTML = `
      <div class="demo-accounts-title">Điền nhanh tài khoản minh họa (Local Test)</div>
      <div class="demo-btn-row">
        <button type="button" class="demo-role-btn" data-demo-u="admin" data-demo-p="admin123"><strong>Admin (Quản trị)</strong><span>admin / admin123</span></button>
        <button type="button" class="demo-role-btn" data-demo-u="khach" data-demo-p="khach123"><strong>Khách (Sở GD&ĐT)</strong><span>khach / khach123</span></button>
        <button type="button" class="demo-role-btn" data-demo-u="thpttonthattung" data-demo-p="12345"><strong>Trường THPT Tôn Thất Tùng</strong><span>thpttonthattung / 12345</span></button>
        <button type="button" class="demo-role-btn" data-demo-u="thpttranphu" data-demo-p="12345"><strong>Trường THPT Trần Phú</strong><span>thpttranphu / 12345</span></button>
        <button type="button" class="demo-role-btn" data-demo-u="thptlequydon" data-demo-p="12345"><strong>Trường THPT chuyên Lê Quý Đôn</strong><span>thptlequydon / 12345</span></button>
        <button type="button" class="demo-role-btn" data-demo-u="thptphanchautrinh" data-demo-p="12345"><strong>Trường THPT Phan Châu Trinh</strong><span>thptphanchautrinh / 12345</span></button>
        <button type="button" class="demo-role-btn" data-demo-u="thptnguyenhien" data-demo-p="12345" style="grid-column:1/-1;"><strong>Trường THPT Nguyễn Hiền</strong><span>thptnguyenhien / 12345</span></button>
      </div>
    `;
    demoBox.classList.remove("hidden");
    demoBox.querySelectorAll(".demo-role-btn").forEach((b) =>
      b.addEventListener("click", () => {
        $("#loginUsername").value = b.dataset.demoU;
        $("#loginPassword").value = b.dataset.demoP;
        $("#loginError").classList.add("hidden");
      })
    );
  }

  // Login submit (Stay on current page!)
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#loginError");
    errEl.classList.add("hidden");
    modalProgress.start("loginModal");
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: $("#loginUsername").value.trim(), password: $("#loginPassword").value }),
      });
      state.token = data.token;
      state.user = data.user;
      state.editMode = false;
      state.docScopeFilter = "all";
      state.docYearFilter = "all";
      localStorage.setItem("nv_hls_token", data.token);
      cacheAuthUser(data.user);
      modalProgress.done("loginModal");
      closeModal("loginModal");
      $("#loginForm").reset();
      renderAuthUI();
      renderHeroMosaic();
      renderHomeCategoryShowcase();
      loadDocuments();
      if (isAdminUser()) loadAdminData();
      showToast(`Đăng nhập thành công (${roleLabel(data.user.role)}: ${data.user.full_name})`, "success");
    } catch (err) {
      modalProgress.fail("loginModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  // Logout
  $("#logoutBtn").addEventListener("click", async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {}
    state.user = null;
    state.token = null;
    state.editMode = false;
    state.documents = [];
    state.docScopeFilter = "all";
    state.docYearFilter = "all";
    localStorage.removeItem("nv_hls_token");
    cacheAuthUser(null);
    $("#accountDropdown").classList.remove("open");
    renderAuthUI();
    renderHeroMosaic();
    renderHomeCategoryShowcase();
    showToast("Đã đăng xuất khỏi hệ thống.");
  });

  // Kho học liệu filter controls
  $("#docYearFilterSelect")?.addEventListener("change", (e) => {
    state.docYearFilter = e.target.value;
    renderDocuments();
  });
  $("#docSearchInput").addEventListener("input", (e) => {
    state.docSearch = e.target.value;
    renderDocuments();
  });

  // Admin schools cluster filter & search
  $$("#adminSchoolClusterPills [data-adm-sc-cluster]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.adminSchoolCluster = btn.dataset.admScCluster;
      $$("#adminSchoolClusterPills [data-adm-sc-cluster]").forEach((b) => b.classList.toggle("active", b === btn));
      renderAdminPanel();
    })
  );
  $("#adminSchoolSearch")?.addEventListener("input", (e) => {
    state.adminSchoolSearch = e.target.value;
    renderAdminPanel();
  });

  // KTDG, KTDK & KHBD segmented selectors inside doc modal
  $$("#docKtdgTypeSegs .seg-opt").forEach((b) => b.addEventListener("click", () => setDocKtdgType(b.dataset.ktdgTypeOpt)));
  $$("#docKtdgGradeSegs .seg-opt").forEach((b) => b.addEventListener("click", () => setDocKtdgGrade(b.dataset.ktdgGradeOpt)));
  $$("#docKtdkTermSegs .seg-opt").forEach((b) => b.addEventListener("click", () => setDocKtdkTerm(b.dataset.ktdkTermOpt)));
  $$("#docKhbdGradeSegs .seg-opt").forEach((b) => b.addEventListener("click", () => setDocKhbdGrade(b.dataset.khbdGradeOpt)));

  // Dual attachment mode toggle (Direct file vs Google Drive link)
  $$("[data-attach-mode]").forEach((btn) =>
    btn.addEventListener("click", () => setDocAttachMode(btn.dataset.attachMode))
  );
  $("#docAddDriveLinkBtn")?.addEventListener("click", () => addDriveLinkFromInputs(false));
  ["#docDriveUrlInput", "#docDriveNameInput"].forEach((sel) => {
    $(sel)?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        addDriveLinkFromInputs(false);
      }
    });
  });

  // Queue multi-files for document upload
  $("#docFileInput").addEventListener("change", (e) => {
    const picked = Array.from(e.target.files || []);
    if (!picked.length) return;
    picked.forEach((f) => state.docEditItems.push({ kind: "new_file", file: f, name: f.name }));
    e.target.value = "";
    renderDocModalFileList(Number($("#docIdInput").value) || null);
  });

  // Upload / Edit document submit (Fast path: skips storage upload & redundant GET reload when only metadata/order changed!)
  $("#uploadDocForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#uploadDocError");
    errEl.classList.add("hidden");
    // Auto-include any Drive link left in the URL box so user doesn't lose it on submit
    if (($("#docDriveUrlInput")?.value || "").trim()) {
      if (!addDriveLinkFromInputs(true)) return;
    }
    const docId = $("#docIdInput").value;
    const endpoint = docId ? `/api/documents/${docId}` : "/api/documents";
    const btn = $("#docSubmitBtn");
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Đang lưu...";
    modalProgress.start("uploadDocModal");
    try {
      const catVal = $("#docCategoryInput").value;
      const codeVal = isKtdgCategory(catVal)
        ? `${$("#docKtdgTypeInput").value}|${$("#docKtdgGradeInput").value}`
        : isKtdkCategory(catVal)
        ? $("#docKtdkTermInput")?.value || "Giữa kì"
        : isKhbdCategory(catVal)
        ? $("#docKhbdGradeInput")?.value || "Khối 10"
        : "";
      const items = state.docEditItems || [];
      const newFileEntries = items.filter((it) => it.kind === "new_file");
      let res;

      if (state.cloudMode) {
        const uploadedByItem = new Map();
        if (newFileEntries.length > 0) {
          let doneCnt = 0;
          btn.textContent = `Đang tải tệp 0/${newFileEntries.length}...`;
          await Promise.all(
            newFileEntries.map(async (it) => {
              const up = await uploadDirectToSupabase("docs", it.file, it.file.name);
              doneCnt += 1;
              btn.textContent = `Đang tải tệp ${doneCnt}/${newFileEntries.length}...`;
              uploadedByItem.set(it, { name: it.file.name, url: up.publicUrl, size: up.fileSize || it.file.size || 0 });
            })
          );
          btn.textContent = "Đang lưu tài liệu...";
        }
        const orderedFiles = items
          .map((it) => {
            if (it.kind === "new_file") return uploadedByItem.get(it);
            if (it.kind === "drive") return { name: it.name, url: it.url, size: 0 };
            return { name: it.name, url: it.url, size: Number(it.size || 0) };
          })
          .filter((x) => x && x.url);

        const payload = {
          code: codeVal,
          category: catVal,
          title: $("#docTitleInput").value.trim(),
          school_year: $("#docYearInput").value,
          summary: $("#docSummaryInput").value.trim(),
          content: $("#docContentInput").value.trim(),
          files: orderedFiles,
          drive_links: [],
        };
        if (isAdminUser()) {
          payload.school_id = $("#docAdminSchoolSelect").value;
        }
        res = await apiFetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else if (newFileEntries.length === 0) {
        // Fast lightweight JSON path on local server when no new binary files are uploaded
        const fileOrder = items.map((it) =>
          it.kind === "drive"
            ? { kind: "drive", name: it.name, url: it.url, size: 0 }
            : { kind: "existing", name: it.name, url: it.url, size: Number(it.size || 0) }
        );
        const payload = {
          code: codeVal,
          category: catVal,
          title: $("#docTitleInput").value.trim(),
          school_year: $("#docYearInput").value,
          summary: $("#docSummaryInput").value.trim(),
          content: $("#docContentInput").value.trim(),
          file_order: fileOrder,
        };
        if (isAdminUser()) {
          payload.school_id = $("#docAdminSchoolSelect").value;
        }
        res = await apiFetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        const fd = new FormData();
        fd.append("code", codeVal);
        fd.append("category", catVal);
        fd.append("title", $("#docTitleInput").value.trim());
        fd.append("school_year", $("#docYearInput").value);
        fd.append("summary", $("#docSummaryInput").value.trim());
        fd.append("content", $("#docContentInput").value.trim());
        if (isAdminUser()) {
          fd.append("school_id", $("#docAdminSchoolSelect").value);
        }
        let uploadIdx = 0;
        const manifest = items.map((it) => {
          if (it.kind === "new_file") {
            fd.append("files", it.file, it.file.name);
            return { kind: "new_file", upload_index: uploadIdx++ };
          }
          if (it.kind === "drive") return { kind: "drive", name: it.name, url: it.url, size: 0 };
          return { kind: "existing", name: it.name, url: it.url, size: Number(it.size || 0) };
        });
        fd.append("file_order", JSON.stringify(manifest));
        res = await apiFetch(endpoint, { method: "POST", body: fd });
      }

      if (res && res.document) {
        upsertDocumentInState(res.document);
      } else {
        await loadDocuments();
      }
      modalProgress.done("uploadDocModal");
      closeModal("uploadDocModal");
      showToast(docId ? "Đã cập nhật tài liệu!" : "Đã lưu học liệu mới vào kho!", "success");
    } catch (err) {
      modalProgress.fail("uploadDocModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  });

  // Add folder
  $("#addFolderForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("#newFolderNameInput").value.trim();
    if (!name) return;
    try {
      await apiFetch("/api/doc-folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      $("#newFolderNameInput").value = "";
      await Promise.all([loadPublicData(), loadDocuments()]);
      renderFolderManagerList();
      showToast(`Đã thêm thư mục: ${name}`, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Activity Editor tabs & actions
  $$("#activityEditorTabs .pill-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      const t = btn.dataset.edTab;
      $$("#activityEditorTabs .pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
      $("#edPaneContent").classList.toggle("hidden", t !== "content");
      $("#edPaneManage").classList.toggle("hidden", t !== "manage");
      $("#edSaveAllBtn").classList.toggle("hidden", t !== "content");
    })
  );
  $("#edActivitySelect").addEventListener("change", () => {
    state.edDeleteIds = new Set();
    renderEditorPhotosList();
  });

  $("#edUploadNewBtn").addEventListener("click", async () => {
    const filesInput = $("#edNewFiles");
    const errEl = $("#edUploadError");
    errEl.classList.add("hidden");
    if (!filesInput.files || !filesInput.files.length) {
      showToast("Vui lòng chọn ít nhất 1 tệp ảnh.", "error");
      return;
    }
    const btn = $("#edUploadNewBtn");
    const origBtn = btn.textContent;
    btn.disabled = true;
    modalProgress.start("activityEditorModal");
    try {
      const compressed = await Promise.all(Array.from(filesInput.files).map((f) => compressImageFile(f)));
      const val = $("#edActivitySelect").value || "";
      const target = val.startsWith("cat:") ? val.slice(4) : val;
      if (state.cloudMode) {
        const items = [];
        for (let i = 0; i < compressed.length; i++) {
          const f = compressed[i];
          btn.textContent = `Đang tải ảnh ${i + 1}/${compressed.length}...`;
          const up = await uploadDirectToSupabase("photos", f, f.name);
          items.push({ image_url: up.publicUrl, file_name: f.name });
        }
        btn.textContent = "Đang lưu ảnh...";
        await apiFetch("/api/photos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: target,
            slot_key: "",
            school_year: state.realtime.current_school_year,
            title: $("#edNewTitle").value.trim(),
            description: $("#edNewDesc").value.trim(),
            event_date: $("#edNewDate").value,
            items,
          }),
        });
      } else {
        const fd = new FormData();
        fd.append("category", target);
        fd.append("slot_key", "");
        fd.append("school_year", state.realtime.current_school_year);
        fd.append("title", $("#edNewTitle").value.trim());
        fd.append("description", $("#edNewDesc").value.trim());
        fd.append("event_date", $("#edNewDate").value);
        compressed.forEach((f) => fd.append("file", f, f.name));
        await apiFetch("/api/photos", { method: "POST", body: fd });
      }
      filesInput.value = "";
      $("#edNewTitle").value = "";
      $("#edNewDesc").value = "";
      await loadPublicData();
      renderEditorPhotosList();
      modalProgress.done("activityEditorModal");
      showToast("Đã tải ảnh lên thành công!", "success");
    } catch (err) {
      modalProgress.fail("activityEditorModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = origBtn;
    }
  });

  $("#edSaveAllBtn").addEventListener("click", async () => {
    const updates = [];
    $$("#edPhotosList [data-ed-photo-id]").forEach((row) => {
      const id = Number(row.dataset.edPhotoId);
      if (state.edDeleteIds.has(id)) return;
      updates.push({
        id,
        title: row.querySelector(".ed-p-title")?.value.trim() || "",
        description: row.querySelector(".ed-p-desc")?.value.trim() || "",
      });
    });
    const delete_ids = Array.from(state.edDeleteIds);
    modalProgress.start("activityEditorModal");
    try {
      if (updates.length || delete_ids.length) {
        await apiFetch("/api/photos/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates, delete_ids }),
        });
        await loadPublicData();
      }
      modalProgress.done("activityEditorModal");
      closeModal("activityEditorModal");
      showToast("Đã lưu thay đổi hình ảnh!", "success");
    } catch (err) {
      modalProgress.fail("activityEditorModal");
      showToast(err.message, "error");
    }
  });

  $("#createActivityForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("#newActName").value.trim();
    const description = $("#newActDesc").value.trim();
    try {
      await apiFetch("/api/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          display_mode: $("#newActMode")?.value || "bento",
        }),
      });
      e.target.reset();
      await loadPublicData();
      renderEditorActivitiesManage();
      showToast(`Đã tạo chuyên mục: ${name}`, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Homepage Editor Form
  $("#homeEditorForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    modalProgress.start("homeEditorModal");
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
      });
      state.settings = res.settings;
      renderSettings();
      modalProgress.done("homeEditorModal");
      closeModal("homeEditorModal");
      showToast("Đã lưu nội dung Trang chủ!", "success");
    } catch (err) {
      modalProgress.fail("homeEditorModal");
      showToast(err.message, "error");
    }
  });

  // Profile & Password forms
  $("#profileAvatarInput").addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) openAvatarCropper(e.target.files[0], "profile");
  });
  $("#schoolAvatarInput").addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) openAvatarCropper(e.target.files[0], "school");
  });
  $("#profileDeleteAvatarBtn").addEventListener("click", () => {
    $("#profileClearAvatar").value = "1";
    state.croppedBlobs.profile = null;
    $("#profileAvatarPreview").textContent = getInitials($("#profileFullName").value);
    $("#profileDeleteAvatarBtn").classList.add("hidden");
  });
  $("#schoolDeleteAvatarBtn").addEventListener("click", () => {
    $("#schoolClearAvatar").value = "1";
    state.croppedBlobs.school = null;
    $("#schoolAvatarPreview").textContent = getInitials($("#schoolNameInput").value);
    $("#schoolDeleteAvatarBtn").classList.add("hidden");
  });

  // Cropper drag & zoom
  const cropVp = $("#cropViewport");
  cropVp.addEventListener("pointerdown", (e) => {
    if (!state.cropper.img) return;
    state.cropper.dragging = true;
    state.cropper.startX = e.clientX - state.cropper.x;
    state.cropper.startY = e.clientY - state.cropper.y;
    cropVp.setPointerCapture(e.pointerId);
  });
  cropVp.addEventListener("pointermove", (e) => {
    if (!state.cropper.dragging) return;
    state.cropper.x = e.clientX - state.cropper.startX;
    state.cropper.y = e.clientY - state.cropper.startY;
    updateCropperTransform();
  });
  cropVp.addEventListener("pointerup", () => (state.cropper.dragging = false));
  $("#cropZoomSlider").addEventListener("input", (e) => {
    state.cropper.scale = state.cropper.minScale * (parseFloat(e.target.value) || 1);
    updateCropperTransform();
  });
  $("#cropResetBtn").addEventListener("click", () => {
    state.cropper.scale = state.cropper.minScale;
    state.cropper.x = 0;
    state.cropper.y = 0;
    $("#cropZoomSlider").value = "1";
    updateCropperTransform();
  });
  $("#cropApplyBtn").addEventListener("click", applyCroppedAvatar);

  $("#profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#profileError");
    errEl.classList.add("hidden");
    modalProgress.start("profileModal");
    try {
      let res;
      if (state.cloudMode) {
        let avatarUrl = undefined;
        const avatarBlob = state.croppedBlobs.profile || ($("#profileAvatarInput").files && $("#profileAvatarInput").files[0]);
        if (avatarBlob) {
          const up = await uploadDirectToSupabase("avatars", avatarBlob, "school_logo.webp");
          avatarUrl = up.publicUrl;
        }
        const payload = {
          full_name: $("#profileFullName").value.trim(),
          district: $("#profileDistrict").value.trim(),
          address: $("#profileAddress").value.trim(),
          email: $("#profileEmail").value.trim(),
          bio: $("#profileBio").value.trim(),
          clear_avatar: $("#profileClearAvatar").value === "1",
        };
        if (avatarUrl) payload.avatar_url = avatarUrl;
        res = await apiFetch("/api/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        const fd = new FormData(e.target);
        if (state.croppedBlobs.profile) fd.set("avatar", state.croppedBlobs.profile, "school_logo.webp");
        res = await apiFetch("/api/profile", { method: "POST", body: fd });
      }
      state.user = res.user;
      cacheAuthUser(state.user);
      state.croppedBlobs.profile = null;
      await loadPublicData();
      renderAuthUI();
      modalProgress.done("profileModal");
      closeModal("profileModal");
      showToast("Đã cập nhật hồ sơ đơn vị!", "success");
    } catch (err) {
      modalProgress.fail("profileModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  $("#passwordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#passwordError");
    errEl.classList.add("hidden");
    if ($("#pwdNew").value !== $("#pwdConfirm").value) {
      errEl.textContent = "Mật khẩu xác nhận không khớp.";
      errEl.classList.remove("hidden");
      return;
    }
    modalProgress.start("passwordModal");
    try {
      await apiFetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: $("#pwdCurrent").value, new_password: $("#pwdNew").value }),
      });
      modalProgress.done("passwordModal");
      closeModal("passwordModal");
      showToast("Đã đổi mật khẩu thành công!", "success");
    } catch (err) {
      modalProgress.fail("passwordModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  // Admin: Save school
  $("#schoolForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#schoolFormError");
    errEl.classList.add("hidden");
    const sid = $("#schoolIdInput").value;
    const endpoint = sid ? `/api/schools/${sid}` : "/api/schools";
    modalProgress.start("schoolModal");
    try {
      let res;
      if (state.cloudMode) {
        let avatarUrl = undefined;
        const avatarBlob = state.croppedBlobs.school || ($("#schoolAvatarInput").files && $("#schoolAvatarInput").files[0]);
        if (avatarBlob) {
          const up = await uploadDirectToSupabase("avatars", avatarBlob, "school_logo.webp");
          avatarUrl = up.publicUrl;
        }
        const payload = {
          name: $("#schoolNameInput").value.trim(),
          district: $("#schoolDistrictInput").value.trim(),
          address: $("#schoolAddressInput").value.trim(),
          email: $("#schoolEmailInput").value.trim(),
          bio: $("#schoolBioInput").value.trim(),
          clear_avatar: $("#schoolClearAvatar").value === "1",
        };
        if (avatarUrl) payload.avatar_url = avatarUrl;
        res = await apiFetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        const fd = new FormData(e.target);
        if (state.croppedBlobs.school) fd.set("avatar", state.croppedBlobs.school, "school_logo.webp");
        res = await apiFetch(endpoint, { method: "POST", body: fd });
      }
      state.croppedBlobs.school = null;
      await Promise.all([loadPublicData(), loadAdminData()]);
      modalProgress.done("schoolModal");
      closeModal("schoolModal");
      if (!sid && res.created_account) {
        showToast(`Đã thêm trường! TK tự tạo: ${res.created_account.username} / ${res.created_account.password}`, "success");
      } else {
        showToast("Đã cập nhật thông tin trường!", "success");
      }
    } catch (err) {
      modalProgress.fail("schoolModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  // Admin tabs & user management
  $$("#adminTabs .pill-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      $$("#adminTabs .pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
      resetAdminSearch();
      const t = btn.dataset.tab;
      $("#adminTabSchools").classList.toggle("hidden", t !== "schools");
      $("#adminTabUsers").classList.toggle("hidden", t !== "users");
      $("#adminTabSettings").classList.toggle("hidden", t !== "settings");
      $("#adminTabLogs").classList.toggle("hidden", t !== "logs");
      if (t === "schools") renderAdminPanel();
    })
  );

  $("#addUserForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await apiFetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
      });
      e.target.reset();
      await loadAdminData();
      showToast("Đã cấp tài khoản mới!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("#editUserForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#editUserError");
    errEl.classList.add("hidden");
    modalProgress.start("editUserModal");
    try {
      await apiFetch(`/api/admin/users/${$("#editUserId").value}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: $("#editUserUsername").value.trim(),
          full_name: $("#editUserFullName").value.trim(),
          title: $("#editUserTitle").value.trim(),
          password: $("#editUserPassword").value,
        }),
      });
      await Promise.all([loadPublicData(), loadAdminData()]);
      modalProgress.done("editUserModal");
      closeModal("editUserModal");
      showToast("Đã cập nhật tài khoản!", "success");
    } catch (err) {
      modalProgress.fail("editUserModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  $("#settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
      });
      state.settings = res.settings;
      renderSettings();
      showToast("Đã lưu cấu hình hệ thống!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Lightbox
  $("#lightboxClose").addEventListener("click", closeLightbox);
  $("#lightbox").addEventListener("click", (e) => {
    if (e.target === $("#lightbox")) closeLightbox();
  });
  $("#lightboxPrev").addEventListener("click", () => {
    state.lightboxIdx = (state.lightboxIdx - 1 + state.lightboxList.length) % state.lightboxList.length;
    updateLightboxView();
  });
  $("#lightboxNext").addEventListener("click", () => {
    state.lightboxIdx = (state.lightboxIdx + 1) % state.lightboxList.length;
    updateLightboxView();
  });
  window.addEventListener("keydown", (e) => {
    if ($("#lightbox").classList.contains("open")) {
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowLeft") $("#lightboxPrev").click();
      if (e.key === "ArrowRight") $("#lightboxNext").click();
    }
  });
}

/* -------------------- Init (0ms Cached Hydration + Parallel Live Fetch) -------------------- */
(async function init() {
  bindEvents();
  hydrateCachedAuth();
  hydrateCachedOverview();
  const initialRoute = window.location.hash.replace(/^#\/?/, "") || "trang-chu";
  navigateTo(initialRoute, false);
  await Promise.all([loadPublicData(), checkSession()]);
})();
