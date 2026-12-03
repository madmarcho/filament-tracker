// ==============================================================================
// Wspólne funkcje pomocnicze dla Cloudflare Pages Functions + D1
// ==============================================================================

let schemaVerified = false;

export function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
        }
    });
}

/**
 * Automatycznie aktualizuje schemat istniejącej bazy D1:
 * - kolumna ams_slot oraz rfid_uid w tabeli filaments
 * - tabela ams_live_slots do przechowywania bieżącego stanu slotów AMS z Home Assistant
 */
export async function ensureAmsSlotColumn(db) {
    if (schemaVerified || !db) return;

    try {
        const { results } = await db.prepare('PRAGMA table_info(filaments)').all();
        const cols = new Set((results || []).map((col) => col.name));

        if (!cols.has('ams_slot')) {
            await db.prepare('ALTER TABLE filaments ADD COLUMN ams_slot TEXT').run();
        }
        if (!cols.has('rfid_uid')) {
            await db.prepare('ALTER TABLE filaments ADD COLUMN rfid_uid TEXT').run();
        }

        await db.prepare(`
            CREATE TABLE IF NOT EXISTS ams_live_slots (
                slot_key TEXT PRIMARY KEY,
                entity_id TEXT,
                empty INTEGER DEFAULT 1,
                active INTEGER DEFAULT 0,
                name TEXT,
                material TEXT,
                color_hex TEXT,
                tag_uid TEXT,
                filament_id TEXT,
                nozzle_temp TEXT,
                bed_temp TEXT,
                remain INTEGER,
                matched_spool_id TEXT,
                match_confidence TEXT DEFAULT 'empty',
                candidate_ids TEXT,
                last_active_at TEXT,
                updated_at TEXT DEFAULT (datetime('now'))
            )
        `).run();

        // Migracja istniejącej tabeli ams_live_slots o kolumnę last_active_at
        const { results: amsCols } = await db.prepare('PRAGMA table_info(ams_live_slots)').all();
        const amsColNames = new Set((amsCols || []).map((col) => col.name));
        if (!amsColNames.has('last_active_at')) {
            await db.prepare('ALTER TABLE ams_live_slots ADD COLUMN last_active_at TEXT').run();
        }

        schemaVerified = true;
    } catch (_) {
        // Ignoruj ewentualny wyścig przy równoległej migracji przez inny worker
        schemaVerified = true;
    }
}

export function normalizeAmsSlot(value) {
    if (!value) return null;
    const trimmed = String(value).trim();
    return trimmed ? trimmed : null;
}

export function computeStatusForWeight(weightCurrent, currentStatus = 'W użyciu') {
    if (weightCurrent <= 0) return 'Pusta';
    if (weightCurrent <= 150) return 'Końcówka';
    if (currentStatus === 'Pusta' || currentStatus === 'Nowa') return 'W użyciu';
    return currentStatus || 'W użyciu';
}
