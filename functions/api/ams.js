// ==============================================================================
// Cloudflare Pages Function: /api/ams
// GET  - Zwraca zapisany stan na żywo slotów AMS + informację o konfiguracji Pull HA
// POST - Pobiera bieżący stan slotów bezpośrednio z Home Assistant (HA_URL + HA_LONG_LIVED_TOKEN)
// PUT  - Ręcznie wiąże szpulę ze slotem AMS z poziomu paska na stronie
// Chronione przez _middleware.js (Basic Auth panelu).
// ==============================================================================

import { jsonResponse, normalizeAmsSlot } from '../../lib/d1-schema.js';
import { bindSpoolToAmsSlot, fetchAmsSlotsFromHa, getAmsLiveSlots, syncAmsSlots } from '../../lib/ams-sync.js';

export async function onRequestGet({ env }) {
    if (!env.DB) {
        return jsonResponse({ error: 'Brak powiązania bazy D1 (DB).' }, 500);
    }

    try {
        const slots = await getAmsLiveSlots(env.DB);
        return jsonResponse({
            slots,
            pull_configured: Boolean(env.HA_URL && env.HA_LONG_LIVED_TOKEN)
        });
    } catch (err) {
        return jsonResponse({ error: 'Błąd odczytu stanu AMS: ' + err.message }, 500);
    }
}

export async function onRequestPost({ env }) {
    if (!env.DB) {
        return jsonResponse({ error: 'Brak powiązania bazy D1 (DB).' }, 500);
    }

    try {
        const haSlots = await fetchAmsSlotsFromHa(env);
        const result = await syncAmsSlots(env.DB, haSlots);
        const slots = await getAmsLiveSlots(env.DB);
        return jsonResponse({
            success: true,
            ...result,
            slots,
            pull_configured: true
        });
    } catch (err) {
        const status = err.message?.includes('Brak zmiennych HA_URL') ? 400 : 502;
        return jsonResponse({ error: err.message || 'Nie udało się pobrać stanu z Home Assistant.' }, status);
    }
}

export async function onRequestPut({ request, env }) {
    if (!env.DB) {
        return jsonResponse({ error: 'Brak powiązania bazy D1 (DB).' }, 500);
    }

    try {
        const body = await request.json();
        const slotKey = normalizeAmsSlot(body.slot_key);
        const spoolId = body.spool_id ? String(body.spool_id).trim() : null;

        if (!slotKey) {
            return jsonResponse({ error: 'Wymagane jest podanie slot_key.' }, 400);
        }

        const result = await bindSpoolToAmsSlot(env.DB, slotKey, spoolId);
        const slots = await getAmsLiveSlots(env.DB);
        return jsonResponse({ ...result, slots });
    } catch (err) {
        return jsonResponse({ error: 'Błąd przypisywania szpuli do slotu: ' + err.message }, 500);
    }
}
