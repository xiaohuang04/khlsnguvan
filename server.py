#!/usr/bin/env python3
"""
Kho Học Liệu Số Môn Ngữ Văn – Thành phố Đà Nẵng
Zero-dependency Python 3 backend (http.server + sqlite3 + multipart upload).
Đơn vị tài khoản: Trường (admin, school, guest).
"""

import hashlib
import hmac
import html
import io
import json
import mimetypes
import os
import re
import secrets
import shutil
import sqlite3
import sys
import unicodedata
import urllib.parse
from datetime import datetime
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:
    from PIL import Image as PILImage, ImageOps as PILImageOps
    PIL_AVAILABLE = True
except Exception:
    PIL_AVAILABLE = False

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
UPLOAD_PHOTOS_DIR = DATA_DIR / "uploads" / "photos"
UPLOAD_DOCS_DIR = DATA_DIR / "uploads" / "docs"
UPLOAD_AVATARS_DIR = DATA_DIR / "uploads" / "avatars"
DB_PATH = DATA_DIR / "nguvan_danang.db"

for d in (DATA_DIR, UPLOAD_PHOTOS_DIR, UPLOAD_DOCS_DIR, UPLOAD_AVATARS_DIR):
    d.mkdir(parents=True, exist_ok=True)

ALLOWED_PHOTO_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".jfif"}
ALLOWED_DOC_EXT = {
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".txt", ".md", ".csv", ".zip", ".rar", ".jpg", ".jpeg", ".png", ".webp",
}


def now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def get_realtime_school_year_info():
    """
    Real-time academic year & semester calculation:
    - Starting September 5 each year, academic year Y - (Y+1) becomes active.
    - Sept 5 -> Jan 15: Học kỳ I
    - Jan 16 -> Sept 4: Học kỳ II
    """
    now = datetime.now()
    if (now.month, now.day) >= (9, 5):
        start_y = now.year
    else:
        start_y = now.year - 1

    current_year = f"{start_y} - {start_y + 1}"
    if (now.month, now.day) >= (9, 5) or (now.month == 1 and now.day <= 15):
        current_sem = "Học kỳ I"
    else:
        current_sem = "Học kỳ II"

    base_start = min(2023, start_y)
    years = [f"{y} - {y + 1}" for y in range(start_y, base_start - 1, -1)]
    return current_year, current_sem, years


