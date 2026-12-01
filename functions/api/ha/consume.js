// ==============================================================================
// Cloudflare Pages Function: /api/ha/consume
// POST - Odejmuje zużyty filament (w gramach) dla wskazanego slotu AMS lub ID szpuli.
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
        const amsSlot = normalizeAmsSlot(body.ams_slot);
        const grams = Math.round(Number(body.grams));

        if ((!spoolId && !amsSlot) || !Number.isFinite(grams) || grams <= 0) {
            return jsonResponse({
                error: 'Wymagane jest podanie poprawnego ams_slot (lub spool_id) oraz grams > 0.'
            }, 400);
        }

        const spool = spoolId
            ? await env.DB.prepare('SELECT * FROM filaments WHERE id = ? LIMIT 1').bind(spoolId).first()
            : await env.DB.prepare(
                `SELECT * FROM filaments
                 WHERE ams_slot = ? AND status != 'Pusta'
                 ORDER BY created_at DESC
                 LIMIT 1`
            ).bind(amsSlot).first();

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
            ams_slot: spool.ams_slot,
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
