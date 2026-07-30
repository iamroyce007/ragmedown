(function () {
  var currentScript =
    document.currentScript ||
    (function () {
      var scripts = document.getElementsByTagName("script");
      return scripts[scripts.length - 1];
    })();

  var botId = currentScript.getAttribute("data-bot-id");
  if (!botId) {
    console.error("[ragmedown-widget] Missing data-bot-id attribute");
    return;
  }

  var origin = new URL(currentScript.src).origin;
  var SOURCES_MARKER = "__RAGMEDOWN_SOURCES__";

  var state = {
    open: false,
    botName: "Assistant",
    welcomeMessage: "Hi! Ask me anything about these documents.",
    primaryColor: "#6366f1",
    history: [],
    loading: false,
  };

  var root = document.createElement("div");
  root.id = "ragmedown-widget-root";
  document.body.appendChild(root);

  var style = document.createElement("style");
  style.textContent =
    "#ragmedown-widget-root{position:fixed;bottom:20px;right:20px;z-index:2147483000;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}" +
    ".rmd-bubble{width:56px;height:56px;border-radius:50%;border:none;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center;color:#fff}" +
    ".rmd-bubble svg{width:26px;height:26px}" +
    ".rmd-panel{width:360px;max-width:calc(100vw - 40px);height:520px;max-height:calc(100vh - 100px);background:#fff;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.25);display:flex;flex-direction:column;overflow:hidden;position:absolute;bottom:70px;right:0}" +
    ".rmd-header{padding:14px 16px;color:#fff;font-weight:600;display:flex;justify-content:space-between;align-items:center}" +
    ".rmd-close{background:none;border:none;color:#fff;cursor:pointer;font-size:18px;opacity:.85}" +
    ".rmd-messages{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f8f8fb}" +
    ".rmd-msg{max-width:82%;padding:8px 12px;border-radius:14px;font-size:13px;line-height:1.4;white-space:pre-wrap;word-wrap:break-word}" +
    ".rmd-msg.bot{align-self:flex-start;background:#eee;border-bottom-left-radius:4px;color:#222}" +
    ".rmd-msg.user{align-self:flex-end;color:#fff;border-bottom-right-radius:4px}" +
    ".rmd-input-row{display:flex;gap:8px;padding:10px;border-top:1px solid #eee;background:#fff}" +
    ".rmd-input-row input{flex:1;border:1px solid #ddd;border-radius:20px;padding:8px 12px;font-size:13px;outline:none}" +
    ".rmd-input-row button{border:none;color:#fff;border-radius:20px;padding:8px 16px;font-size:13px;cursor:pointer}" +
    ".rmd-panel{display:none}" +
    ".rmd-panel.open{display:flex}";
  document.head.appendChild(style);

  root.innerHTML =
    '<div class="rmd-panel"><div class="rmd-header"><span class="rmd-title">Assistant</span><button class="rmd-close">&times;</button></div><div class="rmd-messages"></div><div class="rmd-input-row"><input type="text" placeholder="Ask a question…" /><button>Send</button></div></div>' +
    '<button class="rmd-bubble" aria-label="Open chat"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.03 2 11c0 2.4 1.06 4.57 2.8 6.19-.12 1.2-.5 2.53-1.5 3.81 1.85-.24 3.32-.99 4.36-1.7A11.6 11.6 0 0 0 12 20c5.52 0 10-4.03 10-9s-4.48-9-10-9z"/></svg></button>';

  var panel = root.querySelector(".rmd-panel");
  var bubble = root.querySelector(".rmd-bubble");
  var closeBtn = root.querySelector(".rmd-close");
  var messagesEl = root.querySelector(".rmd-messages");
  var input = root.querySelector("input");
  var sendBtn = root.querySelector(".rmd-input-row button");
  var header = root.querySelector(".rmd-header");
  var title = root.querySelector(".rmd-title");

  function applyColor(color) {
    bubble.style.background = color;
    header.style.background = color;
    sendBtn.style.background = color;
    Array.prototype.forEach.call(messagesEl.querySelectorAll(".rmd-msg.user"), function (el) {
      el.style.background = color;
    });
  }

  function addMessage(role, text) {
    var el = document.createElement("div");
    el.className = "rmd-msg " + (role === "user" ? "user" : "bot");
    el.textContent = text;
    if (role === "user") el.style.background = state.primaryColor;
    messagesEl.appendChild(el);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return el;
  }

  function toggle() {
    state.open = !state.open;
    panel.classList.toggle("open", state.open);
  }

  bubble.addEventListener("click", toggle);
  closeBtn.addEventListener("click", toggle);

  async function send() {
    var question = input.value.trim();
    if (!question || state.loading) return;
    input.value = "";
    addMessage("user", question);
    var botEl = addMessage("bot", "…");
    state.loading = true;

    try {
      var res = await fetch(origin + "/api/widget/" + botId + "/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: question, history: state.history }),
      });

      var reader = res.body.getReader();
      var decoder = new TextDecoder();
      var full = "";
      var sourcesParsed = false;

      while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        full += decoder.decode(chunk.value, { stream: true });

        var visible = full;
        if (!sourcesParsed && full.indexOf(SOURCES_MARKER) === 0) {
          var secondIdx = full.indexOf(SOURCES_MARKER, SOURCES_MARKER.length);
          if (secondIdx !== -1) {
            sourcesParsed = true;
            full = full.slice(secondIdx + SOURCES_MARKER.length + 1);
            visible = full;
          } else {
            visible = "";
          }
        } else if (sourcesParsed) {
          visible = full;
        }
        botEl.textContent = visible || "…";
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }

      state.history.push({ role: "user", content: question });
      state.history.push({ role: "assistant", content: full });
    } catch {
      botEl.textContent = "Sorry, something went wrong.";
    } finally {
      state.loading = false;
    }
  }

  sendBtn.addEventListener("click", send);
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") send();
  });

  fetch(origin + "/api/widget/" + botId)
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      if (data.error) return;
      state.botName = data.name;
      state.welcomeMessage = data.welcomeMessage;
      state.primaryColor = data.primaryColor;
      title.textContent = data.name;
      applyColor(data.primaryColor);
      addMessage("bot", data.welcomeMessage);
    })
    .catch(function () {
      addMessage("bot", state.welcomeMessage);
    });
})();
