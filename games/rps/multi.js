import { supabase } from "../../lib/supabase.js";
import { reserve, directory } from "../../lib/rooms.js";

const $ = id => document.getElementById(id);
const buttons = [...document.querySelectorAll("[data-choice]")];
const labels = { rock: "바위", paper: "보", scissors: "가위" };
const beats = { rock: "scissors", scissors: "paper", paper: "rock" };
const MAX = 5;
let channel, room, me, hostId;
let active = false, registered = false, allowed = -1;
let queue = Promise.resolve();
const secrets = [];
let seat, busy = false, closed = false, peerId = "";
let remoteMoves = [], remoteSeq = 0, outSeq = 0;
let sending = false, finishedAt = 0, timer;
const listing = directory("rps", code => start(2, code),
    () => busy || !!seat || closed);

function setAllowed(i = -1) {
    allowed = i;
    buttons.forEach(b => b.disabled = i < 0);
}
function say(s) { $("status").textContent = s; }
function stop(s) {
    active = false;
    setAllowed();
    say(s + " — 퇴장 후 새 방에서 시작하세요.");
    closed = true; clearInterval(timer);
    const c = channel, slot = seat; channel = null; seat = null;
    void (async () => {
        try { if (c) await supabase.removeChannel(c); }
        finally { await slot?.leave(); }
    })().catch(() => { });
}
function enqueue(fn) {
    queue = queue.then(async () => {
        if (active) await fn();
    }).catch(() => stop("연결 또는 데이터 오류"));
}
function validChoice(v) {
    return Object.hasOwn(labels, v);
}
async function hash(id, i, choice, nonce) {
    const text = [room, id, i, choice, nonce].join("|");
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest),
        v => v.toString(16).padStart(2, "0")).join("");
}
async function publishPresence() {
    if (!active) throw Error("disconnected");
    const { id, role, name, opponent } = me;
    const result = await channel.track({ id, role, name, opponent: opponent || "" });
    if (result !== "ok") throw Error("track failed");
}
async function sendSnapshot() {
    if (!active || !registered || !peerId || !me.moves.length || sending ||
        (finishedAt && Date.now() - finishedAt > 12000)) return;
    sending = true;
    try {
        await channel.send({
            type: "broadcast", event: "round-state",
            payload: { sender: me.id, seq: ++outSeq, moves: me.moves }
        });
    }
    catch {/* 다음 스냅샷으로 복구를 시도한다. */ }
    finally { sending = false; }
}
function validMoves(moves) {
    return Array.isArray(moves) && moves.length <= MAX && moves.every(m =>
        m && typeof m.commit === "string" && /^[a-f0-9]{64}$/.test(m.commit) &&
        (m.choice === undefined || (validChoice(m.choice) &&
            typeof m.nonce === "string" && m.nonce.length === 36)));
}
async function verified(player, i) {
    const move = player.moves?.[i];
    if (!move || !validChoice(move.choice) ||
        typeof move.nonce !== "string") return false;
    return move.commit === await hash(
        player.id, i, move.choice, move.nonce);
}
function name(p) {
    return typeof p?.name === "string" ? p.name.slice(0, 20) : "-";
}

async function reconcile() {
    if (!registered || !active) return;
    setAllowed();
    const all = Object.values(channel.presenceState()).flat()
        .filter(p => p && typeof p.id === "string" &&
            (p.role === 1 || p.role === 2));
    // 방장(1P)이 한 명의 2P를 지정한다.
    if (me.role === 1 && !me.opponent) {
        const candidate = all.filter(p => p.role === 2)
            .sort((a, b) => a.id.localeCompare(b.id))[0];
        if (candidate) {
            me.opponent = candidate.id;
            await publishPresence();
        }
    }
    const host = me.role === 1 ? me :
        all.find(p => p.role === 1 && p.opponent === me.id);
    if (!host) {
        if (hostId) { stop("방장 연결 끊김"); return; }
        say(all.some(p => p.role === 1 && p.opponent)
            ? "이미 다른 2P가 입장했습니다."
            : "1P의 입장 승인을 기다립니다.");
        return;
    }
    if (hostId && hostId !== host.id) {
        stop("방장이 변경되었습니다."); return;
    }
    hostId = host.id;
    const guest = me.role === 2 ? me :
        all.find(p => p.role === 2 && p.id === host.opponent);
    $("p1").textContent = "1P · " + name(host);
    $("p2").textContent = "2P · " + name(guest);
    if (!guest) {
        if (peerId) { stop("2P 연결 끊김"); return; }
        say(host.opponent ? "2P 연결 대기" : "2P를 기다립니다.");
        return;
    }
    const other = me.role === 1 ? guest : host;
    if (peerId && peerId !== other.id) { stop("상대가 변경되었습니다."); return; }
    peerId = other.id;
    const h = { ...host, moves: me.role === 1 ? me.moves : remoteMoves };
    const g = { ...guest, moves: me.role === 2 ? me.moves : remoteMoves };

    // 양쪽의 공개 선택을 검증하여 점수와 기록을 다시 계산한다.
    let s1 = 0, s2 = 0, i = 0;
    const history = [];
    for (; i < MAX; i++) {
        const a = h.moves?.[i], b = g.moves?.[i];
        if (!a?.choice || !b?.choice) break;
        if (!(await verified(h, i)) || !(await verified(g, i))) {
            stop("선택 검증 실패"); return;
        }
        const w = a.choice === b.choice ? 0 :
            beats[a.choice] === b.choice ? 1 : 2;
        if (w === 1) s1++;
        if (w === 2) s2++;
        history.push((i + 1) + "라운드: " +
            labels[a.choice] + " / " + labels[b.choice] +
            " → " + (w ? w + "P 승리" : "무승부"));
    }
    $("s1").textContent = s1;
    $("s2").textContent = s2;
    $("history").replaceChildren(...history.map(t => {
        const li = document.createElement("li");
        li.textContent = t; return li;
    }));
    $("round").textContent = "라운드 " + Math.min(i + 1, MAX) + " / " + MAX;
    if (i === MAX) {
        if (!finishedAt) finishedAt = Date.now();
        say("5라운드 완료");
        $("result").textContent = s1 === s2 ? "최종 무승부" :
            (s1 > s2 ? "1P" : "2P") + " 최종 승리!";
        return;
    }
    $("result").textContent = history.at(-1) || "첫 라운드 시작";
    const mine = me.moves[i], theirs = remoteMoves[i];

    // 두 사람 모두 해시를 등록해야 실제 선택을 공개한다.
    if (mine?.commit && theirs?.commit && !mine.choice) {
        if (!secrets[i]) { stop("내 선택 정보가 없습니다."); return; }
        me.moves[i] = { ...mine, ...secrets[i] };
        void sendSnapshot();
        // 상대의 다음 스냅샷 수신 시 결과를 다시 계산한다.
        say("두 선택 공개 중...");
        return;
    }
    if (mine?.commit) {
        say("내 선택 완료 — 상대방을 기다립니다.");
    } else {
        say(theirs?.commit ? "상대 선택 완료 — 내 선택을 고르세요."
            : "가위, 바위, 보 중 하나를 고르세요.");
        setAllowed(i);
    }
}

