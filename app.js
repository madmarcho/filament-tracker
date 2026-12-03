// ==============================================================================
// 3D FILAMENT TRACKER - APLIKACJA GŁÓWNA (CLOUDFLARE PAGES + D1)
// ==============================================================================

// Stan aplikacji
const state = {
    isOnline: false,
    filaments: [],
    amsSlots: [],
    amsPullConfigured: false,
    amsPanelCollapsed: localStorage.getItem('filament_ams_collapsed') === '1',
    viewMode: 'table', // domyślny widok listy (tabela)
    filters: {
        search: '',
        materials: [],     // wielokrotny wybór materiałów
        manufacturers: [], // wielokrotny wybór producentów
        colors: [],        // wielokrotny wybór kolorów
        locations: [],     // wielokrotny wybór lokalizacji
        statuses: [],      // wielokrotny wybór statusów
        sortBy: 'newest'
    }
};

// Przykładowe dane demonstracyjne (gdy aplikacja działa lokalnie / offline)
const DEMO_DATA = [
    {
        id: 'demo-1',
        created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
        manufacturer: 'Devil Design',
        material: 'PETG',
        version: 'Standard',
        color_name: 'Transparent Red',
        color_hex: '#dc2626',
        location: 'Pudełko próżniowe 1',
        weight_total: 1000,
        weight_current: 820,
        weight_spool: 230,
        temp_nozzle: '230-240',
        temp_bed: '75-80',
        status: 'W użyciu',
        notes: 'Wymaga suszenia przed użyciem, zero stringingu przy 235°C.'
    },
    {
        id: 'demo-2',
        created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
        manufacturer: 'Fiberlogy',
        material: 'PLA',
        version: 'Matte',
        color_name: 'Graphite (Grafit)',
        color_hex: '#374151',
        location: 'Półka A',
        weight_total: 1000,
        weight_current: 310,
        weight_spool: 220,
        temp_nozzle: '210-225',
        temp_bed: '50-60',
        status: 'Końcówka',
        notes: 'Matowe wykończenie doskonale maskuje linie warstw.'
    },
    {
        id: 'demo-3',
        created_at: new Date().toISOString(),
        manufacturer: 'Sunlu',
        material: 'PLA',
        version: 'High Speed',
        color_name: 'Biały (White)',
        color_hex: '#f8fafc',
        location: 'Półka A',
        weight_total: 1000,
        weight_current: 1000,
        weight_spool: 215,
        temp_nozzle: '215-225',
        temp_bed: '55',
        status: 'Nowa',
        notes: 'Nowa zafoliowana szpula pod szybkie druki CoreXY.'
    },
    {
        id: 'demo-4',
        created_at: new Date(Date.now() - 86400000 * 10).toISOString(),
        manufacturer: 'Rosa3D',
        material: 'TPU 95A',
        version: 'Flexible',
        color_name: 'Fluo Yellow',
        color_hex: '#eab308',
        location: 'Pudełko próżniowe 2',
        weight_total: 500,
        weight_current: 410,
        weight_spool: 200,
        temp_nozzle: '220-230',
        temp_bed: '40',
        status: 'W użyciu',
        notes: 'Drukować wolno (max 30 mm/s), wyłączyć retrakcję.'
    }
];

// Inicjalizacja po załadowaniu DOM
document.addEventListener('DOMContentLoaded', async () => {
    initIcons();
    initSettings();
    initEventListeners();
    setViewMode(state.viewMode);
    await connectAndLoad();
});

function initIcons() {
    if (window.lucide) {
        window.lucide.createIcons();
    }
}

// ------------------------------------------------------------------------------
// Połączenie z Cloudflare D1 (Pages Functions /api/filaments)
// ------------------------------------------------------------------------------
async function connectAndLoad() {
    const connectionBadge = document.getElementById('connectionBadge');
    const unconfiguredBanner = document.getElementById('unconfiguredBanner');
    const cfStatusBadge = document.getElementById('cfStatusBadge');

    try {
        const response = await fetch('/api/filaments', {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error || `Błąd serwera (${response.status})`);
        }

        const data = await response.json();

        state.isOnline = true;
        state.filaments = Array.isArray(data) ? data : [];

        if (connectionBadge) {
            connectionBadge.className = 'text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
            connectionBadge.innerHTML = '<span class="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1 animate-pulse"></span>Cloudflare D1';
        }
        if (cfStatusBadge) {
            cfStatusBadge.className = 'text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30';
            cfStatusBadge.textContent = 'Połączono z Cloudflare D1';
        }
        if (unconfiguredBanner) {
            unconfiguredBanner.classList.add('hidden');
        }

        // Pobierz bieżący stan slotów AMS z D1
        await loadAmsLiveSlots();
    } catch (err) {
        console.warn('Tryb lokalny / brak endpointu Cloudflare API:', err.message);
        state.isOnline = false;

        if (connectionBadge) {
            connectionBadge.className = 'text-xs px-2 py-0.5 rounded-full font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20';
            connectionBadge.innerHTML = 'Tryb Offline / Demo';
        }
        if (cfStatusBadge) {
            cfStatusBadge.className = 'text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30';
            cfStatusBadge.textContent = 'Tryb lokalny / Offline';
        }
        if (unconfiguredBanner) {
            unconfiguredBanner.classList.remove('hidden');
        }

        // Awaryjnie załaduj dane lokalne
        const local = localStorage.getItem('filament_demo_items');
        state.filaments = local ? JSON.parse(local) : [...DEMO_DATA];
    }

    render();
}

function initSettings() {
    // Cloudflare D1 łączy się bezpośrednio w Pages Functions bez kluczy w przeglądarce
}

// ------------------------------------------------------------------------------
// Obsługa zdarzeń
// ------------------------------------------------------------------------------
function initEventListeners() {
    // Przełączanie widoków
    document.getElementById('viewGridBtn').addEventListener('click', () => setViewMode('grid'));
    document.getElementById('viewTableBtn').addEventListener('click', () => setViewMode('table'));

    // Wyszukiwanie
    document.getElementById('searchInput').addEventListener('input', (e) => {
        state.filters.search = e.target.value.toLowerCase();
        updateFilterDropdowns();
        renderFiltered();
    });

    // Zamknięcie menu filtrów po kliknięciu poza nimi
    window.addEventListener('click', (e) => {
        if (!e.target.closest('.filter-dropdown-container')) {
            ['materials', 'manufacturers', 'colors', 'locations', 'statuses'].forEach(t => {
                document.getElementById(`menu_${t}`)?.classList.add('hidden');
            });
        }
    });

    document.getElementById('sortBy').addEventListener('change', (e) => {
        state.filters.sortBy = e.target.value;
        renderFiltered();
    });

    // Otwieranie modali
    document.getElementById('btnOpenAddModal').addEventListener('click', () => openFilamentModal());
    document.getElementById('btnOpenSettings').addEventListener('click', () => openModal('settingsModal'));
    document.getElementById('btnOpenBackupModal')?.addEventListener('click', () => {
        const countBadge = document.getElementById('backupExportCountBadge');
        if (countBadge) {
            const count = state.filaments.length;
            countBadge.textContent = `${count} ${count === 1 ? 'szpula' : (count >= 2 && count <= 4 ? 'szpule' : 'szpul')}`;
        }
        openModal('backupModal');
    });

    // Formularz filamentu
    document.getElementById('filamentForm').addEventListener('submit', handleSaveFilament);

    // Formularz / Odświeżanie Cloudflare D1
    document.getElementById('settingsForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        closeModal('settingsModal');
        await connectAndLoad();
    });

    // Test / ponowne sprawdzenie połączenia z Cloudflare D1
    document.getElementById('btnTestConnection')?.addEventListener('click', async () => {
        const resultDiv = document.getElementById('testConnectionResult');
        if (resultDiv) {
            resultDiv.className = 'text-xs p-2.5 rounded-lg bg-slate-800 text-slate-300 block';
            resultDiv.innerHTML = '<i data-lucide="loader-2" class="w-3.5 h-3.5 inline animate-spin mr-1"></i> Sprawdzanie endpointu /api/filaments...';
            initIcons();
        }

        await connectAndLoad();

        if (resultDiv) {
            if (state.isOnline) {
                resultDiv.className = 'text-xs p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 block';
                resultDiv.innerHTML = '✓ Sukces! Baza Cloudflare D1 jest połączona i odpowiada prawidłowo.';
            } else {
                resultDiv.className = 'text-xs p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 block';
                resultDiv.innerHTML = 'Brak odpowiedzi z API Cloudflare (/api/filaments). Upewnij się, że projekt został wdrożony na Cloudflare Pages i baza D1 została powiązana pod nazwą "DB".';
            }
            initIcons();
        }
    });

    // Kalkulator wagi brutto -> netto
    document.getElementById('btnCalculateNet').addEventListener('click', () => {
        const gross = parseFloat(document.getElementById('calcGrossInput').value);
        const spool = parseFloat(document.getElementById('formWeightSpool').value) || 220;
        
        if (!isNaN(gross)) {
            const net = Math.max(0, Math.round(gross - spool));
            document.getElementById('formWeightCurrent').value = net;
        }
    });

    // Wyszukiwarka katalogu w modalu
    initCatalogSearch();

    // Synchronizacja pól koloru (próbnik HEX <-> pola R, G, B + wklejanie "R, G, B")
    initColorRgbInputs();

    // Automatyczna zmiana lokalizacji przy wyborze / usunięciu slotu AMS w formularzu
    document.getElementById('formAmsSlot')?.addEventListener('change', (e) => {
        const locationInput = document.getElementById('formLocation');
        if (!locationInput) return;
        const selectedSlot = e.target.value;
        if (selectedSlot) {
            locationInput.value = 'AMS';
        } else if (!locationInput.value.trim() || locationInput.value.trim().toUpperCase() === 'AMS') {
            locationInput.value = 'Nieprzypisana';
        }
    });
}

function setViewMode(mode) {
    state.viewMode = mode;
    const gridBtn = document.getElementById('viewGridBtn');
    const tableBtn = document.getElementById('viewTableBtn');
    const gridContainer = document.getElementById('gridContainer');
    const tableContainer = document.getElementById('tableContainer');

    if (mode === 'grid') {
        gridBtn.className = 'p-1.5 rounded-lg bg-slate-800 text-cyan-400 transition-colors';
        tableBtn.className = 'p-1.5 rounded-lg text-slate-500 hover:text-slate-200 transition-colors';
        gridContainer.classList.remove('hidden');
        tableContainer.classList.add('hidden');
    } else {
        tableBtn.className = 'p-1.5 rounded-lg bg-slate-800 text-cyan-400 transition-colors';
        gridBtn.className = 'p-1.5 rounded-lg text-slate-500 hover:text-slate-200 transition-colors';
        gridContainer.classList.add('hidden');
        tableContainer.classList.remove('hidden');
    }
}

// ------------------------------------------------------------------------------
// Filtrowanie i renderowanie
// ------------------------------------------------------------------------------
function getFilteredFilaments() {
    let list = [...state.filaments];

    // Tekstowe wyszukiwanie
    if (state.filters.search) {
        const q = state.filters.search;
        list = list.filter(item => 
            (item.manufacturer || '').toLowerCase().includes(q) ||
            (item.material || '').toLowerCase().includes(q) ||
            (item.version || '').toLowerCase().includes(q) ||
            (item.color_name || '').toLowerCase().includes(q) ||
            (item.location || '').toLowerCase().includes(q) ||
            (item.ams_slot || '').toLowerCase().includes(q) ||
            formatAmsSlotLabel(item.ams_slot).toLowerCase().includes(q) ||
            (item.notes || '').toLowerCase().includes(q)
        );
    }

    // Filtry wielokrotnego wyboru (Material, Producent, Kolor, Lokalizacja)
    if (state.filters.materials.length > 0) {
        list = list.filter(item => state.filters.materials.includes((item.material || '').trim()));
    }
    if (state.filters.manufacturers.length > 0) {
        list = list.filter(item => state.filters.manufacturers.includes((item.manufacturer || '').trim()));
    }
    if (state.filters.colors.length > 0) {
        list = list.filter(item => state.filters.colors.includes((item.color_name || '').trim()));
    }
    if (state.filters.locations.length > 0) {
        list = list.filter(item => state.filters.locations.includes((item.location || '').trim()));
    }
    if (state.filters.statuses.length > 0) {
        list = list.filter(item => state.filters.statuses.includes((item.status || 'W użyciu').trim()));
    }

    // Sortowanie
    switch (state.filters.sortBy) {
        case 'newest':
            list.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
            break;
        case 'material_asc':
            list.sort((a, b) => (a.material || '').localeCompare(b.material || '', 'pl', { sensitivity: 'base' }));
            break;
        case 'color_asc':
            list.sort((a, b) => (a.color_name || '').localeCompare(b.color_name || '', 'pl', { sensitivity: 'base' }));
            break;
        case 'producer_asc':
        case 'name_asc':
            list.sort((a, b) => (a.manufacturer || '').localeCompare(b.manufacturer || '', 'pl', { sensitivity: 'base' }));
            break;
        case 'weight_asc':
            list.sort((a, b) => (a.weight_current || 0) - (b.weight_current || 0));
            break;
        case 'weight_desc':
            list.sort((a, b) => (b.weight_current || 0) - (a.weight_current || 0));
            break;
    }

    return list;
}

