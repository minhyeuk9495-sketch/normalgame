import { supabase } from "../lib/supabase.js";
import { currentUser, saveProfile } from "../lib/auth.js";
const $ = id => document.getElementById(id);
async function init() {
    const user = await currentUser();
    if (!user) { location.replace("login.html"); return; }
    const { data: p, error } = await supabase
        .from("edu_member_profiles").select("login_id,display_name,birth_date")
        .eq("id", user.id).maybeSingle();
    if (error) { $("status").textContent = "조회 실패"; return; }
    const id = user.email?.split("@")[0];
    $("id").value = p?.login_id ?? id;
    $("name").value = p?.display_name ?? "";
    $("birth").value = p?.birth_date ?? "";
    $("birth").readOnly = !!p;
    $("profile").hidden = false;
    $("status").textContent = p ? "내 프로필" : "가입 정보를 완료하세요.";
    $("profile").onsubmit = async e => {
        e.preventDefault();
        const button = e.target.querySelector("button");
        button.disabled = true;
        try {
            const name = $("name").value.trim();
            if (!name) throw Error("이름을 입력하세요.");
            if (!p) {
                await saveProfile(user, id, name, $("birth").value);
                location.reload();
            } else {
                const { error } = await supabase.from("edu_member_profiles")
                    .update({ display_name: name }).eq("id", user.id);
                if (error) throw error;
                $("status").textContent = "저장 완료";
            }
        } catch { $("status").textContent = "저장 실패. 다시 확인하세요."; }
        finally { button.disabled = false; }
    };
}
init();