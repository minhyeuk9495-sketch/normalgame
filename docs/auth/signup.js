import { supabase } from "../lib/supabase.js";
import { normalizeId, signUp, saveProfile } from "../lib/auth.js";
const $ = id => document.getElementById(id);
$("signup").onsubmit = async e => {
    e.preventDefault();
    const button = e.target.querySelector("button");
    button.disabled = true;
    let created = false;
    try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error || session) {
            $("status").textContent = session
                ? "기존 계정에서 먼저 로그아웃하세요."
                : "인증 상태를 확인할 수 없습니다.";
            return;
        }
        const id = normalizeId($("id").value);
        const name = $("name").value.trim();
        const birth = $("birth").value;
        const password = $("password").value;
        if (!name || name.length > 20 || !birth || password.length < 12)
            throw Error("네 항목과 비밀번호 길이를 확인하세요.");
        const user = await signUp(id, password);
        created = true;
        $("password").value = "";
        $("receipt").hidden = false;
        $("signup").hidden = true;
        await saveProfile(user, id, name, birth);
        const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
        $("status").textContent = signOutError
            ? "가입 완료. 로그아웃을 다시 시도하세요."
            : "가입 완료! ID와 비밀번호로 로그인하세요.";
    } catch {
        $("status").textContent = created
            ? "계정은 생성되었습니다. 마이페이지에서 프로필을 완료하세요."
            : "가입 실패: ID·비밀번호·네트워크·인증 설정을 확인하세요.";
    } finally {
        $("password").value = "";
        if (!created) button.disabled = false;
    }
};