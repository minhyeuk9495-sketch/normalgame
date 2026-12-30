import { getSession, getMyProfile, signOut, onAuthChange } from "./auth.js";

function setHidden(el, hidden) {
    if (el) el.hidden = hidden;
}

async function renderMemberNav() {
    const guestEls = document.querySelectorAll(".member-guest");
    const userEls = document.querySelectorAll(".member-user");
    const badgeEl = document.getElementById("member-badge");

    try {
        const session = await getSession();
        if (!session) {
            guestEls.forEach(el => setHidden(el, false));
            userEls.forEach(el => setHidden(el, true));
            if (badgeEl) {
                badgeEl.textContent = "";
                badgeEl.hidden = true;
            }
            return;
        }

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
    } catch {
        guestEls.forEach(el => setHidden(el, false));
        userEls.forEach(el => setHidden(el, true));
        if (badgeEl) badgeEl.hidden = true;
    }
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

    onAuthChange(() => {
        renderMemberNav();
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
