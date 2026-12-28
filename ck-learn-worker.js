// Cyber Kalari Learn — backend Worker "ck-learn" (login, courses, payments, AI, final quiz + certificates)
// Bindings: DB (D1 ck-learn-db), FILES (R2 ck-learn-files, used from Step 2)
// Secrets/vars: RESEND_API_KEY (secret), ADMIN_EMAIL (plain variable), optional MAIL_FROM, EXTRA_ORIGINS
const VERSION = "learn-4.50";
const SCHEMA_VERSION = "26";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     email TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL DEFAULT '',
     role TEXT NOT NULL DEFAULT 'student',
     status TEXT NOT NULL DEFAULT 'active',
     created_at INTEGER NOT NULL,
     last_login INTEGER)`,
  `CREATE INDEX IF NOT EXISTS users_role ON users(role)`,
  `CREATE TABLE IF NOT EXISTS login_codes (
     email TEXT PRIMARY KEY,
     code_hash TEXT NOT NULL,
     expires INTEGER NOT NULL,
     tries INTEGER NOT NULL DEFAULT 0,
     sent_count INTEGER NOT NULL DEFAULT 0,
     window_start INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY,
     user_id INTEGER NOT NULL,
     created_at INTEGER NOT NULL,
     expires INTEGER NOT NULL,
     ua TEXT)`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS audit (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     ts INTEGER NOT NULL,
     user_id INTEGER,
     action TEXT NOT NULL,
     target TEXT,
     detail TEXT,
     ip TEXT)`,
  `CREATE INDEX IF NOT EXISTS audit_ts ON audit(ts)`,
  `CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, start INTEGER NOT NULL)`,
  // ---- Step 2: courses ----
  `CREATE TABLE IF NOT EXISTS courses (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     slug TEXT NOT NULL UNIQUE,
     title TEXT NOT NULL, title_ml TEXT NOT NULL DEFAULT '',
     summary TEXT NOT NULL DEFAULT '', summary_ml TEXT NOT NULL DEFAULT '',
     access TEXT NOT NULL DEFAULT 'paid',
     price INTEGER NOT NULL DEFAULT 0,
     status TEXT NOT NULL DEFAULT 'draft',
     sort INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS modules (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     course_id INTEGER NOT NULL,
     title TEXT NOT NULL, title_ml TEXT NOT NULL DEFAULT '',
     sort INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS modules_course ON modules(course_id, sort)`,
  `CREATE TABLE IF NOT EXISTS lessons (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     module_id INTEGER NOT NULL, course_id INTEGER NOT NULL,
     title TEXT NOT NULL, title_ml TEXT NOT NULL DEFAULT '',
     body TEXT NOT NULL DEFAULT '', body_ml TEXT NOT NULL DEFAULT '',
     video_kind TEXT NOT NULL DEFAULT 'none', video_ref TEXT NOT NULL DEFAULT '',
     pdf_key TEXT NOT NULL DEFAULT '', pdf_name TEXT NOT NULL DEFAULT '',
     lab_key TEXT NOT NULL DEFAULT '', lab_name TEXT NOT NULL DEFAULT '',
     minutes INTEGER NOT NULL DEFAULT 0,
     preview INTEGER NOT NULL DEFAULT 0,
     status TEXT NOT NULL DEFAULT 'draft',
     sort INTEGER NOT NULL DEFAULT 0,
     updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS lessons_module ON lessons(module_id, sort)`,
  `CREATE INDEX IF NOT EXISTS lessons_course ON lessons(course_id)`,
  `CREATE TABLE IF NOT EXISTS enrollments (
     user_id INTEGER NOT NULL, course_id INTEGER NOT NULL,
     source TEXT NOT NULL, created_at INTEGER NOT NULL, expires INTEGER,
     PRIMARY KEY (user_id, course_id))`,
  `CREATE INDEX IF NOT EXISTS enroll_course ON enrollments(course_id)`,
  `CREATE TABLE IF NOT EXISTS progress (
     user_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL, course_id INTEGER NOT NULL, done_at INTEGER NOT NULL,
     PRIMARY KEY (user_id, lesson_id))`,
  `CREATE INDEX IF NOT EXISTS progress_uc ON progress(user_id, course_id)`,
  `CREATE TABLE IF NOT EXISTS notes (
     user_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL, course_id INTEGER NOT NULL,
     text TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, lesson_id))`,
  `CREATE INDEX IF NOT EXISTS notes_uc ON notes(user_id, course_id)`,
  `CREATE TABLE IF NOT EXISTS ai_usage (
     user_id INTEGER NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day))`,
  `CREATE TABLE IF NOT EXISTS orders (
     id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, course_id INTEGER NOT NULL, email TEXT NOT NULL,
     amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'created', payment_id TEXT,
     created_at INTEGER NOT NULL, paid_at INTEGER, via TEXT)`,
  `CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id, course_id)`,
  `CREATE INDEX IF NOT EXISTS orders_time ON orders(created_at)`,
  `CREATE TABLE IF NOT EXISTS kicked (token_hash TEXT PRIMARY KEY, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS downloads (
     id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL,
     slot TEXT NOT NULL, day TEXT NOT NULL, ts INTEGER NOT NULL, ip TEXT)`,
  `CREATE INDEX IF NOT EXISTS downloads_ud ON downloads(user_id, day)`,
  `CREATE INDEX IF NOT EXISTS downloads_ts ON downloads(ts)`,
  `CREATE TABLE IF NOT EXISTS files (
     key TEXT PRIMARY KEY, size INTEGER NOT NULL, type TEXT NOT NULL, name TEXT NOT NULL,
     lesson_id INTEGER, uploaded_at INTEGER NOT NULL, uploaded_by INTEGER)`,
];

const MIGRATIONS = [
  "ALTER TABLE users ADD COLUMN ai_limit INTEGER",            // NULL = role default, 0 = no AI, n = per day
  "ALTER TABLE lessons ADD COLUMN revision TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE lessons ADD COLUMN revision_ml TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE lessons ADD COLUMN pdf_ml_key TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE lessons ADD COLUMN pdf_ml_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE files ADD COLUMN marks TEXT",
  "ALTER TABLE files ADD COLUMN wm_places INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE courses ADD COLUMN included TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE courses ADD COLUMN included_ml TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE courses ADD COLUMN refund_note TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE courses ADD COLUMN refund_note_ml TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE courses ADD COLUMN access_days INTEGER NOT NULL DEFAULT 365", // 0 = no end date
  `CREATE TABLE IF NOT EXISTS invoices (no TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, order_id TEXT UNIQUE NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS inv_seq (k TEXT PRIMARY KEY, n INTEGER NOT NULL)`,
  // launch / limited offer: a lower price until a real end date (0 = no offer)
  "ALTER TABLE courses ADD COLUMN offer_price INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE courses ADD COLUMN offer_until INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE courses ADD COLUMN offer_label TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE courses ADD COLUMN offer_label_ml TEXT NOT NULL DEFAULT ''",
  // final quiz + completion certificate (learn-4.16)
  "ALTER TABLE courses ADD COLUMN cert_cfg TEXT NOT NULL DEFAULT ''",
  `CREATE TABLE IF NOT EXISTS quiz_q (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL, q TEXT NOT NULL, q_ml TEXT NOT NULL DEFAULT '',
     opts TEXT NOT NULL, answer INTEGER NOT NULL, expl TEXT NOT NULL DEFAULT '', expl_ml TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
     sort INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS quiz_q_course ON quiz_q(course_id, active)`,
  `CREATE TABLE IF NOT EXISTS quiz_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, course_id INTEGER NOT NULL, day TEXT NOT NULL,
     started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, timed INTEGER NOT NULL DEFAULT 0, items TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '[]',
     score INTEGER, total INTEGER, pct INTEGER, passed INTEGER NOT NULL DEFAULT 0, submitted_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS quiz_att_uc ON quiz_attempts(user_id, course_id, day)`,
  `CREATE TABLE IF NOT EXISTS certificates (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, course_id INTEGER NOT NULL, name TEXT NOT NULL,
     course_title TEXT NOT NULL, issued_at INTEGER NOT NULL, score INTEGER, status TEXT NOT NULL DEFAULT 'valid', revoked_note TEXT NOT NULL DEFAULT '',
     UNIQUE(user_id, course_id))`,
  `CREATE INDEX IF NOT EXISTS certs_course ON certificates(course_id, issued_at)`,
  // "Skills covered" (page 2 of the certificate + verify page), learn-4.18
  "ALTER TABLE courses ADD COLUMN cert_skills TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE certificates ADD COLUMN skills TEXT NOT NULL DEFAULT ''",
  // how many times the student left the quiz page (learn-4.21)
  "ALTER TABLE quiz_attempts ADD COLUMN leaves INTEGER NOT NULL DEFAULT 0",
  // course language line, e.g. "Videos in Malayalam · notes in English and Malayalam" (learn-4.24)
  "ALTER TABLE courses ADD COLUMN lang_note TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE courses ADD COLUMN lang_note_ml TEXT NOT NULL DEFAULT ''",
  // check-in email a few days after joining a course: one per student per course, ever (learn-4.25)
  "CREATE TABLE IF NOT EXISTS checkins (user_id INTEGER NOT NULL, course_id INTEGER NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY (user_id, course_id))",
  // free lesson without login: anonymous counts only (a random id from the browser, no name/email/IP) (learn-4.30)
  "CREATE TABLE IF NOT EXISTS free_events (day TEXT NOT NULL, lesson_id INTEGER NOT NULL, ev TEXT NOT NULL, vid TEXT NOT NULL, PRIMARY KEY (day, lesson_id, ev, vid))",
  // follow-up email to students who signed up but didn't buy: one per student per course, ever (learn-4.31)
  "CREATE TABLE IF NOT EXISTS nudges (user_id INTEGER NOT NULL, course_id INTEGER NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY (user_id, course_id))",
  "ALTER TABLE orders ADD COLUMN test INTEGER NOT NULL DEFAULT 0", // admin marked it as a test order: kept for GST records, left out of sales counts
  // the live database already had an older, different "checkins" table (no user_id), so check-in records get their own table. The old table is left as it is
  "CREATE TABLE IF NOT EXISTS course_checkins (user_id INTEGER NOT NULL, course_id INTEGER NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY (user_id, course_id))",
  // browser lab (simulator) for a lesson: JSON made by the admin, sent only to people who may open that lesson (learn-4.39)
  "ALTER TABLE lessons ADD COLUMN sim TEXT NOT NULL DEFAULT ''",
  // ---- live batches (learn-4.48): only new tables and new columns, nothing existing is changed ----
  `CREATE TABLE IF NOT EXISTS batches (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, name_ml TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '', about_ml TEXT NOT NULL DEFAULT '',
     course_id INTEGER NOT NULL, start_day TEXT NOT NULL, end_day TEXT NOT NULL, days TEXT NOT NULL DEFAULT '', time_local TEXT NOT NULL DEFAULT '', minutes INTEGER NOT NULL DEFAULT 90, tz TEXT NOT NULL DEFAULT 'Asia/Kolkata',
     seats INTEGER NOT NULL DEFAULT 15, show_seats INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', refund_text TEXT NOT NULL DEFAULT '', refund_text_ml TEXT NOT NULL DEFAULT '',
     access_days INTEGER NOT NULL DEFAULT 90, join_url TEXT NOT NULL DEFAULT '', join_before INTEGER NOT NULL DEFAULT 15, sum_pdf INTEGER NOT NULL DEFAULT 1, mail_remind INTEGER NOT NULL DEFAULT 1, mail_new INTEGER NOT NULL DEFAULT 1,
     unlock_on INTEGER NOT NULL DEFAULT 0, unlock_course INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS batch_students (batch_id INTEGER NOT NULL, user_id INTEGER NOT NULL, joined_at INTEGER NOT NULL, source TEXT NOT NULL DEFAULT '', order_id TEXT, phone TEXT NOT NULL DEFAULT '', removed_at INTEGER,
     rec_consent INTEGER NOT NULL DEFAULT 0, rec_consent_at INTEGER, rec_consent_note TEXT NOT NULL DEFAULT '', PRIMARY KEY (batch_id, user_id))`,
  "CREATE INDEX IF NOT EXISTS batch_students_user ON batch_students(user_id)",
  "CREATE TABLE IF NOT EXISTS batch_holds (batch_id INTEGER NOT NULL, user_id INTEGER NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (batch_id, user_id))",
  `CREATE TABLE IF NOT EXISTS batch_classes (id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL, no INTEGER NOT NULL DEFAULT 1, kind TEXT NOT NULL DEFAULT 'class', title TEXT NOT NULL, title_ml TEXT NOT NULL DEFAULT '',
     starts_at INTEGER NOT NULL, minutes INTEGER NOT NULL DEFAULT 90, status TEXT NOT NULL DEFAULT 'planned', join_url TEXT NOT NULL DEFAULT '',
     sum_en TEXT NOT NULL DEFAULT '', sum_ml TEXT NOT NULL DEFAULT '', sum_vis TEXT NOT NULL DEFAULT 'hidden', sum_from INTEGER NOT NULL DEFAULT 0,
     lab_en TEXT NOT NULL DEFAULT '', lab_ml TEXT NOT NULL DEFAULT '', lab_vis TEXT NOT NULL DEFAULT 'hidden', lab_from INTEGER NOT NULL DEFAULT 0,
     check_en TEXT NOT NULL DEFAULT '', check_ml TEXT NOT NULL DEFAULT '', check_vis TEXT NOT NULL DEFAULT 'hidden', check_from INTEGER NOT NULL DEFAULT 0,
     files_vis TEXT NOT NULL DEFAULT 'hidden', files_from INTEGER NOT NULL DEFAULT 0, reminder_sent INTEGER NOT NULL DEFAULT 0, mat_told TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  "CREATE INDEX IF NOT EXISTS batch_classes_b ON batch_classes(batch_id, starts_at)",
  "CREATE INDEX IF NOT EXISTS batch_classes_t ON batch_classes(starts_at)",
  `CREATE TABLE IF NOT EXISTS batch_files (id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL, class_id INTEGER NOT NULL, kind TEXT NOT NULL, who TEXT NOT NULL, key TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL,
     marks TEXT, rev TEXT NOT NULL DEFAULT '', uploaded_at INTEGER NOT NULL)`,
  "CREATE INDEX IF NOT EXISTS batch_files_c ON batch_files(class_id)",
  "CREATE INDEX IF NOT EXISTS batch_files_b ON batch_files(batch_id)",
  "CREATE TABLE IF NOT EXISTS batch_mail (class_id INTEGER NOT NULL, user_id INTEGER NOT NULL, kind TEXT NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY (class_id, user_id, kind))",
  "ALTER TABLE orders ADD COLUMN batch_id INTEGER",
  "ALTER TABLE orders ADD COLUMN seat TEXT",               // ok, full (paid, no seat left), dup (paid twice), refunded
  "ALTER TABLE orders ADD COLUMN phone TEXT",
  "ALTER TABLE orders ADD COLUMN policy_text TEXT",        // the refund policy exactly as the student agreed to it
  "ALTER TABLE orders ADD COLUMN policy_at INTEGER",
  "ALTER TABLE orders ADD COLUMN policy_lang TEXT",
  "ALTER TABLE orders ADD COLUMN claim_at INTEGER",        // the browser said "paid"; the seat still waits for the webhook
  "CREATE INDEX IF NOT EXISTS orders_batch ON orders(batch_id)",
  "ALTER TABLE batches ADD COLUMN refund_ml_for TEXT NOT NULL DEFAULT ''", // learn-4.49: the English policy the Malayalam text was written for
  // ---- live batches 1b (learn-4.50): lab submissions, attendance, class quiz, recordings ----
  "ALTER TABLE batches ADD COLUMN lab_on INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE batches ADD COLUMN att_on INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE batches ADD COLUMN quiz_on INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE batches ADD COLUMN rec_on INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE batches ADD COLUMN mail_rec INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE batch_classes ADD COLUMN quiz_vis TEXT NOT NULL DEFAULT 'hidden'",
  "ALTER TABLE batch_classes ADD COLUMN quiz_from INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE batch_classes ADD COLUMN rec_vis TEXT NOT NULL DEFAULT 'hidden'",
  "ALTER TABLE batch_classes ADD COLUMN rec_from INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE batch_classes ADD COLUMN rec_kind TEXT NOT NULL DEFAULT 'none'",
  "ALTER TABLE batch_classes ADD COLUMN rec_ref TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE batch_classes ADD COLUMN rec_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE batch_classes ADD COLUMN rec_size INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE batch_classes ADD COLUMN rec_ok INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE batch_classes ADD COLUMN att_at INTEGER",
  "CREATE TABLE IF NOT EXISTS batch_subs (class_id INTEGER NOT NULL, user_id INTEGER NOT NULL, batch_id INTEGER NOT NULL, ticks TEXT NOT NULL DEFAULT '[]', total INTEGER NOT NULL, rev TEXT NOT NULL DEFAULT '', file_key TEXT NOT NULL DEFAULT '', file_name TEXT NOT NULL DEFAULT '', file_size INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, submitted_at INTEGER NOT NULL, PRIMARY KEY (class_id, user_id))",
  "CREATE INDEX IF NOT EXISTS batch_subs_b ON batch_subs(batch_id, user_id)",
  "CREATE TABLE IF NOT EXISTS batch_att (class_id INTEGER NOT NULL, user_id INTEGER NOT NULL, present INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (class_id, user_id))",
  "CREATE INDEX IF NOT EXISTS batch_att_u ON batch_att(user_id)",
  "CREATE TABLE IF NOT EXISTS batch_quiz_q (id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL, class_id INTEGER NOT NULL, sort INTEGER NOT NULL, q TEXT NOT NULL, q_ml TEXT NOT NULL DEFAULT '', opts TEXT NOT NULL, answer INTEGER NOT NULL, expl TEXT NOT NULL DEFAULT '', expl_ml TEXT NOT NULL DEFAULT '')",
  "CREATE INDEX IF NOT EXISTS batch_quiz_q_c ON batch_quiz_q(class_id)",
  "CREATE INDEX IF NOT EXISTS batch_quiz_q_b ON batch_quiz_q(batch_id)",
  "CREATE TABLE IF NOT EXISTS batch_quiz_try (id INTEGER PRIMARY KEY AUTOINCREMENT, class_id INTEGER NOT NULL, user_id INTEGER NOT NULL, batch_id INTEGER NOT NULL, items TEXT NOT NULL, answers TEXT, score INTEGER, total INTEGER, pct INTEGER, started_at INTEGER NOT NULL, submitted_at INTEGER)",
  "CREATE INDEX IF NOT EXISTS batch_quiz_try_c ON batch_quiz_try(class_id, user_id)",
  "CREATE INDEX IF NOT EXISTS batch_quiz_try_b ON batch_quiz_try(batch_id, user_id)",
  "CREATE UNIQUE INDEX IF NOT EXISTS batch_quiz_try_open ON batch_quiz_try(class_id, user_id) WHERE submitted_at IS NULL", // one open try at a time
  "CREATE TABLE IF NOT EXISTS batch_uploads (id INTEGER PRIMARY KEY AUTOINCREMENT, class_id INTEGER NOT NULL, key TEXT NOT NULL, upload_id TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS batch_upload_parts (up_id INTEGER NOT NULL, n INTEGER NOT NULL, etag TEXT NOT NULL, PRIMARY KEY (up_id, n))",
];

// Every value here can be changed by the admin (Settings tab).
const DEFAULTS = {
  app_name: "Cക Learn",
  logo_url: "https://cyberkalari.com/assets/logo.png", // shown in emails and app header
  signup: "on",            // on = anyone can create an account with email; off = only users the admin added
  code_minutes: "10",      // login code valid for
  session_days: "30",      // stay logged in for
  codes_per_hour: "5",     // login codes per email per hour
  ip_per_hour: "30",       // login code requests per IP per hour
  audit_days: "180",       // keep audit log for
  trainer_edit: "on",      // on = trainers can add/edit lessons and files (not price, publish or enrolments)
  max_file_mb: "50",       // biggest file allowed in one upload
  storage_warn_gb: "8",    // admin warning when R2 storage passes this (free plan is 10 GB)
  whatsapp: "918304880336",// contact number shown on paid courses
  notes_on: "on",          // students can write their own notes under each lesson
  import_on: "on",         // staff can import lesson files from a folder or .zip
  max_devices: "2",        // a student/trainer account can stay logged in on this many devices (0 = no limit; admin never limited)
  watermark_on: "on",      // show the student's email over lesson videos
  ios_fs_wm: "off",        // iPhone: allow Apple's own full screen on watermarked videos (it hides the watermark)
  pdf_wm_on: "on",         // print "Licensed to email | payment ID" at the bottom of every PDF page on download
  dl_per_day: "30",        // PDF/lab downloads per user per day (0 = no limit; admin never limited)
  link_hours: "6",         // video/PDF links stop working after this many hours
  pay_on: "on",            // Razorpay "Buy" button on paid courses (needs RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET)
  guest_buy_on: "on",      // cyberkalari.com: "₹499 · Buy now" opens Razorpay without login; the course goes to the payment email's account (made if new)
  whatsapp_on: "on",       // also show "message us on WhatsApp" on paid courses
  ai_on: "on",             // master switch for all AI features
  ai_name: "Cya Mentor",   // name shown to users for the AI helper
  ai_provider: "gemini",   // gemini (needs GEMINI_API_KEY) or cloudflare (needs AI binding)
  ai_model: "gemini-3.5-flash-lite",
  ai_cf_model: "@cf/meta/llama-3.1-8b-instruct",
  ai_fallback: "on",       // if Gemini fails, try Cloudflare AI
  ai_daily_total: "200",   // all users together per day (admin not counted)
  ai_student_on: "off",    // students can use "Explain this lesson"
  google_on: "off",        // "Continue with Google" on the login page
  google_client_id: "",    // OAuth Web client ID from Google Cloud (public, not a secret)
  ai_lesson_only: "on",    // on = AI answers only from the lesson text
  ai_student_daily: "5",   // per student per day (a user's own limit in Users tab overrides this)
  ai_trainer_daily: "30",  // per trainer per day
  inv_on: "on",            // GST invoices (made by admin only when a buyer asks)
  inv_name: "Dhanu Global Enterprises", inv_addr: "Kareepra, Kollam, Kerala – 691509", inv_gstin: "32BPMPT3394E1ZM",
  web_new_on: "on",       // website: "New" label on the Basic Networking tile
  web_instant_on: "off",  // website: "Instant download" label on the CCNA Cheat Sheet tile
  inv_email: "support@cyberkalari.com", inv_phone: "+91 83048 80336", inv_sac: "999293", inv_prefix: "CKL",
  // completion certificates (each course also needs its own rules: Manage → course → Final quiz & certificate)
  cert_on: "on",           // master switch for new certificates and quizzes (already issued certificates stay valid)
  cert_email_on: "on",     // email the certificate link to the student
  cert_verify_on: "on",    // public check at cyberkalari.com/verify/
  cert_pdf_public: "on",   // the verify page also shows the PDF link
  cert_linkedin_on: "on",  // "Add to LinkedIn" button for the student
  cert_qr_on: "on",        // QR code on the certificate that opens its verify page
  cert_name_match: "on",   // the name on a certificate must match the student's account name (initials allowed)
  cert_approval: "off",    // admin approves each certificate before it is valid (Manage → course → Certificates issued)
  cert_sig_on: "on",       // use the uploaded signature image (Settings → Certificate signature) when there is one
  cert_sig_scale: "100",   // signature size in % (50-200)
  cert_sig_y: "0",         // move the signature up (+) or down (-) in points; the line is at 0
  cert_prefix: "CK",       // certificate IDs look like CK-2612-7KQ4X9MB
  cert_issuer: "Cyber Kalari",
  cert_line: "has successfully completed the online course",
  // check-in email a few days after a student joins a course (Settings → Check-in email)
  // free lesson (preview lesson) without login, and the buy card at its end
  free_guest_on: "on",     // the first free lesson of a course opens without login at learn.cyberkalari.com/#free/<slug>
  free_end_on: "on",       // card at the end of a free lesson for people who haven't bought: what the full course has + Buy now
  free_end_title: "Liked this lesson?",
  free_end_title_ml: "ഈ lesson ഇഷ്ടപ്പെട്ടോ?",
  free_end_text: "Get all {count} lessons, Packet Tracer labs, notes in English and Malayalam, the final exam and a certificate you can verify by QR, with 1 year of access.",
  free_end_text_ml: "എല്ലാ {count} lessons-ഉം, Packet Tracer labs, English-ലും Malayalam-ലും notes, final exam, QR വെച്ച് verify ചെയ്യാവുന്ന certificate എന്നിവ 1 വർഷത്തേക്ക്.",
  app_install_on: "on",    // "Install the app" card on the dashboard (Android/desktop browsers that support it)
  app_install_menu_on: "on", // "Install the app" button on the Profile page and a link in the footer, always there
  app_install_later_days: 14, // "Not now" hides the dashboard card for this many days
  test_hide_on: "on",      // leave test orders out of the sales counts (Orders total, free-lesson table). Orders are never deleted
  test_staff_on: "on",     // orders by admin/trainer accounts count as tests
  test_max_rupees: 10,     // paid orders below this amount (like a ₹1 test) count as tests; 0 = off
  app_install_paid_on: "on", // right after a purchase: a card on the course page to install the app
  app_install_paid_text: "Install the app now, so next time your lessons open with one tap from your home screen.",
  app_install_paid_text_ml: "ഇപ്പോൾ app install ചെയ്താൽ അടുത്ത തവണ home screen-ൽ നിന്ന് ഒറ്റ tap-ൽ lessons തുറക്കാം.",
  fb_app_on: "on", // add the "install the app" line at the end of the check-in email
  fb_app_line: "P.S. You can use the course like an app on your phone: open Cക Learn, go to Profile and tap \"Install the app\".",
  app_install_ios_on: "on", // on iPhone/iPad: show "Share → Add to Home Screen" steps instead
  free_files_login: "on",
  // browser labs inside lessons (a small network to try in the browser, no Packet Tracer needed)
  sim_on: "on",            // show the browser lab on lessons that have one
  sim_pos: "video",       // where the lab goes in a lesson: "video" = right after the video, "end" = after the lesson text and notes
  sim_label: "Practice lab",     // small label above every browser lab (a lab's own "label" in its JSON wins)
  sim_label_ml: "Practice lab",
  sim_cta_on: "on",        // after the lab, people who haven't bought see a line + button to the full course
  sim_cta_text: "Every lesson in the full course has hands-on labs like this, plus Packet Tracer files and notes.",
  sim_cta_text_ml: "Full course-ലെ ഓരോ lesson-ലും ഇതുപോലെ hands-on labs ഉണ്ട്, കൂടെ Packet Tracer files-ഉം notes-ഉം.",  // on the free lesson without login: show the notes/lab buttons, which ask for a free login and come back to the lesson
  // follow-up email to students who signed up but haven't bought (Settings → Follow-up email)
  nb_on: "off", nb_days: "2",
  nb_subject: "How was the free lesson of {course}?",
  nb_body: "Hi {name},\n\nThis is JP from Cyber Kalari. Thank you for signing up on Cyber Kalari Learn.\n\nDid you get a chance to watch the free lesson of {course}? How did you find it? If anything was unclear, or you have a question about networking or the course, just reply to this email. You can write in Malayalam too.\n\nThe full course has {count} lessons, Packet Tracer labs, notes and a final exam with a certificate, for {price} (incl. GST) with 1 year of access.\n\nJP\nFounder, Cyber Kalari",
  iab_google_hide: "on",   // hide "Continue with Google" inside the Instagram/Facebook app browsers (Google blocks sign-in there)
  home_btn_on: "on",       // "Home" button in the app header
  home_url: "https://cyberkalari.com/", // where the Home button and the logo go
  admin_fold_on: "on",     // admin/staff screens: sections fold and unfold (state kept per browser)
  user_delete_on: "on",    // admin can delete a user who never paid and has no certificate (Users tab)
  fb_on: "off",            // send it (the daily job sends it; one email per student per course)
  fb_days: "4",            // days after joining (1-30)
  fb_style: "plain",       // "plain" = looks like a personal email (more likely in Gmail Primary), "branded" = logo header
  fb_from: "JP from Cyber Kalari", // sender name (address stays learn@cyberkalari.com); empty = the normal sender name
  fb_cap: "on",            // capital first letter in {name}
  fb_who: "paid",          // "paid" = only students who bought online, "all" = also students unlocked by the admin
  fb_subject: "How is {course} going?",
  fb_body: "Hi {name},\n\nThis is JP from Cyber Kalari. Thank you for joining {course}.\n\nHow are the lessons going so far? Is anything unclear, too fast or too slow? Any problem with the videos, notes or Packet Tracer labs?\n\nJust reply to this email. Your reply helps me improve the course, and you can write in Malayalam too.\n\nContinue learning: {link}\n\nJP\nFounder, Cyber Kalari",
  // ---- live batches (Settings → Live batches; most values can also be set per batch) ----
  bt_on: "on",             // master switch: batch pages, student batch area and batch emails
  bt_list_on: "on",        // show open batches on the dashboard to students who are not in them
  bt_phone: "required",    // phone number on the payment form: required, optional or off
  bt_hold_min: "15",       // a seat is held this long while a student pays
  bt_admin_tz: "Asia/Muscat", // the admin's own time, shown next to class times on the admin screen
  bt_access_days: "90",    // default for new batches: access after the end date
  bt_join_before: "15",    // default for new batches: join link opens this many minutes before class
  bt_unlock_on: "on", bt_unlock_slug: "basic-networking", // default for new batches: recorded course opened for batch students
  bt_sum_pdf: "on",        // daily summary PDF download (with the student's email on every page)
  bt_refund: "Please attend the free demo class and review the course before you pay. Once paid, fees are not refundable. If Cyber Kalari cancels or postpones the batch, you get a full refund or a seat in the next batch.",
  bt_refund_ml: "പണം അടയ്ക്കുന്നതിന് മുമ്പ് free demo class-ൽ പങ്കെടുത്ത് course വിവരങ്ങൾ പരിശോധിക്കുക. അടച്ച fee തിരികെ നൽകുന്നതല്ല. Cyber Kalari batch റദ്ദാക്കുകയോ മാറ്റിവയ്ക്കുകയോ ചെയ്താൽ മുഴുവൻ തുകയും refund ആയി ലഭിക്കും, അല്ലെങ്കിൽ അടുത്ത batch-ൽ seat ലഭിക്കും.",
  bt_remind_on: "on", bt_remind_hours: "2",
  bt_remind_subject: "{class} starts at {time}",
  bt_remind_body: "Hi {name},\n\n{class}\n{date}, {time} ({minutes} minutes)\n\nOpen your batch page to join. The join button appears there shortly before the class:\n{link}\n\nClass തുടങ്ങുന്നതിന് അൽപ്പം മുമ്പ് ഈ page-ൽ join button വരും.\n\nCyber Kalari",
  bt_new_on: "on", bt_new_wait: "15",
  bt_new_subject: "New material: {class}",
  bt_new_body: "Hi {name},\n\nNew material is ready for {class}:\n{items}\n\nOpen it here:\n{link}\n\nഈ class-ന്റെ പുതിയ material നിങ്ങളുടെ batch page-ൽ ഉണ്ട്.\n\nCyber Kalari",
  bt_lab_on: "on",         // daily lab: students tick the self-check list and submit it
  bt_lab_file_on: "on", bt_lab_mb: "5", // they may add their .pkt file, up to this size
  bt_att_on: "on",         // students see their attendance
  bt_att_doubt: "off",     // count doubt sessions in the attendance %
  bt_quiz_on: "on", bt_quiz_tries: "3", // tries per class quiz (0 = no limit); the best score is kept
  bt_quiz_review: "end",   // show the right answers: "end" = after the last try or a full score, "each" = after every try, "off"
  bt_rec_on: "on", bt_rec_mb: "1500", // class recordings, biggest file in MB
  bt_rec_mail_on: "on",
  bt_rec_subject: "Recording ready: {class}",
  bt_rec_body: "Hi {name},\n\nThe recording of {class} is ready.\n\nWatch it here:\n{link}\n\nഈ class-ന്റെ recording തയ്യാറായി. നിങ്ങളുടെ batch page-ൽ കാണാം.\n\nCyber Kalari",
  cert_sign_name: "",      // name above the signature line (empty = no name)
  cert_sign_title: "",     // e.g. "Founder, Cyber Kalari" (empty = not shown)
  cert_footer: "Course completion certificate issued by Cyber Kalari for a self-paced online course on Cyber Kalari Learn. It is not a vendor or government certification.",
};
const LIMITS = {
  code_minutes: [3, 60], session_days: [1, 365], codes_per_hour: [1, 20],
  ip_per_hour: [5, 500], audit_days: [30, 730], max_file_mb: [1, 95], storage_warn_gb: [1, 1000], ai_daily_total: [0, 100000], max_devices: [0, 10], dl_per_day: [0, 1000], link_hours: [1, 24], ai_student_daily: [0, 200], ai_trainer_daily: [0, 1000],
  cert_sig_scale: [50, 200], cert_sig_y: [-40, 40], fb_days: [1, 30], nb_days: [1, 30], app_install_later_days: [1, 90], test_max_rupees: [0, 1000],
  bt_hold_min: [5, 60], bt_access_days: [0, 3650], bt_join_before: [0, 240], bt_remind_hours: [1, 48], bt_new_wait: [0, 240], bt_lab_mb: [1, 50], bt_quiz_tries: [0, 50], bt_rec_mb: [20, 5000],
};
const ROLES = ["student", "trainer", "admin"];
const BASE_ORIGINS = [
  "https://learn.cyberkalari.com", "https://cyberkalari.com", "https://www.cyberkalari.com",
];

let ready = false;

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const url = new URL(request.url);
      if (url.pathname === "/" || url.pathname === "/health") {
        return new Response(`Cyber Kalari Learn API ${VERSION}`, { headers: { "content-type": "text/plain", ...cors } });
      }
      if (url.pathname.startsWith("/inv/") && request.method === "GET" && env.DB) { // printable GST invoice (link emailed to the buyer)
        await init(env);
        const r = await env.DB.prepare("SELECT data FROM invoices WHERE token=?").bind(url.pathname.slice(5).replace(/[^0-9a-f]/g, "").slice(0, 40)).first();
        if (!r) return new Response("Invoice not found", { status: 404, headers: { "content-type": "text/plain" } });
        return new Response(invoiceHtml(JSON.parse(r.data)), { headers: { "content-type": "text/html; charset=utf-8", "Content-Security-Policy": INV_CSP,
          "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });
      }
      const cpm = url.pathname.match(/^\/cert\/([A-Za-z0-9-]{8,40})\.pdf$/); // certificate PDF (link in the app, email and verify page)
      if (cpm && (request.method === "GET" || request.method === "HEAD") && env.DB) { await init(env); return certPdfResponse(env, cpm[1]); }
      if (!url.pathname.startsWith("/api/")) return json({ error: "not_found" }, 404, cors);
      if (!env.DB) return json({ error: "db_not_bound" }, 500, cors);
      await init(env);
      const res = await route(request, env, url, ctx);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (e) {
      console.error("learn error", e && e.stack || e);
      const msg = String(e && e.message || e);
      const limit = /limit|429|exceeded/i.test(msg);
      return json({ error: limit ? "daily_limit" : "server_error" }, limit ? 503 : 500, cors);
    }
  },
  async scheduled(event, env) {
    await init(env);
    const s = await getSettings(env);
    const now = Date.now();
    // the every-15-minutes trigger only does batch emails; the once-a-day trigger does the daily job below, as before
    if (/[*\/,]/.test(String(event && event.cron || "").trim().split(/\s+/)[0] || "")) { await batchCron(env, s, now); return; }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(now),
      env.DB.prepare("DELETE FROM login_codes WHERE expires < ? AND window_start < ?").bind(now, now - 3600e3),
      env.DB.prepare("DELETE FROM rl WHERE start < ?").bind(now - 3600e3),
      env.DB.prepare("DELETE FROM kicked WHERE at < ?").bind(now - 30 * 864e5),
      env.DB.prepare("DELETE FROM downloads WHERE ts < ?").bind(now - num(s.audit_days, 180) * 864e5),
      env.DB.prepare("DELETE FROM audit WHERE ts < ?").bind(now - num(s.audit_days, 180) * 864e5),
    ]);
    try { await env.DB.prepare("DELETE FROM free_events WHERE day < ?").bind(new Date(now - 180 * 864e5).toISOString().slice(0, 10)).run(); } catch (_) {}
    try { await sendCheckins(env, s, now); } catch (e) { console.log("checkins", String(e && e.message || e)); }
    try { await sendNudges(env, s, now); } catch (e) { console.log("nudges", String(e && e.message || e)); }
  },
};

// ---------- setup ----------
async function init(env) {
  if (ready) return;
  let v = null;
  try { v = await env.DB.prepare("SELECT value FROM settings WHERE key='schema'").first(); } catch (_) { v = null; }
  if (!v || v.value !== SCHEMA_VERSION) {
    await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
    const at = (t) => Math.max(0, MIGRATIONS.findIndex((x) => x.includes(t))), was = Number(v && v.value) || 0; // steps this database already has are skipped
    for (const a of MIGRATIONS.slice(was >= 25 ? at("ADD COLUMN lab_on") : was === 24 ? at("ADD COLUMN refund_ml_for") : was === 23 ? at("EXISTS batches (") : 0)) { try { await env.DB.prepare(a).run(); } catch (_) { /* column already there */ } }
    await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('schema',?)").bind(SCHEMA_VERSION).run();
  }
  ready = true;
}

async function getSettings(env) {
  const { results } = await env.DB.prepare("SELECT key,value FROM settings").all();
  const s = { ...DEFAULTS };
  for (const r of results || []) if (r.key in DEFAULTS) s[r.key] = r.value;
  return s;
}

// ---------- routing ----------
async function route(req, env, url, ctx) {
  const p = url.pathname, m = req.method;
  const ip = req.headers.get("CF-Connecting-IP") || "";
  if (m === "POST" && (p.startsWith("/api/staff/") || p.startsWith("/api/admin/"))) freeCacheDrop(env, ctx); // admin changed something: the free lesson is read fresh

  if (p === "/api/config" && m === "GET") {
    const s = await getSettings(env);
    return json({ app_name: s.app_name, logo_url: s.logo_url, signup: s.signup === "on", version: VERSION, home_on: s.home_btn_on !== "off", home_url: s.home_url, install_on: s.app_install_on !== "off", install_ios_on: s.app_install_ios_on !== "off", install_menu_on: s.app_install_menu_on !== "off", install_paid_on: s.app_install_paid_on !== "off", install_paid_text: s.app_install_paid_text, install_paid_text_ml: s.app_install_paid_text_ml, install_later: Number(s.app_install_later_days) || 14, ios_fs_wm: s.ios_fs_wm === "on", iab_google_hide: s.iab_google_hide !== "off", free_guest: s.free_guest_on === "on",
      google_client_id: (s.google_on === "on" && s.google_client_id) ? s.google_client_id : "" });
  }
  if (p === "/api/public/price" && m === "GET") { // price + live offer for the website (no login, no personal data)
    const c = await env.DB.prepare("SELECT slug,price,access,status,offer_price,offer_until,offer_label,offer_label_ml,access_days FROM courses WHERE slug=?").bind(String(url.searchParams.get("slug") || "").slice(0, 60)).first();
    if (!c || c.status !== "published") return json({ error: "not_found" }, 404);
    const sW = await getSettings(env);
    return json({ slug: c.slug, price: c.price, access_days: c.access_days, offer: offerOf(c), labels: { new: sW.web_new_on === "on", instant: sW.web_instant_on === "on" },
      guest_buy: sW.guest_buy_on === "on" && sW.pay_on === "on" && !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) && c.access === "paid" && !!c.price }, 200, { "cache-control": "public, max-age=60" });
  }
  if (p === "/api/public/cert" && m === "GET") return certPublic(env, url, ip);
  if (p === "/api/public/buy" && m === "POST") return guestOrder(req, env, ip);
  if (p === "/api/public/buy/verify" && m === "POST") return guestVerify(req, env, ip);
  const frm = p.match(/^\/api\/public\/free\/([a-z0-9-]{1,60})$/);
  if (frm && m === "GET") return freeLesson(env, frm[1], ip, ctx);
  if (p === "/api/public/ev" && m === "POST") return freeEvent(req, env, ip);
  if (p === "/api/auth/start" && m === "POST") return authStart(req, env, ip);
  if (p === "/api/auth/verify" && m === "POST") return authVerify(req, env, ip);
  if (p === "/api/auth/google" && m === "POST") return authGoogle(req, env, ip);

  if (p === "/api/razorpay/webhook" && m === "POST") return rzpWebhook(req, env);
  if (m === "GET" && /^\/api\/public\/batches(\/[a-z0-9-]{1,60})?$/.test(p)) return batchPublicRoute(req, env, p);
  const bvm = p.match(/^\/api\/bv\/(\d+)$/);
  if (bvm && (m === "GET" || m === "HEAD")) return serveBatchVideo(req, env, url, Number(bvm[1]));
  const bfm = p.match(/^\/api\/bf\/(\d+)$/);
  if (bfm && (m === "GET" || m === "HEAD")) return serveBatchFile(req, env, url, Number(bfm[1]));
  const fm = p.match(/^\/api\/f\/(\d+)\/(video|pdf|pdf_ml|lab)$/);
  if (fm && (m === "GET" || m === "HEAD")) return serveFile(req, env, url, Number(fm[1]), fm[2]);

  const me = await authUser(req, env);
  if (!me) {
    const h = req.headers.get("Authorization") || "";
    const tk = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
    if (tk && tk.length <= 100) {
      const k = await env.DB.prepare("SELECT at FROM kicked WHERE token_hash=?").bind(await sha(tk)).first();
      if (k) return json({ error: "session_replaced" }, 401);
    }
    return json({ error: "login_required" }, 401);
  }

  if (p === "/api/me" && m === "GET") {
    const s = await getSettings(env);
    return json({ user: pub(me), can_edit: canEdit(me, s), can_import: canEdit(me, s) && s.import_on === "on", whatsapp: s.whatsapp, ai_name: s.ai_name });
  }

  // ---- courses for everyone logged in ----
  if (p === "/api/courses" && m === "GET") return courseList(env, me);
  let cm = p.match(/^\/api\/courses\/([a-z0-9-]{1,60})$/);
  if (cm && m === "GET") return courseView(env, me, cm[1]);
  cm = p.match(/^\/api\/courses\/([a-z0-9-]{1,60})\/enroll$/);
  if (cm && m === "POST") return courseEnrollFree(env, me, cm[1], ip);
  let lm = p.match(/^\/api\/lessons\/(\d+)$/);
  if (lm && m === "GET") return lessonView(env, me, Number(lm[1]));
  lm = p.match(/^\/api\/lessons\/(\d+)\/note$/);
  if (lm && m === "POST") return saveNote(req, env, me, Number(lm[1]));
  lm = p.match(/^\/api\/lessons\/(\d+)\/explain$/);
  if (lm && m === "POST") return explainLesson(req, env, me, Number(lm[1]), ip);
  cm = p.match(/^\/api\/courses\/([a-z0-9-]{1,60})\/order$/);
  if (cm && m === "POST") return createOrder(env, me, cm[1], ip);
  if (p === "/api/pay/verify" && m === "POST") return verifyPay(req, env, me, ip);
  if (p === "/api/batches" || p.startsWith("/api/batches/")) return batchStudentRoute(req, env, me, p, m, ip);
  cm = p.match(/^\/api\/courses\/([a-z0-9-]{1,60})\/notes$/);
  if (cm && m === "GET") return courseNotes(env, me, cm[1]);
  if (p === "/api/ai/status" && m === "GET") return json(await aiStatus(env, me));
  lm = p.match(/^\/api\/lessons\/(\d+)\/done$/);
  if (lm && m === "POST") return lessonDone(req, env, me, Number(lm[1]));
  cm = p.match(/^\/api\/courses\/([a-z0-9-]{1,60})\/cert-status$/);
  if (cm && m === "GET") return certStatus(env, me, cm[1]);
  cm = p.match(/^\/api\/courses\/([a-z0-9-]{1,60})\/quiz\/start$/);
  if (cm && m === "POST") return quizStart(env, me, cm[1], ip);
  cm = p.match(/^\/api\/courses\/([a-z0-9-]{1,60})\/cert$/);
  if (cm && m === "POST") return certIssue(req, env, me, cm[1], ip);
  const qa = p.match(/^\/api\/quiz\/(\d+)\/(save|submit)$/);
  if (qa && m === "POST") return quizAnswer(req, env, me, Number(qa[1]), qa[2], ip);

  // ---- content editing (admin; trainers when trainer_edit is on) ----
  if (p.startsWith("/api/staff/")) {
    const s = await getSettings(env);
    if (!canEdit(me, s)) return json({ error: "forbidden" }, 403);
    return staffRoute(req, env, url, me, ip, s);
  }
  if (p === "/api/me" && m === "POST") {
    const b = await body(req);
    const name = cleanName(b.name);
    if (!name) return json({ error: "name_required" }, 400);
    if (name !== me.name && !isStaff(me) && await env.DB.prepare("SELECT 1 FROM certificates WHERE user_id=? LIMIT 1").bind(me.id).first())
      return json({ error: "name_locked" }, 409); // the certificate name was checked against this name
    await env.DB.prepare("UPDATE users SET name=? WHERE id=?").bind(name, me.id).run();
    return json({ user: pub({ ...me, name }) });
  }
  if (p === "/api/auth/logout" && m === "POST") {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(me.token_hash).run();
    await audit(env, me.id, "logout", null, null, ip);
    return json({ ok: true });
  }
  if (p === "/api/auth/logout-all" && m === "POST") {
    await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(me.id).run();
    await audit(env, me.id, "logout_all", null, null, ip);
    return json({ ok: true });
  }

  // trainer + admin: student list (read only for trainers)
  if (p === "/api/students" && m === "GET") {
    if (me.role !== "trainer" && me.role !== "admin") return json({ error: "forbidden" }, 403);
    return listUsers(env, url, "student");
  }

  if (p.startsWith("/api/admin/")) {
    if (me.role !== "admin") return json({ error: "forbidden" }, 403);
    return adminRoute(req, env, url, me, ip);
  }
  return json({ error: "not_found" }, 404);
}

// ---------- login with email code ----------
async function authStart(req, env, ip) {
  const b = await body(req);
  const email = cleanEmail(b.email);
  if (!email) return json({ error: "bad_email" }, 400);
  if (b.website) return json({ ok: true }); // honeypot
  const s = await getSettings(env);
  const now = Date.now();

  if (ip && !(await rateOk(env, "ip:" + ip, num(s.ip_per_hour, 30), now))) return json({ error: "too_many" }, 429);

  const user = await env.DB.prepare("SELECT id,status FROM users WHERE email=?").bind(email).first();
  const isAdminEmail = adminEmail(env) === email;
  if (user && user.status !== "active") return json({ error: "blocked" }, 403);
  if (!user && s.signup !== "on" && !isAdminEmail) return json({ error: "signup_closed" }, 403);
  if (!env.RESEND_API_KEY) return json({ error: "email_not_configured" }, 500);

  const row = await env.DB.prepare("SELECT sent_count,window_start FROM login_codes WHERE email=?").bind(email).first();
  let sent = 0, win = now;
  if (row && now - row.window_start < 3600e3) { sent = row.sent_count; win = row.window_start; }
  if (sent >= num(s.codes_per_hour, 5)) return json({ error: "too_many" }, 429);

  const code = sixDigits();
  const mins = num(s.code_minutes, 10);
  await env.DB.prepare(
    `INSERT INTO login_codes(email,code_hash,expires,tries,sent_count,window_start) VALUES(?,?,?,0,?,?)
     ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash, expires=excluded.expires, tries=0,
       sent_count=excluded.sent_count, window_start=excluded.window_start`
  ).bind(email, await sha(email + ":" + code), now + mins * 60e3, sent + 1, win).run();

  const ok = await sendCode(env, email, code, mins, s.app_name, s.logo_url);
  if (!ok) return json({ error: "email_failed" }, 502);
  return json({ ok: true, new_user: !user, minutes: mins });
}

async function authVerify(req, env, ip) {
  const b = await body(req);
  const email = cleanEmail(b.email);
  const code = String(b.code || "").replace(/\D/g, "");
  if (!email || code.length !== 6) return json({ error: "bad_code" }, 400);
  const now = Date.now();
  const row = await env.DB.prepare("SELECT code_hash,expires,tries FROM login_codes WHERE email=?").bind(email).first();
  if (!row || row.expires < now || row.code_hash === "used") return json({ error: "code_expired" }, 400);
  if (row.tries >= 5) return json({ error: "too_many_tries" }, 429);
  if ((await sha(email + ":" + code)) !== row.code_hash) {
    await env.DB.prepare("UPDATE login_codes SET tries=tries+1 WHERE email=?").bind(email).run();
    return json({ error: "bad_code", left: Math.max(0, 4 - row.tries) }, 400);
  }
  // one use only (keep the row so the hourly send limit still counts)
  await env.DB.prepare("UPDATE login_codes SET code_hash='used', expires=0 WHERE email=?").bind(email).run();

  return finishLogin(req, env, ip, email, b.name, "login");
}

// shared by email-code login and Google login: find or create the user, start a session, apply the device limit
async function finishLogin(req, env, ip, email, givenName, how) {
  const s = await getSettings(env);
  const now = Date.now();
  const b = { name: givenName };
  let user = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
  if (user && user.status !== "active") return json({ error: "blocked" }, 403);
  if (!user) {
    if (s.signup !== "on" && adminEmail(env) !== email) return json({ error: "signup_closed" }, 403);
    const role = adminEmail(env) === email ? "admin" : "student";
    const name = cleanName(b.name);
    await env.DB.prepare("INSERT INTO users(email,name,role,status,created_at,last_login) VALUES(?,?,?,'active',?,?)")
      .bind(email, name, role, now, now).run();
    user = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
    await audit(env, user.id, "signup", email, role, ip);
  } else {
    // the email set in ADMIN_EMAIL is always admin (so JP can never lock himself out)
    if (adminEmail(env) === email && user.role !== "admin") {
      await env.DB.prepare("UPDATE users SET role='admin' WHERE id=?").bind(user.id).run();
      user.role = "admin";
    }
    await env.DB.prepare("UPDATE users SET last_login=? WHERE id=?").bind(now, user.id).run();
  }
  const token = randToken();
  await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires,ua) VALUES(?,?,?,?,?)")
    .bind(await sha(token), user.id, now, now + num(s.session_days, 30) * 864e5,
      (req.headers.get("User-Agent") || "").slice(0, 160)).run();
  const maxDev = num(s.max_devices, 2);
  if (user.role !== "admin" && maxDev > 0) {
    const { results } = await env.DB.prepare("SELECT token_hash FROM sessions WHERE user_id=? ORDER BY created_at DESC").bind(user.id).all();
    const old = (results || []).slice(maxDev);
    if (old.length) {
      const now2 = Date.now();
      await env.DB.batch(old.flatMap((r) => [
        env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(r.token_hash),
        env.DB.prepare("INSERT OR REPLACE INTO kicked(token_hash,at) VALUES(?,?)").bind(r.token_hash, now2),
      ]));
      await audit(env, user.id, "device_limit", user.email, `${old.length} older session(s) logged out`, ip);
    }
  }
  await audit(env, user.id, how || "login", null, null, ip);
  return json({ token, user: pub(user) });
}

// ---------- Google sign-in ----------
// The browser gets an ID token (a JWT signed by Google). We check the signature with Google's public keys,
// that it was made for our client ID, that it has not expired, and that Google has verified the email.
let GKEYS = null, GKEYS_AT = 0;
async function googleKeys(force) {
  if (!force && GKEYS && Date.now() - GKEYS_AT < 3600e3) return GKEYS;
  const r = await fetch("https://www.googleapis.com/oauth2/v3/certs", { cf: { cacheTtl: 3600 } });
  if (!r.ok) throw new Error("google_keys_" + r.status);
  GKEYS = (await r.json()).keys || []; GKEYS_AT = Date.now();
  return GKEYS;
}
function b64urlBytes(x) { x = x.replace(/-/g, "+").replace(/_/g, "/"); while (x.length % 4) x += "="; return Uint8Array.from(atob(x), (c) => c.charCodeAt(0)); }
function b64urlJson(x) { return JSON.parse(new TextDecoder().decode(b64urlBytes(x))); }
async function verifyGoogleToken(tok, clientId) {
  const parts = String(tok || "").split(".");
  if (parts.length !== 3 || tok.length > 4096) return null;
  let head, pay;
  try { head = b64urlJson(parts[0]); pay = b64urlJson(parts[1]); } catch (e) { return null; }
  if (head.alg !== "RS256" || !head.kid) return null;
  let keys = await googleKeys(false), jwk = keys.find((k) => k.kid === head.kid);
  if (!jwk) { keys = await googleKeys(true); jwk = keys.find((k) => k.kid === head.kid); }
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (pay.iss !== "accounts.google.com" && pay.iss !== "https://accounts.google.com") return null;
  if (pay.aud !== clientId) return null;
  if (!pay.exp || pay.exp < now - 30 || (pay.iat && pay.iat > now + 300)) return null;
  if (pay.email_verified !== true && pay.email_verified !== "true") return null;
  return pay;
}
async function authGoogle(req, env, ip) {
  const s = await getSettings(env);
  if (s.google_on !== "on" || !s.google_client_id) return json({ error: "google_off" }, 403);
  const now = Date.now();
  if (ip && !(await rateOk(env, "gip:" + ip, num(s.ip_per_hour, 30), now))) return json({ error: "too_many" }, 429);
  const b = await body(req);
  let pay = null;
  try { pay = await verifyGoogleToken(b.credential, s.google_client_id); } catch (e) { console.error("google verify", e.message); return json({ error: "google_failed" }, 502); }
  if (!pay) return json({ error: "google_bad" }, 401);
  const email = cleanEmail(pay.email);
  if (!email) return json({ error: "google_bad" }, 401);
  return finishLogin(req, env, ip, email, pay.name || pay.given_name || "", "login_google");
}

async function authUser(req, env) {
  const h = req.headers.get("Authorization") || "";
  const t = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!t || t.length > 100) return null;
  const th = await sha(t);
  const u = await env.DB.prepare(
    `SELECT u.*, s.token_hash FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=? AND s.expires>? AND u.status='active'`
  ).bind(th, Date.now()).first();
  return u || null;
}

// ---------- admin ----------
async function adminRoute(req, env, url, me, ip) {
  const p = url.pathname, m = req.method;

  if (p === "/api/admin/stats" && m === "GET") {
    const day = Date.now() - 864e5;
    const [roles, today, total] = await env.DB.batch([
      env.DB.prepare("SELECT role, COUNT(*) n FROM users GROUP BY role"),
      env.DB.prepare("SELECT COUNT(*) n FROM users WHERE last_login>?").bind(day),
      env.DB.prepare("SELECT COUNT(*) n FROM users"),
    ]);
    const by = { student: 0, trainer: 0, admin: 0 };
    for (const r of roles.results || []) by[r.role] = r.n;
    return json({ total: total.results[0].n, roles: by, active_24h: today.results[0].n });
  }

  if (/^\/api\/admin\/(batches|bclasses|bfiles|batch-orders)(\/|$)/.test(p)) return batchAdminRoute(req, env, url, me, ip);
  if (p === "/api/admin/users" && m === "GET") return listUsers(env, url, null);

  if (p === "/api/admin/users" && m === "POST") { // add a user by email (works even when signup is off)
    const b = await body(req);
    const email = cleanEmail(b.email);
    if (!email) return json({ error: "bad_email" }, 400);
    const role = ROLES.includes(b.role) ? b.role : "student";
    const exists = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
    if (exists) return json({ error: "exists" }, 409);
    await env.DB.prepare("INSERT INTO users(email,name,role,status,created_at) VALUES(?,?,?,'active',?)")
      .bind(email, cleanName(b.name), role, Date.now()).run();
    await audit(env, me.id, "user_add", email, role, ip);
    return json({ ok: true });
  }

  const fsm = p.match(/^\/api\/admin\/courses\/(\d+)\/free-stats$/);
  if (fsm && m === "GET") return freeStats(env, Number(fsm[1]), num(url.searchParams.get("days"), 14));
  const ud = p.match(/^\/api\/admin\/users\/(\d+)\/delete$/);
  if (ud && m === "POST") { // delete an account that never paid: test accounts, spam sign-ups
    if ((await getSettings(env)).user_delete_on !== "on") return json({ error: "delete_off" }, 403);
    const id = Number(ud[1]);
    const u = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(id).first();
    if (!u) return json({ error: "not_found" }, 404);
    if (u.id === me.id || u.role === "admin" || adminEmail(env) === u.email) return json({ error: "cannot_delete_admin" }, 400);
    const paid = await env.DB.prepare("SELECT COUNT(*) n FROM orders WHERE user_id=? AND status='paid'").bind(id).first();
    if (paid.n) return json({ error: "has_paid_orders" }, 400); // payment and GST records must stay: block instead
    const cert = await env.DB.prepare("SELECT COUNT(*) n FROM certificates WHERE user_id=?").bind(id).first();
    if (cert.n) return json({ error: "has_certificates" }, 400);
    try { const sf = await env.DB.prepare("SELECT file_key FROM batch_subs WHERE user_id=? AND file_key<>''").bind(id).all(); for (const x of sf.results || []) await dropFile(env, x.file_key); } catch (_) {}
    // one statement at a time: a missing optional table can't stop the delete, and a real error is reported with its reason
    const steps = [...["sessions", "enrollments", "progress", "notes", "ai_usage", "downloads", "quiz_attempts", "course_checkins", "nudges", "batch_students", "batch_holds", "batch_mail", "batch_subs", "batch_att", "batch_quiz_try"].map((t) => [t, `DELETE FROM ${t} WHERE user_id=?`, id]),
      ["orders", "DELETE FROM orders WHERE user_id=? AND status<>'paid'", id], ["login_codes", "DELETE FROM login_codes WHERE email=?", u.email], ["users", "DELETE FROM users WHERE id=?", id]];
    for (const [t, q, v] of steps) {
      try { await env.DB.prepare(q).bind(v).run(); }
      catch (e) { const em = String(e && e.message || e); if (/no such (table|column)/i.test(em) && t !== "users") { console.log("user delete skipped", t, em); continue; } /* an old table with other columns holds nothing of this user */ console.error("user delete", t, em); return json({ error: "delete_failed", detail: (t + ": " + em).slice(0, 200) }, 500); }
    }
    await audit(env, me.id, "user_delete", u.email, (u.name || "").slice(0, 60) + " · " + u.role, ip);
    return json({ ok: true });
  }
  const um = p.match(/^\/api\/admin\/users\/(\d+)$/);
  if (um && m === "POST") {
    const id = Number(um[1]);
    const u = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(id).first();
    if (!u) return json({ error: "not_found" }, 404);
    const b = await body(req);
    const changes = [];
    if (b.role !== undefined) {
      if (!ROLES.includes(b.role)) return json({ error: "bad_role" }, 400);
      if (u.role === "admin" && b.role !== "admin") {
        if (adminEmail(env) === u.email) return json({ error: "main_admin" }, 400);
        const n = await env.DB.prepare("SELECT COUNT(*) n FROM users WHERE role='admin' AND status='active'").first();
        if (n.n <= 1) return json({ error: "last_admin" }, 400);
      }
      if (b.role !== u.role) changes.push(["role", b.role]);
    }
    if (b.status !== undefined) {
      if (!["active", "blocked"].includes(b.status)) return json({ error: "bad_status" }, 400);
      if (b.status === "blocked" && (u.id === me.id || adminEmail(env) === u.email)) return json({ error: "cannot_block_self" }, 400);
      if (b.status !== u.status) changes.push(["status", b.status]);
    }
    if (b.name !== undefined) {
      const n = cleanName(b.name);
      if (n !== u.name) changes.push(["name", n]);
    }
    if (b.ai_limit !== undefined) {
      let n = b.ai_limit === null || b.ai_limit === "" ? null : Number(b.ai_limit);
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > 1000)) return json({ error: "bad_value", key: "ai_limit", min: 0, max: 1000 }, 400);
      if (n !== u.ai_limit) changes.push(["ai_limit", n]);
    }
    if (!changes.length) return json({ ok: true, changed: 0 });
    const stmts = changes.map(([k, v]) => env.DB.prepare(`UPDATE users SET ${k}=? WHERE id=?`).bind(v, id));
    if (changes.some(([k, v]) => k === "status" && v === "blocked") || changes.some(([k]) => k === "role")) {
      stmts.push(env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(id)); // force fresh login
    }
    await env.DB.batch(stmts);
    for (const [k, v] of changes) await audit(env, me.id, "user_" + k, u.email, `${u[k]} → ${v}`, ip);
    return json({ ok: true, changed: changes.length });
  }

  if (p === "/api/admin/audit" && m === "GET") {
    const page = Math.max(0, num(url.searchParams.get("page"), 0));
    const { results } = await env.DB.prepare(
      `SELECT a.id,a.ts,a.action,a.target,a.detail,a.ip,u.email actor FROM audit a
       LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 50 OFFSET ?`
    ).bind(page * 50).all();
    return json({ items: results || [], page });
  }

  if (p === "/api/admin/enroll" && m === "POST") return adminEnroll(req, env, me, ip);
  if (/^\/api\/admin\/(courses\/\d+\/certs|certs\/[A-Za-z0-9-]+|quiz\/reset|cert-sample|cert-signature|checkin-test|nudge-test)$/.test(p)) {
    const r = await adminCert(req, env, url, me, ip, p, m);
    if (r) return r;
  }
  if (p === "/api/admin/invoices" && m === "GET") {
    const { results } = await env.DB.prepare("SELECT no,token,order_id,at,data FROM invoices ORDER BY at DESC LIMIT 100").all();
    return json({ items: (results || []).map(r => { const d = JSON.parse(r.data); return { no: r.no, token: r.token, order_id: r.order_id, at: r.at, total: d.total, name: d.buyer.company || d.buyer.name, state: d.buyer.state, email: d.buyer.email, ref: d.ref }; }),
      states: INV_STATES, base: new URL(req.url).origin });
  }
  if (p === "/api/admin/invoices" && m === "POST") return adminInvoice(req, env, me, ip);
  if (p === "/api/admin/invoices/formlink" && m === "POST") { // buyer asked by email: send them the details form
    const b = await body(req);
    const o = await env.DB.prepare("SELECT o.email,o.payment_id,u.name FROM orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.id=? AND o.status='paid'").bind(String(b.order_id || "")).first();
    if (!o || !o.payment_id) return json({ error: "not_found" }, 404);
    const link = "https://cyberkalari.com/support/?cat=inv&pid=" + encodeURIComponent(o.payment_id);
    await sendMail(env, o.email, "Your GST invoice details - Cyber Kalari", `<div style="font:15px/1.6 Arial,sans-serif;color:#14213D;max-width:520px"><p>Hi ${esc(o.name || "")},</p>
<p>Thanks for asking for a GST invoice. Please fill in the invoice details here (it takes a minute):</p>
<p><a href="${link}" style="display:inline-block;background:#0B7F85;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Fill invoice details</a></p>
<p style="font-size:13px;color:#55657F">GST invoice-നുള്ള details ഈ link-ൽ കൊടുക്കൂ. Invoice email-ൽ അയച്ചുതരും.<br>Cyber Kalari · support@cyberkalari.com</p></div>`);
    await audit(env, me.id, "invoice_form_link", o.email, o.payment_id, ip);
    return json({ ok: true, to: o.email, link });
  }
  if (p === "/api/admin/invoices/email" && m === "POST") {
    const b = await body(req);
    const r = await env.DB.prepare("SELECT data FROM invoices WHERE token=?").bind(String(b.token || "").replace(/[^0-9a-f]/g, "")).first();
    if (!r) return json({ error: "not_found" }, 404);
    const inv = JSON.parse(r.data);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inv.buyer.email || "")) return json({ error: "bad_email" }, 400);
    await sendMail(env, inv.buyer.email, `GST invoice ${inv.no} from Cyber Kalari`, invoiceMailHtml(inv, `${new URL(req.url).origin}/inv/${inv.token}`));
    await audit(env, me.id, "invoice_email", inv.buyer.email, inv.no, ip);
    return json({ ok: true, to: inv.buyer.email });
  }
  const ot = p.match(/^\/api\/admin\/orders\/([A-Za-z0-9_]+)\/test$/);
  if (ot && m === "POST") { // mark / unmark one order as a test. Changes only this order's flag: access, payment and invoice stay as they are
    const b = await body(req), v = b.test ? 1 : 0;
    const o = await env.DB.prepare("SELECT id, email FROM orders WHERE id=?").bind(ot[1]).first();
    if (!o) return json({ error: "not_found" }, 404);
    await env.DB.prepare("UPDATE orders SET test=? WHERE id=?").bind(v, o.id).run();
    await audit(env, me.id, v ? "order_test" : "order_real", o.email, o.id, ip);
    return json({ ok: true, test: v });
  }
  if (p === "/api/admin/orders" && m === "GET") {
    const page = Math.max(0, num(url.searchParams.get("page"), 0));
    const st = ["created", "paid", "failed"].includes(url.searchParams.get("status")) ? url.searchParams.get("status") : "";
    const { results } = await env.DB.prepare(
      `SELECT o.*, COALESCE((SELECT b.name FROM batches b WHERE b.id=o.batch_id), c.title) course, u.name uname, ${testSql(await getSettings(env))} is_test, (SELECT no FROM invoices i WHERE i.order_id=o.id) inv_no, (SELECT token FROM invoices i WHERE i.order_id=o.id) inv_token FROM orders o LEFT JOIN courses c ON c.id=o.course_id LEFT JOIN users u ON u.id=o.user_id ${st ? "WHERE o.status=?" : ""}
       ORDER BY o.created_at DESC LIMIT 50 OFFSET ?`).bind(...(st ? [st, page * 50] : [page * 50])).all();
    const sO = await getSettings(env), tq = testSql(sO), hide = sO.test_hide_on !== "off";
    const sum = await env.DB.prepare(`SELECT COUNT(*) n, COALESCE(SUM(o.amount),0) a, COALESCE(SUM(CASE WHEN ${tq} THEN 1 ELSE 0 END),0) tn FROM orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.status='paid' ${hide ? `AND NOT ${tq}` : ""}`).first();
    const tests = hide ? await env.DB.prepare(`SELECT COUNT(*) n FROM orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.status='paid' AND ${tq}`).first() : { n: 0 };
    return json({ items: results || [], page, paid_count: sum.n, paid_total: sum.a, test_count: tests.n, test_hide: hide, keys: !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET), webhook: !!env.RAZORPAY_WEBHOOK_SECRET });
  }
  if (p === "/api/admin/downloads" && m === "GET") {
    const page = Math.max(0, num(url.searchParams.get("page"), 0));
    const [list, today] = await env.DB.batch([
      env.DB.prepare(`SELECT d.ts,d.slot,d.ip,u.email,l.title FROM downloads d LEFT JOIN users u ON u.id=d.user_id
        LEFT JOIN lessons l ON l.id=d.lesson_id ORDER BY d.id DESC LIMIT 50 OFFSET ?`).bind(page * 50),
      env.DB.prepare(`SELECT u.email, COUNT(*) n FROM downloads d JOIN users u ON u.id=d.user_id WHERE d.day=? GROUP BY d.user_id ORDER BY n DESC LIMIT 10`).bind(aiDay()),
    ]);
    return json({ items: list.results || [], top_today: today.results || [], page });
  }
  if (p === "/api/admin/ai" && m === "GET") {
    const day = aiDay();
    const [tot, top] = await env.DB.batch([
      env.DB.prepare("SELECT COALESCE(SUM(a.n),0) n FROM ai_usage a JOIN users u ON u.id=a.user_id WHERE a.day=? AND u.role<>'admin'").bind(day),
      env.DB.prepare("SELECT u.email,u.name,u.role,u.ai_limit,a.n FROM ai_usage a JOIN users u ON u.id=a.user_id WHERE a.day=? ORDER BY a.n DESC LIMIT 50").bind(day),
    ]);
    const s = await getSettings(env);
    return json({ day, used: tot.results[0].n, total: num(s.ai_daily_total, 200), top: top.results || [],
      gemini_key: !!env.GEMINI_API_KEY, cf_binding: !!env.AI });
  }
  if (p === "/api/admin/ai/test" && m === "POST") {
    const s = await getSettings(env);
    const r = await aiCall(env, s, "Reply with one short sentence in English and one in Malayalam: what is an IP address?", 200);
    return json(r.ok ? { ok: true, provider: r.provider, model: r.model, text: r.text } : { error: "ai_failed", detail: r.detail }, r.ok ? 200 : 502);
  }
  const em = p.match(/^\/api\/admin\/courses\/(\d+)\/enrollments$/);
  if (em && m === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT u.id,u.email,u.name,e.source,e.created_at,e.expires,
         (SELECT COUNT(*) FROM progress p WHERE p.user_id=u.id AND p.course_id=e.course_id) done
       FROM enrollments e JOIN users u ON u.id=e.user_id WHERE e.course_id=? ORDER BY e.created_at DESC LIMIT 500`
    ).bind(Number(em[1])).all();
    return json({ items: results || [] });
  }

  // ---- data backup: every table as one JSON file, for the admin to keep (sign-in sessions, login codes and rate limits are left out; no secrets are in the database)
  if (p === "/api/admin/backup/info" && m === "GET") {
    const r = await env.DB.prepare("SELECT ts FROM audit WHERE action='backup_download' ORDER BY id DESC LIMIT 1").first().catch(() => null);
    return json({ last: r ? r.ts : null });
  }
  if (p === "/api/admin/backup" && m === "GET") {
    const tl = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name").all();
    const names = (tl.results || []).map(r => r.name).filter(n => !BACKUP_SKIP.includes(n) && /^[a-z_0-9]+$/.test(n));
    const rs = names.length ? await env.DB.batch(names.map(n => env.DB.prepare(`SELECT * FROM ${n} ORDER BY rowid DESC LIMIT ${BACKUP_MAX_ROWS}`))) : [];
    const tables = {}, counts = {};
    names.forEach((n, i) => { const rows = (rs[i] && rs[i].results) || []; tables[n] = rows.reverse(); counts[n] = rows.length; });
    const now = Date.now();
    await audit(env, me.id, "backup_download", "", JSON.stringify(counts).slice(0, 300), ip);
    const body = JSON.stringify({ app: "Cyber Kalari Learn", version: VERSION, made: new Date(now).toISOString(), note: "Data backup. Left out: sign-in sessions, login codes, rate limits. Files (videos, PDFs, ZIPs) are not inside: the files table lists them.", counts, tables });
    const day = new Date(now + 5.5 * 3600e3).toISOString().slice(0, 10);
    return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="ck-learn-backup-${day}.json"`, "Cache-Control": "no-store" } });
  }
  if (p === "/api/admin/settings" && m === "GET") return json({ settings: await getSettings(env), defaults: DEFAULTS, limits: LIMITS });

  if (p === "/api/admin/settings" && m === "POST") {
    const b = await bodyBig(req, 80000);
    if (!b) return json({ error: "too_long" }, 413);
    const cur = await getSettings(env);
    { // default refund policy: the Malayalam text must be updated together with the English one
      const cl = (x) => String(x).replace(/[<>]/g, "").replace(/\r/g, "").slice(0, 2000).trim(), en = b.bt_refund === undefined ? cur.bt_refund : cl(b.bt_refund), ml = b.bt_refund_ml === undefined ? cur.bt_refund_ml : cl(b.bt_refund_ml);
      if (ml && ml === cur.bt_refund_ml && (en !== cur.bt_refund || (en !== DEFAULTS.bt_refund && ml === DEFAULTS.bt_refund_ml))) return json({ error: "policy_ml_old_set", key: "bt_refund_ml" }, 400);
    }
    const stmts = [], changed = [];
    for (const k of Object.keys(DEFAULTS)) {
      if (b[k] === undefined) continue;
      let v = String(b[k]).trim();
      if (k === "app_name") { v = v.slice(0, 40); if (!v) return json({ error: "bad_app_name" }, 400); }
      else if (k === "home_url") { if (!/^https:\/\/[^\s"'<>]{4,300}$/.test(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "logo_url") { if (!/^https:\/\/[^\s"'<>]{4,300}$/.test(v)) return json({ error: "bad_logo" }, 400); }
      else if (k === "ai_name") { v = v.replace(/[<>"]/g, "").slice(0, 30); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "ai_provider") { if (!["gemini", "cloudflare"].includes(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "ai_model" || k === "ai_cf_model") { if (!/^[@\w./:-]{3,80}$/.test(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (["pdf_wm_on", "watermark_on", "pay_on", "whatsapp_on", "import_on", "notes_on", "ai_on", "ai_fallback", "ai_student_on", "ai_lesson_only", "google_on", "inv_on", "web_new_on", "web_instant_on", "cert_on", "cert_email_on", "cert_verify_on", "cert_pdf_public", "cert_linkedin_on", "cert_qr_on", "cert_sig_on", "cert_name_match", "cert_approval", "fb_on", "user_delete_on", "admin_fold_on", "home_btn_on", "fb_cap", "free_guest_on", "free_end_on", "iab_google_hide", "free_files_login", "guest_buy_on", "sim_on", "sim_cta_on", "nb_on", "app_install_on", "app_install_ios_on", "ios_fs_wm", "app_install_menu_on", "app_install_paid_on", "fb_app_on", "test_hide_on", "test_staff_on"].includes(k)) { if (!["on", "off"].includes(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "inv_gstin") { v = v.toUpperCase(); if (!GSTIN_RE.test(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "cert_prefix") { v = v.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase(); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (["cert_issuer", "cert_line", "cert_sign_name", "cert_sign_title", "cert_footer"].includes(k)) { // printed on the PDF: English letters only
        v = latin1(v, k === "cert_footer" ? 220 : k === "cert_line" ? 120 : 60);
        if (!v && (k === "cert_issuer" || k === "cert_line")) return json({ error: "bad_value", key: k }, 400);
      }
      else if (["free_end_title", "free_end_title_ml"].includes(k)) { v = v.replace(/[<>]/g, "").slice(0, 80).trim(); }
      else if (["app_install_paid_text", "app_install_paid_text_ml", "fb_app_line"].includes(k)) { v = v.replace(/[<>]/g, "").replace(/\r/g, "").slice(0, 300).trim(); }
      else if (["bt_on", "bt_list_on", "bt_unlock_on", "bt_sum_pdf", "bt_remind_on", "bt_new_on", "bt_lab_on", "bt_lab_file_on", "bt_att_on", "bt_att_doubt", "bt_quiz_on", "bt_rec_on", "bt_rec_mail_on"].includes(k)) { if (!["on", "off"].includes(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "bt_quiz_review") { if (!["end", "each", "off"].includes(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "bt_phone") { if (!["required", "optional", "off"].includes(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "bt_admin_tz") { if (!tzOk(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "bt_unlock_slug") { v = slugify(v); }
      else if (["bt_refund", "bt_refund_ml"].includes(k)) { v = v.replace(/[<>]/g, "").replace(/\r/g, "").slice(0, 2000).trim(); if (!v && k === "bt_refund") return json({ error: "bad_value", key: k }, 400); }
      else if (["bt_remind_subject", "bt_new_subject", "bt_rec_subject"].includes(k)) { v = v.replace(/[<>\r\n]/g, " ").slice(0, 150).trim(); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (["bt_remind_body", "bt_new_body", "bt_rec_body"].includes(k)) { v = v.replace(/[<>]/g, "").replace(/\r/g, "").slice(0, 2500).trim(); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "sim_pos") { if (!["video", "end"].includes(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (["sim_label", "sim_label_ml"].includes(k)) { v = v.replace(/[<>\r\n]/g, "").slice(0, 40).trim(); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (["sim_cta_text", "sim_cta_text_ml"].includes(k)) { v = v.replace(/[<>]/g, "").replace(/\r/g, "").slice(0, 300).trim(); }
      else if (["free_end_text", "free_end_text_ml"].includes(k)) { v = v.replace(/[<>]/g, "").slice(0, 400).trim(); }
      else if (k === "fb_style") { if (!["plain", "branded"].includes(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "fb_from") { v = v.replace(/[<>"\r\n]/g, "").slice(0, 60).trim(); }
      else if (k === "nb_subject") { v = v.replace(/[<>\r\n]/g, " ").slice(0, 120).trim(); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "nb_body") { v = String(b[k]).replace(/\r/g, "").replace(/[<>]/g, "").slice(0, 2500).trim(); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "fb_who") { if (!["paid", "all"].includes(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "fb_subject") { v = v.replace(/[<>\r\n]/g, " ").slice(0, 120).trim(); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "fb_body") { v = String(b[k]).replace(/\r/g, "").replace(/[<>]/g, "").slice(0, 2500).trim(); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "inv_sac") { v = v.replace(/\D/g, "").slice(0, 8); }
      else if (k === "inv_prefix") { v = v.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase(); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (["inv_name", "inv_addr", "inv_email", "inv_phone"].includes(k)) { v = v.replace(/[<>]/g, "").slice(0, k === "inv_addr" ? 300 : 120); if (!v) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "google_client_id") { if (v && !/^[\w.-]{5,120}\.apps\.googleusercontent\.com$/.test(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "signup" || k === "trainer_edit") { if (!["on", "off"].includes(v)) return json({ error: "bad_value", key: k }, 400); }
      else if (k === "whatsapp") { v = v.replace(/\D/g, ""); if (v.length < 8 || v.length > 15) return json({ error: "bad_value", key: k, min: 8, max: 15 }, 400); }
      else {
        const n = Number(v), [lo, hi] = LIMITS[k];
        if (!Number.isInteger(n) || n < lo || n > hi) return json({ error: "bad_value", key: k, min: lo, max: hi }, 400);
        v = String(n);
      }
      if (v !== cur[k]) {
        stmts.push(env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)").bind(k, v));
        changed.push(`${k}: ${cur[k]} → ${v}`);
      }
    }
    if (stmts.length) {
      await env.DB.batch(stmts);
      await audit(env, me.id, "settings", null, changed.join("; ").slice(0, 500), ip);
    }
    return json({ ok: true, settings: await getSettings(env) });
  }
  return json({ error: "not_found" }, 404);
}

async function listUsers(env, url, onlyRole) {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 60);
  const role = onlyRole || (ROLES.includes(url.searchParams.get("role")) ? url.searchParams.get("role") : "");
  const page = Math.max(0, num(url.searchParams.get("page"), 0));
  const where = [], args = [];
  if (role) { where.push("role=?"); args.push(role); }
  if (q) { where.push("(email LIKE ? OR lower(name) LIKE ?)"); args.push(`%${q}%`, `%${q}%`); }
  const w = where.length ? "WHERE " + where.join(" AND ") : "";
  const cols = onlyRole ? "id,email,name,created_at,last_login" : "id,email,name,role,status,created_at,last_login,ai_limit";
  const { results } = await env.DB.prepare(`SELECT ${cols} FROM users ${w} ORDER BY id DESC LIMIT 50 OFFSET ?`)
    .bind(...args, page * 50).all();
  return json({ items: results || [], page, more: (results || []).length === 50 });
}

// ---------- email ----------
async function sendCode(env, email, code, mins, app, logo) {
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0B1F4B">
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr>
<td style="padding-right:10px"><img src="${esc(logo || DEFAULTS.logo_url)}" width="44" height="44" alt="Cyber Kalari" style="display:block;border-radius:50%;background:#071533"></td>
<td><span style="font-size:22px;font-weight:bold;color:#0B1F4B">${esc(app)}</span></td></tr></table>
<p>Your login code / നിങ്ങളുടെ login code:</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:8px;background:#EAF1FF;padding:14px;text-align:center;border-radius:8px">${code}</p>
<p>This code works for ${mins} minutes. Do not share it with anyone.<br>
ഈ code ${mins} മിനിറ്റ് മാത്രം പ്രവർത്തിക്കും. ആരുമായും share ചെയ്യരുത്.</p>
<p style="color:#666;font-size:13px">If you did not ask for this, you can ignore this email.<br>
നിങ്ങൾ ചോദിച്ചതല്ലെങ്കിൽ ഈ email ഒഴിവാക്കാം.</p>
<p style="color:#666;font-size:13px">Cyber Kalari · support@cyberkalari.com</p></div>`;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.MAIL_FROM || "Cyber Kalari Learn <learn@cyberkalari.com>",
        to: [email],
        reply_to: env.REPLY_TO || "support@cyberkalari.com",
        subject: `${code} is your ${app} login code`,
        html,
        text: `Your ${app} login code: ${code}\nValid for ${mins} minutes. Do not share it.`,
      }),
    });
    if (!r.ok) console.error("resend", r.status, await r.text().catch(() => ""));
    return r.ok;
  } catch (e) { console.error("resend fail", e); return false; }
}

// ---------- helpers ----------
async function audit(env, uid, action, target, detail, ip) {
  await env.DB.prepare("INSERT INTO audit(ts,user_id,action,target,detail,ip) VALUES(?,?,?,?,?,?)")
    .bind(Date.now(), uid || null, action, target || null, detail || null, ip || null).run();
}
async function rateOk(env, k, max, now) {
  const r = await env.DB.prepare("SELECT n,start FROM rl WHERE k=?").bind(k).first();
  if (!r || now - r.start >= 3600e3) {
    await env.DB.prepare("INSERT OR REPLACE INTO rl(k,n,start) VALUES(?,1,?)").bind(k, now).run();
    return true;
  }
  if (r.n >= max) return false;
  await env.DB.prepare("UPDATE rl SET n=n+1 WHERE k=?").bind(k).run();
  return true;
}
function corsHeaders(origin, env) {
  const extra = String(env.EXTRA_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ok = BASE_ORIGINS.includes(origin) || extra.includes(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return ok ? {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET,POST,PUT,HEAD,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-PDF-Marks,X-PDF-WM-Places",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  } : { "Vary": "Origin" };
}
// ---------------------------------------------------------------- GST invoice (issued only when a buyer asks)
// Shared by ck-store and ck-learn. Amounts are in paise. The price is GST-inclusive (18%).
const INV_STATES = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh",
  "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
  "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep",
  "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana",
  "37": "Andhra Pradesh", "38": "Ladakh", "96": "Outside India",
};
const INV_DEFAULTS = {
  on: "on", name: "Dhanu Global Enterprises", addr: "Kareepra, Kollam, Kerala – 691509", gstin: "32BPMPT3394E1ZM",
  email: "support@cyberkalari.com", phone: "+91 83048 80336", sac: "999293", rate: 18,
};
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
// Indian financial year (April-March, India time), e.g. "26-27"
function invFY(ts) {
  const d = new Date(ts + 5.5 * 3600e3), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const s = m >= 3 ? y : y - 1;
  return String(s % 100).padStart(2, "0") + "-" + String((s + 1) % 100).padStart(2, "0");
}
function invRs(p) { return (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function invWords(paise) {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen",
    "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = n => n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? " " + a[n % 10] : "");
  const three = n => (n >= 100 ? a[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " : "") : "") + (n % 100 ? two(n % 100) : "");
  const words = n => {
    if (!n) return "Zero";
    const parts = [], cr = Math.floor(n / 1e7), lk = Math.floor(n / 1e5) % 100, th = Math.floor(n / 1e3) % 100, rest = n % 1000;
    if (cr) parts.push(words(cr) + " Crore"); if (lk) parts.push(two(lk) + " Lakh"); if (th) parts.push(two(th) + " Thousand"); if (rest) parts.push(three(rest));
    return parts.join(" ");
  };
  const r = Math.floor(paise / 100), p = paise % 100;
  return "Rupees " + words(r) + (p ? " and " + two(p) + " Paise" : "") + " Only";
}
// Split a GST-inclusive total into taxable value and tax; intra-state = CGST + SGST, otherwise IGST.
function invTax(total, rate, sellerState, buyerState) {
  const taxable = Math.round(total * 100 / (100 + rate)), tax = total - taxable;
  const intra = sellerState === buyerState;
  const cgst = intra ? Math.round(tax / 2) : 0;
  return { taxable, tax, intra, cgst, sgst: intra ? tax - cgst : 0, igst: intra ? 0 : tax };
}
// invoice page: only the "Print / Save as PDF" button may run (its exact onclick is allowed by hash)
const INV_CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-hashes' 'sha256-MguIPR6qNR8D3B+eAlK+bIRTZe8t3wkOY4B/56Me9FU='; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function invEsc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
// The printable invoice page (A4). "Print / Save as PDF" uses the browser's own print.
function invoiceHtml(inv) {
  const s = inv.seller, bu = inv.buyer, sellerState = s.gstin.slice(0, 2);
  const x = invTax(inv.total, inv.rate, sellerState, bu.state), E = invEsc;
  const d = new Date(inv.at + 5.5 * 3600e3).toISOString().slice(0, 10).split("-").reverse().join("-");
  const st = c => `${E(INV_STATES[c] || c)} (${E(c)})`;
  const row = (k, v) => `<tr><td>${k}</td><td class="r">₹ ${invRs(v)}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Tax Invoice ${E(inv.no)}</title><style>
body{font:13px/1.5 Arial,Helvetica,sans-serif;color:#111;margin:0;background:#eef1f5}
.pg{max-width:780px;margin:18px auto;background:#fff;padding:32px 36px;border:1px solid #d5dbe3}
h1{font-size:20px;margin:0;letter-spacing:.06em}.top{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid #0B7F85;padding-bottom:12px}
.muted{color:#555}.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:16px 0}
.box{border:1px solid #d5dbe3;border-radius:6px;padding:10px 12px}.box b.h{display:block;font-size:11px;letter-spacing:.06em;color:#0B7F85;margin-bottom:4px}
table{width:100%;border-collapse:collapse}th,td{padding:7px 8px;border:1px solid #d5dbe3;vertical-align:top;text-align:left}
th{background:#f3f6f9;font-size:12px}.r{text-align:right;white-space:nowrap}.tot td{font-weight:bold;background:#f3f6f9}
.sum{width:55%;margin-left:auto;margin-top:10px}.btns{max-width:780px;margin:12px auto 0;text-align:right}
.btns button{font:bold 14px Arial;padding:10px 16px;border:0;border-radius:8px;background:#0B7F85;color:#fff;cursor:pointer}
.foot{margin-top:22px;display:flex;justify-content:space-between;gap:20px;font-size:12px}
@media print{body{background:#fff}.pg{margin:0;border:0;padding:0}.btns{display:none}}
@media (max-width:600px){.pg{padding:18px}.grid{grid-template-columns:1fr}.sum{width:100%}}
</style></head><body><div class="btns"><button onclick="window.print()">Print / Save as PDF</button></div><div class="pg">
<div class="top"><div><h1>TAX INVOICE</h1><div class="muted">Original for recipient</div></div>
<div style="text-align:right"><b>${E(s.name)}</b><br>${E(s.addr)}<br>GSTIN: <b>${E(s.gstin)}</b><br>State: ${st(sellerState)}<br>${E(s.email)} · ${E(s.phone)}</div></div>
<div class="grid"><div class="box"><b class="h">BILL TO</b><b>${E(bu.company || bu.name)}</b>${bu.company && bu.name ? "<br>Attn: " + E(bu.name) : ""}
${bu.addr ? "<br>" + E(bu.addr).replace(/\n/g, "<br>") : ""}<br>State: ${st(bu.state)}${bu.gstin ? "<br>GSTIN: <b>" + E(bu.gstin) + "</b>" : ""}${bu.email ? "<br>" + E(bu.email) : ""}</div>
<div class="box"><b class="h">INVOICE DETAILS</b>Invoice no: <b>${E(inv.no)}</b><br>Invoice date: ${d}<br>Place of supply: ${st(bu.state)}<br>Payment ref: ${E(inv.ref)}${inv.order ? "<br>Order: " + E(inv.order) : ""}<br>Reverse charge: No</div></div>
<table><tr><th>#</th><th>Description</th><th>SAC</th><th class="r">Qty</th><th class="r">Taxable value</th></tr>
<tr><td>1</td><td>${E(inv.item)}</td><td>${E(inv.sac)}</td><td class="r">1</td><td class="r">₹ ${invRs(x.taxable)}</td></tr></table>
<table class="sum">${row("Taxable value", x.taxable)}${x.intra ? row(`CGST @ ${inv.rate / 2}%`, x.cgst) + row(`SGST @ ${inv.rate / 2}%`, x.sgst) : row(`IGST @ ${inv.rate}%`, x.igst)}
<tr class="tot"><td>Total (incl. GST)</td><td class="r">₹ ${invRs(inv.total)}</td></tr></table>
<p><b>Amount in words:</b> ${invWords(inv.total)}</p><p class="muted">Paid online${inv.ref ? " (" + E(inv.ref) + ")" : ""}. Price is inclusive of GST.</p>
<div class="foot"><div class="muted">This is a computer-generated invoice.</div><div style="text-align:right">For <b>${E(s.name)}</b><br><br>Authorised signatory</div></div>
</div></body></html>`;
}
function invoiceMailHtml(inv, link) {
  const E = invEsc;
  return `<div style="font:15px/1.6 Arial,sans-serif;color:#14213D;max-width:520px"><p>Hi ${E(inv.buyer.name || "")},</p>
<p>Here is your GST tax invoice <b>${E(inv.no)}</b> for <b>${E(inv.item)}</b> (₹${invRs(inv.total)} incl. GST).</p>
<p><a href="${link}" style="display:inline-block;background:#0B7F85;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">View invoice</a></p>
<p style="font-size:13px;color:#55657F">Open it and use "Print / Save as PDF" to keep a copy.<br>Invoice തുറന്ന് "Print / Save as PDF" ഉപയോഗിച്ച് save ചെയ്യാം.</p>
<p style="font-size:13px;color:#55657F">${E(inv.seller.name)} · GSTIN ${E(inv.seller.gstin)} · ${E(inv.seller.email)}</p></div>`;
}
// Validate the buyer details typed by admin (or taken from the buyer's request).
function invBuyer(d) {
  const c = (v, n) => String(v || "").replace(/[\u0000-\u0009\u000b-\u001f<>]/g, " ").trim().slice(0, n);
  const b = { name: c(d.name, 80), state: String(d.state || ""), gstin: c(d.gstin, 15).toUpperCase(), company: c(d.company, 100), addr: c(d.addr, 300), email: c(d.email, 120) };
  const bad = [];
  if (!b.name && !b.company) bad.push("name");
  if (!INV_STATES[b.state]) bad.push("state");
  if (b.gstin) {
    if (!GSTIN_RE.test(b.gstin)) bad.push("gstin");
    else if (b.gstin.slice(0, 2) !== b.state) bad.push("gstin_state");
    if (!b.company) bad.push("company");
    if (!b.addr) bad.push("addr");
  }
  return { b, bad };
}

async function adminInvoice(req, env, me, ip) {
  const s = await getSettings(env);
  if (s.inv_on === "off") return json({ error: "inv_off" }, 403);
  const b = await body(req);
  const o = await env.DB.prepare("SELECT o.*, c.title course, (SELECT b.name FROM batches b WHERE b.id=o.batch_id) batch FROM orders o LEFT JOIN courses c ON c.id=o.course_id WHERE o.id=?").bind(String(b.order_id || "")).first();
  if (!o) return json({ error: "not_found" }, 404);
  if (o.status !== "paid") return json({ error: "not_paid" }, 400);
  const old = await env.DB.prepare("SELECT no,token FROM invoices WHERE order_id=?").bind(o.id).first();
  if (old) return json({ error: "inv_exists", no: old.no, token: old.token }, 409);
  const v = invBuyer({ ...b, email: b.email || o.email });
  if (v.bad.length) return json({ error: "bad_value", fields: v.bad }, 400);
  const at = Date.now(), fy = invFY(at), k = `${s.inv_prefix}:${fy}`;
  const seq = await env.DB.prepare("INSERT INTO inv_seq(k,n) VALUES(?,1) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n").bind(k).first();
  const token = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
  const inv = { no: `${s.inv_prefix}/${fy}/${String(seq.n).padStart(4, "0")}`, token, at, ref: o.payment_id || "", order: o.id,
    item: o.batch ? `${o.batch} - live online batch (Cക Learn)` : `${o.course || "Online course"} - online course (Cക Learn), 1 year access`, sac: s.inv_sac, rate: 18, total: o.amount,
    seller: { name: s.inv_name, addr: s.inv_addr, gstin: s.inv_gstin, email: s.inv_email, phone: s.inv_phone }, buyer: v.b };
  await env.DB.prepare("INSERT INTO invoices(no,token,order_id,at,data) VALUES(?,?,?,?,?)").bind(inv.no, token, o.id, at, JSON.stringify(inv)).run();
  await audit(env, me.id, "invoice", o.email, `${inv.no} · ${o.payment_id || o.id}`, ip);
  return json({ ok: true, no: inv.no, token, link: `${new URL(req.url).origin}/inv/${token}` });
}
function json(o, status = 200, extra = {}) {
  return new Response(JSON.stringify(o), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}
async function body(req) {
  if ((Number(req.headers.get("content-length")) || 0) > 20000) return {};
  try { const b = await req.json(); return b && typeof b === "object" ? b : {}; } catch (_) { return {}; }
}
function pub(u) {
  return { id: u.id, email: u.email, name: u.name, role: u.role, created_at: u.created_at };
}
function adminEmail(env) { return cleanEmail(env.ADMIN_EMAIL || "") || ""; }
function cleanEmail(e) {
  e = String(e || "").trim().toLowerCase();
  return e.length <= 120 && /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/.test(e) ? e : null;
}
function cleanName(n) { return String(n || "").replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 60); }
function num(v, d) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function sixDigits() {
  const a = new Uint32Array(1); crypto.getRandomValues(a);
  return String(a[0] % 1000000).padStart(6, "0");
}
function randToken() {
  const a = new Uint8Array(32); crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// =====================================================================
// Step 2: courses, modules, lessons, files, enrolments, progress
// =====================================================================
const SLOT_TYPES = {
  video: { exts: ["mp4", "webm", "mov"], types: { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" } },
  pdf: { exts: ["pdf"], types: { pdf: "application/pdf" } },
  pdf_ml: { exts: ["pdf"], types: { pdf: "application/pdf" } },
  lab: { exts: ["pkt", "pka", "zip", "txt", "cfg"], types: { pkt: "application/octet-stream", pka: "application/octet-stream", zip: "application/zip", txt: "text/plain", cfg: "text/plain" } },
};

function canEdit(me, s) { return me.role === "admin" || (me.role === "trainer" && s.trainer_edit === "on"); }
function isStaff(me) { return me.role === "admin" || me.role === "trainer"; }

async function fileSecret(env) {
  let r = await env.DB.prepare("SELECT value FROM settings WHERE key='file_secret'").first();
  if (!r) {
    const v = randToken() + randToken();
    await env.DB.prepare("INSERT OR IGNORE INTO settings(key,value) VALUES('file_secret',?)").bind(v).run();
    r = await env.DB.prepare("SELECT value FROM settings WHERE key='file_secret'").first();
  }
  return r.value;
}
let hmacKey = null, hmacFor = "";
async function sign(env, msg) {
  const sec = await fileSecret(env);
  if (!hmacKey || hmacFor !== sec) {
    hmacKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(sec), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    hmacFor = sec;
  }
  const sig = await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, 32);
}
async function fileUrl(env, base, lessonId, slot, uid, hours) {
  const e = Date.now() + (hours || 6) * 3600e3;
  const s = await sign(env, `${lessonId}|${slot}|${uid}|${e}`);
  return `${base}/api/f/${lessonId}/${slot}?u=${uid}&e=${e}&s=${s}`;
}

// offer is live only between now and its end date, and only if it is lower than the normal price
function offerOf(c, now) {
  const op = Number(c.offer_price) || 0;
  if (!op || op >= c.price || !(c.offer_until > (now || Date.now()))) return null;
  return { price: op, until: c.offer_until, label: c.offer_label || "", label_ml: c.offer_label_ml || "" };
}
function payPrice(c) { const o = offerOf(c); return o ? o.price : c.price; }
// course access period: days > 0 → ends that many days after "from"; 0 → no end date (NULL)
function accessEnd(days, from) { const d = Number(days) || 0; return d > 0 ? from + d * 864e5 : null; }
async function enrolled(env, uid, cid) {
  const r = await env.DB.prepare("SELECT expires FROM enrollments WHERE user_id=? AND course_id=?").bind(uid, cid).first();
  return !!r && (!r.expires || r.expires > Date.now());
}

// ---------- student side ----------
async function courseList(env, me) {
  const staff = isStaff(me);
  const { results } = await env.DB.prepare(
    `SELECT c.id,c.slug,c.title,c.title_ml,c.summary,c.summary_ml,c.access,c.price,c.status,c.access_days,c.offer_price,c.offer_until,c.offer_label,c.offer_label_ml,
       (SELECT COUNT(*) FROM lessons l WHERE l.course_id=c.id AND l.status='published') lessons,
       (SELECT COUNT(*) FROM progress p WHERE p.course_id=c.id AND p.user_id=?) done,
       (SELECT COALESCE(e.expires,0) FROM enrollments e WHERE e.course_id=c.id AND e.user_id=?) en_exp
     FROM courses c ${staff ? "" : "WHERE c.status='published'"} ORDER BY c.sort, c.id`
  ).bind(me.id, me.id).all();
  const now = Date.now();
  return json({ items: (results || []).map(({ en_exp, offer_price, offer_until, offer_label, offer_label_ml, ...c }) => ({ ...c,
    offer: offerOf({ price: c.price, offer_price, offer_until, offer_label, offer_label_ml }, now),
    enrolled: en_exp != null && (en_exp === 0 || en_exp > now),
    access_until: en_exp > now ? en_exp : null, access_ended: en_exp > 0 && en_exp <= now ? en_exp : null })) });
}

async function courseView(env, me, slug) {
  const c = await env.DB.prepare("SELECT * FROM courses WHERE slug=?").bind(slug).first();
  if (!c || (c.status !== "published" && !isStaff(me))) return json({ error: "not_found" }, 404);
  const staff = isStaff(me);
  const enr = await env.DB.prepare("SELECT expires FROM enrollments WHERE user_id=? AND course_id=?").bind(me.id, c.id).first();
  const now = Date.now();
  const isIn = !!enr && (!enr.expires || enr.expires > now);
  const [mods, less, prog] = await env.DB.batch([
    env.DB.prepare("SELECT id,title,title_ml FROM modules WHERE course_id=? ORDER BY sort,id").bind(c.id),
    env.DB.prepare(`SELECT id,module_id,title,title_ml,minutes,preview,status,video_kind,
        (pdf_key<>'' OR pdf_ml_key<>'') has_pdf,(lab_key<>'') has_lab FROM lessons WHERE course_id=? ${staff ? "" : "AND status='published'"} ORDER BY sort,id`).bind(c.id),
    env.DB.prepare("SELECT lesson_id FROM progress WHERE user_id=? AND course_id=?").bind(me.id, c.id),
  ]);
  const done = new Set((prog.results || []).map((r) => r.lesson_id));
  const lessons = (less.results || []).map((l) => ({
    ...l, done: done.has(l.id), locked: false,
  }));
  // free courses: open once the student presses Start (enrolled); preview lessons always open
  for (const l of lessons) l.locked = !(isIn || staff || l.preview);
  const modules = (mods.results || []).map((md) => ({ ...md, lessons: lessons.filter((l) => l.module_id === md.id) }));
  const s = await getSettings(env);
  return json({
    course: { id: c.id, slug: c.slug, title: c.title, title_ml: c.title_ml, summary: c.summary, summary_ml: c.summary_ml, included: c.included || "", included_ml: c.included_ml || "", lang_note: c.lang_note || "", lang_note_ml: c.lang_note_ml || "", refund_note: c.refund_note || "", refund_note_ml: c.refund_note_ml || "", access: c.access, price: c.price, status: c.status, access_days: c.access_days ?? 365, offer: offerOf(c, now) },
    enrolled: isIn, access_until: enr && enr.expires > now ? enr.expires : null, access_ended: enr && enr.expires && enr.expires <= now ? enr.expires : null, modules, total: lessons.filter((l) => l.status === "published").length,
    done: lessons.filter((l) => l.done).length, whatsapp: s.whatsapp,
    pay_on: s.pay_on === "on" && !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET), whatsapp_on: s.whatsapp_on === "on",
  });
}

async function courseEnrollFree(env, me, slug, ip) {
  const c = await env.DB.prepare("SELECT id,access,status FROM courses WHERE slug=?").bind(slug).first();
  if (!c || c.status !== "published") return json({ error: "not_found" }, 404);
  if (c.access !== "free") return json({ error: "paid_course" }, 402);
  await env.DB.prepare("INSERT OR IGNORE INTO enrollments(user_id,course_id,source,created_at) VALUES(?,?,'free',?)").bind(me.id, c.id, Date.now()).run();
  await audit(env, me.id, "enroll_free", slug, null, ip);
  return json({ ok: true });
}

// ---------- browser lab (simulator) ----------
// The admin pastes the lab as JSON on the lesson. Checked on save; sent only with a lesson the person may open.
const SIM_KINDS = ["pc", "laptop", "printer", "server", "switch", "phone", "ap"];
const SIM_IP = /^(\d{1,3}\.){3}\d{1,3}$/;
const BACKUP_SKIP = ["sessions", "login_codes", "rl", "kicked"]; // short-lived sign-in data: not needed in a backup
const BACKUP_MAX_ROWS = 50000;
function simCheck(raw) { // returns { sim: <clean JSON text> } or { error }
  const t = String(raw || "").trim();
  if (!t) return { sim: "" };
  if (t.length > 40000) return { error: "sim_too_long" };
  let o; try { o = JSON.parse(t); } catch (_) { return { error: "sim_bad_json" }; }
  if (!o || typeof o !== "object" || !o.dev || typeof o.dev !== "object" || !Array.isArray(o.steps) || !o.steps.length) return { error: "sim_bad_shape" };
  const ks = Object.keys(o.dev);
  if (ks.length < 2 || ks.length > 12) return { error: "sim_bad_shape" };
  for (const k of ks) { const d = o.dev[k]; if (!/^[a-z0-9]{1,12}$/.test(k) || !d || !SIM_KINDS.includes(d.kind) || typeof d.name !== "string") return { error: "sim_bad_device", key: k }; }
  if (!o.start || !o.dev[o.start]) return { error: "sim_bad_shape" };
  for (const st of o.steps) {
    const d = st && st.do; if (!d || !(d.ping || d.pingip || d.cable || d.cmd || d.set || d.tracert || d.nslookup)) return { error: "sim_bad_step" };
    if (d.ping && !(Array.isArray(d.ping) && o.dev[d.ping[0]] && o.dev[d.ping[1]])) return { error: "sim_bad_step" };
    if (d.pingip && !(Array.isArray(d.pingip) && o.dev[d.pingip[0]] && SIM_IP.test(String(d.pingip[1])))) return { error: "sim_bad_step" };
    if (d.tracert && !(Array.isArray(d.tracert) && o.dev[d.tracert[0]] && SIM_IP.test(String(d.tracert[1])))) return { error: "sim_bad_step" };
    if (d.nslookup && !(Array.isArray(d.nslookup) && o.dev[d.nslookup[0]] && typeof d.nslookup[1] === "string")) return { error: "sim_bad_step" };
    if (d.set && (!o.dev[d.set] || (d.reach && !o.dev[d.reach]))) return { error: "sim_bad_step" };
    if (d.cable && !o.dev[d.cable]) return { error: "sim_bad_step" };
    if (st.on && !o.dev[st.on]) return { error: "sim_bad_step" };
  }
  return { sim: JSON.stringify(o) };
}
function simOut(s, l) { if (s.sim_on !== "on" || !l.sim) return null; try { const o = JSON.parse(l.sim); if (!o.label) o.label = { en: s.sim_label, ml: s.sim_label_ml }; if (o.pos !== "video" && o.pos !== "end") o.pos = s.sim_pos === "end" ? "end" : "video"; return o; } catch (_) { return null; } }
function simCta(s) { return s.sim_cta_on === "on" ? { text: s.sim_cta_text, text_ml: s.sim_cta_text_ml } : null; }

// ---------- free lesson without login ----------
async function freeInfo(env, s, c, count) { // what the buy card needs: price, live offer, lesson count, texts
  const n = count != null ? { n: count } : await env.DB.prepare("SELECT COUNT(*) n FROM lessons WHERE course_id=? AND status='published'").bind(c.id).first();
  const o = offerOf(c);
  return { slug: c.slug, title: c.title, title_ml: c.title_ml || "", count: n ? n.n : 0, access: c.access, price: c.price, offer: o, pay_price: o ? o.price : c.price,
    access_days: c.access_days, pay_on: s.pay_on === "on" && !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET),
    end: s.free_end_on === "on" ? { title: s.free_end_title, title_ml: s.free_end_title_ml, text: s.free_end_text, text_ml: s.free_end_text_ml } : null };
}
// Free lesson without login: the page people open from Instagram, so it must be fast.
// One database round trip (all reads in one batch), then the answer is kept for FREE_CACHE_S seconds:
// in this Worker's memory and in Cloudflare's cache, so most visitors don't touch the database at all.
// Admin changes (lesson, course, settings) clear the memory copy here; other copies refresh within FREE_CACHE_S.
const FREE_CACHE_S = 60;
const freeMemo = new Map();
function freeCacheDrop(env, ctx) {
  freeMemo.clear();
  let cache = null; try { cache = caches.default; } catch (_) { return; }
  const job = env.DB.prepare("SELECT slug FROM courses").all().then((r) => Promise.all((r.results || []).map((x) => cache.delete(freeCacheKey(x.slug))))).catch(() => {});
  if (ctx && ctx.waitUntil) ctx.waitUntil(job);
}
function freeCacheKey(slug) { return new Request("https://ck-learn-cache.invalid/free/" + slug); }
async function freeLesson(env, slug, ip, ctx) {
  const now = Date.now(), hit = freeMemo.get(slug);
  if (hit && now - hit.at < FREE_CACHE_S * 1000) return json(hit.body, hit.status, { "x-free-cache": "mem" });
  let cache = null; try { cache = caches.default; } catch (_) { cache = null; }
  if (cache) { try { const c = await cache.match(freeCacheKey(slug)); if (c) { const b = await c.json(); freeMemo.set(slug, { at: now, body: b.body, status: b.status }); return json(b.body, b.status, { "x-free-cache": "edge" }); } } catch (_) {} }
  // rate limit (300 an hour per IP) counted inside the same batch, only when the database is asked
  const rk = "fl:" + (ip || "-");
  const [, rlr, st, cr, lr, nr] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO rl(k,n,start) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET
      n = CASE WHEN ?2 - start >= 3600000 THEN 1 ELSE n + 1 END, start = CASE WHEN ?2 - start >= 3600000 THEN ?2 ELSE start END`).bind(rk, now),
    env.DB.prepare("SELECT n FROM rl WHERE k=?").bind(rk),
    env.DB.prepare("SELECT key,value FROM settings"),
    env.DB.prepare("SELECT * FROM courses WHERE slug=? AND status='published'").bind(slug),
    env.DB.prepare(`SELECT l.* FROM lessons l JOIN modules m ON m.id=l.module_id JOIN courses c ON c.id=l.course_id
      WHERE c.slug=? AND c.status='published' AND l.status='published' AND l.preview=1 ORDER BY m.sort,m.id,l.sort,l.id LIMIT 1`).bind(slug),
    env.DB.prepare("SELECT COUNT(*) n FROM lessons l JOIN courses c ON c.id=l.course_id WHERE c.slug=? AND l.status='published'").bind(slug),
  ]);
  if (ip && (((rlr.results || [])[0] || {}).n || 0) > 300) return json({ error: "too_many" }, 429);
  const s = { ...DEFAULTS }; for (const r of st.results || []) if (r.key in DEFAULTS) s[r.key] = r.value;
  const c = (cr.results || [])[0], l = (lr.results || [])[0], n = ((nr.results || [])[0] || {}).n || 0;
  let body, status = 200;
  if (s.free_guest_on !== "on") { body = { error: "free_off" }; status = 404; }
  else if (!c) { body = { error: "not_found" }; status = 404; }
  else if (!l) { body = { error: "no_free_lesson" }; status = 404; }
  else {
    const out = { id: l.id, title: l.title, title_ml: l.title_ml, body: l.body, body_ml: l.body_ml, minutes: l.minutes,
      revision: l.revision || "", revision_ml: l.revision_ml || "", video: null };
    if (l.video_kind === "youtube" && l.video_ref) out.video = { kind: "youtube", id: l.video_ref };
    if (l.video_kind === "r2" && l.video_ref) out.video = { kind: "r2", url: await fileUrl(env, BASE_URL(env), l.id, "video", "g", num(s.link_hours, 6)) };
    if (s.free_files_login === "on") out.files = { pdf: !!l.pdf_key, pdf_ml: !!l.pdf_ml_key, lab: !!l.lab_key }; // names only: the files open after a free login
    const sm = simOut(s, l); if (sm) { out.sim = sm; out.sim_cta = simCta(s); }
    body = { lesson: out, course: await freeInfo(env, s, c, n) }; // notes PDFs and labs stay behind login (they carry the buyer's watermark)
  }
  freeMemo.set(slug, { at: now, body, status });
  if (cache) { const put = cache.put(freeCacheKey(slug), new Response(JSON.stringify({ body, status }), { headers: { "content-type": "application/json", "cache-control": "max-age=" + FREE_CACHE_S } })).catch(() => {}); if (ctx && ctx.waitUntil) ctx.waitUntil(put); }
  return json(body, status, { "x-free-cache": "miss" });
}
// Test orders: marked by the admin, or (if switched on) made by staff accounts or below a small amount.
// They stay in the database and on invoices; only the sales counts leave them out. Real buyers are never touched.
function testSql(s, o = "o", u = "u") {
  const parts = [`${o}.test=1`];
  if (s.test_staff_on !== "off") parts.push(`COALESCE(${u}.role,'') IN ('admin','trainer')`);
  const max = Number(s.test_max_rupees) || 0; if (max > 0) parts.push(`${o}.amount < ${Math.round(max * 100)}`);
  return "(" + parts.join(" OR ") + ")";
}
async function freeEvent(req, env, ip) {
  const b = await body(req);
  const ev = String(b.ev || ""), vid = String(b.vid || ""), lid = Number(b.lesson) || 0;
  if (!["view", "start", "end", "buy", "login", "notes", "lab"].includes(ev) || !/^[a-z0-9]{12,32}$/.test(vid) || !lid) return json({ error: "bad_input" }, 400);
  if (ip && !(await rateOk(env, "fe:" + ip, 200, Date.now()))) return json({ error: "too_many" }, 429);
  const l = await env.DB.prepare("SELECT l.preview, l.status, c.status cs FROM lessons l JOIN courses c ON c.id=l.course_id WHERE l.id=?").bind(lid).first();
  if (!l || !l.preview || l.status !== "published" || l.cs !== "published") return json({ error: "not_found" }, 404);
  await env.DB.prepare("INSERT OR IGNORE INTO free_events(day,lesson_id,ev,vid) VALUES(?,?,?,?)").bind(aiDay(), lid, ev, vid).run(); // one count per browser per day
  return json({ ok: true });
}
async function freeStats(env, cid, days) {
  days = Math.max(1, Math.min(90, days || 14));
  const dayOf = (t) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
  const now = Date.now(), list = []; for (let i = 0; i < days; i++) list.push(dayOf(now - i * 864e5));
  const from = list[list.length - 1], fromTs = Date.parse(from + "T00:00:00+05:30");
  const sS = await getSettings(env), noTest = sS.test_hide_on !== "off" ? `AND NOT ${testSql(sS)}` : "";
  const [ev, sales, users] = await env.DB.batch([
    env.DB.prepare(`SELECT e.day, e.ev, COUNT(DISTINCT e.vid) n FROM free_events e JOIN lessons l ON l.id=e.lesson_id WHERE l.course_id=? AND e.day>=? GROUP BY e.day, e.ev`).bind(cid, from),
    env.DB.prepare(`SELECT o.created_at FROM orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.course_id=? AND o.batch_id IS NULL AND o.status='paid' AND o.created_at>=? ${noTest}`).bind(cid, fromTs),
    env.DB.prepare("SELECT created_at FROM users WHERE created_at>=? AND role='student'").bind(fromTs),
  ]);
  const rows = {}; list.forEach((d) => rows[d] = { day: d, view: 0, start: 0, end: 0, notes: 0, lab: 0, buy: 0, login: 0, signups: 0, sales: 0 });
  for (const r of ev.results || []) if (rows[r.day]) rows[r.day][r.ev] = r.n;
  for (const r of sales.results || []) { const d = dayOf(r.created_at); if (rows[d]) rows[d].sales++; }
  for (const r of users.results || []) { const d = dayOf(r.created_at); if (rows[d]) rows[d].signups++; }
  const out = list.map((d) => rows[d]), tot = { view: 0, start: 0, end: 0, notes: 0, lab: 0, buy: 0, login: 0, signups: 0, sales: 0 };
  out.forEach((r) => Object.keys(tot).forEach((k) => tot[k] += r[k]));
  return json({ days: out, total: tot });
}
async function lessonView(env, me, id) {
  const l = await env.DB.prepare("SELECT l.*, c.slug, c.status cstatus, c.access FROM lessons l JOIN courses c ON c.id=l.course_id WHERE l.id=?").bind(id).first();
  const staff = isStaff(me);
  if (!l || (!staff && (l.status !== "published" || l.cstatus !== "published"))) return json({ error: "not_found" }, 404);
  if (!staff && !l.preview && !(await enrolled(env, me.id, l.course_id))) return json({ error: "locked", slug: l.slug }, 403);
  const base = BASE_URL(env);
  const sL = await getSettings(env), H = num(sL.link_hours, 6);
  const [order, prog] = await env.DB.batch([
    env.DB.prepare(`SELECT l.id FROM lessons l JOIN modules m ON m.id=l.module_id WHERE l.course_id=? ${staff ? "" : "AND l.status='published'"} ORDER BY m.sort,m.id,l.sort,l.id`).bind(l.course_id),
    env.DB.prepare("SELECT 1 d FROM progress WHERE user_id=? AND lesson_id=?").bind(me.id, id),
  ]);
  const ids = (order.results || []).map((r) => r.id), i = ids.indexOf(id);
  const out = {
    id: l.id, course_id: l.course_id, slug: l.slug, title: l.title, title_ml: l.title_ml, body: l.body, body_ml: l.body_ml,
    minutes: l.minutes, status: l.status, done: !!(prog.results || []).length,
    prev: i > 0 ? ids[i - 1] : null, next: i >= 0 && i < ids.length - 1 ? ids[i + 1] : null,
    video: null, pdf: null, lab: null,
    revision: l.revision || "", revision_ml: l.revision_ml || "", note: null,
  };
  const s0 = await getSettings(env);
  if (s0.notes_on === "on") {
    const n = await env.DB.prepare("SELECT text FROM notes WHERE user_id=? AND lesson_id=?").bind(me.id, id).first();
    out.note = n ? n.text : "";
  }
  if (l.video_kind === "youtube" && l.video_ref) out.video = { kind: "youtube", id: l.video_ref };
  if (l.video_kind === "r2" && l.video_ref) out.video = { kind: "r2", url: await fileUrl(env, base, id, "video", me.id, H) };
  if (l.pdf_key) out.pdf = { name: l.pdf_name, url: await fileUrl(env, base, id, "pdf", me.id, H) };
  if (l.pdf_ml_key) out.pdf_ml = { name: l.pdf_ml_name, url: await fileUrl(env, base, id, "pdf_ml", me.id, H) };
  if (l.lab_key) out.lab = { name: l.lab_name, url: await fileUrl(env, base, id, "lab", me.id, H) };
  if (out.video && sL.watermark_on === "on") out.wm = me.email;
  const sm = simOut(sL, l); if (sm) out.sim = sm;
  if (l.preview && !staff && !(await enrolled(env, me.id, l.course_id))) { // a free lesson for someone who hasn't bought: buy card info
    const c = await env.DB.prepare("SELECT * FROM courses WHERE id=?").bind(l.course_id).first();
    out.free = await freeInfo(env, sL, c);
    if (out.sim) out.sim_cta = simCta(sL);
  }
  return json({ lesson: out });
}
function BASE_URL(env) { return (env.API_BASE || "https://ck-learn.kalaricyber.workers.dev").replace(/\/$/, ""); }

async function lessonDone(req, env, me, id) {
  const l = await env.DB.prepare("SELECT id,course_id,preview FROM lessons WHERE id=?").bind(id).first();
  if (!l) return json({ error: "not_found" }, 404);
  if (!isStaff(me) && !l.preview && !(await enrolled(env, me.id, l.course_id))) return json({ error: "locked" }, 403);
  const b = await body(req);
  if (b.done === false) await env.DB.prepare("DELETE FROM progress WHERE user_id=? AND lesson_id=?").bind(me.id, id).run();
  else await env.DB.prepare("INSERT OR IGNORE INTO progress(user_id,lesson_id,course_id,done_at) VALUES(?,?,?,?)").bind(me.id, id, l.course_id, Date.now()).run();
  return json({ ok: true, done: b.done !== false });
}

async function serveFile(req, env, url, id, slot) {
  const u = url.searchParams.get("u"), e = Number(url.searchParams.get("e")), s = url.searchParams.get("s") || "";
  if (!u || !e || e < Date.now()) return new Response("Link expired. Open the lesson again.", { status: 403 });
  if ((await sign(env, `${id}|${slot}|${u}|${e}`)) !== s) return new Response("Bad link", { status: 403 });
  let usr;
  if (u === "g") { // guest link: only the video of a published free lesson, while free lessons without login are on
    const gl = await env.DB.prepare("SELECT l.preview, l.status, c.status cs FROM lessons l JOIN courses c ON c.id=l.course_id WHERE l.id=?").bind(id).first();
    if (slot !== "video" || !gl || !gl.preview || gl.status !== "published" || gl.cs !== "published" || (await getSettings(env)).free_guest_on !== "on") return new Response("Please log in", { status: 403 });
    usr = { role: "guest", status: "active", email: "" };
  } else {
    usr = await env.DB.prepare("SELECT status,role,email FROM users WHERE id=?").bind(Number(u)).first();
    if (!usr || usr.status !== "active") return new Response("Account blocked", { status: 403 });
  }
  if (slot !== "video" && req.method === "GET" && !req.headers.get("range")) {
    const sD = await getSettings(env), lim = num(sD.dl_per_day, 30), day = aiDay();
    if (usr.role !== "admin" && lim > 0) {
      const c = await env.DB.prepare("SELECT COUNT(*) n FROM downloads WHERE user_id=? AND day=?").bind(Number(u), day).first();
      if (c.n >= lim) return new Response("Daily download limit reached. Please try again tomorrow. / ഇന്നത്തെ download limit തീർന്നു. നാളെ ശ്രമിക്കൂ.", { status: 429, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    await env.DB.prepare("INSERT INTO downloads(user_id,lesson_id,slot,day,ts,ip) VALUES(?,?,?,?,?,?)")
      .bind(Number(u), id, slot, day, Date.now(), req.headers.get("CF-Connecting-IP") || null).run();
  }
  const l = await env.DB.prepare("SELECT video_kind,video_ref,pdf_key,pdf_name,pdf_ml_key,pdf_ml_name,lab_key,lab_name FROM lessons WHERE id=?").bind(id).first();
  if (!l) return new Response("Not found", { status: 404 });
  const key = slot === "video" ? (l.video_kind === "r2" ? l.video_ref : "") : l[slot + "_key"];
  if (!key || !env.FILES) return new Response("Not found", { status: 404 });
  if ((slot === "pdf" || slot === "pdf_ml") && req.method === "GET") {
    const fr = await env.DB.prepare("SELECT f.marks, l.course_id FROM files f JOIN lessons l ON l.id=f.lesson_id WHERE f.key=?").bind(key).first();
    if (fr && fr.marks) {
      const whole = await env.FILES.get(key);
      if (!whole) return new Response("Not found", { status: 404 });
      const sP = await getSettings(env);
      let text = "";
      if (sP.pdf_wm_on === "on") {
        let ref = "";
        if (usr.role === "admin" || usr.role === "trainer") ref = "staff copy";
        else {
          const en = await env.DB.prepare("SELECT source FROM enrollments WHERE user_id=? AND course_id=?").bind(Number(u), fr.course_id).first();
          ref = en ? String(en.source).replace(/^razorpay\s+/, "") : "preview";
        }
        text = `Licensed to ${usr.email} | ${ref} | Cyber Kalari - personal use only`;
      }
      const bytes = stampPdf(new Uint8Array(await whole.arrayBuffer()), JSON.parse(fr.marks), text);
      const name = l[slot + "_name"] || "notes.pdf";
      return new Response(bytes, { status: 200, headers: {
        "content-type": "application/pdf", "content-length": String(bytes.length), "cache-control": "private, no-store",
        "x-content-type-options": "nosniff", "content-disposition": `attachment; filename="${name.replace(/[^\w.\- ]/g, "_")}"` } });
    }
  }
  const obj = await env.FILES.get(key, { range: req.headers });
  if (!obj) return new Response("Not found", { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set("etag", obj.httpEtag);
  h.set("accept-ranges", "bytes");
  h.set("cache-control", "private, max-age=3600");
  h.set("x-content-type-options", "nosniff");
  if (slot !== "video") {
    const name = l[slot + "_name"] || "file";
    h.set("content-disposition", `attachment; filename="${name.replace(/[^\w.\- ]/g, "_")}"`);
  }
  let status = 200;
  if (obj.range && req.headers.get("range")) {
    let off = obj.range.offset, len = obj.range.length;
    if (obj.range.suffix !== undefined) { off = obj.size - obj.range.suffix; len = obj.range.suffix; }
    if (off === undefined) off = 0;
    if (len === undefined) len = obj.size - off;
    status = 206;
    h.set("content-range", `bytes ${off}-${off + len - 1}/${obj.size}`);
    h.set("content-length", String(len));
  } else h.set("content-length", String(obj.size));
  return new Response(req.method === "HEAD" ? null : obj.body, { status, headers: h });
}

// ---------- editing ----------
function slugify(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
function txt(v, max) { return String(v == null ? "" : v).replace(/\u0000/g, "").trim().slice(0, max); }

async function staffRoute(req, env, url, me, ip, s) {
  const p = url.pathname, m = req.method, admin = me.role === "admin";
  let mt;
  if (/^\/api\/staff\/(courses\/\d+\/(quiz|quiz\/import|certcfg)|quiz\/\d+)$/.test(p)) {
    const r = await staffQuiz(req, env, url, me, ip, s, p, m);
    if (r) return r;
  }

  if (p === "/api/staff/courses" && m === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM lessons l WHERE l.course_id=c.id) lessons,
        (SELECT COUNT(*) FROM enrollments e WHERE e.course_id=c.id) students FROM courses c ORDER BY c.sort,c.id`).all();
    return json({ items: results || [] });
  }
  if (p === "/api/staff/courses" && m === "POST") {
    if (!admin) return json({ error: "admin_only" }, 403);
    const b = await body(req);
    const title = txt(b.title, 120);
    const slug = slugify(b.slug || title);
    if (!title || !slug) return json({ error: "title_required" }, 400);
    if (await env.DB.prepare("SELECT 1 FROM courses WHERE slug=?").bind(slug).first()) return json({ error: "slug_taken" }, 409);
    const now = Date.now();
    await env.DB.prepare("INSERT INTO courses(slug,title,created_at,updated_at,sort) VALUES(?,?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM courses))").bind(slug, title, now, now).run();
    const c = await env.DB.prepare("SELECT id FROM courses WHERE slug=?").bind(slug).first();
    await audit(env, me.id, "course_add", slug, null, ip);
    return json({ ok: true, id: c.id, slug });
  }
  if ((mt = p.match(/^\/api\/staff\/courses\/(\d+)$/)) && m === "GET") {
    const id = Number(mt[1]);
    const c = await env.DB.prepare("SELECT * FROM courses WHERE id=?").bind(id).first();
    if (!c) return json({ error: "not_found" }, 404);
    const [mods, less] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM modules WHERE course_id=? ORDER BY sort,id").bind(id),
      env.DB.prepare("SELECT id,module_id,title,title_ml,status,preview,minutes,video_kind,(pdf_key<>'') has_pdf,(pdf_ml_key<>'') has_pdf_ml,(lab_key<>'') has_lab FROM lessons WHERE course_id=? ORDER BY sort,id").bind(id),
    ]);
    const L = less.results || [];
    return json({ course: c, modules: (mods.results || []).map((md) => ({ ...md, lessons: L.filter((l) => l.module_id === md.id) })) });
  }
  if ((mt = p.match(/^\/api\/staff\/courses\/(\d+)$/)) && m === "POST") {
    const id = Number(mt[1]);
    const c = await env.DB.prepare("SELECT * FROM courses WHERE id=?").bind(id).first();
    if (!c) return json({ error: "not_found" }, 404);
    const b = await body(req);
    const f = {};
    for (const [k, mx] of [["title", 120], ["title_ml", 160], ["summary", 600], ["summary_ml", 900], ["included", 1500], ["included_ml", 2500], ["refund_note", 800], ["refund_note_ml", 1200], ["lang_note", 160], ["lang_note_ml", 240]]) if (b[k] !== undefined) f[k] = txt(b[k], mx);
    if (f.title === "") return json({ error: "title_required" }, 400);
    for (const [k, mx] of [["offer_label", 40], ["offer_label_ml", 60]]) if (b[k] !== undefined) { if (me.role !== "admin") return json({ error: "admin_only" }, 403); f[k] = txt(b[k], mx).replace(/[<>]/g, ""); }
    if (b.offer_price !== undefined || b.offer_until !== undefined) {
      if (!admin) return json({ error: "admin_only" }, 403);
      if (b.offer_price !== undefined) { const n = Number(b.offer_price || 0); if (!Number.isInteger(n) || n < 0 || n > 200000) return json({ error: "bad_value", key: "offer_price", min: 0, max: 200000 }, 400); f.offer_price = n; }
      if (b.offer_until !== undefined) { // "YYYY-MM-DD" = offer runs to the end of that day, India time; "" = no end date set
        const d = String(b.offer_until || "").trim(), mm = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (d && !mm) return json({ error: "bad_value", key: "offer_until" }, 400);
        f.offer_until = mm ? Date.UTC(+mm[1], +mm[2] - 1, +mm[3], 23, 59, 59) - 5.5 * 3600e3 : 0;
      }
      const price = b.price !== undefined ? Number(b.price) : c.price, op = f.offer_price !== undefined ? f.offer_price : c.offer_price;
      if (op && op >= price) return json({ error: "offer_not_lower" }, 400);
      if (op && !(f.offer_until !== undefined ? f.offer_until : c.offer_until)) return json({ error: "offer_needs_end" }, 400);
    }
    if (b.access !== undefined || b.price !== undefined || b.status !== undefined || b.slug !== undefined || b.access_days !== undefined) {
      if (!admin) return json({ error: "admin_only" }, 403);
      if (b.access !== undefined) { if (!["free", "paid"].includes(b.access)) return json({ error: "bad_value", key: "access" }, 400); f.access = b.access; }
      if (b.access_days !== undefined) { const n = Number(b.access_days); if (!Number.isInteger(n) || n < 0 || n > 3650) return json({ error: "bad_value", key: "access_days", min: 0, max: 3650 }, 400); f.access_days = n; }
      if (b.price !== undefined) { const n = Number(b.price); if (!Number.isInteger(n) || n < 0 || n > 200000) return json({ error: "bad_value", key: "price", min: 0, max: 200000 }, 400); f.price = n; }
      if (b.status !== undefined) { if (!["draft", "published"].includes(b.status)) return json({ error: "bad_value", key: "status" }, 400); f.status = b.status; }
      if (b.slug !== undefined) {
        const sl = slugify(b.slug); if (!sl) return json({ error: "bad_value", key: "slug" }, 400);
        if (sl !== c.slug && await env.DB.prepare("SELECT 1 FROM courses WHERE slug=?").bind(sl).first()) return json({ error: "slug_taken" }, 409);
        f.slug = sl;
      }
    }
    const keys = Object.keys(f).filter((k) => f[k] !== c[k]);
    if (!keys.length) return json({ ok: true, changed: 0 });
    await env.DB.prepare(`UPDATE courses SET ${keys.map((k) => k + "=?").join(",")}, updated_at=? WHERE id=?`).bind(...keys.map((k) => f[k]), Date.now(), id).run();
    await audit(env, me.id, "course_edit", c.slug, keys.map((k) => ["title", "title_ml", "summary", "summary_ml", "included", "included_ml", "refund_note", "refund_note_ml", "lang_note", "lang_note_ml"].includes(k) ? k : `${k}: ${c[k]} → ${f[k]}`).join("; ").slice(0, 400), ip);
    return json({ ok: true, changed: keys.length });
  }
  if ((mt = p.match(/^\/api\/staff\/courses\/(\d+)\/delete$/)) && m === "POST") {
    if (!admin) return json({ error: "admin_only" }, 403);
    const id = Number(mt[1]);
    const [a, b2] = await env.DB.batch([
      env.DB.prepare("SELECT COUNT(*) n FROM modules WHERE course_id=?").bind(id),
      env.DB.prepare("SELECT COUNT(*) n FROM enrollments WHERE course_id=?").bind(id),
    ]);
    if (a.results[0].n || b2.results[0].n) return json({ error: "course_not_empty" }, 400);
    const c = await env.DB.prepare("SELECT slug FROM courses WHERE id=?").bind(id).first();
    await env.DB.batch([env.DB.prepare("DELETE FROM courses WHERE id=?").bind(id), env.DB.prepare("DELETE FROM quiz_q WHERE course_id=?").bind(id)]);
    await audit(env, me.id, "course_delete", c && c.slug, null, ip);
    return json({ ok: true });
  }

  // modules
  if (p === "/api/staff/modules" && m === "POST") {
    const b = await body(req);
    const cid = Number(b.course_id), title = txt(b.title, 120);
    if (!title) return json({ error: "title_required" }, 400);
    if (!(await env.DB.prepare("SELECT 1 FROM courses WHERE id=?").bind(cid).first())) return json({ error: "not_found" }, 404);
    await env.DB.prepare("INSERT INTO modules(course_id,title,title_ml,sort) VALUES(?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM modules WHERE course_id=?))")
      .bind(cid, title, txt(b.title_ml, 160), cid).run();
    return json({ ok: true });
  }
  if ((mt = p.match(/^\/api\/staff\/modules\/(\d+)$/)) && m === "POST") {
    const b = await body(req), title = txt(b.title, 120);
    if (!title) return json({ error: "title_required" }, 400);
    await env.DB.prepare("UPDATE modules SET title=?, title_ml=? WHERE id=?").bind(title, txt(b.title_ml, 160), Number(mt[1])).run();
    return json({ ok: true });
  }
  if ((mt = p.match(/^\/api\/staff\/modules\/(\d+)\/move$/)) && m === "POST") {
    const b = await body(req);
    const md = await env.DB.prepare("SELECT id,course_id FROM modules WHERE id=?").bind(Number(mt[1])).first();
    if (!md) return json({ error: "not_found" }, 404);
    return moveRow(env, "modules", "course_id", md.course_id, md.id, b.dir);
  }
  if ((mt = p.match(/^\/api\/staff\/modules\/(\d+)\/delete$/)) && m === "POST") {
    const id = Number(mt[1]);
    const n = await env.DB.prepare("SELECT COUNT(*) n FROM lessons WHERE module_id=?").bind(id).first();
    if (n.n) return json({ error: "module_not_empty" }, 400);
    await env.DB.prepare("DELETE FROM modules WHERE id=?").bind(id).run();
    return json({ ok: true });
  }

  // lessons
  if (p === "/api/staff/lessons" && m === "POST") {
    const b = await body(req);
    const md = await env.DB.prepare("SELECT id,course_id FROM modules WHERE id=?").bind(Number(b.module_id)).first();
    const title = txt(b.title, 160);
    if (!md) return json({ error: "not_found" }, 404);
    if (!title) return json({ error: "title_required" }, 400);
    await env.DB.prepare("INSERT INTO lessons(module_id,course_id,title,sort,updated_at) VALUES(?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM lessons WHERE module_id=?),?)")
      .bind(md.id, md.course_id, title, md.id, Date.now()).run();
    const l = await env.DB.prepare("SELECT MAX(id) id FROM lessons WHERE module_id=?").bind(md.id).first();
    await audit(env, me.id, "lesson_add", title, null, ip);
    return json({ ok: true, id: l.id });
  }
  if ((mt = p.match(/^\/api\/staff\/lessons\/(\d+)$/)) && m === "GET") {
    const l = await env.DB.prepare("SELECT * FROM lessons WHERE id=?").bind(Number(mt[1])).first();
    if (!l) return json({ error: "not_found" }, 404);
    const fs = await env.DB.prepare("SELECT key,size,(CASE WHEN marks IS NOT NULL AND marks<>'' THEN wm_places ELSE 0 END) AS wm FROM files WHERE lesson_id=?").bind(l.id).all();
    return json({ lesson: l, files: fs.results || [] });
  }
  if ((mt = p.match(/^\/api\/staff\/lessons\/(\d+)$/)) && m === "POST") {
    const id = Number(mt[1]);
    const l = await env.DB.prepare("SELECT * FROM lessons WHERE id=?").bind(id).first();
    if (!l) return json({ error: "not_found" }, 404);
    const b = await body(req);
    const f = {};
    for (const [k, mx] of [["title", 160], ["title_ml", 200], ["body", 20000], ["body_ml", 30000], ["revision", 8000], ["revision_ml", 12000]]) if (b[k] !== undefined) f[k] = txt(b[k], mx);
    if (f.title === "") return json({ error: "title_required" }, 400);
    if (b.minutes !== undefined) { const n = Number(b.minutes); if (!Number.isInteger(n) || n < 0 || n > 600) return json({ error: "bad_value", key: "minutes", min: 0, max: 600 }, 400); f.minutes = n; }
    if (b.preview !== undefined) f.preview = b.preview ? 1 : 0;
    if (b.sim !== undefined) { const r = simCheck(b.sim); if (r.error) return json(r, 400); f.sim = r.sim; }
    if (b.status !== undefined) { if (!["draft", "published"].includes(b.status)) return json({ error: "bad_value", key: "status" }, 400); f.status = b.status; }
    if (b.youtube !== undefined) { // set or clear a YouTube video
      const y = youtubeId(b.youtube);
      if (b.youtube && !y) return json({ error: "bad_youtube" }, 400);
      if (y) { if (l.video_kind === "r2" && l.video_ref) await dropFile(env, l.video_ref); f.video_kind = "youtube"; f.video_ref = y; }
      else if (l.video_kind === "youtube") { f.video_kind = "none"; f.video_ref = ""; }
    }
    if (b.module_id !== undefined) {
      const md = await env.DB.prepare("SELECT id,course_id FROM modules WHERE id=?").bind(Number(b.module_id)).first();
      if (!md || md.course_id !== l.course_id) return json({ error: "bad_value", key: "module_id" }, 400);
      f.module_id = md.id;
    }
    const keys = Object.keys(f).filter((k) => f[k] !== l[k]);
    if (!keys.length) return json({ ok: true, changed: 0 });
    await env.DB.prepare(`UPDATE lessons SET ${keys.map((k) => k + "=?").join(",")}, updated_at=? WHERE id=?`).bind(...keys.map((k) => f[k]), Date.now(), id).run();
    if (keys.includes("status")) await audit(env, me.id, "lesson_" + f.status, l.title, null, ip);
    return json({ ok: true, changed: keys.length });
  }
  if ((mt = p.match(/^\/api\/staff\/lessons\/(\d+)\/move$/)) && m === "POST") {
    const b = await body(req);
    const l = await env.DB.prepare("SELECT id,module_id FROM lessons WHERE id=?").bind(Number(mt[1])).first();
    if (!l) return json({ error: "not_found" }, 404);
    return moveRow(env, "lessons", "module_id", l.module_id, l.id, b.dir);
  }
  if ((mt = p.match(/^\/api\/staff\/lessons\/(\d+)\/delete$/)) && m === "POST") {
    const id = Number(mt[1]);
    const l = await env.DB.prepare("SELECT * FROM lessons WHERE id=?").bind(id).first();
    if (!l) return json({ error: "not_found" }, 404);
    for (const k of [l.video_kind === "r2" ? l.video_ref : "", l.pdf_key, l.pdf_ml_key, l.lab_key]) if (k) await dropFile(env, k);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM lessons WHERE id=?").bind(id),
      env.DB.prepare("DELETE FROM progress WHERE lesson_id=?").bind(id),
    ]);
    await audit(env, me.id, "lesson_delete", l.title, null, ip);
    return json({ ok: true });
  }
  if ((mt = p.match(/^\/api\/staff\/lessons\/(\d+)\/file\/(video|pdf|pdf_ml|lab)$/))) {
    const id = Number(mt[1]), slot = mt[2];
    const l = await env.DB.prepare("SELECT * FROM lessons WHERE id=?").bind(id).first();
    if (!l) return json({ error: "not_found" }, 404);
    if (m === "PUT") return uploadFile(req, env, url, me, ip, s, l, slot);
    if (m === "POST") { // remove
      const col = slot === "video" ? null : slot + "_key";
      const key = slot === "video" ? (l.video_kind === "r2" ? l.video_ref : "") : l[col];
      if (key) await dropFile(env, key);
      if (slot === "video") await env.DB.prepare("UPDATE lessons SET video_kind='none', video_ref='' WHERE id=? AND video_kind='r2'").bind(id).run();
      else await env.DB.prepare(`UPDATE lessons SET ${slot}_key='', ${slot}_name='' WHERE id=?`).bind(id).run();
      await audit(env, me.id, "file_remove", l.title, slot, ip);
      return json({ ok: true });
    }
  }
  if ((mt = p.match(/^\/api\/staff\/lessons\/(\d+)\/ai-notes$/)) && m === "POST") return aiDraftNotes(req, env, me, Number(mt[1]), ip);
  if (p === "/api/staff/storage" && m === "GET") {
    const r = await env.DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(size),0) bytes FROM files").first();
    return json({ files: r.n, bytes: r.bytes, warn_gb: num(s.storage_warn_gb, 8), max_file_mb: num(s.max_file_mb, 50) });
  }
  return json({ error: "not_found" }, 404);
}

async function moveRow(env, table, parentCol, parentId, id, dir) {
  const { results } = await env.DB.prepare(`SELECT id,sort FROM ${table} WHERE ${parentCol}=? ORDER BY sort,id`).bind(parentId).all();
  const rows = results || [];
  const i = rows.findIndex((r) => r.id === id), j = i + (Number(dir) < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= rows.length) return json({ ok: true, moved: false });
  [rows[i], rows[j]] = [rows[j], rows[i]];
  await env.DB.batch(rows.map((r, k) => env.DB.prepare(`UPDATE ${table} SET sort=? WHERE id=?`).bind(k + 1, r.id)));
  return json({ ok: true, moved: true });
}

async function uploadFile(req, env, url, me, ip, s, l, slot) {
  if (!env.FILES) return json({ error: "files_not_bound" }, 500);
  const name = txt(url.searchParams.get("name"), 120).replace(/[\\/]/g, "_");
  const ext = (name.split(".").pop() || "").toLowerCase();
  const spec = SLOT_TYPES[slot];
  if (!name || !spec.exts.includes(ext)) return json({ error: "bad_file_type", allowed: spec.exts }, 400);
  const size = Number(req.headers.get("content-length")) || 0;
  const max = num(s.max_file_mb, 50) * 1024 * 1024;
  if (!size) return json({ error: "empty_file" }, 400);
  if (size > max) return json({ error: "file_too_big", max_mb: num(s.max_file_mb, 50) }, 413);
  const key = `c${l.course_id}/l${l.id}/${slot}-${Date.now().toString(36)}.${ext}`;
  await env.FILES.put(key, req.body, { httpMetadata: { contentType: spec.types[ext] || "application/octet-stream" } });
  const old = slot === "video" ? (l.video_kind === "r2" ? l.video_ref : "") : l[slot + "_key"];
  let marks = null, places = 1;
  if (slot === "pdf" || slot === "pdf_ml") {
    places = Math.max(1, Math.min(9, parseInt(req.headers.get("X-PDF-WM-Places") || "1", 10) || 1));
    try {
      const mk = JSON.parse(req.headers.get("X-PDF-Marks") || "null");
      if (Array.isArray(mk) && mk.length && mk.length <= 3000 && mk.every((n) => Number.isInteger(n) && n > 0 && n + PDF_MARK_LEN < size)) marks = JSON.stringify(mk);
    } catch (_) { marks = null; }
  }
  await env.DB.prepare("INSERT OR REPLACE INTO files(key,size,type,name,lesson_id,uploaded_at,uploaded_by,marks,wm_places) VALUES(?,?,?,?,?,?,?,?,?)")
    .bind(key, size, slot, name, l.id, Date.now(), me.id, marks, marks ? places : 0).run();
  if (slot === "video") await env.DB.prepare("UPDATE lessons SET video_kind='r2', video_ref=?, updated_at=? WHERE id=?").bind(key, Date.now(), l.id).run();
  else await env.DB.prepare(`UPDATE lessons SET ${slot}_key=?, ${slot}_name=?, updated_at=? WHERE id=?`).bind(key, name, Date.now(), l.id).run();
  if (old) await dropFile(env, old);
  await audit(env, me.id, "file_upload", l.title, `${slot}: ${name} (${Math.round(size / 1024)} KB)`, ip);
  const tot = await env.DB.prepare("SELECT COALESCE(SUM(size),0) b FROM files").first();
  return json({ ok: true, key, size, marks: marks ? JSON.parse(marks).length : 0, places: marks ? places : 0, storage_bytes: tot.b, warn: tot.b > num(s.storage_warn_gb, 8) * 1024 ** 3 });
}
async function dropFile(env, key) {
  try { if (env.FILES) await env.FILES.delete(key); } catch (e) { console.error("r2 delete", e); }
  await env.DB.prepare("DELETE FROM files WHERE key=?").bind(key).run();
}
function youtubeId(v) {
  v = String(v || "").trim();
  if (/^[\w-]{11}$/.test(v)) return v;
  const m = v.match(/(?:youtu\.be\/|v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/);
  return m ? m[1] : "";
}

async function adminEnroll(req, env, me, ip) {
  const b = await body(req);
  const email = cleanEmail(b.email), cid = Number(b.course_id);
  if (!email) return json({ error: "bad_email" }, 400);
  const c = await env.DB.prepare("SELECT id,slug,access_days FROM courses WHERE id=?").bind(cid).first();
  if (!c) return json({ error: "not_found" }, 404);
  let u = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
  if (b.extend !== undefined) { // add days to a student's access (from today if it already ended)
    const d = Number(b.extend);
    if (!Number.isInteger(d) || d < 1 || d > 3650) return json({ error: "bad_value", key: "extend", min: 1, max: 3650 }, 400);
    const e = u && await env.DB.prepare("SELECT expires FROM enrollments WHERE user_id=? AND course_id=?").bind(u.id, cid).first();
    if (!e) return json({ error: "not_enrolled" }, 404);
    if (!e.expires) return json({ ok: true, expires: null }); // no end date already
    const ex = Math.max(e.expires, Date.now()) + d * 864e5;
    await env.DB.prepare("UPDATE enrollments SET expires=? WHERE user_id=? AND course_id=?").bind(ex, u.id, cid).run();
    await audit(env, me.id, "access_extend", email, `${c.slug} +${d} days → ${new Date(ex).toISOString().slice(0, 10)}`, ip);
    return json({ ok: true, expires: ex });
  }
  if (b.remove) {
    if (u) await env.DB.prepare("DELETE FROM enrollments WHERE user_id=? AND course_id=?").bind(u.id, cid).run();
    await audit(env, me.id, "unenroll", email, c.slug, ip);
    return json({ ok: true });
  }
  if (!u) { // create the account so the student can log in with this email
    await env.DB.prepare("INSERT INTO users(email,name,role,status,created_at) VALUES(?,?,'student','active',?)").bind(email, cleanName(b.name), Date.now()).run();
    u = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
  }
  const note = txt(b.note, 60) || "admin";
  let days = c.access_days ?? 365;
  if (b.days !== undefined && b.days !== "") { days = Number(b.days); if (!Number.isInteger(days) || days < 0 || days > 3650) return json({ error: "bad_value", key: "days", min: 0, max: 3650 }, 400); }
  const ex = accessEnd(days, Date.now());
  await env.DB.prepare("INSERT OR REPLACE INTO enrollments(user_id,course_id,source,created_at,expires) VALUES(?,?,?,?,?)").bind(u.id, cid, note, Date.now(), ex).run();
  await audit(env, me.id, "enroll", email, `${c.slug} (${note}) ${ex ? "till " + new Date(ex).toISOString().slice(0, 10) : "no end date"}`, ip);
  return json({ ok: true, expires: ex });
}


// =====================================================================
// Step 2b: my notes + AI (Gemini free tier, Cloudflare AI fallback)
// =====================================================================
async function saveNote(req, env, me, id) {
  const s = await getSettings(env);
  if (s.notes_on !== "on") return json({ error: "notes_off" }, 403);
  const l = await env.DB.prepare("SELECT id,course_id,preview FROM lessons WHERE id=?").bind(id).first();
  if (!l) return json({ error: "not_found" }, 404);
  if (!isStaff(me) && !l.preview && !(await enrolled(env, me.id, l.course_id))) return json({ error: "locked" }, 403);
  const b = await body(req);
  const text = txt(b.text, 10000);
  if (!text) await env.DB.prepare("DELETE FROM notes WHERE user_id=? AND lesson_id=?").bind(me.id, id).run();
  else await env.DB.prepare(`INSERT INTO notes(user_id,lesson_id,course_id,text,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(user_id,lesson_id) DO UPDATE SET text=excluded.text, updated_at=excluded.updated_at`).bind(me.id, id, l.course_id, text, Date.now()).run();
  return json({ ok: true });
}
async function courseNotes(env, me, slug) {
  const c = await env.DB.prepare("SELECT id,title,title_ml FROM courses WHERE slug=?").bind(slug).first();
  if (!c) return json({ error: "not_found" }, 404);
  const { results } = await env.DB.prepare(
    `SELECT n.lesson_id, n.text, n.updated_at, l.title, l.title_ml, m.title module FROM notes n
     JOIN lessons l ON l.id=n.lesson_id JOIN modules m ON m.id=l.module_id
     WHERE n.user_id=? AND n.course_id=? ORDER BY m.sort,m.id,l.sort,l.id`).bind(me.id, c.id).all();
  return json({ course: c, items: results || [] });
}

function aiDay() { return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); } // India date
async function aiLimitFor(env, me, s) {
  if (me.role === "admin") return Infinity;
  if (me.ai_limit !== null && me.ai_limit !== undefined) return me.ai_limit;
  return me.role === "trainer" ? num(s.ai_trainer_daily, 30) : num(s.ai_student_daily, 5);
}
async function aiStatus(env, me) {
  const s = await getSettings(env);
  const day = aiDay();
  const r = await env.DB.prepare("SELECT n FROM ai_usage WHERE user_id=? AND day=?").bind(me.id, day).first();
  const lim = await aiLimitFor(env, me, s);
  const on = s.ai_on === "on" && (isStaff(me) || s.ai_student_on === "on") && lim > 0;
  return { on, used: r ? r.n : 0, limit: lim === Infinity ? null : lim };
}
// check + count one AI use. Admin is never limited (but is still counted for the report).
async function aiTake(env, me, s) {
  if (s.ai_on !== "on") return "ai_off";
  if (!isStaff(me) && s.ai_student_on !== "on") return "ai_off";
  const day = aiDay();
  const lim = await aiLimitFor(env, me, s);
  if (me.role !== "admin") {
    if (lim <= 0) return "ai_off";
    const [mine, all] = await env.DB.batch([
      env.DB.prepare("SELECT n FROM ai_usage WHERE user_id=? AND day=?").bind(me.id, day),
      env.DB.prepare("SELECT COALESCE(SUM(a.n),0) n FROM ai_usage a JOIN users u ON u.id=a.user_id WHERE a.day=? AND u.role<>'admin'").bind(day),
    ]);
    if (((mine.results[0] || {}).n || 0) >= lim) return "ai_limit_user";
    if (all.results[0].n >= num(s.ai_daily_total, 200)) return "ai_limit_total";
  }
  await env.DB.prepare(`INSERT INTO ai_usage(user_id,day,n) VALUES(?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET n=n+1`).bind(me.id, day).run();
  return null;
}
async function aiRefund(env, me) {
  await env.DB.prepare("UPDATE ai_usage SET n=MAX(0,n-1) WHERE user_id=? AND day=?").bind(me.id, aiDay()).run();
}

async function aiCall(env, s, prompt, maxTokens, system) {
  const sys = system || "You are a careful IT networking teacher for Cyber Kalari (Kerala and GCC learners). Be accurate. If you are not sure, say so.";
  const tryGemini = async () => {
    if (!env.GEMINI_API_KEY) return { ok: false, detail: "GEMINI_API_KEY not set" };
    const model = s.ai_model || DEFAULTS.ai_model;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: maxTokens },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, detail: `gemini ${r.status}: ${(j.error && j.error.message || "").slice(0, 160)}` };
    const text = ((j.candidates || [])[0] || {}).content;
    const out = text && (text.parts || []).map((x) => x.text || "").join("").trim();
    return out ? { ok: true, text: out, provider: "gemini", model } : { ok: false, detail: "gemini: empty answer" };
  };
  const tryCf = async () => {
    if (!env.AI) return { ok: false, detail: "Cloudflare AI binding not added" };
    const model = s.ai_cf_model || DEFAULTS.ai_cf_model;
    try {
      const r = await env.AI.run(model, { messages: [{ role: "system", content: sys }, { role: "user", content: prompt }], max_tokens: maxTokens });
      const out = (r && (r.response || r.result && r.result.response) || "").trim();
      return out ? { ok: true, text: out, provider: "cloudflare", model } : { ok: false, detail: "cloudflare: empty answer" };
    } catch (e) { return { ok: false, detail: "cloudflare: " + String(e && e.message || e).slice(0, 160) }; }
  };
  try {
    let r = s.ai_provider === "cloudflare" ? await tryCf() : await tryGemini();
    if (!r.ok && s.ai_fallback === "on") {
      const r2 = s.ai_provider === "cloudflare" ? await tryGemini() : await tryCf();
      if (r2.ok) return r2;
      r.detail += " | fallback: " + r2.detail;
    }
    return r;
  } catch (e) { return { ok: false, detail: String(e && e.message || e).slice(0, 200) }; }
}

async function aiDraftNotes(req, env, me, id, ip) {
  const s = await getSettings(env);
  const l = await env.DB.prepare("SELECT title,title_ml,body,body_ml FROM lessons WHERE id=?").bind(id).first();
  if (!l) return json({ error: "not_found" }, 404);
  const b = await body(req);
  const lang = b.lang === "ml" ? "ml" : "en";
  const src = (l.body || "") + (l.body_ml ? "\n\n" + l.body_ml : "");
  if (src.trim().length < 40) return json({ error: "ai_need_text" }, 400);
  const stop = await aiTake(env, me, s);
  if (stop) return json({ error: stop }, 429);
  const prompt = `Lesson title: ${l.title}\n\nLesson text:\n"""\n${src.slice(0, 12000)}\n"""\n\n` +
    (lang === "ml"
      ? "Write short revision notes for this lesson in simple Malayalam. Keep technical words (IP address, subnet, router, VLAN, commands) in English. Use only facts from the lesson text. Format: 5-8 lines starting with \"- \", then a line \"Quick check:\" and 3 short questions with answers. No markdown headings, no tables."
      : "Write short revision notes for this lesson in simple English for beginners. Use only facts from the lesson text. Format: 5-8 lines starting with \"- \", use **bold** for key terms, then a line \"Quick check:\" and 3 short questions with answers. No markdown headings, no tables.");
  const r = await aiCall(env, s, prompt, 900);
  if (!r.ok) { await aiRefund(env, me); console.error("ai draft", r.detail); return json({ error: "ai_failed", detail: r.detail }, 502); }
  await audit(env, me.id, "ai_notes", l.title, `${lang} via ${r.provider}`, ip);
  return json({ ok: true, text: r.text.slice(0, 8000), provider: r.provider });
}

async function explainLesson(req, env, me, id, ip) {
  const s = await getSettings(env);
  const l = await env.DB.prepare("SELECT l.*, c.status cstatus FROM lessons l JOIN courses c ON c.id=l.course_id WHERE l.id=?").bind(id).first();
  if (!l) return json({ error: "not_found" }, 404);
  if (!isStaff(me) && (l.status !== "published" || l.cstatus !== "published")) return json({ error: "not_found" }, 404);
  if (!isStaff(me) && !l.preview && !(await enrolled(env, me.id, l.course_id))) return json({ error: "locked" }, 403);
  const b = await body(req);
  const q = txt(b.question, 400);
  const lang = b.lang === "ml" ? "ml" : "en";
  const src = [l.body, l.body_ml, l.revision, l.revision_ml].filter(Boolean).join("\n\n");
  if (src.trim().length < 40) return json({ error: "ai_need_text" }, 400);
  const stop = await aiTake(env, me, s);
  if (stop) return json({ error: stop }, 429);
  // titles of the other published lessons, so Cya can point to the right one
  let others = "";
  try {
    const rs = await env.DB.prepare("SELECT l.title FROM lessons l JOIN modules m ON m.id=l.module_id WHERE l.course_id=? AND l.status='published' AND l.id<>? ORDER BY m.sort, l.sort").bind(l.course_id, id).all();
    const list = (rs.results || []).map((x, i) => "- " + x.title).slice(0, 60).join("\n");
    if (list) others = `\n\nOther lessons in this course:\n${list}`;
  } catch (e) {}
  // only lesson text and the question are sent — never the student's name or email
  const prompt = `Lesson title: ${l.title}\n\nLesson text:\n"""\n${src.slice(0, 12000)}\n"""${others}\n\n` +
    (q ? (s.ai_lesson_only === "off"
          ? `Student question: ${q}\n\nAnswer the question, using the lesson text first. Keep to beginner networking. If unsure, say so. Do not promise trainer help or answers by WhatsApp.`
          : `Student question: ${q}\n\nAnswer ONLY from the lesson text above. Do not add facts, commands or numbers that are not in it. If the lesson does not cover the question, reply only that this lesson does not cover it; if one of the other lessons listed clearly covers it, name that lesson exactly as written, otherwise suggest checking the course notes. Do not promise trainer help or answers by WhatsApp.`)
       : (s.ai_lesson_only === "off" ? "Explain this lesson simply, like to a beginner, with one real-life example."
          : "Explain this lesson simply, like to a beginner, using only what the lesson text says (you may reuse its examples).")) +
    (lang === "ml" ? " Answer in simple Malayalam; keep technical words and commands in English." : " Answer in simple English.") +
    " Keep it under 180 words. No tables. Do not invent commands or numbers that are not in the lesson.";
  const r = await aiCall(env, s, prompt, 600);
  if (!r.ok) { await aiRefund(env, me); console.error("ai explain", r.detail); return json({ error: "ai_failed" }, 502); }
  const st = await aiStatus(env, me);
  return json({ ok: true, text: r.text.slice(0, 4000), used: st.used, limit: st.limit });
}


// =====================================================================
// Step 3: Razorpay payments -> automatic unlock
// =====================================================================
async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sg = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sg)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEq(a, b) { a = String(a || ""); b = String(b || ""); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

async function createOrder(env, me, slug, ip) {
  const s = await getSettings(env);
  if (s.pay_on !== "on" || !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json({ error: "pay_off" }, 403);
  const c = await env.DB.prepare("SELECT id,title,price,access,status,offer_price,offer_until FROM courses WHERE slug=?").bind(slug).first();
  if (!c || c.status !== "published") return json({ error: "not_found" }, 404);
  if (c.access !== "paid" || !c.price) return json({ error: "not_paid_course" }, 400);
  if (await enrolled(env, me.id, c.id)) return json({ error: "already_enrolled" }, 409);
  const recent = await env.DB.prepare("SELECT COUNT(*) n FROM orders WHERE user_id=? AND created_at>?").bind(me.id, Date.now() - 3600e3).first();
  if (recent.n >= 10) return json({ error: "too_many" }, 429);
  const amount = payPrice(c) * 100; // paise (offer price while a live offer runs)
  const r = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: "Basic " + btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET) },
    body: JSON.stringify({ amount, currency: "INR", receipt: `ckl_${me.id}_${c.id}_${Date.now().toString(36)}`.slice(0, 40),
      notes: { app: "ck-learn", user_id: String(me.id), course_id: String(c.id), email: me.email, course: c.title.slice(0, 80) } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) { console.error("razorpay order", r.status, JSON.stringify(j).slice(0, 300)); return json({ error: "pay_failed" }, 502); }
  await env.DB.prepare("INSERT INTO orders(id,user_id,course_id,email,amount,status,created_at) VALUES(?,?,?,?,?,'created',?)")
    .bind(j.id, me.id, c.id, me.email, amount, Date.now()).run();
  return json({ order_id: j.id, amount, currency: "INR", key_id: env.RAZORPAY_KEY_ID, course: c.title, name: me.name || "", email: me.email });
}

// ---- buy without login (from cyberkalari.com): the order has user_id 0 until the payment email is known.
// The course then goes to that email's account (made if new). No automatic sign-in: the buyer signs in with that email (code or Google).
async function guestOrder(req, env, ip) {
  // settings, rate limit and the request body at the same time (faster Buy button)
  const [s, rateGood, b] = await Promise.all([getSettings(env), rateOk(env, "gb:" + (ip || "-"), 20, Date.now()), body(req)]);
  if (s.guest_buy_on !== "on" || s.pay_on !== "on" || !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json({ error: "pay_off" }, 403);
  if (!rateGood) return json({ error: "too_many" }, 429);
  const slug = txt(b.slug, 60);
  const c = await env.DB.prepare("SELECT id,title,price,access,status,offer_price,offer_until FROM courses WHERE slug=?").bind(slug).first();
  if (!c || c.status !== "published") return json({ error: "not_found" }, 404);
  if (c.access !== "paid" || !c.price) return json({ error: "not_paid_course" }, 400);
  const amount = payPrice(c) * 100;
  const r = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: "Basic " + btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET) },
    body: JSON.stringify({ amount, currency: "INR", receipt: `cklg_${c.id}_${Date.now().toString(36)}`.slice(0, 40),
      notes: { app: "ck-learn", guest: "1", course_id: String(c.id), course: c.title.slice(0, 80) } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) { console.error("razorpay guest order", r.status, JSON.stringify(j).slice(0, 300)); return json({ error: "pay_failed" }, 502); }
  await env.DB.prepare("INSERT INTO orders(id,user_id,course_id,email,amount,status,created_at,via) VALUES(?,0,?,'',?,'created',?,'guest')")
    .bind(j.id, c.id, amount, Date.now()).run();
  return json({ order_id: j.id, amount, currency: "INR", key_id: env.RAZORPAY_KEY_ID, course: c.title });
}
// a guest order gets its owner from the payment email: the existing account, or a new one
async function guestOwner(env, orderId, email, ip) {
  const o = await env.DB.prepare("SELECT user_id,email FROM orders WHERE id=?").bind(orderId).first();
  if (!o) return { ok: false, error: "order_not_found" };
  if (o.user_id) return { ok: true };
  const em = String(email || "").trim().toLowerCase().slice(0, 120);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { await audit(env, 0, "guest_pay_no_email", orderId, "payment has no email: give access by hand", ip); return { ok: false, error: "no_email" }; }
  let u = await env.DB.prepare("SELECT id,status FROM users WHERE email=?").bind(em).first();
  if (!u) { await env.DB.prepare("INSERT INTO users(email,name,role,status,created_at) VALUES(?,'','student','active',?)").bind(em, Date.now()).run();
    u = await env.DB.prepare("SELECT id,status FROM users WHERE email=?").bind(em).first(); await audit(env, u.id, "user_from_payment", em, orderId, ip); }
  else if (u.status !== "active") await audit(env, u.id, "guest_pay_blocked_user", em, orderId + ": paid, but this account is " + u.status, ip);
  await env.DB.prepare("UPDATE orders SET user_id=?, email=? WHERE id=? AND user_id=0").bind(u.id, em, orderId).run();
  return { ok: true, email: em };
}
async function guestVerify(req, env, ip) {
  if (!env.RAZORPAY_KEY_SECRET) return json({ error: "pay_off" }, 403);
  const b = await body(req);
  const oid = txt(b.razorpay_order_id, 60), pid = txt(b.razorpay_payment_id, 60), sig = txt(b.razorpay_signature, 200);
  if (!oid || !pid || !sig) return json({ error: "bad_payment" }, 400);
  const o = await env.DB.prepare("SELECT user_id,via,status FROM orders WHERE id=?").bind(oid).first();
  if (!o || o.via !== "guest") return json({ error: "order_not_found" }, 404); // only orders made by /api/public/buy
  if (!safeEq(await hmacHex(env.RAZORPAY_KEY_SECRET, oid + "|" + pid), sig)) { await audit(env, 0, "payment_bad_sig", oid, pid, ip); return json({ error: "bad_payment" }, 400); }
  const pr = await fetch("https://api.razorpay.com/v1/payments/" + encodeURIComponent(pid), { headers: { Authorization: "Basic " + btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET) } });
  const pay = await pr.json().catch(() => ({}));
  if (!pr.ok || pay.order_id !== oid) return json({ ok: true, pending: true }); // the webhook will finish it
  if (pay.status !== "captured") return json({ ok: true, pending: true });
  const ow = await guestOwner(env, oid, pay.email, ip);
  if (!ow.ok) return json({ ok: true, check: true });
  const r = await markPaid(env, oid, pid, "guest", ip);
  const em = ow.email || (r.order && r.order.email) || "";
  return r.ok ? json({ ok: true, done: true, email: em }) : json({ error: r.error }, 400);
}

// mark an order paid + unlock the course (safe to call twice: browser and webhook)
async function markPaid(env, orderId, paymentId, via, ip) {
  const o = await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(orderId).first();
  if (!o) return { ok: false, error: "order_not_found" };
  if (o.status === "paid") return { ok: true, already: true, order: o };
  if (o.batch_id) return markBatchPaid(env, o, paymentId, via, ip); // a live batch: the seat needs the webhook
  if (!o.user_id) return { ok: false, error: "no_owner" }; // guest order still waiting for the payment email
  const now = Date.now();
  const c = await env.DB.prepare("SELECT title,slug,access_days FROM courses WHERE id=?").bind(o.course_id).first();
  // renewing before the end adds the new period after the current end date
  const old = await env.DB.prepare("SELECT expires FROM enrollments WHERE user_id=? AND course_id=?").bind(o.user_id, o.course_id).first();
  const ex = accessEnd(c ? c.access_days ?? 365 : 365, Math.max(now, (old && old.expires) || 0));
  await env.DB.batch([
    env.DB.prepare("UPDATE orders SET status='paid', payment_id=?, paid_at=?, via=? WHERE id=? AND status<>'paid'").bind(paymentId, now, via, orderId),
    env.DB.prepare("INSERT OR REPLACE INTO enrollments(user_id,course_id,source,created_at,expires) VALUES(?,?,?,?,?)").bind(o.user_id, o.course_id, ("razorpay " + paymentId).slice(0, 60), now, ex),
  ]);
  o.access_until = ex;
  await audit(env, o.user_id, "payment", o.email, `${c && c.slug} ₹${o.amount / 100} ${paymentId} (${via})`, ip);
  await sendReceipt(env, o, c, paymentId).catch((e) => console.error("receipt", e));
  return { ok: true, order: o };
}

async function verifyPay(req, env, me, ip) {
  if (!env.RAZORPAY_KEY_SECRET) return json({ error: "pay_off" }, 403);
  const b = await body(req);
  const oid = txt(b.razorpay_order_id, 60), pid = txt(b.razorpay_payment_id, 60), sig = txt(b.razorpay_signature, 200);
  if (!oid || !pid || !sig) return json({ error: "bad_payment" }, 400);
  const o = await env.DB.prepare("SELECT user_id FROM orders WHERE id=?").bind(oid).first();
  if (!o || o.user_id !== me.id) return json({ error: "order_not_found" }, 404);
  const want = await hmacHex(env.RAZORPAY_KEY_SECRET, oid + "|" + pid);
  if (!safeEq(want, sig)) { await audit(env, me.id, "payment_bad_sig", oid, pid, ip); return json({ error: "bad_payment" }, 400); }
  const r = await markPaid(env, oid, pid, "checkout", ip);
  return r.ok ? json(r.pending ? { ok: true, pending: true } : { ok: true }) : json({ error: r.error }, 400);
}

async function rzpWebhook(req, env) {
  const raw = await req.text();
  if (!env.RAZORPAY_WEBHOOK_SECRET) return new Response("webhook secret not set", { status: 500 });
  const sig = req.headers.get("X-Razorpay-Signature") || "";
  if (!safeEq(await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, raw), sig)) return new Response("bad signature", { status: 400 });
  let ev = {}; try { ev = JSON.parse(raw); } catch (_) { return new Response("bad json", { status: 400 }); }
  await init(env);
  const pay = ev.payload && ev.payload.payment && ev.payload.payment.entity;
  const ord = ev.payload && ev.payload.order && ev.payload.order.entity;
  const orderId = (pay && pay.order_id) || (ord && ord.id);
  if (!orderId) return new Response("ok (no order)");
  const o = await env.DB.prepare("SELECT amount,status,via FROM orders WHERE id=?").bind(orderId).first();
  if (!o) return new Response("ok (not a learn order)"); // e.g. ck-store payments
  if (ev.event === "payment.captured" || ev.event === "order.paid") {
    const amt = pay ? pay.amount : ord && ord.amount_paid;
    if (amt && amt < o.amount) { console.error("webhook amount low", orderId, amt, o.amount); return new Response("amount mismatch", { status: 400 }); }
    if (pay) await guestOwner(env, orderId, pay.email, "");
    await markPaid(env, orderId, (pay && pay.id) || "order", o.via === "guest" ? "guest" : "webhook", ""); // guest orders keep via=guest
  } else if (ev.event === "payment.failed" && o.status === "created") {
    await env.DB.prepare("UPDATE orders SET status='failed' WHERE id=? AND status='created'").bind(orderId).run();
  }
  return new Response("ok");
}

async function sendMail(env, to, subject, html, opt = {}) {
  if (!env.RESEND_API_KEY) throw new Error("email_not_set");
  let from = env.MAIL_FROM || "Cyber Kalari Learn <learn@cyberkalari.com>";
  if (opt.fromName) { const addr = (from.match(/<([^>]+)>/) || [0, from])[1]; from = `${opt.fromName.replace(/[<>"\r\n]/g, "").slice(0, 60)} <${addr}>`; }
  const msg = { from, to: [to], reply_to: env.REPLY_TO || "support@cyberkalari.com", subject, html };
  if (opt.text) msg.text = opt.text;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(msg),
  });
  if (!r.ok) throw new Error("email failed " + r.status);
}
// ---------- check-in email ("how is the course going?") ----------
function checkinMail(s, name, title, slug, subjectT, bodyT) {
  const link = "https://learn.cyberkalari.com/#c/" + slug;
  let first = String(name || "").trim().split(/\s+/)[0] || "there";
  if (s.fb_cap !== "off") first = first.charAt(0).toUpperCase() + first.slice(1);
  const fill = (t) => String(t).split("{name}").join(first).split("{course}").join(title);
  const subject = fill(subjectT).replace(/\{link\}/g, link).slice(0, 150);
  if (s.fb_app_on !== "off" && String(s.fb_app_line || "").trim()) bodyT = String(bodyT).trimEnd() + "\n\n" + String(s.fb_app_line).trim();
  const bodyFilled = fill(bodyT);
  const foot = `You get this email once, because you joined ${title} on ${s.app_name}.`;
  const text = bodyFilled.split("{link}").join(link) + "\n\n--\n" + foot;
  const paras = bodyFilled.split(/\n\s*\n/).map((p) => "<p>" + esc(p).split("{link}").join(`<a href="${link}">${esc(link)}</a>`).replace(/\n/g, "<br>") + "</p>").join("\n");
  const html = s.fb_style === "branded"
    ? `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0B1F4B;font-size:15px;line-height:1.5">
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr>
<td style="padding-right:10px"><img src="${esc(s.logo_url || DEFAULTS.logo_url)}" width="44" height="44" alt="Cyber Kalari" style="display:block;border-radius:50%;background:#071533"></td>
<td><span style="font-size:22px;font-weight:bold">${esc(s.app_name)}</span></td></tr></table>
${paras.replace(/<a href=/g, '<a style="color:#0B7F85" href=')}
<p style="color:#667;font-size:12px;margin-top:22px">${esc(foot)}</p></div>`
    : `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
${paras}
<p style="color:#777;font-size:12px">--<br>${esc(foot)}</p></div>`; // plain: reads like a personal email, more likely to land in Primary
  return { subject, html, text, fromName: s.fb_from || "" };
}
function nudgeMail(s, name, c, count, subjectT, bodyT) {
  let first = String(name || "").trim().split(/\s+/)[0] || "there";
  if (s.fb_cap !== "off") first = first.charAt(0).toUpperCase() + first.slice(1);
  const price = "₹" + Number(payPrice(c) || 0).toLocaleString("en-IN");
  const fill = (t) => String(t).split("{name}").join(first).split("{course}").join(c.title).split("{count}").join(String(count)).split("{price}").join(price);
  const body = fill(bodyT), foot = `You get this email once, because you signed up on ${s.app_name}.`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">\n` + body.split(/\n\s*\n/).map((p) => "<p>" + esc(p).replace(/\n/g, "<br>") + "</p>").join("\n") + `\n<p style="color:#777;font-size:12px">--<br>${esc(foot)}</p></div>`;
  return { subject: fill(subjectT).slice(0, 150), html, text: body + "\n\n--\n" + foot, fromName: s.fb_from || "" };
}
async function nudgeCourse(env) { // the course the follow-up is about: the first published paid course that has a free lesson
  return env.DB.prepare(`SELECT c.* FROM courses c WHERE c.status='published' AND c.access<>'free'
    AND EXISTS (SELECT 1 FROM lessons l WHERE l.course_id=c.id AND l.preview=1 AND l.status='published') ORDER BY c.sort, c.id LIMIT 1`).first();
}
async function sendNudges(env, s, now) {
  if (s.nb_on !== "on" || !env.RESEND_API_KEY) return;
  const c = await nudgeCourse(env); if (!c) return;
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM lessons WHERE course_id=? AND status='published'").bind(c.id).first();
  const due = now - num(s.nb_days, 2) * 864e5, oldest = due - 7 * 864e5;
  const rows = (await env.DB.prepare(`SELECT u.id, u.email, u.name FROM users u
      LEFT JOIN enrollments e ON e.user_id=u.id AND e.course_id=?
      LEFT JOIN nudges k ON k.user_id=u.id AND k.course_id=?
      WHERE e.user_id IS NULL AND k.user_id IS NULL AND u.role='student' AND u.status='active' AND u.created_at<=? AND u.created_at>=?
      ORDER BY u.created_at LIMIT 25`).bind(c.id, c.id, due, oldest).all()).results || [];
  for (const r of rows) {
    const m = nudgeMail(s, r.name, c, n ? n.n : 0, s.nb_subject, s.nb_body);
    await sendMail(env, r.email, m.subject, m.html, { text: m.text, fromName: m.fromName });
    await env.DB.prepare("INSERT OR IGNORE INTO nudges(user_id,course_id,sent_at) VALUES(?,?,?)").bind(r.id, c.id, Date.now()).run();
    await audit(env, null, "nudge_mail", r.email, c.title.slice(0, 80), null);
  }
}
async function sendCheckins(env, s, now) {
  if (s.fb_on !== "on" || !env.RESEND_API_KEY) return;
  const days = num(s.fb_days, 4), due = now - days * 864e5, oldest = due - 7 * 864e5; // never reach back more than a week past the due day
  const rows = (await env.DB.prepare(`SELECT e.user_id, e.course_id, u.email, u.name, c.title, c.slug FROM enrollments e
      JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id
      LEFT JOIN course_checkins k ON k.user_id = e.user_id AND k.course_id = e.course_id
      WHERE k.user_id IS NULL AND e.created_at <= ? AND e.created_at >= ? AND u.role = 'student' AND u.status = 'active'
        AND (e.expires IS NULL OR e.expires > ?) ${s.fb_who === "all" ? "" : "AND e.source LIKE 'razorpay%'"}
      ORDER BY e.created_at LIMIT 25`).bind(due, oldest, now).all()).results || [];
  for (const r of rows) {
    const m = checkinMail(s, r.name, r.title, r.slug, s.fb_subject, s.fb_body);
    await sendMail(env, r.email, m.subject, m.html, { text: m.text, fromName: m.fromName }); // throws on failure: the rest wait for the next run
    await env.DB.prepare("INSERT OR IGNORE INTO course_checkins(user_id,course_id,sent_at) VALUES(?,?,?)").bind(r.user_id, r.course_id, Date.now()).run();
    await audit(env, null, "checkin_mail", r.email, r.title.slice(0, 80), null);
  }
}
async function sendReceipt(env, o, c, paymentId) {
  if (!env.RESEND_API_KEY) return;
  const s = await getSettings(env);
  const title = c ? c.title : "your course";
  const link = "https://learn.cyberkalari.com/" + (c ? "#c/" + c.slug : "");
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0B1F4B">
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr>
<td style="padding-right:10px"><img src="${esc(s.logo_url || DEFAULTS.logo_url)}" width="44" height="44" alt="Cyber Kalari" style="display:block;border-radius:50%;background:#071533"></td>
<td><span style="font-size:22px;font-weight:bold">${esc(s.app_name)}</span></td></tr></table>
<p>Payment received. <b>${esc(title)}</b> is now unlocked for ${esc(o.email)}.<br>
പണം ലഭിച്ചു. <b>${esc(title)}</b> ഇപ്പോൾ unlock ആയി.</p>
<table style="font-size:14px;border-collapse:collapse">
<tr><td style="padding:4px 12px 4px 0;color:#555">Amount</td><td><b>₹${(o.amount / 100).toLocaleString("en-IN")}</b></td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#555">Payment ID</td><td>${esc(paymentId)}</td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#555">Order ID</td><td>${esc(o.id)}</td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#555">Access till</td><td>${o.access_until ? new Date(o.access_until).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "No end date"}</td></tr></table>
<p><a href="${link}" style="display:inline-block;background:#2EC4B6;color:#071533;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Start learning →</a></p>
<p style="color:#666;font-size:13px">Log in with this email at learn.cyberkalari.com. Razorpay also sends its own payment receipt.<br>
Help: support@cyberkalari.com · Cyber Kalari (Dhanu Global Enterprises)</p></div>`;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM || "Cyber Kalari Learn <learn@cyberkalari.com>", to: [o.email],
      reply_to: env.REPLY_TO || "support@cyberkalari.com", subject: `Unlocked: ${title} · Payment received`, html }),
  });
}


// ---- PDF watermark: the admin's browser adds a placeholder run of "~" at the bottom of every page when uploading;
// on download we overwrite those bytes with the student's text (same length, so the PDF stays valid). Very little CPU.
const PDF_MARK_LEN = 96;
function stampPdf(src, marks, text) {
  const out = new Uint8Array(src); // copy
  let t = String(text || "").replace(/[()\\]/g, " ").replace(/[^\x20-\x7e]/g, "?");
  t = (t + " ".repeat(PDF_MARK_LEN)).slice(0, PDF_MARK_LEN);
  const enc = new Uint8Array(PDF_MARK_LEN);
  for (let i = 0; i < PDF_MARK_LEN; i++) enc[i] = t.charCodeAt(i);
  for (const m of marks) {
    if (m < 0 || m + PDF_MARK_LEN > out.length) continue;
    if (out[m - 1] !== 40 || out[m] !== 126) continue; // safety: only where the "(~~~" placeholder is
    out.set(enc, m);
  }
  return out;
}


// =====================================================================
// Step 5: live batches (learn-4.48, release 1a)
// Batches, enrolment (the seat is confirmed ONLY by the Razorpay webhook), schedule + join links, class materials,
// slides for the admin only, daily summary PDF with the student's email on every page, reminder and new-material emails.
// Times are stored in UTC. The admin types them in the batch's time zone; students always see IST.
// =====================================================================
const BT_VIS = ["hidden", "date", "now"];
const BT_LAB_EXT = { pkt: "application/octet-stream", pka: "application/octet-stream", zip: "application/zip" };
const BT_DAY_RE = /^\d{4}-\d{2}-\d{2}$/, BT_URL_RE = /^https:\/\/[^\s"'<>]{4,500}$/;

function tzOk(tz) { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return /^[A-Za-z0-9_+\-/]{2,60}$/.test(tz); } catch (_) { return false; } }
function tzParts(ts, tz) {
  const o = {};
  for (const p of new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ts))) o[p.type] = p.value;
  return o;
}
function tzOff(ts, tz) { const o = tzParts(ts, tz); return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute, +o.second) - Math.floor(ts / 1000) * 1000; }
// "2027-01-12T20:00" in a time zone -> UTC ms (null when it is not a real date/time)
function localToUtc(v, tz) {
  const m = String(v || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/);
  if (!m) return null;
  const g = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), d = new Date(g);
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3] || +m[4] > 23 || +m[5] > 59) return null;
  const ts = g - tzOff(g, tz);
  return g - tzOff(ts, tz);
}
function utcToLocal(ts, tz) { if (!ts) return ""; const o = tzParts(ts, tz); return `${o.year}-${o.month}-${o.day}T${o.hour}:${o.minute}`; }
function istText(ts) { // "Tue, 12 Jan 2027" and "8:00 PM IST"
  const d = new Date(ts + 5.5 * 3600e3), h = d.getUTCHours();
  return { date: `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]}, ${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]} ${d.getUTCFullYear()}`,
    time: `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"} IST` };
}
function btDayOk(v) { return BT_DAY_RE.test(v) && localToUtc(v + "T00:00", "UTC") !== null; }
function btEnd(b) { const t = localToUtc(b.end_day + "T23:59", b.tz); return t === null ? 0 : t + 59999; }
function btAccessEnd(b) { return btEnd(b) + num(b.access_days, 90) * 864e5; }
function btVisible(v, from, now) { return v === "now" || (v === "date" && from > 0 && from <= now); }
async function btRev(s) { return (await sha(String(s || ""))).slice(0, 12); }
// The Malayalam refund policy must belong to the current English one. refund_ml_for remembers which English text it was written for.
// No Malayalam text at all is fine: Malayalam pages then show the English one.
async function btPolicyOld(b) {
  if (!b.refund_text_ml) return false;
  if (b.refund_ml_for) return b.refund_ml_for !== await btRev(b.refund_text);
  return b.refund_text !== DEFAULTS.bt_refund && b.refund_text_ml === DEFAULTS.bt_refund_ml; // saved before learn-4.49
}
async function btPolicy(b) { return { en: b.refund_text, ml: (await btPolicyOld(b)) ? "" : b.refund_text_ml }; } // students never see two different policies
async function btPolicyRev(b) { const x = await btPolicy(b); return btRev(x.en + "|" + x.ml); }
async function btPolicyMark(cur, v) { // cur = as stored before, v = as it will be stored
  const was = await btPolicyOld(cur);
  if (v.refund_text_ml !== cur.refund_text_ml) v.refund_ml_for = await btRev(v.refund_text);
  else if (!cur.refund_ml_for) v.refund_ml_for = was ? "old" : await btRev(cur.refund_text);
  return btPolicyOld(v);
}
async function bodyBig(req, max) { // class texts can be longer than the normal 20 000 limit
  try { const t = await req.text(); if (t.length > max) return null; const b = JSON.parse(t); return b && typeof b === "object" ? b : {}; } catch (_) { return {}; }
}
// the weekly days and time as students see them (IST): a late class in another time zone can fall on the next day in India
function btWhen(b) {
  const days = String(b.days || "").split(",").filter((x) => /^[0-6]$/.test(x)).map(Number);
  if (!/^\d{2}:\d{2}$/.test(b.time_local || "")) return { days, time: "" };
  const ts = localToUtc(`${b.start_day}T${b.time_local}`, b.tz);
  if (ts === null) return { days, time: "" };
  const ist = new Date(ts + 5.5 * 3600e3).toISOString().slice(0, 10), sh = Math.round((Date.parse(ist) - Date.parse(b.start_day)) / 864e5);
  return { days: days.map((d) => (d + sh + 7) % 7).sort((x, y) => x - y), time: istText(ts).time };
}
async function btSeats(env, b, now, uid) {
  const r = await env.DB.prepare(`SELECT (SELECT COUNT(*) FROM batch_students WHERE batch_id=?1 AND removed_at IS NULL) st,
    (SELECT COUNT(*) FROM batch_holds h WHERE h.batch_id=?1 AND h.until>?2 AND h.user_id<>?3) hd`).bind(b.id, now, uid || 0).first();
  return { students: r.st, held: r.hd };
}
async function btPublic(env, b, s) {
  const now = Date.now(), c = await env.DB.prepare("SELECT title,title_ml FROM courses WHERE id=?").bind(b.course_id).first(), n = await btSeats(env, b, now, 0);
  const cl = await env.DB.prepare("SELECT SUM(CASE WHEN kind='class' THEN 1 ELSE 0 END) c, SUM(CASE WHEN kind='doubt' THEN 1 ELSE 0 END) d FROM batch_classes WHERE batch_id=? AND status<>'cancelled'").bind(b.id).first();
  const full = b.seats > 0 && n.students >= b.seats, busy = !full && b.seats > 0 && n.students + n.held >= b.seats, over = btEnd(b) < now;
  return { slug: b.slug, name: b.name, name_ml: b.name_ml, course: c ? c.title : "", course_ml: c ? c.title_ml : "", about: b.about, about_ml: b.about_ml,
    start_day: b.start_day, end_day: b.end_day, when: btWhen(b), classes: cl.c || 0, doubts: cl.d || 0, fee: b.fee, access_days: b.access_days,
    status: b.status, open: b.status === "open" && !over, full, busy, // "full" and "busy" come from real counts only
    seats_left: b.show_seats && b.seats > 0 ? Math.max(0, b.seats - n.students) : null,
    policy: b.refund_text, policy_ml: (await btPolicy(b)).ml, policy_rev: await btPolicyRev(b), phone: s.bt_phone,
    pay_on: s.pay_on === "on" && !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET) };
}
async function btMember(env, bid, uid) { return env.DB.prepare("SELECT * FROM batch_students WHERE batch_id=? AND user_id=? AND removed_at IS NULL").bind(bid, uid).first(); }

// ---------- public + student routes ----------
async function batchPublicRoute(req, env, p) {
  const s = await getSettings(env);
  if (s.bt_on !== "on") return p === "/api/public/batches" ? json({ items: [] }) : json({ error: "not_found" }, 404);
  if (p === "/api/public/batches") {
    const { results } = await env.DB.prepare("SELECT * FROM batches WHERE status='open' ORDER BY start_day, id LIMIT 20").all(), items = [];
    for (const b of results || []) { const x = await btPublic(env, b, s); if (x.open) items.push(x); }
    return json({ items });
  }
  const b = await env.DB.prepare("SELECT * FROM batches WHERE slug=?").bind(p.split("/").pop()).first();
  if (!b || b.status === "draft") return json({ error: "not_found" }, 404);
  return json({ batch: await btPublic(env, b, s) });
}

const BT_CLASS_COLS = "id,batch_id,no,kind,title,title_ml,starts_at,minutes,status,join_url,sum_en,sum_ml,sum_vis,sum_from,lab_en,lab_ml,lab_vis,lab_from,check_en,check_ml,check_vis,check_from,files_vis,files_from,quiz_vis,quiz_from,rec_vis,rec_from,rec_kind,rec_ok";
function btJoin(b, c, now) { // the link itself leaves the server only inside the window
  const url = c.join_url || b.join_url || "", opens = c.starts_at - num(b.join_before, 15) * 60e3, closes = c.starts_at + c.minutes * 60e3 + 30 * 60e3;
  const live = c.status === "planned" && now >= opens && now <= closes;
  return { opens_at: opens, open: live && !!url, url: live && url ? url : null, no_link: live && !url };
}
async function batchStudentRoute(req, env, me, p, m, ip) {
  const s = await getSettings(env), now = Date.now(), staff = me.role === "admin";
  if (s.bt_on !== "on" && !staff) return p === "/api/batches" ? json({ mine: [], open: [] }) : json({ error: "not_found" }, 404);
  if (p === "/api/batches" && m === "GET") { // dashboard: my batches with the next class, and open batches I can join
    const { results } = await env.DB.prepare(`SELECT b.* FROM batches b JOIN batch_students x ON x.batch_id=b.id AND x.user_id=? AND x.removed_at IS NULL WHERE b.status<>'draft' ORDER BY b.start_day DESC, b.id DESC`).bind(me.id).all();
    const mine = [];
    for (const b of results || []) {
      const end = btAccessEnd(b), it = { slug: b.slug, name: b.name, name_ml: b.name_ml, access_until: end, ended: end < now, next: null };
      if (!it.ended) {
        const c = await env.DB.prepare("SELECT id,no,kind,title,title_ml,starts_at,minutes,status,join_url FROM batch_classes WHERE batch_id=? AND status='planned' AND starts_at+minutes*60000>? ORDER BY starts_at LIMIT 1").bind(b.id, now).first();
        if (c) it.next = { id: c.id, no: c.no, kind: c.kind, title: c.title, title_ml: c.title_ml, starts_at: c.starts_at, minutes: c.minutes, join: btJoin(b, c, now) };
      }
      mine.push(it);
    }
    const open = [];
    if (s.bt_list_on === "on" && me.role === "student") {
      const has = new Set(mine.map((x) => x.slug));
      const r = await env.DB.prepare("SELECT * FROM batches WHERE status='open' ORDER BY start_day, id LIMIT 20").all();
      for (const b of r.results || []) if (!has.has(b.slug)) { const x = await btPublic(env, b, s); if (x.open) open.push({ slug: x.slug, name: x.name, name_ml: x.name_ml, start_day: x.start_day, when: x.when, fee: x.fee, full: x.full, seats_left: x.seats_left }); }
    }
    return json({ mine, open, now });
  }
  const cm = p.match(/^\/api\/batches\/([a-z0-9-]{1,60})\/c\/(\d+)\/(submit|file|quiz-start|quiz-submit|rec)$/);
  if (cm) {
    const b = await env.DB.prepare("SELECT * FROM batches WHERE slug=?").bind(cm[1]).first();
    if (!b || (b.status === "draft" && !staff)) return json({ error: "not_found" }, 404);
    return btStudentClass(req, env, new URL(req.url), me, s, b, await btMember(env, b.id, me.id), Number(cm[2]), cm[3], ip);
  }
  const mt = p.match(/^\/api\/batches\/([a-z0-9-]{1,60})(\/order|\/seat)?$/);
  if (!mt) return json({ error: "not_found" }, 404);
  const b = await env.DB.prepare("SELECT * FROM batches WHERE slug=?").bind(mt[1]).first();
  if (!b || (b.status === "draft" && !staff)) return json({ error: "not_found" }, 404);
  if (mt[2] === "/order" && m === "POST") return batchOrder(req, env, me, b, s, ip);
  const st = await btMember(env, b.id, me.id);
  if (mt[2] === "/seat" && m === "GET") { // after checkout the app asks here until the webhook has confirmed the seat
    const o = await env.DB.prepare("SELECT status,seat FROM orders WHERE batch_id=? AND user_id=? ORDER BY COALESCE(claim_at,0) DESC, created_at DESC LIMIT 1").bind(b.id, me.id).first();
    return json({ seat: st ? "ok" : o && o.status === "paid" ? (o.seat || "wait") : "wait" });
  }
  if (mt[2] || m !== "GET") return json({ error: "not_found" }, 404);
  const end = btAccessEnd(b);
  if (!st && !staff) return json({ enrolled: false, batch: await btPublic(env, b, s) });
  if (!staff && end < now) return json({ enrolled: true, ended: end, batch: { slug: b.slug, name: b.name, name_ml: b.name_ml } });
  const [cr, fr] = await env.DB.batch([
    env.DB.prepare(`SELECT ${BT_CLASS_COLS} FROM batch_classes WHERE batch_id=? ORDER BY starts_at, id`).bind(b.id),
    env.DB.prepare("SELECT id,class_id,kind,name,size,rev FROM batch_files WHERE batch_id=? AND ((kind='lab' AND who='student') OR kind IN ('sum_en','sum_ml')) ORDER BY id").bind(b.id)]);
  const base = new URL(req.url).origin, hours = num(s.link_hours, 6), pdfOn = s.bt_sum_pdf === "on" && !!b.sum_pdf, classes = [], ex = await btExtras(env, s, b, me.id, cr.results || [], now);
  for (const c of cr.results || []) {
    const files = (fr.results || []).filter((f) => f.class_id === c.id);
    const o = { id: c.id, no: c.no, kind: c.kind, title: c.title, title_ml: c.title_ml, starts_at: c.starts_at, minutes: c.minutes, status: c.status, join: btJoin(b, c, now) };
    if (btVisible(c.sum_vis, c.sum_from, now) && (c.sum_en || c.sum_ml)) {
      o.summary = { en: c.sum_en, ml: c.sum_ml };
      if (pdfOn) for (const f of files) if (f.kind !== "lab" && f.rev === await btRev(f.kind === "sum_en" ? c.sum_en : c.sum_ml)) o.summary[f.kind === "sum_en" ? "pdf" : "pdf_ml"] = await btFileUrl(env, base, f.id, me.id, hours);
    }
    if (btVisible(c.lab_vis, c.lab_from, now) && (c.lab_en || c.lab_ml)) o.lab = { en: c.lab_en, ml: c.lab_ml };
    const x = ex.by[c.id];
    if (x.lab) o.check = x.lab;
    if (x.att) o.att = x.att;
    if (x.quiz) o.quiz = x.quiz;
    if (x.rec) o.rec = true;
    if (btVisible(c.files_vis, c.files_from, now)) { const a = files.filter((f) => f.kind === "lab"); if (a.length) { o.files = []; for (const f of a) o.files.push({ name: f.name, size: f.size, url: await btFileUrl(env, base, f.id, me.id, hours) }); } }
    classes.push(o);
  }
  return json({ enrolled: true, staff: staff && !st, now, access_until: end, att: ex.att, batch: { slug: b.slug, name: b.name, name_ml: b.name_ml, start_day: b.start_day, end_day: b.end_day, when: btWhen(b) }, classes });
}

// ---------- files for students: signed link, and the rules are checked again on every download ----------
async function btFileUrl(env, base, id, uid, hours) { const e = Date.now() + (hours || 6) * 3600e3; return `${base}/api/bf/${id}?u=${uid}&e=${e}&s=${await sign(env, `bf|${id}|${uid}|${e}`)}`; }
async function serveBatchFile(req, env, url, id) {
  const T = { "content-type": "text/plain; charset=utf-8" }, no = (t, st) => new Response(t, { status: st, headers: T });
  const u = Number(url.searchParams.get("u")), e = Number(url.searchParams.get("e")), sg = url.searchParams.get("s") || "", now = Date.now();
  if (!u || !e || e < now) return no("Link expired. Open the class page again.", 403);
  if (!safeEq(await sign(env, `bf|${id}|${u}|${e}`), sg)) return no("Bad link", 403);
  const usr = await env.DB.prepare("SELECT status,role,email FROM users WHERE id=?").bind(u).first();
  if (!usr || usr.status !== "active") return no("Account blocked", 403);
  const f = await env.DB.prepare("SELECT * FROM batch_files WHERE id=?").bind(id).first();
  const c = f && await env.DB.prepare(`SELECT ${BT_CLASS_COLS} FROM batch_classes WHERE id=?`).bind(f.class_id).first();
  const b = c && await env.DB.prepare("SELECT * FROM batches WHERE id=?").bind(c.batch_id).first();
  if (!b || !env.FILES) return no("Not found", 404);
  const s = await getSettings(env), admin = usr.role === "admin", sum = f.kind === "sum_en" || f.kind === "sum_ml";
  // slides and instructor files are never served here, whoever holds the link
  if (!sum && !(f.kind === "lab" && f.who === "student")) return no("Not found", 404);
  if (!admin) {
    if (s.bt_on !== "on" || b.status === "draft" || !(await btMember(env, b.id, u)) || btAccessEnd(b) < now) return no("No access", 403);
    if (sum ? !btVisible(c.sum_vis, c.sum_from, now) : !btVisible(c.files_vis, c.files_from, now)) return no("Not available", 403);
  }
  if (sum && (s.bt_sum_pdf !== "on" || !b.sum_pdf || !f.marks || f.rev !== await btRev(f.kind === "sum_en" ? c.sum_en : c.sum_ml))) return no("Not available", 404);
  const day = aiDay(), lim = num(s.dl_per_day, 30);
  if (req.method === "GET") {
    if (!admin && lim > 0) {
      const n = await env.DB.prepare("SELECT COUNT(*) n FROM downloads WHERE user_id=? AND day=?").bind(u, day).first();
      if (n.n >= lim) return no("Daily download limit reached. Please try again tomorrow. / ഇന്നത്തെ download limit തീർന്നു. നാളെ ശ്രമിക്കൂ.", 429);
    }
    await env.DB.prepare("INSERT INTO downloads(user_id,lesson_id,slot,day,ts,ip) VALUES(?,0,?,?,?,?)").bind(u, `batch: ${f.name}`.slice(0, 120), day, now, req.headers.get("CF-Connecting-IP") || null).run();
  }
  const obj = await env.FILES.get(f.key);
  if (!obj) return no("Not found", 404);
  const h = { "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-disposition": `attachment; filename="${f.name.replace(/[^\w.\- ]/g, "_")}"` };
  if (sum) {
    const bytes = stampPdf(new Uint8Array(await obj.arrayBuffer()), JSON.parse(f.marks), `${usr.email} | Cyber Kalari - personal use only`);
    return new Response(req.method === "HEAD" ? null : bytes, { headers: { ...h, "content-type": "application/pdf", "content-length": String(bytes.length) } });
  }
  return new Response(req.method === "HEAD" ? null : obj.body, { headers: { ...h, "content-type": BT_LAB_EXT[f.name.split(".").pop().toLowerCase()] || "application/octet-stream", "content-length": String(f.size) } });
}

// ---------- payment: the seat is held while the student pays, and confirmed only by the webhook ----------
const BT_FREE_SQL = `(?4=0 OR ((SELECT COUNT(*) FROM batch_students WHERE batch_id=?1 AND removed_at IS NULL)+(SELECT COUNT(*) FROM batch_holds WHERE batch_id=?1 AND until>?5 AND user_id<>?2))<?4)`;
async function batchOrder(req, env, me, b, s, ip) {
  const now = Date.now(), d = await body(req);
  if (s.pay_on !== "on" || !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET) return json({ error: "pay_off" }, 403);
  if (b.status !== "open" || btEnd(b) < now) return json({ error: "batch_closed" }, 409);
  if (!b.fee || !b.refund_text) return json({ error: "batch_closed" }, 409);
  if (await btMember(env, b.id, me.id)) return json({ error: "already_enrolled" }, 409);
  if (d.agree !== true) return json({ error: "agree_first" }, 400);
  if (d.policy_rev !== await btPolicyRev(b)) return json({ error: "policy_changed" }, 409); // the text was edited after the page was opened
  const phone = String(d.phone || "").replace(/[^\d+]/g, "").slice(0, 16), digits = phone.replace(/\D/g, "").length;
  if (s.bt_phone !== "off" && (phone ? digits < 8 || digits > 15 : s.bt_phone === "required")) return json({ error: "bad_phone" }, 400);
  const recent = await env.DB.prepare("SELECT COUNT(*) n FROM orders WHERE user_id=? AND created_at>?").bind(me.id, now - 3600e3).first();
  if (recent.n >= 10) return json({ error: "too_many" }, 429);
  const paid = await env.DB.prepare("SELECT id FROM orders WHERE batch_id=? AND user_id=? AND status='paid' AND seat IN ('full','dup')").bind(b.id, me.id).first();
  if (paid) return json({ error: "paid_waiting" }, 409); // already paid and waiting for the admin: never take a second payment
  const hold = now + num(s.bt_hold_min, 15) * 60e3;
  const h = await env.DB.prepare(`INSERT INTO batch_holds(batch_id,user_id,until) SELECT ?1,?2,?3 WHERE ${BT_FREE_SQL} ON CONFLICT(batch_id,user_id) DO UPDATE SET until=excluded.until`).bind(b.id, me.id, hold, b.seats, now).run();
  if (!h.meta || !h.meta.changes) { const n = await btSeats(env, b, now, me.id); return json({ error: n.students >= b.seats ? "batch_full" : "seats_held" }, 409); }
  const amount = b.fee * 100;
  let j = {}, okR = false;
  try {
    const r = await fetch("https://api.razorpay.com/v1/orders", { method: "POST",
      headers: { "content-type": "application/json", Authorization: "Basic " + btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET) },
      body: JSON.stringify({ amount, currency: "INR", receipt: `cklb_${me.id}_${b.id}_${now.toString(36)}`.slice(0, 40),
        notes: { app: "ck-learn", user_id: String(me.id), batch_id: String(b.id), email: me.email, batch: b.name.slice(0, 80) } }) });
    j = await r.json().catch(() => ({})); okR = r.ok && !!j.id;
  } catch (_) { okR = false; }
  if (!okR) { console.error("razorpay batch order", JSON.stringify(j).slice(0, 300)); await env.DB.prepare("DELETE FROM batch_holds WHERE batch_id=? AND user_id=?").bind(b.id, me.id).run(); return json({ error: "pay_failed" }, 502); }
  const pol = await btPolicy(b), text = pol.en + (pol.ml ? "\n\n" + pol.ml : "");
  await env.DB.prepare("INSERT INTO orders(id,user_id,course_id,email,amount,status,created_at,batch_id,phone,policy_text,policy_at,policy_lang) VALUES(?,?,?,?,?,'created',?,?,?,?,?,?)")
    .bind(j.id, me.id, b.course_id, me.email, amount, now, b.id, phone, text, now, d.lang === "ml" ? "ml" : "en").run();
  return json({ order_id: j.id, amount, currency: "INR", key_id: env.RAZORPAY_KEY_ID, course: b.name, name: me.name || "", email: me.email, phone, hold_until: hold });
}
// called from markPaid. Anything except the signed webhook only notes that the browser reported a payment.
async function markBatchPaid(env, o, paymentId, via, ip) {
  const now = Date.now();
  if (via !== "webhook") { await env.DB.prepare("UPDATE orders SET claim_at=COALESCE(claim_at,?) WHERE id=?").bind(now, o.id).run(); return { ok: true, pending: true, order: o }; }
  const b = await env.DB.prepare("SELECT * FROM batches WHERE id=?").bind(o.batch_id).first();
  if (!b) { await env.DB.prepare("UPDATE orders SET status='paid', payment_id=?, paid_at=?, via=?, seat='full' WHERE id=? AND status<>'paid'").bind(paymentId, now, via, o.id).run(); return { ok: true, order: o }; }
  // one transaction: take the seat if there is one, then record the payment with the result
  const r = await env.DB.batch([
    env.DB.prepare(`INSERT INTO batch_students(batch_id,user_id,joined_at,source,order_id,phone) SELECT ?1,?2,?3,?6,?7,?8 WHERE ${BT_FREE_SQL}
      ON CONFLICT(batch_id,user_id) DO UPDATE SET removed_at=NULL, joined_at=excluded.joined_at, source=excluded.source, order_id=excluded.order_id, phone=CASE WHEN excluded.phone<>'' THEN excluded.phone ELSE batch_students.phone END WHERE batch_students.removed_at IS NOT NULL`)
      .bind(b.id, o.user_id, now, b.seats, now, ("razorpay " + paymentId).slice(0, 60), o.id, o.phone || ""),
    env.DB.prepare(`UPDATE orders SET status='paid', payment_id=?1, paid_at=?2, via=?3, seat=CASE
        WHEN EXISTS(SELECT 1 FROM batch_students x WHERE x.batch_id=?4 AND x.user_id=?5 AND x.removed_at IS NULL AND x.order_id=?6) THEN 'ok'
        WHEN EXISTS(SELECT 1 FROM batch_students x WHERE x.batch_id=?4 AND x.user_id=?5 AND x.removed_at IS NULL) THEN 'dup' ELSE 'full' END
      WHERE id=?6 AND status<>'paid'`).bind(paymentId, now, via, b.id, o.user_id, o.id),
    env.DB.prepare("DELETE FROM batch_holds WHERE batch_id=? AND user_id=?").bind(b.id, o.user_id),
  ]);
  if (!(r[1].meta && r[1].meta.changes)) return { ok: true, already: true, order: o }; // the same webhook again
  const q = await env.DB.prepare("SELECT seat FROM orders WHERE id=?").bind(o.id).first(), seat = q ? q.seat : "full";
  if (seat === "ok") await btUnlock(env, b, o.user_id);
  await audit(env, o.user_id, seat === "ok" ? "batch_join" : "batch_paid_no_seat", o.email, `${b.slug} ₹${o.amount / 100} ${paymentId}${seat === "ok" ? "" : " · needs a refund or a seat (" + seat + ")"}`, ip);
  try { await btPayMail(env, o, b, paymentId, seat); } catch (e) { console.error("batch mail", String(e && e.message || e)); }
  return { ok: true, order: o };
}
async function btPayMail(env, o, b, paymentId, seat) {
  if (!env.RESEND_API_KEY) return;
  const link = "https://learn.cyberkalari.com/#b/" + b.slug, amt = "₹" + (o.amount / 100).toLocaleString("en-IN"), st = localToUtc(b.start_day + "T00:00", "Asia/Kolkata");
  const row = (k, v) => `<tr><td style="padding:4px 12px 4px 0;color:#555">${k}</td><td>${esc(v)}</td></tr>`;
  const ok = seat === "ok";
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0B1F4B;font-size:15px;line-height:1.55">` + (ok
    ? `<p>Payment received. Your seat in <b>${esc(b.name)}</b> is confirmed.<br>പണം ലഭിച്ചു. <b>${esc(b.name)}</b>-ൽ നിങ്ങളുടെ seat ഉറപ്പായി.</p>`
    : `<p>We received your payment for <b>${esc(b.name)}</b>, but ${seat === "dup" ? "you already have a seat in this batch" : "the last seat was taken before the payment was confirmed"}. We will contact you to refund it in full${seat === "dup" ? "" : " or to give you a seat"}. You don't need to pay again.<br>നിങ്ങളുടെ payment ലഭിച്ചു, പക്ഷേ ${seat === "dup" ? "ഈ batch-ൽ നിങ്ങൾക്ക് ഇതിനകം seat ഉണ്ട്" : "payment ഉറപ്പാകും മുമ്പ് അവസാന seat പോയി"}. മുഴുവൻ തുകയും refund ചെയ്യാൻ${seat === "dup" ? "" : ", അല്ലെങ്കിൽ seat തരാൻ,"} ഞങ്ങൾ ബന്ധപ്പെടും. വീണ്ടും pay ചെയ്യേണ്ട.</p>`)
    + `<table style="font-size:14px;border-collapse:collapse">${ok && st ? row("Starts", istText(st + 432e5).date) : ""}${row("Amount", amt)}${row("Payment ID", paymentId)}${row("Order ID", o.id)}</table>`
    + (ok ? `<p><a href="${link}" style="display:inline-block;background:#2EC4B6;color:#071533;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Open my batch →</a></p>` : "")
    + (o.policy_text ? `<p style="color:#666;font-size:13px"><b>Refund policy you agreed to:</b><br>${esc(o.policy_text).replace(/\n/g, "<br>")}</p>` : "")
    + `<p style="color:#666;font-size:13px">Log in with this email at learn.cyberkalari.com. Help: support@cyberkalari.com · Cyber Kalari (Dhanu Global Enterprises)</p></div>`;
  await sendMail(env, o.email, ok ? `Seat confirmed: ${b.name}` : `Payment received, seat not confirmed: ${b.name}`, html);
  if (!ok && adminEmail(env)) await sendMail(env, adminEmail(env), `Action needed: paid, no seat (${b.name})`, `<p>${esc(o.email)} paid ${amt} (${esc(paymentId)}) but has no seat: ${esc(seat)}. Open Batches in Cക Learn to give a seat, or refund it in Razorpay.</p>`);
}

// ---------- recorded course that opens for batch students ----------
async function btUnlockCourse(env, b) { return b.unlock_on && b.unlock_course ? env.DB.prepare("SELECT id FROM courses WHERE id=?").bind(b.unlock_course).first() : null; }
async function btUnlock(env, b, uid) { // uid = one student, or null = everyone in the batch
  const src = "batch " + b.id, c = await btUnlockCourse(env, b), end = btAccessEnd(b);
  if (!uid) await env.DB.prepare("DELETE FROM enrollments WHERE source=? AND course_id<>?").bind(src, c ? c.id : 0).run();
  if (!c) return;
  // a course the student bought keeps its own record and is never shortened
  await env.DB.prepare(`INSERT INTO enrollments(user_id,course_id,source,created_at,expires) SELECT user_id,?1,?2,?3,?4 FROM batch_students WHERE batch_id=?5 AND removed_at IS NULL AND (?6=0 OR user_id=?6)
    ON CONFLICT(user_id,course_id) DO UPDATE SET expires=CASE WHEN enrollments.source=excluded.source THEN excluded.expires WHEN enrollments.expires IS NULL THEN NULL ELSE MAX(enrollments.expires,excluded.expires) END`)
    .bind(c.id, src, Date.now(), end, b.id, uid || 0).run();
}
async function btLeave(env, b, uid) {
  await env.DB.batch([env.DB.prepare("UPDATE batch_students SET removed_at=? WHERE batch_id=? AND user_id=? AND removed_at IS NULL").bind(Date.now(), b.id, uid),
    env.DB.prepare("DELETE FROM enrollments WHERE user_id=? AND source=?").bind(uid, "batch " + b.id)]);
  const o = await env.DB.prepare("SELECT b.* FROM batches b JOIN batch_students x ON x.batch_id=b.id WHERE x.user_id=? AND x.removed_at IS NULL").bind(uid).all();
  for (const k of o.results || []) await btUnlock(env, k, uid); // still in another batch: that one opens the course again
}

// ---------- admin ----------
function btClean(d, cur, s) { // checks a batch form; returns { v } or { error }
  const v = { ...cur }, bad = (key, x) => ({ error: { error: "bad_value", key, ...x } });
  const S = (k, n) => { if (d[k] !== undefined) v[k] = txt(d[k], n).replace(/[<>]/g, ""); };
  S("name", 100); S("name_ml", 120); S("about", 3000); S("about_ml", 4000); S("refund_text", 1500); S("refund_text_ml", 2000);
  if (!v.name) return { error: { error: "title_required" } };
  if (d.slug !== undefined) v.slug = slugify(d.slug);
  if (!v.slug) v.slug = slugify(v.name);
  if (!v.slug) return bad("slug");
  if (d.tz !== undefined) { v.tz = String(d.tz).trim(); if (!tzOk(v.tz)) return bad("tz"); }
  for (const k of ["start_day", "end_day"]) { if (d[k] !== undefined) v[k] = String(d[k]).trim(); if (!btDayOk(v[k] || "")) return bad(k); }
  if (v.end_day < v.start_day) return bad("end_day");
  if (d.time_local !== undefined) { v.time_local = String(d.time_local).trim(); if (v.time_local && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time_local)) return bad("time_local"); }
  if (d.days !== undefined) { const a = [...new Set(String(d.days).split(",").map((x) => x.trim()).filter(Boolean))]; if (a.some((x) => !/^[0-6]$/.test(x))) return bad("days"); v.days = a.sort().join(","); }
  for (const [k, lo, hi] of [["seats", 0, 1000], ["fee", 0, 500000], ["access_days", 0, 3650], ["join_before", 0, 240], ["minutes", 10, 600]]) {
    if (d[k] !== undefined) { v[k] = d[k] === "" ? NaN : Number(d[k]); }
    if (!Number.isInteger(v[k]) || v[k] < lo || v[k] > hi) return bad(k, { min: lo, max: hi });
  }
  for (const k of ["show_seats", "sum_pdf", "mail_remind", "mail_new", "mail_rec", "lab_on", "att_on", "quiz_on", "rec_on", "unlock_on"]) if (d[k] !== undefined) v[k] = d[k] && d[k] !== "0" && d[k] !== "off" ? 1 : 0;
  if (d.unlock_course !== undefined) v.unlock_course = Number(d.unlock_course) || 0;
  if (d.join_url !== undefined) { v.join_url = String(d.join_url).trim(); if (v.join_url && !BT_URL_RE.test(v.join_url)) return bad("join_url"); }
  if (d.status !== undefined) { if (!["draft", "open", "closed"].includes(d.status)) return bad("status"); v.status = d.status; }
  if (v.status === "open" && !v.refund_text) return { error: { error: "policy_required" } };
  if (v.status === "open" && !v.fee) return bad("fee", { min: 1, max: 500000 });
  return { v };
}
const BT_COLS = ["slug", "name", "name_ml", "about", "about_ml", "course_id", "start_day", "end_day", "days", "time_local", "minutes", "tz", "seats", "show_seats", "fee", "status", "refund_text", "refund_text_ml", "refund_ml_for", "access_days", "join_url", "join_before", "sum_pdf", "mail_remind", "mail_new", "mail_rec", "lab_on", "att_on", "quiz_on", "rec_on", "unlock_on", "unlock_course"];
async function btDropFile(env, f) { await dropFile(env, f.key); await env.DB.prepare("DELETE FROM batch_files WHERE id=?").bind(f.id).run(); }
async function btAddStudent(env, b, uid, source, orderId, phone) {
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO batch_students(batch_id,user_id,joined_at,source,order_id,phone) VALUES(?,?,?,?,?,?) ON CONFLICT(batch_id,user_id) DO UPDATE SET removed_at=NULL, joined_at=excluded.joined_at, source=excluded.source, order_id=excluded.order_id,
    phone=CASE WHEN excluded.phone<>'' THEN excluded.phone ELSE batch_students.phone END WHERE batch_students.removed_at IS NOT NULL`).bind(b.id, uid, now, source, orderId || null, phone || "").run();
  await btUnlock(env, b, uid);
}
function csvCell(v) { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }

async function batchAdminRoute(req, env, url, me, ip) {
  const p = url.pathname, m = req.method, now = Date.now(), s = await getSettings(env);
  let mt;
  if (p === "/api/admin/batches" && m === "GET") {
    const { results } = await env.DB.prepare(`SELECT b.id,b.slug,b.name,b.start_day,b.end_day,b.status,b.seats,b.fee,c.title course,
      (SELECT COUNT(*) FROM batch_students x WHERE x.batch_id=b.id AND x.removed_at IS NULL) students,
      (SELECT COUNT(*) FROM batch_classes k WHERE k.batch_id=b.id) classes,
      (SELECT COUNT(*) FROM orders o WHERE o.batch_id=b.id AND o.status='paid' AND o.seat IN ('full','dup')) alerts
      FROM batches b LEFT JOIN courses c ON c.id=b.course_id ORDER BY b.start_day DESC, b.id DESC`).all();
    const cs = await env.DB.prepare("SELECT id,title,slug,status FROM courses ORDER BY sort,id").all();
    const cr = await env.DB.prepare("SELECT value FROM settings WHERE key='bt_cron_last'").first();
    return json({ items: results || [], courses: cs.results || [], cron_last: cr ? Number(cr.value) : null, now, on: s.bt_on === "on",
      defaults: { access_days: num(s.bt_access_days, 90), join_before: num(s.bt_join_before, 15), refund_text: s.bt_refund, refund_text_ml: s.bt_refund_ml, unlock_on: s.bt_unlock_on === "on", unlock_slug: s.bt_unlock_slug }, admin_tz: s.bt_admin_tz });
  }
  if (p === "/api/admin/batches" && m === "POST") {
    const d = await bodyBig(req, 60000);
    if (!d) return json({ error: "too_long" }, 413);
    const c = await env.DB.prepare("SELECT id FROM courses WHERE id=?").bind(Number(d.course_id) || 0).first();
    if (!c) return json({ error: "bad_value", key: "course" }, 400);
    const uc = await env.DB.prepare("SELECT id FROM courses WHERE slug=?").bind(s.bt_unlock_slug).first();
    const def = { slug: "", name: "", name_ml: "", about: "", about_ml: "", course_id: c.id, start_day: "", end_day: "", days: "", time_local: "", minutes: 90, tz: "Asia/Kolkata", seats: 15, show_seats: 0, fee: 0, status: "draft",
      refund_text: s.bt_refund, refund_text_ml: s.bt_refund_ml, access_days: num(s.bt_access_days, 90), join_url: "", join_before: num(s.bt_join_before, 15), sum_pdf: 1, mail_remind: 1, mail_new: 1, mail_rec: 1, lab_on: 1, att_on: 1, quiz_on: 1, rec_on: 1, unlock_on: s.bt_unlock_on === "on" ? 1 : 0, unlock_course: uc ? uc.id : 0 };
    def.refund_ml_for = s.bt_refund !== DEFAULTS.bt_refund && s.bt_refund_ml === DEFAULTS.bt_refund_ml ? "old" : await btRev(s.bt_refund);
    const r = btClean(d, def, s); if (r.error) return json(r.error, 400);
    if (await btPolicyMark(def, r.v) && r.v.status === "open") return json({ error: "policy_ml_old" }, 400);
    if (await env.DB.prepare("SELECT id FROM batches WHERE slug=?").bind(r.v.slug).first()) return json({ error: "slug_taken" }, 409);
    await env.DB.prepare(`INSERT INTO batches(${BT_COLS.join(",")},created_at,updated_at) VALUES(${BT_COLS.map(() => "?").join(",")},?,?)`).bind(...BT_COLS.map((k) => r.v[k]), now, now).run();
    const n = await env.DB.prepare("SELECT id FROM batches WHERE slug=?").bind(r.v.slug).first();
    await audit(env, me.id, "batch_add", r.v.name, `${r.v.slug} · ₹${r.v.fee} · ${r.v.seats} seats`, ip);
    return json({ ok: true, id: n.id });
  }
  if ((mt = p.match(/^\/api\/admin\/batches\/(\d+)(?:\/(delete|classes|import|students|export|mail-test))?$/))) {
    const b = await env.DB.prepare("SELECT * FROM batches WHERE id=?").bind(Number(mt[1])).first(), act = mt[2] || "";
    if (!b) return json({ error: "not_found" }, 404);
    if (!act && m === "GET") {
      const [cl, fl, st, al, w] = await env.DB.batch([
        env.DB.prepare("SELECT * FROM batch_classes WHERE batch_id=? ORDER BY starts_at,id").bind(b.id),
        env.DB.prepare("SELECT id,class_id,kind,who,name,size,rev,uploaded_at FROM batch_files WHERE batch_id=? ORDER BY id").bind(b.id),
        env.DB.prepare("SELECT x.*,u.email,u.name,u.status ustatus FROM batch_students x JOIN users u ON u.id=x.user_id WHERE x.batch_id=? AND x.removed_at IS NULL ORDER BY x.joined_at").bind(b.id),
        env.DB.prepare("SELECT o.id,o.email,o.amount,o.payment_id,o.paid_at,o.seat,u.name FROM orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.batch_id=? AND o.status='paid' AND o.seat IN ('full','dup') ORDER BY o.paid_at").bind(b.id),
        env.DB.prepare("SELECT id,email,amount,claim_at FROM orders WHERE batch_id=? AND status<>'paid' AND claim_at IS NOT NULL AND claim_at<? ORDER BY claim_at").bind(b.id, now - 5 * 60e3)]);
      const classes = [];
      for (const c of cl.results || []) classes.push({ ...c, local: utcToLocal(c.starts_at, b.tz), sum_from_l: utcToLocal(c.sum_from, b.tz), lab_from_l: utcToLocal(c.lab_from, b.tz), check_from_l: utcToLocal(c.check_from, b.tz), files_from_l: utcToLocal(c.files_from, b.tz), quiz_from_l: utcToLocal(c.quiz_from, b.tz), rec_from_l: utcToLocal(c.rec_from, b.tz), rev_en: await btRev(c.sum_en), rev_ml: await btRev(c.sum_ml) });
      const held = await btSeats(env, b, now, 0), sc = await btScores(env, s, b, now);
      const cnt = await env.DB.prepare("SELECT c.id,(SELECT COUNT(*) FROM batch_subs x JOIN batch_students y ON y.batch_id=x.batch_id AND y.user_id=x.user_id AND y.removed_at IS NULL WHERE x.class_id=c.id) subs,(SELECT COUNT(*) FROM batch_quiz_q q WHERE q.class_id=c.id) quiz,(SELECT COALESCE(SUM(a.present),0) FROM batch_att a WHERE a.class_id=c.id) present FROM batch_classes c WHERE c.batch_id=?").bind(b.id).all(), cm = new Map((cnt.results || []).map((x) => [x.id, x]));
      for (const c of classes) { const x = cm.get(c.id); c.subs = x.subs; c.quiz_n = x.quiz; c.present = x.present; }
      for (const x of st.results || []) x.score = sc.of(x.user_id);
      return json({ batch: b, policy_old: await btPolicyOld(b), classes, files: fl.results || [], students: st.results || [], alerts: al.results || [], waiting: w.results || [], held: held.held, access_until: btAccessEnd(b), now, admin_tz: s.bt_admin_tz, max_mb: num(s.max_file_mb, 50), rec_mb: num(s.bt_rec_mb, 1500) });
    }
    if (!act && m === "POST") {
      const d = await bodyBig(req, 60000);
      if (!d) return json({ error: "too_long" }, 413);
      const r = btClean(d, b, s); if (r.error) return json(r.error, 400);
      if (await btPolicyMark(b, r.v) && r.v.status === "open") return json({ error: "policy_ml_old" }, 400); // the Malayalam policy still says the old terms
      if (d.course_id !== undefined) { const c = await env.DB.prepare("SELECT id FROM courses WHERE id=?").bind(Number(d.course_id) || 0).first(); if (!c) return json({ error: "bad_value", key: "course" }, 400); r.v.course_id = c.id; }
      if (r.v.slug !== b.slug && await env.DB.prepare("SELECT id FROM batches WHERE slug=? AND id<>?").bind(r.v.slug, b.id).first()) return json({ error: "slug_taken" }, 409);
      await env.DB.prepare(`UPDATE batches SET ${BT_COLS.map((k) => k + "=?").join(",")},updated_at=? WHERE id=?`).bind(...BT_COLS.map((k) => r.v[k]), now, b.id).run();
      const nb = { ...b, ...r.v };
      if (["end_day", "tz", "access_days", "unlock_on", "unlock_course"].some((k) => nb[k] !== b[k])) await btUnlock(env, nb, null);
      const ch = BT_COLS.filter((k) => k !== "refund_ml_for" && r.v[k] !== b[k]).map((k) => /text|about|join_url/.test(k) ? k + " changed" : `${k}: ${b[k]} → ${r.v[k]}`);
      if (ch.length) await audit(env, me.id, "batch_edit", nb.name, ch.join("; ").slice(0, 500), ip);
      return json({ ok: true });
    }
    if (act === "delete" && m === "POST") {
      const n = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM batch_students WHERE batch_id=?1) a,(SELECT COUNT(*) FROM orders WHERE batch_id=?1 AND status='paid') o").bind(b.id).first();
      if (n.a || n.o) return json({ error: "batch_in_use" }, 409); // students or payments: close it instead
      const fs = await env.DB.prepare("SELECT id,key FROM batch_files WHERE batch_id=?").bind(b.id).all();
      for (const f of fs.results || []) await btDropFile(env, f);
      const cs = await env.DB.prepare("SELECT * FROM batch_classes WHERE batch_id=?").bind(b.id).all();
      for (const c of cs.results || []) await btClassWipe(env, c);
      await env.DB.batch(["DELETE FROM batch_classes WHERE batch_id=?", "DELETE FROM batch_quiz_q WHERE batch_id=?", "DELETE FROM batch_quiz_try WHERE batch_id=?", "DELETE FROM batch_holds WHERE batch_id=?", "DELETE FROM batches WHERE id=?"].map((q) => env.DB.prepare(q).bind(b.id)));
      await audit(env, me.id, "batch_delete", b.name, b.slug, ip);
      return json({ ok: true });
    }
    if (act === "classes" && m === "POST") {
      const d = await body(req), kind = d.kind === "doubt" ? "doubt" : "class", at = localToUtc(d.at, b.tz), title = txt(d.title, 160).replace(/[<>]/g, "");
      if (!title) return json({ error: "title_required" }, 400);
      if (at === null) return json({ error: "bad_value", key: "date" }, 400);
      const mins = d.minutes === undefined || d.minutes === "" ? (kind === "doubt" ? 60 : b.minutes) : Number(d.minutes);
      if (!Number.isInteger(mins) || mins < 10 || mins > 600) return json({ error: "bad_value", key: "minutes", min: 10, max: 600 }, 400);
      await env.DB.prepare("INSERT INTO batch_classes(batch_id,no,kind,title,title_ml,starts_at,minutes,created_at,updated_at) SELECT ?1,COALESCE(MAX(no),0)+1,?2,?3,?4,?5,?6,?7,?7 FROM batch_classes WHERE batch_id=?1 AND kind=?2")
        .bind(b.id, kind, title, txt(d.title_ml, 200).replace(/[<>]/g, ""), at, mins, now).run();
      await audit(env, me.id, "class_add", b.name, `${kind}: ${title}`, ip);
      return json({ ok: true });
    }
    if (act === "import" && m === "POST") return btImport(req, env, me, ip, b, now);
    if (act === "students" && m === "POST") {
      const d = await body(req), email = cleanEmail(d.email), phone = String(d.phone || "").replace(/[^\d+]/g, "").slice(0, 16);
      if (!email) return json({ error: "bad_email" }, 400);
      let u = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
      if (u && await btMember(env, b.id, u.id)) return json({ error: "exists_batch" }, 409);
      const n = await btSeats(env, b, now, 0);
      if (b.seats > 0 && n.students + n.held >= b.seats && d.force !== true) return json({ error: "seats_full_admin", held: n.held }, 409);
      if (!u) { await env.DB.prepare("INSERT INTO users(email,name,role,status,created_at) VALUES(?,?,'student','active',?)").bind(email, cleanName(d.name), now).run(); u = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first(); }
      await btAddStudent(env, b, u.id, "admin" + (d.note ? ": " + txt(d.note, 50) : ""), null, phone);
      await audit(env, me.id, "batch_student_add", email, b.slug, ip);
      return json({ ok: true });
    }
    if (act === "export" && m === "GET") {
      const { results } = await env.DB.prepare("SELECT x.*,u.email,u.name FROM batch_students x JOIN users u ON u.id=x.user_id WHERE x.batch_id=? AND x.removed_at IS NULL ORDER BY u.name,u.email").bind(b.id).all();
      const rows = [["Name", "Email", "Phone", "Joined (IST)", "Joined by", "Recording consent", "Attendance %", "Classes attended", "Labs %", "Labs submitted"]], sc = await btScores(env, s, b, now);
      for (const x of results || []) { const y = sc.of(x.user_id); rows.push([x.name, x.email, String(x.phone || "").replace(/^\+?(\d{1,3}?)(\d{10})$/, "$1 $2").trim().replace(/^\+/, ""), istText(x.joined_at).date, x.source, x.rec_consent ? "yes" : "no", y.att == null ? "" : y.att, y.att_n ? `${y.att_p} of ${y.att_n}` : "", y.lab == null ? "" : y.lab, y.lab_total ? `${y.lab_n} of ${y.lab_total}` : ""]); }
      await audit(env, me.id, "batch_export", b.name, (rows.length - 1) + " students", ip);
      return new Response("\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n", { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${b.slug}-students.csv"`, "cache-control": "no-store" } });
    }
    if (act === "mail-test" && m === "POST") {
      const d = await body(req), kind = ["new", "rec"].includes(d.kind) ? d.kind : "remind";
      const c = await env.DB.prepare("SELECT * FROM batch_classes WHERE batch_id=? AND status='planned' ORDER BY (starts_at<?), starts_at LIMIT 1").bind(b.id, now).first() || { no: 1, kind: "class", title: "Sample class", starts_at: now + 72e5, minutes: 90 };
      const x = btMail(s, kind, b, c, me.name || me.email.split("@")[0], ["sum", "lab"]);
      try { await sendMail(env, me.email, "[Test] " + x.subject, x.html, { text: x.text, fromName: s.fb_from || "" }); } catch (_) { return json({ error: "email_failed" }, 502); }
      return json({ ok: true, to: me.email });
    }
  }
  if ((mt = p.match(/^\/api\/admin\/batches\/(\d+)\/students\/(\d+)$/)) && m === "POST") {
    const b = await env.DB.prepare("SELECT * FROM batches WHERE id=?").bind(Number(mt[1])).first(), st = b && await btMember(env, b.id, Number(mt[2]));
    if (!st) return json({ error: "not_found" }, 404);
    const d = await body(req), u = await env.DB.prepare("SELECT email FROM users WHERE id=?").bind(st.user_id).first();
    if (d.remove) { await btLeave(env, b, st.user_id); await audit(env, me.id, "batch_student_remove", u.email, b.slug, ip); return json({ ok: true }); }
    if (d.phone !== undefined) await env.DB.prepare("UPDATE batch_students SET phone=? WHERE batch_id=? AND user_id=?").bind(String(d.phone).replace(/[^\d+]/g, "").slice(0, 16), b.id, st.user_id).run();
    if (d.rec_consent !== undefined) { // written permission for name, face, voice or chat in recordings
      const on = d.rec_consent ? 1 : 0;
      await env.DB.prepare("UPDATE batch_students SET rec_consent=?, rec_consent_at=?, rec_consent_note=? WHERE batch_id=? AND user_id=?").bind(on, on ? now : null, on ? txt(d.note, 200) : "", b.id, st.user_id).run();
      await audit(env, me.id, on ? "rec_consent_on" : "rec_consent_off", u.email, b.slug + (d.note ? " · " + txt(d.note, 200) : ""), ip);
    }
    return json({ ok: true });
  }
  if ((mt = p.match(/^\/api\/admin\/batch-orders\/([A-Za-z0-9_]+)$/)) && m === "POST") { // paid but no seat: give a seat, or note that it was refunded in Razorpay
    const o = await env.DB.prepare("SELECT * FROM orders WHERE id=? AND batch_id IS NOT NULL AND status='paid' AND seat IN ('full','dup')").bind(mt[1]).first(), d = await body(req);
    const b = o && await env.DB.prepare("SELECT * FROM batches WHERE id=?").bind(o.batch_id).first();
    if (!b) return json({ error: "not_found" }, 404);
    if (d.action === "add" && o.seat === "full") { await btAddStudent(env, b, o.user_id, ("razorpay " + o.payment_id).slice(0, 60), o.id, o.phone); await env.DB.prepare("UPDATE orders SET seat='ok' WHERE id=?").bind(o.id).run(); }
    else if (d.action === "refunded") await env.DB.prepare("UPDATE orders SET seat='refunded' WHERE id=?").bind(o.id).run();
    else return json({ error: "bad_value", key: "action" }, 400);
    await audit(env, me.id, "batch_order_" + d.action, o.email, `${b.slug} ${o.payment_id}`, ip);
    return json({ ok: true });
  }
  if ((mt = p.match(/^\/api\/admin\/bclasses\/(\d+)(\/delete|\/file|\/people|\/attendance|\/quiz|\/sub|\/rec-[a-z]+)?$/))) {
    const c = await env.DB.prepare("SELECT * FROM batch_classes WHERE id=?").bind(Number(mt[1])).first(), b = c && await env.DB.prepare("SELECT * FROM batches WHERE id=?").bind(c.batch_id).first();
    if (!b) return json({ error: "not_found" }, 404);
    if (mt[2] === "/delete" && m === "POST") {
      const fs = await env.DB.prepare("SELECT id,key FROM batch_files WHERE class_id=?").bind(c.id).all();
      for (const f of fs.results || []) await btDropFile(env, f);
      await btClassWipe(env, c);
      await env.DB.batch(["DELETE FROM batch_mail WHERE class_id=?", "DELETE FROM batch_classes WHERE id=?"].map((q) => env.DB.prepare(q).bind(c.id)));
      await audit(env, me.id, "class_delete", b.name, c.title, ip);
      return json({ ok: true });
    }
    if (mt[2] === "/file" && m === "PUT") return btUpload(req, env, url, me, ip, s, b, c);
    if (mt[2] && mt[2] !== "/delete" && mt[2] !== "/file") return btAdminClass(req, env, url, me, ip, s, b, c, mt[2].slice(1));
    if (!mt[2] && m === "POST") {
      const d = await bodyBig(req, 200000);
      if (!d) return json({ error: "too_long" }, 413);
      const v = {}, T = (k, n) => { if (d[k] !== undefined) { const t = String(d[k] == null ? "" : d[k]).replace(/\u0000/g, "").replace(/\r\n?/g, "\n").trim(); if (t.length > n) return k; v[k] = t; } return ""; };
      const long = ["sum_en", "sum_ml", "lab_en", "lab_ml"].map((k) => T(k, 40000)).concat(["check_en", "check_ml"].map((k) => T(k, 8000))).find(Boolean);
      if (long) return json({ error: "too_long" }, 413); // never cut the text silently
      if (d.title !== undefined) { v.title = txt(d.title, 160).replace(/[<>]/g, ""); if (!v.title) return json({ error: "title_required" }, 400); }
      if (d.title_ml !== undefined) v.title_ml = txt(d.title_ml, 200).replace(/[<>]/g, "");
      if (d.kind !== undefined) v.kind = d.kind === "doubt" ? "doubt" : "class";
      if (d.status !== undefined) { if (!["planned", "done", "cancelled"].includes(d.status)) return json({ error: "bad_value", key: "status" }, 400); v.status = d.status; }
      if (d.at !== undefined) { const at = localToUtc(d.at, b.tz); if (at === null) return json({ error: "bad_value", key: "date" }, 400); v.starts_at = at; }
      for (const [k, lo, hi] of [["minutes", 10, 600], ["no", 1, 999]]) if (d[k] !== undefined) { v[k] = Number(d[k]); if (!Number.isInteger(v[k]) || v[k] < lo || v[k] > hi) return json({ error: "bad_value", key: k, min: lo, max: hi }, 400); }
      if (d.join_url !== undefined) { v.join_url = String(d.join_url).trim(); if (v.join_url && !BT_URL_RE.test(v.join_url)) return json({ error: "bad_value", key: "join_url" }, 400); }
      if (d.rec_ok !== undefined) v.rec_ok = d.rec_ok && d.rec_ok !== "0" ? 1 : 0;
      for (const k of ["sum", "lab", "check", "files", "quiz", "rec"]) {
        if (d[k + "_vis"] !== undefined) { if (!BT_VIS.includes(d[k + "_vis"])) return json({ error: "bad_value", key: k + "_vis" }, 400); v[k + "_vis"] = d[k + "_vis"]; }
        if ((v[k + "_vis"] || c[k + "_vis"]) === "date" && (d[k + "_from"] !== undefined || !c[k + "_from"])) { const at = localToUtc(d[k + "_from"], b.tz); if (at === null) return json({ error: "bad_value", key: k + "_from" }, 400); v[k + "_from"] = at; }
      }
      if ((v.rec_vis || c.rec_vis) !== "hidden" && c.rec_kind !== "none" && !(v.rec_ok !== undefined ? v.rec_ok : c.rec_ok)) return json({ error: "rec_check_first" }, 400); // nobody but the teacher in it, or written permission
      if (c.rec_kind === "none") { delete v.rec_vis; delete v.rec_ok; delete v.rec_from; }
      const ks = Object.keys(v);
      if (ks.length) {
        await env.DB.prepare(`UPDATE batch_classes SET ${ks.map((k) => k + "=?").join(",")},updated_at=? WHERE id=?`).bind(...ks.map((k) => v[k]), now, c.id).run();
        const ch = ks.filter((k) => v[k] !== c[k]); if (ch.length) await audit(env, me.id, "class_edit", `${b.name} · ${c.title}`.slice(0, 200), ch.join(", "), ip);
      }
      return json({ ok: true, rev_en: await btRev(v.sum_en !== undefined ? v.sum_en : c.sum_en), rev_ml: await btRev(v.sum_ml !== undefined ? v.sum_ml : c.sum_ml) });
    }
  }
  if ((mt = p.match(/^\/api\/admin\/bfiles\/(\d+)(\/raw|\/delete)?$/))) {
    const f = await env.DB.prepare("SELECT * FROM batch_files WHERE id=?").bind(Number(mt[1])).first();
    if (!f) return json({ error: "not_found" }, 404);
    if (mt[2] === "/raw" && m === "GET") { // admin login only (Authorization header): slides for the presenter view
      const o = env.FILES && await env.FILES.get(f.key);
      if (!o) return json({ error: "not_found" }, 404);
      return new Response(o.body, { headers: { "content-type": f.kind === "lab" ? "application/octet-stream" : "application/pdf", "content-length": String(f.size), "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-disposition": `inline; filename="${f.name.replace(/[^\w.\- ]/g, "_")}"` } });
    }
    if (mt[2] === "/delete" && m === "POST") { await btDropFile(env, f); await audit(env, me.id, "batch_file_delete", f.name, f.kind + " " + f.who, ip); return json({ ok: true }); }
    if (!mt[2] && m === "POST") { // student / instructor switch
      const d = await body(req);
      if (f.kind !== "lab" || !["student", "instructor"].includes(d.who)) return json({ error: "bad_value", key: "who" }, 400);
      await env.DB.prepare("UPDATE batch_files SET who=? WHERE id=?").bind(d.who, f.id).run();
      await env.DB.prepare("UPDATE batch_classes SET updated_at=? WHERE id=?").bind(now, f.class_id).run();
      await audit(env, me.id, "batch_file_who", f.name, d.who, ip);
      return json({ ok: true });
    }
  }
  return json({ error: "not_found" }, 404);
}
// paste a whole schedule: "class | Title | Malayalam title | 2027-01-12 20:00 | 90". Date and minutes are optional: the next batch day and time are used.
async function btImport(req, env, me, ip, b, now) {
  const d = await bodyBig(req, 60000);
  if (!d) return json({ error: "too_long" }, 413);
  const lines = String(d.text || "").replace(/\r/g, "").split("\n"), items = [], errors = [], days = String(b.days || "").split(",").filter(Boolean).map(Number);
  const last = await env.DB.prepare("SELECT MAX(starts_at) t FROM batch_classes WHERE batch_id=?").bind(b.id).first();
  let prev = last && last.t ? utcToLocal(last.t, b.tz).slice(0, 10) : "";
  const nextDay = () => { let t = prev ? Date.parse(prev) + 864e5 : Date.parse(b.start_day); for (let i = 0; i < 8; i++, t += 864e5) if (days.includes(new Date(t).getUTCDay())) return new Date(t).toISOString().slice(0, 10); return ""; };
  lines.forEach((ln, i) => {
    if (!ln.trim()) return;
    const c = ln.split("|").map((x) => x.trim()), k = c[0].toLowerCase();
    if (!["class", "doubt"].includes(k)) return errors.push({ line: i + 1, why: "kind" });
    const title = txt(c[1], 160).replace(/[<>]/g, "");
    if (!title) return errors.push({ line: i + 1, why: "title" });
    let at;
    if (c[3]) { at = localToUtc(c[3], b.tz); if (at === null) return errors.push({ line: i + 1, why: "date" }); }
    else { const dy = b.time_local ? nextDay() : ""; if (!dy) return errors.push({ line: i + 1, why: "nodate" }); at = localToUtc(dy + "T" + b.time_local, b.tz); }
    prev = utcToLocal(at, b.tz).slice(0, 10);
    const mins = c[4] ? Number(c[4]) : k === "doubt" ? 60 : b.minutes;
    if (!Number.isInteger(mins) || mins < 10 || mins > 600) return errors.push({ line: i + 1, why: "minutes" });
    items.push({ kind: k, title, title_ml: txt(c[2], 200).replace(/[<>]/g, ""), starts_at: at, minutes: mins });
  });
  if (errors.length || !items.length || d.preview) return json({ ok: !errors.length && !!items.length, preview: true, items, errors }, errors.length || !items.length ? 400 : 200);
  if (items.length > 100) return json({ error: "bad_value", key: "lines", min: 1, max: 100 }, 400);
  const mx = await env.DB.prepare("SELECT COALESCE(MAX(CASE WHEN kind='class' THEN no END),0) c, COALESCE(MAX(CASE WHEN kind='doubt' THEN no END),0) d FROM batch_classes WHERE batch_id=?").bind(b.id).first();
  await env.DB.batch(items.map((x) => env.DB.prepare("INSERT INTO batch_classes(batch_id,no,kind,title,title_ml,starts_at,minutes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)")
    .bind(b.id, x.kind === "class" ? ++mx.c : ++mx.d, x.kind, x.title, x.title_ml, x.starts_at, x.minutes, now, now)));
  await audit(env, me.id, "class_import", b.name, items.length + " rows", ip);
  return json({ ok: true, added: items.length });
}
async function btUpload(req, env, url, me, ip, s, b, c) {
  if (!env.FILES) return json({ error: "files_not_bound" }, 500);
  const kind = url.searchParams.get("kind"), q = url.searchParams, name = txt(q.get("name"), 120).replace(/[\\/<>"]/g, "_"), ext = (name.split(".").pop() || "").toLowerCase();
  if (!["slides", "lab", "sum_en", "sum_ml"].includes(kind)) return json({ error: "bad_value", key: "kind" }, 400);
  const allowed = kind === "lab" ? Object.keys(BT_LAB_EXT) : ["pdf"], who = kind === "lab" ? q.get("who") : "admin";
  if (!name || !allowed.includes(ext)) return json({ error: "bad_file_type", allowed }, 400);
  if (kind === "lab" && !["student", "instructor"].includes(who)) return json({ error: "bad_value", key: "who" }, 400); // must be chosen: no silent default
  const size = Number(req.headers.get("content-length")) || 0, mb = num(s.max_file_mb, 50);
  if (!size) return json({ error: "empty_file" }, 400);
  if (size > mb * 1048576) return json({ error: "file_too_big", max_mb: mb }, 413);
  let marks = null, rev = "";
  if (kind.startsWith("sum_")) {
    rev = txt(q.get("rev"), 20);
    if (rev !== await btRev(kind === "sum_en" ? c.sum_en : c.sum_ml)) return json({ error: "sum_changed" }, 409);
    try { const k = JSON.parse(req.headers.get("X-PDF-Marks") || "null"); if (Array.isArray(k) && k.length && k.length <= 500 && k.every((n) => Number.isInteger(n) && n > 0 && n + PDF_MARK_LEN < size)) marks = JSON.stringify(k); } catch (_) { marks = null; }
    if (!marks) return json({ error: "no_marks" }, 400); // without the placeholder the email could not be printed
  }
  const key = `b${b.id}/k${c.id}/${kind}-${randToken().slice(0, 12)}.${ext}`;
  await env.FILES.put(key, req.body, { httpMetadata: { contentType: kind === "lab" ? BT_LAB_EXT[ext] : "application/pdf" } });
  const old = kind === "lab" ? { results: [] } : await env.DB.prepare("SELECT id,key FROM batch_files WHERE class_id=? AND kind=?").bind(c.id, kind).all(), now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO batch_files(batch_id,class_id,kind,who,key,name,size,marks,rev,uploaded_at) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(b.id, c.id, kind, who, key, name, size, marks, rev, now),
    env.DB.prepare("INSERT OR REPLACE INTO files(key,size,type,name,lesson_id,uploaded_at,uploaded_by) VALUES(?,?,?,?,NULL,?,?)").bind(key, size, "batch_" + kind, name, now, me.id),
    env.DB.prepare("UPDATE batch_classes SET updated_at=? WHERE id=?").bind(now, c.id)]);
  for (const f of old.results || []) await btDropFile(env, f);
  await audit(env, me.id, "batch_file_upload", `${b.name} · ${c.title}`.slice(0, 200), `${kind}${kind === "lab" ? " (" + who + ")" : ""}: ${name} (${Math.round(size / 1024)} KB)`, ip);
  return json({ ok: true, size });
}

// ---------- emails: class reminder and "new material" (needs a Cron Trigger every 15 minutes) ----------
const BT_ITEMS = { sum: "Daily summary", lab: "Lab steps", files: "Packet Tracer files", check: "Self-check list", quiz: "Class quiz", rec: "Class recording" };
function btMail(s, kind, b, c, name, items) {
  let first = String(name || "").trim().split(/\s+/)[0] || "there"; first = first.charAt(0).toUpperCase() + first.slice(1);
  const w = istText(c.starts_at), map = { name: first, batch: b.name, class: `${c.kind === "doubt" ? "Doubt session" : "Class"} ${c.no}: ${c.title}`, date: w.date, time: w.time, minutes: String(c.minutes),
    link: "https://learn.cyberkalari.com/#b/" + b.slug, items: (items || []).map((x) => "- " + (BT_ITEMS[x] || x)).join("\n") };
  const fill = (t) => String(t).replace(/\{(name|batch|class|date|time|minutes|link|items)\}/g, (_, k) => map[k]);
  const tk = { new: "new", rec: "rec", remind: "remind" }[kind];
  const subject = fill(s[`bt_${tk}_subject`]).replace(/[\r\n]+/g, " ").slice(0, 180), text = fill(s[`bt_${tk}_body`]), foot = `You get this email because you are in ${b.name} on ${s.app_name}.`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#14213D">` + text.split(/\n\s*\n/).map((x) => "<p>" + esc(x).split(esc(map.link)).join(`<a href="${esc(map.link)}">${esc(map.link)}</a>`).replace(/\n/g, "<br>") + "</p>").join("\n") + `<p style="color:#777;font-size:12px">--<br>${esc(foot)}</p></div>`;
  return { subject, html, text: text + "\n\n--\n" + foot };
}
// Each student gets each email once: a row in batch_mail is claimed first, and given back only if the send failed.
async function btSendAll(env, s, b, c, kind, tag, items) {
  if (!env.RESEND_API_KEY) return false;
  const stamp = Date.now() * 1000 + rndInt(1000);
  await env.DB.prepare(`INSERT OR IGNORE INTO batch_mail(class_id,user_id,kind,sent_at) SELECT ?1,x.user_id,?2,?3 FROM batch_students x JOIN users u ON u.id=x.user_id WHERE x.batch_id=?4 AND x.removed_at IS NULL AND u.status='active'`).bind(c.id, tag, stamp, b.id).run();
  const { results } = await env.DB.prepare("SELECT u.id,u.email,u.name FROM batch_mail k JOIN users u ON u.id=k.user_id WHERE k.class_id=? AND k.kind=? AND k.sent_at=? ORDER BY u.id").bind(c.id, tag, stamp).all(), list = results || [];
  let from = env.MAIL_FROM || "Cyber Kalari Learn <learn@cyberkalari.com>"; if (s.fb_from) from = `${s.fb_from.replace(/[<>"\r\n]/g, "").slice(0, 60)} <${(from.match(/<([^>]+)>/) || [0, from])[1]}>`;
  let ok = true;
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100), msgs = part.map((u) => { const x = btMail(s, kind, b, c, u.name || u.email.split("@")[0], items); return { from, to: [u.email], reply_to: env.REPLY_TO || "support@cyberkalari.com", subject: x.subject, html: x.html, text: x.text }; });
    let good = false;
    try { const r = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": (await sha(`${c.id}|${tag}|${part.map((u) => u.id).join(",")}|${JSON.stringify(msgs)}`)).slice(0, 60) }, body: JSON.stringify(msgs) }); good = r.ok; if (!r.ok) console.error("batch mail", r.status); } catch (e) { console.error("batch mail", String(e && e.message || e)); }
    if (!good) { ok = false; await env.DB.prepare(`DELETE FROM batch_mail WHERE class_id=? AND kind=? AND sent_at=? AND user_id IN (${part.map((u) => Number(u.id)).join(",")})`).bind(c.id, tag, stamp).run(); }
  }
  if (list.length && ok) await audit(env, null, kind === "new" ? "batch_new_mail" : kind === "rec" ? "batch_rec_mail" : "batch_reminder", b.name, `${c.kind} ${c.no} → ${list.length} students`, null);
  return ok;
}
async function batchCron(env, s, now) {
  await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('bt_cron_last',?)").bind(String(now)).run();
  await env.DB.prepare("DELETE FROM batch_holds WHERE until<?").bind(now - 864e5).run();
  if (s.bt_on !== "on") return;
  if (s.bt_remind_on === "on") {
    const { results } = await env.DB.prepare(`SELECT c.id,c.no,c.kind,c.title,c.starts_at,c.minutes,c.batch_id FROM batch_classes c JOIN batches b ON b.id=c.batch_id
      WHERE b.status<>'draft' AND b.mail_remind=1 AND c.status='planned' AND c.starts_at>? AND c.starts_at<=? AND c.reminder_sent<>c.starts_at ORDER BY c.starts_at LIMIT 5`).bind(now, now + num(s.bt_remind_hours, 2) * 3600e3).all();
    for (const c of results || []) { const b = await env.DB.prepare("SELECT * FROM batches WHERE id=?").bind(c.batch_id).first();
      if (await btSendAll(env, s, b, c, "remind", "remind:" + c.starts_at)) await env.DB.prepare("UPDATE batch_classes SET reminder_sent=? WHERE id=?").bind(c.starts_at, c.id).run(); }
  }
  // material that became visible: one email per class for each kind of material, a little after the last change so several uploads go together
  const { results } = await env.DB.prepare(`SELECT c.id,c.no,c.kind,c.title,c.starts_at,c.minutes,c.batch_id,c.mat_told,c.updated_at,c.sum_vis,c.sum_from,c.lab_vis,c.lab_from,c.check_vis,c.check_from,c.files_vis,c.files_from,c.quiz_vis,c.quiz_from,c.rec_vis,c.rec_from,b.mail_new,b.mail_rec,b.quiz_on,b.rec_on,(c.rec_kind<>'none' AND c.rec_ok=1) h_rec,(SELECT COUNT(*)>=3 FROM batch_quiz_q q WHERE q.class_id=c.id) h_quiz,
      (c.sum_en<>'' OR c.sum_ml<>'') h_sum,(c.lab_en<>'' OR c.lab_ml<>'') h_lab,(c.check_en<>'' OR c.check_ml<>'') h_check,(SELECT COUNT(*) FROM batch_files f WHERE f.class_id=c.id AND f.kind='lab' AND f.who='student') h_files
    FROM batch_classes c JOIN batches b ON b.id=c.batch_id WHERE b.status<>'draft' AND c.updated_at<=? AND (c.sum_vis<>'hidden' OR c.lab_vis<>'hidden' OR c.check_vis<>'hidden' OR c.files_vis<>'hidden' OR c.quiz_vis<>'hidden' OR c.rec_vis<>'hidden') ORDER BY c.updated_at DESC LIMIT 300`).bind(now - num(s.bt_new_wait, 15) * 60e3).all();
  let sent = 0;
  for (const c of results || []) {
    const told = String(c.mat_told || "").split(",").filter(Boolean), live = (k) => (k !== "quiz" && k !== "rec") || (btOn(s, c, k));
    const fresh = ["sum", "lab", "files", "check", "quiz", "rec"].filter((k) => c["h_" + k] && live(k) && btVisible(c[k + "_vis"], c[k + "_from"], now) && !told.includes(k)), mat = fresh.filter((k) => k !== "rec"), done = [];
    if (!fresh.length || sent >= 5) continue;
    sent++;
    const b = await env.DB.prepare("SELECT * FROM batches WHERE id=?").bind(c.batch_id).first(), over = btAccessEnd(b) < now;
    // switched off: marked as told, so turning it on later doesn't send old news
    if (mat.length && (s.bt_new_on !== "on" || !c.mail_new || over || await btSendAll(env, s, b, c, "new", "new:" + mat.join(","), mat))) done.push(...mat);
    if (fresh.includes("rec") && (s.bt_rec_mail_on !== "on" || !c.mail_rec || over || await btSendAll(env, s, b, c, "rec", "rec", ["rec"]))) done.push("rec");
    if (done.length) await env.DB.prepare("UPDATE batch_classes SET mat_told=? WHERE id=?").bind(told.concat(done).join(","), c.id).run();
  }
  // an upload that was never finished keeps its pieces in R2: remove them after a day
  const ups = await env.DB.prepare("SELECT * FROM batch_uploads WHERE created_at<? LIMIT 3").bind(now - 864e5).all();
  for (const x of ups.results || []) await btAbortUpload(env, x);
}

// =====================================================================
// Step 6: live batches, release 1b (learn-4.50): lab self-check submissions, attendance, class quiz, recordings
// Each part has a master switch in Settings and a switch per batch; quiz and recording also have the class visibility switch.
// =====================================================================
const BT_SUB_EXT = ["pkt", "pka"], BT_REC_EXT = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" }, BT_PART = 20 * 1048576, BT_QUIZ_MIN = 3;
function btOn(s, b, k) { return s["bt_" + k + "_on"] === "on" && !!b[k + "_on"]; } // k: lab, att, quiz, rec
// One list for both languages, so a tick means the same line everywhere. If the Malayalam list has a different number of lines, the English lines are used.
function btCheckItems(c) {
  const f = (x) => String(x || "").split("\n").map((l) => l.replace(/^\s*(?:[-•*]|\[ ?\])\s*/, "").trim()).filter(Boolean), en = f(c.check_en), ml = f(c.check_ml);
  if (!en.length) return ml.map((x) => ({ en: x, ml: x }));
  return en.map((x, i) => ({ en: x, ml: ml.length === en.length ? ml[i] : x }));
}
async function btCheckRev(c) { return btRev(JSON.stringify(btCheckItems(c).map((x) => x.en))); }
const BT_ATT_SQL = `SELECT a.user_id, SUM(a.present) p, COUNT(*) n FROM batch_att a JOIN batch_classes c ON c.id=a.class_id WHERE c.batch_id=?1 AND c.status<>'cancelled' AND (?2=1 OR c.kind='class') AND (?3=0 OR a.user_id=?3) GROUP BY a.user_id`;
function btPct(p, n) { return n ? Math.round((p * 100) / n) : null; }
async function btAtt(env, s, b, uid) { return (await env.DB.prepare(BT_ATT_SQL).bind(b.id, s.bt_att_doubt === "on" ? 1 : 0, uid || 0).all()).results || []; }

// what one student gets on top of the class materials
async function btExtras(env, s, b, uid, rows, now) {
  const out = { att: null, by: {} };
  const [a, l, q, t] = await env.DB.batch([
    env.DB.prepare("SELECT class_id,present FROM batch_att WHERE user_id=? AND class_id IN (SELECT id FROM batch_classes WHERE batch_id=?)").bind(uid, b.id),
    env.DB.prepare("SELECT class_id,ticks,total,rev,file_name,submitted_at FROM batch_subs WHERE user_id=? AND batch_id=?").bind(uid, b.id),
    env.DB.prepare("SELECT class_id,COUNT(*) n FROM batch_quiz_q WHERE batch_id=? GROUP BY class_id").bind(b.id),
    env.DB.prepare("SELECT class_id,SUM(submitted_at IS NOT NULL) n,MAX(pct) best,SUM(submitted_at IS NULL) opened FROM batch_quiz_try WHERE user_id=? AND batch_id=? GROUP BY class_id").bind(uid, b.id)]);
  const m = (r) => new Map((r.results || []).map((x) => [x.class_id, x])), am = m(a), lm = m(l), qm = m(q), tm = m(t), tries = num(s.bt_quiz_tries, 3);
  if (btOn(s, b, "att")) { const x = (await btAtt(env, s, b, uid))[0]; if (x) out.att = { present: x.p, total: x.n, pct: btPct(x.p, x.n) }; }
  for (const c of rows) {
    const o = out.by[c.id] = {}, at = am.get(c.id), sb = lm.get(c.id), qn = qm.get(c.id), tr = tm.get(c.id);
    if (btOn(s, b, "att") && at && c.status !== "cancelled") o.att = at.present ? "p" : "a";
    if (btVisible(c.check_vis, c.check_from, now) && btCheckItems(c).length) {
      o.lab = { on: btOn(s, b, "lab"), items: btCheckItems(c), file_ok: s.bt_lab_file_on === "on", max_mb: num(s.bt_lab_mb, 5) };
      if (sb) { const same = sb.rev === await btCheckRev(c); o.lab.sub = { ticks: same ? JSON.parse(sb.ticks) : [], n: JSON.parse(sb.ticks).length, total: sb.total, at: sb.submitted_at, file: sb.file_name || "", changed: !same }; }
    }
    if (btOn(s, b, "quiz") && btVisible(c.quiz_vis, c.quiz_from, now) && qn && qn.n >= BT_QUIZ_MIN) o.quiz = { n: qn.n, done: tr ? tr.n : 0, best: tr ? tr.best : null, open: !!(tr && tr.opened), left: tries ? Math.max(0, tries - (tr ? tr.n : 0)) : null };
    if (btOn(s, b, "rec") && btVisible(c.rec_vis, c.rec_from, now) && c.rec_kind !== "none" && c.rec_ok) o.rec = true;
  }
  return out;
}

// ---------- student actions: /api/batches/:slug/c/:classId/(submit|file|quiz-start|quiz-submit|rec) ----------
async function btStudentClass(req, env, url, me, s, b, st, cid, act, ip) {
  const now = Date.now(), staff = me.role === "admin", m = req.method;
  if (!st && !staff) return json({ error: "not_found" }, 404);
  if (!staff && btAccessEnd(b) < now) return json({ error: "batch_over" }, 403);
  const c = await env.DB.prepare("SELECT * FROM batch_classes WHERE id=? AND batch_id=?").bind(cid, b.id).first();
  if (!c) return json({ error: "not_found" }, 404);
  if (act === "submit" || act === "file") {
    const items = btCheckItems(c);
    if (!btOn(s, b, "lab") || !btVisible(c.check_vis, c.check_from, now) || !items.length) return json({ error: "not_found" }, 404);
    if (!st) return json({ error: "students_only" }, 403); // the admin only looks at the page
    if (act === "submit" && m === "POST") {
      const d = await body(req), rev = await btCheckRev(c), t = d.ticks;
      if (d.total !== items.length) return json({ error: "list_changed" }, 409); // the list was edited after the page was opened
      if (!Array.isArray(t) || !t.length || t.length > items.length || t.some((x) => !Number.isInteger(x) || x < 0 || x >= items.length) || new Set(t).size !== t.length) return json({ error: "tick_first" }, 400);
      await env.DB.prepare(`INSERT INTO batch_subs(class_id,user_id,batch_id,ticks,total,rev,first_at,submitted_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?7)
        ON CONFLICT(class_id,user_id) DO UPDATE SET ticks=excluded.ticks,total=excluded.total,rev=excluded.rev,submitted_at=excluded.submitted_at`).bind(c.id, me.id, b.id, JSON.stringify(t.slice().sort((x, y) => x - y)), items.length, rev, now).run();
      return json({ ok: true, at: now, n: t.length, total: items.length });
    }
    if (act === "file" && m === "PUT") {
      if (!env.FILES) return json({ error: "files_not_bound" }, 500);
      if (s.bt_lab_file_on !== "on") return json({ error: "not_found" }, 404);
      const old = await env.DB.prepare("SELECT file_key FROM batch_subs WHERE class_id=? AND user_id=?").bind(c.id, me.id).first();
      if (!old) return json({ error: "tick_first" }, 409);
      const name = txt(url.searchParams.get("name"), 120).replace(/[\\/<>"]/g, "_"), ext = (name.split(".").pop() || "").toLowerCase(), size = Number(req.headers.get("content-length")) || 0, mb = num(s.bt_lab_mb, 5);
      if (!BT_SUB_EXT.includes(ext)) return json({ error: "bad_file_type", allowed: BT_SUB_EXT }, 400);
      if (!size) return json({ error: "empty_file" }, 400);
      if (size > mb * 1048576) return json({ error: "file_too_big", max_mb: mb }, 413);
      const n = await env.DB.prepare("SELECT COUNT(*) n FROM audit WHERE user_id=? AND action='lab_file' AND ts>?").bind(me.id, now - 3600e3).first();
      if (n.n >= 20) return json({ error: "too_many" }, 429);
      const key = `b${b.id}/k${c.id}/sub-${me.id}-${randToken().slice(0, 12)}.${ext}`;
      await env.FILES.put(key, req.body, { httpMetadata: { contentType: "application/octet-stream" } });
      await env.DB.batch([env.DB.prepare("UPDATE batch_subs SET file_key=?,file_name=?,file_size=?,submitted_at=? WHERE class_id=? AND user_id=?").bind(key, name, size, now, c.id, me.id),
        env.DB.prepare("INSERT OR REPLACE INTO files(key,size,type,name,lesson_id,uploaded_at,uploaded_by) VALUES(?,?,'batch_sub',?,NULL,?,?)").bind(key, size, name, now, me.id)]);
      if (old.file_key) await dropFile(env, old.file_key);
      await audit(env, me.id, "lab_file", me.email, `${b.slug} · ${c.kind} ${c.no} · ${name}`.slice(0, 200), ip);
      return json({ ok: true, name });
    }
  }
  if (act === "quiz-start" && m === "POST" || act === "quiz-submit" && m === "POST") {
    if (!btOn(s, b, "quiz") || !btVisible(c.quiz_vis, c.quiz_from, now)) return json({ error: "not_found" }, 404);
    const tries = staff && !st ? 0 : num(s.bt_quiz_tries, 3);
    if (act === "quiz-start") {
      const get = () => env.DB.prepare("SELECT * FROM batch_quiz_try WHERE class_id=? AND user_id=? AND submitted_at IS NULL").bind(c.id, me.id).first();
      let a = await get();
      if (!a) {
        const [qr, tr] = await env.DB.batch([env.DB.prepare("SELECT q,q_ml,opts,answer,expl,expl_ml FROM batch_quiz_q WHERE class_id=? ORDER BY sort,id").bind(c.id),
          env.DB.prepare("SELECT COUNT(*) n FROM batch_quiz_try WHERE class_id=? AND user_id=?").bind(c.id, me.id)]);
        const qs = qr.results || [];
        if (qs.length < BT_QUIZ_MIN) return json({ error: "not_found" }, 404);
        if (tries && tr.results[0].n >= tries) return json({ error: "quiz_no_tries" }, 429);
        // the questions are copied into the try, so editing the quiz later never changes a started or finished one
        const items = shuffled(qs).map((x) => { const o = JSON.parse(x.opts), p = shuffled([...o.keys()]); return { q: x.q, q_ml: x.q_ml, o: p.map((i) => o[i]), a: p.indexOf(x.answer), e: x.expl, e_ml: x.expl_ml }; });
        await env.DB.prepare("INSERT OR IGNORE INTO batch_quiz_try(class_id,user_id,batch_id,items,started_at) VALUES(?,?,?,?,?)").bind(c.id, me.id, b.id, JSON.stringify(items), now).run();
        a = await get();
      }
      return json({ id: a.id, title: c.title, title_ml: c.title_ml, no: c.no, kind: c.kind, questions: JSON.parse(a.items).map((x) => ({ q: x.q, q_ml: x.q_ml, opts: x.o.map((y) => y[0]), opts_ml: x.o.map((y) => y[1] || "") })) });
    }
    const d = await body(req), a = await env.DB.prepare("SELECT * FROM batch_quiz_try WHERE id=? AND class_id=? AND user_id=?").bind(Number(d.id) || 0, c.id, me.id).first();
    if (!a) return json({ error: "not_found" }, 404);
    if (a.submitted_at) return json({ error: "quiz_closed" }, 409);
    const items = JSON.parse(a.items), ans = items.map((_, i) => (Array.isArray(d.answers) && Number.isInteger(d.answers[i]) && d.answers[i] >= 0 && d.answers[i] < items[i].o.length ? d.answers[i] : -1));
    const score = items.filter((x, i) => ans[i] === x.a).length, total = items.length, pct = Math.floor((score * 100) / total);
    const u = await env.DB.prepare("UPDATE batch_quiz_try SET answers=?,score=?,total=?,pct=?,submitted_at=? WHERE id=? AND submitted_at IS NULL").bind(JSON.stringify(ans), score, total, pct, now, a.id).run();
    if (!(u.meta && u.meta.changes)) return json({ error: "quiz_closed" }, 409);
    const r = await env.DB.prepare("SELECT COUNT(*) n,MAX(pct) best FROM batch_quiz_try WHERE class_id=? AND user_id=? AND submitted_at IS NOT NULL").bind(c.id, me.id).first(), left = tries ? Math.max(0, tries - r.n) : null;
    const show = s.bt_quiz_review === "each" || (s.bt_quiz_review === "end" && (left === 0 || pct === 100));
    return json({ score, total, pct, best: r.best, left, review: show ? items.map((x) => ({ c: x.a, e: x.e || "", e_ml: x.e_ml || "" })) : null, later: !show && s.bt_quiz_review === "end" });
  }
  if (act === "rec" && m === "GET") {
    if (!btOn(s, b, "rec") || !btVisible(c.rec_vis, c.rec_from, now) || c.rec_kind === "none" || !c.rec_ok) return json({ error: "not_found" }, 404);
    if (c.rec_kind === "youtube") return json({ kind: "youtube", id: c.rec_ref });
    return json({ kind: "r2", url: await btRecUrl(env, new URL(req.url).origin, c.id, me.id, Math.min(now + num(s.link_hours, 6) * 3600e3, staff ? Infinity : btAccessEnd(b))), wm: s.watermark_on === "on" ? me.email : "" });
  }
  return json({ error: "not_found" }, 404);
}
async function btRecUrl(env, base, cid, uid, e) { e = Math.floor(e); return `${base}/api/bv/${cid}?u=${uid}&e=${e}&s=${await sign(env, `bv|${cid}|${uid}|${e}`)}`; }
// the video itself: streamed in pieces, every rule checked again on every request, never offered as a download
async function serveBatchVideo(req, env, url, cid) {
  const T = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }, no = (t, st) => new Response(t, { status: st, headers: T }), now = Date.now();
  const u = Number(url.searchParams.get("u")), e = Number(url.searchParams.get("e"));
  if (!u || !e || e < now) return no("Link expired. Open the class page again.", 403);
  if (!safeEq(await sign(env, `bv|${cid}|${u}|${e}`), url.searchParams.get("s") || "")) return no("Bad link", 403);
  if (req.headers.get("sec-fetch-dest") === "document") return no("Please watch the recording in the app: learn.cyberkalari.com", 403); // the link pasted into a new tab
  const usr = await env.DB.prepare("SELECT status,role FROM users WHERE id=?").bind(u).first();
  if (!usr || usr.status !== "active") return no("Account blocked", 403);
  const c = await env.DB.prepare("SELECT batch_id,rec_kind,rec_ref,rec_ok,rec_vis,rec_from FROM batch_classes WHERE id=?").bind(cid).first(), b = c && await env.DB.prepare("SELECT * FROM batches WHERE id=?").bind(c.batch_id).first();
  if (!b || c.rec_kind !== "r2" || !env.FILES) return no("Not found", 404);
  if (usr.role !== "admin") {
    const s = await getSettings(env);
    if (s.bt_on !== "on" || !btOn(s, b, "rec") || b.status === "draft" || !(await btMember(env, b.id, u)) || btAccessEnd(b) < now) return no("No access", 403);
    if (!c.rec_ok || !btVisible(c.rec_vis, c.rec_from, now)) return no("Not available", 403);
  }
  const o = await env.FILES.get(c.rec_ref, { range: req.headers });
  if (!o) return no("Not found", 404);
  const h = new Headers(); o.writeHttpMetadata(h);
  h.set("etag", o.httpEtag); h.set("accept-ranges", "bytes"); h.set("cache-control", "private, no-store"); h.set("x-content-type-options", "nosniff"); h.set("content-disposition", "inline");
  let st = 200;
  if (o.range && req.headers.get("range")) {
    let off = o.range.offset, len = o.range.length;
    if (o.range.suffix !== undefined) { off = o.size - o.range.suffix; len = o.range.suffix; }
    if (off === undefined) off = 0;
    if (len === undefined) len = o.size - off;
    st = 206; h.set("content-range", `bytes ${off}-${off + len - 1}/${o.size}`); h.set("content-length", String(len));
  } else h.set("content-length", String(o.size));
  return new Response(req.method === "HEAD" ? null : o.body, { status: st, headers: h });
}

// ---------- admin: /api/admin/bclasses/:id/(people|attendance|quiz|sub|rec-…) ----------
function btQuizText(rows) { return rows.map((r) => { const o = JSON.parse(r.opts), j = (a, b) => (b ? a + " | " + b : a); return ["Q: " + j(r.q, r.q_ml)].concat(o.map((x, i) => (i === r.answer ? "+ " : "- ") + j(x[0], x[1])), r.expl ? ["E: " + j(r.expl, r.expl_ml)] : []).join("\n"); }).join("\n\n"); }
async function btDropRec(env, c) { if (c.rec_kind === "r2" && c.rec_ref) await dropFile(env, c.rec_ref); }
async function btAbortUpload(env, up) { try { await env.FILES.resumeMultipartUpload(up.key, up.upload_id).abort(); } catch (e) { console.error("upload abort", String(e && e.message || e)); } await env.DB.batch([env.DB.prepare("DELETE FROM batch_upload_parts WHERE up_id=?").bind(up.id), env.DB.prepare("DELETE FROM batch_uploads WHERE id=?").bind(up.id)]); }
async function btClassWipe(env, c) { // everything of release 1b that belongs to one class
  const f = await env.DB.prepare("SELECT file_key FROM batch_subs WHERE class_id=? AND file_key<>''").bind(c.id).all(), ups = await env.DB.prepare("SELECT * FROM batch_uploads WHERE class_id=?").bind(c.id).all();
  for (const x of f.results || []) await dropFile(env, x.file_key);
  for (const x of ups.results || []) await btAbortUpload(env, x);
  await btDropRec(env, c);
  await env.DB.batch(["batch_subs", "batch_att", "batch_quiz_q", "batch_quiz_try"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE class_id=?`).bind(c.id)));
}
async function btAdminClass(req, env, url, me, ip, s, b, c, act) {
  const m = req.method, now = Date.now(), label = `${b.name} · ${c.kind} ${c.no}`.slice(0, 200);
  if (act === "people" && m === "GET") {
    const [st, at, sb, tr, qq] = await env.DB.batch([
      env.DB.prepare("SELECT u.id,u.name,u.email,x.joined_at FROM batch_students x JOIN users u ON u.id=x.user_id WHERE x.batch_id=? AND x.removed_at IS NULL ORDER BY u.name,u.email").bind(b.id),
      env.DB.prepare("SELECT user_id,present FROM batch_att WHERE class_id=?").bind(c.id),
      env.DB.prepare("SELECT user_id,ticks,total,file_name,file_size,submitted_at FROM batch_subs WHERE class_id=?").bind(c.id),
      env.DB.prepare("SELECT user_id,COUNT(*) n,MAX(pct) best FROM batch_quiz_try WHERE class_id=? AND submitted_at IS NOT NULL GROUP BY user_id").bind(c.id),
      env.DB.prepare("SELECT * FROM batch_quiz_q WHERE class_id=? ORDER BY sort,id").bind(c.id)]);
    const k = (r) => new Map((r.results || []).map((x) => [x.user_id, x])), am = k(at), sm = k(sb), tm = k(tr), end = c.starts_at + c.minutes * 60e3;
    return json({ marked_at: c.att_at || null, check_total: btCheckItems(c).length, check_diff: !!c.check_en.trim() && !!c.check_ml.trim() && btCheckItems({ check_en: c.check_ml, check_ml: "" }).length !== btCheckItems({ check_en: c.check_en, check_ml: "" }).length,
      quiz_text: btQuizText(qq.results || []), quiz_n: (qq.results || []).length, quiz_min: BT_QUIZ_MIN, on: { lab: btOn(s, b, "lab"), att: btOn(s, b, "att"), quiz: btOn(s, b, "quiz"), rec: btOn(s, b, "rec") },
      students: (st.results || []).map((u) => { const a = am.get(u.id), x = sm.get(u.id), q = tm.get(u.id); return { user_id: u.id, name: u.name, email: u.email, late: u.joined_at > end, present: a ? !!a.present : null,
        sub: x ? { n: JSON.parse(x.ticks).length, total: x.total, at: x.submitted_at, file: x.file_name || "", size: x.file_size || 0 } : null, quiz: q ? { tries: q.n, best: q.best } : null }; }) });
  }
  if (act === "attendance" && m === "POST") {
    const d = await bodyBig(req, 60000);
    if (!d) return json({ error: "too_long" }, 413);
    if (c.status === "cancelled") return json({ error: "class_cancelled" }, 409);
    if (d.clear === true) { await env.DB.batch([env.DB.prepare("DELETE FROM batch_att WHERE class_id=?").bind(c.id), env.DB.prepare("UPDATE batch_classes SET att_at=NULL WHERE id=?").bind(c.id)]); await audit(env, me.id, "attendance_clear", label, "", ip); return json({ ok: true }); }
    if (c.starts_at > now) return json({ error: "class_not_started" }, 409);
    if (!Array.isArray(d.present) || d.present.some((x) => !Number.isInteger(x))) return json({ error: "bad_value", key: "present" }, 400);
    const st = (await env.DB.prepare("SELECT user_id,joined_at FROM batch_students WHERE batch_id=? AND removed_at IS NULL").bind(b.id).all()).results || [], ids = new Set(st.map((x) => x.user_id)), on = new Set(d.present), end = c.starts_at + c.minutes * 60e3;
    if (d.present.some((x) => !ids.has(x))) return json({ error: "bad_value", key: "present" }, 400);
    // someone who joined the batch after this class is not counted as absent
    const rows = st.filter((x) => on.has(x.user_id) || x.joined_at <= end), q = [env.DB.prepare("DELETE FROM batch_att WHERE class_id=? AND user_id IN (SELECT user_id FROM batch_students WHERE batch_id=? AND removed_at IS NULL)").bind(c.id, b.id)];
    for (const x of rows) q.push(env.DB.prepare("INSERT OR REPLACE INTO batch_att(class_id,user_id,present,at) VALUES(?,?,?,?)").bind(c.id, x.user_id, on.has(x.user_id) ? 1 : 0, now));
    q.push(env.DB.prepare("UPDATE batch_classes SET att_at=? WHERE id=?").bind(now, c.id));
    await env.DB.batch(q);
    await audit(env, me.id, "attendance", label, `${on.size} present, ${rows.length - on.size} absent`, ip);
    return json({ ok: true, present: on.size, absent: rows.length - on.size });
  }
  if (act === "quiz" && m === "POST") {
    const d = await bodyBig(req, 200000);
    if (!d) return json({ error: "too_long" }, 413);
    const r = quizParse(d.text), seen = new Set(); r.items.forEach((x) => { if (seen.has(x.q)) r.errors.push({ line: 0, error: "same question twice: " + x.q.slice(0, 60) }); seen.add(x.q); });
    if (r.errors.length) return json({ error: "quiz_parse", errors: r.errors }, 400);
    if (r.items.length && r.items.length < BT_QUIZ_MIN) return json({ error: "quiz_min3" }, 400);
    if (r.items.length > 50) return json({ error: "bad_value", key: "questions", min: BT_QUIZ_MIN, max: 50 }, 400);
    if (d.check === true) return json({ ok: true, found: r.items.length });
    await env.DB.batch([env.DB.prepare("DELETE FROM batch_quiz_q WHERE class_id=?").bind(c.id)].concat(r.items.map((x, i) => env.DB.prepare("INSERT INTO batch_quiz_q(batch_id,class_id,sort,q,q_ml,opts,answer,expl,expl_ml) VALUES(?,?,?,?,?,?,?,?,?)").bind(b.id, c.id, i, x.q, x.q_ml, JSON.stringify(x.opts), x.answer, x.expl, x.expl_ml)),
      [env.DB.prepare("UPDATE batch_classes SET updated_at=? WHERE id=?").bind(now, c.id)]));
    await audit(env, me.id, "class_quiz", label, r.items.length + " questions", ip);
    return json({ ok: true, n: r.items.length });
  }
  if (act === "sub" && m === "GET") {
    const x = await env.DB.prepare("SELECT x.file_key,x.file_name,u.email FROM batch_subs x JOIN users u ON u.id=x.user_id WHERE x.class_id=? AND x.user_id=?").bind(c.id, Number(url.searchParams.get("u")) || 0).first(), o = x && x.file_key && env.FILES && await env.FILES.get(x.file_key);
    if (!o) return json({ error: "not_found" }, 404);
    return new Response(o.body, { headers: { "content-type": "application/octet-stream", "content-length": String(o.size), "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-disposition": `attachment; filename="${x.file_name.replace(/[^\w.\- ]/g, "_")}"` } });
  }
  // recording: uploaded in 20 MB pieces, because one 90-minute video is bigger than one request may be
  if (act === "rec-start" && m === "POST") {
    if (!env.FILES) return json({ error: "files_not_bound" }, 500);
    const d = await body(req), name = txt(d.name, 120).replace(/[\\/<>"]/g, "_"), ext = (name.split(".").pop() || "").toLowerCase(), size = d.size, mb = num(s.bt_rec_mb, 1500);
    if (!BT_REC_EXT[ext]) return json({ error: "bad_file_type", allowed: Object.keys(BT_REC_EXT) }, 400);
    if (!Number.isInteger(size) || size < 1) return json({ error: "empty_file" }, 400);
    if (size > mb * 1048576) return json({ error: "file_too_big", max_mb: mb }, 413);
    const old = await env.DB.prepare("SELECT * FROM batch_uploads WHERE class_id=?").bind(c.id).all();
    for (const x of old.results || []) await btAbortUpload(env, x);
    const key = `b${b.id}/k${c.id}/rec-${randToken().slice(0, 12)}.${ext}`, up = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: BT_REC_EXT[ext] } });
    const r = await env.DB.prepare("INSERT INTO batch_uploads(class_id,key,upload_id,name,size,created_at) VALUES(?,?,?,?,?,?) RETURNING id").bind(c.id, key, up.uploadId, name, size, now).first();
    return json({ ok: true, up: r.id, part: BT_PART, parts: Math.ceil(size / BT_PART) });
  }
  if (["rec-part", "rec-finish", "rec-abort"].includes(act)) {
    const d = m === "PUT" ? {} : await body(req), up = await env.DB.prepare("SELECT * FROM batch_uploads WHERE id=? AND class_id=?").bind(Number(m === "PUT" ? url.searchParams.get("up") : d.up) || 0, c.id).first();
    if (!up) return json({ error: "upload_gone" }, 404);
    const total = Math.ceil(up.size / BT_PART);
    if (act === "rec-part" && m === "PUT") {
      const n = Number(url.searchParams.get("n")), len = Number(req.headers.get("content-length")) || 0;
      if (!Number.isInteger(n) || n < 1 || n > total || len !== (n < total ? BT_PART : up.size - BT_PART * (total - 1))) return json({ error: "bad_value", key: "part" }, 400);
      let p; try { p = await env.FILES.resumeMultipartUpload(up.key, up.upload_id).uploadPart(n, req.body); } catch (e) { console.error("rec part", n, String(e && e.message || e)); return json({ error: "upload_failed" }, 502); }
      await env.DB.prepare("INSERT OR REPLACE INTO batch_upload_parts(up_id,n,etag) VALUES(?,?,?)").bind(up.id, n, p.etag).run();
      return json({ ok: true });
    }
    if (act === "rec-abort" && m === "POST") { await btAbortUpload(env, up); return json({ ok: true }); }
    if (act === "rec-finish" && m === "POST") {
      const ps = (await env.DB.prepare("SELECT n,etag FROM batch_upload_parts WHERE up_id=? ORDER BY n").bind(up.id).all()).results || [];
      if (ps.length !== total) return json({ error: "upload_missing", have: ps.map((x) => x.n), total }, 409);
      let o; try { o = await env.FILES.resumeMultipartUpload(up.key, up.upload_id).complete(ps.map((x) => ({ partNumber: x.n, etag: x.etag }))); } catch (e) { console.error("rec finish", String(e && e.message || e)); return json({ error: "upload_failed" }, 502); }
      // a new recording always starts hidden and needs the privacy check again
      await env.DB.batch([env.DB.prepare("UPDATE batch_classes SET rec_kind='r2',rec_ref=?,rec_name=?,rec_size=?,rec_ok=0,rec_vis='hidden',updated_at=? WHERE id=?").bind(up.key, up.name, up.size, now, c.id),
        env.DB.prepare("INSERT OR REPLACE INTO files(key,size,type,name,lesson_id,uploaded_at,uploaded_by) VALUES(?,?,'batch_rec',?,NULL,?,?)").bind(up.key, up.size, up.name, now, me.id),
        env.DB.prepare("DELETE FROM batch_upload_parts WHERE up_id=?").bind(up.id), env.DB.prepare("DELETE FROM batch_uploads WHERE id=?").bind(up.id)]);
      await btDropRec(env, c);
      await audit(env, me.id, "recording_upload", label, `${up.name} (${Math.round(up.size / 1048576)} MB)`, ip);
      return json({ ok: true });
    }
  }
  if (act === "rec-youtube" && m === "POST") {
    const d = await body(req), y = youtubeId(d.url);
    if (!y) return json({ error: "bad_youtube" }, 400);
    await env.DB.prepare("UPDATE batch_classes SET rec_kind='youtube',rec_ref=?,rec_name='YouTube',rec_size=0,rec_ok=0,rec_vis='hidden',updated_at=? WHERE id=?").bind(y, now, c.id).run();
    await btDropRec(env, c); await audit(env, me.id, "recording_link", label, y, ip);
    return json({ ok: true });
  }
  if (act === "rec-see" && m === "POST") { // the admin watches it before showing it to students
    if (c.rec_kind === "youtube") return json({ kind: "youtube", id: c.rec_ref });
    if (c.rec_kind !== "r2") return json({ error: "not_found" }, 404);
    return json({ kind: "r2", url: await btRecUrl(env, new URL(req.url).origin, c.id, me.id, now + num(s.link_hours, 6) * 3600e3) });
  }
  if (act === "rec-remove" && m === "POST") {
    await env.DB.prepare("UPDATE batch_classes SET rec_kind='none',rec_ref='',rec_name='',rec_size=0,rec_ok=0,rec_vis='hidden' WHERE id=?").bind(c.id).run();
    await btDropRec(env, c); await audit(env, me.id, "recording_remove", label, c.rec_name, ip);
    return json({ ok: true });
  }
  return json({ error: "not_found" }, 404);
}
// attendance % and labs % for every student of a batch (admin screen + CSV)
async function btScores(env, s, b, now) {
  const cl = (await env.DB.prepare("SELECT id,check_en,check_ml,check_vis,check_from FROM batch_classes WHERE batch_id=? AND status<>'cancelled'").bind(b.id).all()).results || [], labs = new Set(cl.filter((c) => btCheckItems(c).length && btVisible(c.check_vis, c.check_from, now)).map((c) => c.id));
  const sb = (await env.DB.prepare("SELECT user_id,class_id FROM batch_subs WHERE batch_id=?").bind(b.id).all()).results || [], o = {};
  const g = (u) => (o[u] = o[u] || { att_p: 0, att_n: 0, att: null, lab_n: 0, lab_total: labs.size, lab: labs.size ? 0 : null });
  for (const x of await btAtt(env, s, b, 0)) { const y = g(x.user_id); y.att_p = x.p; y.att_n = x.n; y.att = btPct(x.p, x.n); }
  for (const x of sb) if (labs.has(x.class_id)) { const y = g(x.user_id); y.lab_n++; y.lab = btPct(y.lab_n, labs.size); }
  return { of: (u) => g(u), labs: labs.size };
}

// =====================================================================
// Step 4: final quiz + course completion certificate (learn-4.16)
// Every option is admin-controlled: global switches in Settings, per-course rules in Manage → course.
// =====================================================================
const CERT_VERIFY = "https://cyberkalari.com/verify/";
const CERT_CFG_DEF = { on: 0, need_lessons: 1, quiz_on: 1, q_count: 20, pass_pct: 70, per_day: 3, time_min: 0, review: 1, show_score: 1, fresh_q: 1, skills_on: 1, no_copy: 1, tab_warn: 1, tab_limit: 0 };
const CERT_CFG_LIM = { on: [0, 1], need_lessons: [0, 1], quiz_on: [0, 1], q_count: [5, 100], pass_pct: [40, 100], per_day: [0, 50], time_min: [0, 300], review: [0, 1], show_score: [0, 1], fresh_q: [0, 1], skills_on: [0, 1], no_copy: [0, 1], tab_warn: [0, 1], tab_limit: [0, 20] };
// "Skills covered" lines: English letters (printed on the PDF), max 16 lines of 90 characters
function certSkills(v) { return String(v || "").replace(/\r/g, "").split("\n").map((x) => latin1(x.replace(/^\s*[-\u2022*]\s*/, ""), 90)).filter(Boolean).slice(0, 16).join("\n"); }
const QUIZ_MIN_Q = 5;
function certCfg(c) {
  let o = {};
  try { o = JSON.parse((c && c.cert_cfg) || "{}") || {}; } catch (_) { o = {}; }
  const r = { ...CERT_CFG_DEF };
  for (const k in CERT_CFG_DEF) if (o[k] !== undefined && Number.isInteger(Number(o[k]))) r[k] = Number(o[k]);
  return r;
}
// text that goes into the PDF: Latin letters only (the built-in PDF fonts cannot draw Malayalam)
function latin1(s, max) {
  return String(s == null ? "" : s).normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}
const CERT_L = "A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff";
const CERT_NAME_RE = new RegExp(`^[${CERT_L}][${CERT_L} .'-]{1,59}$`);
function certName(n) {
  const v = String(n || "").normalize("NFC").replace(/\s+/g, " ").trim();
  return CERT_NAME_RE.test(v) && new RegExp(`[${CERT_L}]{2}`).test(v) ? v : "";
}
// "J Prabhakar" or "Jithu P" match an account named "Jithu Prabhakar": every word must be in the account name
// (a single letter counts as an initial) and at least one full word must match
function certNameOk(given, acct) {
  const tok = (v) => String(v || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  const g = tok(given), a = tok(acct);
  if (!a.length) return true; // account name has no English letters: nothing to compare
  let full = 0;
  for (const x of g) {
    if (x.length === 1) { if (!a.some((y) => y[0] === x)) return false; continue; }
    if (a.includes(x)) { full++; continue; }
    if (a.some((y) => y.length === 1 && y === x[0])) continue; // account has the initial, certificate the full word
    return false;
  }
  return full >= 1;
}
function certNewId(prefix) {
  const A = "23456789ABCDEFGHJKMNPQRSTUVWXYZ", b = crypto.getRandomValues(new Uint8Array(8));
  let r = ""; for (const x of b) r += A[x % A.length];
  const d = new Date(Date.now() + 5.5 * 3600e3);
  return `${prefix}-${String(d.getUTCFullYear() % 100).padStart(2, "0")}${String(d.getUTCMonth() + 1).padStart(2, "0")}-${r}`;
}
function cleanCertId(v) { return String(v || "").toUpperCase().replace(/\s+/g, "").replace(/[^A-Z0-9-]/g, "").slice(0, 40); }
function certDate(ts) { return new Date(ts + 5.5 * 3600e3).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); }
function certPub(env, r, s) {
  const verify = CERT_VERIFY + "?id=" + encodeURIComponent(r.id);
  const d = new Date(r.issued_at + 5.5 * 3600e3);
  return { id: r.id, name: r.name, course: r.course_title, issued_at: r.issued_at, score: r.score, status: r.status,
    pdf: `${BASE_URL(env)}/cert/${r.id}.pdf`, verify,
    linkedin: s.cert_linkedin_on === "on" ? "https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=" + encodeURIComponent(r.course_title) +
      "&organizationName=" + encodeURIComponent(s.cert_issuer) + "&issueYear=" + d.getUTCFullYear() + "&issueMonth=" + (d.getUTCMonth() + 1) +
      "&certUrl=" + encodeURIComponent(verify) + "&certId=" + encodeURIComponent(r.id) : "" };
}
function rndInt(n) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
function shuffled(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rndInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

async function certCourse(env, me, slug) {
  const c = await env.DB.prepare("SELECT id,slug,title,title_ml,status,cert_cfg,cert_skills FROM courses WHERE slug=?").bind(slug).first();
  if (!c || (c.status !== "published" && !isStaff(me))) return null;
  return c;
}

// where the student stands: lessons, quiz tries, open attempt, certificate
async function certState(env, me, c, s) {
  const cfg = certCfg(c), now = Date.now(), day = aiDay();
  const [tot, done, qn, tries, open, cert, best, enr] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) n FROM lessons WHERE course_id=? AND status='published'").bind(c.id),
    env.DB.prepare("SELECT COUNT(*) n FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND p.course_id=? AND l.status='published'").bind(me.id, c.id),
    env.DB.prepare("SELECT COUNT(*) n FROM quiz_q WHERE course_id=? AND active=1").bind(c.id),
    env.DB.prepare("SELECT COUNT(*) n FROM quiz_attempts WHERE user_id=? AND course_id=? AND day=?").bind(me.id, c.id, day),
    env.DB.prepare("SELECT * FROM quiz_attempts WHERE user_id=? AND course_id=? AND submitted_at IS NULL ORDER BY id DESC LIMIT 1").bind(me.id, c.id),
    env.DB.prepare("SELECT * FROM certificates WHERE user_id=? AND course_id=?").bind(me.id, c.id),
    env.DB.prepare("SELECT MAX(pct) best, MAX(passed) passed FROM quiz_attempts WHERE user_id=? AND course_id=? AND submitted_at IS NOT NULL").bind(me.id, c.id),
    env.DB.prepare("SELECT expires FROM enrollments WHERE user_id=? AND course_id=?").bind(me.id, c.id),
  ]);
  const one = (r) => (r.results || [])[0] || {};
  let openA = (open.results || [])[0] || null, late = null;
  if (openA && now > openA.ends_at + 90e3) { // time is up and the page was closed: mark it with the answers saved so far
    let saved = []; try { saved = JSON.parse(openA.answers || "[]"); } catch (_) { saved = []; }
    late = await gradeAttempt(env, openA, saved, cfg);
    openA = null;
  }
  const lessonsTotal = one(tot).n || 0, lessonsDone = one(done).n || 0, en = one(enr);
  const enrolledNow = en.expires !== undefined && (!en.expires || en.expires > now);
  const lessonsOk = !cfg.need_lessons || (lessonsTotal > 0 && lessonsDone >= lessonsTotal);
  const passed = !!(one(best).passed) || !!(late && late.passed);
  const on = s.cert_on === "on" && cfg.on === 1;
  const triesToday = one(tries).n || 0;
  return {
    c, cfg, on, enrolled: enrolledNow || isStaff(me), lessons_total: lessonsTotal, lessons_done: lessonsDone, lessons_ok: lessonsOk,
    quiz_ready: one(qn).n >= QUIZ_MIN_Q, q_available: one(qn).n || 0, tries_today: triesToday,
    tries_left: cfg.per_day ? Math.max(0, cfg.per_day - triesToday) : null,
    best: one(best).best == null ? null : one(best).best, passed, late,
    eligible: on && lessonsOk && (!cfg.quiz_on || passed),
    open: openA, cert: (cert.results || [])[0] || null,
  };
}

async function attemptOut(env, a) {
  const items = JSON.parse(a.items || "[]"), ids = items.map((x) => x[0]);
  const rows = ids.length ? (await env.DB.prepare(`SELECT id,q,q_ml,opts FROM quiz_q WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results || [] : [];
  const by = new Map(rows.map((r) => [r.id, r]));
  let saved = []; try { saved = JSON.parse(a.answers || "[]"); } catch (_) { saved = []; }
  return { id: a.id, started_at: a.started_at, ends_at: a.ends_at, now: Date.now(), timed: !!a.timed, answers: saved, leaves: a.leaves || 0,
    questions: items.map(([qid, perm]) => {
      const r = by.get(qid); if (!r) return { q: "(question removed)", q_ml: "", opts: [], opts_ml: [] };
      const o = JSON.parse(r.opts);
      return { q: r.q, q_ml: r.q_ml, opts: perm.map((i) => o[i][0]), opts_ml: perm.map((i) => o[i][1] || "") };
    }) };
}

async function gradeAttempt(env, a, answers, cfg) {
  const items = JSON.parse(a.items || "[]"), ids = items.map((x) => x[0]);
  const rows = ids.length ? (await env.DB.prepare(`SELECT id,answer,expl,expl_ml FROM quiz_q WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results || [] : [];
  const by = new Map(rows.map((r) => [r.id, r]));
  const ans = (Array.isArray(answers) ? answers : []).slice(0, items.length).map((x) => (Number.isInteger(x) ? x : -1));
  let score = 0, total = 0; const review = [];
  items.forEach(([qid, perm], i) => {
    const r = by.get(qid);
    if (!r) { review.push(null); return; } // question deleted during the attempt: not counted
    total++;
    const pick = ans[i] != null ? ans[i] : -1, real = pick >= 0 && pick < perm.length ? perm[pick] : -1;
    if (real === r.answer) score++;
    review.push({ c: perm.indexOf(r.answer), e: r.expl || "", e_ml: r.expl_ml || "" });
  });
  const pct = total ? Math.floor((score * 100) / total) : 0, passed = total > 0 && pct >= cfg.pass_pct ? 1 : 0;
  const up = await env.DB.prepare("UPDATE quiz_attempts SET answers=?, score=?, total=?, pct=?, passed=?, submitted_at=? WHERE id=? AND submitted_at IS NULL")
    .bind(JSON.stringify(ans), score, total, pct, passed, Date.now(), a.id).run();
  return { score, total, pct, passed: !!passed, pass_pct: cfg.pass_pct, review, fresh: !!(up && up.meta && up.meta.changes) };
}

async function certStatus(env, me, slug) {
  const c = await certCourse(env, me, slug);
  if (!c) return json({ error: "not_found" }, 404);
  const s = await getSettings(env), st = await certState(env, me, c, s);
  return json({
    course: { slug: c.slug, title: c.title, title_ml: c.title_ml || "" }, on: st.on, enrolled: st.enrolled,
    rules: { need_lessons: !!st.cfg.need_lessons, quiz_on: !!st.cfg.quiz_on, q_count: Math.min(st.cfg.q_count, st.q_available), pass_pct: st.cfg.pass_pct,
      per_day: st.cfg.per_day, time_min: st.cfg.time_min, no_copy: !!st.cfg.no_copy, tab_warn: !!st.cfg.tab_warn, tab_limit: st.cfg.tab_warn ? st.cfg.tab_limit : 0 },
    lessons_total: st.lessons_total, lessons_done: st.lessons_done, lessons_ok: st.lessons_ok,
    quiz_ready: st.quiz_ready, tries_today: st.tries_today, tries_left: st.tries_left, best: st.best, passed: st.passed, eligible: st.eligible,
    open: st.open ? await attemptOut(env, st.open) : null,
    late: st.late ? { score: st.late.score, total: st.late.total, pct: st.late.pct, passed: st.late.passed } : null,
    cert: st.cert ? certPub(env, st.cert, s) : null,
    suggest_name: certName(me.name) || "",
    name_match: s.cert_name_match === "on" && !isStaff(me), acct_name: me.name || "", approval: s.cert_approval === "on" && !isStaff(me),
  });
}

async function quizStart(env, me, slug, ip) {
  const c = await certCourse(env, me, slug);
  if (!c) return json({ error: "not_found" }, 404);
  const s = await getSettings(env), st = await certState(env, me, c, s);
  if (!st.on || !st.cfg.quiz_on) return json({ error: "cert_off" }, 403);
  if (!st.enrolled) return json({ error: "locked" }, 403);
  if (!st.lessons_ok) return json({ error: "lessons_first" }, 403);
  if (st.passed) return json({ error: "quiz_passed" }, 409);
  if (!st.quiz_ready) return json({ error: "quiz_not_ready" }, 409);
  if (st.open) return json({ attempt: await attemptOut(env, st.open) }); // carry on with the open one
  if (st.tries_left === 0) return json({ error: "quiz_limit_day" }, 429);
  const n = Math.min(st.cfg.q_count, st.q_available);
  // avoid repeats: questions from the student's last 5 tries go to the end of the queue (used only if the pool runs out)
  let seen = [];
  if (st.cfg.fresh_q) {
    const pr = (await env.DB.prepare("SELECT items FROM quiz_attempts WHERE user_id=? AND course_id=? ORDER BY id DESC LIMIT 5").bind(me.id, c.id).all()).results || [];
    for (const x of pr) { try { for (const it of JSON.parse(x.items)) seen.push(it[0]); } catch (_) {} }
  }
  const { results } = await env.DB.prepare("SELECT id,opts FROM quiz_q WHERE course_id=? AND active=1 ORDER BY CASE WHEN id IN (SELECT value FROM json_each(?)) THEN 1 ELSE 0 END, random() LIMIT ?")
    .bind(c.id, JSON.stringify([...new Set(seen)]), n).all();
  const items = (results || []).map((r) => [r.id, shuffled([...JSON.parse(r.opts).keys()])]);
  const now = Date.now(), timed = st.cfg.time_min > 0 ? 1 : 0;
  const ends = now + (timed ? st.cfg.time_min * 60e3 : 24 * 3600e3);
  const r = await env.DB.prepare("INSERT INTO quiz_attempts(user_id,course_id,day,started_at,ends_at,timed,items,answers) VALUES(?,?,?,?,?,?,?,'[]') RETURNING id")
    .bind(me.id, c.id, aiDay(), now, ends, timed, JSON.stringify(items)).first();
  await audit(env, me.id, "quiz_start", c.slug, `${items.length} questions`, ip);
  const a = await env.DB.prepare("SELECT * FROM quiz_attempts WHERE id=?").bind(r.id).first();
  return json({ attempt: await attemptOut(env, a) });
}

async function quizAnswer(req, env, me, id, kind, ip) {
  const a = await env.DB.prepare("SELECT a.*, c.slug, c.cert_cfg FROM quiz_attempts a JOIN courses c ON c.id=a.course_id WHERE a.id=?").bind(id).first();
  if (!a || a.user_id !== me.id) return json({ error: "not_found" }, 404);
  if (a.submitted_at) return json({ error: "quiz_closed" }, 409);
  const b = await body(req), now = Date.now();
  const items = JSON.parse(a.items || "[]");
  const answers = (Array.isArray(b.answers) ? b.answers : []).slice(0, items.length).map((x, i) => {
    const n = Number(x); return Number.isInteger(n) && n >= 0 && n < items[i][1].length ? n : -1; });
  const late = now > a.ends_at + 90e3;
  const lv = Math.max(a.leaves || 0, Math.min(999, Math.max(0, Math.floor(Number(b.leaves) || 0)))); // the count only goes up
  if (lv !== (a.leaves || 0)) await env.DB.prepare("UPDATE quiz_attempts SET leaves=? WHERE id=?").bind(lv, id).run();
  if (kind === "save") {
    if (late) return json({ error: "quiz_time_up" }, 409);
    await env.DB.prepare("UPDATE quiz_attempts SET answers=? WHERE id=? AND submitted_at IS NULL").bind(JSON.stringify(answers), id).run();
    return json({ ok: true });
  }
  let use = answers;
  if (late) { try { use = JSON.parse(a.answers || "[]"); } catch (_) { use = []; } } // after the time limit only the saved answers count
  const cfg = certCfg(a), g = await gradeAttempt(env, a, use, cfg);
  if (!g.fresh) return json({ error: "quiz_closed" }, 409);
  await audit(env, me.id, g.passed ? "quiz_pass" : "quiz_fail", a.slug, `${g.score}/${g.total} (${g.pct}%)${late ? " late" : ""}${lv ? ` · left page ${lv}x` : ""}${b.auto_tab ? " · auto-submitted" : ""}`, ip);
  return json({ ok: true, score: g.score, total: g.total, pct: g.pct, passed: g.passed, pass_pct: g.pass_pct, late,
    review: g.passed && cfg.review ? g.review : null });
}

async function certIssue(req, env, me, slug, ip) {
  const c = await certCourse(env, me, slug);
  if (!c) return json({ error: "not_found" }, 404);
  const s = await getSettings(env), st = await certState(env, me, c, s);
  if (st.cert) return json({ cert: certPub(env, st.cert, s) });
  if (!st.on) return json({ error: "cert_off" }, 403);
  if (!st.eligible) return json({ error: st.lessons_ok ? "quiz_first" : "lessons_first" }, 403);
  const b = await body(req);
  const name = certName(b.name);
  if (!name) return json({ error: "cert_bad_name" }, 400);
  if (b.confirm !== true) return json({ error: "cert_confirm" }, 400);
  if (s.cert_name_match === "on" && !isStaff(me) && !certNameOk(name, me.name)) return json({ error: "cert_name_mismatch", account_name: me.name || "" }, 400);
  const pending = s.cert_approval === "on" && !isStaff(me);
  const title = latin1(c.title, 120) || "Online course";
  const score = st.cfg.quiz_on ? st.best : null, now = Date.now();
  let id = "";
  for (let i = 0; i < 5 && !id; i++) {
    const tryId = certNewId(s.cert_prefix || "CK");
    try {
      await env.DB.prepare("INSERT INTO certificates(id,user_id,course_id,name,course_title,issued_at,score,status,skills) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(tryId, me.id, c.id, name, title, now, score, pending ? "pending" : "valid", st.cfg.skills_on ? certSkills(c.cert_skills) : "").run();
      id = tryId;
    } catch (e) {
      const again = await env.DB.prepare("SELECT * FROM certificates WHERE user_id=? AND course_id=?").bind(me.id, c.id).first();
      if (again) return json({ cert: certPub(env, again, s) }); // pressed twice
    }
  }
  if (!id) return json({ error: "server_error" }, 500);
  await audit(env, me.id, pending ? "cert_request" : "cert_issue", c.slug, `${id} · ${name}`, ip);
  const row = await env.DB.prepare("SELECT * FROM certificates WHERE id=?").bind(id).first();
  const pub2 = certPub(env, row, s);
  if (pending) {
    if (env.RESEND_API_KEY && adminEmail(env)) await sendMail(env, adminEmail(env), `Certificate waiting for approval: ${name} · ${title}`,
      `<div style="font:15px/1.6 Arial,sans-serif;color:#0B1F4B"><p><b>${esc(name)}</b> (${esc(me.email)}) passed <b>${esc(title)}</b>${score != null ? ` with ${score}%` : ""} and asked for a certificate.</p><p>Approve it in Cക Learn: Manage → ${esc(title)} → Certificates issued.</p></div>`).catch((e) => console.error("cert admin mail", e));
  } else if (s.cert_email_on === "on" && env.RESEND_API_KEY) {
    await sendMail(env, me.email, `Your certificate: ${title} · Cyber Kalari`, certMailHtml(pub2, s)).catch((e) => console.error("cert mail", e));
  }
  return json({ cert: pub2 });
}
function certMailHtml(p, s) {
  return `<div style="font:15px/1.6 Arial,sans-serif;color:#0B1F4B;max-width:520px;margin:auto">
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr>
<td style="padding-right:10px"><img src="${esc(s.logo_url || DEFAULTS.logo_url)}" width="44" height="44" alt="Cyber Kalari" style="display:block;border-radius:50%;background:#071533"></td>
<td><span style="font-size:22px;font-weight:bold">${esc(s.app_name)}</span></td></tr></table>
<p>Congratulations ${esc(p.name)}! You have completed <b>${esc(p.course)}</b>.<br>അഭിനന്ദനങ്ങൾ! <b>${esc(p.course)}</b> നിങ്ങൾ പൂർത്തിയാക്കി.</p>
<p>Certificate ID: <b>${esc(p.id)}</b></p>
<p><a href="${esc(p.pdf)}" style="display:inline-block;background:#0B7F85;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Download certificate (PDF)</a></p>
<p style="font-size:14px">Anyone can check it here / ആർക്കും ഇവിടെ verify ചെയ്യാം:<br><a href="${esc(p.verify)}">${esc(p.verify)}</a></p>
<p style="color:#666;font-size:13px">Cyber Kalari · support@cyberkalari.com</p></div>`;
}

// ---------- public: verify page + PDF ----------
async function certPublic(env, url, ip) {
  const s = await getSettings(env);
  if (s.cert_verify_on !== "on") return json({ error: "verify_off" }, 404);
  if (ip && !(await rateOk(env, "cv:" + ip, 120, Date.now()))) return json({ error: "too_many" }, 429);
  const id = cleanCertId(url.searchParams.get("id"));
  if (id.length < 8) return json({ error: "not_found" }, 404);
  const r = await env.DB.prepare("SELECT * FROM certificates WHERE id=?").bind(id).first();
  if (!r || r.status === "pending") return json({ error: "not_found" }, 404);
  const p = certPub(env, r, s);
  return json({ id: p.id, name: p.name, course: p.course, issued_at: p.issued_at, status: r.status, issuer: s.cert_issuer,
    skills: r.status === "valid" && r.skills ? r.skills.split("\n") : [],
    pdf: r.status === "valid" && s.cert_pdf_public === "on" ? p.pdf : "" });
}
async function certPdfResponse(env, idRaw) {
  const id = cleanCertId(idRaw);
  const r = id.length >= 8 ? await env.DB.prepare("SELECT * FROM certificates WHERE id=?").bind(id).first() : null;
  const tx = { "content-type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex" };
  if (!r) return new Response("Certificate not found.", { status: 404, headers: tx });
  if (r.status === "pending") return new Response("This certificate is waiting for approval. You will get an email when it is ready.", { status: 404, headers: tx });
  if (r.status !== "valid") return new Response("This certificate is not valid any more. Contact support@cyberkalari.com.", { status: 410, headers: tx });
  const s = await getSettings(env), cfg = certCfg(await env.DB.prepare("SELECT cert_cfg FROM courses WHERE id=?").bind(r.course_id).first());
  const bytes = certPdf(await certSigFor(env, s), r, s, cfg);
  return new Response(bytes, { headers: { "content-type": "application/pdf", "content-length": String(bytes.length),
    "content-disposition": `inline; filename="Cyber-Kalari-Certificate-${r.id}.pdf"`, "cache-control": "private, max-age=300",
    "x-content-type-options": "nosniff", "X-Robots-Tag": "noindex" } });
}

// ---------- staff: question bank ----------
// Text format (one block per question):
//   Q: English question | Malayalam question
//   + correct option | Malayalam
//   - wrong option | Malayalam
//   E: explanation | Malayalam explanation   (optional)
function quizParse(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const out = [], errs = [];
  let cur = null;
  const split = (v) => { const i = v.indexOf(" | "); return i < 0 ? [v.trim(), ""] : [v.slice(0, i).trim(), v.slice(i + 3).trim()]; };
  const close = () => {
    if (!cur) return;
    const e = (m) => errs.push({ line: cur.line, error: m });
    const right = cur.opts.filter((o) => o[2]).length;
    if (cur.q.length < 5 || cur.q.length > 400) e("question length");
    else if (cur.opts.length < 2 || cur.opts.length > 6) e("needs 2-6 options");
    else if (right !== 1) e("mark exactly one correct option with +");
    else if (cur.opts.some((o) => !o[0] || o[0].length > 200 || o[1].length > 300)) e("option length");
    else out.push({ q: cur.q, q_ml: cur.q_ml.slice(0, 600), opts: cur.opts.map((o) => [o[0], o[1]]), answer: cur.opts.findIndex((o) => o[2]),
      expl: cur.expl.slice(0, 500), expl_ml: cur.expl_ml.slice(0, 800) });
    cur = null;
  };
  lines.forEach((raw, i) => {
    const l = raw.replace(/\u0000/g, "").trim();
    if (!l || l.startsWith("#")) return;
    let m;
    if ((m = l.match(/^Q\s*[:.]\s*(.*)$/i))) { close(); const [en, ml] = split(m[1]); cur = { line: i + 1, q: en, q_ml: ml, opts: [], expl: "", expl_ml: "" }; return; }
    if (!cur) { errs.push({ line: i + 1, error: "text before the first Q:" }); return; }
    if ((m = l.match(/^QM\s*[:.]\s*(.*)$/i))) { cur.q_ml = m[1].trim(); return; }
    if ((m = l.match(/^([+-])\s*(.*)$/))) { const [en, ml] = split(m[2]); cur.opts.push([en, ml, m[1] === "+"]); return; }
    if ((m = l.match(/^E\s*[:.]\s*(.*)$/i))) { const [en, ml] = split(m[1]); cur.expl = en; cur.expl_ml = ml; return; }
    errs.push({ line: i + 1, error: "unknown line (start with Q:, +, -, E:)" });
  });
  close();
  return { items: out, errors: errs.slice(0, 50) };
}
function quizToText(r) {
  const o = JSON.parse(r.opts);
  const j = (en, ml) => (ml ? `${en} | ${ml}` : en);
  return [`Q: ${j(r.q, r.q_ml)}`, ...o.map((x, i) => `${i === r.answer ? "+" : "-"} ${j(x[0], x[1])}`), ...(r.expl || r.expl_ml ? [`E: ${j(r.expl || "", r.expl_ml)}`] : [])].join("\n");
}
async function staffQuiz(req, env, url, me, ip, s, p, m) {
  const admin = me.role === "admin";
  let mt;
  if ((mt = p.match(/^\/api\/staff\/courses\/(\d+)\/quiz$/)) && m === "GET") {
    const id = Number(mt[1]);
    const c = await env.DB.prepare("SELECT id,cert_cfg,cert_skills FROM courses WHERE id=?").bind(id).first();
    if (!c) return json({ error: "not_found" }, 404);
    const [qs, st] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM quiz_q WHERE course_id=? ORDER BY sort,id").bind(id),
      env.DB.prepare(`SELECT (SELECT COUNT(*) FROM quiz_attempts WHERE course_id=? AND submitted_at IS NOT NULL) attempts,
        (SELECT COUNT(*) FROM quiz_attempts WHERE course_id=? AND passed=1) passed, (SELECT COUNT(*) FROM certificates WHERE course_id=?) certs`).bind(id, id, id),
    ]);
    return json({ cfg: certCfg(c), skills: c.cert_skills || "", limits: CERT_CFG_LIM, min_q: QUIZ_MIN_Q, global_on: s.cert_on === "on", stats: (st.results || [])[0] || {},
      items: (qs.results || []).map((r) => ({ id: r.id, q: r.q, q_ml: r.q_ml, n: JSON.parse(r.opts).length, active: r.active, ml: !!r.q_ml, text: quizToText(r) })) });
  }
  if ((mt = p.match(/^\/api\/staff\/courses\/(\d+)\/quiz\/import$/)) && m === "POST") {
    const id = Number(mt[1]);
    if (!(await env.DB.prepare("SELECT 1 FROM courses WHERE id=?").bind(id).first())) return json({ error: "not_found" }, 404);
    if ((Number(req.headers.get("content-length")) || 0) > 400000) return json({ error: "too_big" }, 413);
    let b = {}; try { b = await req.json(); } catch (_) { b = {}; }
    const r = quizParse(String(b.text || "").slice(0, 390000));
    if (b.check) return json({ ok: true, found: r.items.length, errors: r.errors });
    if (r.errors.length) return json({ error: "quiz_parse", errors: r.errors }, 400);
    if (!r.items.length) return json({ error: "quiz_empty" }, 400);
    if (r.items.length > 500) return json({ error: "bad_value", key: "questions", min: 1, max: 500 }, 400);
    const now = Date.now(), stmts = [];
    if (b.replace) { if (!admin) return json({ error: "admin_only" }, 403); stmts.push(env.DB.prepare("DELETE FROM quiz_q WHERE course_id=?").bind(id)); }
    const old = b.replace ? new Map() : new Map(((await env.DB.prepare("SELECT id,q FROM quiz_q WHERE course_id=?").bind(id).all()).results || []).map((x) => [x.q, x.id]));
    let added = 0, updated = 0;
    r.items.forEach((x, i) => {
      const o = JSON.stringify(x.opts);
      if (old.has(x.q)) { updated++; stmts.push(env.DB.prepare("UPDATE quiz_q SET q_ml=?,opts=?,answer=?,expl=?,expl_ml=?,updated_at=? WHERE id=?").bind(x.q_ml, o, x.answer, x.expl, x.expl_ml, now, old.get(x.q))); }
      else { added++; old.set(x.q, -1); stmts.push(env.DB.prepare("INSERT INTO quiz_q(course_id,q,q_ml,opts,answer,expl,expl_ml,active,sort,updated_at) VALUES(?,?,?,?,?,?,?,1,?,?)").bind(id, x.q, x.q_ml, o, x.answer, x.expl, x.expl_ml, now + i, now)); }
    });
    for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
    await audit(env, me.id, "quiz_import", "course " + id, `${added} added, ${updated} updated${b.replace ? " (replaced all)" : ""}`, ip);
    return json({ ok: true, added, updated });
  }
  if ((mt = p.match(/^\/api\/staff\/quiz\/(\d+)$/)) && m === "POST") {
    const q = await env.DB.prepare("SELECT * FROM quiz_q WHERE id=?").bind(Number(mt[1])).first();
    if (!q) return json({ error: "not_found" }, 404);
    const b = await body(req);
    if (b.delete) { await env.DB.prepare("DELETE FROM quiz_q WHERE id=?").bind(q.id).run(); await audit(env, me.id, "quiz_q_delete", "course " + q.course_id, q.q.slice(0, 120), ip); return json({ ok: true }); }
    if (b.active !== undefined) { await env.DB.prepare("UPDATE quiz_q SET active=?, updated_at=? WHERE id=?").bind(b.active ? 1 : 0, Date.now(), q.id).run(); return json({ ok: true }); }
    if (b.text !== undefined) {
      const r = quizParse(b.text);
      if (r.errors.length || r.items.length !== 1) return json({ error: "quiz_parse", errors: r.errors.length ? r.errors : [{ line: 1, error: "write exactly one question" }] }, 400);
      const x = r.items[0];
      if (x.q !== q.q && await env.DB.prepare("SELECT 1 FROM quiz_q WHERE course_id=? AND q=? AND id<>?").bind(q.course_id, x.q, q.id).first()) return json({ error: "quiz_dup" }, 409);
      await env.DB.prepare("UPDATE quiz_q SET q=?,q_ml=?,opts=?,answer=?,expl=?,expl_ml=?,updated_at=? WHERE id=?").bind(x.q, x.q_ml, JSON.stringify(x.opts), x.answer, x.expl, x.expl_ml, Date.now(), q.id).run();
      return json({ ok: true });
    }
    return json({ ok: true, changed: 0 });
  }
  if ((mt = p.match(/^\/api\/staff\/courses\/(\d+)\/certcfg$/)) && m === "POST") {
    if (!admin) return json({ error: "admin_only" }, 403);
    const id = Number(mt[1]);
    const c = await env.DB.prepare("SELECT id,slug,cert_cfg,cert_skills FROM courses WHERE id=?").bind(id).first();
    if (!c) return json({ error: "not_found" }, 404);
    const b = await body(req), cfg = certCfg(c), ch = [];
    if (b.skills !== undefined) {
      const sk = certSkills(b.skills);
      if (sk !== (c.cert_skills || "")) {
        await env.DB.prepare("UPDATE courses SET cert_skills=?, updated_at=? WHERE id=?").bind(sk, Date.now(), id).run();
        ch.push(`skills: ${sk.split("\n").filter(Boolean).length} lines`);
      }
    }
    for (const k of Object.keys(CERT_CFG_DEF)) {
      if (b[k] === undefined) continue;
      const n = typeof b[k] === "boolean" ? (b[k] ? 1 : 0) : Number(b[k]), [lo, hi] = CERT_CFG_LIM[k];
      if (!Number.isInteger(n) || n < lo || n > hi) return json({ error: "bad_value", key: k, min: lo, max: hi }, 400);
      if (n !== cfg[k]) { ch.push(`${k}: ${cfg[k]} → ${n}`); cfg[k] = n; }
    }
    if (ch.length) {
      await env.DB.prepare("UPDATE courses SET cert_cfg=?, updated_at=? WHERE id=?").bind(JSON.stringify(cfg), Date.now(), id).run();
      await audit(env, me.id, "cert_rules", c.slug, ch.join("; ").slice(0, 400), ip);
    }
    return json({ ok: true, cfg, skills: certSkills(b.skills !== undefined ? b.skills : c.cert_skills) });
  }
  return null;
}

// ---------- admin: certificates + quiz tries ----------
async function adminCert(req, env, url, me, ip, p, m) {
  let mt;
  if ((mt = p.match(/^\/api\/admin\/courses\/(\d+)\/certs$/)) && m === "GET") {
    const id = Number(mt[1]), s = await getSettings(env);
    const [cs, at] = await env.DB.batch([
      env.DB.prepare("SELECT c.*, u.email FROM certificates c LEFT JOIN users u ON u.id=c.user_id WHERE c.course_id=? ORDER BY (c.status='pending') DESC, c.issued_at DESC LIMIT 500").bind(id),
      env.DB.prepare("SELECT a.id,a.started_at,a.submitted_at,a.score,a.total,a.pct,a.passed,a.leaves,u.email FROM quiz_attempts a LEFT JOIN users u ON u.id=a.user_id WHERE a.course_id=? ORDER BY a.id DESC LIMIT 50").bind(id),
    ]);
    return json({ items: (cs.results || []).map((r) => ({ ...certPub(env, r, s), email: r.email, revoked_note: r.revoked_note || "" })), attempts: at.results || [] });
  }
  if ((mt = p.match(/^\/api\/admin\/certs\/([A-Za-z0-9-]{8,40})$/)) && m === "POST") {
    const r = await env.DB.prepare("SELECT * FROM certificates WHERE id=?").bind(cleanCertId(mt[1])).first();
    if (!r) return json({ error: "not_found" }, 404);
    const b = await body(req);
    if (b.name !== undefined) {
      const n = certName(b.name); if (!n) return json({ error: "cert_bad_name" }, 400);
      await env.DB.prepare("UPDATE certificates SET name=? WHERE id=?").bind(n, r.id).run();
      await audit(env, me.id, "cert_name", r.id, `${r.name} → ${n}`, ip);
    }
    if (b.status !== undefined) {
      if (!["valid", "revoked"].includes(b.status)) return json({ error: "bad_value", key: "status" }, 400);
      const note = txt(b.note, 200);
      if (r.status === "pending" && b.status === "valid") { // approve: dated today, student gets the email now
        const now = Date.now(), s = await getSettings(env);
        await env.DB.prepare("UPDATE certificates SET status='valid', revoked_note='', issued_at=? WHERE id=?").bind(now, r.id).run();
        await audit(env, me.id, "cert_approve", r.id, r.name, ip);
        const u = await env.DB.prepare("SELECT email FROM users WHERE id=?").bind(r.user_id).first();
        if (u && s.cert_email_on === "on" && env.RESEND_API_KEY) {
          await sendMail(env, u.email, `Your certificate: ${r.course_title} · Cyber Kalari`, certMailHtml(certPub(env, { ...r, issued_at: now, status: "valid" }, s), s)).catch((e) => console.error("cert mail", e));
        }
      } else {
        await env.DB.prepare("UPDATE certificates SET status=?, revoked_note=? WHERE id=?").bind(b.status, b.status === "revoked" ? note : "", r.id).run();
        await audit(env, me.id, b.status === "revoked" ? "cert_revoke" : "cert_restore", r.id, note || null, ip);
      }
    }
    if (b.delete) { // lets the student take the quiz / ask for the certificate again (e.g. a wrong name)
      await env.DB.prepare("DELETE FROM certificates WHERE id=?").bind(r.id).run();
      await audit(env, me.id, "cert_delete", r.id, r.name, ip);
    }
    return json({ ok: true });
  }
  if (p === "/api/admin/cert-signature") { // the signature image is prepared in the admin app (background removed) and stored in R2
    if (!env.FILES) return json({ error: "files_not_bound" }, 500);
    if (m === "GET") { const sg = await certSigLoad(env); return json({ has: !!sg, w: sg ? sg.w : 0, h: sg ? sg.h : 0, updated: sg ? sg.updated : 0 }); }
    if (m === "POST") {
      if ((Number(req.headers.get("content-length")) || 0) > 400000) return json({ error: "too_big" }, 413);
      let b = {}; try { b = await req.json(); } catch (_) { b = {}; }
      if (b.remove) { await env.FILES.delete(CERT_SIG_KEY); certSigCache = null; await audit(env, me.id, "cert_signature", "removed", null, ip); return json({ ok: true, has: false }); }
      const W = Number(b.w), H = Number(b.h), b64 = /^[A-Za-z0-9+/]+=*$/;
      if (!Number.isInteger(W) || !Number.isInteger(H) || W < 20 || H < 10 || W > 900 || H > 400) return json({ error: "bad_value", key: "size" }, 400);
      if (typeof b.rgb !== "string" || typeof b.a !== "string" || !b64.test(b.rgb) || !b64.test(b.a) || b.rgb.length + b.a.length > 380000) return json({ error: "bad_value", key: "image" }, 400);
      // check the streams really are zlib data of the right size before they go into PDFs
      const raw = async (s) => { const ds = new Response(new Blob([b64bytes(s)]).stream().pipeThrough(new DecompressionStream("deflate"))); return (await ds.arrayBuffer()).byteLength; };
      try { if ((await raw(b.rgb)) !== W * H * 3 || (await raw(b.a)) !== W * H) return json({ error: "bad_value", key: "image" }, 400); }
      catch (_) { return json({ error: "bad_value", key: "image" }, 400); }
      const rec = { w: W, h: H, rgb: b.rgb, a: b.a, updated: Date.now() };
      await env.FILES.put(CERT_SIG_KEY, JSON.stringify(rec), { httpMetadata: { contentType: "application/json" } });
      certSigCache = null;
      await audit(env, me.id, "cert_signature", "uploaded", `${W}x${H}`, ip);
      return json({ ok: true, has: true, w: W, h: H, updated: rec.updated });
    }
  }
  if (p === "/api/admin/nudge-test" && m === "POST") { // send the follow-up email to the admin, with the texts in the form
    if (!env.RESEND_API_KEY) return json({ error: "email_not_set" }, 400);
    const b = await req.json().catch(() => ({})), s = await getSettings(env);
    const subj = String(b.subject || s.nb_subject).replace(/[<>\r\n]/g, " ").slice(0, 120).trim() || s.nb_subject;
    const bodyT = String(b.body || s.nb_body).replace(/\r/g, "").replace(/[<>]/g, "").slice(0, 2500).trim() || s.nb_body;
    const c = await nudgeCourse(env); if (!c) return json({ error: "no_free_lesson" }, 400);
    const n = await env.DB.prepare("SELECT COUNT(*) n FROM lessons WHERE course_id=? AND status='published'").bind(c.id).first();
    const mm = nudgeMail(s, me.name, c, n ? n.n : 0, subj, bodyT);
    try { await sendMail(env, me.email, "[Test] " + mm.subject, mm.html, { text: mm.text, fromName: mm.fromName }); } catch (_) { return json({ error: "email_failed" }, 502); }
    const sent = await env.DB.prepare("SELECT COUNT(*) n FROM nudges").first();
    return json({ ok: true, to: me.email, sent_total: sent ? sent.n : 0 });
  }
  if (p === "/api/admin/checkin-test" && m === "POST") { // send the check-in email to the admin, with the texts in the form (saved or not)
    if (!env.RESEND_API_KEY) return json({ error: "email_not_set" }, 400);
    const b = await req.json().catch(() => ({})), s = await getSettings(env);
    const subj = String(b.subject || s.fb_subject).replace(/[<>\r\n]/g, " ").slice(0, 120).trim() || s.fb_subject;
    const body = String(b.body || s.fb_body).replace(/\r/g, "").replace(/[<>]/g, "").slice(0, 2500).trim() || s.fb_body;
    const c = await env.DB.prepare("SELECT title, slug FROM courses ORDER BY (status='published') DESC, sort, id LIMIT 1").first();
    if (["plain", "branded"].includes(b.style)) s.fb_style = b.style;
    if (typeof b.from === "string") s.fb_from = b.from.replace(/[<>"\r\n]/g, "").slice(0, 60).trim();
    if (["on", "off"].includes(b.cap)) s.fb_cap = b.cap;
    if (["on", "off"].includes(b.app_on)) s.fb_app_on = b.app_on;
    if (typeof b.app_line === "string") s.fb_app_line = b.app_line.replace(/[<>\r]/g, "").slice(0, 300).trim();
    const mm = checkinMail(s, me.name, c ? c.title : "Basic Networking", c ? c.slug : "basic-networking", subj, body);
    try { await sendMail(env, me.email, "[Test] " + mm.subject, mm.html, { text: mm.text, fromName: mm.fromName }); } catch (_) { return json({ error: "email_failed" }, 502); }
    const sent = await env.DB.prepare("SELECT COUNT(*) n FROM course_checkins").first();
    return json({ ok: true, to: me.email, sent_total: sent ? sent.n : 0 });
  }
  if (p === "/api/admin/cert-sample" && m === "GET") { // preview of the current certificate texts
    const s = await getSettings(env), now = Date.now();
    // uses the rules of the first course with certificates on (score line, skills), so the preview matches real certificates
    const sc = await env.DB.prepare("SELECT title,cert_skills,cert_cfg FROM courses WHERE cert_cfg LIKE '%\"on\":1%' OR cert_skills<>'' ORDER BY (cert_cfg LIKE '%\"on\":1%') DESC, sort, id LIMIT 1").first();
    const scfg = certCfg(sc);
    const bytes = certPdf(await certSigFor(env, s), { id: certNewId(s.cert_prefix || "CK").replace(/-[^-]+$/, "-SAMPLE00"), name: "Sample Student Name", course_title: latin1(sc ? sc.title : "Basic Networking", 120), issued_at: now, score: 85, skills: sc && scfg.skills_on ? sc.cert_skills : "" }, s, sc ? scfg : { show_score: 1 });
    return new Response(bytes, { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="certificate-sample.pdf"', "cache-control": "no-store" } });
  }
  if (p === "/api/admin/quiz/reset" && m === "POST") { // give a student fresh tries today
    const b = await body(req), email = cleanEmail(b.email), cid = Number(b.course_id);
    if (!email) return json({ error: "bad_email" }, 400);
    const u = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
    if (!u) return json({ error: "not_found" }, 404);
    const r = await env.DB.prepare("DELETE FROM quiz_attempts WHERE user_id=? AND course_id=? AND day=? AND passed=0").bind(u.id, cid, aiDay()).run();
    await audit(env, me.id, "quiz_reset", email, "course " + cid, ip);
    return json({ ok: true, removed: (r.meta && r.meta.changes) || 0 });
  }
  return null;
}

// ---------- the certificate PDF (A4 landscape, built-in fonts, no outside requests) ----------
const PDF_W = {
  H: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
  HB: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556],
  TBI: [250,389,555,500,500,833,778,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,832,667,667,667,722,667,667,722,778,389,500,667,611,889,722,722,611,722,667,556,611,722,667,889,667,611,611,333,278,333,570,500,333,500,500,444,500,444,333,500,556,278,278,500,278,778,556,500,500,500,389,389,278,556,444,667,500,444,389,348,220,348,570,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,250,389,500,500,500,500,220,500,333,747,266,500,606,333,747,333,400,570,300,300,333,576,500,250,333,300,300,500,750,750,750,500,667,667,667,667,667,667,944,667,667,667,667,667,389,389,389,389,722,722,722,722,722,722,722,570,722,722,722,722,722,611,611,500,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,570,500,556,556,556,556,444,500,444],
};
const CERT_LOGO = { w: 180, h: 180,
  rgb: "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",
  a: "eNrtnU9oE0EUxt/MbHooikQRpYd6EmvQQw+i4EGxGLxWPCs99CRCD5GCIPRmQSV4b7VXwYsHLxERRKHkUDAiiODdUol4qNjs7owzO9mYtkmTNJvsfOAcStv8++Xbb97M7s68R9R/Y9zzuP1VHB7P5/Pzi/U2r/8YPyzsY+ZZjFxo3LNIhyam7y+VKhu/1I72a6NSWro/PXHIfqn426XVtMBGOJGbLr77IeuMUsqg0fQf8b9/vCtO58z3YynKzT3zc3zm2ecgogp8PwgbjI0mZWgesU/5/Gxm3LwqFbWZUVjkCh82LW6wG3YnemDBNz8UjNzRGwxd4lzhYxDxhh1wm8DDiDv4WMgNWWyhZTo2U/L1p2t9VY9N621eWJo5Zt9pKMT6mJ55+N18btgzcENu/fP7wzPaIkOgFvp4Xn25pY9vsE/gWG1tkq2XV7XPxBCIS0bivoDr2Ebs0oCpzXE0xGGQALEVO7TUgg2OeCoiVgm2iHpqQNTaFWNPkyaOqZ+ORR+Q9BBCmTvr+mCqATRttfU7GUp4kNG2OL+qe54aUNNvvHo++pgEkb0FXyXV81r3RuUveMlBMx6JHKiBtiCSOqEZn/7uc34iAbljuPbnkvGHoCPPB9T3WvTF50cSgPbo4tchiNyQ+utF8voeR2b9wYWLVgHEn+1vfNFhvjgkXzT5o9jP+MLp4PJAI1ybqLd8cN/QgrJlVVNDbzVVzu6zJ6aF3Ae0oMm1Yfa+7T1xbXIf0ILOVVWgUmqBqp7rGVrQ2RSRI+izPUJzylbSRDbQlWxP0YOb7pcqsoEu9wLN+Gg5re7X3BHLo11P81iGVtIJcjtD3gplWLfToqILyAa62OWESU+L0jdGbI/ZroKHoAsylG4wa5ALXUAznv0mQ+VIC+W3bOd+6NGLtKPc9oj3oqOlBc25YubY0nMd3KEnRkEgXWLW10/3ni4xkVlzyRnWHWuZvU62PFpwyxnWHQt7WJrTZM0tZ1h31CbbTjyY8JxzRt0dXjt3CLrtIrKBvt2mG3J2vBpKF5llWD3OeGuZV9yU2Qi90lJoQZdCR5HNvYBLraA5vVXuMqu3LUKHoMvuIhvoy7uFdlrm1kIbmUPlcAt3C+24zK2EFuyK2zIboa9sv58v6JXbMhuhX20zB2enf0vpNrOUv083D4YePXZvDrp7Tvq4aU7K2NF112U2Qq8fZeyfzDddd7N19M1/QnP+RiIwyzecN2LzKV8qgCb9U3GM9qjgfg+0vbAQm4ONfHJ9QImHlU8jLLZGDcIa2hy1ujk8uothDWOOu9YcXKwiRDob7VbNajliNLapULyhNsc0sNb6ForMRuhbxhzmdNtHYfbtCTgb+YIR6Wy0+6KjHaeJLalgmtyaMIuvr+PY2Rj6OnkZeoJjZ2PoJ5QR/D2Wzu/1yuMDGwrJz2rjANHJP0DIGvrPSaIbSNYw5rhBdA+pC5pOeI9oCU3nJaLXaMyvabSCM3Lb0bsymq0qrLihqtkTP9GYf564hoVsoK/l8ZjzU3jMU/NYYcMEjvlHWOHZBOhHD/CYHyziMS/+Z/7P3I4ZsQ8ixjrEMQVx7EacIyHORRHn/IjnVojnsIjXCiCvySBe+0K8xoh4LRfwmjnivQnEe0CI99oQ72ki3juGvEePuBYCcc0J4toezDVUgGvVENcEQq69RFzjiriWGHLNNuLaeMQ9CJB7PRD31EDuXULcIwa5Fw9xzyPk3lLEPbyQe6UR96RD7v1HzLEAmcsCMWcIZG4WyBw4iLmGIHM6QebOgsxRhpgLDjLnHmRuQ8gckoi5OiFzokLmnoXM8QuZSxkyZzVkbnDIHOyQue4hawpA1m6ArJGBWYsEsuYLZG0dyBpGmLWiIGtyQdY+w6wxB1nLD7NmImZtSswaoJi1VjFr2mLWDsas0QxaCxuz5nhKtd3/Am/Z5xw=" };
let certLogoBytes = null;
const CERT_SIG_KEY = "cert/signature.json";
let certSigCache = null; // { at, rec, bytes }
async function certSigLoad(env) {
  if (!env.FILES) return null;
  if (certSigCache && Date.now() - certSigCache.at < 60e3) return certSigCache.rec;
  let rec = null;
  try { const o = await env.FILES.get(CERT_SIG_KEY); if (o) rec = JSON.parse(await o.text()); } catch (_) { rec = null; }
  certSigCache = { at: Date.now(), rec, bytes: rec ? { w: rec.w, h: rec.h, rgb: b64bytes(rec.rgb), a: b64bytes(rec.a) } : null };
  return rec;
}
async function certSigFor(env, s) { if (s.cert_sig_on !== "on") return null; await certSigLoad(env); return certSigCache && certSigCache.bytes; }
function b64bytes(b) { return Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); }
function pdfTextW(str, font, size) { let w = 0; for (const ch of str) { const c = ch.charCodeAt(0); w += (PDF_W[font][c - 32] || 500); } return (w * size) / 1000; }
function pdfEsc(str) { return str.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)"); }
function certPdf(sig, r, s, cfg) {
  const W = 842, H = 595, cx = W / 2;
  let ops = [];
  const F = { H: "F1", HB: "F2", TBI: "F3" };
  const col = (c) => c.map((x) => (x / 255).toFixed(3)).join(" ");
  const NAVY = [11, 31, 75], TEAL = [11, 127, 133], GOLD = [255, 200, 61], GREY = [85, 101, 127];
  const text = (str, font, size, color, x, y, align, maxW, tc) => {
    str = latin1(str, 300); if (!str) return;
    tc = tc || 0;
    let w = pdfTextW(str, font, size) + tc * str.length;
    if (maxW && w > maxW) { size = size * maxW / w; tc = tc * maxW / w; w = maxW; }
    const x0 = align === "c" ? x - w / 2 + tc / 2 : align === "r" ? x - w : x;
    ops.push(`BT /${F[font]} ${size.toFixed(2)} Tf ${tc.toFixed(2)} Tc ${col(color)} rg ${x0.toFixed(2)} ${y.toFixed(2)} Td (${pdfEsc(str)}) Tj ET`);
  };
  // frame: navy edge, gold line, thin teal line
  const frame = () => {
    ops.push(`${col(NAVY)} rg 0 0 ${W} ${H} re f 1 1 1 rg 16 16 ${W - 32} ${H - 32} re f`);
    ops.push(`${col(GOLD)} RG 1.4 w 26 26 ${W - 52} ${H - 52} re S ${col(TEAL)} RG 0.6 w 31 31 ${W - 62} ${H - 62} re S`);
  };
  frame();
  // logo
  const L = 74; ops.push(`q ${L} 0 0 ${L} ${cx - L / 2} ${H - 52 - L} cm /Im1 Do Q`);
  text("CERTIFICATE OF COMPLETION", "HB", 21, TEAL, cx, 422, "c", 700, 3);
  text("This is to certify that", "H", 13, GREY, cx, 386, "c");
  text(r.name, "TBI", 40, NAVY, cx, 333, "c", 640);
  const half = Math.max(190, Math.min(320, pdfTextW(latin1(r.name, 60), "TBI", 40) / 2 + 24));
  ops.push(`${col(GOLD)} RG 1.6 w ${(cx - half).toFixed(1)} 319 m ${(cx + half).toFixed(1)} 319 l S`);
  text(s.cert_line || DEFAULTS.cert_line, "H", 13, GREY, cx, 289, "c", 680);
  text(r.course_title, "HB", 26, NAVY, cx, 252, "c", 680);
  if (cfg.show_score && r.score != null) text(`Final quiz score: ${r.score}%`, "H", 12, TEAL, cx, 224, "c");
  // bottom left: date + id
  text("DATE OF ISSUE", "HB", 8, GREY, 78, 148, "l", 0, 1);
  text(certDate(r.issued_at), "HB", 13, NAVY, 78, 131, "l");
  text("CERTIFICATE ID", "HB", 8, GREY, 78, 106, "l", 0, 1);
  text(r.id, "HB", 13, NAVY, 78, 89, "l");
  // bottom right: signature (uploaded image, or the typed name), then the lines under it
  const sx = W - 170;
  if (sig) {
    const k = (Number(s.cert_sig_scale) || 100) / 100, dy = Number(s.cert_sig_y) || 0;
    const sc = Math.min(190 / sig.w, 66 / sig.h) * k, sw = sig.w * sc, sh = sig.h * sc;
    ops.push(`q ${sw.toFixed(2)} 0 0 ${sh.toFixed(2)} ${(sx - sw / 2).toFixed(2)} ${(121 + dy).toFixed(2)} cm /Im2 Do Q`); // tail may cross the line, like a real signature
  } else if (s.cert_sign_name) text(s.cert_sign_name, "TBI", 16, NAVY, sx, 132, "c", 200);
  ops.push(`${col(NAVY)} RG 0.8 w ${sx - 95} 124 m ${sx + 95} 124 l S`);
  const under = [];
  if (sig && s.cert_sign_name) under.push([s.cert_sign_name, "HB", 10.5, NAVY]);
  if (s.cert_sign_title) under.push([s.cert_sign_title, "H", 9.5, GREY]);
  under.push([s.cert_issuer, "HB", 10.5, NAVY]);
  under.forEach((u, i) => text(u[0], u[1], u[2], u[3], sx, 110 - i * 13.5, "c", 200));
  // QR code → cyberkalari.com/verify/?id=… (scan to see the record on our own website)
  if (s.cert_qr_on === "on") {
    const qm = qrMatrix(CERT_VERIFY + "?id=" + r.id);
    if (qm) {
      const Q = 68, n = qm.length, u = Q / n, x0 = cx - Q / 2, y0 = 80, rs = [];
      ops.push(`1 1 1 rg ${(x0 - 4).toFixed(2)} ${(y0 - 4).toFixed(2)} ${Q + 8} ${Q + 8} re f`);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qm[y][x]) rs.push(`${(x0 + x * u).toFixed(3)} ${(y0 + (n - 1 - y) * u).toFixed(3)} ${u.toFixed(3)} ${u.toFixed(3)} re`);
      ops.push(`0.027 0.082 0.200 rg ${rs.join(" ")} f`);
    }
  }
  // verify + footer
  text(`Verify: cyberkalari.com/verify  \u00b7  ID ${r.id}`, "H", 9.5, TEAL, cx, 64, "c", 520);
  text(s.cert_footer, "H", 7.5, GREY, cx, 48, "c", 700);

  // page 2: skills covered (only when the certificate has them)
  const skills = String(r.skills || "").split("\n").map((x) => latin1(x, 90)).filter(Boolean).slice(0, 16);
  let content2 = "";
  if (skills.length) {
    const p1 = ops; ops = [];
    frame();
    const L2 = 46; ops.push(`q ${L2} 0 0 ${L2} 62 ${H - 62 - L2} cm /Im1 Do Q`);
    text("SKILLS COVERED", "HB", 17, TEAL, 122, H - 92, "l", 0, 2.5);
    text(r.course_title, "HB", 21, NAVY, 64, H - 150, "l", 714);
    text(`Awarded to ${r.name}  \u00b7  ${certDate(r.issued_at)}  \u00b7  ID ${r.id}`, "H", 11, GREY, 64, H - 172, "l", 714);
    ops.push(`${col(GOLD)} RG 1.2 w 64 ${H - 186} m ${W - 64} ${H - 186} l S`);
    const two = skills.length > 7, rows = two ? Math.ceil(skills.length / 2) : skills.length, colW = two ? 322 : 680, FS = 12;
    const wrap = (t) => { // up to 2 lines that fit the column; a still-too-long line is shrunk by text()
      if (pdfTextW(t, "H", FS) <= colW) return [t];
      const words = t.split(" "); let a = "";
      for (let k = 0; k < words.length; k++) { const nx = a ? a + " " + words[k] : words[k]; if (pdfTextW(nx, "H", FS) > colW && a) return [a, words.slice(k).join(" ")]; a = nx; }
      return [t];
    };
    const items = skills.map(wrap), avail = H - 222 - 92;
    [0, 1].forEach((c2) => {
      const mine = items.slice(c2 * rows, c2 ? undefined : rows); if (!mine.length) return;
      const lines = mine.reduce((a, l) => a + l.length, 0), gap = Math.min(16, Math.max(6, (avail - lines * 15) / Math.max(1, mine.length - 1)));
      let y = H - 222; const x = 72 + c2 * 370;
      mine.forEach((ls) => { ops.push(`${col(TEAL)} rg ${x} ${y + 2} 6 6 re f`); ls.forEach((ln, k) => text(ln, "H", FS, NAVY, x + 16, y - k * 15, "l", colW)); y -= ls.length * 15 + gap; });
    });
    text(`Verify: cyberkalari.com/verify  \u00b7  ID ${r.id}`, "H", 9.5, TEAL, cx, 64, "c", 520);
    text(s.cert_footer, "H", 7.5, GREY, cx, 48, "c", 700);
    content2 = ops.join("\n"); ops = p1;
  }

  if (!certLogoBytes) certLogoBytes = { rgb: b64bytes(CERT_LOGO.rgb), a: b64bytes(CERT_LOGO.a) };
  const content = ops.join("\n");
  const enc = (str) => Uint8Array.from(str, (c) => c.charCodeAt(0) & 255);
  const sigNum = sig ? (content2 ? 13 : 11) : 0; // objects 11-12 are page 2 when it exists
  const xo = `/XObject << /Im1 8 0 R${sigNum ? ` /Im2 ${sigNum} 0 R` : ""} >>`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [3 0 R${content2 ? " 11 0 R" : ""}] /Count ${content2 ? 2 : 1} >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> ${xo} >> /Contents 4 0 R >>`,
    [`<< /Length ${content.length} >>`, enc(content)],
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-BoldItalic /Encoding /WinAnsiEncoding >>",
    [`<< /Type /XObject /Subtype /Image /Width ${CERT_LOGO.w} /Height ${CERT_LOGO.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /SMask 9 0 R /Length ${certLogoBytes.rgb.length} >>`, certLogoBytes.rgb],
    [`<< /Type /XObject /Subtype /Image /Width ${CERT_LOGO.w} /Height ${CERT_LOGO.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${certLogoBytes.a.length} >>`, certLogoBytes.a],
    `<< /Title (${pdfEsc(latin1(`Certificate ${r.id} - ${r.course_title}`, 200))}) /Author (${pdfEsc(latin1(s.cert_issuer, 60))}) /Producer (Cyber Kalari Learn) >>`,
  ];
  if (content2) objs.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> ${xo} >> /Contents 12 0 R >>`,
    [`<< /Length ${content2.length} >>`, enc(content2)]);
  if (sig) objs.push(
    [`<< /Type /XObject /Subtype /Image /Width ${sig.w} /Height ${sig.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /SMask ${sigNum + 1} 0 R /Length ${sig.rgb.length} >>`, sig.rgb],
    [`<< /Type /XObject /Subtype /Image /Width ${sig.w} /Height ${sig.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${sig.a.length} >>`, sig.a]);
  const parts = [enc("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")], offs = [];
  let pos = parts[0].length;
  objs.forEach((o, i) => {
    offs.push(pos);
    const chunk = Array.isArray(o) ? [enc(`${i + 1} 0 obj\n${o[0]}\nstream\n`), o[1], enc("\nendstream\nendobj\n")] : [enc(`${i + 1} 0 obj\n${o}\nendobj\n`)];
    for (const c of chunk) { parts.push(c); pos += c.length; }
  });
  const n = objs.length + 1;
  let xref = `xref\n0 ${n}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  xref += `trailer\n<< /Size ${n} /Root 1 0 R /Info 10 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  parts.push(enc(xref));
  const out = new Uint8Array(parts.reduce((a, c) => a + c.length, 0));
  let k = 0; for (const c of parts) { out.set(c, k); k += c.length; }
  return out;
}

// ---------- QR code (byte mode, error correction M, versions 1-9), for the verify link on the certificate ----------
function qrMatrix(text) {
  const data = Array.from(new TextEncoder().encode(text));
  const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22], BLK = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5];
  const rawMods = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
  const dataCw = (v) => Math.floor(rawMods(v) / 8) - ECC[v] * BLK[v];
  let ver = 1; while (ver <= 9 && dataCw(ver) * 8 < 4 + 8 + data.length * 8) ver++;
  if (ver > 9) return null;
  // bit stream
  const bits = [], put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(data.length, 8); for (const b of data) put(b, 8);
  const cap = dataCw(ver) * 8;
  put(0, Math.min(4, cap - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
  const dcw = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; dcw.push(b); }
  // Reed-Solomon over GF(256), polynomial 0x11D
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; };
  const deg = ECC[ver], div = new Array(deg).fill(0); div[deg - 1] = 1; let root = 1;
  for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { div[j] = mul(div[j], root); if (j + 1 < deg) div[j] ^= div[j + 1]; } root = mul(root, 2); }
  const rsRem = (d) => { const r = new Array(deg).fill(0); for (const b of d) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; };
  const nb = BLK[ver], raw = Math.floor(rawMods(ver) / 8), nShort = nb - (raw % nb), shortLen = Math.floor(raw / nb), blocks = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = dcw.slice(k, k + shortLen - deg + (i < nShort ? 0 : 1)); k += d.length; const e = rsRem(d); if (i < nShort) d.push(0); blocks.push(d.concat(e)); }
  const cw = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - deg || j >= nShort) cw.push(b[i]); });
  // modules
  const size = ver * 4 + 17, M = [], F = [];
  for (let y = 0; y < size; y++) { M.push(new Array(size).fill(false)); F.push(new Array(size).fill(false)); }
  const fn = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
  for (let i = 0; i < size; i++) { fn(6, i, i % 2 === 0); fn(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < size && y >= 0 && y < size) fn(x, y, d !== 2 && d !== 4); }
  const al = []; if (ver > 1) { const n = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2; al.push(6); for (let p = size - 7; al.length < n; p -= step) al.splice(1, 0, p); }
  al.forEach((a, i) => al.forEach((b, j) => { if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fn(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const fmt = (mask) => { const d = mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412, g = (i) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) fn(8, i, g(i)); fn(8, 7, g(6)); fn(8, 8, g(7)); fn(7, 8, g(8)); for (let i = 9; i < 15; i++) fn(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) fn(size - 1 - i, 8, g(i)); for (let i = 8; i < 15; i++) fn(8, size - 15 + i, g(i)); fn(8, size - 8, true); };
  fmt(0);
  if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (ver << 12) | r;
    for (let i = 0; i < 18; i++) { const bt = ((b >>> i) & 1) === 1, a = size - 11 + (i % 3), c = Math.floor(i / 3); fn(a, c, bt); fn(c, a, bt); } }
  let bi = 0;
  for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - v : v;
      if (!F[y][x] && bi < cw.length * 8) { M[y][x] = ((cw[bi >>> 3] >>> (7 - (bi & 7))) & 1) === 1; bi++; } } }
  const maskFn = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const apply = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && maskFn[m](x, y)) M[y][x] = !M[y][x]; };
  const penalty = () => { let p = 0, dark = 0;
    for (let a = 0; a < 2; a++) for (let i = 0; i < size; i++) { let run = 1; for (let j = 1; j <= size; j++) { const cur = j < size && (a ? M[j][i] : M[i][j]) === (a ? M[j - 1][i] : M[i][j - 1]); if (cur) run++; else { if (run >= 5) p += run - 2; run = 1; } } }
    for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
    for (const row of M) for (const c of row) if (c) dark++;
    return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10; };
  let best = 0, bestP = Infinity;
  for (let m = 0; m < 8; m++) { apply(m); fmt(m); const p = penalty(); if (p < bestP) { bestP = p; best = m; } apply(m); }
  apply(best); fmt(best);
  return M;
}
