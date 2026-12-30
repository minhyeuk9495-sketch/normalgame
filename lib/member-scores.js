import { supabase } from "./supabase.js";
import { getCurrentUser, getMyProfile } from "./auth.js";

const VALID_GAMES = new Set(["rps", "tetris", "blackjack"]);

export function createMatchId() {
    return crypto.randomUUID();
}

export async function saveMemberScore(game, score, matchId) {
    if (!VALID_GAMES.has(game)) {
        throw new Error("지원하지 않는 게임입니다.");
    }
    if (!Number.isInteger(score) || score < 0 || score > 1000000) {
        throw new Error("유효하지 않은 점수입니다.");
    }
    if (!matchId) {
        throw new Error("경기 식별자가 필요합니다.");
    }

    const user = await getCurrentUser();
    if (!user) {
        throw new Error("회원 로그인 후 점수를 저장할 수 있습니다.");
    }

    const profile = await getMyProfile();
    if (!profile?.display_name) {
        throw new Error("마이페이지에서 프로필을 먼저 완료하세요.");
    }

    const { error } = await supabase.rpc("save_member_score", {
        p_game: game,
        p_score: score,
        p_match_id: matchId,
    });
    if (error) {
        throw new Error(error.message || "점수 저장에 실패했습니다.");
    }
}

export async function loadMyScores(limit = 20) {
    const user = await getCurrentUser();
    if (!user) return [];

    const { data, error } = await supabase
        .from("edu_member_scores")
        .select("game, score, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(limit);
    if (error) throw new Error(error.message);
    return data ?? [];
}

export async function topMemberScores(game, limit = 5) {
    if (!VALID_GAMES.has(game)) return [];
    const { data, error } = await supabase.rpc("edu_public_top_scores", {
        p_game: game,
        p_limit: limit,
    });
    if (error) throw new Error(error.message);
    return (data ?? []).map(row => ({
        nickname: row.display_name,
        score: row.score,
        created_at: row.created_at,
    }));
}
