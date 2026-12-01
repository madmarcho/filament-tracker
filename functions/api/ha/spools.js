// ==============================================================================
// Cloudflare Pages Function: /api/ha/spools
// GET - Zwraca aktywne szpule (opcjonalnie z przypisanym slotem AMS) dla Home Assistanta.
// Chronione przez _middleware.js (Authorization: Bearer <HA_API_TOKEN>).
// ==============================================================================

import { ensureAmsSlotColumn, jsonResponse } from '../../../lib/d1-schema.js';

export async function onRequestGet({ request, env }) {
    if (!env.DB) {
        return jsonResponse({ error: 'Brak powiązania bazy D1 (DB).' }, 500);
    }

    if (!env.HA_API_TOKEN || request.headers.get('Authorization') !== `Bearer ${env.HA_API_TOKEN}`) {
        return jsonResponse({ error: 'Brak autoryzacji.' }, 401);
    }

    try {
        await ensureAmsSlotColumn(env.DB);
        const url = new URL(request.url);
        const onlyAssigned = url.searchParams.get('assigned') === '1';

        const query = onlyAssigned
            ? `SELECT id, manufacturer, material, version, color_name, color_hex, weight_total, weight_current, status, ams_slot
               FROM filaments WHERE ams_slot IS NOT NULL AND ams_slot != '' ORDER BY ams_slot ASC`
            : `SELECT id, manufacturer, material, version, color_name, color_hex, weight_total, weight_current, status, ams_slot
               FROM filaments ORDER BY created_at DESC`;

        const { results } = await env.DB.prepare(query).all();
        return jsonResponse(results || []);
    } catch (err) {
        return jsonResponse({ error: 'Błąd odczytu bazy D1: ' + err.message }, 500);
    }
}
