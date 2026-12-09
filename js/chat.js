(function () {
  "use strict";

  var LS_CONVOS = "nexus.conversations";
  var LS_ACTIVE = "nexus.activeId";
  var LS_SETTINGS = "nexus.settings";

  var DEFAULT_SETTINGS = {
    baseUrl: "https://api.openai.com",
    apiKey: "",
    model: "gpt-4o-mini",
    stream: true
  };

  var state = {
    conversations: [],
    activeId: null,
    settings: Object.assign({}, DEFAULT_SETTINGS),
    busy: false,
    abort: null
  };

  var els = {
    sidebar: document.getElementById("sidebar"),
    sidebarScrim: document.getElementById("sidebarScrim"),
    sidebarToggle: document.getElementById("sidebarToggle"),
    newChatBtn: document.getElementById("newChatBtn"),
    settingsBtn: document.getElementById("settingsBtn"),
    convList: document.getElementById("convList"),
    messages: document.getElementById("messages"),
    welcome: document.getElementById("welcome"),
    input: document.getElementById("input"),
    sendBtn: document.getElementById("sendBtn"),
    modelSelect: document.getElementById("modelSelect"),
    connDot: document.getElementById("connDot"),
    modalScrim: document.getElementById("modalScrim"),
    baseUrl: document.getElementById("baseUrl"),
    apiKey: document.getElementById("apiKey"),
    model: document.getElementById("model"),
    streamToggle: document.getElementById("streamToggle"),
    settingsNote: document.getElementById("settingsNote"),
    saveBtn: document.getElementById("saveBtn"),
    cancelBtn: document.getElementById("cancelBtn"),
    clearAllBtn: document.getElementById("clearAllBtn"),
    disclaimer: document.getElementById("disclaimer")
  };

  /* ---------- storage ---------- */

  function load() {
    try {
      state.conversations = JSON.parse(localStorage.getItem(LS_CONVOS)) || [];
    } catch (e) {
      state.conversations = [];
    }
    try {
      state.settings = Object.assign({}, DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(LS_SETTINGS)) || {});
    } catch (e) {
      state.settings = Object.assign({}, DEFAULT_SETTINGS);
    }
    state.activeId = localStorage.getItem(LS_ACTIVE);
    if (!getActive() && state.conversations.length) {
      state.activeId = state.conversations[0].id;
    }
  }

  function persist() {
    localStorage.setItem(LS_CONVOS, JSON.stringify(state.conversations));
    if (state.activeId) localStorage.setItem(LS_ACTIVE, state.activeId);
    else localStorage.removeItem(LS_ACTIVE);
  }

  function saveSettings() {
    localStorage.setItem(LS_SETTINGS, JSON.stringify(state.settings));
  }

  function getActive() {
    return state.conversations.find(function (c) { return c.id === state.activeId; }) || null;
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /* ---------- markdown-lite rendering ---------- */

  function escapeHtml(s) {
    return s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderMarkdown(raw) {
    var blocks = [];
    var text = raw.replace(/```(\w*)\n([\s\S]*?)```/g, function (_, lang, code) {
      blocks.push({ lang: lang, code: code });
      return "\u0000B" + (blocks.length - 1) + "\u0000";
    });

    text = escapeHtml(text);

    var lines = text.split("\n");
    var out = [];
    var inList = null;
    var i;

    function closeList() {
      if (inList) { out.push("</" + inList + ">"); inList = null; }
    }

    for (i = 0; i < lines.length; i++) {
      var line = lines[i];
      var ul = line.match(/^\s*[-*]\s+(.*)/);
      var ol = line.match(/^\s*\d+[.)]\s+(.*)/);
      var h3 = line.match(/^#{1,4}\s+(.*)/);

      if (ul) {
        if (inList !== "ul") { closeList(); out.push("<ul>"); inList = "ul"; }
        out.push("<li>" + inline(ul[1]) + "</li>");
      } else if (ol) {
        if (inList !== "ol") { closeList(); out.push("<ol>"); inList = "ol"; }
        out.push("<li>" + inline(ol[1]) + "</li>");
      } else if (h3) {
        closeList();
        out.push("<h3>" + inline(h3[1]) + "</h3>");
      } else if (line.trim() === "") {
        closeList();
      } else {
        closeList();
        out.push("<p>" + inline(line) + "</p>");
      }
    }
    closeList();
    var html = out.join("");

    html = html.replace(/\u0000B(\d+)\u0000/g, function (_, idx) {
      var b = blocks[Number(idx)];
      return "<pre><code data-lang=\"" + escapeHtml(b.lang) + "\">" + escapeHtml(b.code) + "</code></pre>";
    });
    return html;

    function inline(s) {
      return s
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|\W)\*([^*\n]+)\*(?=\W|$)/g, "$1<em>$2</em>")
        .replace(/\[([^\]]+)\]\((https?:[^\s)]+)\)/g, "<a href=\"$2\" target=\"_blank\" rel=\"noopener\">$1</a>");
    }
  }

  /* ---------- rendering ---------- */

  function renderConvList() {
    els.convList.innerHTML = "";
    if (!state.conversations.length) {
      var empty = document.createElement("div");
      empty.className = "conv-empty";
      empty.textContent = "No conversations yet.";
      els.convList.appendChild(empty);
      return;
    }
    var label = document.createElement("div");
    label.className = "conv-list-label";
    label.textContent = "Conversations";
    els.convList.appendChild(label);

    state.conversations.forEach(function (c) {
      var item = document.createElement("button");
      item.className = "conv-item" + (c.id === state.activeId ? " active" : "");
      var title = document.createElement("span");
      title.className = "title";
      title.textContent = c.title;
      var del = document.createElement("span");
      del.className = "del";
      del.textContent = "🗑";
      del.title = "Delete conversation";
      del.addEventListener("click", function (e) {
        e.stopPropagation();
        deleteConversation(c.id);
      });
      item.appendChild(title);
      item.appendChild(del);
      item.addEventListener("click", function () {
        if (state.busy) stopGeneration();
        state.activeId = c.id;
        persist();
        renderAll();
        closeSidebar();
      });
      els.convList.appendChild(item);
    });
  }

  function renderMessages() {
    var conv = getActive();
    els.messages.innerHTML = "";
    if (!conv || !conv.messages.length) {
      els.welcome.hidden = false;
      els.messages.appendChild(els.welcome);
      return;
    }
    conv.messages.forEach(function (m) { appendMessageRow(m.role, m.content, false); });
    scrollBottom();
  }

  function appendMessageRow(role, content, animate) {
    var row = document.createElement("div");
    row.className = "msg-row " + role;
    var avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = role === "user" ? "You".charAt(0) : "✦";
    var body = document.createElement("div");
    body.className = "msg-content";
    if (content) body.innerHTML = renderMarkdown(content);
    row.appendChild(avatar);
    row.appendChild(body);
    els.messages.appendChild(row);
    if (animate) scrollBottom();
    return body;
  }

  function scrollBottom() {
    els.messages.scrollTop = els.messages.scrollHeight;
  }

  function renderAll() {
    renderConvList();
    renderMessages();
  }

  /* ---------- conversations ---------- */

  function newConversation() {
    if (state.busy) stopGeneration();
    var conv = { id: uid(), title: "New chat", messages: [] };
    state.conversations.unshift(conv);
    state.activeId = conv.id;
    persist();
    renderAll();
    closeSidebar();
    els.input.focus();
  }

  function deleteConversation(id) {
    if (state.busy) stopGeneration();
    state.conversations = state.conversations.filter(function (c) { return c.id !== id; });
    if (state.activeId === id) {
      state.activeId = state.conversations.length ? state.conversations[0].id : null;
    }
    persist();
    renderAll();
  }

  function touchConversation(conv) {
    var idx = state.conversations.findIndex(function (c) { return c.id === conv.id; });
    if (idx > 0) {
      state.conversations.splice(idx, 1);
      state.conversations.unshift(conv);
    }
  }

  /* ---------- API ---------- */

  function apiUrl() {
    var base = (state.settings.baseUrl || DEFAULT_SETTINGS.baseUrl).replace(/\/+$/, "");
    if (/\/v\d+$/.test(base)) return base + "/chat/completions";
    return base + "/v1/chat/completions";
  }

  function updateStatus() {
    if (state.settings.apiKey) {
      els.connDot.className = "conn-dot ok";
      els.connDot.title = "API configured";
      els.disclaimer.textContent = "Connected to " + state.settings.model + ". Nexus Chat can make mistakes.";
    } else {
      els.connDot.className = "conn-dot bad";
      els.connDot.title = "No API key configured — open Settings";
      els.disclaimer.textContent = "Demo mode: open ⚙️ Settings and connect an OpenAI-compatible API.";
    }
  }

  function renderModelSelect() {
    var models = [state.settings.model];
    ["gpt-4o-mini", "gpt-4o", "gpt-4.1", "claude-sonnet-4-20250514", "llama-3.3-70b-versatile"].forEach(function (m) {
      if (models.indexOf(m) === -1) models.push(m);
    });
    els.modelSelect.innerHTML = "";
    models.forEach(function (m) {
      var opt = document.createElement("option");
      opt.value = m;
      opt.textContent = m;
      els.modelSelect.appendChild(opt);
    });
    els.modelSelect.value = state.settings.model;
  }

  function stopGeneration() {
    if (state.abort) {
      try { state.abort.abort(); } catch (e) { /* noop */ }
      state.abort = null;
    }
    state.busy = false;
    els.sendBtn.textContent = "↑";
    els.sendBtn.disabled = false;
  }

  async function sendMessage(promptText) {
    var text = (promptText !== undefined ? promptText : els.input.value).trim();
    if (!text || state.busy) return;

    if (!getActive()) newConversation();
    var conv = getActive();
    if (!conv) return;

    els.welcome.hidden = true;
    if (!els.welcome.hidden) return;

    conv.messages.push({ role: "user", content: text });
    if (conv.title === "New chat") {
      conv.title = text.length > 40 ? text.slice(0, 40) + "…" : text;
    }
    touchConversation(conv);
    persist();
    renderConvList();
    appendMessageRow("user", text, true);
    els.input.value = "";
    autosize();

    state.busy = true;
    els.sendBtn.textContent = "■";
    var aiBody = appendMessageRow("assistant", "", true);
    aiBody.innerHTML = "<span class=\"cursor-blink\"></span>";

    if (!state.settings.apiKey) {
      state.busy = false;
      els.sendBtn.textContent = "↑";
      setTimeout(function () {
        aiBody.innerHTML =
          "<p>This is <strong>demo mode</strong> — no API is connected yet.</p>" +
          "<p>Open <strong>⚙️ Settings</strong> and point Nexus Chat at any OpenAI-compatible " +
          "endpoint (base URL, API key and model). Your credentials never leave this browser.</p>" +
          "<p>You asked: <em>“" + escapeHtml(text) + "”</em></p>";
        scrollBottom();
      }, 350);
      return;
    }

    var payload = {
      model: els.modelSelect.value || state.settings.model,
      messages: [{ role: "system", content: "You are Nexus, a helpful, concise AI assistant. Use markdown when helpful." }].concat(
        conv.messages.slice(-24)
      ),
      stream: state.settings.stream
    };

    var controller = new AbortController();
    state.abort = controller;
    var acc = "";

    try {
      var res = await fetch(apiUrl(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + state.settings.apiKey
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!res.ok) {
        var errText = await res.text();
        throw new Error("HTTP " + res.status + " — " + errText.slice(0, 300));
      }

      if (!state.settings.stream || !res.body) {
        var data = await res.json();
        acc = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "(empty response)";
      } else {
        var reader = res.body.getReader();
        var decoder = new TextDecoder();
        var buf = "";
        while (true) {
          var chunk = await reader.read();
          if (chunk.done) break;
          buf += decoder.decode(chunk.value, { stream: true });
          var lines = buf.split("\n");
          buf = lines.pop();
          for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            if (line.indexOf("data:") !== 0) continue;
            var data2 = line.slice(5).trim();
            if (data2 === "[DONE]") continue;
            try {
              var json = JSON.parse(data2);
              var delta = json.choices && json.choices[0] && json.choices[0].delta;
              var piece = delta && (delta.content || "");
              if (piece) {
                acc += piece;
                aiBody.innerHTML = renderMarkdown(acc) + "<span class=\"cursor-blink\"></span>";
                scrollBottom();
              }
            } catch (e) { /* partial JSON, ignore */ }
          }
        }
      }

      conv.messages.push({ role: "assistant", content: acc });
      touchConversation(conv);
      persist();
    } catch (err) {
      if (err.name === "AbortError") {
        if (acc) {
          conv.messages.push({ role: "assistant", content: acc });
          persist();
        }
      } else {
        var note = document.createElement("div");
        note.className = "error-bubble";
        note.textContent = "Request failed: " + err.message;
        aiBody.appendChild(note);
      }
    } finally {
      if (state.abort === controller) state.abort = null;
      state.busy = false;
      els.sendBtn.textContent = "↑";
      els.sendBtn.disabled = false;
      renderMarkdownFinal(aiBody, acc);
      scrollBottom();
    }
  }

  function renderMarkdownFinal(aiBody, acc) {
    if (acc) aiBody.innerHTML = renderMarkdown(acc);
  }

  /* ---------- settings modal ---------- */

  function openSettings() {
    els.baseUrl.value = state.settings.baseUrl;
    els.apiKey.value = state.settings.apiKey;
    els.model.value = state.settings.model;
    els.streamToggle.checked = state.settings.stream;
    els.settingsNote.textContent = "";
    els.modalScrim.hidden = false;
  }

  function closeSettings() {
    els.modalScrim.hidden = true;
  }

  function saveSettingsFromModal() {
    state.settings.baseUrl = els.baseUrl.value.trim() || DEFAULT_SETTINGS.baseUrl;
    state.settings.apiKey = els.apiKey.value.trim();
    state.settings.model = els.model.value.trim() || DEFAULT_SETTINGS.model;
    state.settings.stream = els.streamToggle.checked;
    saveSettings();
    renderModelSelect();
    updateStatus();
    closeSettings();
    els.settingsNote.textContent = "";
  }

  /* ---------- sidebar (mobile) ---------- */

  function openSidebar() {
    els.sidebar.classList.add("open");
    els.sidebarScrim.classList.add("show");
  }

  function closeSidebar() {
    els.sidebar.classList.remove("open");
    els.sidebarScrim.classList.remove("show");
  }

  /* ---------- events ---------- */

  function autosize() {
    els.input.style.height = "auto";
    els.input.style.height = Math.min(els.input.scrollHeight, 180) + "px";
  }

  els.sendBtn.addEventListener("click", function () {
    if (state.busy) stopGeneration();
    else sendMessage();
  });

  els.input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  els.input.addEventListener("input", autosize);

  els.newChatBtn.addEventListener("click", newConversation);
  els.settingsBtn.addEventListener("click", openSettings);
  els.saveBtn.addEventListener("click", saveSettingsFromModal);
  els.cancelBtn.addEventListener("click", closeSettings);

  els.clearAllBtn.addEventListener("click", function () {
    if (!confirm("Delete all conversations? This cannot be undone.")) return;
    if (state.busy) stopGeneration();
    state.conversations = [];
    state.activeId = null;
    persist();
    renderAll();
    closeSettings();
  });

  els.modalScrim.addEventListener("click", function (e) {
    if (e.target === els.modalScrim) closeSettings();
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      closeSettings();
      closeSidebar();
    }
  });

  els.modelSelect.addEventListener("change", function () {
    state.settings.model = els.modelSelect.value;
    saveSettings();
    updateStatus();
  });

  els.sidebarToggle.addEventListener("click", function () {
    if (els.sidebar.classList.contains("open")) closeSidebar();
    else openSidebar();
  });

  els.sidebarScrim.addEventListener("click", closeSidebar);

  document.querySelectorAll(".suggestion").forEach(function (btn) {
    btn.addEventListener("click", function () {
      sendMessage(btn.getAttribute("data-prompt"));
    });
  });

  window.addEventListener("beforeunload", function () {
    if (state.abort) { try { state.abort.abort(); } catch (e) { /* noop */ } }
  });

  /* ---------- init ---------- */

  load();
  renderModelSelect();
  updateStatus();
  renderAll();
  autosize();
})();
