import { topScores } from "./score.js";

const CATEGORY_LABELS = {
    all: "모든 게임",
    arcade: "아케이드",
    puzzle: "퍼즐",
    card: "카드",
};

function initArcadePortal() {
    const searchInput = document.querySelector("#search-input");
    const categoryBtns = document.querySelectorAll(".category-btn");
    const tiles = document.querySelectorAll(".tile");
    const sectionTitle = document.querySelector("#section-title");
    const emptyMessage = document.querySelector("#empty-message");
    const refreshScoresBtn = document.querySelector("#refresh-scores-btn");
    const boardEls = {
        rps: document.querySelector("#board-rps"),
        tetris: document.querySelector("#board-tetris"),
        blackjack: document.querySelector("#board-blackjack"),
    };

    let currentCategory = "all";
    let currentQuery = "";

    function renderBoard(listEl, rows, errorMessage = "") {
        listEl.innerHTML = "";
        if (errorMessage) {
            const li = document.createElement("li");
            li.className = "leaderboard-empty";
            li.textContent = errorMessage;
            listEl.appendChild(li);
            return;
        }
        if (!rows || rows.length === 0) {
            const li = document.createElement("li");
            li.className = "leaderboard-empty";
            li.textContent = "아직 저장된 점수가 없습니다.";
            listEl.appendChild(li);
            return;
        }
        rows.forEach((row) => {
            const li = document.createElement("li");
            const nameSpan = document.createElement("span");
            nameSpan.textContent = row.nickname;
            const scoreStrong = document.createElement("strong");
            scoreStrong.textContent = `${row.score}점`;
            li.append(nameSpan, scoreStrong);
            listEl.appendChild(li);
        });
    }

    async function loadAllLeaderboards() {
        refreshScoresBtn.disabled = true;
        try {
            await Promise.all(
                Object.entries(boardEls).map(async ([game, listEl]) => {
                    try {
                        const rows = await topScores(game);
                        renderBoard(listEl, rows);
                    } catch {
                        renderBoard(listEl, [], "불러오기 실패");
                    }
                })
            );
        } finally {
            refreshScoresBtn.disabled = false;
        }
    }

    function applyFilter() {
        const keyword = currentQuery.trim().toLowerCase();
        let visibleCount = 0;

        tiles.forEach((tile) => {
            const category = tile.dataset.category || "";
            const titleText = (tile.dataset.title || "").toLowerCase();
            const matchesCategory = currentCategory === "all" || category === currentCategory;
            const matchesQuery = !keyword || titleText.includes(keyword);
            const isVisible = matchesCategory && matchesQuery;

            tile.hidden = !isVisible;
            if (isVisible) {
                visibleCount += 1;
            }
        });

        sectionTitle.textContent = CATEGORY_LABELS[currentCategory] || "모든 게임";
        emptyMessage.hidden = visibleCount > 0;
    }

    categoryBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            currentCategory = btn.dataset.category || "all";
            categoryBtns.forEach((item) => {
                item.classList.toggle("active", item === btn);
            });
            refreshScoresBtn.addEventListener("click", loadAllLeaderboards);

    applyFilter();
    loadAllLeaderboards();
        });
    });

    searchInput.addEventListener("input", () => {
        currentQuery = searchInput.value;
        refreshScoresBtn.addEventListener("click", loadAllLeaderboards);

    applyFilter();
    loadAllLeaderboards();
    });

    refreshScoresBtn.addEventListener("click", loadAllLeaderboards);

    applyFilter();
    loadAllLeaderboards();
}

if (typeof document !== "undefined") {
    initArcadePortal();
}
