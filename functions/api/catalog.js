// ==============================================================================
// Cloudflare Pages Function: /api/catalog
// GET ?q=... - Wyszukuje filamenty w otwartej bazie SpoolmanDB (filaments.json)
// Zwraca kody kolorów HEX, tarę szpuli i zalecane temperatury druku.
// ==============================================================================

import { jsonResponse } from '../../lib/d1-schema.js';

const SPOOLMAN_DB_URL = 'https://donkie.github.io/SpoolmanDB/filaments.json';
const CACHE_TTL_MS = 1000 * 60 * 60 * 12; // 12h w pamięci instancji

let cachedCatalog = null;
let cacheLoadedAt = 0;

function formatTemp(range, single) {
    if (Array.isArray(range) && range.length >= 2 && range[0] != null && range[1] != null) {
        return range[0] === range[1] ? String(range[0]) : `${range[0]}-${range[1]}`;
    }
    if (single != null) {
        return String(single);
    }
    return '';
}

async function getCatalog() {
    const now = Date.now();
    if (cachedCatalog && (now - cacheLoadedAt) < CACHE_TTL_MS) {
        return cachedCatalog;
    }

    const response = await fetch(SPOOLMAN_DB_URL, {
        cf: { cacheTtl: 86400, cacheEverything: true }
    });
    if (!response.ok) {
        throw new Error(`Błąd pobierania SpoolmanDB (HTTP ${response.status})`);
    }

    const raw = await response.json();
    cachedCatalog = (Array.isArray(raw) ? raw : []).map((item) => {
        const rawHex = item.color_hex || (Array.isArray(item.color_hexes) ? item.color_hexes[0] : null);
        const colorHex = rawHex ? `#${String(rawHex).replace(/^#/, '')}` : '#3b82f6';
        return {
            id: item.id || '',
            manufacturer: item.manufacturer || '',
            material: item.material || '',
            color_name: item.name || '',
            version: item.finish ? String(item.finish) : '',
            color_hex: colorHex,
            weight_total: item.weight ?? 1000,
            weight_spool: item.spool_weight ?? null,
            temp_nozzle: formatTemp(item.extruder_temp_range, item.extruder_temp),
            temp_bed: formatTemp(item.bed_temp_range, item.bed_temp),
            search_text: `${item.manufacturer || ''} ${item.material || ''} ${item.name || ''} ${item.finish || ''}`.toLowerCase()
        };
    });
    cacheLoadedAt = now;
    return cachedCatalog;
}

export async function onRequestGet({ request }) {
    try {
        const url = new URL(request.url);
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();

        if (q.length < 2) {
            return jsonResponse([]);
        }

        const catalog = await getCatalog();
        const terms = q.split(/\s+/).filter(Boolean);

        const matches = [];
        for (const item of catalog) {
            if (terms.every((t) => item.search_text.includes(t))) {
                matches.push({
                    id: item.id,
                    manufacturer: item.manufacturer,
                    material: item.material,
                    version: item.version,
                    color_name: item.color_name,
                    color_hex: item.color_hex,
                    weight_total: item.weight_total,
                    weight_spool: item.weight_spool,
                    temp_nozzle: item.temp_nozzle,
                    temp_bed: item.temp_bed
                });
                if (matches.length >= 25) break;
            }
        }

        return jsonResponse(matches);
    } catch (err) {
        return jsonResponse({ error: err.message || 'Nie udało się przeszukać SpoolmanDB' }, 502);
    }
}
