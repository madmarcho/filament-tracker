// ==============================================================================
// Cloudflare Pages Function: /api/ha/sync-ams
// POST - Odbiera z Home Assistanta bieżący stan slotów AMS (push z rest_command),
//        zapisuje podgląd na żywo i automatycznie przypisuje pasujące szpule w D1.
// Chronione przez _middleware.js (Authorization: Bearer <HA_API_TOKEN>).
// ==============================================================================

import { jsonResponse } from '../../../lib/d1-schema.js';
import { syncAmsSlots } from '../../../lib/ams-sync.js';

export async function onRequestPost({ request, env }) {
    if (!env.DB) {
        return jsonResponse({ error: 'Brak powiązania bazy D1 (DB).' }, 500);
    }

    if (!env.HA_API_TOKEN || request.headers.get('Authorization') !== `Bearer ${env.HA_API_TOKEN}`) {
        return jsonResponse({ error: 'Brak autoryzacji.' }, 401);
    }

    try {
        const body = await request.json();
        const rawSlots = Array.isArray(body) ? body : (Array.isArray(body?.slots) ? body.slots : []);

        if (rawSlots.length === 0) {
            return jsonResponse({ error: 'Brak tablicy slots w treści żądania.' }, 400);
        }

        const result = await syncAmsSlots(env.DB, rawSlots);
        return jsonResponse({ success: true, ...result });
    } catch (err) {
        return jsonResponse({ error: 'Błąd synchronizacji AMS z HA: ' + err.message }, 500);
    }
}