// ------------------------------------------------------------------------------
// Obsługa filtrów wielokrotnego wyboru (Multi-Select)
// ------------------------------------------------------------------------------
function toggleFilterMenu(type) {
    const targetMenu = document.getElementById(`menu_${type}`);
    if (!targetMenu) return;
    const isCurrentlyOpen = !targetMenu.classList.contains('hidden');

    ['materials', 'manufacturers', 'colors', 'locations', 'statuses'].forEach(t => {
        document.getElementById(`menu_${t}`)?.classList.add('hidden');
    });

    if (!isCurrentlyOpen) {
        targetMenu.classList.remove('hidden');
    }
    initIcons();
}

function toggleFilterValue(type, value) {
    const list = state.filters[type];
    const index = list.indexOf(value);
    if (index === -1) {
        list.push(value);
    } else {
        list.splice(index, 1);
    }
    updateFilterDropdowns();
    renderFiltered();
}

function clearFilterCategory(type) {
    state.filters[type] = [];
    updateFilterDropdowns();
    renderFiltered();
}

function selectAllFilterCategory(type) {
    if (type === 'colors') {
        const colorNames = [...new Set(state.filaments.map(f => (f.color_name || '').trim()).filter(Boolean))];
        state.filters.colors = colorNames;
    } else if (type === 'statuses') {
        const statuses = ['W użyciu', 'Nowa', 'Końcówka', 'Pusta'];
        state.filters.statuses = statuses;
    } else {
        const propMap = {
            materials: 'material',
            manufacturers: 'manufacturer',
            locations: 'location'
        };
        const prop = propMap[type];
        if (prop) {
            state.filters[type] = [...new Set(state.filaments.map(f => (f[prop] || '').trim()).filter(Boolean))];
        }
    }
    updateFilterDropdowns();
    renderFiltered();
}

function resetAllFilters() {
    state.filters.search = '';
    state.filters.materials = [];
    state.filters.manufacturers = [];
    state.filters.colors = [];
    state.filters.locations = [];
    state.filters.statuses = [];
    const searchInput = document.getElementById('searchInput');
    if (searchInput) searchInput.value = '';
    updateFilterDropdowns();
    renderFiltered();
}

// Udostępnij funkcje w zasięgu window dla zdarzeń inline w HTML
window.toggleFilterMenu = toggleFilterMenu;
window.toggleFilterValue = toggleFilterValue;
window.clearFilterCategory = clearFilterCategory;
window.selectAllFilterCategory = selectAllFilterCategory;
window.resetAllFilters = resetAllFilters;

