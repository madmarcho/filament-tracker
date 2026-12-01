// ==============================================================================
// Cloudflare Pages Function: /api/catalog
// GET ?q=... - Wieloźródłowa wyszukiwarka filamentów:
//   1. SpoolmanDB (donkie.github.io/SpoolmanDB)
//   2. Open Filament Database (api.openfilamentdatabase.org)
//   3. FilamentColors.xyz (filamentcolors.xyz/api)
// Zwraca kody kolorów HEX, tarę szpuli, temperatury druku i etykietę źródła.
// ==============================================================================

import { jsonResponse } from '../../lib/d1-schema.js';

const SPOOLMAN_DB_URL = 'https://donkie.github.io/SpoolmanDB/filaments.json';
const OFD_API_BASE = 'https://api.openfilamentdatabase.org/api/v1/brands';
const FILAMENT_COLORS_API = 'https://filamentcolors.xyz/api/swatch/';

const CACHE_TTL_MS = 1000 * 60 * 60 * 12; // 12h w pamięci instancji

// Cache w pamięci workera
let spoolmanCache = null;
let spoolmanLoadedAt = 0;

let ofdBrandsCache = null;
let ofdBrandsLoadedAt = 0;
const ofdJsonCache = new Map(); // url -> { data, ts }

function normalizeCompact(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '');
}

function normalizeText(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function normalizeHex(rawHex) {
    if (!rawHex) return '#3b82f6';
    const cleaned = String(rawHex).trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
        return `#${cleaned.toUpperCase()}`;
    }
    if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
        return `#${cleaned.split('').map((c) => c + c).join('').toUpperCase()}`;
    }
    return '#3b82f6';
}

function formatTemp(range, single) {
    if (Array.isArray(range) && range.length >= 2 && range[0] != null && range[1] != null) {
        return range[0] === range[1] ? String(range[0]) : `${range[0]}-${range[1]}`;
    }
    if (single != null && single !== '') {
        return String(single);
    }
    return '';
}

function formatMinMaxTemp(min, max, fallback) {
    if (min != null && max != null) {
        return min === max ? String(min) : `${min}-${max}`;
    }
    if (min != null) return String(min);
    if (max != null) return String(max);
    if (fallback != null) return String(fallback);
    return '';
}

function extractVersionFromName(filamentName, baseMaterial) {
    const name = String(filamentName || '').trim();
    const mat = String(baseMaterial || '').trim();
    if (!name || name.toLowerCase() === mat.toLowerCase()) return '';

    // Usuń nazwę bazowego materiału z początku lub końca (np. "PLA Wood" -> "Wood", "Matte PLA" -> "Matte")
    const escapedMat = mat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cleaned = name
        .replace(new RegExp(`^${escapedMat}[\\s\\-]+`, 'i'), '')
        .replace(new RegExp(`[\\s\\-]+${escapedMat}$`, 'i'), '')
        .trim();

    return cleaned || name;
}

/**
 * Sprawdza, czy zapytanie pasuje do rekordu, uwzględniając również scalone pary słów
 * (np. "smart print" dopasuje "SmartPrint", a "rosa 3d" dopasuje "Rosa3D").
 */
function matchesQueryTerms(terms, searchText, compactText) {
    if (!terms.length) return true;
    if (terms.every((t) => searchText.includes(t))) return true;

    // Próba dopasowania z łączeniem sąsiednich wyrazów (np. "smart print" -> "smartprint")
    let i = 0;
    while (i < terms.length) {
        const current = terms[i];
        if (searchText.includes(current)) {
            i += 1;
            continue;
        }
        if (i + 1 < terms.length) {
            const pair = normalizeCompact(current + terms[i + 1]);
            if (pair.length >= 3 && compactText.includes(pair)) {
                i += 2;
                continue;
            }
        }
        const compactCurrent = normalizeCompact(current);
        if (compactCurrent.length >= 2 && compactText.includes(compactCurrent)) {
            i += 1;
            continue;
        }
        return false;
    }
    return true;
}

