// ==============================================================================
// Wspólne funkcje pomocnicze dla Cloudflare Pages Functions + D1
// ==============================================================================

let amsColumnVerified = false;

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
 * Automatycznie dodaje kolumnę ams_slot do istniejącej tabeli filaments w D1,
 * jeśli baza była utworzona przed aktualizacją schematu.
 */
export async function ensureAmsSlotColumn(db) {
    if (amsColumnVerified || !db) return;

    try {
        const { results } = await db.prepare('PRAGMA table_info(filaments)').all();
        const hasAmsSlot = (results || []).some((col) => col.name === 'ams_slot');
        if (!hasAmsSlot) {
            await db.prepare('ALTER TABLE filaments ADD COLUMN ams_slot TEXT').run();
        }
        amsColumnVerified = true;
    } catch (_) {
        // Ignoruj błąd równoległego dodania kolumny przez inny worker
        amsColumnVerified = true;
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
