import { topScores } from "./score.js";

const game = document.querySelector("#game");
const list = document.querySelector("#list");
const status = document.querySelector("#status");
const refreshBtn = document.querySelector("#refresh");

let request = 0;

function setStatus(state, message) {
    status.dataset.state = state;
    status.textContent = message;
}

function createRankingItem(rank, row) {
    const li = document.createElement("li");
    li.className = "ranking-item";

    const left = document.createElement("div");
    left.className = "ranking-item-left";

    const badge = document.createElement("span");
    badge.className = "rank-badge";
    badge.textContent = String(rank);

    const name = document.createElement("span");
    name.className = "rank-name";
    name.textContent = row.nickname;

    left.append(badge, name);

    const score = document.createElement("strong");
    score.className = "rank-score";
    score.textContent = `${row.score}점`;

    li.append(left, score);
    return li;
}

async function load() {
    const id = ++request;
    list.replaceChildren();
    list.setAttribute("aria-busy", "true");
    refreshBtn.disabled = true;
    setStatus("loading", "랭킹을 불러오는 중입니다...");

    try {
        const rows = await topScores(game.value);
        if (id !== request) return;

        rows.forEach((row, index) => {
            list.append(createRankingItem(index + 1, row));
        });

        if (rows.length === 0) {
            setStatus("empty", "아직 등록된 기록이 없습니다.");
        } else {
            setStatus("success", "");
        }
    } catch (e) {
        if (id === request) {
            setStatus("error", `조회 실패: ${e?.message || "알 수 없는 오류"}`);
        }
    } finally {
        if (id === request) {
            list.removeAttribute("aria-busy");
            refreshBtn.disabled = false;
        }
    }
}

game.addEventListener("change", load);
refreshBtn.addEventListener("click", load);
load();