function updateFilterDropdowns() {
    // 1. Materiały
    const materials = [...new Set(state.filaments.map(f => (f.material || '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'pl', { sensitivity: 'base' }));

    // 2. Producenci
    const manufacturers = [...new Set(state.filaments.map(f => (f.manufacturer || '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'pl', { sensitivity: 'base' }));

    // 3. Kolory (nazwa + kolor HEX dla próbki wizualnej)
    const colorMap = new Map();
    state.filaments.forEach(f => {
        const name = (f.color_name || '').trim();
        if (name && !colorMap.has(name)) {
            colorMap.set(name, f.color_hex || '#3b82f6');
        }
    });
    const colors = Array.from(colorMap.entries())
        .map(([name, hex]) => ({ name, hex }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pl', { sensitivity: 'base' }));

    // 4. Lokalizacje
    const locations = [...new Set(state.filaments.map(f => (f.location || '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'pl', { sensitivity: 'base' }));

    // 5. Statusy
    const allKnownStatuses = ['W użyciu', 'Nowa', 'Końcówka', 'Pusta'];
    const existingStatuses = [...new Set(state.filaments.map(f => (f.status || 'W użyciu').trim()).filter(Boolean))];
    const statuses = allKnownStatuses.filter(s => existingStatuses.includes(s))
        .concat(existingStatuses.filter(s => !allKnownStatuses.includes(s)));
    if (statuses.length === 0) statuses.push(...allKnownStatuses);

    renderFilterMenu('materials', materials, 'Materiał');
    renderFilterMenu('manufacturers', manufacturers, 'Producent');
    renderFilterMenu('colors', colors, 'Kolor', true);
    renderFilterMenu('locations', locations, 'Lokalizacja');
    renderFilterMenu('statuses', statuses, 'Status', false, true);
    initIcons();

    // Aktualizacja przycisku "Wyczyść filtry"
    const totalActiveFilters = state.filters.materials.length +
                               state.filters.manufacturers.length +
                               state.filters.colors.length +
                               state.filters.locations.length +
                               state.filters.statuses.length +
                               (state.filters.search ? 1 : 0);

    const btnReset = document.getElementById('btnResetFilters');
    if (btnReset) {
        if (totalActiveFilters > 0) {
            btnReset.classList.remove('hidden');
        } else {
            btnReset.classList.add('hidden');
        }
    }
}

function renderFilterMenu(type, items, title, isColor = false, isStatus = false) {
    const menu = document.getElementById(`menu_${type}`);
    const label = document.getElementById(`label_${type}`);
    const btn = document.getElementById(`btnFilter_${type}`);
    if (!menu || !label || !btn) return;

    const selected = state.filters[type];

    // Zaktualizuj etykietę i wygląd przycisku
    if (selected.length === 0) {
        label.innerHTML = `${title} (wszystkie)`;
        btn.className = 'filter-dropdown-btn bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-300 hover:border-slate-700 flex items-center gap-2 transition-all';
    } else if (items.length > 0 && selected.length === items.length) {
        label.innerHTML = `<span class="text-cyan-400 font-semibold">${title}:</span> <span class="text-slate-100 font-medium">Wszystkie (${selected.length})</span>`;
        btn.className = 'filter-dropdown-btn bg-cyan-950/40 border border-cyan-500/50 rounded-xl px-3 py-1.5 text-xs text-cyan-300 flex items-center gap-2 transition-all shadow-sm shadow-cyan-500/10';
    } else if (selected.length === 1) {
        label.innerHTML = `<span class="text-cyan-400 font-semibold">${title}:</span> <span class="text-slate-100 font-medium">${escapeHtml(selected[0])}</span>`;
        btn.className = 'filter-dropdown-btn bg-cyan-950/40 border border-cyan-500/50 rounded-xl px-3 py-1.5 text-xs text-cyan-300 flex items-center gap-2 transition-all shadow-sm shadow-cyan-500/10';
    } else {
        label.innerHTML = `<span class="text-cyan-400 font-semibold">${title}</span> <span class="px-1.5 py-0.2 rounded-full bg-cyan-500 text-slate-950 text-[10px] font-bold">${selected.length}</span>`;
        btn.className = 'filter-dropdown-btn bg-cyan-950/40 border border-cyan-500/50 rounded-xl px-3 py-1.5 text-xs text-cyan-300 flex items-center gap-2 transition-all shadow-sm shadow-cyan-500/10';
    }

    if (items.length === 0) {
        menu.innerHTML = `<div class="p-3 text-xs text-slate-500 text-center">Brak pozycji</div>`;
        return;
    }

    let html = `
    <div class="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-800 px-1 text-[11px]">
        <div class="flex items-center gap-1.5">
            <button type="button" onclick="selectAllFilterCategory('${type}')" class="text-cyan-400 hover:text-cyan-300 hover:underline font-semibold flex items-center gap-1 transition-colors">
                <i data-lucide="check-check" class="w-3 h-3"></i>
                Wszystkie
            </button>
            <span class="text-slate-700">|</span>
            <button type="button" onclick="clearFilterCategory('${type}')" class="text-slate-400 hover:text-slate-200 hover:underline flex items-center gap-1 transition-colors">
                <i data-lucide="square" class="w-3 h-3"></i>
                Żadne
            </button>
        </div>
        <span class="text-[10px] text-slate-500 font-mono">${selected.length}/${items.length}</span>
    </div>
    `;

    html += items.map(item => {
        const val = isColor ? item.name : item;
        const isChecked = selected.includes(val);
        const swatch = isColor 
            ? `<span class="w-3.5 h-3.5 rounded-full color-swatch-ring flex-shrink-0" style="background-color: ${escapeHtml(item.hex || '#3b82f6')}"></span>` 
            : '';
        const badge = isStatus
            ? `<span class="text-[10px] font-medium px-2 py-0.5 rounded-full ${getStatusBadgeClass(val)}">${escapeHtml(val)}</span>`
            : `<span class="truncate">${escapeHtml(val)}</span>`;
        
        return `
        <label class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-800 text-xs text-slate-200 cursor-pointer select-none transition-colors">
            <input type="checkbox" ${isChecked ? 'checked' : ''} onchange="toggleFilterValue('${type}', '${escapeHtml(val)}')" 
                class="rounded border-slate-700 bg-slate-950 text-cyan-500 focus:ring-0 w-3.5 h-3.5 flex-shrink-0 accent-cyan-500 cursor-pointer">
            ${swatch}
            ${badge}
        </label>
        `;
    }).join('');

    menu.innerHTML = html;
}

// Dynamiczne podpowiedzi (datalist) z dotychczas wprowadzonych wartości (za wyjątkiem koloru)
function updateFormDatalists() {
    const getUniqueValues = (key) => {
        return [...new Set(
            state.filaments
                .map(f => (f[key] || '').trim())
                .filter(val => val.length > 0)
        )].sort((a, b) => a.localeCompare(b, 'pl', { sensitivity: 'base' }));
    };

    const manufacturers = getUniqueValues('manufacturer');
    const materials = getUniqueValues('material');
    const versions = getUniqueValues('version');
    const locations = getUniqueValues('location');
    const tempNozzles = getUniqueValues('temp_nozzle');
    const tempBeds = getUniqueValues('temp_bed');

    const fillDatalist = (elementId, values) => {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.innerHTML = values.map(val => `<option value="${escapeHtml(val)}"></option>`).join('');
    };

    fillDatalist('manufacturersList', manufacturers);
    fillDatalist('materialsList', materials);
    fillDatalist('versionsList', versions);
    fillDatalist('locationsList', locations);
    fillDatalist('tempNozzleList', tempNozzles);
    fillDatalist('tempBedList', tempBeds);
}

function updateStats() {
    const totalSpools = state.filaments.length;
    const totalWeightGrams = state.filaments.reduce((acc, f) => acc + (parseInt(f.weight_current) || 0), 0);
    const activeSpools = state.filaments.filter(f => f.status === 'W użyciu' || f.status === 'Nowa').length;

    document.getElementById('statTotalSpools').innerText = totalSpools;
    document.getElementById('statTotalWeight').innerText = `${(totalWeightGrams / 1000).toFixed(2)} kg`;
    document.getElementById('statActiveSpools').innerText = activeSpools;
}

function render() {
    document.getElementById('loadingState').classList.add('hidden');
    updateFilterDropdowns();
    updateFormDatalists();
    updateStats();
    renderAmsPanel();
    renderFiltered();
}

function renderFiltered() {
    const filtered = getFilteredFilaments();
    const emptyState = document.getElementById('emptyState');
    const gridContainer = document.getElementById('gridContainer');
    const tableContainer = document.getElementById('tableContainer');
    const tableBody = document.getElementById('tableBody');

    if (filtered.length === 0) {
        emptyState.classList.remove('hidden');
        gridContainer.innerHTML = '';
        tableBody.innerHTML = '';
        return;
    }

    emptyState.classList.add('hidden');

    // 1. Render kart (Grid)
    gridContainer.innerHTML = filtered.map(item => createCardHtml(item)).join('');

    // 2. Render tabeli
    tableBody.innerHTML = filtered.map(item => createTableRowHtml(item)).join('');

    initIcons();
}

function createCardHtml(f) {
    const total = f.weight_total || 1000;
    const current = f.weight_current !== undefined ? f.weight_current : total;
    const percentage = Math.min(100, Math.max(0, Math.round((current / total) * 100)));

    let progressColor = 'bg-cyan-500';
    if (percentage < 20) progressColor = 'bg-red-500';
    else if (percentage < 40) progressColor = 'bg-amber-500';

    const versionBadge = f.version ? `<span class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-medium border border-slate-700/80 truncate max-w-[80px]" title="${escapeHtml(f.version)}">${escapeHtml(f.version)}</span>` : '';
    const amsLabel = formatAmsSlotLabel(f.ams_slot);
    const amsRow = amsLabel ? `
                <div class="flex items-center justify-between text-slate-300 gap-1">
                    <span class="text-slate-500">Slot AMS:</span>
                    <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 text-[10px] font-semibold">
                        ${escapeHtml(amsLabel)}
                    </span>
                </div>` : '';

    return `
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-3.5 hover:border-slate-700 transition-all flex flex-col justify-between group shadow-sm hover:shadow-cyan-500/5">
        <div>
            <!-- Nagłówek karty -->
            <div class="flex items-start justify-between gap-1.5 mb-2.5">
                <div class="flex items-center gap-2 min-w-0">
                    <!-- Próbnik koloru -->
                    <div class="w-6 h-6 rounded-full color-swatch-ring flex-shrink-0" style="background-color: ${escapeHtml(f.color_hex || '#3b82f6')};"></div>
                    <div class="min-w-0">
                        <div class="text-[10px] uppercase tracking-wider font-semibold text-slate-400 truncate" title="${escapeHtml(f.manufacturer || 'Nieznany')}">
                            ${escapeHtml(f.manufacturer || 'Nieznany')}
                        </div>
                        <h3 class="text-sm font-bold text-slate-100 flex items-center gap-1 truncate" title="${escapeHtml(f.material || 'Filament')}">
                            <span class="truncate">${escapeHtml(f.material || 'Filament')}</span>
                            ${versionBadge}
                        </h3>
                    </div>
                </div>

                <!-- Status badge -->
                <span class="text-[9px] font-medium px-1.5 py-0.5 rounded-full whitespace-nowrap flex-shrink-0 ${getStatusBadgeClass(f.status)}">
                    ${escapeHtml(f.status || 'W użyciu')}
                </span>
            </div>

            <!-- Dane filamentu: Kolor & Lokalizacja -->
            <div class="space-y-1 my-2 text-[11px]">
                <div class="flex items-center justify-between text-slate-300 gap-1">
                    <span class="text-slate-500">Kolor:</span>
                    <strong class="text-slate-200 truncate max-w-[120px]" title="${escapeHtml(f.color_name || 'Brak')}">${escapeHtml(f.color_name || 'Brak')}</strong>
                </div>
                <div class="flex items-center justify-between text-slate-300 gap-1">
                    <span class="text-slate-500">Lokalizacja:</span>
                    <span class="inline-flex items-center gap-1 ${f.location === 'Nieprzypisana' ? 'text-amber-400' : 'text-cyan-400'} font-medium truncate max-w-[120px]" title="${escapeHtml(f.location || 'Nieokreślona')}">
                        <i data-lucide="${f.location === 'Nieprzypisana' ? 'help-circle' : 'map-pin'}" class="w-3 h-3 flex-shrink-0"></i>
                        <span class="truncate">${escapeHtml(f.location || 'Nieokreślona')}</span>
                    </span>
                </div>
                ${amsRow}
                ${f.temp_nozzle || f.temp_bed ? `
                <div class="flex items-center justify-between text-slate-400 pt-0.5 text-[10px]">
                    <span class="text-slate-500">Temp:</span>
                    <span class="truncate">${escapeHtml(f.temp_nozzle || '-')}° / ${escapeHtml(f.temp_bed || '-')}°C</span>
                </div>
                ` : ''}
            </div>

            <!-- Pasek postępu wagi -->
            <div class="mt-2.5 pt-2 border-t border-slate-800/80">
                <div class="flex justify-between items-center text-[10px] mb-1">
                    <span class="text-slate-400">Pozostało:</span>
                    <span class="font-bold text-slate-200">
                        <span class="${percentage < 20 ? 'text-red-400 font-extrabold' : 'text-cyan-400'}">${current}g</span>
                        <span class="text-slate-500 font-normal">/ ${total}g</span>
                    </span>
                </div>
                <div class="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden border border-slate-800">
                    <div class="${progressColor} h-1.5 rounded-full transition-all" style="width: ${percentage}%"></div>
                </div>
            </div>

            ${f.notes ? `
            <p class="mt-2 text-[10px] text-slate-400 bg-slate-950/60 p-1.5 rounded-lg border border-slate-800/50 line-clamp-2" title="${escapeHtml(f.notes)}">
                ${escapeHtml(f.notes)}
            </p>
            ` : ''}
        </div>

        <!-- Stopka karty z akcjami -->
        <div class="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between gap-1">
            <button onclick="quickUpdateWeight('${f.id}')" title="Szybka waga" class="text-[11px] text-slate-400 hover:text-cyan-400 flex items-center gap-1 transition-colors p-1">
                <i data-lucide="scale" class="w-3.5 h-3.5"></i>
                <span class="hidden sm:inline">Waga</span>
            </button>

            <div class="flex items-center gap-0.5">
                <button onclick="duplicateFilament('${f.id}')" title="Duplikuj szpulę" class="p-1 rounded text-slate-400 hover:text-cyan-400 hover:bg-slate-800 transition-colors">
                    <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                </button>
                <button onclick="openFilamentModal('${f.id}')" title="Edytuj szpulę" class="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors">
                    <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                </button>
                <button onclick="deleteFilament('${f.id}')" title="Usuń szpulę" class="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-colors">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
            </div>
        </div>
    </div>
    `;
}

function createTableRowHtml(f) {
    const total = f.weight_total || 1000;
    const current = f.weight_current !== undefined ? f.weight_current : total;
    const percentage = Math.round((current / total) * 100);
    const amsLabel = formatAmsSlotLabel(f.ams_slot);

    return `
    <tr class="hover:bg-slate-800/40 transition-colors">
        <td class="p-4 whitespace-nowrap">
            <div class="flex items-center gap-2">
                <div class="w-5 h-5 rounded-full color-swatch-ring flex-shrink-0" style="background-color: ${escapeHtml(f.color_hex || '#3b82f6')};"></div>
                <span class="text-xs font-medium text-slate-200">${escapeHtml(f.color_name)}</span>
            </div>
        </td>
        <td class="p-4 whitespace-nowrap font-medium text-slate-300">
            ${escapeHtml(f.manufacturer)}
        </td>
        <td class="p-4 whitespace-nowrap">
            <span class="font-bold text-slate-100">${escapeHtml(f.material)}</span>
            ${f.version ? `<span class="ml-1.5 text-xs text-slate-400">(${escapeHtml(f.version)})</span>` : ''}
        </td>
        <td class="p-4 whitespace-nowrap ${f.location === 'Nieprzypisana' ? 'text-amber-400' : 'text-cyan-400'}">
            <div class="flex items-center gap-1.5">
                <span class="inline-flex items-center gap-1 text-xs ${f.location === 'Nieprzypisana' ? 'px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 font-medium' : ''}">
                    <i data-lucide="${f.location === 'Nieprzypisana' ? 'help-circle' : 'map-pin'}" class="w-3 h-3"></i>
                    ${escapeHtml(f.location)}
                </span>
                ${amsLabel ? `<span class="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 text-[10px] font-semibold">${escapeHtml(amsLabel)}</span>` : ''}
            </div>
        </td>
        <td class="p-4 whitespace-nowrap">
            <span class="text-xs font-semibold ${percentage < 20 ? 'text-red-400' : 'text-slate-200'}">
                ${current}g
            </span>
            <span class="text-[11px] text-slate-500">/ ${total}g (${percentage}%)</span>
        </td>
        <td class="p-4 whitespace-nowrap">
            <span class="text-[11px] font-medium px-2 py-0.5 rounded-full ${getStatusBadgeClass(f.status)}">
                ${escapeHtml(f.status || 'W użyciu')}
            </span>
        </td>
        <td class="p-4 whitespace-nowrap text-right space-x-1">
            <button onclick="quickUpdateWeight('${f.id}')" class="p-1 rounded text-slate-400 hover:text-cyan-400" title="Zmień wagę">
                <i data-lucide="scale" class="w-4 h-4"></i>
            </button>
            <button onclick="duplicateFilament('${f.id}')" class="p-1 rounded text-slate-400 hover:text-cyan-400" title="Duplikuj">
                <i data-lucide="copy" class="w-4 h-4"></i>
            </button>
            <button onclick="openFilamentModal('${f.id}')" class="p-1 rounded text-slate-400 hover:text-slate-200" title="Edytuj">
                <i data-lucide="edit-3" class="w-4 h-4"></i>
            </button>
            <button onclick="deleteFilament('${f.id}')" class="p-1 rounded text-slate-400 hover:text-red-400" title="Usuń">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
        </td>
    </tr>
    `;
}

function getStatusBadgeClass(status) {
    switch (status) {
        case 'Nowa':
            return 'bg-blue-500/10 text-blue-400 border border-blue-500/20';
        case 'Końcówka':
            return 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
        case 'Pusta':
            return 'bg-slate-700/50 text-slate-400 border border-slate-700';
        default:
            return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
    }
}

// ------------------------------------------------------------------------------
// Operacje CRUD (Dodawanie, Edycja, Duplikowanie, Usuwanie)
// ------------------------------------------------------------------------------
function openFilamentModal(id = null, isDuplicate = false) {
    updateFormDatalists();
    const isEdit = Boolean(id) && !isDuplicate;

    let modalTitle = '<i data-lucide="plus-circle" class="w-5 h-5 text-cyan-400"></i> Dodaj nową szpulę';
    if (isEdit) {
        modalTitle = '<i data-lucide="edit-3" class="w-5 h-5 text-cyan-400"></i> Edytuj szpulę';
    } else if (isDuplicate) {
        modalTitle = '<i data-lucide="copy" class="w-5 h-5 text-cyan-400"></i> Duplikuj szpulę';
    }
    document.getElementById('modalTitle').innerHTML = modalTitle;

    const form = document.getElementById('filamentForm');
    form.reset();
    document.getElementById('calcGrossInput').value = '';
    const catalogInput = document.getElementById('catalogSearchInput');
    const catalogResults = document.getElementById('catalogSearchResults');
    if (catalogInput) catalogInput.value = '';
    if (catalogResults) {
        catalogResults.innerHTML = '';
        catalogResults.classList.add('hidden');
    }

    if (id) {
        const item = state.filaments.find(f => f.id === id);
        if (!item) return;

        // Jeśli to duplikat, filamentId pozostaje pusty, co wymusza INSERT nowego rekordu
        document.getElementById('filamentId').value = isDuplicate ? '' : item.id;
        document.getElementById('formManufacturer').value = item.manufacturer || '';
        document.getElementById('formMaterial').value = item.material || '';
        document.getElementById('formVersion').value = item.version || '';
        document.getElementById('formColorName').value = item.color_name || '';
        syncColorInputsFromHex(item.color_hex || '#3b82f6');
        document.getElementById('formLocation').value = item.location || '';
        const amsSelect = document.getElementById('formAmsSlot');
        if (amsSelect) amsSelect.value = isDuplicate ? '' : (item.ams_slot || '');
        document.getElementById('formWeightTotal').value = item.weight_total || 1000;
        document.getElementById('formWeightCurrent').value = isDuplicate ? (item.weight_total || 1000) : (item.weight_current !== undefined ? item.weight_current : 1000);
        document.getElementById('formWeightSpool').value = item.weight_spool || 220;
        document.getElementById('formTempNozzle').value = item.temp_nozzle || '';
        document.getElementById('formTempBed').value = item.temp_bed || '';
        document.getElementById('formStatus').value = isDuplicate ? 'Nowa' : (item.status || 'W użyciu');
        document.getElementById('formNotes').value = item.notes || '';
    } else {
        document.getElementById('filamentId').value = '';
        syncColorInputsFromHex('#3b82f6');
        const amsSelect = document.getElementById('formAmsSlot');
        if (amsSelect) amsSelect.value = '';
        document.getElementById('formWeightTotal').value = 1000;
        document.getElementById('formWeightCurrent').value = 1000;
        document.getElementById('formWeightSpool').value = 220;
        document.getElementById('formStatus').value = 'W użyciu';
    }

    initIcons();
    openModal('filamentModal');
}

function duplicateFilament(id) {
    openFilamentModal(id, true);
}

async function handleSaveFilament(e) {
    e.preventDefault();
    const id = document.getElementById('filamentId').value;
    const isEdit = Boolean(id);

    const selectedAmsSlot = document.getElementById('formAmsSlot')?.value || null;
    let resolvedLocation = document.getElementById('formLocation').value.trim();
    if (selectedAmsSlot) {
        resolvedLocation = 'AMS';
    } else if (!resolvedLocation || resolvedLocation.toUpperCase() === 'AMS') {
        resolvedLocation = 'Nieprzypisana';
    }

    const payload = {
        manufacturer: document.getElementById('formManufacturer').value.trim(),
        material: document.getElementById('formMaterial').value.trim(),
        version: document.getElementById('formVersion').value.trim() || null,
        color_name: document.getElementById('formColorName').value.trim(),
        color_hex: document.getElementById('formColorHex').value,
        location: resolvedLocation,
        ams_slot: selectedAmsSlot,
        weight_total: parseInt(document.getElementById('formWeightTotal').value) || 1000,
        weight_current: parseInt(document.getElementById('formWeightCurrent').value) || 0,
        weight_spool: parseInt(document.getElementById('formWeightSpool').value) || 220,
        temp_nozzle: document.getElementById('formTempNozzle').value.trim() || null,
        temp_bed: document.getElementById('formTempBed').value.trim() || null,
        status: document.getElementById('formStatus').value,
        notes: document.getElementById('formNotes').value.trim() || null
    };

    const saveBtn = document.getElementById('btnSaveFilament');
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i> Zapisywanie...';
    initIcons();

    try {
        if (state.isOnline) {
            if (isEdit) {
                const response = await fetch('/api/filaments/' + encodeURIComponent(id), {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                if (!response.ok) {
                    const err = await response.json().catch(() => ({}));
                    throw new Error(err.error || 'Błąd aktualizacji szpuli');
                }
            } else {
                const response = await fetch('/api/filaments', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                if (!response.ok) {
                    const err = await response.json().catch(() => ({}));
                    throw new Error(err.error || 'Błąd dodawania szpuli');
                }
            }
            await connectAndLoad();
        } else {
            // Tryb offline / demo
            if (isEdit) {
                const index = state.filaments.findIndex(f => f.id === id);
                if (index !== -1) {
                    state.filaments[index] = { ...state.filaments[index], ...payload };
                }
            } else {
                const newItem = {
                    id: 'local-' + Date.now(),
                    created_at: new Date().toISOString(),
                    ...payload
                };
                state.filaments.unshift(newItem);
            }
            localStorage.setItem('filament_demo_items', JSON.stringify(state.filaments));
            render();
        }

        closeModal('filamentModal');
        showToast(isEdit ? 'Zaktualizowano szpulę!' : 'Dodano nową szpulę do bazy!', 'success');
    } catch (err) {
        alert('Błąd podczas zapisywania: ' + (err.message || 'Nieznany błąd'));
        console.error(err);
    } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<i data-lucide="check" class="w-4 h-4"></i> Zapisz szpulę';
        initIcons();
    }
}

async function quickUpdateWeight(id) {
    const item = state.filaments.find(f => f.id === id);
    if (!item) return;

    const input = prompt(`Zmień pozostałą wagę netto dla "${item.manufacturer} ${item.material} (${item.color_name})":\n\nPodaj wagę w gramach (g):`, item.weight_current);
    if (input === null) return;

    const newWeight = parseInt(input);
    if (isNaN(newWeight) || newWeight < 0) {
        alert('Proszę podać poprawną wagę w gramach.');
        return;
    }

    let newStatus = item.status;
    if (newWeight === 0) newStatus = 'Pusta';
    else if (newWeight <= 150) newStatus = 'Końcówka';
    else if (newStatus === 'Pusta' || newStatus === 'Nowa') newStatus = 'W użyciu';

    try {
        if (state.isOnline) {
            const response = await fetch('/api/filaments/' + encodeURIComponent(id), {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ weight_current: newWeight, status: newStatus })
            });
            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(err.error || 'Błąd aktualizacji wagi');
            }
            await connectAndLoad();
        } else {
            item.weight_current = newWeight;
            item.status = newStatus;
            localStorage.setItem('filament_demo_items', JSON.stringify(state.filaments));
            render();
        }
        showToast('Zaktualizowano wagę szpuli!', 'success');
    } catch (err) {
        alert('Błąd aktualizacji: ' + err.message);
    }
}

async function deleteFilament(id) {
    const item = state.filaments.find(f => f.id === id);
    const name = item ? `${item.manufacturer} ${item.material} (${item.color_name})` : 'tę szpulę';

    if (!confirm(`Czy na pewno chcesz usunąć szpulę:\n"${name}"?`)) {
        return;
    }

    try {
        if (state.isOnline) {
            const response = await fetch('/api/filaments/' + encodeURIComponent(id), {
                method: 'DELETE'
            });
            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(err.error || 'Błąd usuwania szpuli');
            }
            await connectAndLoad();
        } else {
            state.filaments = state.filaments.filter(f => f.id !== id);
            localStorage.setItem('filament_demo_items', JSON.stringify(state.filaments));
            render();
        }
        showToast('Usunięto szpulę z bazy.', 'info');
    } catch (err) {
        alert('Błąd podczas usuwania: ' + err.message);
    }
}

// ------------------------------------------------------------------------------
// Pomocnicze funkcje modali i UI
// ------------------------------------------------------------------------------
function openModal(modalId) {
    document.getElementById(modalId).classList.remove('hidden');
    initIcons();
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.add('hidden');
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Zamknięcie modali klawiszem Escape
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeModal('filamentModal');
        closeModal('settingsModal');
        closeModal('backupModal');
    }
});

// ------------------------------------------------------------------------------
// System powiadomień Toast
// ------------------------------------------------------------------------------
function showToast(message, type = 'success', duration = 3500) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    const borderColor = type === 'success' ? 'border-emerald-500/40 text-emerald-300' :
                        type === 'error' ? 'border-red-500/40 text-red-300' :
                        'border-cyan-500/40 text-cyan-300';

    toast.className = `pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-2xl text-xs font-medium border bg-slate-900/95 backdrop-blur transition-all duration-300 transform translate-y-2 opacity-0 ${borderColor}`;

    const iconName = type === 'success' ? 'check-circle' : type === 'error' ? 'alert-triangle' : 'info';
    toast.innerHTML = `<i data-lucide="${iconName}" class="w-4 h-4 flex-shrink-0"></i><span>${escapeHtml(message)}</span>`;

    container.appendChild(toast);
    initIcons();

    requestAnimationFrame(() => {
        toast.classList.remove('translate-y-2', 'opacity-0');
    });

    setTimeout(() => {
        toast.classList.add('opacity-0', 'translate-y-2');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// ------------------------------------------------------------------------------
// Pomocnicza funkcja kontrastu kolorów dla arkuszy (YIQ / WCAG)
// ------------------------------------------------------------------------------
function getContrastColor(hexColor) {
    if (!hexColor) {
        return {
            bgRgb: '3B82F6',
            textRgb: 'FFFFFF',
            bgHex: '#3B82F6',
            textHex: '#FFFFFF',
            isDark: true
        };
    }

    let hex = String(hexColor).trim().replace(/^#/, '');
    if (hex.length === 3) {
        hex = hex.split('').map(c => c + c).join('');
    }
    if (hex.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(hex)) {
        hex = '3B82F6';
    }

    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);

    // Formuła postrzeganej jasności ludzkiego oka (YIQ)
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    // Wartość graniczna: poniżej 135 kolor uznajemy za ciemny -> czcionka biała (FFFFFF), powyżej -> czcionka ciemna (0F172A)
    const isDark = yiq < 135;

    return {
        bgRgb: hex.toUpperCase(),
        textRgb: isDark ? 'FFFFFF' : '0F172A',
        bgHex: '#' + hex.toUpperCase(),
        textHex: isDark ? '#FFFFFF' : '#0F172A',
        isDark
    };
}

// ------------------------------------------------------------------------------
// Eksport do arkuszy kalkulacyjnych (Excel, CSV, Google Sheets)
// ------------------------------------------------------------------------------
function exportToExcel() {
    if (!state.filaments || state.filaments.length === 0) {
        showToast('Brak szpul do wyeksportowania.', 'error');
        return;
    }

    if (!window.XLSX) {
        showToast('Biblioteka arkuszy Excel nie załadowała się jeszcze. Pobierz plik CSV.', 'error');
        return;
    }

    const data = state.filaments.map((f, index) => {
        const total = f.weight_total || 1000;
        const current = f.weight_current != null ? f.weight_current : total;
        const percentLeft = total > 0 ? Math.round((current / total) * 100) : 0;
        const contrast = getContrastColor(f.color_hex);

        return {
            'Lp.': index + 1,
            'Producent': f.manufacturer || '',
            'Materiał': f.material || '',
            'Wersja': f.version || '',
            'Kolor': f.color_name || '',
            'Kod HEX': contrast.bgHex,
            'Pozostało (g)': current,
            'Waga początkowa (g)': total,
            'Tara szpuli (g)': f.weight_spool || 220,
            '% Pozostało': `${percentLeft}%`,
            'Status': f.status || 'W użyciu',
            'Lokalizacja': f.location || '',
            'Temp. dyszy (°C)': f.temp_nozzle || '',
            'Temp. stołu (°C)': f.temp_bed || '',
            'Uwagi': f.notes || '',
            'Data dodania': f.created_at ? new Date(f.created_at).toLocaleString('pl-PL') : ''
        };
    });

    const worksheet = window.XLSX.utils.json_to_sheet(data);

    // 1. Stylizacja nagłówków kolumn (Wiersz 0)
    for (let c = 0; c < 16; c++) {
        const cellRef = window.XLSX.utils.encode_cell({ c, r: 0 });
        if (worksheet[cellRef]) {
            worksheet[cellRef].s = {
                fill: {
                    patternType: 'solid',
                    fgColor: { rgb: '1E293B' } // Ciemny elegancki grafit slate-800
                },
                font: {
                    name: 'Calibri',
                    sz: 11,
                    bold: true,
                    color: { rgb: 'F8FAFC' }
                },
                alignment: {
                    horizontal: 'center',
                    vertical: 'center'
                },
                border: {
                    top: { style: 'thin', color: { rgb: '334155' } },
                    bottom: { style: 'medium', color: { rgb: '06B6D4' } }, // Turkusowy pasek akcentu na dole
                    left: { style: 'thin', color: { rgb: '334155' } },
                    right: { style: 'thin', color: { rgb: '334155' } }
                }
            };
        }
    }

    // 2. Stylizacja wierszy danych oraz komórek z kodem koloru
    state.filaments.forEach((f, index) => {
        const rowIdx = index + 1;
        const contrast = getContrastColor(f.color_hex);

        // Standardowe formatowanie komórek w wierszu
        for (let c = 0; c < 16; c++) {
            const cellRef = window.XLSX.utils.encode_cell({ c, r: rowIdx });
            if (!worksheet[cellRef]) continue;

            const isCentered = [0, 5, 6, 7, 8, 9, 10, 12, 13, 15].includes(c);

            worksheet[cellRef].s = {
                font: {
                    name: 'Calibri',
                    sz: 10,
                    color: { rgb: '0F172A' }
                },
                alignment: {
                    vertical: 'center',
                    horizontal: isCentered ? 'center' : 'left'
                },
                border: {
                    top: { style: 'thin', color: { rgb: 'E2E8F0' } },
                    bottom: { style: 'thin', color: { rgb: 'E2E8F0' } },
                    left: { style: 'thin', color: { rgb: 'E2E8F0' } },
                    right: { style: 'thin', color: { rgb: 'E2E8F0' } }
                }
            };
        }

        // Pokolorowanie pola "Kod HEX" (Kolumna 5 = F) na kolor filamentu
        // z automatycznie dobranym kolorem czcionki (biała dla ciemnych, ciemna dla jasnych)
        const hexCellRef = window.XLSX.utils.encode_cell({ c: 5, r: rowIdx });
        if (worksheet[hexCellRef]) {
            worksheet[hexCellRef].s = {
                fill: {
                    patternType: 'solid',
                    fgColor: { rgb: contrast.bgRgb } // Tło w kolorze filamentu
                },
                font: {
                    name: 'Calibri',
                    sz: 10,
                    bold: true,
                    color: { rgb: contrast.textRgb } // Odpowiednio jasny lub ciemny kolor tekstu
                },
                alignment: {
                    horizontal: 'center',
                    vertical: 'center'
                },
                border: {
                    top: { style: 'medium', color: { rgb: contrast.isDark ? '64748B' : '94A3B8' } },
                    bottom: { style: 'medium', color: { rgb: contrast.isDark ? '64748B' : '94A3B8' } },
                    left: { style: 'medium', color: { rgb: contrast.isDark ? '64748B' : '94A3B8' } },
                    right: { style: 'medium', color: { rgb: contrast.isDark ? '64748B' : '94A3B8' } }
                }
            };
        }
    });

    // Dopasowanie szerokości kolumn dla czytelności
    worksheet['!cols'] = [
        { wch: 6 },   // Lp.
        { wch: 18 },  // Producent
        { wch: 13 },  // Materiał
        { wch: 15 },  // Wersja
        { wch: 22 },  // Kolor
        { wch: 14 },  // Kod HEX (zwiększona szerokość dla czytelnego kafelka koloru)
        { wch: 15 },  // Pozostało
        { wch: 19 },  // Waga początkowa
        { wch: 15 },  // Tara szpuli
        { wch: 13 },  // % Pozostało
        { wch: 14 },  // Status
        { wch: 20 },  // Lokalizacja
        { wch: 16 },  // Temp. dyszy
        { wch: 16 },  // Temp. stołu
        { wch: 35 },  // Uwagi
        { wch: 20 }   // Data dodania
    ];

    const workbook = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(workbook, worksheet, 'Filamenty 3D');

    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    window.XLSX.writeFile(workbook, `filamenty_baza_${dateStr}.xlsx`);
    showToast('Wygenerowano i pobrano kolorowy arkusz Excel (.xlsx)!', 'success');
}

function exportToCsv() {
    if (!state.filaments || state.filaments.length === 0) {
        showToast('Brak szpul do wyeksportowania.', 'error');
        return;
    }

    const headers = [
        'Lp.', 'Producent', 'Materiał', 'Wersja', 'Kolor', 'Kod HEX',
        'Pozostało (g)', 'Waga całkowita (g)', 'Tara szpuli (g)', '% Pozostało',
        'Status', 'Lokalizacja', 'Temp dyszy (°C)', 'Temp stołu (°C)', 'Uwagi', 'Data dodania'
    ];

    const escapeCsv = (val) => {
        if (val === null || val === undefined) return '""';
        const str = String(val).replace(/"/g, '""');
        return `"${str}"`;
    };

    const rows = state.filaments.map((f, i) => {
        const total = f.weight_total || 1000;
        const current = f.weight_current != null ? f.weight_current : total;
        const percentLeft = total > 0 ? Math.round((current / total) * 100) : 0;
        const dateStr = f.created_at ? new Date(f.created_at).toLocaleString('pl-PL') : '';
        const contrast = getContrastColor(f.color_hex);

        return [
            i + 1,
            escapeCsv(f.manufacturer),
            escapeCsv(f.material),
            escapeCsv(f.version),
            escapeCsv(f.color_name),
            escapeCsv(contrast.bgHex),
            current,
            total,
            f.weight_spool || 220,
            `${percentLeft}%`,
            escapeCsv(f.status),
            escapeCsv(f.location),
            escapeCsv(f.temp_nozzle),
            escapeCsv(f.temp_bed),
            escapeCsv(f.notes),
            escapeCsv(dateStr)
        ].join(';');
    });

    // \uFEFF to znacznik UTF-8 BOM, dzięki któremu Excel i Sheets od razu prawidłowo otwierają polskie znaki
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    a.href = url;
    a.download = `filamenty_arkusz_${dateStr}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast('Pobrano plik CSV (zoptymalizowany dla Excel i Sheets)!', 'success');
}

async function copyForGoogleSheets() {
    if (!state.filaments || state.filaments.length === 0) {
        showToast('Brak szpul do skopiowania.', 'error');
        return;
    }

    const headers = [
        'Lp.', 'Producent', 'Materiał', 'Wersja', 'Kolor', 'Kod HEX',
        'Pozostało (g)', 'Waga całkowita (g)', 'Tara szpuli (g)', '% Pozostało',
        'Status', 'Lokalizacja', 'Temp dyszy (°C)', 'Temp stołu (°C)', 'Uwagi', 'Data dodania'
    ];

    const cleanTsv = (val) => String(val ?? '').replace(/[\t\r\n]+/g, ' ');

    // 1. Zwykły format tekstowy TSV (uniwersalny fallback)
    const tsvRows = state.filaments.map((f, i) => {
        const total = f.weight_total || 1000;
        const current = f.weight_current != null ? f.weight_current : total;
        const percentLeft = total > 0 ? Math.round((current / total) * 100) : 0;
        const dateStr = f.created_at ? new Date(f.created_at).toLocaleString('pl-PL') : '';
        const contrast = getContrastColor(f.color_hex);

        return [
            i + 1,
            cleanTsv(f.manufacturer),
            cleanTsv(f.material),
            cleanTsv(f.version),
            cleanTsv(f.color_name),
            contrast.bgHex,
            current,
            total,
            f.weight_spool || 220,
            `${percentLeft}%`,
            cleanTsv(f.status),
            cleanTsv(f.location),
            cleanTsv(f.temp_nozzle),
            cleanTsv(f.temp_bed),
            cleanTsv(f.notes),
            dateStr
        ].join('\t');
    });
    const tsvContent = [headers.join('\t'), ...tsvRows].join('\n');

    // 2. Format HTML ze stylami i kolorami komórek (Google Sheets wkleja kolory z HTML!)
    const htmlRows = state.filaments.map((f, i) => {
        const total = f.weight_total || 1000;
        const current = f.weight_current != null ? f.weight_current : total;
        const percentLeft = total > 0 ? Math.round((current / total) * 100) : 0;
        const dateStr = f.created_at ? new Date(f.created_at).toLocaleString('pl-PL') : '';
        const contrast = getContrastColor(f.color_hex);

        return `<tr>
            <td style="text-align: center; border: 1px solid #cbd5e1; padding: 4px 8px;">${i + 1}</td>
            <td style="border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(f.manufacturer || '')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(f.material || '')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(f.version || '')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(f.color_name || '')}</td>
            <td style="background-color: ${contrast.bgHex}; color: ${contrast.textHex}; font-weight: bold; text-align: center; border: 1px solid #64748b; padding: 4px 8px; font-family: monospace;">${escapeHtml(contrast.bgHex)}</td>
            <td style="text-align: right; border: 1px solid #cbd5e1; padding: 4px 8px;">${current}</td>
            <td style="text-align: right; border: 1px solid #cbd5e1; padding: 4px 8px;">${total}</td>
            <td style="text-align: right; border: 1px solid #cbd5e1; padding: 4px 8px;">${f.weight_spool || 220}</td>
            <td style="text-align: center; border: 1px solid #cbd5e1; padding: 4px 8px;">${percentLeft}%</td>
            <td style="text-align: center; border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(f.status || 'W użyciu')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(f.location || '')}</td>
            <td style="text-align: center; border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(f.temp_nozzle || '')}</td>
            <td style="text-align: center; border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(f.temp_bed || '')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(f.notes || '')}</td>
            <td style="text-align: center; border: 1px solid #cbd5e1; padding: 4px 8px;">${escapeHtml(dateStr)}</td>
        </tr>`;
    }).join('\n');

    const htmlContent = `<table>
        <thead>
            <tr style="background-color: #1e293b; color: #ffffff; font-weight: bold; text-align: center;">
                ${headers.map(h => `<th style="padding: 6px 10px; border: 1px solid #475569;">${escapeHtml(h)}</th>`).join('')}
            </tr>
        </thead>
        <tbody>
            ${htmlRows}
        </tbody>
    </table>`;

    try {
        if (navigator.clipboard && window.ClipboardItem) {
            const blobHtml = new Blob([htmlContent], { type: 'text/html' });
            const blobText = new Blob([tsvContent], { type: 'text/plain' });
            await navigator.clipboard.write([
                new ClipboardItem({
                    'text/html': blobHtml,
                    'text/plain': blobText
                })
            ]);
            showToast('Skopiowano tabelę z kolorami! Wklej ją w Google Sheets (Ctrl+V).', 'success', 5000);
            return;
        }
    } catch (e) {
        console.warn('ClipboardItem text/html niedostępny, używam czystego tekstu:', e);
    }

    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(tsvContent);
        } else {
            const ta = document.createElement('textarea');
            ta.value = tsvContent;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
        }
        showToast('Skopiowano tabelę do schowka! Wklej ją w Google Sheets (Ctrl+V).', 'success', 5000);
    } catch (err) {
        showToast('Nie udało się skopiować do schowka: ' + err.message, 'error');
    }
}

// ------------------------------------------------------------------------------
// Kopia zapasowa (Backup JSON & Udostępnianie do Chmury)
// ------------------------------------------------------------------------------
function generateBackupObject() {
    return {
        app: '3D Filament Tracker',
        version: '1.0',
        exported_at: new Date().toISOString(),
        total_spools: state.filaments.length,
        filaments: state.filaments
    };
}

function downloadBackupJson() {
    if (!state.filaments || state.filaments.length === 0) {
        showToast('Baza jest pusta — brak danych do kopii.', 'error');
        return;
    }

    const backupObj = generateBackupObject();
    const jsonStr = JSON.stringify(backupObj, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const now = new Date();
    const dateFormatted = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}-${String(now.getMinutes()).padStart(2,'0')}`;
    a.href = url;
    a.download = `filament_tracker_backup_${dateFormatted}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast('Pobrano plik kopii zapasowej (.json)!', 'success');
}

async function shareBackupToCloud() {
    if (!state.filaments || state.filaments.length === 0) {
        showToast('Baza jest pusta — brak danych do kopii.', 'error');
        return;
    }

    const backupObj = generateBackupObject();
    const jsonStr = JSON.stringify(backupObj, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const now = new Date();
    const dateFormatted = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}-${String(now.getMinutes()).padStart(2,'0')}`;
    const fileName = `filament_tracker_backup_${dateFormatted}.json`;

    // 1. Sprawdź Web Share API (dostępne w nowoczesnych przeglądarkach, smartfonach i Windows 10/11)
    try {
        const file = new File([blob], fileName, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
                title: 'Filament Tracker - Kopia bazy',
                text: `Kopia zapasowa bazy filamentów (${backupObj.total_spools} szpul)`,
                files: [file]
            });
            showToast('Udostępniono plik kopii zapasowej!', 'success');
            return;
        }
    } catch (shareErr) {
        if (shareErr.name === 'AbortError') return; // Użytkownik zamknął okno
        console.warn('Web Share API niedostępne lub błąd:', shareErr);
    }

    // 2. Jeśli bezpośrednie okno udostępniania plików nie jest wspierane, pobierz plik i wyświetl pomoc
    downloadBackupJson();
    showToast('Pobrano plik kopii! Przeciągnij go teraz do Google Drive lub OneDrive.', 'info', 6000);
}

// ------------------------------------------------------------------------------
// Awaryjne przywracanie bazy (Disaster Recovery / Restore)
// ------------------------------------------------------------------------------
let pendingRestoreData = null;

function handleRestoreFileSelect(event) {
    const file = event.target.files?.[0];
    const infoBox = document.getElementById('restoreFileInfo');
    const statusDiv = document.getElementById('restoreStatusResult');
    statusDiv.classList.add('hidden');

    if (!file) {
        pendingRestoreData = null;
        infoBox.classList.add('hidden');
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const parsed = JSON.parse(e.target.result);
            let items = null;

            if (Array.isArray(parsed)) {
                items = parsed;
            } else if (parsed && Array.isArray(parsed.filaments)) {
                items = parsed.filaments;
            } else if (parsed && Array.isArray(parsed.data)) {
                items = parsed.data;
            }

            if (!items || items.length === 0) {
                throw new Error('Plik nie zawiera listy szpul lub lista jest pusta.');
            }

            // Podstawowa weryfikacja rekordów
            const sample = items[0];
            if (!sample.manufacturer && !sample.material && !sample.color_name) {
                throw new Error('Plik nie zawiera poprawnych rekordów szpul (brak podstawowych pól).');
            }

            pendingRestoreData = items;

            document.getElementById('restoreFileName').textContent = file.name;
            const exportDate = parsed.exported_at ? new Date(parsed.exported_at).toLocaleString('pl-PL') : 'brak daty w pliku';
            document.getElementById('restoreFileMeta').textContent = `Liczba szpul w pliku: ${items.length} | Data kopii: ${exportDate}`;
            infoBox.classList.remove('hidden');
            initIcons();
        } catch (err) {
            pendingRestoreData = null;
            infoBox.classList.add('hidden');
            statusDiv.className = 'mt-3 text-xs p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 block';
            statusDiv.innerHTML = `<i data-lucide="alert-triangle" class="w-4 h-4 inline mr-1 text-red-400"></i> Błąd odczytu pliku: ${escapeHtml(err.message)}`;
            initIcons();
        }
    };
    reader.readAsText(file);
}

async function executeRestore() {
    if (!pendingRestoreData || pendingRestoreData.length === 0) {
        showToast('Wybierz najpierw poprawny plik kopii zapasowej.', 'error');
        return;
    }

    const mode = document.querySelector('input[name="restoreMode"]:checked')?.value || 'replace';
    const statusDiv = document.getElementById('restoreStatusResult');
    const restoreBtn = document.getElementById('btnExecuteRestore');
    const restoreLabel = document.getElementById('btnRestoreLabel');

    if (mode === 'replace') {
        const confirmMsg = `UWAGA: Wybrano opcję „Zastąp całą bazę”.\n\nWszystkie obecne szpule w bazie (${state.filaments.length}) zostaną USUNIĘTE i zastąpione danymi z kopii zapasowej (${pendingRestoreData.length} szpul).\n\nCzy na pewno chcesz kontynuować?`;
        if (!confirm(confirmMsg)) {
            return;
        }
    }

    restoreBtn.disabled = true;
    restoreLabel.textContent = 'Przywracanie danych...';
    statusDiv.className = 'mt-3 text-xs p-2.5 rounded-lg bg-slate-800 text-slate-300 block';
    statusDiv.innerHTML = '<i data-lucide="loader-2" class="w-3.5 h-3.5 inline animate-spin mr-1 text-cyan-400"></i> Trwa zapisywanie szpul w bazie...';
    initIcons();

    try {
        const sanitizedItems = pendingRestoreData.map(item => {
            const clean = {
                manufacturer: String(item.manufacturer || 'Nieznany').trim(),
                material: String(item.material || 'PLA').trim(),
                version: item.version ? String(item.version).trim() : null,
                color_name: String(item.color_name || 'Brak koloru').trim(),
                color_hex: item.color_hex && item.color_hex.startsWith('#') ? item.color_hex : '#3b82f6',
                location: String(item.location || 'Domyślna').trim(),
                ams_slot: item.ams_slot ? String(item.ams_slot).trim() : null,
                weight_total: parseInt(item.weight_total) || 1000,
                weight_current: item.weight_current !== undefined ? parseInt(item.weight_current) : 1000,
                weight_spool: parseInt(item.weight_spool) || 220,
                temp_nozzle: item.temp_nozzle ? String(item.temp_nozzle).trim() : null,
                temp_bed: item.temp_bed ? String(item.temp_bed).trim() : null,
                status: item.status || 'W użyciu',
                notes: item.notes ? String(item.notes).trim() : null
            };

            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id);
            if (isUuid && mode === 'replace') {
                clean.id = item.id;
            }
            if (item.created_at) {
                clean.created_at = item.created_at;
            }
            return clean;
        });

        if (state.isOnline) {
            const response = await fetch('/api/restore', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    mode,
                    filaments: sanitizedItems
                })
            });

            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(err.error || 'Błąd podczas przywracania danych w Cloudflare D1');
            }

            await connectAndLoad();
        } else {
            if (mode === 'replace') {
                state.filaments = sanitizedItems.map((item, idx) => ({
                    ...item,
                    id: item.id || `demo-restored-${Date.now()}-${idx}`,
                    created_at: item.created_at || new Date().toISOString()
                }));
            } else {
                const newItems = sanitizedItems.map((item, idx) => ({
                    ...item,
                    id: `demo-restored-${Date.now()}-${idx}`,
                    created_at: item.created_at || new Date().toISOString()
                }));
                state.filaments = [...newItems, ...state.filaments];
            }
            localStorage.setItem('filament_demo_items', JSON.stringify(state.filaments));
            render();
        }

        statusDiv.className = 'mt-3 text-xs p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 block';
        statusDiv.innerHTML = `✓ Pomyślnie przywrócono ${sanitizedItems.length} szpul do bazy danych!`;
        showToast(`Przywrócono ${sanitizedItems.length} szpul!`, 'success');

        pendingRestoreData = null;
        document.getElementById('restoreFileInput').value = '';
        setTimeout(() => {
            document.getElementById('restoreFileInfo').classList.add('hidden');
        }, 2000);

    } catch (err) {
        console.error('Błąd przywracania bazy:', err);
        statusDiv.className = 'mt-3 text-xs p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 block';
        statusDiv.innerHTML = `✕ Błąd przywracania: ${escapeHtml(err.message)}`;
        showToast('Błąd podczas przywracania bazy danych.', 'error');
    } finally {
        restoreBtn.disabled = false;
        restoreLabel.textContent = 'Przywróć dane do bazy';
        initIcons();
    }
}

// ------------------------------------------------------------------------------
// Obsługa slotów AMS oraz wyszukiwarki SpoolmanDB
// ------------------------------------------------------------------------------
function formatAmsSlotLabel(slot) {
    if (!slot) return '';
    if (slot === 'EXTERNAL') return 'Zewnętrzna';
    if (slot === 'AMS_HT') return 'AMS HT';
    const match = /^AMS(\d+)_(\d+)$/.exec(slot);
    if (match) return `AMS ${match[1]} #${match[2]}`;
    return slot;
}

let catalogResultsCache = [];
let offlineCatalogCache = null;
let catalogSearchSeq = 0;

function getCatalogSourceBadge(source, sourceLabel) {
    const label = sourceLabel || 'Katalog';
    if (source === 'ofd') {
        return `<span class="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 whitespace-nowrap">${escapeHtml(label)}</span>`;
    }
    if (source === 'filamentcolors') {
        return `<span class="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-violet-500/15 text-violet-300 border border-violet-500/30 whitespace-nowrap">${escapeHtml(label)}</span>`;
    }
    return `<span class="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 whitespace-nowrap">${escapeHtml(label)}</span>`;
}

function get3dFilamentProfilesQuery(customQuery = '') {
    const direct = String(customQuery || '').trim();
    if (direct) return direct;

    const searchInput = document.getElementById('catalogSearchInput')?.value?.trim() || '';
    if (searchInput) return searchInput;

    return [
        document.getElementById('formManufacturer')?.value?.trim(),
        document.getElementById('formMaterial')?.value?.trim(),
        document.getElementById('formVersion')?.value?.trim(),
        document.getElementById('formColorName')?.value?.trim()
    ].filter(Boolean).join(' ');
}

function build3dFilamentProfilesUrl(query = '') {
    const q = String(query || '').trim();
    return q
        ? `https://3dfilamentprofiles.com/filaments?search=${encodeURIComponent(q)}`
        : 'https://3dfilamentprofiles.com/filaments';
}

function prepare3dFilamentProfilesLink(anchorEl, customQuery = '') {
    const q = get3dFilamentProfilesQuery(customQuery);
    const targetUrl = build3dFilamentProfilesUrl(q);

    if (anchorEl && anchorEl.tagName === 'A') {
        anchorEl.href = targetUrl;
    }

    if (q && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(q).catch(() => {});
    }

    if (q) {
        showToast(`Otwarto 3dfilamentprofiles.com — frazę „${q}” skopiowano do schowka (Ctrl+V).`, 'info', 4500);
    } else {
        showToast('Otwarto katalog 3dfilamentprofiles.com w nowej karcie.', 'info', 3000);
    }
}

function open3dFilamentProfiles(customQuery = '') {
    const q = get3dFilamentProfilesQuery(customQuery);
    const targetUrl = build3dFilamentProfilesUrl(q);

    if (q && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(q).catch(() => {});
    }

    window.open(targetUrl, '_blank', 'noopener,noreferrer');

    if (q) {
        showToast(`Otwarto 3dfilamentprofiles.com — frazę „${q}” skopiowano do schowka (Ctrl+V).`, 'info', 4500);
    } else {
        showToast('Otwarto katalog 3dfilamentprofiles.com w nowej karcie.', 'info', 3000);
    }
}

async function searchSpoolmanCatalog(query) {
    if (state.isOnline) {
        const res = await fetch('/api/catalog?q=' + encodeURIComponent(query), {
            headers: { 'Accept': 'application/json' }
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        return await res.json();
    }

    // Tryb offline/demo: bezpośrednie pobranie ze SpoolmanDB (GitHub Pages)
    if (!offlineCatalogCache) {
        const res = await fetch('https://donkie.github.io/SpoolmanDB/filaments.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        offlineCatalogCache = await res.json();
    }

    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const compactTerms = terms.join('').replace(/[^a-z0-9]+/g, '');
    const fmtTemp = (range, single) => {
        if (Array.isArray(range) && range.length >= 2) {
            return range[0] === range[1] ? String(range[0]) : `${range[0]}-${range[1]}`;
        }
        return single != null ? String(single) : '';
    };

    return offlineCatalogCache
        .filter((item) => {
            const hay = `${item.manufacturer || ''} ${item.material || ''} ${item.name || ''} ${item.finish || ''}`.toLowerCase();
            if (terms.every((t) => hay.includes(t))) return true;
            const compactHay = hay.replace(/[^a-z0-9]+/g, '');
            return compactTerms.length >= 3 && compactHay.includes(compactTerms);
        })
        .slice(0, 25)
        .map((item) => {
            const rawHex = item.color_hex || (Array.isArray(item.color_hexes) ? item.color_hexes[0] : null);
            return {
                manufacturer: item.manufacturer || '',
                material: item.material || '',
                version: item.finish ? String(item.finish) : '',
                color_name: item.name || '',
                color_hex: rawHex ? `#${String(rawHex).replace(/^#/, '')}` : '#3b82f6',
                weight_total: item.weight ?? 1000,
                weight_spool: item.spool_weight ?? null,
                temp_nozzle: fmtTemp(item.extruder_temp_range, item.extruder_temp),
                temp_bed: fmtTemp(item.bed_temp_range, item.bed_temp),
                td: null,
                source: 'spoolmandb',
                source_label: 'SpoolmanDB'
            };
        });
}

function applyCatalogItem(index) {
    const item = catalogResultsCache[index];
    if (!item) return;

    document.getElementById('formManufacturer').value = item.manufacturer || '';
    document.getElementById('formMaterial').value = item.material || '';
    document.getElementById('formVersion').value = item.version || '';
    document.getElementById('formColorName').value = item.color_name || '';
    syncColorInputsFromHex(item.color_hex || '#3b82f6');
    if (item.weight_total) {
        const isEdit = Boolean(document.getElementById('filamentId').value);
        document.getElementById('formWeightTotal').value = item.weight_total;
        if (!isEdit) {
            document.getElementById('formWeightCurrent').value = item.weight_total;
        }
    }
    if (item.weight_spool != null) {
        document.getElementById('formWeightSpool').value = item.weight_spool;
    }
    if (item.temp_nozzle) {
        document.getElementById('formTempNozzle').value = item.temp_nozzle;
    }
    if (item.temp_bed) {
        document.getElementById('formTempBed').value = item.temp_bed;
    }

    const resultsEl = document.getElementById('catalogSearchResults');
    if (resultsEl) {
        resultsEl.innerHTML = '';
        resultsEl.classList.add('hidden');
    }
    const sourceInfo = item.source_label ? ` (${item.source_label})` : '';
    showToast(`Uzupełniono dane${sourceInfo}: ${item.manufacturer} ${item.material} — ${item.color_name}`, 'success');
}

function render3dFilamentProfilesFallback(query, isEmptyState = false) {
    const href = escapeHtml(build3dFilamentProfilesUrl(query));
    if (isEmptyState) {
        return `
            <div class="p-3 space-y-2.5 bg-slate-900/95">
                <div class="text-xs text-slate-400">
                    Nie znaleziono dopasowań w <strong class="text-slate-300">Open Filament DB</strong>, <strong class="text-slate-300">SpoolmanDB</strong> ani <strong class="text-slate-300">FilamentColors.xyz</strong>.
                </div>
                <a href="${href}" target="_blank" rel="noopener noreferrer" onclick="prepare3dFilamentProfilesLink(this)"
                    class="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold transition-colors">
                    <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                    <span>Szukaj „${escapeHtml(query)}” na 3dfilamentprofiles.com i uzupełnij ręcznie</span>
                </a>
            </div>
        `;
    }

    return `
        <div class="px-3 py-2 bg-slate-950/90 flex flex-wrap items-center justify-between gap-2 sticky bottom-0 border-t border-slate-800">
            <span class="text-[11px] text-slate-400">Nie widzisz tego koloru lub serii?</span>
            <a href="${href}" target="_blank" rel="noopener noreferrer" onclick="prepare3dFilamentProfilesLink(this)"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-[11px] font-semibold transition-colors">
                <span>Sprawdź na 3dfilamentprofiles.com</span>
                <i data-lucide="external-link" class="w-3 h-3"></i>
            </a>
        </div>
    `;
}

function initCatalogSearch() {
    const input = document.getElementById('catalogSearchInput');
    const resultsEl = document.getElementById('catalogSearchResults');
    if (!input || !resultsEl) return;

    let timer = null;
    input.addEventListener('input', () => {
        clearTimeout(timer);
        const query = input.value.trim();

        if (query.length < 2) {
            catalogSearchSeq += 1;
            catalogResultsCache = [];
            resultsEl.innerHTML = '';
            resultsEl.classList.add('hidden');
            return;
        }

        timer = setTimeout(async () => {
            const reqId = ++catalogSearchSeq;
            resultsEl.classList.remove('hidden');
            resultsEl.innerHTML = `
                <div class="px-3 py-2.5 text-xs text-slate-400 flex items-center gap-2">
                    <i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin text-cyan-400"></i>
                    <span>Szukanie w Open Filament DB, SpoolmanDB i FilamentColors.xyz...</span>
                </div>
            `;
            initIcons();

            try {
                const items = await searchSpoolmanCatalog(query);
                if (reqId !== catalogSearchSeq) return;
                catalogResultsCache = items;

                if (!items.length) {
                    resultsEl.innerHTML = render3dFilamentProfilesFallback(query, true);
                    initIcons();
                    return;
                }

                const rowsHtml = items.map((item, idx) => {
                    const details = [];
                    if (item.temp_nozzle) details.push(`Dysza: ${escapeHtml(item.temp_nozzle)}°C`);
                    if (item.temp_bed) details.push(`Stół: ${escapeHtml(item.temp_bed)}°C`);
                    if (item.weight_spool) details.push(`Tara: ${item.weight_spool}g`);
                    if (item.td != null) details.push(`TD: ${escapeHtml(item.td)}`);
                    details.push(escapeHtml(item.color_hex || '#3b82f6'));

                    const materialWithVersion = item.version
                        ? `${escapeHtml(item.material)} (${escapeHtml(item.version)})`
                        : escapeHtml(item.material);

                    return `
                        <button type="button" onclick="applyCatalogItem(${idx})"
                            class="w-full text-left px-3 py-2 hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2">
                            <div class="flex items-center gap-2.5 min-w-0">
                                <span class="w-4 h-4 rounded-full color-swatch-ring flex-shrink-0" style="background-color: ${escapeHtml(item.color_hex || '#3b82f6')};"></span>
                                <div class="min-w-0">
                                    <div class="text-xs font-medium text-slate-200 truncate">
                                        ${escapeHtml(item.manufacturer)} &bull; ${materialWithVersion} &bull; ${escapeHtml(item.color_name)}
                                    </div>
                                    <div class="text-[10px] text-slate-400 truncate">
                                        ${details.join(' | ')}
                                    </div>
                                </div>
                            </div>
                            <div class="flex items-center gap-2 flex-shrink-0">
                                ${getCatalogSourceBadge(item.source, item.source_label)}
                                <span class="text-[10px] text-cyan-400 font-semibold hidden sm:inline">Wybierz</span>
                            </div>
                        </button>
                    `;
                }).join('');

                resultsEl.innerHTML = rowsHtml + render3dFilamentProfilesFallback(query, false);
                initIcons();
            } catch (err) {
                if (reqId !== catalogSearchSeq) return;
                resultsEl.innerHTML = `
                    <div class="px-3 py-2 text-xs text-red-400">Błąd wyszukiwania: ${escapeHtml(err.message)}</div>
                    ${render3dFilamentProfilesFallback(query, false)}
                `;
                initIcons();
            }
        }, 300);
    });
}

// ------------------------------------------------------------------------------
// Synchronizacja koloru HEX <-> RGB (w tym wklejanie "R, G, B" za jednym razem)
// ------------------------------------------------------------------------------
function clampColorByte(value) {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) return 0;
    return Math.max(0, Math.min(255, n));
}

function hexToRgb(hexColor) {
    let hex = String(hexColor || '').trim().replace(/^#/, '');
    if (hex.length === 3 && /^[0-9a-fA-F]{3}$/.test(hex)) {
        hex = hex.split('').map((c) => c + c).join('');
    }
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
        hex = '3b82f6';
    }
    return {
        r: parseInt(hex.substring(0, 2), 16),
        g: parseInt(hex.substring(2, 4), 16),
        b: parseInt(hex.substring(4, 6), 16),
        hex: `#${hex.toLowerCase()}`
    };
}

function rgbToHex(r, g, b) {
    const toHex = (n) => clampColorByte(n).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Rozpoznaje wklejone wartości koloru:
 * - "116, 80, 54", "116,80,54", "116; 80; 54", "116 80 54", "rgb(116, 80, 54)"
 * - "#745036", "745036", "#f80"
 */
function parsePastedColor(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;

    // 1. Format RGB z 3 liczbami (przecinki, średniki, spacje, taby lub rgb(...))
    const rgbMatch = text.match(/^(?:rgba?\s*\(\s*)?(\d{1,3})\s*[,;\s]\s*(\d{1,3})\s*[,;\s]\s*(\d{1,3})(?:\s*[,;/]\s*[\d.%]+)?\s*\)?$/i);
    if (rgbMatch) {
        const r = clampColorByte(rgbMatch[1]);
        const g = clampColorByte(rgbMatch[2]);
        const b = clampColorByte(rgbMatch[3]);
        return { r, g, b, hex: rgbToHex(r, g, b) };
    }

    // 2. Format HEX (#RRGGBB, RRGGBB lub #RGB)
    const hexMatch = text.match(/^#?([0-9a-fA-F]{6})$/) || text.match(/^#([0-9a-fA-F]{3})$/);
    if (hexMatch) {
        return hexToRgb(hexMatch[1]);
    }

    return null;
}

function syncColorInputsFromHex(hexValue) {
    const { r, g, b, hex } = hexToRgb(hexValue);
    const picker = document.getElementById('formColorHex');
    const rInput = document.getElementById('formColorR');
    const gInput = document.getElementById('formColorG');
    const bInput = document.getElementById('formColorB');
    const hexText = document.getElementById('formColorHexText');

    if (picker) picker.value = hex;
    if (rInput) rInput.value = String(r);
    if (gInput) gInput.value = String(g);
    if (bInput) bInput.value = String(b);
    if (hexText && document.activeElement !== hexText) {
        hexText.value = hex.toUpperCase();
    }
}

function syncColorFromRgbInputs() {
    const rInput = document.getElementById('formColorR');
    const gInput = document.getElementById('formColorG');
    const bInput = document.getElementById('formColorB');
    if (!rInput || !gInput || !bInput) return;

    const r = clampColorByte(rInput.value);
    const g = clampColorByte(gInput.value);
    const b = clampColorByte(bInput.value);
    const hex = rgbToHex(r, g, b);

    const picker = document.getElementById('formColorHex');
    const hexText = document.getElementById('formColorHexText');
    if (picker) picker.value = hex;
    if (hexText) hexText.value = hex.toUpperCase();
}

function initColorRgbInputs() {
    const picker = document.getElementById('formColorHex');
    const rInput = document.getElementById('formColorR');
    const gInput = document.getElementById('formColorG');
    const bInput = document.getElementById('formColorB');
    const hexText = document.getElementById('formColorHexText');
    if (!picker || !rInput || !gInput || !bInput) return;

    const rgbInputs = [rInput, gInput, bInput];

    // Zmiana próbnika -> aktualizacja R, G, B i HEX
    picker.addEventListener('input', (e) => {
        syncColorInputsFromHex(e.target.value);
    });

    const handleMultiPaste = (rawText, e = null) => {
        const parsed = parsePastedColor(rawText);
        if (!parsed) return false;
        if (e) e.preventDefault();

        rInput.value = String(parsed.r);
        gInput.value = String(parsed.g);
        bInput.value = String(parsed.b);
        picker.value = parsed.hex;
        if (hexText) hexText.value = parsed.hex.toUpperCase();

        showToast(`Ustawiono kolor RGB(${parsed.r}, ${parsed.g}, ${parsed.b}) → ${parsed.hex.toUpperCase()}`, 'success', 2500);
        return true;
    };

    // Obsługa wpisywania i wklejania "R, G, B" w dowolnej z trzech komórek
    rgbInputs.forEach((input) => {
        input.addEventListener('paste', (e) => {
            const pasted = (e.clipboardData || window.clipboardData)?.getData('text') || '';
            handleMultiPaste(pasted, e);
        });

        input.addEventListener('input', () => {
            // Obsługa wklejenia bez zdarzenia paste (np. niektóre klawiatury mobilne)
            if (/[,;\s#]/.test(input.value)) {
                if (handleMultiPaste(input.value)) return;
            }
            const digitsOnly = input.value.replace(/\D/g, '');
            if (input.value !== digitsOnly) {
                input.value = digitsOnly;
            }
            if (digitsOnly !== '') {
                const clamped = clampColorByte(digitsOnly);
                if (Number(digitsOnly) > 255) {
                    input.value = String(clamped);
                }
            }
            syncColorFromRgbInputs();
        });

        input.addEventListener('blur', () => {
            input.value = String(clampColorByte(input.value));
            syncColorFromRgbInputs();
        });

        // Zaznacz wartość po kliknięciu, aby łatwo było wkleić nową
        input.addEventListener('focus', () => input.select());
    });

    // Pole tekstowe HEX (również akceptuje wklejenie HEX lub "R, G, B")
    if (hexText) {
        hexText.addEventListener('paste', (e) => {
            const pasted = (e.clipboardData || window.clipboardData)?.getData('text') || '';
            handleMultiPaste(pasted, e);
        });

        hexText.addEventListener('input', () => {
            const parsed = parsePastedColor(hexText.value);
            if (parsed) {
                picker.value = parsed.hex;
                rInput.value = String(parsed.r);
                gInput.value = String(parsed.g);
                bInput.value = String(parsed.b);
            }
        });

        hexText.addEventListener('blur', () => {
            const parsed = parsePastedColor(hexText.value);
            syncColorInputsFromHex(parsed ? parsed.hex : picker.value);
        });

        hexText.addEventListener('focus', () => hexText.select());
    }

    syncColorInputsFromHex(picker.value);
}

// ------------------------------------------------------------------------------
// Panel: Aktualny stan slotów AMS (Home Assistant — Push + Pull)
// ------------------------------------------------------------------------------
async function loadAmsLiveSlots() {
    if (!state.isOnline) {
        state.amsSlots = [];
        return;
    }

    try {
        const res = await fetch('/api/ams', { headers: { 'Accept': 'application/json' } });
        if (!res.ok) return;
        const data = await res.json();
        state.amsSlots = Array.isArray(data?.slots) ? data.slots : [];
        state.amsPullConfigured = Boolean(data?.pull_configured);
    } catch (err) {
        console.warn('Nie udało się pobrać stanu AMS:', err.message);
    }
}

function toggleAmsPanel() {
    state.amsPanelCollapsed = !state.amsPanelCollapsed;
    localStorage.setItem('filament_ams_collapsed', state.amsPanelCollapsed ? '1' : '0');
    renderAmsPanel();
}

async function refreshAmsFromHa() {
    const btn = document.getElementById('btnRefreshAmsFromHa');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> <span>Synchronizowanie...</span>';
        initIcons();
    }

    try {
        const res = await fetch('/api/ams', {
            method: 'POST',
            headers: { 'Accept': 'application/json' }
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            throw new Error(data.error || `HTTP ${res.status}`);
        }

        state.amsSlots = Array.isArray(data.slots) ? data.slots : [];
        state.amsPullConfigured = true;
        await connectAndLoad();
        showToast(
            `Zsynchronizowano ${data.synced || 0} slotów z HA (dopasowano: ${data.matched || 0}, do wyboru: ${data.ambiguous || 0}, nowych: ${data.unmatched || 0}).`,
            'success',
            5000
        );
    } catch (err) {
        showToast(err.message || 'Błąd synchronizacji z Home Assistant.', 'error', 6000);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> <span>Synchronizuj z HA</span>';
            initIcons();
        }
    }
}

async function bindAmsSlotFromUi(slotKey, spoolId) {
    if (!slotKey) return;
    try {
        const res = await fetch('/api/ams', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slot_key: slotKey, spool_id: spoolId || null })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new Error(data.error || `HTTP ${res.status}`);
        }

        state.amsSlots = Array.isArray(data.slots) ? data.slots : state.amsSlots;
        await connectAndLoad();
        showToast(
            spoolId
                ? `Przypisano szpulę do slotu ${formatAmsSlotLabel(slotKey)}.`
                : `Odpięto szpulę ze slotu ${formatAmsSlotLabel(slotKey)}.`,
            'success'
        );
    } catch (err) {
        showToast('Błąd przypisywania slotu: ' + err.message, 'error');
    }
}

function parseAmsProfileGuess(slotName, slotMaterial) {
    const name = String(slotName || '').trim();
    const mat = String(slotMaterial || '').trim();
    if (!name || name.toLowerCase() === 'empty') {
        return { manufacturer: '', material: mat, version: '' };
    }

    if (mat) {
        const escapedMat = mat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`^(.*?)\\b${escapedMat}\\b(.*)$`, 'i');
        const m = name.match(re);
        if (m) {
            return {
                manufacturer: m[1].trim(),
                material: mat,
                version: m[2].trim()
            };
        }
    }

    const parts = name.split(/\s+/);
    return {
        manufacturer: parts[0] || '',
        material: mat || parts[1] || '',
        version: parts.slice(2).join(' ')
    };
}

function openAddModalFromAmsSlot(slotKey) {
    const slot = state.amsSlots.find((s) => s.slot_key === slotKey);
    if (!slot) return;

    const guess = parseAmsProfileGuess(slot.name, slot.material);
    openFilamentModal();

    document.getElementById('formManufacturer').value = guess.manufacturer || '';
    document.getElementById('formMaterial').value = guess.material || '';
    document.getElementById('formVersion').value = guess.version || '';
    syncColorInputsFromHex(slot.color_hex || '#3b82f6');
    document.getElementById('formLocation').value = 'AMS';

    const amsSelect = document.getElementById('formAmsSlot');
    if (amsSelect) amsSelect.value = slot.slot_key;

    if (slot.nozzle_temp) {
        document.getElementById('formTempNozzle').value = slot.nozzle_temp;
    }
    if (slot.bed_temp) {
        document.getElementById('formTempBed').value = slot.bed_temp;
    }

    // Podpowiedz wyszukiwarkę katalogu nazwą z AMS, aby łatwo dobrać dokładną nazwę koloru
    const catalogInput = document.getElementById('catalogSearchInput');
    if (catalogInput && slot.name && slot.name !== 'Empty') {
        catalogInput.value = slot.name;
    }

    document.getElementById('formColorName')?.focus();
}

function buildAmsSpoolSelectOptions(slot) {
    const activeSpools = state.filaments.filter((f) => f.status !== 'Pusta');
    const candidateSet = new Set(Array.isArray(slot.candidate_ids) ? slot.candidate_ids : []);
    const candidates = activeSpools.filter((f) => candidateSet.has(f.id));
    const others = activeSpools.filter((f) => !candidateSet.has(f.id));

    const formatOpt = (f) => {
        const ver = f.version ? ` ${f.version}` : '';
        const w = f.weight_current != null ? ` (${f.weight_current}g)` : '';
        const label = `${f.manufacturer} ${f.material}${ver} — ${f.color_name}${w}`;
        const selected = slot.matched_spool_id === f.id ? 'selected' : '';
        return `<option value="${escapeHtml(f.id)}" ${selected}>${escapeHtml(label)}</option>`;
    };

    let html = '<option value="">— Przypisz szpulę z bazy —</option>';
    if (candidates.length > 0) {
        html += `<optgroup label="Sugerowane dopasowania">${candidates.map(formatOpt).join('')}</optgroup>`;
    }
    if (others.length > 0) {
        html += `<optgroup label="Wszystkie aktywne szpule">${others.map(formatOpt).join('')}</optgroup>`;
    }
    return html;
}

function renderAmsPanel() {
    const section = document.getElementById('amsLiveSection');
    const body = document.getElementById('amsLiveBody');
    const grid = document.getElementById('amsSlotsGrid');
    const summaryBadge = document.getElementById('amsSummaryBadge');
    const lastSyncEl = document.getElementById('amsLastSyncText');
    const toggleIcon = document.getElementById('amsToggleIcon');
    const refreshBtn = document.getElementById('btnRefreshAmsFromHa');

    if (!section || !body || !grid) return;

    // Pokaż panel w trybie online (zawsze, aby można było uruchomić synchronizację z HA)
    if (!state.isOnline) {
        section.classList.add('hidden');
        return;
    }
    section.classList.remove('hidden');

    if (refreshBtn) {
        refreshBtn.title = state.amsPullConfigured
            ? 'Pobierz aktualny stan wszystkich slotów AMS z Home Assistant'
            : 'Aby pobierać na żądanie, ustaw HA_URL i HA_LONG_LIVED_TOKEN w Cloudflare Pages (lub użyj automatyzacji Push w HA)';
    }

    if (state.amsPanelCollapsed) {
        body.classList.add('hidden');
        toggleIcon?.classList.add('-rotate-90');
    } else {
        body.classList.remove('hidden');
        toggleIcon?.classList.remove('-rotate-90');
    }

    if (!state.amsSlots || state.amsSlots.length === 0) {
        if (summaryBadge) {
            summaryBadge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700';
            summaryBadge.textContent = 'Oczekiwanie na synchronizację';
        }
        if (lastSyncEl) {
            lastSyncEl.textContent = state.amsPullConfigured
                ? 'Kliknij „Synchronizuj z HA”, aby pobrać bieżący stan slotów z drukarki.'
                : 'Skonfiguruj automatyzację Push w HA lub dodaj HA_URL + HA_LONG_LIVED_TOKEN w Cloudflare Pages.';
        }
        grid.innerHTML = `
            <div class="col-span-full text-xs text-slate-400 bg-slate-950/60 border border-dashed border-slate-800 rounded-xl px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
                <span>Brak jeszcze zsynchronizowanego stanu slotów z Home Assistant.</span>
                <span class="text-[11px] text-slate-500">Po pierwszej synchronizacji pojawią się tu wszystkie sloty AMS 1, AMS 2 i AMS HT.</span>
            </div>
        `;
        initIcons();
        return;
    }

    const loaded = state.amsSlots.filter((s) => !s.empty);
    const matched = loaded.filter((s) => s.matched_spool_id && state.filaments.some((f) => f.id === s.matched_spool_id));
    const needsAction = loaded.length - matched.length;

    if (summaryBadge) {
        summaryBadge.className = needsAction > 0
            ? 'text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30'
            : 'text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
        summaryBadge.textContent = `${loaded.length}/${state.amsSlots.length} załadowanych • ${matched.length} przypisanych${needsAction > 0 ? ` • ${needsAction} do wyboru` : ''}`;
    }

    const latestTs = state.amsSlots
        .map((s) => s.updated_at)
        .filter(Boolean)
        .sort()
        .pop();
    if (lastSyncEl) {
        lastSyncEl.textContent = latestTs
            ? `Ostatnia synchronizacja z HA: ${new Date(latestTs).toLocaleString('pl-PL')}`
            : 'Zsynchronizowano z Home Assistant';
    }

    grid.innerHTML = state.amsSlots.map((slot) => {
        const slotLabel = formatAmsSlotLabel(slot.slot_key);

        if (slot.empty) {
            return `
                <div class="p-2.5 rounded-xl bg-slate-950/40 border border-slate-800/70 flex items-center justify-between gap-2 opacity-65">
                    <div class="flex items-center gap-2 min-w-0">
                        <span class="w-4 h-4 rounded-full border border-dashed border-slate-600 flex-shrink-0"></span>
                        <div class="min-w-0">
                            <div class="text-[11px] font-semibold text-slate-400">${escapeHtml(slotLabel)}</div>
                            <div class="text-[10px] text-slate-500">Pusty slot</div>
                        </div>
                    </div>
                </div>
            `;
        }

        const matchedSpool = slot.matched_spool_id
            ? state.filaments.find((f) => f.id === slot.matched_spool_id)
            : null;
        const swatchColor = slot.color_hex || matchedSpool?.color_hex || '#3b82f6';
        const activeRing = slot.active ? 'ring-1 ring-emerald-400/60 border-emerald-500/50' : '';

        if (matchedSpool) {
            const confLabel = slot.match_confidence === 'rfid'
                ? 'RFID'
                : slot.match_confidence === 'manual'
                    ? 'Przypisano'
                    : 'Auto';
            const weightLeft = matchedSpool.weight_current != null ? `${matchedSpool.weight_current}g` : '';

            return `
                <div class="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 ${activeRing} flex flex-col gap-1.5">
                    <div class="flex items-center justify-between gap-1.5">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="w-4 h-4 rounded-full color-swatch-ring flex-shrink-0" style="background-color: ${escapeHtml(swatchColor)};"></span>
                            <span class="text-[11px] font-bold text-slate-200 truncate">${escapeHtml(slotLabel)}</span>
                            ${slot.active ? '<span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" title="Aktywny w drukarce"></span>' : ''}
                        </div>
                        <span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 whitespace-nowrap">${confLabel}</span>
                    </div>

                    <div class="text-[11px] text-slate-300 font-medium truncate" title="${escapeHtml(slot.name)}">
                        ${escapeHtml(slot.name)}
                    </div>

                    <div class="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70 text-[10px]">
                        <button type="button" onclick="openFilamentModal('${escapeHtml(matchedSpool.id)}')"
                            class="text-cyan-400 hover:underline truncate text-left" title="Edytuj przypisaną szpulę">
                            ${escapeHtml(matchedSpool.manufacturer)} • ${escapeHtml(matchedSpool.color_name)}${weightLeft ? ` (${weightLeft})` : ''}
                        </button>
                        <button type="button" onclick="bindAmsSlotFromUi('${escapeHtml(slot.slot_key)}', '')" title="Odepnij i wybierz inną szpulę"
                            class="text-slate-500 hover:text-amber-400 flex-shrink-0">
                            <i data-lucide="unlink" class="w-3 h-3"></i>
                        </button>
                    </div>
                </div>
            `;
        }

        const isAmbiguous = slot.match_confidence === 'ambiguous';
        const statusBadge = isAmbiguous
            ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 whitespace-nowrap">Wybierz</span>'
            : '<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 whitespace-nowrap">Brak w bazie</span>';

        return `
            <div class="p-2.5 rounded-xl bg-slate-950/80 border ${isAmbiguous ? 'border-amber-500/35' : 'border-slate-800'} ${activeRing} flex flex-col gap-1.5">
                <div class="flex items-center justify-between gap-1.5">
                    <div class="flex items-center gap-2 min-w-0">
                        <span class="w-4 h-4 rounded-full color-swatch-ring flex-shrink-0" style="background-color: ${escapeHtml(swatchColor)};"></span>
                        <span class="text-[11px] font-bold text-slate-200 truncate">${escapeHtml(slotLabel)}</span>
                        ${slot.active ? '<span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" title="Aktywny w drukarce"></span>' : ''}
                    </div>
                    ${statusBadge}
                </div>

                <div class="text-[11px] text-slate-300 font-medium truncate" title="${escapeHtml(slot.name)} (${escapeHtml(swatchColor)})">
                    ${escapeHtml(slot.name)} <span class="text-slate-500 font-mono text-[10px]">${escapeHtml(swatchColor)}</span>
                </div>

                <div class="flex items-center gap-1.5 pt-1 border-t border-slate-800/70">
                    <select onchange="if (this.value) bindAmsSlotFromUi('${escapeHtml(slot.slot_key)}', this.value)"
                        class="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-[10px] text-slate-200 focus:outline-none focus:border-cyan-500">
                        ${buildAmsSpoolSelectOptions(slot)}
                    </select>
                    <button type="button" onclick="openAddModalFromAmsSlot('${escapeHtml(slot.slot_key)}')" title="Dodaj jako nową szpulę z danymi z AMS"
                        class="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold whitespace-nowrap flex-shrink-0">
                        + Dodaj
                    </button>
                </div>
            </div>
        `;
    }).join('');

    initIcons();
}
