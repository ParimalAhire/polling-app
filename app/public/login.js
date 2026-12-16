// Login / register page.
let mode = "login";
const form = document.getElementById("auth-form");
const message = document.getElementById("message");
const submit = document.getElementById("submit");

// decorative feature icons
document.getElementById("f1").appendChild(icon("vote"));
document.getElementById("f2").appendChild(icon("chart"));
document.getElementById("f3").appendChild(icon("lock"));

function showError(text) {
  message.replaceChildren();
  if (text) message.appendChild(el("div", { class: "banner-error", text }));
}

function setMode(newMode) {
  mode = newMode;
  const isLogin = mode === "login";
  document.getElementById("tab-login").setAttribute("aria-pressed", String(isLogin));
  document.getElementById("tab-register").setAttribute("aria-pressed", String(!isLogin));
  document.getElementById("auth-title").textContent = isLogin ? "Welcome back" : "Create your account";
  document.getElementById("auth-sub").textContent = isLogin ? "Log in to see and vote in polls." : "Register to vote in polls.";
  submit.textContent = isLogin ? "Log in" : "Create account";
  document.getElementById("username-hint").hidden = isLogin;
  document.getElementById("password-hint").hidden = isLogin;
  document.getElementById("register-note").hidden = isLogin;
  document.getElementById("password").autocomplete = isLogin ? "current-password" : "new-password";
  showError("");
}

document.getElementById("tab-login").addEventListener("click", () => setMode("login"));
document.getElementById("tab-register").addEventListener("click", () => setMode("register"));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const username = document.getElementById("username").value;
  const password = document.getElementById("password").value;
  if (!username.trim() || !password) {
    showError("Please enter a username and a password.");
    return;
  }
  submit.disabled = true;
  const label = submit.textContent;
  submit.textContent = "Please wait...";
  try {
    const user = await api("/api/auth/" + (mode === "login" ? "login" : "register"), "POST", { username, password });
    location.href = user.role === "admin" ? "/admin" : "/voter";
  } catch (err) {
    showError(err.message);
    submit.disabled = false;
    submit.textContent = label;
  }
});
