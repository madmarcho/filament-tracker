// ==============================================================================
// Silnik synchronizacji i automatycznego dopasowywania slotów AMS z Home Assistant
// Obsługuje zarówno Push z HA (/api/ha/sync-ams), jak i Pull z HA (/api/ams/refresh)
// ==============================================================================

import { ensureAmsSlotColumn } from './d1-schema.js';

export const DEFAULT_HA_PRINTER_PREFIX = 'h2s_0938bj660401093';

export function getDefaultHaSlotEntities(prefix = DEFAULT_HA_PRINTER_PREFIX) {
    const p = String(prefix || DEFAULT_HA_PRINTER_PREFIX).trim();
    return [
        { slot_key: 'AMS1_1', entity_id: `sensor.${p}_ams_1_slot_1` },
        { slot_key: 'AMS1_2', entity_id: `sensor.${p}_ams_1_slot_2` },
        { slot_key: 'AMS1_3', entity_id: `sensor.${p}_ams_1_slot_3` },
        { slot_key: 'AMS1_4', entity_id: `sensor.${p}_ams_1_slot_4` },
        { slot_key: 'AMS2_1', entity_id: `sensor.${p}_ams_2_slot_1` },
        { slot_key: 'AMS2_2', entity_id: `sensor.${p}_ams_2_slot_2` },
        { slot_key: 'AMS2_3', entity_id: `sensor.${p}_ams_2_slot_3` },
        { slot_key: 'AMS2_4', entity_id: `sensor.${p}_ams_2_slot_4` },
        { slot_key: 'AMS_HT', entity_id: `sensor.${p}_ams_128_slot_1` },
        { slot_key: 'EXTERNAL', entity_id: `sensor.${p}_externalspool_zewnetrzna_szpula` }
    ];
}

function normalizeText(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function normalizeCompact(str) {
    return normalizeText(str).replace(/[^a-z0-9]+/g, '');
}

/**
 * Zamienia 8-znakowy HEX z kanałem alfa (np. #6B4A2BFF) na standardowy #6B4A2B
 */
export function normalizeHaColorHex(rawColor) {
    if (!rawColor) return null;
    const cleaned = String(rawColor).trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{8}$/.test(cleaned)) {
        if (cleaned.toUpperCase() === '00000000') return null;
        return `#${cleaned.substring(0, 6).toUpperCase()}`;
    }
    if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
        return `#${cleaned.toUpperCase()}`;
    }
    if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
        return `#${cleaned.split('').map((c) => c + c).join('').toUpperCase()}`;
    }
    return null;
}

export function normalizeTagUid(rawUid) {
    if (!rawUid) return null;
    const cleaned = String(rawUid).trim();
    if (!cleaned || /^0+$/.test(cleaned) || cleaned.toLowerCase() === 'none' || cleaned.toLowerCase() === 'null') {
        return null;
    }
    return cleaned;
}

function hexToRgbTuple(hex) {
    const clean = normalizeHaColorHex(hex);
    if (!clean) return null;
    const h = clean.slice(1);
    return [
        parseInt(h.substring(0, 2), 16),
        parseInt(h.substring(2, 4), 16),
        parseInt(h.substring(4, 6), 16)
    ];
}

