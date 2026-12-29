import { supabase } from "./supabase.js";

async function call(action, kind, code = "", title = "", capacity = 2, token = null) {
    const { data, error } = await supabase.rpc("edu_room_action", {
        p_action: action, p_kind: kind, p_code: code, p_title: title,
        p_capacity: capacity, p_token: token
    });
    if (error) throw new Error(error.message);
    return data;
}
export const roomList = kind => call("list", kind);
export async function reserve(kind, { create = false, code = "", title = "", capacity = 2 } = {}) {
    // 비밀번호처럼 사용한다. URL, 채널 메시지, 콘솔에 출력하지 않는다.
    const token = crypto.randomUUID();
    const data = await call(create ? "create" : "join", kind, code, title, capacity, token);
    let closed = false, timer, renewing = false;
    return {
        ...data,
        keepAlive(onLost) {
            if (closed || timer) return;
            timer = setInterval(async () => {
                if (closed || renewing) return;
                renewing = true;
                try { await call("renew", kind, data.code, "", 2, token); }
                catch (e) {
                    if (!closed) { clearInterval(timer); onLost(e); }
                } finally { renewing = false; }
            }, 30000);
        },
        async leave() {
            if (closed) return;
            closed = true; clearInterval(timer);
            try { await call("leave", kind, data.code, "", 2, token); }
            catch {/* 서버에서 120초 후 만료 처리 */ }
        }
    };
}
export function directory(kind, onJoin, isBusy) {
    const list = document.getElementById("room-list");
    const status = document.getElementById("room-list-status");
    let loading = false;
    async function refresh() {
        if (loading || isBusy()) return;
        loading = true;
        try {
            const rawRooms = await roomList(kind);
            const rooms = Array.isArray(rawRooms) ? rawRooms : [];
            if (isBusy()) return;
            list.replaceChildren();
            status.textContent = rooms.length ? "방을 선택하세요." : "대기방이 없습니다. 새 방을 만드세요.";
            for (const r of rooms) {
                const li = document.createElement("li");
                const label = document.createElement("span");
                const full = r.sealed || r.occupied >= r.capacity;
                label.textContent = r.title + " · " + r.occupied + "/" + r.capacity +
                    (full ? " · 입장 마감" : " · 입장 가능");
                const button = document.createElement("button");
                button.type = "button"; button.textContent = full ? "마감" : "입장";
                button.disabled = full;
                button.onclick = () => { if (!isBusy()) onJoin(r.code); };
                li.append(label, " ", button); list.append(li);
            }
        } catch (e) { status.textContent = "목록 조회 실패: " + e.message; }
        finally { loading = false; }
    }
    document.getElementById("room-refresh").onclick = refresh;
    const timer = setInterval(refresh, 10000);
    refresh();
    return { refresh, stop: () => clearInterval(timer) };
}