async function fetchCachedJson(url, timeoutMs = 4500) {
    const now = Date.now();
    const cached = ofdJsonCache.get(url);
    if (cached && (now - cached.ts) < CACHE_TTL_MS) {
        return cached.data;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            signal: controller.signal,
            cf: { cacheTtl: 86400, cacheEverything: true }
        });
        if (!res.ok) return null;
        const data = await res.json();
        // Ogranicz rozmiar mapy cache w pamięci
        if (ofdJsonCache.size > 250) {
            const firstKey = ofdJsonCache.keys().next().value;
            ofdJsonCache.delete(firstKey);
        }
        ofdJsonCache.set(url, { data, ts: now });
        return data;
    } catch (_) {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

// ------------------------------------------------------------------------------
// 1. SpoolmanDB
// ------------------------------------------------------------------------------
async function searchSpoolmanDB(terms) {
    const now = Date.now();
    if (!spoolmanCache || (now - spoolmanLoadedAt) >= CACHE_TTL_MS) {
        const res = await fetch(SPOOLMAN_DB_URL, {
            cf: { cacheTtl: 86400, cacheEverything: true }
        });
        if (!res.ok) {
            throw new Error(`SpoolmanDB HTTP ${res.status}`);
        }
        const raw = await res.json();
        spoolmanCache = (Array.isArray(raw) ? raw : []).map((item) => {
            const rawHex = item.color_hex || (Array.isArray(item.color_hexes) ? item.color_hexes[0] : null);
            const manufacturer = item.manufacturer || '';
            const material = item.material || '';
            const colorName = item.name || '';
            const version = item.finish ? String(item.finish) : '';
            const combined = `${manufacturer} ${material} ${colorName} ${version}`;
            return {
                id: `spoolman:${item.id || ''}`,
                manufacturer,
                material,
                color_name: colorName,
                version,
                color_hex: normalizeHex(rawHex),
                weight_total: item.weight ?? 1000,
                weight_spool: item.spool_weight ?? null,
                temp_nozzle: formatTemp(item.extruder_temp_range, item.extruder_temp),
                temp_bed: formatTemp(item.bed_temp_range, item.bed_temp),
                td: null,
                source: 'spoolmandb',
                source_label: 'SpoolmanDB',
                search_text: normalizeText(combined),
                compact_text: normalizeCompact(combined)
            };
        });
        spoolmanLoadedAt = now;
    }

    const matches = [];
    for (const item of spoolmanCache) {
        if (matchesQueryTerms(terms, item.search_text, item.compact_text)) {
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
                temp_bed: item.temp_bed,
                td: item.td,
                source: item.source,
                source_label: item.source_label
            });
            if (matches.length >= 20) break;
        }
    }
    return matches;
}

// ------------------------------------------------------------------------------
// 2. Open Filament Database (api.openfilamentdatabase.org)
// ------------------------------------------------------------------------------
async function getOfdBrands() {
    const now = Date.now();
    if (ofdBrandsCache && (now - ofdBrandsLoadedAt) < CACHE_TTL_MS) {
        return ofdBrandsCache;
    }
    const data = await fetchCachedJson(`${OFD_API_BASE}/index.json`, 4500);
    const brands = Array.isArray(data?.brands) ? data.brands : [];
    ofdBrandsCache = brands
        .filter((b) => (b.material_count || 0) > 0)
        .map((b) => ({
            name: b.name,
            slug: b.slug,
            norm: normalizeText(b.name),
            compact: normalizeCompact(b.name)
        }));
    ofdBrandsLoadedAt = now;
    return ofdBrandsCache;
}

function findMatchingOfdBrands(brands, terms) {
    const candidates = [];

    // Zbuduj kandydatów z pojedynczych słów i par sąsiednich słów (np. "smart print" -> "smartprint")
    const spans = [];
    for (let i = 0; i < terms.length; i++) {
        if (i + 1 < terms.length) {
            const biCompact = normalizeCompact(terms[i] + terms[i + 1]);
            if (biCompact.length >= 3) {
                spans.push({ compact: biCompact, norm: `${terms[i]} ${terms[i + 1]}`, consumed: [i, i + 1], len: 2 });
            }
        }
        const uniCompact = normalizeCompact(terms[i]);
        if (uniCompact.length >= 3) {
            spans.push({ compact: uniCompact, norm: terms[i], consumed: [i], len: 1 });
        }
    }

    for (const brand of brands) {
        let bestScore = 0;
        let bestConsumed = [];

        for (const span of spans) {
            let score = 0;
            if (brand.compact === span.compact) {
                score = 100 + span.len * 10;
            } else if (brand.compact.startsWith(span.compact) && span.compact.length >= 4) {
                score = 75 + span.len * 5;
            } else if (span.compact.startsWith(brand.compact) && brand.compact.length >= 4) {
                score = 70 + span.len * 5;
            } else if (brand.norm.includes(span.norm) && span.norm.length >= 4) {
                score = 50 + span.len * 5;
            } else if (brand.compact.includes(span.compact) && span.compact.length >= 5) {
                score = 45 + span.len * 5;
            }

            if (score > bestScore) {
                bestScore = score;
                bestConsumed = span.consumed;
            }
        }

        if (bestScore > 0) {
            const remainingTerms = terms.filter((_, idx) => !bestConsumed.includes(idx));
            candidates.push({ brand, score: bestScore, remainingTerms });
        }
    }

    candidates.sort((a, b) => b.score - a.score);
    if (candidates.length > 0 && candidates[0].score >= 100) {
        return candidates.filter((c) => c.score >= 100).slice(0, 2);
    }
    return candidates.slice(0, 2);
}

