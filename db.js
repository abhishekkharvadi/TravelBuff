import * as nodeSqlite from 'node:sqlite';
import path, { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const SqliteDatabase = nodeSqlite.Database ?? nodeSqlite.DatabaseSync;

const __dirname = dirname(fileURLToPath(import.meta.url));

// Ensure data directory exists for persistence
const DB_DIR = process.env.DATABASE_DIR ? path.resolve(process.env.DATABASE_DIR) : path.join(__dirname, 'data');
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const DB_PATH = path.join(DB_DIR, 'travelbuff.db');
const dbInstance = new SqliteDatabase(DB_PATH);
dbInstance.exec('PRAGMA foreign_keys = ON;');
dbInstance.exec('PRAGMA busy_timeout = 5000;');

// Normalize bind parameters for node:sqlite (matches legacy sqlite3 coercions)
function normalizeParams(params) {
  if (params === undefined || params === null) return [];
  const list = Array.isArray(params) ? params : [params];
  return list.map((val) => {
    if (val === undefined || val === null) return null;
    if (typeof val === 'boolean') return val ? 1 : 0;
    if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.getTime();
    if (typeof val === 'number' && Number.isNaN(val)) return null;
    return val;
  });
}

// Convert null-prototype row objects returned by node:sqlite into standard plain objects
function normalizeRow(row) {
  return row === undefined ? undefined : { ...row };
}

// Promise Wrappers for SQLite
export const db = {
  run: async (sql, params = []) => {
    const result = dbInstance.prepare(sql).run(...normalizeParams(params));
    return {
      id: Number(result.lastInsertRowid),
      changes: Number(result.changes)
    };
  },
  get: async (sql, params = []) => {
    const row = dbInstance.prepare(sql).get(...normalizeParams(params));
    return normalizeRow(row);
  },
  all: async (sql, params = []) => {
    const rows = dbInstance.prepare(sql).all(...normalizeParams(params));
    return rows.map((row) => ({ ...row }));
  },
  exec: async (sql) => {
    dbInstance.exec(sql);
  }
};

// Initialize Tables
export async function initDatabase() {
  const schema = `
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      profile_picture TEXT,
      display_name TEXT,
      immich_person_id TEXT,
      immich_person_name TEXT,
      is_admin INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS user_configs (
      user_id TEXT PRIMARY KEY,
      immich_url TEXT,
      immich_key TEXT,
      immich_alt_url TEXT,
      ai_settings TEXT,
      owntracks_key TEXT NOT NULL UNIQUE,
      owntracks_mode TEXT DEFAULT 'webhook',
      owntracks_recorder_url TEXT,
      owntracks_recorder_user TEXT,
      owntracks_recorder_device TEXT,
      owntracks_recorder_auth_type TEXT DEFAULT 'none',
      owntracks_recorder_username TEXT,
      owntracks_recorder_password TEXT,
      owntracks_recorder_pull_cadence TEXT DEFAULT '1d',
      owntracks_recorder_last_auto_sync TEXT,
      owntracks_recorder_last_sync_status TEXT,
      owntracks_base_url TEXT,
      date_format TEXT DEFAULT 'YYYY-MM-DD',
      time_format TEXT DEFAULT '24h',
      base_currency TEXT DEFAULT 'USD',
      default_landing_page TEXT DEFAULT 'home',
      atlas_include_owntracks INTEGER DEFAULT 0,
      owntracks_checkin_library_places INTEGER DEFAULT 1,
      weather_enabled INTEGER DEFAULT 1,
      temp_unit TEXT DEFAULT 'C',
      dismissed_notifications TEXT DEFAULT '{}',
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      state TEXT,
      country TEXT,
      latitude REAL,
      longitude REAL,
      visited INTEGER DEFAULT 0,
      notes TEXT,
      immich_album_id TEXT,
      local_file_data TEXT,
      parent_id TEXT DEFAULT NULL,
      is_folder INTEGER DEFAULT 0,
      is_archived INTEGER DEFAULT 0,
      photo_sync_status TEXT DEFAULT 'pending',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS places (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      location_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      address TEXT,
      latitude REAL,
      longitude REAL,
      visited INTEGER DEFAULT 0,
      notes TEXT,
      immich_album_id TEXT,
      local_file_data TEXT,
      is_archived INTEGER DEFAULT 0,
      photo_sync_status TEXT DEFAULT 'pending',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS entity_photos (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      file_path TEXT NOT NULL,
      is_featured INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS custom_categories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      icon TEXT,
      type TEXT DEFAULT 'place',
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(user_id, name)
    );

    CREATE TABLE IF NOT EXISTS entity_tags (
      entity_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      PRIMARY KEY (entity_id, tag_id),
      FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      rules TEXT,
      manual_location_ids TEXT,
      cover_image TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      length INTEGER DEFAULT 1,
      visited INTEGER DEFAULT 0,
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trip_currency_rates (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      currency TEXT NOT NULL,
      rate REAL NOT NULL,
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trip_notes (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      title TEXT,
      content TEXT NOT NULL,
      category TEXT DEFAULT 'General',
      note_date TEXT DEFAULT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      details TEXT,
      file_path TEXT,
      completed INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS itinerary_items (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      date TEXT NOT NULL,
      place_id TEXT,
      location_id TEXT,
      notes TEXT,
      sequence_order INTEGER NOT NULL,
      distance_from_prev REAL DEFAULT -1,
      duration_from_prev REAL DEFAULT -1,
      custom_name TEXT,
      custom_category TEXT,
      custom_lat REAL,
      custom_lng REAL,
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
      FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      date TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT DEFAULT 'USD',
      category TEXT NOT NULL,
      notes TEXT,
      receipt_path TEXT,
      is_planned INTEGER DEFAULT 0,
      reservation_id TEXT,
      is_split INTEGER DEFAULT 0,
      paid_by TEXT DEFAULT NULL,
      for_member TEXT DEFAULT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS gps_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      accuracy REAL,
      altitude REAL,
      velocity REAL,
      battery INTEGER,
      timestamp INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_imports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      url TEXT,
      type TEXT NOT NULL,
      data TEXT NOT NULL,
      source TEXT,
      status TEXT DEFAULT 'pending',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS saved_markdowns (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      url TEXT,
      content TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      parsed_items_state TEXT,
      import_context TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      relation TEXT,
      immich_person_id TEXT,
      immich_person_name TEXT,
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_addresses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      address TEXT,
      latitude REAL,
      longitude REAL,
      is_default INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trip_shares (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      shared_with_user_id TEXT NOT NULL,
      permission TEXT NOT NULL DEFAULT 'view',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (shared_with_user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(trip_id, shared_with_user_id)
    );

    CREATE TABLE IF NOT EXISTS trip_public_links (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      share_token TEXT NOT NULL UNIQUE,
      include_notes INTEGER DEFAULT 0,
      include_reservations INTEGER DEFAULT 0,
      include_weather INTEGER DEFAULT 1,
      expires_at TEXT,
      revoked_at TEXT,
      view_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_trip_public_links_trip ON trip_public_links(trip_id);

    CREATE TABLE IF NOT EXISTS feedback_submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT,
      content_hash TEXT NOT NULL,
      remote_feedback_id TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trip_email_reminders (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      trip_start_date TEXT NOT NULL,
      sent_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(trip_id, user_id, trip_start_date)
    );

    CREATE TABLE IF NOT EXISTS user_visited_countries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      country_code TEXT NOT NULL,
      country_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'visited',
      visit_year INTEGER,
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(user_id, country_code)
    );
  `;

  await db.exec(schema);

  // Safely add state & country columns if they don't exist in older databases
  await db.run('ALTER TABLE users ADD COLUMN email TEXT').catch(() => {});
  await db.run('ALTER TABLE users ADD COLUMN email_notifications_enabled INTEGER DEFAULT 1').catch(() => {});
  await db.run('ALTER TABLE users ADD COLUMN trip_reminder_days INTEGER DEFAULT 3').catch(() => {});
  await db.run("ALTER TABLE saved_markdowns ADD COLUMN status TEXT DEFAULT 'pending'").catch(() => {});
  await db.run('ALTER TABLE saved_markdowns ADD COLUMN parsed_items_state TEXT').catch(() => {});
  await db.run('ALTER TABLE saved_markdowns ADD COLUMN import_context TEXT').catch(() => {});
  await db.run('ALTER TABLE places ADD COLUMN address TEXT').catch(() => {});
  await db.run('ALTER TABLE locations ADD COLUMN state TEXT').catch(() => {});
  await db.run('ALTER TABLE locations ADD COLUMN country TEXT').catch(() => {});
  await db.run('ALTER TABLE locations ADD COLUMN source_urls TEXT').catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN immich_alt_url TEXT').catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN ai_settings TEXT').catch(() => {});
  await db.run('ALTER TABLE users ADD COLUMN profile_picture TEXT').catch(() => {});
  await db.run('ALTER TABLE users ADD COLUMN display_name TEXT').catch(() => {});
  await db.run('ALTER TABLE users ADD COLUMN immich_person_id TEXT').catch(() => {});
  await db.run('ALTER TABLE users ADD COLUMN immich_person_name TEXT').catch(() => {});
  await db.run('ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0').catch(() => {});
  await db.run('ALTER TABLE trips ADD COLUMN length INTEGER DEFAULT 1').catch(() => {});
  await db.run('ALTER TABLE locations ADD COLUMN local_file_data TEXT').catch(() => {});
  await db.run('ALTER TABLE places ADD COLUMN local_file_data TEXT').catch(() => {});
  await db.run("ALTER TABLE locations ADD COLUMN photo_sync_status TEXT DEFAULT 'pending'").catch(() => {});
  await db.run("ALTER TABLE places ADD COLUMN photo_sync_status TEXT DEFAULT 'pending'").catch(() => {});
  await db.run('ALTER TABLE locations ADD COLUMN parent_id TEXT DEFAULT NULL').catch(() => {});
  await db.run('ALTER TABLE locations ADD COLUMN is_folder INTEGER DEFAULT 0').catch(() => {});
  await db.run('ALTER TABLE reservations ADD COLUMN completed INTEGER DEFAULT 0').catch(() => {});
  await db.run('ALTER TABLE itinerary_items ADD COLUMN distance_from_prev REAL DEFAULT -1').catch(() => {});
  await db.run('ALTER TABLE itinerary_items ADD COLUMN duration_from_prev REAL DEFAULT -1').catch(() => {});
  await db.run('ALTER TABLE itinerary_items ADD COLUMN location_id TEXT').catch(() => {});
  await db.run('ALTER TABLE itinerary_items ADD COLUMN notes TEXT').catch(() => {});
  await db.run('UPDATE itinerary_items SET distance_from_prev = -1 WHERE (distance_from_prev IS NULL OR distance_from_prev = 0) AND sequence_order > 1').catch(() => {});
  await db.run('UPDATE itinerary_items SET duration_from_prev = -1 WHERE (duration_from_prev IS NULL OR duration_from_prev = 0) AND sequence_order > 1').catch(() => {});
  await db.run('ALTER TABLE expenses ADD COLUMN reservation_id TEXT').catch(() => {});
  await db.run('ALTER TABLE expenses ADD COLUMN is_split INTEGER DEFAULT 0').catch(() => {});
  await db.run('ALTER TABLE expenses ADD COLUMN paid_by TEXT DEFAULT NULL').catch(() => {});
  await db.run('ALTER TABLE expenses ADD COLUMN for_member TEXT DEFAULT NULL').catch(() => {});
  await db.run('ALTER TABLE trips ADD COLUMN companions TEXT').catch(() => {});
  await db.run('ALTER TABLE trips ADD COLUMN start_address_id TEXT').catch(() => {});
  await db.run('ALTER TABLE trips ADD COLUMN stop_address_id TEXT').catch(() => {});
  await db.run('ALTER TABLE locations ADD COLUMN is_archived INTEGER DEFAULT 0').catch(() => {});
  await db.run('ALTER TABLE places ADD COLUMN is_archived INTEGER DEFAULT 0').catch(() => {});
  await db.run('ALTER TABLE collections ADD COLUMN cover_image TEXT').catch(() => {});
  await db.run('ALTER TABLE itinerary_items ADD COLUMN custom_name TEXT').catch(() => {});
  await db.run('ALTER TABLE itinerary_items ADD COLUMN custom_category TEXT').catch(() => {});
  await db.run('ALTER TABLE itinerary_items ADD COLUMN custom_lat REAL').catch(() => {});
  await db.run('ALTER TABLE itinerary_items ADD COLUMN custom_lng REAL').catch(() => {});
  await db.run("ALTER TABLE user_configs ADD COLUMN owntracks_mode TEXT DEFAULT 'webhook'").catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN owntracks_recorder_url TEXT').catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN owntracks_recorder_user TEXT').catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN owntracks_recorder_device TEXT').catch(() => {});
  await db.run("ALTER TABLE user_configs ADD COLUMN owntracks_recorder_auth_type TEXT DEFAULT 'none'").catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN owntracks_recorder_username TEXT').catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN owntracks_recorder_password TEXT').catch(() => {});
  await db.run("ALTER TABLE user_configs ADD COLUMN owntracks_recorder_pull_cadence TEXT DEFAULT '1d'").catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN owntracks_recorder_last_auto_sync TEXT').catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN owntracks_recorder_last_sync_status TEXT').catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN owntracks_base_url TEXT').catch(() => {});
  await db.run("ALTER TABLE user_configs ADD COLUMN date_format TEXT DEFAULT 'YYYY-MM-DD'").catch(() => {});
  await db.run("ALTER TABLE user_configs ADD COLUMN time_format TEXT DEFAULT '24h'").catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN last_seen_version TEXT').catch(() => {});
  await db.run('ALTER TABLE gps_logs ADD COLUMN altitude REAL').catch(() => {});
  await db.run('ALTER TABLE gps_logs ADD COLUMN velocity REAL').catch(() => {});
  await db.run('ALTER TABLE gps_logs ADD COLUMN battery INTEGER').catch(() => {});
  await db.run("ALTER TABLE user_configs ADD COLUMN default_landing_page TEXT DEFAULT 'home'").catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN atlas_include_owntracks INTEGER DEFAULT 0').catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN weather_enabled INTEGER DEFAULT 1').catch(() => {});
  await db.run("ALTER TABLE user_configs ADD COLUMN temp_unit TEXT DEFAULT 'C'").catch(() => {});
  await db.run("ALTER TABLE user_configs ADD COLUMN dismissed_notifications TEXT DEFAULT '{}'").catch(() => {});
  await db.run('ALTER TABLE trip_notes ADD COLUMN note_date TEXT DEFAULT NULL').catch(() => {});
  await db.run('ALTER TABLE user_configs ADD COLUMN owntracks_checkin_library_places INTEGER DEFAULT 1').catch(() => {});
  await db.run('CREATE INDEX IF NOT EXISTS idx_gps_logs_user_ts ON gps_logs(user_id, timestamp)').catch(() => {});

  // Auto-promote earliest registered user to Admin if no admin exists yet
  try {
    const adminCheck = await db.get('SELECT COUNT(*) as count FROM users WHERE is_admin = 1');
    if (!adminCheck || adminCheck.count === 0) {
      const firstUser = await db.get('SELECT id, username FROM users ORDER BY created_at ASC LIMIT 1');
      if (firstUser) {
        await db.run('UPDATE users SET is_admin = 1 WHERE id = ?', [firstUser.id]);
        console.log(`[Migration] Auto-promoted earliest registered user "${firstUser.username}" (${firstUser.id}) to Admin.`);
      }
    }
  } catch (err) {
    console.error('Error auto-promoting earliest user to Admin:', err);
  }

  // Clean up duplicate place copies marked with (copy)
  await cleanupDuplicateCopyPlaces().catch(err => console.error('Error in cleanupDuplicateCopyPlaces:', err));

  // Migration: Normalize entity_photos so only the latest/most recent featured photo has is_featured = 1 per entity
  try {
    await db.run(`
      UPDATE entity_photos 
      SET is_featured = 0 
      WHERE is_featured = 1 AND id NOT IN (
        SELECT id FROM (
          SELECT id, ROW_NUMBER() OVER (PARTITION BY entity_id ORDER BY created_at DESC) as rn 
          FROM entity_photos WHERE is_featured = 1
        ) WHERE rn = 1
      )
    `);
  } catch (err) {
    console.error('Error normalizing duplicate featured flags:', err);
  }

  // Prune dangling local /uploads/... photo pointers where the underlying file no longer exists on disk
  try {
    const uploadsDir = path.join(DB_DIR, 'uploads');
    const isMissingLocalUpload = (fileUrl) => {
      if (!fileUrl || typeof fileUrl !== 'string') return false;
      const trimmed = fileUrl.trim();
      if (!trimmed.startsWith('/uploads/') && !trimmed.startsWith('uploads/')) return false;
      const cleanName = path.basename(trimmed.split('?')[0]);
      if (!cleanName) return true;
      return !fs.existsSync(path.join(uploadsDir, cleanName));
    };

    const photoRows = await db.all(
      `SELECT id, file_path FROM entity_photos WHERE file_path LIKE '/uploads/%' OR file_path LIKE 'uploads/%'`
    );
    let prunedPhotos = 0;
    for (const row of photoRows) {
      if (isMissingLocalUpload(row.file_path)) {
        await db.run(`DELETE FROM entity_photos WHERE id = ?`, [row.id]);
        prunedPhotos++;
      }
    }

    const locRows = await db.all(
      `SELECT id, local_file_data FROM locations WHERE local_file_data LIKE '/uploads/%' OR local_file_data LIKE 'uploads/%'`
    );
    let prunedLocs = 0;
    for (const row of locRows) {
      if (isMissingLocalUpload(row.local_file_data)) {
        await db.run(
          `UPDATE locations SET local_file_data = NULL, photo_sync_status = 'pending', photo_sync_retry_count = 0 WHERE id = ?`,
          [row.id]
        );
        prunedLocs++;
      }
    }

    const placeRows = await db.all(
      `SELECT id, local_file_data FROM places WHERE local_file_data LIKE '/uploads/%' OR local_file_data LIKE 'uploads/%'`
    );
    let prunedPlaces = 0;
    for (const row of placeRows) {
      if (isMissingLocalUpload(row.local_file_data)) {
        await db.run(
          `UPDATE places SET local_file_data = NULL, photo_sync_status = 'pending', photo_sync_retry_count = 0 WHERE id = ?`,
          [row.id]
        );
        prunedPlaces++;
      }
    }

    const colRows = await db.all(
      `SELECT id, cover_image FROM collections WHERE cover_image LIKE '/uploads/%' OR cover_image LIKE 'uploads/%'`
    );
    let prunedCols = 0;
    for (const row of colRows) {
      if (isMissingLocalUpload(row.cover_image)) {
        await db.run(`UPDATE collections SET cover_image = NULL WHERE id = ?`, [row.id]);
        prunedCols++;
      }
    }

    if (prunedPhotos > 0 || prunedLocs > 0 || prunedPlaces > 0 || prunedCols > 0) {
      console.log(
        `[Integrity] Pruned missing local upload pointers: ${prunedPhotos} entity_photos, ${prunedLocs} locations, ${prunedPlaces} places, ${prunedCols} collections.`
      );
    }
  } catch (err) {
    console.error('Error pruning missing local upload pointers:', err);
  }

  // One-Time Safe Migration: Backfill locations and places local_file_data from existing entity_photos
  try {
    const locRes = await db.run(`
      UPDATE locations 
      SET local_file_data = (
        SELECT file_path FROM entity_photos 
        WHERE entity_photos.entity_id = locations.id 
        ORDER BY is_featured DESC, created_at DESC LIMIT 1
      ) 
      WHERE (local_file_data IS NULL OR local_file_data = '')
        AND EXISTS (SELECT 1 FROM entity_photos WHERE entity_photos.entity_id = locations.id)
    `);
    const placeRes = await db.run(`
      UPDATE places 
      SET local_file_data = (
        SELECT file_path FROM entity_photos 
        WHERE entity_photos.entity_id = places.id 
        ORDER BY is_featured DESC, created_at DESC LIMIT 1
      ) 
      WHERE (local_file_data IS NULL OR local_file_data = '')
        AND EXISTS (SELECT 1 FROM entity_photos WHERE entity_photos.entity_id = places.id)
    `);
    if (locRes.changes > 0 || placeRes.changes > 0) {
      console.log(`[Migration] Auto-populated cover photo links: ${locRes.changes} locations, ${placeRes.changes} places.`);
    }
  } catch (err) {
    console.error('Error running cover photo backfill migration:', err);
  }

  console.log('SQLite database tables initialized successfully.');
}

