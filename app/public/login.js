// Login / register page.
let mode = "login";
const form = document.getElementById("auth-form");
const message = document.getElementById("message");
const submit = document.getElementById("submit");

function setMode(newMode) {
  mode = newMode;
  const isLogin = mode === "login";
  document.getElementById("tab-login").classList.toggle("active", isLogin);
  document.getElementById("tab-register").classList.toggle("active", !isLogin);
  submit.textContent = isLogin ? "Log in" : "Create account";
  document.getElementById("username-hint").hidden = isLogin;
  document.getElementById("password-hint").hidden = isLogin;
  document.getElementById("register-note").hidden = isLogin;
  document.getElementById("password").autocomplete = isLogin ? "current-password" : "new-password";
  banner(message, "", "");
}

document.getElementById("tab-login").addEventListener("click", () => setMode("login"));
document.getElementById("tab-register").addEventListener("click", () => setMode("register"));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const username = document.getElementById("username").value;
  const password = document.getElementById("password").value;
  if (!username.trim() || !password) {
    banner(message, "error", "Please enter a username and a password.");
    return;
  }
  submit.disabled = true;
  const label = submit.textContent;
  submit.textContent = "Please wait...";
  try {
    const user = await api("/api/auth/" + (mode === "login" ? "login" : "register"), "POST", { username, password });
    location.href = user.role === "admin" ? "/admin" : "/voter";
  } catch (err) {
    banner(message, "error", err.message);
    submit.disabled = false;
    submit.textContent = label;
  }
});