function rgbColorDistance(hexA, hexB) {
    const a = hexToRgbTuple(hexA);
    const b = hexToRgbTuple(hexB);
    if (!a || !b) return 999;
    const dr = a[0] - b[0];
    const dg = a[1] - b[1];
    const db = a[2] - b[2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
}

function formatTempRange(minVal, maxVal) {
    const minN = Number(minVal);
    const maxN = Number(maxVal);
    if (Number.isFinite(minN) && minN > 0 && Number.isFinite(maxN) && maxN > 0) {
        return minN === maxN ? String(minN) : `${minN}-${maxN}`;
    }
    if (Number.isFinite(minN) && minN > 0) return String(minN);
    if (Number.isFinite(maxN) && maxN > 0) return String(maxN);
    return null;
}

/**
 * Normalizuje dane pojedynczego slotu — akceptuje zarówno format wysłany przez rest_command,
 * jak i surową odpowiedź z Home Assistant /api/states/{entity_id}.
 */
export function normalizeHaSlot(raw, fallbackSlotKey = null, fallbackEntityId = null) {
    const attrs = raw?.attributes || raw || {};
    const slotKey = String(raw?.slot_key || fallbackSlotKey || '').trim();
    const entityId = String(raw?.entity_id || fallbackEntityId || '').trim() || null;

    const rawState = raw?.state;
    const name = String(attrs.name || (typeof rawState === 'string' && rawState !== 'unknown' && rawState !== 'unavailable' ? rawState : '') || '').trim();
    const material = String(attrs.type || raw?.material || '').trim();

    const isEmpty = (
        attrs.empty === true ||
        attrs.empty === 'true' ||
        attrs.empty === 1 ||
        normalizeText(name) === 'empty' ||
        normalizeText(material) === 'empty' ||
        !name
    );

    const colorHex = isEmpty ? null : normalizeHaColorHex(attrs.color || raw?.color_hex);
    const tagUid = isEmpty ? null : normalizeTagUid(attrs.tag_uid || raw?.tag_uid);
    const filamentId = isEmpty ? null : (String(attrs.filament_id || raw?.filament_id || '').trim() || null);
    const nozzleTemp = isEmpty ? null : (raw?.nozzle_temp || formatTempRange(attrs.nozzle_temp_min, attrs.nozzle_temp_max));
    const bedTempNum = Number(attrs.bed_temp ?? raw?.bed_temp);
    const bedTemp = (!isEmpty && Number.isFinite(bedTempNum) && bedTempNum > 0) ? String(bedTempNum) : null;
    const remainNum = Number(attrs.remain ?? raw?.remain);
    const remain = (!isEmpty && Number.isFinite(remainNum) && remainNum >= 0) ? Math.round(remainNum) : null;

    return {
        slot_key: slotKey,
        entity_id: entityId,
        empty: isEmpty,
        active: attrs.active === true || attrs.active === 'true' || attrs.active === 1,
        name: isEmpty ? 'Empty' : name,
        material: isEmpty ? '' : material,
        color_hex: colorHex,
        tag_uid: tagUid,
        filament_id: filamentId,
        nozzle_temp: nozzleTemp,
        bed_temp: bedTemp,
        remain
    };
}

function materialsMatch(spoolMat, slotMat) {
    const a = normalizeCompact(spoolMat);
    const b = normalizeCompact(slotMat);
    if (!a || !b) return false;
    if (a === b) return true;
    // np. "PLA+" lub "PLA Silk" pasuje do bazowego typu "PLA", "TPU 95A" pasuje do "TPU"
    if (a.startsWith(b) || b.startsWith(a)) return true;
    return false;
}

function expandVersionTokens(versionStr) {
    const tokens = normalizeText(versionStr)
        .replace(/[^a-z0-9]+/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 2 && t !== 'standard' && t !== 'custom' && t !== 'generic');

    const expanded = new Set(tokens);
    if (expanded.has('hs')) {
        expanded.add('high');
        expanded.add('speed');
    }
    if (expanded.has('high') && expanded.has('speed')) {
        expanded.add('hs');
    }
    return Array.from(expanded);
}

/**
 * Oblicza punktację dopasowania szpuli z bazy D1 do slotu z Home Assistant.
 */
function scoreSpoolForSlot(spool, slot) {
    if (!materialsMatch(spool.material, slot.material)) {
        return -1;
    }

    let score = 20; // bazowa zgodność materiału
    const slotNameNorm = normalizeText(slot.name);
    const slotNameCompact = normalizeCompact(slot.name);

    // 1. Marka / producent (+45 pkt)
    const brandCompact = normalizeCompact(spool.manufacturer);
    const brandNorm = normalizeText(spool.manufacturer);
    let brandMatched = false;
    if (brandCompact.length >= 2) {
        if (slotNameCompact.includes(brandCompact) || (brandNorm && slotNameNorm.includes(brandNorm))) {
            score += 45;
            brandMatched = true;
        } else {
            // Sprawdź pierwsze słowo marki (np. "ROSA3D Filaments" -> "rosa3d", "Professional Lab" -> "professional")
            const firstWord = brandNorm.split(/\s+/)[0];
            if (firstWord && firstWord.length >= 4 && slotNameNorm.includes(firstWord)) {
                score += 35;
                brandMatched = true;
            }
        }
    }

    // Jeśli profil w AMS wyraźnie podaje inną znaną markę niż szpula (np. JAYO vs TECBEARS), obniż wynik
    const firstSlotWord = slotNameNorm.split(/\s+/)[0];
    if (!brandMatched && firstSlotWord && firstSlotWord.length >= 3 && !['generic', 'bambu', 'custom', 'pla', 'petg', 'abs', 'asa', 'tpu'].includes(firstSlotWord)) {
        score -= 25;
    }

    // 2. Wersja / wykończenie (np. Wood, Matte, HS, Basic, Silk) (+25 pkt)
    const verTokens = expandVersionTokens(spool.version);
    if (verTokens.length > 0) {
        const matchedTokens = verTokens.filter((t) => slotNameNorm.includes(t) || slotNameCompact.includes(t));
        if (matchedTokens.length > 0) {
            score += Math.min(25, Math.round((matchedTokens.length / verTokens.length) * 25));
        }
    }

    // 3. Odległość koloru w przestrzeni RGB (+40 pkt za prawie identyczny, kara za zupełnie inny)
    if (slot.color_hex && spool.color_hex) {
        const dist = rgbColorDistance(slot.color_hex, spool.color_hex);
        if (dist <= 18) score += 40;
        else if (dist <= 45) score += 30;
        else if (dist <= 85) score += 15;
        else if (dist <= 120) score += 0;
        else score -= 35;
    }

    return score;
}

/**
 * Synchronizuje tablicę slotów AMS z tabelą `filaments` oraz zapisuje podgląd w `ams_live_slots`.
 */
export async function syncAmsSlots(db, rawSlots) {
    await ensureAmsSlotColumn(db);

    const slots = (Array.isArray(rawSlots) ? rawSlots : [])
        .map((s) => normalizeHaSlot(s))
        .filter((s) => Boolean(s.slot_key));

    if (slots.length === 0) {
        return { synced: 0, matched: 0, ambiguous: 0, unmatched: 0, empty: 0, slots: [] };
    }

    const { results: allFilaments } = await db.prepare(
        'SELECT * FROM filaments ORDER BY created_at DESC'
    ).all();

    const filaments = allFilaments || [];
    const activeSpools = filaments.filter((f) => f.status !== 'Pusta');

    const slotDecisions = new Map(); // slot_key -> { slot, matchedSpoolId, confidence, candidateIds, rfidToSave }
    const claimedSpoolIds = new Set();

    // KROK 1: Puste sloty + dokładne dopasowanie RFID (tag_uid)
    for (const slot of slots) {
        if (slot.empty) {
            slotDecisions.set(slot.slot_key, {
                slot,
                matchedSpoolId: null,
                confidence: 'empty',
                candidateIds: [],
                rfidToSave: null
            });
            continue;
        }

        if (slot.tag_uid) {
            const rfidMatch = activeSpools.find(
                (f) => f.rfid_uid && f.rfid_uid === slot.tag_uid && !claimedSpoolIds.has(f.id)
            );
            if (rfidMatch) {
                claimedSpoolIds.add(rfidMatch.id);
                slotDecisions.set(slot.slot_key, {
                    slot,
                    matchedSpoolId: rfidMatch.id,
                    confidence: 'rfid',
                    candidateIds: [rfidMatch.id],
                    rfidToSave: slot.tag_uid
                });
            }
        }
    }

    // KROK 2: Zachowaj obecne ręczne przypisanie, jeśli szpula wciąż pasuje do tego slotu
    for (const slot of slots) {
        if (slotDecisions.has(slot.slot_key)) continue;

        const existingInSlot = activeSpools.find(
            (f) => f.ams_slot === slot.slot_key && !claimedSpoolIds.has(f.id)
        );
        if (existingInSlot) {
            const score = scoreSpoolForSlot(existingInSlot, slot);
            if (score >= 45) {
                claimedSpoolIds.add(existingInSlot.id);
                slotDecisions.set(slot.slot_key, {
                    slot,
                    matchedSpoolId: existingInSlot.id,
                    confidence: 'manual',
                    candidateIds: [existingInSlot.id],
                    rfidToSave: slot.tag_uid || null
                });
            }
        }
    }

    // KROK 3: Automatyczne dopasowanie pozostałych slotów po marce + materiale + wersji + kolorze
    for (const slot of slots) {
        if (slotDecisions.has(slot.slot_key)) continue;

        const scored = activeSpools
            .filter((f) => !claimedSpoolIds.has(f.id))
            .map((f) => ({ spool: f, score: scoreSpoolForSlot(f, slot) }))
            .filter((x) => x.score >= 50)
            .sort((a, b) => b.score - a.score);

        if (scored.length === 0) {
            slotDecisions.set(slot.slot_key, {
                slot,
                matchedSpoolId: null,
                confidence: 'unmatched',
                candidateIds: [],
                rfidToSave: null
            });
            continue;
        }

        const best = scored[0];
        const second = scored[1];
        const isClearWinner = !second || (best.score - second.score) >= 15;

        if (isClearWinner) {
            claimedSpoolIds.add(best.spool.id);
            slotDecisions.set(slot.slot_key, {
                slot,
                matchedSpoolId: best.spool.id,
                confidence: 'auto',
                candidateIds: scored.slice(0, 5).map((x) => x.spool.id),
                rfidToSave: slot.tag_uid || null
            });
        } else {
            slotDecisions.set(slot.slot_key, {
                slot,
                matchedSpoolId: null,
                confidence: 'ambiguous',
                candidateIds: scored.slice(0, 5).map((x) => x.spool.id),
                rfidToSave: null
            });
        }
    }

    // KROK 4: Zapisz zmiany w D1 w jednej operacji batch
    const statements = [];
    const nowIso = new Date().toISOString();
    const syncedSlotKeys = slots.map((s) => s.slot_key);

    // Najpierw odepnij szpule, które zostały wyjęte ze slotów lub zastąpione innymi -> lokalizacja "Nieprzypisana"
    for (const key of syncedSlotKeys) {
        const decision = slotDecisions.get(key);
        if (decision?.matchedSpoolId) {
            statements.push(
                db.prepare("UPDATE filaments SET ams_slot = NULL, location = 'Nieprzypisana' WHERE ams_slot = ? AND id != ?")
                    .bind(key, decision.matchedSpoolId)
            );
        } else {
            statements.push(
                db.prepare("UPDATE filaments SET ams_slot = NULL, location = 'Nieprzypisana' WHERE ams_slot = ?")
                    .bind(key)
            );
        }
    }

    // Następnie przypisz dopasowane szpule do slotów i ustaw im lokalizację "AMS"
    for (const key of syncedSlotKeys) {
        const decision = slotDecisions.get(key);
        if (!decision?.matchedSpoolId) continue;

        if (decision.rfidToSave) {
            statements.push(
                db.prepare("UPDATE filaments SET ams_slot = ?, location = 'AMS', rfid_uid = ? WHERE id = ?")
                    .bind(key, decision.rfidToSave, decision.matchedSpoolId)
            );
        } else {
            statements.push(
                db.prepare("UPDATE filaments SET ams_slot = ?, location = 'AMS' WHERE id = ?")
                    .bind(key, decision.matchedSpoolId)
            );
        }
    }

    // Porządkowanie: każda szpula nieprzypisana do żadnego slotu, która nadal ma lokalizację "AMS",
    // powinna otrzymać lokalizację "Nieprzypisana"
    statements.push(
        db.prepare(`
            UPDATE filaments
            SET location = 'Nieprzypisana'
            WHERE (ams_slot IS NULL OR TRIM(ams_slot) = '')
              AND UPPER(TRIM(COALESCE(location, ''))) = 'AMS'
        `)
    );

    // Zapisz/zaktualizuj stan każdego slotu w ams_live_slots
    const summarySlots = [];
    let matchedCount = 0;
    let ambiguousCount = 0;
    let unmatchedCount = 0;
    let emptyCount = 0;

    for (const slot of slots) {
        const d = slotDecisions.get(slot.slot_key);
        if (d.confidence === 'empty') emptyCount += 1;
        else if (d.matchedSpoolId) matchedCount += 1;
        else if (d.confidence === 'ambiguous') ambiguousCount += 1;
        else unmatchedCount += 1;

        statements.push(
            db.prepare(`
                INSERT INTO ams_live_slots (
                    slot_key, entity_id, empty, active, name, material, color_hex,
                    tag_uid, filament_id, nozzle_temp, bed_temp, remain,
                    matched_spool_id, match_confidence, candidate_ids, last_active_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(slot_key) DO UPDATE SET
                    entity_id = excluded.entity_id,
                    empty = excluded.empty,
                    active = excluded.active,
                    name = excluded.name,
                    material = excluded.material,
                    color_hex = excluded.color_hex,
                    tag_uid = excluded.tag_uid,
                    filament_id = excluded.filament_id,
                    nozzle_temp = excluded.nozzle_temp,
                    bed_temp = excluded.bed_temp,
                    remain = excluded.remain,
                    matched_spool_id = excluded.matched_spool_id,
                    match_confidence = excluded.match_confidence,
                    candidate_ids = excluded.candidate_ids,
                    last_active_at = CASE
                        WHEN excluded.empty = 1 THEN NULL
                        WHEN excluded.active = 1 THEN excluded.last_active_at
                        ELSE ams_live_slots.last_active_at
                    END,
                    updated_at = excluded.updated_at
            `).bind(
                slot.slot_key,
                slot.entity_id,
                slot.empty ? 1 : 0,
                slot.active ? 1 : 0,
                slot.name,
                slot.material,
                slot.color_hex,
                slot.tag_uid,
                slot.filament_id,
                slot.nozzle_temp,
                slot.bed_temp,
                slot.remain,
                d.matchedSpoolId,
                d.confidence,
                JSON.stringify(d.candidateIds || []),
                slot.active && !slot.empty ? nowIso : null,
                nowIso
            )
        );

        summarySlots.push({
            ...slot,
            matched_spool_id: d.matchedSpoolId,
            match_confidence: d.confidence,
            candidate_ids: d.candidateIds,
            updated_at: nowIso
        });
    }

    if (statements.length > 0) {
        await db.batch(statements);
    }

    return {
        synced: slots.length,
        matched: matchedCount,
        ambiguous: ambiguousCount,
        unmatched: unmatchedCount,
        empty: emptyCount,
        updated_at: nowIso,
        slots: summarySlots
    };
}

/**
 * Pobiera stan wszystkich slotów AMS bezpośrednio z Home Assistant REST API (/api/states/{entity_id})
 * Wymaga zmiennych środowiskowych w Cloudflare Pages: HA_URL oraz HA_LONG_LIVED_TOKEN.
 */
export async function fetchAmsSlotsFromHa(env) {
    const haUrl = String(env.HA_URL || '').trim().replace(/\/+$/, '');
    const haToken = String(env.HA_LONG_LIVED_TOKEN || '').trim();

    if (!haUrl || !haToken) {
        throw new Error('Brak zmiennych HA_URL lub HA_LONG_LIVED_TOKEN w ustawieniach Cloudflare Pages (Settings -> Variables and secrets).');
    }

    const slotDefs = getDefaultHaSlotEntities(env.HA_PRINTER_PREFIX || DEFAULT_HA_PRINTER_PREFIX);
    if (env.HA_EXTERNAL_ENTITY) {
        const ext = slotDefs.find((d) => d.slot_key === 'EXTERNAL');
        if (ext) ext.entity_id = String(env.HA_EXTERNAL_ENTITY).trim();
        else slotDefs.push({ slot_key: 'EXTERNAL', entity_id: String(env.HA_EXTERNAL_ENTITY).trim() });
    }

    const fetched = await Promise.all(
        slotDefs.map(async (def) => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 7000);
            try {
                const res = await fetch(`${haUrl}/api/states/${encodeURIComponent(def.entity_id)}`, {
                    signal: controller.signal,
                    headers: {
                        'Authorization': `Bearer ${haToken}`,
                        'Accept': 'application/json'
                    }
                });
                if (!res.ok) {
                    if (res.status === 404) return null; // Encja opcjonalna nie istnieje
                    throw new Error(`HA HTTP ${res.status} dla ${def.entity_id}`);
                }
                const data = await res.json();
                return normalizeHaSlot(data, def.slot_key, def.entity_id);
            } finally {
                clearTimeout(timer);
            }
        })
    );

    const validSlots = fetched.filter(Boolean);
    if (validSlots.length === 0) {
        throw new Error('Home Assistant nie zwrócił żadnej encji slotu AMS. Sprawdź HA_URL, token i nazwy encji.');
    }
    return validSlots;
}