// Helper to seed default tags for a new user
export async function seedDefaultTags(userId) {
  const defaultTags = [
    { name: '#flight', color: '#3b82f6' },
    { name: '#hotel', color: '#eab308' },
    { name: '#transportation', color: '#8b5cf6' },
    { name: '#restaurant', color: '#ec4899' },
    { name: '#Day1', color: '#6b7280' },
    { name: '#Day2', color: '#4b5563' },
    { name: '#morning', color: '#f59e0b' },
    { name: '#evening', color: '#374151' },
    { name: '#to-book', color: '#ef4444' },
    { name: '#confirmed', color: '#10b981' },
    { name: '#paid', color: '#22c55e' },
    { name: '#saved', color: '#06b6d4' },
    { name: '#must-do', color: '#dc2626' },
    { name: '#maybe', color: '#a855f7' },
    { name: '#hidden-gem', color: '#f43f5e' },
    { name: '#city-center', color: '#14b8a6' },
    { name: '#old-town', color: '#d97706' },
    { name: '#beach', color: '#06b6d4' },
    { name: '#nature', color: '#22c55e' },
    { name: '#shopping', color: '#ec4899' }
  ];

  try {
    for (const tag of defaultTags) {
      const cleanName = tag.name.replace('#', '');
      const tagId = `tag-${cleanName}-${userId}`;
      await db.run(
        `INSERT OR IGNORE INTO tags (id, user_id, name, color) VALUES (?, ?, ?, ?)`,
        [tagId, userId, tag.name, tag.color]
      );
    }
  } catch (err) {
    console.error('Error seeding default tags:', err);
  }
}