async function start(role, code = $("room").value.trim().toLowerCase()) {
    if (channel || busy || seat || closed) return;
    if (!window.isSecureContext || !crypto.subtle) {
        say("localhost 또는 HTTPS에서 실행하세요."); return;
    }
    const nickname = $("name").value.trim();
    if (!nickname || nickname.length > 20) {
        say("별명을 1~20자로 입력하세요."); return;
    }
    const title = $("room-title").value.trim();
    if (role === 1 ? (!title || title.length > 30) : !/^[a-f0-9]{8}$/.test(code)) {
        say("방 이름 또는 1P의 방 코드 8자리를 입력하세요."); return;
    }
    busy = true;
    const fields = ["create", "join", "name", "room", "room-title"];
    fields.forEach(id => $(id).disabled = true);
    try {
        seat = await reserve("rps", { create: role === 1, code, title, capacity: 2 });
        room = seat.code;
        seat.keepAlive(() => stop("방 종료 또는 예약 만료"));
    } catch (e) {
        say(e.message); fields.forEach(id => $(id).disabled = false);
        busy = false; listing.refresh(); return;
    }
    busy = false;
    me = { id: crypto.randomUUID(), role, name: nickname, moves: [] };
    $("code").textContent = "방 코드: " + room;
    $("room").value = room;
    for (const id of ["create", "join", "name", "room", "room-title"])
        $(id).disabled = true;
    $("leave").disabled = false;
    active = true;
    say("연결 중...");
    channel = supabase.channel("rps:" + room, {
        config: { presence: { key: me.id }, broadcast: { self: false, ack: false } }
    });
    channel.on("presence", { event: "sync" }, () => {
        enqueue(reconcile);
    }).on("broadcast", { event: "round-state" }, ({ payload: p }) => {
        if (!active || !peerId || p?.sender !== peerId ||
            !Number.isInteger(p.seq) || p.seq <= remoteSeq || !validMoves(p.moves)) return;
        remoteSeq = p.seq; remoteMoves = p.moves; enqueue(reconcile);
    }).subscribe(status => {
        if (!active) return;
        if (status === "SUBSCRIBED" && !registered) {
            enqueue(async () => {
                if (registered) return;
                await publishPresence();
                registered = true;
                timer = setInterval(sendSnapshot, 1000);
                await reconcile();
            });
        } else if (status !== "SUBSCRIBED") {
            stop("연결 상태: " + status);
        }
    });
}

buttons.forEach(button => button.addEventListener("click", () => {
    const i = allowed, choice = button.dataset.choice;
    if (i < 0 || !active || !validChoice(choice)) return;
    setAllowed();
    enqueue(async () => {
        if (me.moves[i]) return;
        const nonce = crypto.randomUUID();
        secrets[i] = { choice, nonce };
        me.moves[i] = { commit: await hash(me.id, i, choice, nonce) };
        void sendSnapshot();
        await reconcile();
    });
}));
$("create").onclick = () => start(1);
$("join").onclick = () => start(2);
$("leave").onclick = async () => {
    active = false;
    setAllowed();
    $("leave").disabled = true;
    clearInterval(timer); listing.stop();
    try { if (channel) await supabase.removeChannel(channel); }
    finally { await seat?.leave(); location.reload(); }
};
