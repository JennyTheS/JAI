
const MODEL_ID = "Qwen3-4B-q4f16_1-MLC";

const $ = (id) => document.getElementById(id);

let engine = null;
let loading = false;
let generating = false;
let chats = JSON.parse(localStorage.getItem("jai_chats") || "[]");
let knowledge = JSON.parse(localStorage.getItem("jai_knowledge") || "[]");
let currentChatId = null;
let toastTimer = null;

function saveChats() {
  localStorage.setItem("jai_chats", JSON.stringify(chats));
}

function saveKnowledge() {
  localStorage.setItem("jai_knowledge", JSON.stringify(knowledge));
}

function notify(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function currentChat() {
  return chats.find(chat => chat.id === currentChatId);
}

function createChat() {
  const chat = {
    id: makeId(),
    title: "New chat",
    messages: []
  };

  chats.unshift(chat);
  currentChatId = chat.id;
  saveChats();
  renderChats();
  renderMessages();
  showPage("chat");
}

function renderChats() {
  const list = $("chatList");
  list.innerHTML = "";

  chats.forEach(chat => {
    const button = document.createElement("button");
    button.className = "history-item" +
      (chat.id === currentChatId ? " selected" : "");
    button.textContent = chat.title || "New chat";
    button.title = chat.title || "New chat";

    button.addEventListener("click", () => {
      currentChatId = chat.id;
      renderChats();
      renderMessages();
      showPage("chat");
    });

    list.appendChild(button);
  });
}

function renderMessages() {
  const chat = currentChat();
  const container = $("messages");
  container.innerHTML = "";

  const hasMessages = chat && chat.messages.length > 0;

  $("welcome").style.display = hasMessages ? "none" : "block";

  if (!hasMessages) return;

  chat.messages.forEach(message => {
    addMessageElement(message.role, message.content);
  });

  container.scrollTop = container.scrollHeight;
}

function addMessageElement(role, content) {
  const container = $("messages");

  const message = document.createElement("div");
  message.className = "message " + role;

  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "user" ? "U" : "J";

  const body = document.createElement("div");
  body.className = "message-body";

  const label = document.createElement("div");
  label.className = "message-role";
  label.textContent = role === "user" ? "You" : "JAI";

  const text = document.createElement("div");
  text.textContent = content;

  body.append(label, text);
  message.append(avatar, body);
  container.appendChild(message);

  container.scrollTop = container.scrollHeight;

  return text;
}

function updateStatus(ready) {
  $("statusDot").classList.toggle("ready", ready);
  $("statusText").textContent = ready ? "Model ready" : "Model not loaded";

  $("userInput").disabled = !ready || generating;
  $("sendButton").disabled = !ready || generating;
}

async function loadModel() {
  if (loading) return;
  if (engine) {
    notify("The model is already loaded.");
    return;
  }

  loading = true;
  $("loadTitle").textContent = "Initializing JAI...";
  $("loadDetail").textContent = "Connecting to WebLLM...";
  $("loadPercent").textContent = "0%";
  $("progressBar").style.width = "0%";
  $("loadPanel").style.display = "block";

  $("loadButton").disabled = true;
  $("settingsLoad").disabled = true;

  try {
    if (!navigator.gpu) {
      throw new Error(
        "WebGPU is not available. Open JAI in a supported version of Chrome or Edge."
      );
    }

    const webllm = await import(
      "https://esm.run/@mlc-ai/web-llm"
    );

    engine = await webllm.CreateMLCEngine(
      MODEL_ID,
      {
        initProgressCallback: (report) => {
          const progress = Math.round((report.progress || 0) * 100);

          $("loadTitle").textContent = "Downloading AI model...";
          $("loadPercent").textContent = progress + "%";
          $("progressBar").style.width = progress + "%";
          $("loadDetail").textContent = report.text || "Loading...";
        }
      }
    );

    $("loadTitle").textContent = "JAI is ready!";
    $("loadPercent").textContent = "100%";
    $("progressBar").style.width = "100%";
    $("loadDetail").textContent = "The AI model has been loaded successfully.";

    updateStatus(true);
    notify("JAI is ready!");

  } catch (error) {
    engine = null;
    updateStatus(false);

    $("loadTitle").textContent = "Model loading failed";
    $("loadDetail").textContent = error.message || String(error);

    notify("Could not load the AI model.");
    console.error(error);

  } finally {
    loading = false;
    $("loadButton").disabled = false;
    $("settingsLoad").disabled = false;
  }
}

function renderKnowledge() {
  const list = $("knowledgeList");
  list.innerHTML = "";

  $("knowledgeCount").textContent =
    knowledge.length + (knowledge.length === 1 ? " item" : " items");

  if (knowledge.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No knowledge saved yet.";
    list.appendChild(empty);
    return;
  }

  knowledge.forEach((item, index) => {
    const entry = document.createElement("div");
    entry.className = "knowledge-item";

    const question = document.createElement("strong");
    question.textContent = item.question;

    const answer = document.createElement("p");
    answer.textContent = item.answer;

    const remove = document.createElement("button");
    remove.className = "delete-knowledge";
    remove.textContent = "Delete";

    remove.addEventListener("click", () => {
      knowledge.splice(index, 1);
      saveKnowledge();
      renderKnowledge();
      notify("Knowledge deleted.");
    });

    entry.append(question, answer, remove);
    list.appendChild(entry);
  });
}

function addKnowledge(question, answer) {
  question = question.trim();
  answer = answer.trim();

  if (!question || !answer) {
    notify("Enter both a question and an answer.");
    return false;
  }

  knowledge.push({
    id: makeId(),
    question,
    answer,
    createdAt: new Date().toISOString()
  });

  saveKnowledge();
  renderKnowledge();
  return true;
}

function findRelevantKnowledge(query) {
  if (knowledge.length === 0) return [];

  const words = query.toLowerCase()
    .replace(/[.,!?;:()[\]{}"'`]/g, " ")
    .split(/\s+/)
    .filter(word => word.length > 2);

  if (words.length === 0) return [];

  return knowledge
    .map(item => {
      const source = (item.question + " " + item.answer).toLowerCase();
      const score = words.reduce((total, word) => {
        return total + (source.includes(word) ? 1 : 0);
      }, 0);

      return { item, score };
    })
    .filter(result => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(result => result.item);
}

function processCommand(text) {
  const input = text.trim();

  if (input === "/help") {
    notify("/teach question => answer | /knowledge | /forget all");
    return true;
  }

  if (input === "/knowledge") {
    showPage("knowledge");
    notify("Opening the knowledge base.");
    return true;
  }

  if (input === "/forget all") {
    if (confirm("Delete all saved knowledge?")) {
      knowledge = [];
      saveKnowledge();
      renderKnowledge();
      notify("All knowledge deleted.");
    }
    return true;
  }

  if (input.startsWith("/forget ")) {
    const number = Number(input.slice(8).trim());

    if (Number.isInteger(number) && number >= 1 && number <= knowledge.length) {
      knowledge.splice(number - 1, 1);
      saveKnowledge();
      renderKnowledge();
      notify("Knowledge item deleted.");
    } else {
      notify("Invalid knowledge number.");
    }

    return true;
  }

  if (input.startsWith("/teach ")) {
    const data = input.slice(7);
    const separator = data.indexOf("=>");

    if (separator === -1) {
      notify("Use: /teach question => answer");
      return true;
    }

    const question = data.slice(0, separator).trim();
    const answer = data.slice(separator + 2).trim();

    if (addKnowledge(question, answer)) {
      notify("JAI learned new information!");
    }

    return true;
  }

  return false;
}

function buildMessages(chat) {
  const systemPrompt = {
    role: "system",
    content:
      "You are JAI, a helpful AI assistant. " +
      "You are running locally in the user's browser. " +
      "Answer naturally and clearly. " +
      "Prefer Ukrainian when the user writes in Ukrainian. " +
      "Be honest when you do not know something. " +
      "You can use the supplied knowledge base as additional context. " +
      "Knowledge is information supplied by the user, not model training."
  };

  const messages = [systemPrompt];

  const history = chat.messages.slice(-16);

  for (const message of history) {
    if (message.role === "user" || message.role === "assistant") {
      messages.push({
        role: message.role,
        content: message.content
      });
    }
  }

  const lastUser = [...history].reverse()
    .find(message => message.role === "user");

  if (lastUser) {
    const relevant = findRelevantKnowledge(lastUser.content);

    if (relevant.length > 0) {
      messages.splice(1, 0, {
        role: "system",
        content:
          "USER KNOWLEDGE BASE:\n" +
          relevant.map(item =>
            "Topic: " + item.question + "\nInformation: " + item.answer
          ).join("\n\n")
      });
    }
  }

  return messages;
}

async function sendMessage(rawText) {
  const text = rawText.trim();

  if (!text || generating) return;

  if (processCommand(text)) {
    $("userInput").value = "";
    return;
  }

  if (!engine) {
    notify("Load the AI model first.");
    return;
  }

  if (!currentChat()) {
    createChat();
  }

  const chat = currentChat();

  if (!chat.messages.length) {
    chat.title = text.slice(0, 38);
  }

  chat.messages.push({
    role: "user",
    content: text
  });

  saveChats();
  renderChats();

  $("welcome").style.display = "none";
  addMessageElement("user", text);

  $("userInput").value = "";
  $("userInput").style.height = "auto";

  generating = true;
  updateStatus(true);

  const answerElement = addMessageElement("assistant", "");
  let answer = "";

  try {
    const stream = await engine.chat.completions.create({
      messages: buildMessages(chat),
      temperature: 0.7,
      max_tokens: 700,
      stream: true,
      extra_body: {
        enable_thinking: false
      }
    });

    for await (const chunk of stream) {
      const content = chunk.choices?.[0]?.delta?.content;

      if (typeof content === "string") {
        answer += content;
        answerElement.textContent = answer;
        $("messages").scrollTop = $("messages").scrollHeight;
      }
    }

    if (!answer.trim()) {
      answer = "I couldn't generate a response. Please try again.";
      answerElement.textContent = answer;
    }

    chat.messages.push({
      role: "assistant",
      content: answer
    });

    saveChats();

  } catch (error) {
    console.error(error);

    answer = "Error: " + (error.message || String(error));
    answerElement.textContent = answer;

    notify("Response generation failed.");

  } finally {
    generating = false;
    updateStatus(true);
    $("userInput").focus();
  }
}

function showPage(page) {
  document.querySelectorAll(".page").forEach(element => {
    element.classList.remove("active");
  });

  document.querySelectorAll(".nav").forEach(element => {
    element.classList.toggle(
      "active",
      element.dataset.page === page
    );
  });

  const pages = {
    chat: "chatPage",
    knowledge: "knowledgePage",
    settings: "settingsPage"
  };

  $(pages[page]).classList.add("active");
}

$("newChat").addEventListener("click", createChat);

document.querySelectorAll(".nav").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});

$("loadButton").addEventListener("click", loadModel);
$("settingsLoad").addEventListener("click", loadModel);

$("chatForm").addEventListener("submit", event => {
  event.preventDefault();
  sendMessage($("userInput").value);
});

$("userInput").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("chatForm").requestSubmit();
  }
});

