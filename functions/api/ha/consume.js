// ==============================================================================
// Cloudflare Pages Function: /api/ha/consume
// POST - Odejmuje zużyty filament (w gramach) dla wskazanego slotu AMS lub ID szpuli.
// Jeśli ams_slot jest puste lub równe "AUTO" (np. gdy drukarka cofnęła filament
// przed zmianą statusu na "finish"), automatycznie wybiera ostatnio aktywny slot
// z tabeli ams_live_slots (active=1 lub najnowszy last_active_at).
// Chronione przez _middleware.js (Authorization: Bearer <HA_API_TOKEN>).
// ==============================================================================

import { computeStatusForWeight, ensureAmsSlotColumn, jsonResponse, normalizeAmsSlot } from '../../../lib/d1-schema.js';

export async function onRequestPost({ request, env }) {
    if (!env.DB) {
        return jsonResponse({ error: 'Brak powiązania bazy D1 (DB).' }, 500);
    }

    if (!env.HA_API_TOKEN || request.headers.get('Authorization') !== `Bearer ${env.HA_API_TOKEN}`) {
        return jsonResponse({ error: 'Brak autoryzacji.' }, 401);
    }

    try {
        await ensureAmsSlotColumn(env.DB);
        const body = await request.json();

        const spoolId = body.spool_id ? String(body.spool_id).trim() : null;
        const rawSlot = normalizeAmsSlot(body.ams_slot);
        let amsSlot = (rawSlot && rawSlot.toUpperCase() !== 'AUTO') ? rawSlot : null;
        let resolvedVia = spoolId ? 'spool_id' : (amsSlot ? 'explicit' : null);
        const grams = Math.round(Number(body.grams));

        if (!Number.isFinite(grams) || grams <= 0) {
            return jsonResponse({
                error: 'Wymagane jest podanie poprawnej liczby grams > 0.'
            }, 400);
        }

        // Fallback: jeśli HA nie przesłał ams_slot (filament cofnął się przed "finish"),
        // użyj ostatnio aktywnego slotu zapamiętanego przez /api/ha/sync-ams
        let liveSlotRow = null;
        if (!spoolId && !amsSlot) {
            liveSlotRow = await env.DB.prepare(`
                SELECT * FROM ams_live_slots
                WHERE empty = 0 AND active = 1
                ORDER BY updated_at DESC
                LIMIT 1
            `).first();

            if (liveSlotRow) {
                amsSlot = liveSlotRow.slot_key;
                resolvedVia = 'live_active';
            } else {
                liveSlotRow = await env.DB.prepare(`
                    SELECT * FROM ams_live_slots
                    WHERE empty = 0 AND last_active_at IS NOT NULL
                    ORDER BY last_active_at DESC
                    LIMIT 1
                `).first();

                if (liveSlotRow) {
                    amsSlot = liveSlotRow.slot_key;
                    resolvedVia = 'last_active_at';
                }
            }
        }

        if (!spoolId && !amsSlot) {
            return jsonResponse({
                error: 'Nie podano ams_slot i brak zapamiętanego ostatnio aktywnego slotu w bazie. Upewnij się, że Automatyzacja A (Synchronizuj sloty AMS) działa podczas druku.'
            }, 404);
        }

        let spool = null;
        if (spoolId) {
            spool = await env.DB.prepare('SELECT * FROM filaments WHERE id = ? LIMIT 1').bind(spoolId).first();
        } else {
            if (liveSlotRow?.matched_spool_id) {
                spool = await env.DB.prepare(
                    "SELECT * FROM filaments WHERE id = ? AND status != 'Pusta' LIMIT 1"
                ).bind(liveSlotRow.matched_spool_id).first();
            }
            if (!spool) {
                spool = await env.DB.prepare(
                    `SELECT * FROM filaments
                     WHERE ams_slot = ? AND status != 'Pusta'
                     ORDER BY created_at DESC
                     LIMIT 1`
                ).bind(amsSlot).first();
            }
        }

        if (!spool) {
            return jsonResponse({
                error: spoolId
                    ? `Nie znaleziono szpuli o id=${spoolId}.`
                    : `Brak aktywnej szpuli przypisanej do slotu ${amsSlot}.`
            }, 404);
        }

        const previousWeight = spool.weight_current !== null && spool.weight_current !== undefined
            ? Number(spool.weight_current)
            : Number(spool.weight_total || 1000);
        const newWeight = Math.max(0, previousWeight - grams);
        const newStatus = computeStatusForWeight(newWeight, spool.status);

        await env.DB.prepare(
            'UPDATE filaments SET weight_current = ?, status = ? WHERE id = ?'
        ).bind(newWeight, newStatus, spool.id).run();

        return jsonResponse({
            success: true,
            id: spool.id,
            ams_slot: amsSlot || spool.ams_slot,
            resolved_via: resolvedVia,
            manufacturer: spool.manufacturer,
            material: spool.material,
            color_name: spool.color_name,
            deducted_grams: grams,
            weight_previous: previousWeight,
            weight_current: newWeight,
            status: newStatus
        });
    } catch (err) {
        return jsonResponse({ error: 'Błąd aktualizacji wagi z HA: ' + err.message }, 500);
    }
}