async function searchOpenFilamentDB(terms) {
    const brands = await getOfdBrands();
    const matchedBrands = findMatchingOfdBrands(brands, terms);
    if (!matchedBrands.length) return [];

    const results = [];
    const popularMaterials = ['pla', 'petg', 'tpu', 'abs', 'asa'];

    for (const { brand, remainingTerms } of matchedBrands) {
        const brandData = await fetchCachedJson(`${OFD_API_BASE}/${encodeURIComponent(brand.slug)}/index.json`);
        if (!brandData || !Array.isArray(brandData.materials)) continue;

        // Dopasuj materiały do pozostałych słów w zapytaniu
        const matMatches = [];
        const matOthers = [];
        for (const m of brandData.materials) {
            const mNorm = normalizeText(m.material);
            const mCompact = normalizeCompact(m.material);
            const hit = remainingTerms.some((t) => {
                const tc = normalizeCompact(t);
                return tc.length >= 2 && (mNorm === t || mCompact === tc || (tc.length >= 3 && mCompact.includes(tc)));
            });
            if (hit) matMatches.push(m);
            else matOthers.push(m);
        }

        let targetMaterials;
        if (matMatches.length > 0) {
            targetMaterials = matMatches.slice(0, 4);
        } else {
            matOthers.sort((a, b) => {
                const ia = popularMaterials.indexOf(normalizeText(a.material));
                const ib = popularMaterials.indexOf(normalizeText(b.material));
                return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
            });
            targetMaterials = matOthers.slice(0, 4);
        }

        const materialPayloads = await Promise.all(
            targetMaterials.map(async (m) => ({
                meta: m,
                data: await fetchCachedJson(
                    `${OFD_API_BASE}/${encodeURIComponent(brand.slug)}/materials/${encodeURIComponent(m.slug)}/index.json`
                )
            }))
        );

        // Zbierz listę serii filamentów i nadaj im priorytet wg pozostałych słów
        const filamentJobs = [];
        for (const { meta, data } of materialPayloads) {
            if (!data || !Array.isArray(data.filaments)) continue;
            const matSlicer = data.default_slicer_settings?.generic || {};
            const matName = data.material || meta.material || '';

            for (const fil of data.filaments) {
                const filNorm = normalizeText(`${matName} ${fil.name || ''}`);
                const filCompact = normalizeCompact(`${matName} ${fil.name || ''}`);
                let score = 0;
                for (const t of remainingTerms) {
                    const tc = normalizeCompact(t);
                    if (filNorm.includes(t) || (tc.length >= 2 && filCompact.includes(tc))) {
                        score += 10;
                    }
                }
                filamentJobs.push({
                    brandName: brandData.name || brand.name,
                    brandSlug: brand.slug,
                    matSlug: meta.slug,
                    matName,
                    matSlicer,
                    fil,
                    score
                });
            }
        }

        // Najpierw sprawdzaj serie najlepiej dopasowane do zapytania (np. "Wood", "Matte", "Silk")
        filamentJobs.sort((a, b) => b.score - a.score);
        const topJobs = filamentJobs.slice(0, 8);

        const filamentPayloads = await Promise.all(
            topJobs.map(async (job) => ({
                job,
                data: await fetchCachedJson(
                    `${OFD_API_BASE}/${encodeURIComponent(job.brandSlug)}/materials/${encodeURIComponent(job.matSlug)}/filaments/${encodeURIComponent(job.fil.slug)}/index.json`
                )
            }))
        );

        for (const { job, data } of filamentPayloads) {
            if (!data || !Array.isArray(data.variants)) continue;
            const filSlicer = data.slicer_settings?.generic || {};
            const tempNozzle = formatMinMaxTemp(
                data.min_print_temperature,
                data.max_print_temperature,
                filSlicer.nozzle_temp ?? job.matSlicer.nozzle_temp
            );
            const tempBed = formatMinMaxTemp(
                data.min_bed_temperature,
                data.max_bed_temperature,
                filSlicer.bed_temp ?? job.matSlicer.bed_temp
            );
            const version = extractVersionFromName(data.name || job.fil.name, job.matName);

            for (const v of data.variants) {
                const colorName = v.name || '';
                const combined = `${job.brandName} ${job.matName} ${data.name || ''} ${version} ${colorName}`;
                const hayNorm = normalizeText(combined);
                const hayCompact = normalizeCompact(combined);

                if (matchesQueryTerms(terms, hayNorm, hayCompact)) {
                    results.push({
                        id: `ofd:${v.id || `${job.brandSlug}-${job.fil.slug}-${v.slug}`}`,
                        manufacturer: job.brandName,
                        material: job.matName,
                        version,
                        color_name: colorName,
                        color_hex: normalizeHex(v.color_hex),
                        weight_total: 1000,
                        weight_spool: null,
                        temp_nozzle: tempNozzle,
                        temp_bed: tempBed,
                        td: null,
                        source: 'ofd',
                        source_label: 'Open Filament DB'
                    });
                    if (results.length >= 20) return results;
                }
            }
        }
    }

    return results;
}

