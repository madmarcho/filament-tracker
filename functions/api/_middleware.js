// ==============================================================================
// CLOUDFLARE PAGES MIDDLEWARE: Zabezpieczenie strony (HTTP Basic Auth)
// Działa dla całej strony (index.html, pliki statyczne oraz API /api/...)
// Nie wymaga podawania karty kredytowej ani żadnych zewnętrznych usług.
// ==============================================================================

export async function onRequest(context) {
    const { request, env, next } = context;
    const url = new URL(request.url);

    // Endpointy dla Home Assistanta (/api/ha/*) uwierzytelniane są tokenem Bearer
    if (url.pathname.startsWith('/api/ha/')) {
        if (request.method === 'OPTIONS') {
            return new Response(null, {
                status: 204,
                headers: {
                    'Access-Control-Allow-Origin': '*',
                    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
                    'Access-Control-Allow-Headers': 'Authorization, Content-Type'
                }
            });
        }

        if (!env.HA_API_TOKEN) {
            return new Response(JSON.stringify({
                error: 'Brak zmiennej środowiskowej HA_API_TOKEN w ustawieniach Cloudflare Pages.'
            }), {
                status: 503,
                headers: { 'Content-Type': 'application/json; charset=utf-8' }
            });
        }

        const authHeader = request.headers.get('Authorization') || '';
        if (authHeader === `Bearer ${env.HA_API_TOKEN}`) {
            return next();
        }

        return new Response(JSON.stringify({ error: 'Nieprawidłowy lub brakujący token Bearer.' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
    }

    // Domyślny login i hasło:
    // Możesz je zmienić poniżej LUB ustawić w panelu Cloudflare Pages (Settings -> Variables and secrets)
    const expectedUser = env.AUTH_USER || 'Marcin';
    const expectedPass = env.AUTH_PASS || 'Amiga13Filament!!';

    const authHeader = request.headers.get('Authorization');

    // Jeśli brak nagłówka autoryzacji - wyświetl w przeglądarce okienko logowania
    if (!authHeader || !authHeader.startsWith('Basic ')) {
        return new Response('Dostęp zablokowany. Wymagane zalogowanie do Filament Trackera.', {
            status: 401,
            headers: {
                'WWW-Authenticate': 'Basic realm="Filament Tracker", charset="UTF-8"',
                'Content-Type': 'text/plain; charset=utf-8'
            }
        });
    }

    try {
        const base64Credentials = authHeader.split(' ')[1];
        const decoded = atob(base64Credentials);
        const separatorIndex = decoded.indexOf(':');

        if (separatorIndex === -1) {
            throw new Error('Błędny format danych');
        }

        const user = decoded.substring(0, separatorIndex);
        const pass = decoded.substring(separatorIndex + 1);

        // Sprawdzenie poprawności loginu i hasła
        if (user === expectedUser && pass === expectedPass) {
            // Logowanie poprawne -> przepuść użytkownika do aplikacji
            return next();
        }
    } catch (e) {
        // Błąd dekodowania
    }

    // Jeśli login lub hasło są błędne - wyświetl okienko ponownie
    return new Response('Błędny login lub hasło.', {
        status: 401,
        headers: {
            'WWW-Authenticate': 'Basic realm="Filament Tracker", charset="UTF-8"',
            'Content-Type': 'text/plain; charset=utf-8'
        }
    });
}
