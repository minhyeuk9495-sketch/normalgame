import { normalizeId, signUp, saveProfile, getSession } from "../lib/auth.js";

const $ = id => document.getElementById(id);

function setStatus(message, type = "") {
    const el = $("status");
    el.textContent = message;
    el.className = type ? `status ${type}` : "status";
}

function initPasswordToggle() {
    const input = $("password");
    const btn = $("toggle-password");
    if (!input || !btn) return;
    btn.addEventListener("click", () => {
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.textContent = show ? "숨기기" : "보기";
        btn.setAttribute("aria-pressed", String(show));
    });
}

async function checkAutoLogin() {
    try {
        const session = await getSession();
        if (session) {
            $("signup").hidden = true;
            $("receipt").hidden = false;
            setStatus("이미 자동 로그인된 상태입니다.", "success");
        }
    } catch {
        // 초기 확인 실패 시 가입 폼 유지
    }
}

function mapSignupError(err) {
    const msg = String(err?.message || "").toLowerCase();
    if (msg.includes("already registered") || msg.includes("already exists") || msg.includes("duplicate")) {
        return "이미 사용 중인 ID입니다.";
    }
    if (msg.includes("password")) {
        return "비밀번호는 12자 이상이어야 합니다.";
    }
    return err?.message || "가입 실패: 입력값·네트워크·인증 설정을 확인하세요.";
}

initPasswordToggle();
checkAutoLogin();

$("signup").addEventListener("submit", async e => {
    e.preventDefault();
    const button = $("submit-btn");
    button.disabled = true;
    setStatus("");
    let created = false;

    try {
        const existingSession = await getSession();
        if (existingSession) {
            $("signup").hidden = true;
            $("receipt").hidden = false;
            setStatus("이미 로그인된 상태입니다. 홈이나 마이페이지로 이동하세요.", "success");
            return;
        }

        const id = normalizeId($("id").value);
        const name = $("name").value.trim();
        const birth = $("birth").value;
        const password = $("password").value;

        if (!name || name.length > 20) {
            throw new Error("이름은 1~20자로 입력하세요.");
        }
        if (password.length < 12) {
            throw new Error("비밀번호는 12자 이상 입력하세요.");
        }

        const user = await signUp(id, password);
        created = true;
        $("password").value = "";
        $("signup").hidden = true;
        $("receipt").hidden = false;

        await saveProfile(user, id, name, birth);
        setStatus("가입 완료! 자동 로그인되었습니다. 오락실 홈 또는 로그인 화면으로 이동할 수 있습니다.", "success");
    } catch (err) {
        if (created) {
            $("receipt").hidden = false;
            setStatus("계정은 생성되었으나 프로필 저장에 실패했습니다. 마이페이지에서 프로필을 완료하세요.", "error");
        } else {
            setStatus(mapSignupError(err), "error");
        }
    } finally {
        $("password").value = "";
        if (!created) button.disabled = false;
    }
});
