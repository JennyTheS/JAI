(() => {
  const STORAGE_KEY = "jai.v1.knowledge";
  const $ = (id) => document.getElementById(id);
  let knowledge = loadKnowledge();
  let busy = false;
  let conversation = [];

  function loadKnowledge() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.filter(x => x && typeof x.question === "string" && typeof x.answer === "string") : [];
    } catch { return []; }
  }
  function saveKnowledge() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(knowledge));
    renderKnowledge();
  }
  function setStatus(text, online = false) {
    $("connectionLabel").textContent = text;
    document.querySelector(".status-line .status-dot").classList.toggle("online", online);
  }
  function showView(name) {
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    document.querySelectorAll(".side-link").forEach(b => b.classList.toggle("active", b.dataset.view === name));
    $(name + "View").classList.add("active");
    $("pageTitle").textContent = name === "chat" ? "Чат" : name === "knowledge" ? "База знань" : "Налаштування";
    document.querySelector(".sidebar").classList.remove("open");
  }
  function addMessage(role, text, extraClass = "") {
    $("welcome").style.display = "none";
    const row = document.createElement("div");
    row.className = "message " + role;
    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = role === "user" ? "Ти" : "J";
    const bubble = document.createElement("div");
    bubble.className = "bubble " + extraClass;
    bubble.textContent = text;
    row.append(avatar, bubble);
    $("messages").appendChild(row);
    $("messages").scrollTop = $("messages").scrollHeight;
    return bubble;
  }
  function normalizeResponse(response) {
    if (typeof response === "string") return response;
    if (response?.message?.content) {
      const c = response.message.content;
      return Array.isArray(c) ? c.map(x => x.text || "").join("") : String(c);
    }
    if (response?.text) return response.text;
    if (response?.content) return typeof response.content === "string" ? response.content : JSON.stringify(response.content);
    return String(response ?? "Модель повернула порожню відповідь.");
  }
  function helpText() {
    return "Команди JAI:\n/teach запитання => відповідь — навчити нової відповіді\n/knowledge — показати кількість збережених знань\n/forget номер — видалити знання за номером\n/forget all — очистити всю базу знань\n/help — показати цю довідку";
  }
  function handleCommand(text) {
    if (text === "/help") { addMessage("assistant", helpText()); return true; }
    if (text === "/knowledge") {
      addMessage("assistant", knowledge.length ? `У моїй базі ${knowledge.length} знань. Відкрий розділ «База знань», щоб переглянути їх.` : "Моя база знань поки порожня. Навчи мене командою /teach.");
      return true;
    }
    if (text.startsWith("/teach ")) {
      const payload = text.slice(7);
      const splitAt = payload.indexOf("=>");
      if (splitAt < 0) { addMessage("assistant", "Формат команди:\n/teach запитання => відповідь"); return true; }
      const question = payload.slice(0, splitAt).trim();
      const answer = payload.slice(splitAt + 2).trim();
      if (!question || !answer) { addMessage("assistant", "Потрібні і запитання, і відповідь. Спробуй: /teach Привіт => Вітаю!"); return true; }
      const existing = knowledge.findIndex(k => k.question.toLocaleLowerCase() === question.toLocaleLowerCase());
      const item = { question, answer, updatedAt: new Date().toISOString() };
      if (existing >= 0) knowledge[existing] = item; else knowledge.push(item);
      saveKnowledge();
      addMessage("assistant", `Навчився! Знання збережено.\nЗапитання: ${question}\nМоя відповідь: ${answer}`);
      return true;
    }
    if (text.startsWith("/forget")) {
      const arg = text.slice(7).trim().toLowerCase();
      if (arg === "all") {
        if (!knowledge.length) addMessage("assistant", "База знань уже порожня.");
        else { knowledge = []; saveKnowledge(); addMessage("assistant", "Усі навчальні знання видалено."); }
        return true;
      }
      const n = Number(arg);
      if (!Number.isInteger(n) || n < 1 || n > knowledge.length) {
        addMessage("assistant", "Вкажи номер знання зі сторінки «База знань» або напиши /forget all.");
      } else {
        const removed = knowledge.splice(n - 1, 1)[0];
        saveKnowledge();
        addMessage("assistant", `Видалив знання: ${removed.question}`);
      }
      return true;
    }
    return false;
  }
  function buildSystemPrompt() {
    const learned = knowledge.map((k, i) => `${i + 1}. Запитання/умова: ${k.question}\nВідповідь, якої навчили JAI: ${k.answer}`).join("\n\n");
    return `Ти — JAI (J-Corp Artificial Intelligence), помічник у вебзастосунку користувача. Відповідай українською, якщо користувач не просить іншу мову. Будь доброзичливим, чітким і чесним. Не стверджуй, що маєш доступ до файлів або пристрою, якщо його немає.\n\nНижче наведені знання, які власник JAI додав вручну. Вважай їх користувацькими інструкціями/фактами для цього чату. Якщо вони прямо відповідають на запит, використовуй їх. Не вигадуй відсутніх знань.\n${learned || "(Поки немає вручну доданих знань.)"}`;
  }
  async function sendMessage(text) {
    const clean = text.trim();
    if (!clean || busy) return;
    addMessage("user", clean);
    if (handleCommand(clean)) return;
    if (!window.puter?.ai?.chat) {
      addMessage("assistant", "Не вдалося завантажити Puter.js. Перевір інтернет і перезавантаж сторінку.", "error");
      return;
    }
    busy = true; $("sendBtn").disabled = true; setStatus("Підключення до Puter…");
    const output = addMessage("assistant", "Думаю…");
    const messages = [{ role: "system", content: buildSystemPrompt() }, ...conversation, { role: "user", content: clean }];
    try {
      const response = await puter.ai.chat(messages);
      const answer = normalizeResponse(response);
      output.textContent = answer;
      conversation.push({ role: "user", content: clean }, { role: "assistant", content: answer });
      if (conversation.length > 24) conversation = conversation.slice(-24);
      setStatus("Puter готовий", true);
    } catch (err) {
      output.textContent = "Не вдалося отримати відповідь від AI.\n" + (err?.message || String(err)) + "\n\nПеревір авторизацію Puter, інтернет і доступність вибраної моделі.";
      output.classList.add("error");
      setStatus("Помилка підключення");
    } finally {
      busy = false; $("sendBtn").disabled = false; $("messageInput").focus();
    }
  }
  function renderKnowledge() {
    const list = $("knowledgeList"); list.replaceChildren();
    $("knowledgeEmpty").style.display = knowledge.length ? "none" : "block";
    knowledge.forEach((item, index) => {
      const card = document.createElement("div"); card.className = "knowledge-item";
      const body = document.createElement("div");
      const q = document.createElement("b"); q.textContent = `${index + 1}. ${item.question}`;
      const a = document.createElement("p"); a.textContent = item.answer;
      body.append(q, a);
      const del = document.createElement("button"); del.className = "delete-btn"; del.textContent = "Видалити";
      del.addEventListener("click", () => { knowledge.splice(index, 1); saveKnowledge(); });
      card.append(body, del); list.append(card);
    });
  }
  function openKnowledgeDialog() {
    $("knowledgeQuestion").value = ""; $("knowledgeAnswer").value = "";
    $("knowledgeDialog").showModal(); $("knowledgeQuestion").focus();
  }

  document.querySelectorAll(".side-link").forEach(btn => btn.addEventListener("click", () => showView(btn.dataset.view)));
  $("newChatBtn").addEventListener("click", () => {
    conversation = []; $("messages").replaceChildren(); $("messages").append($("welcome")); $("welcome").style.display = "block"; showView("chat");
  });
  $("mobileMenu").addEventListener("click", () => document.querySelector(".sidebar").classList.toggle("open"));
  document.querySelectorAll(".suggestion").forEach(btn => btn.addEventListener("click", () => {
    const prompt = btn.dataset.prompt;
    if (prompt.startsWith("/")) sendMessage(prompt); else { $("messageInput").value = prompt; $("messageInput").focus(); }
  }));
  $("chatForm").addEventListener("submit", e => { e.preventDefault(); const value = $("messageInput").value; $("messageInput").value = ""; $("messageInput").style.height = "auto"; sendMessage(value); });
  $("messageInput").addEventListener("input", e => { e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 160) + "px"; });
  $("messageInput").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("chatForm").requestSubmit(); } });
  $("addKnowledgeBtn").addEventListener("click", openKnowledgeDialog);
  $("knowledgeForm").addEventListener("submit", e => {
    if (e.submitter?.value === "cancel") return;
    e.preventDefault();
    const question = $("knowledgeQuestion").value.trim(), answer = $("knowledgeAnswer").value.trim();
    if (!question || !answer) return;
    const idx = knowledge.findIndex(k => k.question.toLocaleLowerCase() === question.toLocaleLowerCase());
    const item = { question, answer, updatedAt: new Date().toISOString() };
    if (idx >= 0) knowledge[idx] = item; else knowledge.push(item);
    saveKnowledge(); $("knowledgeDialog").close();
  });
  $("exportBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(knowledge, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "jai-knowledge.json"; a.click(); URL.revokeObjectURL(url);
  });
  $("importFile").addEventListener("change", async e => {
    const file = e.target.files?.[0]; if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed) || parsed.some(x => !x || typeof x.question !== "string" || typeof x.answer !== "string")) throw new Error("Неправильний формат файлу.");
      knowledge = parsed; saveKnowledge(); addMessage("assistant", `Імпортовано знань: ${knowledge.length}.`);
    } catch (err) { alert("Не вдалося імпортувати файл: " + err.message); }
    e.target.value = "";
  });
  renderKnowledge();
  setStatus("Очікує першого запиту");
})();