$("userInput").addEventListener("input", () => {
  const input = $("userInput");
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 160) + "px";
});

document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => {
    sendMessage(button.dataset.prompt);
  });
});

$("teachButton").addEventListener("click", () => {
  const question = $("knowledgeQuestion").value;
  const answer = $("knowledgeAnswer").value;

  if (addKnowledge(question, answer)) {
    $("knowledgeQuestion").value = "";
    $("knowledgeAnswer").value = "";
    notify("Knowledge saved!");
  }
});

$("exportButton").addEventListener("click", () => {
  const data = JSON.stringify(knowledge, null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = "jai-knowledge.json";
  link.click();

  URL.revokeObjectURL(url);
  notify("Knowledge exported.");
});

$("importButton").addEventListener("click", () => {
  $("importFile").click();
});

$("importFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const imported = JSON.parse(await file.text());

    if (!Array.isArray(imported)) {
      throw new Error("Invalid file format.");
    }

    const valid = imported.filter(item =>
      item &&
      typeof item.question === "string" &&
      typeof item.answer === "string"
    );

    knowledge.push(...valid);
    saveKnowledge();
    renderKnowledge();

    notify("Imported " + valid.length + " knowledge items.");

  } catch (error) {
    notify("Import failed: " + error.message);
  }

  event.target.value = "";
});

$("clearChats").addEventListener("click", () => {
  if (!confirm("Delete all chat history?")) return;

  chats = [];
  currentChatId = null;

  saveChats();
  renderChats();
  renderMessages();

  notify("All chats deleted.");
});

renderChats();
renderKnowledge();

if (chats.length > 0) {
  currentChatId = chats[0].id;
  renderChats();
  renderMessages();
} else {
  createChat();
}

updateStatus(false);
