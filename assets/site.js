import { measurementId } from './analytics-config.js';

const h = document.querySelector('.header');

function sync() {
    h?.classList.toggle('is-scrolled', window.scrollY > 24);
}

addEventListener('scroll', sync, { passive: true });
sync();

const dialog = document.querySelector('#privacy-dialog');
const state = document.querySelector('#privacy-state');
const key = 'chrysasynth.analytics.v1';
const id = measurementId.trim();
const configured = /^G-[A-Z0-9]+$/.test(id);

let consent = 'unset';
let loaded = false;

if (!configured) {
    const accept = document.querySelector('#analytics-accept');
    if (accept) accept.disabled = true;
}

try {
    consent = localStorage.getItem(key) || 'unset';
} catch {}

function label() {
    if (state) {
        state.textContent = !configured
            ? 'Analytics are not configured.'
            : consent === 'accept'
                ? 'Analytics accepted.'
                : consent === 'reject'
                    ? 'Analytics rejected.'
                    : 'No preference saved.';
    }
}

function enable() {
    if (!configured || consent !== 'accept') return;

    window['ga-disable-' + id] = false;

    if (loaded) {
        window.gtag('consent', 'update', {
            analytics_storage: 'granted'
        });
        return;
    }

    loaded = true;
    window.dataLayer = window.dataLayer || [];

    window.gtag = function () {
        window.dataLayer.push(arguments);
    };

    window.gtag('consent', 'default', {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied'
    });

    window.gtag('js', new Date());

    window.gtag('config', id, {
        allow_google_signals: false,
        allow_ad_personalization_signals: false
    });

    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id='
        + encodeURIComponent(id);

    document.head.append(s);
}

function choose(value) {
    consent = value;

    try {
        localStorage.setItem(key, value);
    } catch {}

    if (value === 'accept') {
        enable();
    } else if (configured) {
        window['ga-disable-' + id] = true;

        if (loaded) {
            window.gtag('consent', 'update', {
                analytics_storage: 'denied'
            });

            for (const item of document.cookie.split(';')) {
                const name = item.split('=')[0].trim();

                if (/^_ga(?:_|$)/.test(name)) {
                    for (const domain of [
                        '',
                        location.hostname,
                        '.chrysasynth.com'
                    ]) {
                        document.cookie =
                            name + '=; Max-Age=0; path=/' +
                            (domain ? '; domain=' + domain : '');
                    }
                }
            }
        }
    }

    label();
    dialog?.close();
}

function openPrivacy() {
    label();
    if (dialog && !dialog.open) {
        dialog.show();
    }
}

document.querySelector('#privacy')
    ?.addEventListener('click', openPrivacy);

document.querySelector('#analytics-accept')
    ?.addEventListener('click', () => choose('accept'));

document.querySelector('#analytics-reject')
    ?.addEventListener('click', () => choose('reject'));

if (consent === 'accept') {
    enable();
} else if (configured && consent === 'unset') {
    openPrivacy();
}

label();