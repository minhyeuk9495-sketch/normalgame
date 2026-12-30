import { getSession, getMyProfile, signOut, onAuthChange } from "./auth.js";

let isAuthenticated = false;
let isRendering = false;
let pendingRender = false;

function setHidden(el, hidden) {
    if (el) el.hidden = hidden;
}

function hideGuardNotice() {
    const notice = document.getElementById("member-guard-notice");
    const textEl = document.getElementById("member-guard-text");
    if (notice) notice.hidden = true;
    if (textEl) textEl.textContent = "";
}

function showGuardNotice(menuLabel) {
    const notice = document.getElementById("member-guard-notice");
    const textEl = document.getElementById("member-guard-text");
    if (!notice || !textEl) return;
    const label = menuLabel || "해당 메뉴";
    textEl.textContent = `${label}은(는) 회원 전용 메뉴입니다. 먼저 로그인하세요. (DB 접근 제한은 다음 장 정책에서 연동 예정)`;
    notice.hidden = false;
    notice.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function updateProtectedLinks(loggedIn) {
    const protectedLinks = document.querySelectorAll("[data-requires-auth='true']");
    protectedLinks.forEach(link => {
        if (loggedIn) {
            link.removeAttribute("aria-disabled");
        } else {
            link.setAttribute("aria-disabled", "true");
        }
    });
}

async function renderMemberNav() {
    if (isRendering) {
        pendingRender = true;
        return;
    }
    isRendering = true;

    const guestEls = document.querySelectorAll(".member-guest");
    const userEls = document.querySelectorAll(".member-user");
    const badgeEl = document.getElementById("member-badge");

    try {
        const session = await getSession();
        if (!session) {
            isAuthenticated = false;
            guestEls.forEach(el => setHidden(el, false));
            userEls.forEach(el => setHidden(el, true));
            if (badgeEl) {
                badgeEl.textContent = "";
                badgeEl.hidden = true;
            }
            updateProtectedLinks(false);
            return;
        }

        isAuthenticated = true;
        hideGuardNotice();

        let label = "회원";
        try {
            const profile = await getMyProfile();
            if (profile?.display_name) {
                label = profile.display_name;
            } else if (profile?.login_id) {
                label = profile.login_id;
            } else if (session.user?.email) {
                label = session.user.email.split("@")[0];
            }
        } catch {
            if (session.user?.email) {
                label = session.user.email.split("@")[0];
            }
        }

        guestEls.forEach(el => setHidden(el, true));
        userEls.forEach(el => setHidden(el, false));
        if (badgeEl) {
            badgeEl.textContent = `${label}님`;
            badgeEl.hidden = false;
        }
        updateProtectedLinks(true);
    } catch {
        isAuthenticated = false;
        guestEls.forEach(el => setHidden(el, false));
        userEls.forEach(el => setHidden(el, true));
        if (badgeEl) badgeEl.hidden = true;
        updateProtectedLinks(false);
    } finally {
        isRendering = false;
        if (pendingRender) {
            pendingRender = false;
            renderMemberNav();
        }
    }
}

function initProtectedMenuGuard() {
    document.addEventListener("click", e => {
        const target = e.target?.closest?.("[data-requires-auth='true']");
        if (!target || isAuthenticated) return;
        e.preventDefault();
        showGuardNotice(target.dataset.menuLabel || target.textContent.trim());
    });
}

function initMemberNav() {
    const logoutBtn = document.getElementById("member-logout-btn");
    if (logoutBtn) {
        logoutBtn.addEventListener("click", async () => {
            logoutBtn.disabled = true;
            try {
                await signOut();
            } finally {
                logoutBtn.disabled = false;
                await renderMemberNav();
            }
        });
    }

    initProtectedMenuGuard();
    onAuthChange(() => {
        renderMemberNav();
    });
    window.addEventListener("pageshow", () => {
        renderMemberNav();
    });
    window.addEventListener("focus", () => {
        renderMemberNav();
    });
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
            renderMemberNav();
        }
    });

    renderMemberNav();
}

if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initMemberNav);
    } else {
        initMemberNav();
    }
}