/**
 * Zwraca zapisany stan na żywo wszystkich slotów AMS z tabeli ams_live_slots.
 */
export async function getAmsLiveSlots(db) {
    await ensureAmsSlotColumn(db);
    const { results } = await db.prepare('SELECT * FROM ams_live_slots').all();
    const order = ['AMS1_1', 'AMS1_2', 'AMS1_3', 'AMS1_4', 'AMS2_1', 'AMS2_2', 'AMS2_3', 'AMS2_4', 'AMS_HT', 'EXTERNAL'];

    return (results || [])
        .map((row) => ({
            ...row,
            empty: Boolean(row.empty),
            active: Boolean(row.active),
            candidate_ids: (() => {
                try {
                    const parsed = JSON.parse(row.candidate_ids || '[]');
                    return Array.isArray(parsed) ? parsed : [];
                } catch (_) {
                    return [];
                }
            })()
        }))
        .sort((a, b) => {
            const ia = order.indexOf(a.slot_key);
            const ib = order.indexOf(b.slot_key);
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
}

/**
 * Ręczne powiązanie szpuli ze slotem AMS z poziomu paska AMS (zapisuje też tag_uid jeśli jest RFID).
 * - Przypisana szpula otrzymuje lokalizację "AMS".
 * - Szpula wyjęta/odpięta ze slotu otrzymuje lokalizację "Nieprzypisana".
 */
export async function bindSpoolToAmsSlot(db, slotKey, spoolId) {
    await ensureAmsSlotColumn(db);

    const liveRow = await db.prepare('SELECT * FROM ams_live_slots WHERE slot_key = ? LIMIT 1')
        .bind(slotKey).first();

    const statements = [];

    if (spoolId) {
        // Odepnij poprzednią szpulę z tego slotu (jeśli to inna szpula) -> lokalizacja "Nieprzypisana"
        statements.push(
            db.prepare("UPDATE filaments SET ams_slot = NULL, location = 'Nieprzypisana' WHERE ams_slot = ? AND id != ?")
                .bind(slotKey, spoolId)
        );
        // Jeśli nowa szpula była wcześniej w innym slocie w ams_live_slots, wyczyść tamten wpis
        statements.push(
            db.prepare("UPDATE ams_live_slots SET matched_spool_id = NULL, match_confidence = CASE WHEN empty = 1 THEN 'empty' ELSE 'unmatched' END WHERE matched_spool_id = ? AND slot_key != ?")
                .bind(spoolId, slotKey)
        );

        if (liveRow?.tag_uid) {
            statements.push(
                db.prepare("UPDATE filaments SET ams_slot = ?, location = 'AMS', rfid_uid = ? WHERE id = ?")
                    .bind(slotKey, liveRow.tag_uid, spoolId)
            );
        } else {
            statements.push(
                db.prepare("UPDATE filaments SET ams_slot = ?, location = 'AMS' WHERE id = ?")
                    .bind(slotKey, spoolId)
            );
        }
    } else {
        // Całkowite odpięcie szpuli ze slotu -> lokalizacja "Nieprzypisana"
        statements.push(
            db.prepare("UPDATE filaments SET ams_slot = NULL, location = 'Nieprzypisana' WHERE ams_slot = ?")
                .bind(slotKey)
        );
    }

    if (liveRow) {
        statements.push(
            db.prepare(`
                UPDATE ams_live_slots
                SET matched_spool_id = ?, match_confidence = ?
                WHERE slot_key = ?
            `).bind(
                spoolId || null,
                spoolId ? 'manual' : (liveRow.empty ? 'empty' : 'unmatched'),
                slotKey
            )
        );
    }

    statements.push(
        db.prepare(`
            UPDATE filaments
            SET location = 'Nieprzypisana'
            WHERE (ams_slot IS NULL OR TRIM(ams_slot) = '')
              AND UPPER(TRIM(COALESCE(location, ''))) = 'AMS'
        `)
    );

    await db.batch(statements);
    return { success: true, slot_key: slotKey, spool_id: spoolId || null };
}
