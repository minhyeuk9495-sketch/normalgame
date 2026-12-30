import { supabase } from "./supabase.js";

export function normalizeId(id) {
    const v = String(id ?? "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(v)) {
        throw new Error("ID는 영문 소문자·숫자·밑줄 3~20자로 입력하세요.");
    }
    return v;
}

export const accountEmail = id => `${normalizeId(id)}@arcade.example.com`;

export async function signUp(id, password) {
    if (typeof password !== "string" || password.length < 12) {
        throw new Error("비밀번호는 12자 이상 입력하세요.");
    }
    const normalized = normalizeId(id);
    const { data, error } = await supabase.auth.signUp({
        email: `${normalized}@arcade.example.com`,
        password,
    });
    if (error) throw new Error(error.message);
    if (!data.session || !data.user) {
        throw new Error("실습 프로젝트 인증 설정(이메일 확인 비활성화)을 확인하세요.");
    }
    return data.user;
}

export async function saveProfile(user, id, name, birth) {
    const displayName = String(name ?? "").trim();
    if (!displayName || displayName.length > 20) {
        throw new Error("이름은 1~20자로 입력하세요.");
    }
    const { error } = await supabase
        .from("edu_member_profiles")
        .insert({
            id: user.id,
            login_id: normalizeId(id),
            display_name: displayName,
            // 생년월일은 가상 정보이며 형식·날짜·연령 검증 없이 그대로 저장
            birth_date: String(birth ?? ""),
        });
    if (error) throw new Error(error.message);
}

export async function signIn(id, password) {
    const normalized = normalizeId(id);
    if (typeof password !== "string" || !password) {
        throw new Error("비밀번호를 입력하세요.");
    }
    const { data, error } = await supabase.auth.signInWithPassword({
        email: `${normalized}@arcade.example.com`,
        password,
    });
    if (error) throw new Error(error.message);
    return data;
}

export async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw new Error(error.message);
}

export async function getSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error(error.message);
    return data.session ?? null;
}

export async function getCurrentUser() {
    const session = await getSession();
    return session?.user ?? null;
}

export async function getMyProfile() {
    const user = await getCurrentUser();
    if (!user) return null;
    const { data, error } = await supabase
        .from("edu_member_profiles")
        .select("id, login_id, display_name, birth_date, created_at")
        .eq("id", user.id)
        .maybeSingle();
    if (error) throw new Error(error.message);
    return data ?? null;
}

export function onAuthChange(callback) {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        callback(session ?? null);
    });
    return () => data.subscription.unsubscribe();
}
export async function login(id, password) {
    const { data, error } =
        await supabase.auth.signInWithPassword({
            email: accountEmail(id), password
        });
    if (error || !data.session)
        throw Error("ID 또는 비밀번호를 확인하세요.");
    return data.user;
}
export async function logout() {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw Error("로그아웃 실패. 다시 시도하세요.");
}
export async function currentUser() {
    const { data, error } = await supabase.auth.getUser();
    return error ? null : data.user;
}