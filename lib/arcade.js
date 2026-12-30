import { topScores } from "./score.js";
import { supabase } from "./supabase.js";

const CATEGORY_LABELS = {
    all: "모든 게임",
    arcade: "아케이드",
    puzzle: "퍼즐",
    card: "카드",
};

function initArcadePortal() {
    const searchInput = document.querySelector("#search-input");
    const categoryBtns = document.querySelectorAll(".category-btn");
    const gameCards = document.querySelectorAll(".game-card");
    const sectionTitle = document.querySelector("#section-title");
    const emptyMessage = document.querySelector("#empty-message");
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
            li.textContent = "기록 없음";
            listEl.appendChild(li);
            return;
        }
        rows.forEach((row, index) => {
            const li = document.createElement("li");

            const left = document.createElement("div");
            left.className = "tile-rank-left";

            const num = document.createElement("span");
            num.className = "tile-rank-num";
            num.textContent = String(index + 1);

            const nameSpan = document.createElement("span");
            nameSpan.className = "tile-rank-name";
            nameSpan.textContent = row.nickname;

            left.append(num, nameSpan);

            const scoreStrong = document.createElement("strong");
            scoreStrong.className = "tile-rank-score";
            scoreStrong.textContent = `${row.score}점`;

            li.append(left, scoreStrong);
            listEl.appendChild(li);
        });
    }

    async function loadBoard(game) {
        const listEl = boardEls[game];
        if (!listEl) return;
        try {
            const rows = await topScores(game);
            renderBoard(listEl, rows);
        } catch {
            renderBoard(listEl, [], "불러오기 실패");
        }
    }

    async function loadAllLeaderboards() {
        await Promise.all(Object.keys(boardEls).map((game) => loadBoard(game)));
    }

    function applyFilter() {
        const keyword = currentQuery.trim().toLowerCase();
        let visibleCount = 0;

        gameCards.forEach((card) => {
            const category = card.dataset.category || "";
            const titleText = (card.dataset.title || "").toLowerCase();
            const matchesCategory = currentCategory === "all" || category === currentCategory;
            const matchesQuery = !keyword || titleText.includes(keyword);
            const isVisible = matchesCategory && matchesQuery;

            card.hidden = !isVisible;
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
            supabase
        .channel("portal-scores-live")
        .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "scores" },
            (payload) => {
                const changedGame = payload?.new?.game || payload?.old?.game;
                if (changedGame && boardEls[changedGame]) {
                    loadBoard(changedGame);
                } else {
                    loadAllLeaderboards();
                }
            }
        )
        .subscribe();

    window.addEventListener("focus", loadAllLeaderboards);
    window.addEventListener("pageshow", loadAllLeaderboards);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
            loadAllLeaderboards();
        }
    });
    setInterval(() => {
        if (!document.hidden) {
            loadAllLeaderboards();
        }
    }, 10000);

    applyFilter();
    loadAllLeaderboards();
        });
    });

    searchInput.addEventListener("input", () => {
        currentQuery = searchInput.value;
        supabase
        .channel("portal-scores-live")
        .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "scores" },
            (payload) => {
                const changedGame = payload?.new?.game || payload?.old?.game;
                if (changedGame && boardEls[changedGame]) {
                    loadBoard(changedGame);
                } else {
                    loadAllLeaderboards();
                }
            }
        )
        .subscribe();

    window.addEventListener("focus", loadAllLeaderboards);
    window.addEventListener("pageshow", loadAllLeaderboards);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
            loadAllLeaderboards();
        }
    });
    setInterval(() => {
        if (!document.hidden) {
            loadAllLeaderboards();
        }
    }, 10000);

    applyFilter();
    loadAllLeaderboards();
    });

    supabase
        .channel("portal-scores-live")
        .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "scores" },
            (payload) => {
                const changedGame = payload?.new?.game || payload?.old?.game;
                if (changedGame && boardEls[changedGame]) {
                    loadBoard(changedGame);
                } else {
                    loadAllLeaderboards();
                }
            }
        )
        .subscribe();

    window.addEventListener("focus", loadAllLeaderboards);
    window.addEventListener("pageshow", loadAllLeaderboards);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
            loadAllLeaderboards();
        }
    });
    setInterval(() => {
        if (!document.hidden) {
            loadAllLeaderboards();
        }
    }, 10000);

    applyFilter();
    loadAllLeaderboards();
}

if (typeof document !== "undefined") {
    initArcadePortal();
}
