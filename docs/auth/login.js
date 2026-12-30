import { login } from "../lib/auth.js";
const $ = id => document.getElementById(id);
$("login").onsubmit = async e => {
    e.preventDefault();
    const button = e.target.querySelector("button");
    button.disabled = true;
    try {
        await login($("id").value, $("password").value);
        $("password").value = "";
        location.replace("../index.html");
    } catch {
        $("password").value = "";
        $("status").textContent = "ID 또는 비밀번호를 확인하세요.";
        button.disabled = false;
    }
};