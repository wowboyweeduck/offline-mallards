(function () {
  "use strict";

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function injectStyles() {
    if (document.getElementById("mallardsAppAccountCss")) return;
    const style = document.createElement("style");
    style.id = "mallardsAppAccountCss";
    style.textContent = `
      .ma-login-backdrop {
        position: fixed;
        inset: 0;
        z-index: 9500;
        background: rgba(15, 23, 42, 0.58);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
      }
      .ma-login-backdrop.hidden { display: none; }
      .ma-login-card {
        width: 100%;
        max-width: 410px;
        background: var(--surface, #fff);
        color: var(--text, #111827);
        border: 1px solid var(--border, #e5e7eb);
        border-radius: 16px;
        padding: 20px;
        box-shadow: 0 20px 50px rgba(0,0,0,0.28);
        font-family: inherit;
      }
      .ma-login-title {
        font-size: 18px;
        font-weight: 700;
        margin: 0 0 4px 0;
      }
      .ma-login-sub {
        font-size: 13px;
        color: var(--text-muted, var(--muted, #6b7280));
        margin: 0 0 14px 0;
      }
      .ma-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 9px 14px;
        border-radius: 10px;
        border: 1px solid var(--border, #d1d5db);
        background: var(--surface-2, #f3f4f6);
        color: var(--text, #111827);
        font-size: 13.5px;
        font-weight: 600;
        cursor: pointer;
        font-family: inherit;
      }
      .ma-btn.primary {
        background: var(--accent, #2563eb);
        border-color: var(--accent, #2563eb);
        color: #fff;
        width: 100%;
      }
      html[data-theme="dark"] .ma-btn.primary,
      html[data-theme="dark"] .ma-filter-pill.active {
        color: #111317;
      }
      .ma-btn.full { width: 100%; }
      .ma-divider {
        text-align: center;
        font-size: 12px;
        color: var(--text-muted, var(--muted, #6b7280));
        margin: 12px 0;
      }
      .ma-input {
        width: 100%;
        padding: 9px 11px;
        border-radius: 9px;
        border: 1px solid var(--border, #d1d5db);
        background: var(--surface, #fff);
        color: var(--text, #111827);
        font-size: 13.5px;
        margin-bottom: 8px;
        box-sizing: border-box;
      }
      .ma-err {
        color: #ef4444;
        font-size: 12.5px;
        font-weight: 600;
        margin-bottom: 8px;
      }
      .ma-hint {
        font-size: 12px;
        color: var(--text-muted, var(--muted, #6b7280));
        background: var(--surface-2, #f3f4f6);
        padding: 7px 10px;
        border-radius: 8px;
        margin-bottom: 8px;
      }
      .ma-engage-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 6px 11px;
        border-radius: 999px;
        border: 1px solid var(--border, #d1d5db);
        background: var(--surface-2, #f3f4f6);
        color: var(--text, #111827);
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .ma-engage-btn.active {
        background: color-mix(in srgb, var(--accent, #2563eb) 16%, transparent);
        border-color: var(--accent, #2563eb);
        color: var(--accent, #2563eb);
      }
      .ma-pill-bar {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        align-items: center;
      }
      .ma-filter-pill {
        padding: 5px 12px;
        border-radius: 999px;
        border: 1px solid var(--border, #d1d5db);
        background: var(--surface-2, #f3f4f6);
        color: var(--text, #111827);
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .ma-filter-pill.active {
        background: var(--accent, #2563eb);
        border-color: var(--accent, #2563eb);
        color: #fff;
      }
    `;
    document.head.appendChild(style);
  }

  window.MallardsAppAccount = {
    appName: "",
    appLabel: "",
    loggedIn: false,
    profileState: null,
    liked: new Set(),
    saved: new Set(),
    onChange: null,
    _backdrop: null,

    async init({ appName, appLabel, onChange }) {
      injectStyles();
      this.appName = appName;
      this.appLabel = appLabel || appName;
      this.onChange = typeof onChange === "function" ? onChange : null;
      if (!this._msgBound) {
        this._msgBound = true;
        window.addEventListener("message", (e) => {
          if (e.origin !== window.location.origin || !e.data) return;
          if (e.data.type === "om-profile-updated") {
            this.refresh();
          } else if (e.data.type === "om-theme-updated" && (e.data.theme === "dark" || e.data.theme === "light")) {
            document.documentElement.setAttribute("data-theme", e.data.theme);
          }
        });
      }
      await this.refresh();
      if (!this.loggedIn) {
        this.openLoginPrompt();
      }
    },

    async refresh() {
      try {
        const res = await fetch(`/api/apps/engagement?app=${encodeURIComponent(this.appName)}`);
        const data = await res.json();
        this.loggedIn = Boolean(data.logged_in);
        this.profileState = data.profile_state || null;
        this.liked = new Set(Array.isArray(data.liked) ? data.liked : []);
        this.saved = new Set(Array.isArray(data.saved) ? data.saved : []);
      } catch (_) {
        this.loggedIn = false;
        this.profileState = null;
        this.liked = new Set();
        this.saved = new Set();
      }
      if (this.onChange) this.onChange();
    },

    isLiked(id) {
      return this.liked.has(String(id || ""));
    },

    isSaved(id) {
      return this.saved.has(String(id || ""));
    },

    async toggle(action, itemId) {
      if (!itemId) return null;
      if (!this.loggedIn) {
        await this.refresh();
        if (!this.loggedIn) {
          this.openLoginPrompt();
          return null;
        }
      }
      try {
        const res = await fetch("/api/apps/engagement", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ app: this.appName, action, item_id: String(itemId) }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          await this.refresh();
          this.openLoginPrompt();
          return null;
        }
        this.liked = new Set(Array.isArray(data.liked) ? data.liked : []);
        this.saved = new Set(Array.isArray(data.saved) ? data.saved : []);
        if (this.onChange) this.onChange();
        return data;
      } catch (_) {
        return null;
      }
    },

    openLoginPrompt() {
      injectStyles();
      if (!this._backdrop) {
        this._backdrop = document.createElement("div");
        this._backdrop.className = "ma-login-backdrop hidden";
        document.body.appendChild(this._backdrop);
      }
      const pstate = this.profileState || {};
      const unlocked = pstate.unlocked ? pstate.active_profile : null;
      const mallardsLabel = unlocked
        ? `🦆 Login with Duck Mallards (${unlocked.email})`
        : "🦆 Login with Duck Mallards";

      this._backdrop.innerHTML = `
        <div class="ma-login-card" role="dialog" aria-modal="true">
          <h3 class="ma-login-title">Sign in to ${esc(this.appLabel)}</h3>
          <p class="ma-login-sub">Save likes and favorites to your offline profile.</p>
          <button type="button" id="maLoginMallardsBtn" class="ma-btn primary">${esc(mallardsLabel)}</button>
          <div class="ma-divider">or sign in with your custom email</div>
          <form id="maEmailLoginForm">
            <input id="maEmailInput" class="ma-input" type="text" placeholder="username@domain.tld" autocomplete="username" required />
            <div id="maPwWrap" style="display:none;">
              <input id="maPwInput" class="ma-input" type="password" placeholder="Profile password..." autocomplete="current-password" />
              <div id="maPwHint" class="ma-hint" style="display:none;"></div>
            </div>
            <div id="maLoginErr" class="ma-err" style="display:none;"></div>
            <button type="submit" class="ma-btn full">Sign in with Email</button>
          </form>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
            <a href="/" target="_top" style="font-size:12.5px;color:var(--accent,#2563eb);text-decoration:none;">Create / Manage Profiles ↗</a>
            <button type="button" id="maGuestBtn" class="ma-btn" style="padding:6px 10px;font-size:12.5px;">Continue as Guest</button>
          </div>
        </div>
      `;
      this._backdrop.classList.remove("hidden");

      const errEl = this._backdrop.querySelector("#maLoginErr");
      const showErr = (msg) => {
        if (!errEl) return;
        errEl.textContent = msg;
        errEl.style.display = "block";
      };

      this._backdrop.querySelector("#maGuestBtn")?.addEventListener("click", () => {
        this._backdrop.classList.add("hidden");
      });

      this._backdrop.querySelector("#maLoginMallardsBtn")?.addEventListener("click", async () => {
        if (errEl) errEl.style.display = "none";
        try {
          const res = await fetch("/api/profiles/app-login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ app: this.appName, via: "mallards" }),
          });
          const data = await res.json();
          if (data.ok) {
            this._backdrop.classList.add("hidden");
            await this.refresh();
            if (window.self !== window.top && window.parent) {
              try { window.parent.postMessage({ type: "om-profile-updated" }, window.location.origin); } catch (_) {}
            }
            return;
          }
          if (data.needs_unlock) {
            showErr("No unlocked profile is active. Type your email below or unlock/create a profile on the Home page.");
          } else {
            showErr(data.error || "Could not log in.");
          }
        } catch (_) {
          showErr("Connection error.");
        }
      });

      const emailInputEl = this._backdrop.querySelector("#maEmailInput");
      const pwWrapEl = this._backdrop.querySelector("#maPwWrap");
      const pwInputEl = this._backdrop.querySelector("#maPwInput");
      const pwHintEl = this._backdrop.querySelector("#maPwHint");
      emailInputEl?.addEventListener("input", () => {
        if (pwWrapEl) pwWrapEl.style.display = "none";
        if (pwInputEl) pwInputEl.value = "";
        if (pwHintEl) {
          pwHintEl.textContent = "";
          pwHintEl.style.display = "none";
        }
        if (errEl) errEl.style.display = "none";
      });

      this._backdrop.querySelector("#maEmailLoginForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (errEl) errEl.style.display = "none";
        const email = emailInputEl ? emailInputEl.value.trim() : "";
        const pwWrap = pwWrapEl;
        const pwInput = pwInputEl;
        const pwHint = pwHintEl;
        try {
          const res = await fetch("/api/profiles/app-login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              app: this.appName,
              via: "email",
              email,
              password: pwInput ? pwInput.value : "",
            }),
          });
          const data = await res.json();
          if (data.ok) {
            this._backdrop.classList.add("hidden");
            await this.refresh();
            if (window.self !== window.top && window.parent) {
              try { window.parent.postMessage({ type: "om-profile-updated" }, window.location.origin); } catch (_) {}
            }
            return;
          }
          if (data.needs_password) {
            const wasVisible = pwWrap && pwWrap.style.display === "block";
            if (pwWrap) pwWrap.style.display = "block";
            if (pwHint) {
              if (data.hint) {
                pwHint.textContent = `Hint: ${data.hint}`;
                pwHint.style.display = "block";
              } else {
                pwHint.textContent = "";
                pwHint.style.display = "none";
              }
            }
            if (wasVisible && (!pwInput || !pwInput.value)) {
              showErr("Please enter your profile password.");
            }
            pwInput?.focus();
            return;
          }
          showErr(data.error || "Could not sign in.");
        } catch (_) {
          showErr("Connection error.");
        }
      });
    },
  };
})();