// Helper to seed custom categories for a user
export async function seedDefaultCategories(userId) {
  const defaultCategories = [
    { name: 'Monuments', icon: '🗿' },
    { name: 'Cultural villages', icon: '🏡' },
    { name: 'National parks', icon: '🏞️' },
    { name: 'Coastal areas', icon: '🏖️' },
    { name: 'Islands', icon: '🏝️' },
    { name: 'Geological wonders', icon: '🌋' },
    { name: 'Theme parks', icon: '🎡' },
    { name: 'Nightlife districts', icon: '🌃' },
    { name: 'Culinary hotspots', icon: '🍳' },
    { name: 'Resort', icon: '🏨' },
    { name: 'Wellness retreats', icon: '🧘' },
    { name: 'Scenic trails', icon: '🥾' },
    { name: 'City Skylines', icon: '🏙️' },
    { name: 'Public squares', icon: '🏛️' },
    { name: 'Cafe', icon: '☕' },
    { name: 'Temple/Religous Place', icon: '⛩️' },
    { name: 'Heritage Site', icon: '🏰' },
    { name: 'Restaurants', icon: '🍽️' }
  ];

  try {
    for (const cat of defaultCategories) {
      const catId = `cat-${cat.name.toLowerCase().replace(/\s+/g, '-')}-${userId}`;
      await db.run(
        `INSERT OR IGNORE INTO custom_categories (id, user_id, name, icon, type) VALUES (?, ?, ?, ?, ?)`,
        [catId, userId, cat.name, cat.icon, 'place']
      );
    }
  } catch (err) {
    console.error('Error seeding default categories:', err);
  }
}