def strip_accents(text: str) -> str:
    s = text.replace("đ", "d").replace("Đ", "D")
    nfkd = unicodedata.normalize("NFKD", s)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def make_school_username(school_name: str, existing_usernames: set[str]) -> str:
    cleaned = school_name.strip()
    cleaned = re.sub(r"^(trường|truong)\s+", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bchuyên\b|\bchuyen\b", "", cleaned, flags=re.IGNORECASE)
    ascii_name = strip_accents(cleaned).lower()
    words = re.findall(r"[a-z0-9]+", ascii_name)
    if words:
        base = "".join(words)[:24]
    else:
        base = "truongdn"

    candidate = base
    n = 2
    while candidate in existing_usernames:
        candidate = f"{base}{n}"
        n += 1
    existing_usernames.add(candidate)
    return candidate


def hash_password(password: str, salt: str | None = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, hex_hash = stored.split("$", 1)
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return hmac.compare_digest(dk.hex(), hex_hash)


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


OFFICIAL_SCHOOLS_SEED = [
    # --- CỤM 1 (45 đơn vị) ---
    ("C1-01", "Trường PTDTNT THCS và THPT Nam Trà My", "Cụm 1"),
    ("C1-02", "Trường PTDTNT THCS và THPT Nước Oa", "Cụm 1"),
    ("C1-03", "Trung tâm Giáo dục thường xuyên Đà Nẵng", "Cụm 1"),
    ("C1-04", "Trường Liên cấp Quốc tế Singapore tại Đà Nẵng", "Cụm 1"),
    ("C1-05", "Trường phổ thông nhiều cấp học Hoàng Sa", "Cụm 1"),
    ("C1-06", "Trường TH, THCS và THPT FPT", "Cụm 1"),
    ("C1-07", "Trường TH, THCS và THPT Ngũ Hành Sơn", "Cụm 1"),
    ("C1-08", "Trường TH, THCS và THPT Quốc tế Hoa Kỳ APU - Đà Nẵng", "Cụm 1"),
    ("C1-09", "Trường TH, THCS và THPT Sky-line", "Cụm 1"),
    ("C1-10", "Trường TH, THCS và THPT Sky-line Hill", "Cụm 1"),
    ("C1-11", "Trường TH, THCS và THPT Song Ngữ Quảng Nam Academy", "Cụm 1"),
    ("C1-12", "Trường TH, THCS và THPT St.Nicholas", "Cụm 1"),
    ("C1-13", "Trường TH, THCS và THPT Việt Nhật", "Cụm 1"),
    ("C1-14", "Trường THPT Tư thục Hà Huy Tập", "Cụm 1"),
    ("C1-15", "Trường THPT Âu Cơ", "Cụm 1"),
    ("C1-16", "Trường THPT Bắc Trà My", "Cụm 1"),
    ("C1-17", "Trường THPT Cao Bá Quát", "Cụm 1"),
    ("C1-18", "Trường THPT Cẩm Lệ", "Cụm 1"),
    ("C1-19", "Trường THPT chuyên Lê Thánh Tông", "Cụm 1"),
    ("C1-20", "Trường THPT chuyên Nguyễn Bỉnh Khiêm", "Cụm 1"),
    ("C1-21", "Trường THPT Duy Tân", "Cụm 1"),
    ("C1-22", "Trường THPT Hòa Vang", "Cụm 1"),
    ("C1-23", "Trường THPT Hồ Nghinh", "Cụm 1"),
    ("C1-24", "Trường THPT Hùng Vương", "Cụm 1"),
    ("C1-25", "Trường THPT Huỳnh Ngọc Huệ", "Cụm 1"),
    ("C1-26", "Trường THPT Huỳnh Thúc Kháng", "Cụm 1"),
    ("C1-27", "Trường THPT Ngô Quyền", "Cụm 1"),
    ("C1-28", "Trường THPT Nguyễn Duy Hiệu", "Cụm 1"),
    ("C1-29", "Trường THPT Nguyễn Thượng Hiền", "Cụm 1"),
    ("C1-30", "Trường THPT Nguyễn Văn Cừ", "Cụm 1"),
    ("C1-31", "Trường THPT Nguyễn Văn Thoại", "Cụm 1"),
    ("C1-32", "Trường THPT Ông Ích Khiêm", "Cụm 1"),
    ("C1-33", "Trường THPT Phạm Phú Thứ - Gò Nổi", "Cụm 1"),
    ("C1-34", "Trường THPT Phan Bội Châu", "Cụm 1"),
    ("C1-35", "Trường THPT Phan Thành Tài", "Cụm 1"),
    ("C1-36", "Trường THPT Quang Trung - Đông Giang", "Cụm 1"),
    ("C1-37", "Trường THPT Quế Sơn", "Cụm 1"),
    ("C1-38", "Trường THPT Sào Nam", "Cụm 1"),
    ("C1-39", "Trường THPT Tiểu La", "Cụm 1"),
    ("C1-40", "Trường THPT Tôn Thất Tùng", "Cụm 1"),
    ("C1-41", "Trường THPT Thanh Khê", "Cụm 1"),
    ("C1-42", "Trường THPT Trần Phú", "Cụm 1"),
    ("C1-43", "Trường THPT Trần Quý Cáp", "Cụm 1"),
    ("C1-44", "Trường THPT Trần Văn Dư", "Cụm 1"),
    ("C1-45", "Trường Thiếu sinh quân miền Trung", "Cụm 1"),
    # --- CỤM 2 (44 đơn vị) ---
    ("C2-01", "Trường PTDTNT THCS và THPT Phước Sơn", "Cụm 2"),
    ("C2-02", "Trường PTDTNT THPT Quảng Nam", "Cụm 2"),
    ("C2-03", "Trường THPT Võ Chí Công - Hùng Sơn", "Cụm 2"),
    ("C2-04", "Trường TH, THCS và THPT Anh Quốc", "Cụm 2"),
    ("C2-05", "Trường TH, THCS và THPT Quốc tế HAIS", "Cụm 2"),
    ("C2-06", "Trường TH, THCS và THPT Odyssey", "Cụm 2"),
    ("C2-07", "Trường TH, THCS và THPT Olympia", "Cụm 2"),
    ("C2-08", "Trường TH, THCS và THPT Quảng Đông", "Cụm 2"),
    ("C2-09", "Trường THCS và THPT Hiển Nhân", "Cụm 2"),
    ("C2-10", "Trường THCS và THPT Nguyễn Khuyến", "Cụm 2"),
    ("C2-11", "Trường THPT Khai Trí", "Cụm 2"),
    ("C2-12", "Trường THPT Chu Văn An", "Cụm 2"),
    ("C2-13", "Trường THPT chuyên Lê Quý Đôn", "Cụm 2"),
    ("C2-14", "Trường THPT Đỗ Đăng Tuyển", "Cụm 2"),
    ("C2-15", "Trường THPT Hiệp Đức", "Cụm 2"),
    ("C2-16", "Trường THPT Hoàng Diệu", "Cụm 2"),
    ("C2-17", "Trường THPT Hoàng Hoa Thám", "Cụm 2"),
    ("C2-18", "Trường THPT Khâm Đức", "Cụm 2"),
    ("C2-19", "Trường THPT Lê Hồng Phong", "Cụm 2"),
    ("C2-20", "Trường THPT Liên Chiểu", "Cụm 2"),
    ("C2-21", "Trường THPT Lương Thế Vinh", "Cụm 2"),
    ("C2-22", "Trường THPT Lý Tự Trọng", "Cụm 2"),
    ("C2-23", "Trường THPT Nam Trà My", "Cụm 2"),
    ("C2-24", "Trường THPT Nông Sơn", "Cụm 2"),
    ("C2-25", "Trường THPT Núi Thành", "Cụm 2"),
    ("C2-26", "Trường THPT Nguyễn Dục", "Cụm 2"),
    ("C2-27", "Trường THPT Nguyễn Hiền", "Cụm 2"),
    ("C2-28", "Trường THPT Nguyễn Huệ", "Cụm 2"),
    ("C2-29", "Trường THPT Nguyễn Khuyến", "Cụm 2"),
    ("C2-30", "Trường THPT Nguyễn Thái Bình", "Cụm 2"),
    ("C2-31", "Trường THPT Nguyễn Trãi", "Cụm 2"),
    ("C2-32", "Trường THPT Nguyễn Văn Trỗi", "Cụm 2"),
    ("C2-33", "Trường THPT Phạm Phú Thứ", "Cụm 2"),
    ("C2-34", "Trường THPT Phan Châu Trinh", "Cụm 2"),
    ("C2-35", "Trường THPT Quang Trung", "Cụm 2"),
    ("C2-36", "Trường THPT Sơn Trà", "Cụm 2"),
    ("C2-37", "Trường THPT Tây Giang", "Cụm 2"),
    ("C2-38", "Trường THPT Tố Hữu", "Cụm 2"),
    ("C2-39", "Trường THPT Thái Phiên", "Cụm 2"),
    ("C2-40", "Trường THPT Trần Cao Vân", "Cụm 2"),
    ("C2-41", "Trường THPT Trần Hưng Đạo", "Cụm 2"),
    ("C2-42", "Trường THPT Trần Phú - Việt An", "Cụm 2"),
    ("C2-43", "Trường THPT Võ Chí Công", "Cụm 2"),
    ("C2-44", "Trung tâm hỗ trợ phát triển giáo dục hòa nhập Đà Nẵng", "Cụm 2"),
]


def seed_official_schools(conn: sqlite3.Connection):
    """Idempotently load/sync all 89 official schools across Cụm 1 (45) and Cụm 2 (44)."""
    cur = conn.cursor()
    palette = ["#1e5bd8", "#0284c7", "#0369a1", "#0f766e", "#1d4ed8", "#1e3a8a"]

    # Build lookup of existing schools by normalized lowercase name
    existing_by_name = {}
    for r in cur.execute("SELECT id, code, name FROM schools").fetchall():
        existing_by_name[r["name"].strip().lower()] = dict(r)

    for idx, (code, name, cluster) in enumerate(OFFICIAL_SCHOOLS_SEED, start=1):
        short_name = re.sub(r"^Trường\s+", "", name, flags=re.IGNORECASE).strip() or name
        color = palette[idx % len(palette)]
        norm = name.strip().lower()
        if norm in existing_by_name:
            sid = existing_by_name[norm]["id"]
            cur.execute(
                "UPDATE schools SET code = ?, name = ?, short_name = ?, cluster = ?, sort_order = ? WHERE id = ?",
                (code, name, short_name, cluster, idx, sid),
            )
            cur.execute("UPDATE users SET title = 'Trường THPT' WHERE school_id = ?", (sid,))
        else:
            cur.execute(
                """
                INSERT INTO schools(code, name, short_name, cluster, district, address, contact_name, email, bio, avatar_url, avatar_color, sort_order, created_at)
                VALUES (?, ?, ?, ?, '', '', '', '', '', '', ?, ?, ?)
                """,
                (code, name, short_name, cluster, color, idx, now_iso()),
            )


def sync_school_accounts(conn: sqlite3.Connection):
    """Ensure every school in `schools` has a linked `school` account."""
    cur = conn.cursor()
    existing_usernames = {r["username"].lower() for r in cur.execute("SELECT username FROM users").fetchall()}
    linked_school_ids = {
        r["school_id"]
        for r in cur.execute("SELECT school_id FROM users WHERE school_id IS NOT NULL").fetchall()
    }
    schools = cur.execute("SELECT * FROM schools ORDER BY sort_order ASC, id ASC").fetchall()
    for sc in schools:
        if sc["id"] in linked_school_ids:
            continue
        uname = make_school_username(sc["name"], existing_usernames)
        cur.execute(
            """
            INSERT INTO users(username, password_hash, full_name, role, title, email, school_id, active, created_at)
            VALUES (?, ?, ?, 'school', ?, ?, ?, 1, ?)
            """,
            (
                uname,
                hash_password("12345"),
                sc["name"],
                "Trường THPT",
                sc["email"] or "",
                sc["id"],
                now_iso(),
            ),
        )


def init_db():
    conn = get_db()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS schools (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            short_name TEXT DEFAULT '',
            cluster TEXT NOT NULL DEFAULT 'Cụm 1',
            district TEXT DEFAULT '',
            address TEXT DEFAULT '',
            contact_name TEXT DEFAULT 'Tổ Ngữ Văn',
            email TEXT DEFAULT '',
            bio TEXT DEFAULT '',
            avatar_url TEXT DEFAULT '',
            avatar_color TEXT DEFAULT '#1e5bd8',
            sort_order INTEGER DEFAULT 10,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS activities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            description TEXT DEFAULT '',
            sort_order INTEGER DEFAULT 10,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS doc_folders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            sort_order INTEGER DEFAULT 10,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('admin', 'school', 'guest')),
            title TEXT DEFAULT '',
            email TEXT DEFAULT '',
            school_id INTEGER,
            active INTEGER DEFAULT 1,
            created_at TEXT NOT NULL,
            FOREIGN KEY(school_id) REFERENCES schools(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS photos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            slot_key TEXT DEFAULT '',
            school_year TEXT DEFAULT '2026 - 2027',
            school_name TEXT DEFAULT '',
            description TEXT DEFAULT '',
            event_date TEXT DEFAULT '',
            image_url TEXT NOT NULL,
            is_featured INTEGER DEFAULT 1,
            uploaded_by INTEGER,
            uploaded_by_name TEXT DEFAULT 'Quản trị viên',
            created_at TEXT NOT NULL,
            FOREIGN KEY(uploaded_by) REFERENCES users(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS documents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT DEFAULT '',
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            school_year TEXT DEFAULT '2026 - 2027',
            doc_date TEXT DEFAULT '',
            summary TEXT DEFAULT '',
            content TEXT DEFAULT '',
            file_name TEXT DEFAULT '',
            file_url TEXT DEFAULT '',
            file_size INTEGER DEFAULT 0,
            school_id INTEGER,
            school_name TEXT DEFAULT '',
            uploaded_by INTEGER,
            uploaded_by_name TEXT DEFAULT 'Quản trị viên',
            created_at TEXT NOT NULL,
            FOREIGN KEY(uploaded_by) REFERENCES users(id) ON DELETE SET NULL,
            FOREIGN KEY(school_id) REFERENCES schools(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_name TEXT NOT NULL,
            user_role TEXT NOT NULL,
            action TEXT NOT NULL,
            detail TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );
        """
    )

    cur_sy, _, _ = get_realtime_school_year_info()

    # Safe migration: add cluster column to existing schools table
    school_cols = [r["name"] for r in cur.execute("PRAGMA table_info(schools)").fetchall()]
    if "cluster" not in school_cols:
        cur.execute("ALTER TABLE schools ADD COLUMN cluster TEXT NOT NULL DEFAULT 'Cụm 1'")
        cur.execute("UPDATE schools SET cluster = 'Cụm 2' WHERE code IN ('THPT-TP', 'THPT-NH')")
    cur.execute("UPDATE schools SET cluster = 'Cụm 1' WHERE cluster IS NULL OR trim(cluster) = ''")

    # Safe migration: add per-section display_mode column to activities ('bento' | 'marquee')
    act_cols = [r["name"] for r in cur.execute("PRAGMA table_info(activities)").fetchall()]
    if "display_mode" not in act_cols:
        cur.execute("ALTER TABLE activities ADD COLUMN display_mode TEXT NOT NULL DEFAULT 'bento'")
    cur.execute("UPDATE activities SET display_mode = 'bento' WHERE display_mode IS NULL OR display_mode NOT IN ('bento', 'marquee')")

    # Seed activities (Chỉ giữ Năm học 2025 - 2026 & Đợt tháng 12/2026)
    default_sessions = [
        (
            "Sinh hoạt cụm – Năm học 2025 - 2026",
            "Hình ảnh sinh hoạt chuyên môn cụm Ngữ Văn cấp THPT năm học 2025 – 2026.",
            1,
        ),
        (
            "Sinh hoạt cụm – Đợt tháng 12/2026",
            "Hình ảnh minh họa chuẩn bị cho đợt sinh hoạt chuyên môn cụm Ngữ Văn cấp THPT tháng 12/2026.",
            2,
        ),
    ]
    if cur.execute("SELECT COUNT(*) FROM activities").fetchone()[0] == 0:
        for name, desc, order in default_sessions:
            cur.execute(
                "INSERT INTO activities(name, description, sort_order, created_at) VALUES (?, ?, ?, ?)",
                (name, desc, order, now_iso()),
            )

    # Seed document folders for Ngữ văn TP. Đà Nẵng (5 canonical folders matching live web)
    canonical_folders = [
        "Hoạt động sáng kiến",
        "Sinh hoạt chuyên đề",
        "Ngân hàng đề thi",
        "Ngân hàng đề kiểm tra định kì",
        "Kế hoạch bài dạy",
    ]
    if cur.execute("SELECT COUNT(*) FROM doc_folders").fetchone()[0] == 0:
        for idx, fname in enumerate(canonical_folders, start=1):
            cur.execute(
                "INSERT INTO doc_folders(name, sort_order, created_at) VALUES (?, ?, ?)",
                (fname, idx, now_iso()),
            )

    # Seed settings
    default_settings = {
        "site_name": "Kho học liệu số môn Ngữ văn cấp THPT",
        "city_label": "thành phố Đà Nẵng",
        "organizer_name": "Chuyên môn Ngữ văn cấp THPT • thành phố Đà Nẵng",
        "slogan": "GÌN GIỮ TINH HOA NGÔN NGỮ – KẾT NỐI CHUYÊN MÔN – LAN TỎA VĂN HÓA ĐỌC",
        "school_year": cur_sy,
        "address": "thành phố Đà Nẵng",
        "phone": "[Chờ cung cấp]",
        "email": "[Chờ cung cấp]",
        "hero_desc": (
            "Không gian học liệu số dùng chung của đội ngũ giáo viên Ngữ văn cấp THPT thành phố Đà Nẵng, "
            "phục vụ đổi mới dạy học theo Chương trình GDPT 2018."
        ),
        "about_title": "Sở Giáo dục và Đào tạo thành phố Đà Nẵng",
        "intro": (
            "Nơi chia sẻ kế hoạch bài dạy, chuyên đề, ngân hàng đề kiểm tra khối 10, 11, 12 và lưu giữ hình ảnh sinh hoạt chuyên môn cụm THPT qua các đợt."
        ),
        "about_quote": "",
    }
    for k, v in default_settings.items():
        cur.execute("INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)", (k, v))

    # One-time migration: 2 clean sessions (2025-2026 + Đợt tháng 12/2026), concise intro, and 12 sample photos
    if not cur.execute("SELECT 1 FROM settings WHERE key = 'home_marquee_v2'").fetchone():
        cur.execute("DELETE FROM activities")
        for name, desc, order in default_sessions:
            cur.execute(
                "INSERT INTO activities(name, description, sort_order, created_at) VALUES (?, ?, ?, ?)",
                (name, desc, order, now_iso()),
            )
        for k in ("hero_desc", "about_title", "intro", "about_quote"):
            cur.execute("INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)", (k, default_settings[k]))

        if cur.execute("SELECT COUNT(*) FROM photos").fetchone()[0] == 0:
            sample_photos = [
                ("Sinh hoạt cụm – Năm học 2025 - 2026", "Ảnh tập thể giáo viên dự Sinh hoạt cụm chuyên môn Ngữ Văn – Trường THPT Ngũ Hành Sơn", "2025 - 2026", "2025-11-15", "shcm_2526_01.webp"),
                ("Sinh hoạt cụm – Năm học 2025 - 2026", "Hội nghị tập huấn, triển khai nhiệm vụ trọng tâm môn Ngữ Văn cấp THPT", "2025 - 2026", "2025-10-18", "shcm_2526_02.webp"),
                ("Sinh hoạt cụm – Năm học 2025 - 2026", "Quang cảnh đại biểu, giáo viên Ngữ Văn các trường THPT TP. Đà Nẵng tham dự", "2025 - 2026", "2025-10-18", "shcm_2526_03.webp"),
                ("Sinh hoạt cụm – Đợt tháng 12/2026", "Dự giờ tiết dạy minh họa liên trường", "2026 - 2027", "2026-12-12", "shcm_08.webp"),
                ("Sinh hoạt cụm – Đợt tháng 12/2026", "Thảo luận chuyên đề đọc hiểu văn bản", "2026 - 2027", "2026-12-12", "shcm_09.webp"),
                ("Sinh hoạt cụm – Đợt tháng 12/2026", "Thực hành thiết kế bài giảng số Ngữ Văn", "2026 - 2027", "2026-12-12", "shcm_10.webp"),
                ("Sinh hoạt cụm – Đợt tháng 12/2026", "Góp ý rút kinh nghiệm sau tiết dạy mẫu", "2026 - 2027", "2026-12-12", "shcm_11.webp"),
                ("Sinh hoạt cụm – Đợt tháng 12/2026", "Kết nối chuyên môn Ngữ Văn TP. Đà Nẵng", "2026 - 2027", "2026-12-12", "shcm_12.webp"),
            ]
            for cat, ptitle, sy, edate, fname in sample_photos:
                if (PUBLIC_DIR / "activity-media" / fname).exists():
                    cur.execute(
                        """
                        INSERT INTO photos(category, slot_key, title, description, school_year, event_date, image_url, uploaded_by, uploaded_by_name, created_at)
                        VALUES (?, '', ?, '', ?, ?, ?, NULL, 'Quản trị viên', ?)
                        """,
                        (cat, ptitle, sy, edate, f"/activity-media/{fname}", now_iso()),
                    )
        cur.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('home_marquee_v2', '1')")

    # One-time migration: align branding, intro, and account titles strictly to THPT level
    if not cur.execute("SELECT 1 FROM settings WHERE key = 'thpt_branding_v1'").fetchone():
        for k in ("site_name", "organizer_name", "hero_desc", "intro"):
            cur.execute("INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)", (k, default_settings[k]))
        cur.execute("UPDATE users SET title = 'Trường THPT' WHERE role = 'school'")
        cur.execute("UPDATE users SET title = 'Kỹ thuật viên • Ngữ văn cấp THPT Đà Nẵng' WHERE username = 'admin'")
        cur.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('thpt_branding_v1', '1')")

    # One-time migration: exact Vietnamese title casing ("Kho học liệu số môn Ngữ văn cấp THPT thành phố Đà Nẵng")
    if not cur.execute("SELECT 1 FROM settings WHERE key = 'title_casing_v1'").fetchone():
        for k in ("site_name", "city_label", "organizer_name", "address", "about_title", "hero_desc"):
            cur.execute("INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)", (k, default_settings[k]))
        cur.execute("UPDATE activities SET description = REPLACE(description, 'Ngữ Văn', 'Ngữ văn')")
        cur.execute("UPDATE photos SET title = REPLACE(title, 'Ngữ Văn', 'Ngữ văn'), description = REPLACE(description, 'Ngữ Văn', 'Ngữ văn')")
        cur.execute("UPDATE users SET title = REPLACE(title, 'Ngữ Văn', 'Ngữ văn') WHERE username = 'admin'")
        cur.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('title_casing_v1', '1')")

    # One-time migration: sync local folders to match live web standard + add "Kế hoạch bài dạy"
    if not cur.execute("SELECT 1 FROM settings WHERE key = 'sync_folders_web_v1'").fetchone():
        cur.execute("UPDATE documents SET category = 'Hoạt động sáng kiến' WHERE category = 'Sáng kiến kinh nghiệm'")
        cur.execute("DELETE FROM doc_folders")
        for idx, fname in enumerate(canonical_folders, start=1):
            cur.execute(
                "INSERT INTO doc_folders(name, sort_order, created_at) VALUES (?, ?, ?)",
                (fname, idx, now_iso()),
            )
        cur.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('sync_folders_web_v1', '1')")

    # Seed / sync all 89 official schools (Cụm 1: 45, Cụm 2: 44)
    seed_official_schools(conn)

    # One-time cleanup: clear prefilled demo school profile values (Phường, Địa chỉ, Email, Mô tả ngắn)
    if not cur.execute("SELECT 1 FROM settings WHERE key = 'cleared_demo_school_profile_v1'").fetchone():
        cur.execute("UPDATE schools SET district = '', address = '', contact_name = '', email = '', bio = ''")
        cur.execute("UPDATE users SET email = '' WHERE role = 'school'")
        cur.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('cleared_demo_school_profile_v1', '1')")

    # Seed Admin & Guest accounts
    if not cur.execute("SELECT 1 FROM users WHERE username = 'admin'").fetchone():
        cur.execute(
            """
            INSERT INTO users(username, password_hash, full_name, role, title, email, school_id, active, created_at)
            VALUES ('admin', ?, 'Quản trị viên Hệ thống', 'admin', 'Kỹ thuật viên • Cụm Ngữ Văn Đà Nẵng', 'admin.nguvan@danang.edu.vn', NULL, 1, ?)
            """,
            (hash_password("admin123"), now_iso()),
        )

    if not cur.execute("SELECT 1 FROM users WHERE username = 'khach'").fetchone():
        cur.execute(
            """
            INSERT INTO users(username, password_hash, full_name, role, title, email, school_id, active, created_at)
            VALUES ('khach', ?, 'Tài khoản Khách (Sở GD&ĐT / BGH)', 'guest', 'Khách tham quan & kiểm tra hồ sơ', '', NULL, 1, ?)
            """,
            (hash_password("khach123"), now_iso()),
        )

    # Auto-create 5 school accounts linked to the 5 schools
    sync_school_accounts(conn)

    # Seed sample Ngữ Văn documents across the 5 schools so Kho học liệu is ready to explore upon login
    if cur.execute("SELECT COUNT(*) FROM documents").fetchone()[0] == 0:
        school_users = {
            r["code"]: (r["uid"], r["sid"], r["sname"])
            for r in cur.execute(
                """
                SELECT s.code, u.id AS uid, s.id AS sid, s.name AS sname
                FROM schools s
                JOIN users u ON u.school_id = s.id
                """
            ).fetchall()
        }
        admin_row = cur.execute("SELECT id, full_name FROM users WHERE username = 'admin'").fetchone()

        sample_docs = [
            (
                "C2-13",
                "",
                "Chuyên đề: Hướng dẫn học sinh phân tích ngữ liệu thơ hiện đại ngoài SGK (GDPT 2018)",
                "Chuyên đề & Sáng kiến kinh nghiệm",
                cur_sy,
                "2026-10-18",
                "Tổng hợp phương pháp tiếp cận văn bản thơ mới, hệ thống câu hỏi đọc hiểu phân hóa 4 mức độ nhận thức.",
                "I. MỤC TIÊU CHUYÊN ĐỀ\n"
                "- Giúp giáo viên và học sinh nắm vững cấu trúc đề đọc hiểu ngữ liệu ngoài sách giáo khoa.\n"
                "- Hình thành quy trình 4 bước đọc – giải mã hình ảnh – phân tích biện pháp tu từ – liên hệ thực tiễn.\n\n"
                "II. HỆ THỐNG NGỮ LIỆU MINH HỌA\n"
                "- Tuyển chọn 12 ngữ liệu thơ Việt Nam hiện đại tiêu biểu gắn với chủ đề quê hương, con người miền Trung và Đà Nẵng.\n"
                "- Kèm bảng kiểm đánh giá năng lực viết đoạn văn nghị luận văn học (200 chữ).",
            ),
            (
                "C2-34",
                "Đề kiểm tra & Đáp án|Khối 12",
                "Bộ đề kiểm tra giữa Học kỳ I môn Ngữ Văn 12 (Ma trận + Đặc tả + Đáp án chi tiết)",
                "Kiểm tra đánh giá",
                cur_sy,
                "2026-11-05",
                "Cấu trúc theo định dạng mới của Bộ GD&ĐT (4 điểm Đọc hiểu + 6 điểm Viết), đầy đủ ma trận và hướng dẫn chấm.",
                "CẤU TRÚC ĐỀ KIỂM TRA GIỮA KỲ I – NGỮ VĂN 12\n"
                "Phần I. Đọc hiểu (4,0 điểm): 05 câu hỏi theo ma trận Nhận biết – Thông hiểu – Vận dụng.\n"
                "Phần II. Viết (6,0 điểm):\n"
                "  • Câu 1 (2,0 điểm): Viết đoạn văn nghị luận văn học khoảng 200 chữ.\n"
                "  • Câu 2 (4,0 điểm): Viết bài văn nghị luận xã hội khoảng 600 chữ về bản lĩnh người trẻ trong kỷ nguyên số.",
            ),
            (
                "C1-42",
                "",
                "Biên bản sinh hoạt chuyên môn cụm lần 1: Đổi mới dạy học kỹ năng Viết nghị luận xã hội",
                "Sinh hoạt chuyên môn liên trường",
                cur_sy,
                "2026-10-25",
                "Ghi nhận các tham luận, thống nhất tiêu chí rubric chấm bài viết và chia sẻ kinh nghiệm từ các tổ Ngữ Văn.",
                "BIÊN BẢN SINH HOẠT CHUYÊN MÔN LIÊN TRƯỜNG – MÔN NGỮ VĂN TP. ĐÀ NẴNG\n"
                "1. Thành phần tham dự: Đại diện Tổ Ngữ Văn các trường THPT trên địa bàn thành phố.\n"
                "2. Nội dung trọng tâm:\n"
                "- Dự giờ tiết dạy minh họa kỹ năng lập dàn ý và triển khai luận điểm bài nghị luận xã hội.\n"
                "- Thảo luận tháo gỡ khó khăn khi chọn ngữ liệu kiểm tra đánh giá định kỳ.\n"
                "- Thống nhất chia sẻ nguồn học liệu số dùng chung trên Cổng Học liệu Ngữ Văn Đà Nẵng.",
            ),
            (
                "C1-40",
                "",
                "Kế hoạch bài dạy tương tác: Văn bản thông tin và Đồ họa thông tin (Infographic) – Ngữ Văn 10",
                "Bài giảng & Học liệu số",
                cur_sy,
                "2026-11-12",
                "Giáo án tích hợp phiếu học tập số, rubrics đánh giá sản phẩm nhóm và hướng dẫn thiết kế Infographic tại lớp.",
                "KẾ HOẠCH BÀI DẠY – NGỮ VĂN 10\n"
                "Hoạt động 1: Khởi động – Khám phá bản tin đa phương tiện về thành phố Đà Nẵng.\n"
                "Hoạt động 2: Hình thành kiến thức – Đọc hiểu đặc trưng văn bản thông tin tổng hợp.\n"
                "Hoạt động 3: Luyện tập & Vận dụng – Học sinh làm việc nhóm thiết kế sản phẩm truyền thông văn hóa địa phương.",
            ),
            (
                "C2-27",
                "Hướng dẫn ôn tập|Khối 11",
                "Đề cương hướng dẫn ôn tập cuối Học kỳ I môn Ngữ Văn 11 – Hệ thống kiến thức & Bài tập vận dụng",
                "Kiểm tra đánh giá",
                cur_sy,
                "2026-11-28",
                "Tài liệu hệ thống hóa kiến thức thể loại Truyện ngắn, Thơ trữ tình và Văn bản nghị luận dành cho học sinh Khối 11.",
                "HƯỚNG DẪN ÔN TẬP CUỐI HỌC KỲ I – NGỮ VĂN 11\n"
                "A. Kiến thức trọng tâm về đặc trưng thể loại (Truyện ngắn hiện đại, Thơ có yếu tố tượng trưng).\n"
                "B. Kỹ năng đọc hiểu và trả lời câu hỏi ngắn gọn, trúng đích.\n"
                "C. 05 đề luyện tập có gợi ý dàn ý chi tiết giúp học sinh tự ôn luyện hiệu quả.",
            ),
            (
                "ADMIN",
                "",
                "Kế hoạch hoạt động mạng lưới chuyên môn Ngữ Văn các trường THPT TP. Đà Nẵng năm học " + cur_sy,
                "Kế hoạch & Văn bản chỉ đạo",
                cur_sy,
                "2026-09-15",
                "Định hướng sinh hoạt chuyên môn cụm, lộ trình đóng góp học liệu số và lịch hội thảo chuyên đề toàn thành phố.",
                "KẾ HOẠCH HOẠT ĐỘNG MẠNG LƯỚI CHUYÊN MÔN NGỮ VĂN TP. ĐÀ NẴNG\n"
                "1. Xây dựng kho học liệu số dùng chung, phân quyền theo từng đơn vị nhà trường.\n"
                "2. Tổ chức tối thiểu 04 đợt sinh hoạt chuyên môn/hội thảo chuyên đề cấp thành phố.\n"
                "3. Đẩy mạnh chia sẻ ngân hàng ngữ liệu mở phục vụ đổi mới kiểm tra đánh giá.",
            ),
        ]

        for sc_code, code, title, cat, sy, ddate, summary, content in sample_docs:
            if sc_code in school_users:
                uid, sid, sname = school_users[sc_code]
                up_name = sname
            else:
                uid = admin_row["id"] if admin_row else None
                sid = None
                sname = "Quản trị viên"
                up_name = admin_row["full_name"] if admin_row else "Quản trị viên Hệ thống"
            cur.execute(
                """
                INSERT INTO documents(
                    code, title, category, school_year, doc_date, summary, content,
                    file_name, file_url, file_size, school_id, school_name,
                    uploaded_by, uploaded_by_name, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, '', '', 0, ?, ?, ?, ?, ?)
                """,
                (code, title, cat, sy, ddate, summary, content, sid, sname, uid, up_name, now_iso()),
            )

    conn.commit()
    conn.close()


def parse_multipart(content_type: str, body: bytes):
    m = re.search(r'boundary=(?:"([^"]+)"|([^\s;]+))', content_type)
    if not m:
        return {}, {}
    boundary = (m.group(1) or m.group(2)).encode("utf-8")
    delimiter = b"--" + boundary
    parts = body.split(delimiter)

    fields = {}
    files = {}
    for part in parts[1:]:
        if part.startswith(b"--"):
            break
        if part.startswith(b"\r\n"):
            part = part[2:]
        if part.endswith(b"\r\n"):
            part = part[:-2]
        sep_idx = part.find(b"\r\n\r\n")
        if sep_idx == -1:
            continue
        raw_headers = part[:sep_idx].decode("utf-8", errors="replace")
        content = part[sep_idx + 4:]

        disp = ""
        part_ct = "application/octet-stream"
        for line in raw_headers.split("\r\n"):
            low = line.lower()
            if low.startswith("content-disposition:"):
                disp = line
            elif low.startswith("content-type:"):
                part_ct = line.split(":", 1)[1].strip()

        name_m = re.search(r'name="([^"]+)"', disp)
        if not name_m:
            continue
        field_name = name_m.group(1)
        fn_m = re.search(r'filename="([^"]*)"', disp)
        if fn_m:
            filename = os.path.basename(fn_m.group(1))
            files.setdefault(field_name, []).append({
                "filename": filename,
                "content_type": part_ct,
                "data": content,
            })
        else:
            fields[field_name] = content.decode("utf-8", errors="replace")
    return fields, files


def first_file(files_dict: dict, key: str):
    arr = files_dict.get(key) or []
    for f in arr:
        if f.get("filename"):
            return f
    return None


def sanitize_filename(filename: str) -> str:
    stem = Path(filename).stem
    ext = Path(filename).suffix.lower()
    safe_stem = re.sub(r"[^a-zA-Z0-9_\-\u00C0-\u1EF9 ]+", "", stem).strip().replace(" ", "_")
    if not safe_stem:
        safe_stem = "file"
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S") + "_" + secrets.token_hex(3)
    return f"{stamp}_{safe_stem[:60]}{ext}"


def optimize_uploaded_image(raw_bytes: bytes, filename: str, kind: str = "photo") -> tuple[bytes, str]:
    ext = Path(filename).suffix.lower()
    if not PIL_AVAILABLE or ext == ".gif" or not raw_bytes:
        return raw_bytes, filename

    max_side = 640 if kind == "avatar" else 1920
    quality = 92 if kind == "avatar" else 84
    passthrough_limit = 220 * 1024 if kind == "avatar" else 950 * 1024

    try:
        with PILImage.open(io.BytesIO(raw_bytes)) as img:
            img = PILImageOps.exif_transpose(img)
            w, h = img.size
            if ext == ".webp" and max(w, h) <= max_side and len(raw_bytes) <= passthrough_limit:
                return raw_bytes, filename

            resized = False
            if max(w, h) > max_side:
                ratio = max_side / float(max(w, h))
                new_size = (max(1, round(w * ratio)), max(1, round(h * ratio)))
                img = img.resize(new_size, PILImage.Resampling.LANCZOS)
                resized = True

            has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
            if has_alpha:
                img = img.convert("RGBA")
            elif img.mode != "RGB":
                img = img.convert("RGB")

            buf = io.BytesIO()
            img.save(buf, format="WEBP", quality=quality, method=5)
            out_bytes = buf.getvalue()

            if not resized and len(out_bytes) >= len(raw_bytes):
                return raw_bytes, filename

            out_name = f"{Path(filename).stem}.webp"
            return out_bytes, out_name
    except Exception:
        return raw_bytes, filename


def safe_unlink_old_avatar(conn: sqlite3.Connection, old_avatar_url: str, exclude_school_id: int | None = None):
    if not old_avatar_url or not old_avatar_url.startswith("/uploads/avatars/"):
        return
    fname = os.path.basename(urllib.parse.unquote(old_avatar_url[len("/uploads/avatars/"):]))
    if exclude_school_id is not None:
        refs = conn.execute(
            "SELECT COUNT(*) FROM schools WHERE avatar_url = ? AND id != ?",
            (old_avatar_url, exclude_school_id),
        ).fetchone()[0]
        if refs > 0:
            return
    old_path = UPLOAD_AVATARS_DIR / fname
    if old_path.exists():
        try:
            old_path.unlink()
        except Exception:
            pass


def log_action(conn: sqlite3.Connection, user: dict, action: str, detail: str = ""):
    conn.execute(
        "INSERT INTO audit_logs(user_name, user_role, action, detail, created_at) VALUES (?, ?, ?, ?, ?)",
        (user["full_name"], user["role"], action, detail, now_iso()),
    )


def parse_doc_files(doc: dict) -> list:
    if not doc:
        return []
    raw_url = (doc.get("file_url") or "").strip()
    if raw_url.startswith("["):
        try:
            arr = json.loads(raw_url)
            if isinstance(arr, list):
                out = []
                for x in arr:
                    if isinstance(x, dict) and x.get("url"):
                        out.append({
                            "name": str(x.get("name") or "Tệp đính kèm"),
                            "url": str(x.get("url")),
                            "size": int(x.get("size") or 0),
                        })
                return out
        except Exception:
            pass
    if raw_url:
        return [{
            "name": str(doc.get("file_name") or "Tệp đính kèm"),
            "url": raw_url,
            "size": int(doc.get("file_size") or 0),
        }]
    return []


def serialize_doc_files(files: list) -> tuple:
    clean = []
    for x in (files or []):
        if isinstance(x, dict) and x.get("url"):
            clean.append({
                "name": str(x.get("name") or "Tệp đính kèm").strip(),
                "url": str(x.get("url")).strip(),
                "size": int(x.get("size") or 0),
            })
    if not clean:
        return "", "", 0, []
    if len(clean) == 1:
        return clean[0]["name"], clean[0]["url"], clean[0]["size"], clean
    total_size = sum(f["size"] for f in clean)
    label = f"{clean[0]['name']} (+{len(clean) - 1} tệp)"
    return label, json.dumps(clean, ensure_ascii=False), total_size, clean


def get_drive_embed_url(url: str) -> str | None:
    u = (url or "").strip()
    if not u or not (u.startswith("http://") or u.startswith("https://")):
        return None
    m_file = re.search(r"drive\.google\.com/file/d/([a-zA-Z0-9_-]+)", u)
    if m_file:
        return f"https://drive.google.com/file/d/{m_file.group(1)}/preview"
    m_open = re.search(r"drive\.google\.com/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)", u)
    if m_open:
        return f"https://drive.google.com/file/d/{m_open.group(1)}/preview"
    m_folder = re.search(r"drive\.google\.com/drive/(?:u/\d+/)?folders/([a-zA-Z0-9_-]+)", u)
    if m_folder:
        return f"https://drive.google.com/embeddedfolderview?id={m_folder.group(1)}#list"
    m_doc = re.search(r"docs\.google\.com/(document|spreadsheets|presentation)/d/([a-zA-Z0-9_-]+)", u)
    if m_doc:
        return f"https://docs.google.com/{m_doc.group(1)}/d/{m_doc.group(2)}/preview"
    return None


def get_direct_download_url(file_url: str, file_name: str = "tailieu") -> str:
    u = (file_url or "").strip()
    if not u:
        return ""
    if u.startswith("http://") or u.startswith("https://"):
        m_file = re.search(r"drive\.google\.com/file/d/([a-zA-Z0-9_-]+)", u)
        if m_file:
            return f"https://drive.google.com/uc?export=download&id={m_file.group(1)}"
        m_open = re.search(r"drive\.google\.com/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)", u)
        if m_open:
            return f"https://drive.google.com/uc?export=download&id={m_open.group(1)}"
        m_doc = re.search(r"docs\.google\.com/(document|spreadsheets|presentation)/d/([a-zA-Z0-9_-]+)", u)
        if m_doc:
            fmt = {"document": "docx", "spreadsheets": "xlsx", "presentation": "pptx"}[m_doc.group(1)]
            return f"https://docs.google.com/{m_doc.group(1)}/d/{m_doc.group(2)}/export?format={fmt}"
        return u
    return f"{u}?download=1&name={urllib.parse.quote(file_name or 'tailieu')}"


def parse_drive_links_field(raw_val: str) -> list:
    if not raw_val:
        return []
    try:
        items = json.loads(raw_val)
    except Exception:
        return []
    if not isinstance(items, list):
        return []
    out = []
    for item in items:
        if not isinstance(item, dict):
            continue
        url = str(item.get("url") or "").strip()
        if not (url.startswith("http://") or url.startswith("https://")):
            continue
        name = str(item.get("name") or "").strip()
        if not name:
            if "docs.google.com/document" in url:
                name = "Tài liệu Google Docs"
            elif "docs.google.com/spreadsheets" in url:
                name = "Bảng tính Google Sheets"
            elif "docs.google.com/presentation" in url:
                name = "Bài trình chiếu Google Slides"
            elif "drive.google.com/drive/folders" in url:
                name = "Thư mục Google Drive"
            else:
                name = "Tài liệu đính kèm"
        out.append({"name": name, "url": url, "size": 0})
    return out


def build_doc_viewer_html(doc: dict, active_idx: int = 0, embedded: bool = False) -> str:
    title = html.escape(doc["title"] or "Xem tài liệu")
    summary = html.escape(doc["summary"] or "")
    content = html.escape(doc["content"] or "")
    school_name = html.escape(doc.get("school_name") or doc.get("uploaded_by_name") or "")
    category = html.escape(doc.get("category") or "")
    school_year = html.escape(doc.get("school_year") or "")
    files = parse_doc_files(doc)
    idx = max(0, min(active_idx, len(files) - 1)) if files else 0
    active_file = files[idx] if files else None
    file_name = active_file["name"] if active_file else ""
    file_url = active_file["url"] if active_file else ""
    has_tabs = len(files) > 1 and not embedded

    viewer_body = ""
    dl_href = ""
    if file_url:
        is_external = file_url.startswith("http://") or file_url.startswith("https://")
        drive_embed = get_drive_embed_url(file_url) if is_external else None
        dl_href = get_direct_download_url(file_url, file_name)
        ext = Path(file_name).suffix.lower()
        if drive_embed:
            viewer_body = f'<iframe class="pdf-frame" src="{html.escape(drive_embed)}" allow="autoplay"></iframe>'
        elif ext == ".pdf":
            viewer_body = f'<iframe class="pdf-frame" src="{html.escape(file_url)}"></iframe>'
        elif ext in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
            viewer_body = f'<div class="img-wrap"><img src="{html.escape(file_url)}" alt="{html.escape(file_name)}" /></div>'
        else:
            viewer_body = f"""
            <div class="sheet">
              <div class="meta-line">{category} • Năm học {school_year} • {school_name}</div>
              <h1>{title}</h1>
              <div class="file-banner">
                <div><strong>Tệp đính kèm:</strong> {html.escape(file_name)}</div>
                <a class="btn-dl" href="{html.escape(dl_href)}" target="_blank" rel="noopener">⬇ Tải tệp về máy</a>
              </div>
              {f'<p class="summary"><strong>Tóm tắt:</strong> {summary}</p>' if summary else ''}
              <pre class="doc-text">{content or 'Nhấn nút ở trên để tải tệp đính kèm về máy.'}</pre>
            </div>
            """
    else:
        viewer_body = f"""
        <div class="sheet">
          <div class="meta-line">{category} • Năm học {school_year} • {school_name}</div>
          <h1>{title}</h1>
          {f'<p class="summary"><strong>Tóm tắt:</strong> {summary}</p>' if summary else ''}
          <pre class="doc-text">{content or '(Chưa có nội dung văn bản chi tiết.)'}</pre>
        </div>
        """

    # Top bar when opened standalone (not embedded inside modal): shows filename, file tabs (if multi), and direct Download button!
    show_topbar = bool(file_url) and not embedded
    tabs_bar = ""
    if show_topbar:
        tab_links = ""
        if len(files) > 1:
            tab_links = "".join(
                f'<a class="file-tab {"active" if i == idx else ""}" href="/doc-viewer/{doc["id"]}?file={i}" title="{html.escape(f["name"])}">{i + 1}. {html.escape(f["name"])}</a>'
                for i, f in enumerate(files)
            )
        else:
            tab_links = f'<span class="file-title-pill" title="{html.escape(file_name)}">{html.escape(file_name)}</span>'
        dl_btn = f'<a class="top-dl-btn" href="{html.escape(dl_href)}" download="{html.escape(file_name)}" title="Tải xuống trực tiếp">⬇ Tải xuống</a>' if dl_href else ""
        tabs_bar = f'<nav class="file-tabs"><div class="file-tabs-left">{tab_links}</div>{dl_btn}</nav>'

    vh_offset = "48px" if show_topbar else "0px"

    return f"""<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{title} – Kho học liệu số môn Ngữ văn cấp THPT thành phố Đà Nẵng</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=1" />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * {{ box-sizing: border-box; }}
    html, body {{ margin: 0; padding: 0; width: 100%; height: 100%; font-family: "Be Vietnam Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0f1b33; color: #0f1b33; }}
    body.text-only {{ background: #f4f8ff; }}
    .file-tabs {{ position: sticky; top: 0; z-index: 20; height: 48px; background: #1e293b; border-bottom: 1px solid #334155; padding: 0 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }}
    .file-tabs-left {{ display: flex; align-items: center; gap: 6px; overflow-x: auto; min-width: 0; flex: 1; }}
    .file-title-pill {{ color: #f8fafc; font-size: 0.86rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }}
    .file-tab {{ flex-shrink: 0; max-width: 280px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 6px 13px; border-radius: 7px; font-size: 0.8rem; font-weight: 600; color: #cbd5e1; text-decoration: none; }}
    .file-tab:hover {{ background: #334155; color: #ffffff; }}
    .file-tab.active {{ background: #1e5bd8; color: #fff; }}
    .top-dl-btn {{ flex-shrink: 0; background: #1e5bd8; color: #ffffff; text-decoration: none; padding: 7px 14px; border-radius: 8px; font-size: 0.82rem; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; }}
    .top-dl-btn:hover {{ background: #2f6df0; }}
    .btn-dl {{ background: #1e5bd8; color: #fff; text-decoration: none; padding: 9px 16px; border-radius: 8px; font-size: 0.85rem; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; }}
    .btn-dl:hover {{ background: #1747b0; }}
    .pdf-frame {{ display: block; width: 100%; height: calc(100vh - {vh_offset}); border: none; background: #1e293b; }}
    .img-wrap {{ width: 100%; min-height: calc(100vh - {vh_offset}); display: grid; place-items: center; padding: 20px; background: #0f1b33; }}
    .img-wrap img {{ max-width: 100%; max-height: calc(100vh - {'84px' if has_tabs else '40px'}); border-radius: 8px; }}
    .sheet {{ max-width: 860px; width: calc(100% - 32px); margin: 32px auto; background: #ffffff; border: 1px solid #d5e1f3; border-radius: 14px; padding: 34px 38px; box-shadow: 0 12px 34px rgba(15,47,115,0.08); }}
    .meta-line {{ font-size: 0.8rem; font-weight: 700; color: #1e5bd8; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 10px; }}
    .sheet h1 {{ margin: 0 0 18px; font-family: "Be Vietnam Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 1.55rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.35; color: #0f1b33; }}
    .file-banner {{ display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 14px 16px; background: #eef4ff; border: 1px solid #dbe8ff; border-radius: 10px; margin-bottom: 18px; font-size: 0.9rem; }}
    .summary {{ background: #f2f9ff; border-left: 3px solid #0284c7; padding: 12px 15px; border-radius: 6px; font-size: 0.92rem; color: #243350; }}
    .doc-text {{ white-space: pre-wrap; font-family: inherit; font-size: 0.96rem; line-height: 1.85; color: #243350; margin: 18px 0 0; }}
  </style>
</head>
<body class="{'text-only' if not file_url else ''}">
  {tabs_bar}
  {viewer_body}
</body>
</html>"""


class AppHandler(BaseHTTPRequestHandler):
    server_version = "KHLNguVanDN/1.0"

    def log_message(self, format, *args):
        sys.stdout.write("[%s] %s\n" % (self.log_date_time_string(), format % args))

    def send_json(self, data, status=200, extra_headers=None):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(payload)

    def send_html(self, html_str: str, status=200):
        payload = html_str.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def send_file(self, path: Path, as_attachment: bool = False, download_name: str | None = None):
        if not path.exists() or not path.is_file():
            self.send_error(404, "File not found")
            return
        ctype, _ = mimetypes.guess_type(str(path))
        if not ctype:
            ctype = "application/octet-stream"
        if path.suffix.lower() == ".css":
            ctype = "text/css; charset=utf-8"
        elif path.suffix.lower() == ".js":
            ctype = "application/javascript; charset=utf-8"
        elif path.suffix.lower() == ".html":
            ctype = "text/html; charset=utf-8"
        elif path.suffix.lower() == ".svg":
            ctype = "image/svg+xml"

        size = path.stat().st_size
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        fname = download_name or path.name
        quoted = urllib.parse.quote(fname)
        if as_attachment:
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quoted}")
        else:
            self.send_header("Content-Disposition", f"inline; filename*=UTF-8''{quoted}")
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.end_headers()
        with open(path, "rb") as f:
            shutil.copyfileobj(f, self.wfile)

    def get_token(self) -> str | None:
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        cookie_header = self.headers.get("Cookie", "")
        if cookie_header:
            c = cookies.SimpleCookie()
            try:
                c.load(cookie_header)
                if "nv_hls_token" in c:
                    return c["nv_hls_token"].value
            except Exception:
                pass
        return None

    def get_current_user(self):
        token = self.get_token()
        if not token:
            return None
        conn = get_db()
        row = conn.execute(
            """
            SELECT u.id, u.username, u.full_name, u.role, u.title, u.email, u.school_id, u.active,
                   sc.code AS school_code, sc.name AS school_name, sc.short_name AS school_short_name,
                   sc.cluster AS school_cluster, sc.district, sc.address AS school_address, sc.contact_name, sc.bio,
                   sc.avatar_url, sc.avatar_color
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            LEFT JOIN schools sc ON sc.id = u.school_id
            WHERE s.token = ? AND u.active = 1
            """,
            (token,),
        ).fetchone()
        conn.close()
        return dict(row) if row else None

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    # -------------------- GET --------------------
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)

        m_viewer = re.match(r"^/doc-viewer/(\d+)$", path)
        if m_viewer:
            user = self.get_current_user()
            if not user:
                self.send_html(
                    "<html><body style='font-family:sans-serif;padding:40px;text-align:center;background:#fbf8f3;color:#1f1b18;'>"
                    "<h3>Vui lòng đăng nhập để xem tài liệu này.</h3>"
                    "<a href='/' style='color:#881337;font-weight:700;'>Quay về trang chủ</a></body></html>",
                    status=401,
                )
                return
            did = int(m_viewer.group(1))
            conn = get_db()
            row = conn.execute("SELECT * FROM documents WHERE id = ?", (did,)).fetchone()
            conn.close()
            if not row:
                self.send_error(404, "Không tìm thấy tài liệu")
                return
            try:
                file_idx = int((query.get("file") or ["0"])[0])
            except Exception:
                file_idx = 0
            is_embedded = str((query.get("embed") or ["0"])[0]).lower() in ("1", "true", "yes")
            self.send_html(build_doc_viewer_html(dict(row), file_idx, embedded=is_embedded))
            return

        if path.startswith("/uploads/photos/"):
            rel = urllib.parse.unquote(path[len("/uploads/photos/"):])
            target = (UPLOAD_PHOTOS_DIR / os.path.basename(rel)).resolve()
            if not str(target).startswith(str(UPLOAD_PHOTOS_DIR.resolve())):
                self.send_error(403)
                return
            self.send_file(target)
            return

        if path.startswith("/uploads/avatars/"):
            rel = urllib.parse.unquote(path[len("/uploads/avatars/"):])
            target = (UPLOAD_AVATARS_DIR / os.path.basename(rel)).resolve()
            if not str(target).startswith(str(UPLOAD_AVATARS_DIR.resolve())):
                self.send_error(403)
                return
            self.send_file(target)
            return

        if path.startswith("/uploads/docs/"):
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Vui lòng đăng nhập để xem tài liệu."}, status=401)
                return
            rel = urllib.parse.unquote(path[len("/uploads/docs/"):])
            target = (UPLOAD_DOCS_DIR / os.path.basename(rel)).resolve()
            if not str(target).startswith(str(UPLOAD_DOCS_DIR.resolve())):
                self.send_error(403)
                return
            dl = query.get("download", ["0"])[0] == "1"
            dname = query.get("name", [None])[0]
            self.send_file(target, as_attachment=dl, download_name=dname)
            return

        if path == "/api/public/overview":
            cur_sy, cur_sem, avail_years = get_realtime_school_year_info()
            conn = get_db()
            settings = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings").fetchall()}
            settings["school_year"] = cur_sy
            activities = [
                dict(r)
                for r in conn.execute("SELECT * FROM activities ORDER BY sort_order ASC, id ASC").fetchall()
            ]
            doc_folders = [
                dict(r)
                for r in conn.execute("SELECT * FROM doc_folders ORDER BY sort_order ASC, id ASC").fetchall()
            ]
            schools = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT s.*, u.username AS account_username
                    FROM schools s
                    LEFT JOIN users u ON u.school_id = s.id AND u.role = 'school'
                    ORDER BY s.sort_order ASC, s.id ASC
                    """
                ).fetchall()
            ]
            photos = [
                dict(r)
                for r in conn.execute("SELECT * FROM photos ORDER BY school_year DESC, event_date DESC, id ASC").fetchall()
            ]
            doc_count = conn.execute("SELECT COUNT(*) FROM documents").fetchone()[0]
            conn.close()
            self.send_json({
                "cloud_mode": False,
                "settings": settings,
                "activities": activities,
                "doc_folders": doc_folders,
                "schools": schools,
                "photos": photos,
                "stats": {
                    "schools_count": len(schools),
                    "folders_count": len(doc_folders),
                    "documents_count": doc_count,
                    "photos_count": len(photos),
                },
                "realtime": {
                    "current_school_year": cur_sy,
                    "current_semester": cur_sem,
                    "available_school_years": avail_years,
                },
            })
            return

        if path == "/api/auth/me":
            user = self.get_current_user()
            self.send_json({"user": user})
            return

        if path == "/api/documents":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Vui lòng đăng nhập để truy cập Kho học liệu."}, status=401)
                return
            conn = get_db()
            docs = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT d.id, d.code, d.title, d.category, d.school_year, d.doc_date,
                           d.summary, d.content, d.file_name, d.file_url, d.file_size,
                           d.school_id, d.school_name, COALESCE(sc.cluster, '') AS school_cluster,
                           d.uploaded_by, d.uploaded_by_name, d.created_at
                    FROM documents d
                    LEFT JOIN schools sc ON sc.id = d.school_id
                    ORDER BY d.school_year DESC, d.doc_date DESC, d.id DESC
                    """
                ).fetchall()
            ]
            conn.close()
            for d in docs:
                d["files"] = parse_doc_files(d)
            self.send_json({"documents": docs})
            return

        if path == "/api/admin/storage-stats":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xem thống kê dung lượng."}, status=403)
                return

            def dir_stats(d: Path):
                if not d.exists():
                    return {"count": 0, "bytes": 0}
                fs = [p for p in d.rglob("*") if p.is_file()]
                return {"count": len(fs), "bytes": sum(p.stat().st_size for p in fs)}

            av_st = dir_stats(UPLOAD_AVATARS_DIR)
            ph_st = dir_stats(UPLOAD_PHOTOS_DIR)
            doc_st = dir_stats(UPLOAD_DOCS_DIR)
            db_bytes = DB_PATH.stat().st_size if DB_PATH.exists() else 0

            conn = get_db()
            counts = {
                "schools": conn.execute("SELECT COUNT(*) FROM schools").fetchone()[0],
                "users": conn.execute("SELECT COUNT(*) FROM users").fetchone()[0],
                "photos": conn.execute("SELECT COUNT(*) FROM photos").fetchone()[0],
                "documents": conn.execute("SELECT COUNT(*) FROM documents").fetchone()[0],
                "logs": conn.execute("SELECT COUNT(*) FROM audit_logs").fetchone()[0],
            }
            conn.close()

            self.send_json({
                "mode": "local",
                "storage_limit_bytes": 1024 * 1024 * 1024,
                "db_limit_bytes": 500 * 1024 * 1024,
                "buckets": {
                    "avatars": av_st,
                    "photos": ph_st,
                    "docs": doc_st,
                },
                "total_storage_bytes": av_st["bytes"] + ph_st["bytes"] + doc_st["bytes"],
                "db_bytes": db_bytes,
                "counts": counts,
            })
            return

        if path == "/api/admin/users":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Quản trị viên (Admin) mới có quyền truy cập."}, status=403)
                return
            conn = get_db()
            users = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT u.id, u.username, u.full_name, u.role, u.title, u.email, u.school_id, u.active, u.created_at,
                           s.code AS school_code, s.district
                    FROM users u
                    LEFT JOIN schools s ON s.id = u.school_id
                    ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'guest' THEN 2 ELSE 3 END, u.id ASC
                    """
                ).fetchall()
            ]
            logs = [
                dict(r)
                for r in conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 40").fetchall()
            ]
            conn.close()
            self.send_json({"users": users, "logs": logs})
            return

        if path == "/" or path == "":
            self.send_file(PUBLIC_DIR / "index.html")
            return

        if path == "/favicon.ico":
            self.send_file(PUBLIC_DIR / "favicon.svg")
            return

        static_target = (PUBLIC_DIR / path.lstrip("/")).resolve()
        if str(static_target).startswith(str(PUBLIC_DIR.resolve())) and static_target.is_file():
            self.send_file(static_target)
            return

        self.send_error(404, "Not found")

    # -------------------- POST --------------------
    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/auth/login":
            try:
                data = self.read_json_body()
            except Exception:
                self.send_json({"error": "Dữ liệu không hợp lệ."}, status=400)
                return
            username = (data.get("username") or "").strip().lower()
            password = data.get("password") or ""

            conn = get_db()
            row = conn.execute("SELECT * FROM users WHERE lower(username) = ?", (username,)).fetchone()
            if not row or not row["active"] or not verify_password(password, row["password_hash"]):
                conn.close()
                self.send_json({"error": "Tên đăng nhập hoặc mật khẩu không chính xác."}, status=401)
                return

            token = secrets.token_urlsafe(32)
            conn.execute(
                "INSERT INTO sessions(token, user_id, created_at) VALUES (?, ?, ?)",
                (token, row["id"], now_iso()),
            )
            full_user = dict(
                conn.execute(
                    """
                    SELECT u.id, u.username, u.full_name, u.role, u.title, u.email, u.school_id,
                           sc.code AS school_code, sc.name AS school_name, sc.short_name AS school_short_name,
                           sc.cluster AS school_cluster, sc.district, sc.address AS school_address, sc.contact_name, sc.bio,
                           sc.avatar_url, sc.avatar_color
                    FROM users u LEFT JOIN schools sc ON sc.id = u.school_id
                    WHERE u.id = ?
                    """,
                    (row["id"],),
                ).fetchone()
            )
            log_action(conn, full_user, "Đăng nhập hệ thống", f"Vai trò: {row['role']}")
            conn.commit()
            conn.close()

            self.send_json(
                {"token": token, "user": full_user},
                extra_headers={"Set-Cookie": f"nv_hls_token={token}; Path=/; HttpOnly; SameSite=Lax"},
            )
            return

        if path == "/api/auth/logout":
            token = self.get_token()
            if token:
                conn = get_db()
                conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                conn.commit()
                conn.close()
            self.send_json(
                {"ok": True},
                extra_headers={"Set-Cookie": "nv_hls_token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax"},
            )
            return

        # Self-service Unit Profile Update (School / Admin — username is strictly READ-ONLY!)
        if path == "/api/profile":
            user = self.get_current_user()
            if not user or user["role"] == "guest":
                self.send_json({"error": "Bạn không có quyền cập nhật hồ sơ."}, status=403)
                return
            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8")) if body else {}
                files = {}

            full_name = (fields.get("full_name") or user["full_name"]).strip()
            email = (fields.get("email") if "email" in fields else (user.get("email") or "")).strip()
            district = (fields.get("district") if "district" in fields else (user.get("district") or "")).strip()
            address = (fields.get("address") if "address" in fields else (user.get("school_address") or "")).strip()
            contact_name = (fields.get("contact_name") if "contact_name" in fields else (user.get("contact_name") or "")).strip()
            bio = (fields.get("bio") if "bio" in fields else (user.get("bio") or "")).strip()

            conn = get_db()
            conn.execute("UPDATE users SET full_name = ?, email = ? WHERE id = ?", (full_name, email, user["id"]))
            if user.get("school_id"):
                existing_sc = conn.execute("SELECT * FROM schools WHERE id = ?", (user["school_id"],)).fetchone()
                if existing_sc:
                    avatar_url = existing_sc["avatar_url"] or ""
                    clear_avatar = str(fields.get("clear_avatar") or "").strip().lower() in ("1", "true", "yes")
                    avatar_file = first_file(files, "avatar")
                    if clear_avatar and not avatar_file:
                        safe_unlink_old_avatar(conn, avatar_url, exclude_school_id=user["school_id"])
                        avatar_url = ""
                    elif avatar_file:
                        ext = Path(avatar_file["filename"]).suffix.lower()
                        if ext not in ALLOWED_PHOTO_EXT:
                            conn.close()
                            self.send_json({"error": "Logo/ảnh đại diện chỉ hỗ trợ JPG, PNG, WEBP, GIF."}, status=400)
                            return
                        opt_bytes, opt_name = optimize_uploaded_image(avatar_file["data"], avatar_file["filename"], kind="avatar")
                        safe_name = sanitize_filename(opt_name)
                        with open(UPLOAD_AVATARS_DIR / safe_name, "wb") as f:
                            f.write(opt_bytes)
                        safe_unlink_old_avatar(conn, avatar_url, exclude_school_id=user["school_id"])
                        avatar_url = f"/uploads/avatars/{urllib.parse.quote(safe_name)}"

                    short_name = re.sub(r"^Trường\s+", "", full_name, flags=re.IGNORECASE).strip() or full_name
                    conn.execute(
                        """
                        UPDATE schools
                        SET name = ?, short_name = ?, district = ?, address = ?, contact_name = ?, email = ?, bio = ?, avatar_url = ?
                        WHERE id = ?
                        """,
                        (full_name, short_name, district, address, contact_name, email, bio, avatar_url, user["school_id"]),
                    )
                    conn.execute("UPDATE documents SET school_name = ?, uploaded_by_name = ? WHERE school_id = ?", (full_name, full_name, user["school_id"]))
            log_action(conn, user, "Cập nhật hồ sơ đơn vị", full_name)
            conn.commit()
            updated_user = dict(
                conn.execute(
                    """
                    SELECT u.id, u.username, u.full_name, u.role, u.title, u.email, u.school_id,
                           sc.code AS school_code, sc.name AS school_name, sc.short_name AS school_short_name,
                           sc.cluster AS school_cluster, sc.district, sc.address AS school_address, sc.contact_name, sc.bio,
                           sc.avatar_url, sc.avatar_color
                    FROM users u LEFT JOIN schools sc ON sc.id = u.school_id
                    WHERE u.id = ?
                    """,
                    (user["id"],),
                ).fetchone()
            )
            conn.close()
            self.send_json({"user": updated_user})
            return

        # Self-service Change Password
        if path == "/api/profile/password":
            user = self.get_current_user()
            if not user:
                self.send_json({"error": "Vui lòng đăng nhập."}, status=401)
                return
            data = self.read_json_body()
            cur_pwd = data.get("current_password") or ""
            new_pwd = data.get("new_password") or ""
            if len(new_pwd) < 4:
                self.send_json({"error": "Mật khẩu mới phải có ít nhất 4 ký tự."}, status=400)
                return
            conn = get_db()
            row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
            if not row or not verify_password(cur_pwd, row["password_hash"]):
                conn.close()
                self.send_json({"error": "Mật khẩu hiện tại không chính xác."}, status=400)
                return
            conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(new_pwd), user["id"]))
            log_action(conn, user, "Đổi mật khẩu", user["username"])
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        # Admin: Reorder document folders
        if path == "/api/doc-folders/reorder":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền sắp xếp thứ tự thư mục."}, status=403)
                return
            data = self.read_json_body()
            ids = [int(x) for x in (data.get("ids") or []) if str(x).isdigit()]
            conn = get_db()
            for idx, fid in enumerate(ids, start=1):
                conn.execute("UPDATE doc_folders SET sort_order = ? WHERE id = ?", (idx, fid))
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        # Admin: Create document folder
        if path == "/api/doc-folders":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền tạo thư mục tài liệu."}, status=403)
                return
            data = self.read_json_body()
            name = (data.get("name") or "").strip()
            if not name:
                self.send_json({"error": "Vui lòng nhập tên thư mục."}, status=400)
                return
            conn = get_db()
            max_order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) FROM doc_folders").fetchone()[0]
            try:
                cur = conn.execute(
                    "INSERT INTO doc_folders(name, sort_order, created_at) VALUES (?, ?, ?)",
                    (name, max_order + 1, now_iso()),
                )
                fid = cur.lastrowid
                log_action(conn, user, "Tạo thư mục tài liệu", name)
                conn.commit()
                folder = dict(conn.execute("SELECT * FROM doc_folders WHERE id = ?", (fid,)).fetchone())
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Thư mục '{name}' đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"folder": folder}, status=201)
            return

        # Admin: Rename document folder (cascades on documents)
        m_upd_folder = re.match(r"^/api/doc-folders/(\d+)$", path)
        if m_upd_folder:
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền đổi tên thư mục."}, status=403)
                return
            fid = int(m_upd_folder.group(1))
            data = self.read_json_body()
            new_name = (data.get("name") or "").strip()
            if not new_name:
                self.send_json({"error": "Tên thư mục không được để trống."}, status=400)
                return
            conn = get_db()
            existing = conn.execute("SELECT * FROM doc_folders WHERE id = ?", (fid,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy thư mục."}, status=404)
                return
            try:
                conn.execute("UPDATE doc_folders SET name = ? WHERE id = ?", (new_name, fid))
                if new_name != existing["name"]:
                    conn.execute("UPDATE documents SET category = ? WHERE category = ?", (new_name, existing["name"]))
                log_action(conn, user, "Đổi tên thư mục tài liệu", f"{existing['name']} -> {new_name}")
                conn.commit()
                folder = dict(conn.execute("SELECT * FROM doc_folders WHERE id = ?", (fid,)).fetchone())
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Thư mục '{new_name}' đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"folder": folder})
            return

        # Admin: Reorder Activities
        if path == "/api/activities/reorder":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền sắp xếp chuyên mục ảnh."}, status=403)
                return
            data = self.read_json_body()
            ids = [int(x) for x in (data.get("ids") or []) if str(x).isdigit()]
            conn = get_db()
            for idx, aid in enumerate(ids, start=1):
                conn.execute("UPDATE activities SET sort_order = ? WHERE id = ?", (idx, aid))
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        # Admin: Create Activity Category
        if path == "/api/activities":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền tạo chuyên mục ảnh mới."}, status=403)
                return
            data = self.read_json_body()
            name = (data.get("name") or "").strip()
            description = (data.get("description") or "").strip()
            display_mode = (data.get("display_mode") or "bento").strip().lower()
            if display_mode not in ("bento", "marquee"):
                display_mode = "bento"
            if not name:
                self.send_json({"error": "Vui lòng nhập tên chuyên mục hoạt động."}, status=400)
                return
            conn = get_db()
            max_order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) FROM activities").fetchone()[0]
            try:
                cur = conn.execute(
                    "INSERT INTO activities(name, description, sort_order, display_mode, created_at) VALUES (?, ?, ?, ?, ?)",
                    (name, description, max_order + 1, display_mode, now_iso()),
                )
                aid = cur.lastrowid
                log_action(conn, user, "Tạo chuyên mục ảnh mới", name)
                conn.commit()
                act = dict(conn.execute("SELECT * FROM activities WHERE id = ?", (aid,)).fetchone())
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Chuyên mục '{name}' đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"activity": act}, status=201)
            return

        # Admin: Edit Activity Category
        m_upd_act = re.match(r"^/api/activities/(\d+)$", path)
        if m_upd_act:
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền chỉnh sửa chuyên mục."}, status=403)
                return
            aid = int(m_upd_act.group(1))
            data = self.read_json_body()
            conn = get_db()
            existing = conn.execute("SELECT * FROM activities WHERE id = ?", (aid,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy chuyên mục."}, status=404)
                return
            new_name = (data.get("name") or existing["name"]).strip()
            description = (data.get("description") if "description" in data else existing["description"]).strip()
            raw_mode = data.get("display_mode")
            if raw_mode is not None:
                display_mode = str(raw_mode).strip().lower()
                if display_mode not in ("bento", "marquee"):
                    display_mode = "bento"
            else:
                display_mode = existing["display_mode"] if "display_mode" in existing.keys() else "bento"
            try:
                conn.execute(
                    "UPDATE activities SET name = ?, description = ?, display_mode = ? WHERE id = ?",
                    (new_name, description, display_mode, aid),
                )
                if new_name != existing["name"]:
                    conn.execute("UPDATE photos SET category = ? WHERE category = ?", (new_name, existing["name"]))
                log_action(conn, user, "Cập nhật hiển thị chuyên mục ảnh", f"{new_name} ({display_mode})")
                conn.commit()
                act = dict(conn.execute("SELECT * FROM activities WHERE id = ?", (aid,)).fetchone())
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Tên chuyên mục '{new_name}' đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"activity": act})
            return

        # Batch update / delete photos
        if path == "/api/photos/batch":
            user = self.get_current_user()
            if not user or user["role"] not in ("admin", "school"):
                self.send_json({"error": "Bạn không có quyền chỉnh sửa hình ảnh."}, status=403)
                return
            data = self.read_json_body()
            updates = data.get("updates") or []
            delete_ids = data.get("delete_ids") or []
            conn = get_db()
            for item in updates:
                pid = item.get("id")
                if not pid:
                    continue
                existing = conn.execute("SELECT * FROM photos WHERE id = ?", (pid,)).fetchone()
                if not existing:
                    continue
                if user["role"] != "admin" and existing["uploaded_by"] != user["id"]:
                    continue
                conn.execute(
                    """
                    UPDATE photos
                    SET title = ?, description = ?, event_date = ?, school_year = ?, school_name = ?, slot_key = ?
                    WHERE id = ?
                    """,
                    (
                        (item.get("title") or existing["title"]).strip(),
                        (item.get("description") if "description" in item else existing["description"]).strip(),
                        (item.get("event_date") or existing["event_date"]).strip(),
                        (item.get("school_year") or existing["school_year"]).strip(),
                        (item.get("school_name") if "school_name" in item else (existing["school_name"] or "")).strip(),
                        (item.get("slot_key") if "slot_key" in item else (existing["slot_key"] or "")).strip(),
                        pid,
                    ),
                )
            for pid in delete_ids:
                existing = conn.execute("SELECT * FROM photos WHERE id = ?", (pid,)).fetchone()
                if not existing:
                    continue
                if user["role"] != "admin" and existing["uploaded_by"] != user["id"]:
                    continue
                if existing["image_url"].startswith("/uploads/photos/"):
                    fpath = UPLOAD_PHOTOS_DIR / os.path.basename(urllib.parse.unquote(existing["image_url"][len("/uploads/photos/"):]))
                    if fpath.exists():
                        try:
                            fpath.unlink()
                        except Exception:
                            pass
                conn.execute("DELETE FROM photos WHERE id = ?", (pid,))
            log_action(conn, user, "Cập nhật hình ảnh Trang chủ", f"Sửa {len(updates)} ảnh, xóa {len(delete_ids)} ảnh")
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        # Upload activity / hero slot photos
        if path == "/api/photos":
            user = self.get_current_user()
            if not user or user["role"] not in ("admin", "school"):
                self.send_json({"error": "Chỉ Admin hoặc tài khoản Trường mới có quyền tải ảnh lên."}, status=403)
                return

            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            if length > 50 * 1024 * 1024:
                self.send_json({"error": "Tổng dung lượng ảnh tải lên vượt quá 50MB."}, status=400)
                return
            body = self.rfile.read(length)
            fields, files = parse_multipart(ct, body)

            photo_files = [f for f in (files.get("file") or []) if f.get("filename")]
            if not photo_files:
                self.send_json({"error": "Vui lòng chọn ít nhất một tệp hình ảnh."}, status=400)
                return

            cur_sy, _, _ = get_realtime_school_year_info()
            base_title = (fields.get("title") or "").strip()
            category = (fields.get("category") or "Sinh hoạt chuyên môn Thành phố").strip()
            slot_key = (fields.get("slot_key") or "").strip()
            school_year = (fields.get("school_year") or cur_sy).strip()
            school_name = (fields.get("school_name") or user.get("school_name") or user["full_name"]).strip()
            description = (fields.get("description") or "").strip()
            event_date = (fields.get("event_date") or datetime.now().strftime("%Y-%m-%d")).strip()

            conn = get_db()
            # If uploading directly into a specific Hero slot (hero-1..hero-4), replace previous photo in that slot
            if slot_key:
                old_slot_rows = conn.execute("SELECT id, image_url FROM photos WHERE slot_key = ?", (slot_key,)).fetchall()
                for orow in old_slot_rows:
                    if orow["image_url"].startswith("/uploads/photos/"):
                        fp = UPLOAD_PHOTOS_DIR / os.path.basename(urllib.parse.unquote(orow["image_url"][len("/uploads/photos/"):]))
                        if fp.exists():
                            try:
                                fp.unlink()
                            except Exception:
                                pass
                    conn.execute("DELETE FROM photos WHERE id = ?", (orow["id"],))

            created_photos = []
            for pf in photo_files:
                ext = Path(pf["filename"]).suffix.lower()
                if ext not in ALLOWED_PHOTO_EXT:
                    conn.close()
                    self.send_json({"error": f"Định dạng ảnh {ext} không hỗ trợ."}, status=400)
                    return
                opt_bytes, opt_name = optimize_uploaded_image(pf["data"], pf["filename"], kind="photo")
                safe_name = sanitize_filename(opt_name)
                with open(UPLOAD_PHOTOS_DIR / safe_name, "wb") as f:
                    f.write(opt_bytes)
                image_url = f"/uploads/photos/{urllib.parse.quote(safe_name)}"
                title = base_title if base_title else f"{category} – {Path(pf['filename']).stem}"

                cur = conn.execute(
                    """
                    INSERT INTO photos(title, category, slot_key, school_year, school_name, description, event_date, image_url, is_featured, uploaded_by, uploaded_by_name, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
                    """,
                    (title, category, slot_key, school_year, school_name, description, event_date, image_url, user["id"], user["full_name"], now_iso()),
                )
                created_photos.append(dict(conn.execute("SELECT * FROM photos WHERE id = ?", (cur.lastrowid,)).fetchone()))
                if slot_key:
                    break

            log_action(conn, user, "Tải lên ảnh hoạt động", f"[{slot_key or category} • {school_year}] {len(created_photos)} ảnh")
            conn.commit()
            conn.close()
            self.send_json({"photos": created_photos, "count": len(created_photos)}, status=201)
            return

        # Upload new document (Admin or School)
        if path == "/api/documents":
            user = self.get_current_user()
            if not user or user["role"] not in ("admin", "school"):
                self.send_json({"error": "Chỉ tài khoản Trường hoặc Admin mới có quyền đăng tải tài liệu."}, status=403)
                return

            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            if length > 35 * 1024 * 1024:
                self.send_json({"error": "Tổng dung lượng tệp vượt quá giới hạn 35MB."}, status=400)
                return
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8"))
                files = {}

            title = (fields.get("title") or "").strip()
            if not title:
                self.send_json({"error": "Vui lòng nhập tiêu đề tài liệu."}, status=400)
                return

            cur_sy, _, _ = get_realtime_school_year_info()
            category = (fields.get("category") or "Kế hoạch & Văn bản chỉ đạo").strip()
            school_year = (fields.get("school_year") or cur_sy).strip()
            doc_date = (fields.get("doc_date") or datetime.now().strftime("%Y-%m-%d")).strip()
            summary = (fields.get("summary") or "").strip()
            content = (fields.get("content") or "").strip()
            code_val = (fields.get("code") or "").strip()

            uploaded_items = list(files.get("files") or []) + list(files.get("file") or [])
            uploaded_saved = []
            for doc_file in uploaded_items:
                if not doc_file or not doc_file.get("filename"):
                    continue
                ext = Path(doc_file["filename"]).suffix.lower()
                if ext not in ALLOWED_DOC_EXT:
                    self.send_json({"error": f"Định dạng tệp {ext} không được hỗ trợ."}, status=400)
                    return
                safe_name = sanitize_filename(doc_file["filename"])
                with open(UPLOAD_DOCS_DIR / safe_name, "wb") as f:
                    f.write(doc_file["data"])
                uploaded_saved.append({
                    "name": doc_file["filename"],
                    "url": f"/uploads/docs/{urllib.parse.quote(safe_name)}",
                    "size": len(doc_file["data"]),
                })

            raw_order = fields.get("file_order")
            if raw_order is not None:
                try:
                    manifest = raw_order if isinstance(raw_order, list) else json.loads(raw_order or "[]")
                except Exception:
                    manifest = []
                saved_files = []
                for it in manifest:
                    if not isinstance(it, dict):
                        continue
                    kind = it.get("kind")
                    if kind == "new_file":
                        ui = int(it.get("upload_index", -1))
                        if 0 <= ui < len(uploaded_saved):
                            saved_files.append(uploaded_saved[ui])
                    elif kind in ("existing", "drive"):
                        url = (it.get("url") or "").strip()
                        if url:
                            saved_files.append({
                                "name": (it.get("name") or "Tài liệu đính kèm").strip(),
                                "url": url,
                                "size": int(it.get("size") or 0),
                            })
            else:
                saved_files = list(uploaded_saved)
                for dl_item in parse_drive_links_field(fields.get("drive_links") or ""):
                    saved_files.append(dl_item)

            file_name, file_url, file_size, clean_files = serialize_doc_files(saved_files)

            conn = get_db()
            school_id = user.get("school_id")
            school_name = user.get("school_name") or ("Quản trị viên" if user["role"] == "admin" else user["full_name"])
            if user["role"] == "admin" and fields.get("school_id"):
                try:
                    sid_pick = int(fields.get("school_id"))
                    sc_row = conn.execute("SELECT id, name FROM schools WHERE id = ?", (sid_pick,)).fetchone()
                    if sc_row:
                        school_id = sc_row["id"]
                        school_name = sc_row["name"]
                except Exception:
                    pass

            cur = conn.execute(
                """
                INSERT INTO documents(
                    code, title, category, school_year, doc_date, summary, content,
                    file_name, file_url, file_size, school_id, school_name,
                    uploaded_by, uploaded_by_name, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    code_val, title, category, school_year, doc_date, summary, content,
                    file_name, file_url, file_size, school_id, school_name,
                    user["id"], user["full_name"], now_iso(),
                ),
            )
            doc_id = cur.lastrowid
            log_action(conn, user, "Đăng tài liệu mới", f"[{category} • {school_year}] {title}")
            conn.commit()
            doc_row = dict(conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone())
            conn.close()
            doc_row["files"] = clean_files
            self.send_json({"document": doc_row}, status=201)
            return

        # Edit existing document (Admin edits ANY; School edits ONLY its own uploaded docs!)
        m_upd_doc = re.match(r"^/api/documents/(\d+)$", path)
        if m_upd_doc:
            user = self.get_current_user()
            if not user or user["role"] not in ("admin", "school"):
                self.send_json({"error": "Chỉ tài khoản Trường hoặc Admin mới có quyền chỉnh sửa tài liệu."}, status=403)
                return
            did = int(m_upd_doc.group(1))
            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8")) if body else {}
                files = {}

            conn = get_db()
            existing = conn.execute("SELECT * FROM documents WHERE id = ?", (did,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy tài liệu."}, status=404)
                return
            if user["role"] != "admin" and existing["uploaded_by"] != user["id"]:
                conn.close()
                self.send_json({"error": "Đơn vị trường chỉ được chỉnh sửa tài liệu do trường mình đăng tải."}, status=403)
                return

            cur_sy, _, _ = get_realtime_school_year_info()
            title = (fields.get("title") or existing["title"]).strip()
            category = (fields.get("category") or existing["category"]).strip()
            school_year = (fields.get("school_year") or existing["school_year"] or cur_sy).strip()
            doc_date = (fields.get("doc_date") or existing["doc_date"]).strip()
            summary = (fields.get("summary") if "summary" in fields else existing["summary"]).strip()
            content = (fields.get("content") if "content" in fields else existing["content"]).strip()
            code_val = (fields.get("code") if "code" in fields else (existing["code"] or "")).strip()

            old_files = parse_doc_files(dict(existing))
            uploaded_items = list(files.get("files") or []) + list(files.get("file") or [])
            uploaded_saved = []
            for doc_file in uploaded_items:
                if not doc_file or not doc_file.get("filename"):
                    continue
                ext = Path(doc_file["filename"]).suffix.lower()
                if ext not in ALLOWED_DOC_EXT:
                    conn.close()
                    self.send_json({"error": f"Định dạng tệp {ext} không được hỗ trợ."}, status=400)
                    return
                safe_name = sanitize_filename(doc_file["filename"])
                with open(UPLOAD_DOCS_DIR / safe_name, "wb") as f:
                    f.write(doc_file["data"])
                uploaded_saved.append({
                    "name": doc_file["filename"],
                    "url": f"/uploads/docs/{urllib.parse.quote(safe_name)}",
                    "size": len(doc_file["data"]),
                })

            raw_order = fields.get("file_order")
            if raw_order is not None:
                try:
                    manifest = raw_order if isinstance(raw_order, list) else json.loads(raw_order or "[]")
                except Exception:
                    manifest = []
                kept_files = []
                for it in manifest:
                    if not isinstance(it, dict):
                        continue
                    kind = it.get("kind")
                    if kind == "new_file":
                        ui = int(it.get("upload_index", -1))
                        if 0 <= ui < len(uploaded_saved):
                            kept_files.append(uploaded_saved[ui])
                    elif kind in ("existing", "drive"):
                        url = (it.get("url") or "").strip()
                        if url:
                            kept_files.append({
                                "name": (it.get("name") or "Tài liệu đính kèm").strip(),
                                "url": url,
                                "size": int(it.get("size") or 0),
                            })
            else:
                if "existing_files" in fields:
                    try:
                        ef = fields.get("existing_files")
                        kept_files = ef if isinstance(ef, list) else json.loads(ef or "[]")
                        if not isinstance(kept_files, list):
                            kept_files = []
                    except Exception:
                        kept_files = list(old_files)
                elif "files" in fields and isinstance(fields.get("files"), list):
                    kept_files = list(fields.get("files"))
                else:
                    kept_files = list(old_files)
                kept_files.extend(uploaded_saved)
                for dl_item in parse_drive_links_field(fields.get("drive_links") or ""):
                    kept_files.append(dl_item)

            file_name, file_url, file_size, clean_files = serialize_doc_files(kept_files)
            keep_urls = {f["url"] for f in clean_files}
            for of in old_files:
                if of["url"] not in keep_urls and of["url"].startswith("/uploads/docs/"):
                    old = UPLOAD_DOCS_DIR / os.path.basename(urllib.parse.unquote(of["url"][len("/uploads/docs/"):]))
                    if old.exists():
                        try:
                            old.unlink()
                        except Exception:
                            pass

            new_school_id = existing["school_id"]
            new_school_name = existing["school_name"]
            new_uploaded_by_name = existing["uploaded_by_name"]
            if user["role"] == "admin" and "school_id" in fields:
                raw_sid = (fields.get("school_id") or "").strip()
                if not raw_sid:
                    new_school_id = None
                    new_school_name = "Quản trị viên"
                    new_uploaded_by_name = user["full_name"]
                else:
                    try:
                        sc_row = conn.execute("SELECT id, name FROM schools WHERE id = ?", (int(raw_sid),)).fetchone()
                        if sc_row:
                            new_school_id = sc_row["id"]
                            new_school_name = sc_row["name"]
                            new_uploaded_by_name = sc_row["name"]
                    except Exception:
                        pass

            conn.execute(
                """
                UPDATE documents
                SET code = ?, title = ?, category = ?, school_year = ?, doc_date = ?,
                    summary = ?, content = ?, file_name = ?, file_url = ?, file_size = ?,
                    school_id = ?, school_name = ?, uploaded_by_name = ?
                WHERE id = ?
                """,
                (
                    code_val, title, category, school_year, doc_date, summary, content,
                    file_name, file_url, file_size,
                    new_school_id, new_school_name, new_uploaded_by_name, did,
                ),
            )
            log_action(conn, user, "Chỉnh sửa tài liệu", f"[{category} • {school_year}] {title}")
            conn.commit()
            doc_row = dict(conn.execute("SELECT * FROM documents WHERE id = ?", (did,)).fetchone())
            conn.close()
            doc_row["files"] = clean_files
            self.send_json({"document": doc_row})
            return

        # Admin: Add new School + auto-create linked school account (pwd: 12345)
        if path == "/api/schools":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền thêm đơn vị trường."}, status=403)
                return

            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8")) if body else {}
                files = {}

            name = (fields.get("name") or "").strip()
            code = (fields.get("code") or "").strip().upper()
            cluster = (fields.get("cluster") or "Cụm 1").strip()
            if cluster not in ("Cụm 1", "Cụm 2"):
                cluster = "Cụm 1"
            district = (fields.get("district") or "").strip()
            address = (fields.get("address") or "").strip()
            contact_name = (fields.get("contact_name") or "Tổ Ngữ Văn").strip()
            email = (fields.get("email") or "").strip()
            bio = (fields.get("bio") or "").strip()
            if not name:
                self.send_json({"error": "Vui lòng nhập tên trường."}, status=400)
                return
            if not code:
                words = re.findall(r"[A-Za-z0-9]+", strip_accents(name))
                code = "THPT-" + "".join(w[0].upper() for w in words[-3:]) + "-" + secrets.token_hex(2).upper()

            avatar_url = ""
            avatar_file = first_file(files, "avatar")
            if avatar_file:
                ext = Path(avatar_file["filename"]).suffix.lower()
                if ext not in ALLOWED_PHOTO_EXT:
                    self.send_json({"error": "Logo trường chỉ hỗ trợ JPG, PNG, WEBP, GIF."}, status=400)
                    return
                opt_bytes, opt_name = optimize_uploaded_image(avatar_file["data"], avatar_file["filename"], kind="avatar")
                safe_name = sanitize_filename(opt_name)
                with open(UPLOAD_AVATARS_DIR / safe_name, "wb") as f:
                    f.write(opt_bytes)
                avatar_url = f"/uploads/avatars/{urllib.parse.quote(safe_name)}"

            short_name = re.sub(r"^Trường\s+", "", name, flags=re.IGNORECASE).strip() or name
            colors = ["#1e5bd8", "#0284c7", "#0369a1", "#0f766e", "#1d4ed8", "#1e3a8a"]
            color = fields.get("avatar_color") or colors[len(name) % len(colors)]

            conn = get_db()
            max_order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) FROM schools").fetchone()[0]
            try:
                cur = conn.execute(
                    """
                    INSERT INTO schools(code, name, short_name, cluster, district, address, contact_name, email, bio, avatar_url, avatar_color, sort_order, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (code, name, short_name, cluster, district, address, contact_name, email, bio, avatar_url, color, max_order + 1, now_iso()),
                )
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Mã trường '{code}' đã tồn tại."}, status=409)
                return

            sid = cur.lastrowid
            existing_usernames = {r["username"].lower() for r in conn.execute("SELECT username FROM users").fetchall()}
            custom_uname = re.sub(r"[^a-z0-9._-]", "", (fields.get("username") or "").strip().lower())
            uname = custom_uname if (custom_uname and custom_uname not in existing_usernames) else make_school_username(name, existing_usernames)
            init_pwd = (fields.get("password") or "12345").strip() or "12345"

            conn.execute(
                """
                INSERT INTO users(username, password_hash, full_name, role, title, email, school_id, active, created_at)
                VALUES (?, ?, ?, 'school', ?, ?, ?, 1, ?)
                """,
                (uname, hash_password(init_pwd), name, "Trường THPT", email, sid, now_iso()),
            )
            log_action(conn, user, "Thêm đơn vị trường & tài khoản", f"{name} -> TK: {uname} / {init_pwd}")
            conn.commit()
            row = dict(conn.execute("SELECT * FROM schools WHERE id = ?", (sid,)).fetchone())
            row["account_username"] = uname
            conn.close()
            self.send_json(
                {"school": row, "created_account": {"username": uname, "password": init_pwd}},
                status=201,
            )
            return

        # Update school info (Admin or owning school)
        m_upd_school = re.match(r"^/api/schools/(\d+)$", path)
        if m_upd_school:
            user = self.get_current_user()
            sid = int(m_upd_school.group(1))
            if not user or (user["role"] != "admin" and user.get("school_id") != sid):
                self.send_json({"error": "Bạn không có quyền cập nhật thông tin trường này."}, status=403)
                return
            ct = self.headers.get("Content-Type", "")
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            if "multipart/form-data" in ct:
                fields, files = parse_multipart(ct, body)
            else:
                fields = json.loads(body.decode("utf-8")) if body else {}
                files = {}

            conn = get_db()
            existing = conn.execute("SELECT * FROM schools WHERE id = ?", (sid,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy đơn vị trường."}, status=404)
                return

            name = (fields.get("name") or existing["name"]).strip()
            code = (fields.get("code") or existing["code"]).strip().upper()
            cluster = (fields.get("cluster") if "cluster" in fields else existing["cluster"]).strip()
            if cluster not in ("Cụm 1", "Cụm 2"):
                cluster = existing["cluster"] or "Cụm 1"
            district = (fields.get("district") if "district" in fields else existing["district"]).strip()
            address = (fields.get("address") if "address" in fields else existing["address"]).strip()
            contact_name = (fields.get("contact_name") if "contact_name" in fields else existing["contact_name"]).strip()
            email = (fields.get("email") if "email" in fields else existing["email"]).strip()
            bio = (fields.get("bio") if "bio" in fields else existing["bio"]).strip()
            short_name = re.sub(r"^Trường\s+", "", name, flags=re.IGNORECASE).strip() or name

            avatar_url = existing["avatar_url"] or ""
            clear_avatar = str(fields.get("clear_avatar") or "").strip().lower() in ("1", "true", "yes")
            avatar_file = first_file(files, "avatar")
            if clear_avatar and not avatar_file:
                safe_unlink_old_avatar(conn, avatar_url, exclude_school_id=sid)
                avatar_url = ""
            elif avatar_file:
                ext = Path(avatar_file["filename"]).suffix.lower()
                if ext not in ALLOWED_PHOTO_EXT:
                    conn.close()
                    self.send_json({"error": "Logo trường chỉ hỗ trợ JPG, PNG, WEBP, GIF."}, status=400)
                    return
                opt_bytes, opt_name = optimize_uploaded_image(avatar_file["data"], avatar_file["filename"], kind="avatar")
                safe_name = sanitize_filename(opt_name)
                with open(UPLOAD_AVATARS_DIR / safe_name, "wb") as f:
                    f.write(opt_bytes)
                safe_unlink_old_avatar(conn, avatar_url, exclude_school_id=sid)
                avatar_url = f"/uploads/avatars/{urllib.parse.quote(safe_name)}"

            try:
                conn.execute(
                    """
                    UPDATE schools
                    SET code = ?, name = ?, short_name = ?, cluster = ?, district = ?, address = ?, contact_name = ?, email = ?, bio = ?, avatar_url = ?
                    WHERE id = ?
                    """,
                    (code, name, short_name, cluster, district, address, contact_name, email, bio, avatar_url, sid),
                )
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Mã trường '{code}' đã tồn tại."}, status=409)
                return

            conn.execute("UPDATE users SET full_name = ?, title = 'Trường THPT', email = ? WHERE school_id = ?", (name, email, sid))
            conn.execute("UPDATE documents SET school_name = ?, uploaded_by_name = ? WHERE school_id = ?", (name, name, sid))
            log_action(conn, user, "Cập nhật thông tin trường", name)
            conn.commit()
            row = dict(conn.execute("SELECT * FROM schools WHERE id = ?", (sid,)).fetchone())
            conn.close()
            self.send_json({"school": row})
            return

        # Admin: create user
        if path == "/api/admin/users":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền tạo tài khoản."}, status=403)
                return
            data = self.read_json_body()
            username = re.sub(r"[^a-z0-9._-]", "", (data.get("username") or "").strip().lower())
            password = data.get("password") or "12345"
            full_name = (data.get("full_name") or "").strip()
            role = data.get("role") or "guest"
            if not username or len(password) < 4 or not full_name or role not in ("admin", "school", "guest"):
                self.send_json({"error": "Thông tin tài khoản chưa hợp lệ (mật khẩu tối thiểu 4 ký tự)."}, status=400)
                return
            conn = get_db()
            try:
                cur = conn.execute(
                    """
                    INSERT INTO users(username, password_hash, full_name, role, title, email, school_id, active, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, NULL, 1, ?)
                    """,
                    (
                        username,
                        hash_password(password),
                        full_name,
                        role,
                        (data.get("title") or "").strip(),
                        (data.get("email") or "").strip(),
                        now_iso(),
                    ),
                )
                uid = cur.lastrowid
                log_action(conn, user, "Tạo tài khoản mới", f"{username} ({role})")
                conn.commit()
                new_u = dict(
                    conn.execute(
                        "SELECT id, username, full_name, role, title, email, school_id, active, created_at FROM users WHERE id = ?",
                        (uid,),
                    ).fetchone()
                )
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": "Tên đăng nhập đã tồn tại."}, status=409)
                return
            conn.close()
            self.send_json({"user": new_u}, status=201)
            return

        # Admin: edit existing user (including username & password reset)
        m_upd_user = re.match(r"^/api/admin/users/(\d+)$", path)
        if m_upd_user:
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền chỉnh sửa tài khoản."}, status=403)
                return
            uid = int(m_upd_user.group(1))
            data = self.read_json_body()
            conn = get_db()
            existing = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
            if not existing:
                conn.close()
                self.send_json({"error": "Không tìm thấy tài khoản."}, status=404)
                return

            new_username = re.sub(r"[^a-z0-9._-]", "", (data.get("username") or existing["username"]).strip().lower())
            if not new_username:
                conn.close()
                self.send_json({"error": "Tên đăng nhập chỉ gồm chữ thường không dấu và số."}, status=400)
                return
            full_name = (data.get("full_name") or existing["full_name"]).strip()
            title = (data.get("title") if "title" in data else existing["title"]).strip()
            new_password = (data.get("password") or "").strip()

            try:
                if new_password:
                    if len(new_password) < 4:
                        conn.close()
                        self.send_json({"error": "Mật khẩu mới tối thiểu 4 ký tự."}, status=400)
                        return
                    conn.execute(
                        "UPDATE users SET username = ?, full_name = ?, title = ?, password_hash = ? WHERE id = ?",
                        (new_username, full_name, title, hash_password(new_password), uid),
                    )
                else:
                    conn.execute(
                        "UPDATE users SET username = ?, full_name = ?, title = ? WHERE id = ?",
                        (new_username, full_name, title, uid),
                    )
                log_action(conn, user, "Cập nhật tài khoản", f"{existing['username']} -> {new_username}")
                conn.commit()
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json({"error": f"Tên đăng nhập '{new_username}' đã tồn tại."}, status=409)
                return

            updated = dict(
                conn.execute(
                    "SELECT id, username, full_name, role, title, email, school_id, active, created_at FROM users WHERE id = ?",
                    (uid,),
                ).fetchone()
            )
            conn.close()
            self.send_json({"user": updated})
            return

        # Admin: update settings
        if path == "/api/admin/settings":
            user = self.get_current_user()
            if not user or user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền cập nhật cấu hình."}, status=403)
                return
            data = self.read_json_body()
            allowed_keys = {
                "site_name", "city_label", "organizer_name", "slogan", "address", "phone", "email",
                "intro", "hero_desc", "about_title", "about_quote", "home_activities_config",
            }
            conn = get_db()
            for k, v in data.items():
                if k in allowed_keys and isinstance(v, str):
                    conn.execute(
                        "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                        (k, v.strip()),
                    )
            log_action(conn, user, "Cập nhật cấu hình hệ thống", "Cập nhật nội dung Trang chủ / Chân trang")
            conn.commit()
            settings = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings").fetchall()}
            cur_sy, _, _ = get_realtime_school_year_info()
            settings["school_year"] = cur_sy
            conn.close()
            self.send_json({"settings": settings})
            return

        self.send_json({"error": "Endpoint không tồn tại."}, status=404)

    # -------------------- DELETE --------------------
    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        user = self.get_current_user()
        if not user:
            self.send_json({"error": "Vui lòng đăng nhập."}, status=401)
            return

        m_folder = re.match(r"^/api/doc-folders/(\d+)$", path)
        if m_folder:
            if user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xóa thư mục."}, status=403)
                return
            fid = int(m_folder.group(1))
            conn = get_db()
            row = conn.execute("SELECT name FROM doc_folders WHERE id = ?", (fid,)).fetchone()
            if row:
                cnt = conn.execute("SELECT COUNT(*) FROM documents WHERE category = ?", (row["name"],)).fetchone()[0]
                if cnt > 0:
                    conn.close()
                    self.send_json({"error": f"Thư mục '{row['name']}' đang chứa {cnt} tài liệu. Hãy chuyển hoặc xóa tài liệu trước."}, status=400)
                    return
                conn.execute("DELETE FROM doc_folders WHERE id = ?", (fid,))
                log_action(conn, user, "Xóa thư mục tài liệu", row["name"])
                conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        m_act = re.match(r"^/api/activities/(\d+)$", path)
        if m_act:
            if user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xóa chuyên mục."}, status=403)
                return
            aid = int(m_act.group(1))
            conn = get_db()
            row = conn.execute("SELECT name FROM activities WHERE id = ?", (aid,)).fetchone()
            if row:
                conn.execute("DELETE FROM activities WHERE id = ?", (aid,))
                log_action(conn, user, "Xóa chuyên mục hình ảnh", row["name"])
                conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        m_photo = re.match(r"^/api/photos/(\d+)$", path)
        if m_photo:
            pid = int(m_photo.group(1))
            conn = get_db()
            row = conn.execute("SELECT * FROM photos WHERE id = ?", (pid,)).fetchone()
            if not row:
                conn.close()
                self.send_json({"error": "Không tìm thấy ảnh."}, status=404)
                return
            if user["role"] != "admin" and row["uploaded_by"] != user["id"]:
                conn.close()
                self.send_json({"error": "Bạn không có quyền xóa ảnh này."}, status=403)
                return
            if row["image_url"].startswith("/uploads/photos/"):
                fp = UPLOAD_PHOTOS_DIR / os.path.basename(urllib.parse.unquote(row["image_url"][len("/uploads/photos/"):]))
                if fp.exists():
                    try:
                        fp.unlink()
                    except Exception:
                        pass
            conn.execute("DELETE FROM photos WHERE id = ?", (pid,))
            log_action(conn, user, "Xóa hình ảnh", row["title"])
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        m_doc = re.match(r"^/api/documents/(\d+)$", path)
        if m_doc:
            did = int(m_doc.group(1))
            conn = get_db()
            row = conn.execute("SELECT * FROM documents WHERE id = ?", (did,)).fetchone()
            if not row:
                conn.close()
                self.send_json({"error": "Không tìm thấy tài liệu."}, status=404)
                return
            if user["role"] != "admin" and row["uploaded_by"] != user["id"]:
                conn.close()
                self.send_json({"error": "Đơn vị trường chỉ có quyền xóa tài liệu do trường mình đăng tải."}, status=403)
                return
            for f in parse_doc_files(dict(row)):
                if f["url"].startswith("/uploads/docs/"):
                    fpath = UPLOAD_DOCS_DIR / os.path.basename(urllib.parse.unquote(f["url"][len("/uploads/docs/"):]))
                    if fpath.exists():
                        try:
                            fpath.unlink()
                        except Exception:
                            pass
            conn.execute("DELETE FROM documents WHERE id = ?", (did,))
            log_action(conn, user, "Xóa tài liệu", row["title"])
            conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        m_school = re.match(r"^/api/schools/(\d+)$", path)
        if m_school:
            if user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xóa đơn vị trường."}, status=403)
                return
            sid = int(m_school.group(1))
            conn = get_db()
            row = conn.execute("SELECT name, avatar_url FROM schools WHERE id = ?", (sid,)).fetchone()
            if row:
                if row["avatar_url"] and row["avatar_url"].startswith("/uploads/avatars/"):
                    fpath = UPLOAD_AVATARS_DIR / os.path.basename(urllib.parse.unquote(row["avatar_url"][len("/uploads/avatars/"):]))
                    if fpath.exists():
                        try:
                            fpath.unlink()
                        except Exception:
                            pass
                conn.execute("DELETE FROM users WHERE school_id = ?", (sid,))
                conn.execute("DELETE FROM schools WHERE id = ?", (sid,))
                log_action(conn, user, "Xóa đơn vị trường", row["name"])
                conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        m_user = re.match(r"^/api/admin/users/(\d+)$", path)
        if m_user:
            if user["role"] != "admin":
                self.send_json({"error": "Chỉ Admin mới có quyền xóa tài khoản."}, status=403)
                return
            uid = int(m_user.group(1))
            if uid == user["id"]:
                self.send_json({"error": "Không thể xóa tài khoản đang đăng nhập."}, status=400)
                return
            conn = get_db()
            row = conn.execute("SELECT username FROM users WHERE id = ?", (uid,)).fetchone()
            if row:
                conn.execute("DELETE FROM users WHERE id = ?", (uid,))
                log_action(conn, user, "Xóa tài khoản", row["username"])
                conn.commit()
            conn.close()
            self.send_json({"ok": True})
            return

        self.send_json({"error": "Endpoint không tồn tại."}, status=404)


def run_server(host="127.0.0.1", port=8010):
    init_db()
    server = ThreadingHTTPServer((host, port), AppHandler)
    print("===========================================================")
    print("  KHO HOC LIEU SO MON NGU VAN - THANH PHO DA NANG")
    print(f"  Dang chay tai: http://{host}:{port}")
    print("  Nhan Ctrl+C de dung server.")
    print("===========================================================")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nDa dung server.")
        server.server_close()


if __name__ == "__main__":
    port_arg = int(os.environ.get("PORT", "8010"))
    if len(sys.argv) > 1 and sys.argv[1].isdigit():
        port_arg = int(sys.argv[1])
    run_server(port=port_arg)