// ------------------------------------------------------------------------------
// 3. FilamentColors.xyz (filamentcolors.xyz/api/swatch/)
// ------------------------------------------------------------------------------
async function searchFilamentColors(rawQuery) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
        const url = `${FILAMENT_COLORS_API}?q=${encodeURIComponent(rawQuery)}&page_size=15`;
        const res = await fetch(url, {
            signal: controller.signal,
            headers: { 'Accept': 'application/json' },
            cf: { cacheTtl: 3600, cacheEverything: true }
        });
        if (!res.ok) return [];
        const data = await res.json();
        const items = Array.isArray(data?.results) ? data.results : [];

        return items.map((item) => {
            const manufacturer = item.manufacturer?.name || '';
            const typeName = item.filament_type?.name || '';
            const parentName = item.filament_type?.parent_type?.name || typeName;
            const material = parentName || typeName || '';
            const version = typeName && parentName && typeName.toLowerCase() !== parentName.toLowerCase()
                ? extractVersionFromName(typeName, parentName)
                : '';

            return {
                id: `fc:${item.id || item.slug || ''}`,
                manufacturer,
                material,
                version,
                color_name: item.color_name || '',
                color_hex: normalizeHex(item.hex_color),
                weight_total: 1000,
                weight_spool: null,
                temp_nozzle: item.filament_type?.hot_end_temp != null ? String(item.filament_type.hot_end_temp) : '',
                temp_bed: item.filament_type?.bed_temp != null ? String(item.filament_type.bed_temp) : '',
                td: item.td != null ? item.td : null,
                source: 'filamentcolors',
                source_label: 'FilamentColors.xyz'
            };
        });
    } catch (_) {
        return [];
    } finally {
        clearTimeout(timer);
    }
}

// ------------------------------------------------------------------------------
// Łączenie wyników z 3 baz (naprzemienne, bez duplikatów)
// ------------------------------------------------------------------------------
function mergeCatalogResults(lists, maxTotal = 30) {
    const merged = [];
    const seen = new Set();

    // Naprzemienne pobieranie z każdej bazy (round-robin), żeby żadna baza nie przykryła pozostałych
    const maxLen = Math.max(0, ...lists.map((l) => l.length));
    for (let i = 0; i < maxLen && merged.length < maxTotal; i++) {
        for (const list of lists) {
            if (i >= list.length) continue;
            const item = list[i];
            const dedupKey = [
                normalizeCompact(item.manufacturer),
                normalizeCompact(item.material),
                normalizeCompact(item.version),
                normalizeCompact(item.color_name),
                item.source // zachowaj pozycję z innej bazy, jeśli ma inne źródło/parametry
            ].join('|');

            if (seen.has(dedupKey)) continue;
            seen.add(dedupKey);
            merged.push(item);
            if (merged.length >= maxTotal) break;
        }
    }

    return merged;
}

export async function onRequestGet({ request }) {
    try {
        const url = new URL(request.url);
        const rawQuery = (url.searchParams.get('q') || '').trim();
        const normalizedQuery = normalizeText(rawQuery);

        if (normalizedQuery.length < 2) {
            return jsonResponse([]);
        }

        const terms = normalizedQuery.split(/\s+/).filter(Boolean);

        // Równoległe zapytanie do 3 niezależnych otwartych baz
        const [spoolmanRes, ofdRes, fcRes] = await Promise.allSettled([
            searchSpoolmanDB(terms),
            searchOpenFilamentDB(terms),
            searchFilamentColors(rawQuery)
        ]);

        const spoolmanItems = spoolmanRes.status === 'fulfilled' ? spoolmanRes.value : [];
        const ofdItems = ofdRes.status === 'fulfilled' ? ofdRes.value : [];
        const fcItems = fcRes.status === 'fulfilled' ? fcRes.value : [];

        // Jeśli wszystkie 3 źródła zawiodły z błędem, zwróć 502
        if (
            spoolmanRes.status === 'rejected' &&
            ofdRes.status === 'rejected' &&
            fcRes.status === 'rejected'
        ) {
            throw new Error('Nie udało się połączyć z żadną bazą filamentów.');
        }

        const merged = mergeCatalogResults([ofdItems, spoolmanItems, fcItems], 30);
        return jsonResponse(merged);
    } catch (err) {
        return jsonResponse({ error: err.message || 'Nie udało się przeszukać baz filamentów' }, 502);
    }
}
