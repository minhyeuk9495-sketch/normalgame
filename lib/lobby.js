import { supabase } from "./lib/supabase.js";
import { reserve, directory } from "./lib/rooms.js";

const $ = id => document.getElementById(id);
let channel = null, seat = null, busy = false, connected = false;
let sending = false, lastSent = 0, nickname = "";
function status(s) { $("status").textContent = s; }
function controls() {
    const locked = busy || !!seat;
    for (const id of ["create", "join", "nickname", "room", "room-title", "capacity"])
        $(id).disabled = locked;
    $("leave").disabled = !seat || busy;
    $("message").disabled = !connected;
    $("send").disabled = !connected || sending;
    $("ready").disabled = !connected || sending;
}
function line(text) {
    const li = document.createElement("li"); li.textContent = text;
    $("messages").append(li);
    while ($("messages").children.length > 100)
        $("messages").firstElementChild.remove();
    $("messages").scrollTop = $("messages").scrollHeight;
}
function safeName(v) { return typeof v === "string" ? v.slice(0, 20) : "익명"; }
const listing = directory("chat", code => start(false, code), () => busy || !!seat);
async function leave(message = "퇴장 완료") {
    if (busy && !seat) return;
    busy = true; connected = false; controls();
    const c = channel, s = seat; channel = null; seat = null;
    try { if (c) await supabase.removeChannel(c); }
    finally {
        await s?.leave(); busy = false; sending = false; lastSent = 0;
        $("members").replaceChildren(); $("messages").replaceChildren();
        $("member-count").textContent = "접속자 0명";
        $("room-info").textContent = "현재 방: -"; $("message").value = "";
        status(message); controls(); listing.refresh();
    }
}
async function start(create, code = $("room").value.trim().toLowerCase()) {
    if (busy || seat) return;
    if (!window.isSecureContext) { status("localhost 또는 HTTPS에서 실행하세요."); return; }
    nickname = $("nickname").value.trim();
    const title = $("room-title").value.trim();
    const capacity = Number($("capacity").value);
    if (!nickname || nickname.length > 20 ||
        (create ? (!title || title.length > 30 || !Number.isInteger(capacity) ||
            capacity < 2 || capacity > 20) : !/^[0-9a-f]{8}$/.test(code))) {
        status("별명, 방 이름, 정원 또는 8자리 코드를 확인하세요."); return;
    }
    busy = true; controls();
    try {
        seat = await reserve("chat", { create, code, title, capacity });
        $("room").value = seat.code;
        $("room-info").textContent = "방 코드 " + seat.code + " / 정원 " + seat.capacity;
        seat.keepAlive(() => { leave("방 종료 또는 연결 만료 — 다시 입장하세요."); });
        const c = supabase.channel("arcade:" + seat.code, {
            config: {
                presence: { key: crypto.randomUUID() },
                broadcast: { self: true, ack: true }
            }
        });
        channel = c; status("실시간 연결 중...");
        c.on("presence", { event: "sync" }, () => {
            if (channel !== c) return;
            const members = Object.values(c.presenceState()).flat();
            $("member-count").textContent = "접속자 " + members.length +
                "/" + (seat?.capacity ?? "-") + "명";
            $("members").replaceChildren(...members.map(m => {
                const li = document.createElement("li");
                li.textContent = safeName(m.nickname); return li;
            }));
        }).on("broadcast", { event: "chat" }, ({ payload }) => {
            if (channel === c && connected && typeof payload?.text === "string")
                line(safeName(payload.nickname) + ": " + payload.text.slice(0, 200));
        }).on("broadcast", { event: "ready" }, ({ payload }) => {
            if (channel === c && connected) line("🎮 " + safeName(payload?.nickname) + " 준비 완료");
        }).subscribe(async state => {
            if (channel !== c) return;
            if (state !== "SUBSCRIBED") { await leave("연결 실패: " + state); return; }
            try {
                if (await c.track({ nickname }) !== "ok") throw Error("접속자 등록 실패");
                if (channel !== c) return;
                connected = true; status("입장 완료"); controls();
            } catch (e) { if (channel === c) await leave(e.message); }
        });
    } catch (e) { if (seat) await leave(e.message); else status(e.message); }
    finally { busy = false; controls(); }
}
async function send(event, text = "") {
    if (!connected || !channel || sending) return;
    if (Date.now() - lastSent < 3000) { status("3초 후 다시 전송하세요."); return; }
    const c = channel; sending = true; lastSent = Date.now(); controls();
    try {
        const result = await c.send({ type: "broadcast", event, payload: { nickname, text } });
        if (channel !== c) return;
        if (result === "ok" && event === "chat" && $("message").value.trim() === text)
            $("message").value = "";
        status(result === "ok" ? "전송 요청 확인" : "전송 실패 또는 지연");
    } catch { if (channel === c) status("전송 오류"); }
    finally { if (channel === c) { sending = false; controls(); } }
}
$("create").onclick = () => start(true);
$("join-form").onsubmit = e => { e.preventDefault(); start(false); };
$("chat-form").onsubmit = e => {
    e.preventDefault(); const text = $("message").value.trim();
    if (!text) return;
    if (text.length > 200) { status("메시지는 최대 200자입니다."); return; }
    send("chat", text);
};
$("ready").onclick = () => send("ready");
$("leave").onclick = () => leave();
controls();