import { supabase } from "./supabase.js";
export async function saveScore(nickname, game, score) {
    nickname = nickname.trim();
    if (!nickname || nickname.length > 20 || !["rps", "tetris", "blackjack"].includes(game) || !Number.isInteger(score) || score < 0 || score > 1000000) throw new Error("입력값을 확인하세요.");
    const { error } = await supabase.from("scores").insert({ nickname, game, score });
    if (error) throw error;
}
export async function topScores(game) {
    const { data, error } = await supabase.from("scores").select("nickname,score,created_at").eq("game", game).order("score", { ascending: false }).order("created_at", { ascending: true }).limit(5);
    if (error) throw error;
    return data;
}