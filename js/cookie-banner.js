// ================================================================
// COOKIE BANNER — UNWARE STUDIO
// Google Analytics + Microsoft Clarity + Vercel
// ================================================================

(function () {
    'use strict';

    if (window.__unwareCookieBannerLoaded) return;
    if (document.getElementById('unware-cookie-banner')) return;

    window.__unwareCookieBannerLoaded = true;

    const CONSENT_VERSION = '2';
    const CONSENT_DAYS = 180;

    const COOKIE_NAMES = [
        'cookieConsent',
        'cookieConsentVersion',
        'analyticsCookies',
        'performanceCookies'
    ];

    // ============================================================
    // GESTION DES COOKIES
    // ============================================================

    function getDomain() {
        const hostname = window.location.hostname;

        if (
            hostname === 'unware.studio' ||
            hostname.endsWith('.unware.studio')
        ) {
            return ';Domain=unware.studio';
        }

        return '';
    }

    function getSecure() {
        return location.protocol === 'https:' ? ';Secure' : '';
    }

    function getCookie(name) {
        const cookies = document.cookie.split(';');

        for (const item of cookies) {
            const cookie = item.trim();

            if (cookie.startsWith(name + '=')) {
                return cookie.substring(name.length + 1);
            }
        }

        return null;
    }

    function deleteCookie(name) {
        const attributes = ';Max-Age=0;Path=/;SameSite=Lax' +
            getSecure();

        // Supprimer le cookie local.
        document.cookie = name + '=' + attributes;

        // Supprimer le cookie partagé.
        if (getDomain()) {
            document.cookie =
                name + '=' + attributes + getDomain();
        }
    }

    function setCookie(name, value, days = CONSENT_DAYS) {
        const maxAge = days * 24 * 60 * 60;

        deleteCookie(name);

        document.cookie =
            name + '=' + value +
            ';Max-Age=' + maxAge +
            ';Path=/' +
            getDomain() +
            ';SameSite=Lax' +
            getSecure();
    }

    // ============================================================
    // VALIDATION DU CONSENTEMENT
    // ============================================================

    function hasValidConsent() {
        const consent = getCookie('cookieConsent');
        const version = getCookie('cookieConsentVersion');

        return (
            version === CONSENT_VERSION &&
            ['all', 'rejected', 'custom'].includes(consent) &&
            ['true', 'false'].includes(
                getCookie('analyticsCookies')
            ) &&
            ['true', 'false'].includes(
                getCookie('performanceCookies')
            )
        );
    }

    function saveConsent(consent, analytics, performance) {
        setCookie(
            'cookieConsentVersion',
            CONSENT_VERSION
        );

        setCookie('cookieConsent', consent);

        setCookie(
            'analyticsCookies',
            analytics ? 'true' : 'false'
        );

        setCookie(
            'performanceCookies',
            performance ? 'true' : 'false'
        );

        if (!hasValidConsent()) {
            console.warn(
                '[Cookies] Impossible de conserver le consentement.'
            );
        }
    }

    // ============================================================
    // VERCEL WEB ANALYTICS + SPEED INSIGHTS
    // ============================================================

    let vercelAnalyticsLoaded = false;
    let vercelSpeedLoaded = false;

    function loadVercelScript(src, name, queue, onError) {
        window[name] = window[name] || function () {
            (window[queue] = window[queue] || []).push(arguments);
        };

        if (document.querySelector('script[src="' + src + '"]')) {
            return;
        }

        const script = document.createElement('script');

        script.src = src;
        script.defer = true;

        if (name === 'si') {
            script.setAttribute(
                'data-route',
                window.location.pathname
            );
        }

        script.onerror = function () {
            script.remove();
            onError();

            console.warn(
                '[Vercel] Erreur de chargement :',
                src
            );
        };

        document.head.appendChild(script);
    }

    function updateVercelConsent() {
        const consent = getCookie('cookieConsent');

        const allowed =
            hasValidConsent() &&
            (consent === 'all' || consent === 'custom');

        const analytics =
            allowed &&
            getCookie('analyticsCookies') === 'true';

        const performance =
            allowed &&
            getCookie('performanceCookies') === 'true';

        if (
            (!analytics && vercelAnalyticsLoaded) ||
            (!performance && vercelSpeedLoaded)
        ) {
            location.reload();
            return;
        }

        if (analytics && !vercelAnalyticsLoaded) {
            vercelAnalyticsLoaded = true;

            loadVercelScript(
                '/_vercel/insights/script.js',
                'va',
                'vaq',
                function () {
                    vercelAnalyticsLoaded = false;
                }
            );
        }

        if (performance && !vercelSpeedLoaded) {
            vercelSpeedLoaded = true;

            loadVercelScript(
                '/_vercel/speed-insights/script.js',
                'si',
                'siq',
                function () {
                    vercelSpeedLoaded = false;
                }
            );
        }
    }

    // ============================================================
    // DISPATCH DU CONSENTEMENT
    // ============================================================

    function dispatchConsent(consent, analytics) {
        document.dispatchEvent(
            new CustomEvent('cookieConsentChanged', {
                detail: {
                    consent: consent,
                    analytics: analytics,
                    performance: getCookie('performanceCookies')
                }
            })
        );

        updateVercelConsent();

        console.log(
            '🍪 cookieConsentChanged dispatché :',
            consent,
            '| Analytics :',
            analytics
        );
    }

    // ============================================================
    // CSS
    // ============================================================

    function injectCSS() {
        if (document.getElementById('unware-cookie-css')) {
            return;
        }

        const style = document.createElement('style');

        style.id = 'unware-cookie-css';

        style.textContent = `

            /* ===== BANNIÈRE ===== */

            #unware-cookie-banner {
                position: fixed;
                bottom: 30px;
                right: 30px;
                max-width: 420px;
                background: #000000;
                color: #ffffff;
                padding: 28px;
                border-radius: 16px;
                z-index: 10000;
                display: none;
                font-family: 'Inter', -apple-system,
                    BlinkMacSystemFont, sans-serif;
                border: 1px solid #333333;
                box-shadow: 0 20px 40px rgba(0,0,0,0.5);
                box-sizing: border-box;
            }

            #unware-cookie-banner.ucb-show {
                display: block;
                animation: ucbSlideIn 0.5s ease;
            }

            #unware-cookie-banner.ucb-hiding {
                animation: ucbSlideOut 0.4s ease forwards;
            }

            @keyframes ucbSlideIn {
                from {
                    opacity: 0;
                    transform: translateY(30px);
                }
                to {
                    opacity: 1;
                    transform: translateY(0);
                }
            }

            @keyframes ucbSlideOut {
                to {
                    opacity: 0;
                    transform: translateY(30px);
                }
            }

            .ucb-content {
                display: flex;
                flex-direction: column;
                gap: 20px;
            }

            .ucb-text h3 {
                margin: 0 0 12px 0;
                font-size: 18px;
                font-weight: 600;
                color: #ffffff;
            }

            .ucb-text p {
                margin: 0;
                font-size: 14px;
                color: #cccccc;
                line-height: 1.5;
            }

            .ucb-actions {
                display: flex;
                gap: 10px;
                justify-content: flex-end;
            }

            .ucb-btn {
                padding: 10px 20px;
                border: 1px solid #444444;
                border-radius: 8px;
                background: transparent;
                color: #ffffff;
                font-size: 13px;
                font-weight: 500;
                cursor: pointer;
                transition: all 0.3s ease;
                min-width: 90px;
                font-family: inherit;
            }

            .ucb-btn:hover {
                transform: translateY(-1px);
            }

            .ucb-btn.ucb-reject {
                background: rgba(255,255,255,0.05);
            }

            .ucb-btn.ucb-reject:hover {
                background: rgba(255,255,255,0.1);
            }

            .ucb-btn.ucb-settings {
                background: rgba(255,255,255,0.08);
            }

            .ucb-btn.ucb-settings:hover {
                background: rgba(255,255,255,0.15);
            }

            .ucb-btn.ucb-accept {
                background: #ffffff;
                color: #000000;
                font-weight: 600;
            }

            .ucb-btn.ucb-accept:hover {
                background: #e0e0e0;
            }

            /* ===== MODAL ===== */

            #unware-cookie-modal {
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0,0,0,0.8);
                z-index: 10001;
                display: none;
                align-items: center;
                justify-content: center;
                padding: 20px;
                box-sizing: border-box;
                font-family: 'Inter', -apple-system,
                    BlinkMacSystemFont, sans-serif;
            }

            #unware-cookie-modal.ucb-show {
                display: flex;
            }

            .ucb-modal-content {
                background: #000000;
                padding: 30px;
                border-radius: 16px;
                max-width: 500px;
                width: 100%;
                max-height: 80vh;
                overflow-y: auto;
                border: 1px solid #333333;
                box-shadow: 0 25px 50px rgba(0,0,0,0.6);
                color: #ffffff;
                box-sizing: border-box;
            }

            .ucb-modal-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 20px;
                padding-bottom: 15px;
                border-bottom: 1px solid #333333;
            }

            .ucb-modal-header h3 {
                margin: 0;
                font-size: 18px;
                font-weight: 600;
                color: #ffffff;
            }

            .ucb-close-modal {
                background: rgba(255,255,255,0.1);
                border: 1px solid #444444;
                color: #ffffff;
                font-size: 18px;
                cursor: pointer;
                padding: 0;
                border-radius: 6px;
                width: 32px;
                height: 32px;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: all 0.3s ease;
                font-family: inherit;
            }

            .ucb-close-modal:hover {
                background: rgba(255,255,255,0.2);
                transform: rotate(90deg);
            }

            .ucb-options {
                display: flex;
                flex-direction: column;
                gap: 16px;
                margin-bottom: 20px;
            }

            .ucb-option {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 20px;
                background: rgba(255,255,255,0.05);
                border-radius: 12px;
                border: 1px solid #333333;
                transition: all 0.3s ease;
            }

            .ucb-option:hover {
                background: rgba(255,255,255,0.08);
                border-color: #444444;
            }

            .ucb-option-info {
                flex: 1;
                margin-right: 20px;
            }

            .ucb-option-title {
                display: block;
                color: #ffffff;
                font-weight: 600;
                font-size: 15px;
                margin-bottom: 6px;
            }

            .ucb-option-desc {
                font-size: 13px;
                color: #999999;
                line-height: 1.4;
            }

            /* ===== TOGGLE SWITCH ===== */

            .ucb-toggle-wrap {
                position: relative;
                display: inline-block;
                width: 54px;
                height: 28px;
                flex-shrink: 0;
            }

            .ucb-toggle-input {
                opacity: 0;
                width: 0;
                height: 0;
                position: absolute;
            }

            .ucb-toggle-label {
                position: relative;
                display: block;
                width: 100%;
                height: 100%;
                background: #333333;
                border-radius: 20px;
                cursor: pointer;
                transition: all 0.3s cubic-bezier(
                    0.4, 0, 0.2, 1
                );
                border: 2px solid transparent;
            }

            .ucb-toggle-label:before {
                content: '';
                position: absolute;
                top: 2px;
                left: 2px;
                width: 20px;
                height: 20px;
                background: #666666;
                border-radius: 50%;
                transition: all 0.3s cubic-bezier(
                    0.4, 0, 0.2, 1
                );
                box-shadow: 0 2px 4px rgba(0,0,0,0.3);
            }

            .ucb-toggle-input:checked + .ucb-toggle-label {
                background: #ffffff;
                border-color: #ffffff;
            }

            .ucb-toggle-input:checked +
            .ucb-toggle-label:before {
                transform: translateX(26px);
                background: #000000;
            }

            .ucb-toggle-label:hover:before {
                transform: scale(1.1);
            }

            .ucb-toggle-input:checked +
            .ucb-toggle-label:hover:before {
                transform: translateX(26px) scale(1.1);
            }

            .ucb-toggle-input:disabled + .ucb-toggle-label {
                opacity: 0.4;
                cursor: not-allowed;
            }

            .ucb-toggle-input:disabled +
            .ucb-toggle-label:hover:before {
                transform: translateX(26px);
            }

            .ucb-modal-actions {
                display: flex;
                gap: 12px;
                justify-content: flex-end;
                margin-top: 25px;
                padding-top: 20px;
                border-top: 1px solid #333333;
            }

            .ucb-modal-btn {
                padding: 12px 24px;
                border: 1px solid #444444;
                border-radius: 10px;
                background: transparent;
                color: #ffffff;
                font-size: 14px;
                font-weight: 500;
                cursor: pointer;
                transition: all 0.3s ease;
                min-width: 100px;
                font-family: inherit;
            }

            .ucb-modal-btn.ucb-save {
                background: #ffffff;
                color: #000000;
                font-weight: 600;
                border-color: #ffffff;
            }

            .ucb-modal-btn.ucb-save:hover {
                background: #e0e0e0;
                transform: translateY(-1px);
            }

            .ucb-modal-btn.ucb-cancel {
                background: rgba(255,255,255,0.05);
            }

            .ucb-modal-btn.ucb-cancel:hover {
                background: rgba(255,255,255,0.1);
                transform: translateY(-1px);
            }

            /* ===== RESPONSIVE ===== */

            @media (max-width: 768px) {

                #unware-cookie-banner {
                    bottom: 0;
                    right: 0;
                    left: 0;
                    max-width: none;
                    border-radius: 16px 16px 0 0;
                    padding: 24px 20px;
                }

                #unware-cookie-banner.ucb-show {
                    animation: ucbSlideUp 0.5s ease;
                }

                #unware-cookie-banner.ucb-hiding {
                    animation: ucbSlideDown 0.4s ease forwards;
                }

                @keyframes ucbSlideUp {
                    from {
                        opacity: 0;
                        transform: translateY(100%);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }

                @keyframes ucbSlideDown {
                    to {
                        opacity: 0;
                        transform: translateY(100%);
                    }
                }

                .ucb-content {
                    gap: 16px;
                }

                .ucb-text h3 {
                    font-size: 16px;
                }

                .ucb-text p {
                    font-size: 13px;
                }

                .ucb-actions {
                    flex-direction: column;
                    gap: 8px;
                }

                .ucb-btn {
                    width: 100%;
                    min-width: auto;
                    padding: 12px 16px;
                    font-size: 14px;
                }

                #unware-cookie-modal {
                    padding: 10px;
                    align-items: flex-end;
                }

                .ucb-modal-content {
                    border-radius: 16px 16px 0 0;
                    padding: 24px 20px;
                    max-height: 85vh;
                    max-width: none;
                }

                .ucb-option {
                    padding: 16px;
                    flex-direction: column;
                    align-items: flex-start;
                    gap: 12px;
                }

                .ucb-option-info {
                    margin-right: 0;
                }

                .ucb-toggle-wrap {
                    align-self: flex-end;
                }

                .ucb-modal-actions {
                    flex-direction: column;
                    gap: 10px;
                }

                .ucb-modal-btn {
                    width: 100%;
                    min-width: auto;
                    padding: 14px 16px;
                }
            }

            @media (max-width: 480px) {

                #unware-cookie-banner {
                    padding: 20px 16px;
                }

                .ucb-modal-content {
                    padding: 20px 16px;
                }
            }
        `;

        document.head.appendChild(style);
    }

    // ============================================================
    // HTML
    // ============================================================

    function injectHTML() {
        if (document.getElementById('unware-cookie-banner')) {
            return;
        }

        const wrapper = document.createElement('div');

        wrapper.innerHTML = `

            <!-- BANNIÈRE COOKIES -->

            <div id="unware-cookie-banner">

                <div class="ucb-content">

                    <div class="ucb-text">

                        <h3>Respect de votre vie privée</h3>

                        <p>
                            Avec votre accord, nous utilisons des
                            cookies et des technologies de mesure
                            d'audience et de performances pour
                            améliorer votre expérience.
                            Vous pouvez personnaliser vos préférences.
                        </p>

                    </div>

                    <div class="ucb-actions">

                        <button
                            type="button"
                            class="ucb-btn ucb-reject"
                            id="ucb-reject">
                            Refuser
                        </button>

                        <button
                            type="button"
                            class="ucb-btn ucb-settings"
                            id="ucb-settings">
                            Personnaliser
                        </button>

                        <button
                            type="button"
                            class="ucb-btn ucb-accept"
                            id="ucb-accept">
                            Accepter
                        </button>

                    </div>

                </div>

            </div>

            <!-- MODAL PRÉFÉRENCES -->

            <div
                id="unware-cookie-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="ucb-modal-title">

                <div class="ucb-modal-content">

                    <div class="ucb-modal-header">

                        <h3 id="ucb-modal-title">
                            Gestion des cookies
                        </h3>

                        <button
                            type="button"
                            class="ucb-close-modal"
                            id="ucb-close-modal"
                            aria-label="Fermer">
                            &times;
                        </button>

                    </div>

                    <div class="ucb-options">

                        <!-- COOKIES ESSENTIELS -->

                        <div class="ucb-option">

                            <div class="ucb-option-info">

                                <span class="ucb-option-title">
                                    Cookies essentiels
                                </span>

                                <span class="ucb-option-desc">
                                    Nécessaires au bon fonctionnement
                                    du site. Ils ne peuvent pas être
                                    désactivés.
                                </span>

                            </div>

                            <div class="ucb-toggle-wrap">

                                <input
                                    type="checkbox"
                                    class="ucb-toggle-input"
                                    id="ucb-essential"
                                    checked
                                    disabled>

                                <label
                                    class="ucb-toggle-label"
                                    for="ucb-essential"
                                    aria-label="Cookies essentiels">
                                </label>

                            </div>

                        </div>

                        <!-- COOKIES ANALYTIQUES -->

                        <div class="ucb-option">

                            <div class="ucb-option-info">

                                <span class="ucb-option-title">
                                    Cookies analytiques
                                </span>

                                <span class="ucb-option-desc">
                                    Nous aident à comprendre comment
                                    vous utilisez le site pour
                                    l'améliorer (Google Analytics,
                                    Microsoft Clarity,
                                    Vercel Web Analytics).
                                </span>

                            </div>

                            <div class="ucb-toggle-wrap">

                                <input
                                    type="checkbox"
                                    class="ucb-toggle-input"
                                    id="ucb-analytics">

                                <label
                                    class="ucb-toggle-label"
                                    for="ucb-analytics"
                                    aria-label="Cookies analytiques">
                                </label>

                            </div>

                        </div>

                        <!-- COOKIES PERFORMANCE -->

                        <div class="ucb-option">

                            <div class="ucb-option-info">

                                <span class="ucb-option-title">
                                    Cookies de performance
                                </span>

                                <span class="ucb-option-desc">
                                    Permettent de mesurer la vitesse
                                    de chargement et les performances
                                    techniques du site avec
                                    Vercel Speed Insights, ainsi que
                                    de mémoriser vos préférences
                                    de performance.
                                </span>

                            </div>

                            <div class="ucb-toggle-wrap">

                                <input
                                    type="checkbox"
                                    class="ucb-toggle-input"
                                    id="ucb-performance">

                                <label
                                    class="ucb-toggle-label"
                                    for="ucb-performance"
                                    aria-label="Cookies de performance">
                                </label>

                            </div>

                        </div>

                    </div>

                    <div class="ucb-modal-actions">

                        <button
                            type="button"
                            class="ucb-modal-btn ucb-cancel"
                            id="ucb-cancel">
                            Annuler
                        </button>

                        <button
                            type="button"
                            class="ucb-modal-btn ucb-save"
                            id="ucb-save">
                            Enregistrer mes choix
                        </button>

                    </div>

                </div>

            </div>
        `;

        while (wrapper.firstElementChild) {
            document.body.insertBefore(
                wrapper.firstElementChild,
                document.body.firstChild
            );
        }
    }

    // ============================================================
    // AFFICHAGE / MASQUAGE DE LA BANNIÈRE
    // ============================================================

    let bannerHideTimer = null;

    function showBanner() {
        const banner = document.getElementById(
            'unware-cookie-banner'
        );

        const modal = document.getElementById(
            'unware-cookie-modal'
        );

        if (!banner) return;

        // Ne jamais afficher la bannière si le choix est valide.
        if (hasValidConsent()) {
            banner.classList.remove(
                'ucb-show',
                'ucb-hiding'
            );

            return;
        }

        if (modal && modal.classList.contains('ucb-show')) {
            return;
        }

        clearTimeout(bannerHideTimer);

        banner.classList.remove('ucb-hiding');
        banner.classList.add('ucb-show');

        console.log('🍪 Bannière cookies affichée');
    }

    function hideBanner() {
        const banner = document.getElementById(
            'unware-cookie-banner'
        );

        if (!banner) return;

        clearTimeout(bannerHideTimer);

        if (!banner.classList.contains('ucb-show')) {
            return;
        }

        banner.classList.add('ucb-hiding');

        bannerHideTimer = setTimeout(function () {
            banner.classList.remove(
                'ucb-show',
                'ucb-hiding'
            );
        }, 400);
    }

    // ============================================================
    // AFFICHAGE / MASQUAGE DE LA MODAL
    // ============================================================

    function showModal() {
        const modal = document.getElementById(
            'unware-cookie-modal'
        );

        if (!modal) return;

        const analytics = document.getElementById(
            'ucb-analytics'
        );

        const performance = document.getElementById(
            'ucb-performance'
        );

        if (analytics) {
            analytics.checked =
                hasValidConsent() &&
                getCookie('analyticsCookies') === 'true';
        }

        if (performance) {
            performance.checked =
                hasValidConsent() &&
                getCookie('performanceCookies') === 'true';
        }

        modal.classList.add('ucb-show');

        hideBanner();
    }

    function hideModal() {
        const modal = document.getElementById(
            'unware-cookie-modal'
        );

        if (!modal) return;

        modal.classList.remove('ucb-show');

        if (!hasValidConsent()) {
            setTimeout(showBanner, 450);
        }
    }

    // ============================================================
    // ACTIONS COOKIES
    // ============================================================

    function acceptAll() {
        saveConsent('all', true, true);

        hideModal();
        hideBanner();

        dispatchConsent('all', 'true');

        console.log(
            '✅ Cookies acceptés pour tout le domaine'
        );
    }

    function rejectAll() {
        saveConsent('rejected', false, false);

        hideModal();
        hideBanner();

        dispatchConsent('rejected', 'false');

        console.log(
            '❌ Cookies refusés pour tout le domaine'
        );
    }

    function savePreferences() {
        const analyticsChecked =
            document.getElementById(
                'ucb-analytics'
            )?.checked || false;

        const performanceChecked =
            document.getElementById(
                'ucb-performance'
            )?.checked || false;

        saveConsent(
            'custom',
            analyticsChecked,
            performanceChecked
        );

        hideModal();
        hideBanner();

        dispatchConsent(
            'custom',
            analyticsChecked ? 'true' : 'false'
        );

        console.log(
            '💾 Préférences sauvegardées',
            {
                analytics: analyticsChecked,
                performance: performanceChecked
            }
        );
    }

    // ============================================================
    // ÉVÉNEMENTS
    // ============================================================

    function bindEvents() {
        document.getElementById('ucb-accept')
            ?.addEventListener('click', acceptAll);

        document.getElementById('ucb-reject')
            ?.addEventListener('click', rejectAll);

        document.getElementById('ucb-settings')
            ?.addEventListener('click', showModal);

        document.getElementById('ucb-close-modal')
            ?.addEventListener('click', hideModal);

        document.getElementById('ucb-cancel')
            ?.addEventListener('click', hideModal);

        document.getElementById('ucb-save')
            ?.addEventListener('click', savePreferences);

        document.getElementById('unware-cookie-modal')
            ?.addEventListener('click', function (event) {

                if (event.target === this) {
                    hideModal();
                }
            });

        document.addEventListener(
            'keydown',
            function (event) {

                if (event.key === 'Escape') {
                    const modal = document.getElementById(
                        'unware-cookie-modal'
                    );

                    if (modal?.classList.contains('ucb-show')) {
                        hideModal();
                    }
                }
            }
        );

        // Vérifier le consentement lors d'un retour sur une page.
        window.addEventListener('pageshow', function (event) {
            if (!event.persisted) return;

            // Consentement valide : on ne recharge PAS la page.
            // On réapplique simplement l'état (bannière masquée,
            // trackers en cohérence avec les préférences).
            if (hasValidConsent()) {
                const consent = getCookie('cookieConsent');
                const analytics = getCookie('analyticsCookies');

                hideBanner();
                hideModal();
                dispatchConsent(consent, analytics);
                return;
            }

            // Pas de consentement valide : on recharge une seule
            // fois pour purger d'éventuels trackers résiduels du
            // bfcache, puis on évite la boucle de rechargement.
            if (!sessionStorage.getItem('ucb_pageshow_reloaded')) {
                sessionStorage.setItem(
                    'ucb_pageshow_reloaded',
                    '1'
                );
                location.reload();
            }
        });
    }

    // ============================================================
    // DEBUG CONSOLE
    // ============================================================

    function logStatus() {
        const consent = getCookie('cookieConsent');
        const analytics = getCookie('analyticsCookies');
        const performance = getCookie('performanceCookies');

        console.groupCollapsed('🍪 Cookie Banner — État');

        if (!hasValidConsent()) {
            console.log(
                '%c⏳ En attente de consentement',
                'color: orange; font-weight: bold;'
            );

        } else if (consent === 'rejected') {
            console.log(
                '%c🔴 Cookies refusés',
                'color: red; font-weight: bold;'
            );

        } else if (consent === 'all') {
            console.log(
                '%c✅ Tous les cookies acceptés',
                'color: green; font-weight: bold;'
            );

        } else {
            console.log(
                '%c🟡 Consentement personnalisé',
                'color: gold; font-weight: bold;'
            );
        }

        console.log('Consentement :', consent);
        console.log('Version :', getCookie('cookieConsentVersion'));
        console.log('Consentement valide :', hasValidConsent());
        console.log('Analytics :', analytics);
        console.log('Performance :', performance);
        console.log('Vercel Web Analytics :', vercelAnalyticsLoaded);
        console.log('Vercel Speed Insights :', vercelSpeedLoaded);
        console.log('Domaine :', window.location.hostname);
        console.log('Page :', window.location.pathname);

        console.groupEnd();
    }

    // ============================================================
    // INITIALISATION
    // ============================================================

    function init() {
        injectCSS();
        injectHTML();
        bindEvents();

        // Le rechargement lié au bfcache (pageshow) a bien eu
        // lieu : on nettoie le flag pour les prochaines visites.
        sessionStorage.removeItem('ucb_pageshow_reloaded');

        if (hasValidConsent()) {

            const consent = getCookie('cookieConsent');
            const analytics = getCookie('analyticsCookies');

            // Sécurité : bannière et modal masquées si le
            // consentement est valide (retour arrière, bfcache…).
            hideBanner();
            hideModal();

            dispatchConsent(consent, analytics);

            console.log(
                '🍪 Consentement existant restauré'
            );

        } else {

            updateVercelConsent();

            setTimeout(showBanner, 1500);
        }

        logStatus();
    }

    // ============================================================
    // API PUBLIQUE
    // ============================================================

    window.ucbShowBanner = showBanner;
    window.ucbHideBanner = hideBanner;
    window.ucbShowModal = showModal;
    window.ucbHideModal = hideModal;
    window.ucbAccept = acceptAll;
    window.ucbReject = rejectAll;
    window.ucbSave = savePreferences;

    // Compatibilité avec l'ancien système.

    window.acceptCookies = acceptAll;
    window.rejectCookies = rejectAll;
    window.saveCookiePreferences = savePreferences;
    window.showCookieSettings = showModal;
    window.hideCookieSettings = hideModal;

    // ============================================================
    // OUTILS DE DÉBOGAGE
    // ============================================================

    window.debugCookieBanner = {

        show: showBanner,

        hide: hideBanner,

        modal: showModal,

        status: logStatus,

        getConsent: function () {
            return {
                valid: hasValidConsent(),
                consent: getCookie('cookieConsent'),
                version: getCookie('cookieConsentVersion'),
                analytics: getCookie('analyticsCookies'),
                performance: getCookie('performanceCookies')
            };
        },

        reset: function () {
            COOKIE_NAMES.forEach(deleteCookie);

            console.log(
                '🔄 Cookies réinitialisés — rechargement...'
            );

            location.reload();
        }
    };

    // ============================================================
    // LANCEMENT
    // ============================================================

    if (document.readyState === 'loading') {

        document.addEventListener(
            'DOMContentLoaded',
            init,
            { once: true }
        );

    } else {

        init();
    }

})();
