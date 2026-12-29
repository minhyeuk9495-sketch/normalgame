import { supabase } from "../../lib/supabase.js";

export function openRoom({ role, code, name, onStatus,
    onInfo, onStart, onSnapshot }) {
    const me = {
        id: crypto.randomUUID(), role, name,
        guest: "", match: 0, readyFor: 0, doneFor: 0,
        startAt: 0
    };
    let active = true, registered = false, peer = null;
    let match = 0, hostId = "", queue = Promise.resolve();
    const c = supabase.channel("block-relay:" + code, {
        config: {
            presence: { key: me.id },
            broadcast: { self: false, ack: false }
        }
    });
    function fail(message) {
        active = false;
        onStatus(message + " — 퇴장 후 새 방", true);
    }
    function run(fn) {
        queue = queue.then(async () => {
            if (active) await fn();
        }).catch(() => fail("연결 오류"));
        return queue;
    }
    async function track() {
        if (await c.track(me) !== "ok")
            throw Error("track failed");
    }
    async function sync() {
        if (!registered || !active) return;
        const all = Object.values(c.presenceState()).flat();
        if (role === 1 && !me.guest) {
            const guest = all.filter(p => p.role === 2 &&
                typeof p.id === "string").sort(
                    (a, b) => a.id.localeCompare(b.id))[0];
            if (guest) { me.guest = guest.id; await track(); }
        }
        const host = role === 1 ? me : all.find(
            p => p.role === 1 && p.guest === me.id);
        if (!host) {
            if (hostId) { fail("방장 연결 끊김"); return; }
            peer = null;
            onStatus(all.some(p => p.role === 1 && p.guest)
                ? "방 정원 초과" : "방장 대기", false);
            return;
        }
        if (hostId && hostId !== host.id) {
            fail("방장이 바뀌었습니다"); return;
        }
        hostId = host.id;
        const guest = role === 2 ? me : all.find(
            p => p.id === host.guest && p.role === 2);
        if (!guest) {
            if (me.guest) {
                onStatus("2P 접속 대기", false);
                if (match) fail("2P 연결 끊김");
            }
            else onStatus("2P 입장 대기", false);
            peer = null; return;
        }
        peer = role === 1 ? guest : host;
        const next = host.match + 1;
        const finished = host.match === 0 ||
            (host.doneFor === host.match && guest.doneFor === host.match);
        if (role === 1 && finished &&
            host.readyFor === next && guest.readyFor === next) {
            me.match = next;
            me.startAt = Date.now() + 3000;
            await track();
        }
        if (host.match > match) {
            match = host.match;
            onStart(match, host.startAt);
        }
        const canReady = finished && me.readyFor !== host.match + 1
            && (host.match === 0 || host.doneFor === host.match);
        onInfo({
            host: String(host.name).slice(0, 20),
            guest: String(guest.name).slice(0, 20),
            match, canReady
        });
    }
    c.on("presence", { event: "sync" }, () => run(sync))
        .on("broadcast", { event: "snapshot" }, ({ payload }) => {
            if (active && peer && payload?.from === peer.id &&
                payload.match === match && match > 0) onSnapshot(payload);
        }).subscribe(status => {
            if (!active) return;
            if (status === "SUBSCRIBED" && !registered) run(async () => {
                if (registered) return;
                await track(); registered = true; await sync();
            });
            else if (status !== "SUBSCRIBED") fail(status);
        });
    return {
        ready() {
            return run(async () => {
                if (!registered || !peer || (match && me.doneFor !== match)) return;
                me.readyFor = match + 1; await track(); await sync();
            });
        },
        finish() {
            return run(async () => {
                if (!match || me.doneFor === match) return;
                me.doneFor = match; await track(); await sync();
            });
        },
        async send(snapshot) {
            if (!active || !peer || !match) return "error";
            return c.send({
                type: "broadcast", event: "snapshot",
                payload: { ...snapshot, from: me.id, match }
            });
        },
        async leave() { active = false; await supabase.removeChannel(c); }
    };
}