// Helper to deduplicate places marked with (copy)
export async function cleanupDuplicateCopyPlaces() {
  try {
    const copyPlaces = await db.all(
      `SELECT * FROM places WHERE name LIKE '%(copy%' OR name LIKE '%(Copy%'`
    );

    if (!copyPlaces || copyPlaces.length === 0) return 0;
    let mergedCount = 0;

    for (const copyPlace of copyPlaces) {
      const cleanName = copyPlace.name.replace(/\s*\(copy\s*\d*\)/i, '').trim();
      if (!cleanName) continue;

      const originalPlace = await db.get(
        `SELECT * FROM places WHERE location_id = ? AND user_id = ? AND LOWER(TRIM(name)) = LOWER(?) AND id != ? LIMIT 1`,
        [copyPlace.location_id, copyPlace.user_id, cleanName, copyPlace.id]
      );

      if (originalPlace) {
        // 1. Reassign photos from copy to original place
        await db.run(`UPDATE entity_photos SET entity_id = ? WHERE entity_id = ?`, [originalPlace.id, copyPlace.id]);

        // 2. Reassign itinerary items
        await db.run(`UPDATE itinerary_items SET place_id = ? WHERE place_id = ?`, [originalPlace.id, copyPlace.id]);

        // 3. Reassign entity tags safely
        const tags = await db.all(`SELECT tag_id FROM entity_tags WHERE entity_id = ?`, [copyPlace.id]);
        for (const t of tags) {
          await db.run(`INSERT OR IGNORE INTO entity_tags (entity_id, tag_id) VALUES (?, ?)`, [originalPlace.id, t.tag_id]);
        }
        await db.run(`DELETE FROM entity_tags WHERE entity_id = ?`, [copyPlace.id]);

        // 4. Update local_file_data if original has none
        if (!originalPlace.local_file_data && copyPlace.local_file_data) {
          await db.run(`UPDATE places SET local_file_data = ? WHERE id = ?`, [copyPlace.local_file_data, originalPlace.id]);
        }

        // 5. Delete copy place
        await db.run(`DELETE FROM places WHERE id = ?`, [copyPlace.id]);
        mergedCount++;
      } else {
        // Strip (copy) from name if original doesn't exist
        await db.run(`UPDATE places SET name = ? WHERE id = ?`, [cleanName, copyPlace.id]);
        mergedCount++;
      }
    }

    if (mergedCount > 0) {
      console.log(`[Deduplication] Successfully merged/cleaned up ${mergedCount} duplicate "(copy)" place records.`);
    }
    return mergedCount;
  } catch (err) {
    console.error('Error cleaning up duplicate (copy) places:', err);
    throw err;
  }
}
