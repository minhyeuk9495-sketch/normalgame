import { openRoom } from "./room.js";
const $ = id => document.getElementById(id);
let room;
function enter(role) {
    if (room) return;
    const name = $("name").value.trim();
    const code = role === 1 ? crypto.randomUUID().replaceAll("-", "").slice(0, 8)
        : $("code").value.trim().toLowerCase();
    if (!name || name.length > 20 || !/^[a-f0-9]{8}$/.test(code)) {
        $("status").textContent = "별명과 방 코드를 확인하세요."; return;
    }
    $("code").value = code;
    ["create", "join", "name", "code"].forEach(id => $(id).disabled = true);
    $("leave").disabled = false;
    room = openRoom({
        role, code, name,
        onStatus: (s, fatal) => {
            $("status").textContent = s; $("ready").disabled = true;
        },
        onInfo: info => {
            $("players").textContent = "1P " + info.host + " / 2P " + info.guest;
            $("ready").disabled = !info.canReady;
            $("status").textContent = "참가자 확인 / 준비 버튼을 누르세요.";
        },
        onStart: () => { $("result").textContent = "두 사람 준비 완료! 52장 진행"; },
        onSnapshot: () => { }
    });
}
$("create").onclick = () => enter(1);
$("join").onclick = () => enter(2);
$("ready").onclick = () => { $("ready").disabled = true; room?.ready(); };
$("leave").onclick = async () => {
    try { await room?.leave(); }
    finally { location.reload(); }
};