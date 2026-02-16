import { createRoot } from "react-dom/client";
import App from "./App";

console.log("LLM Chat Tracker: Content script loaded.");

const HOST_ID = "llm-chat-tracker-host";
const NEW_MESSAGE_EVENT = "llm-tracker-new-message";
const SCROLL_EVENT = "llm-tracker-scroll-to";
const CHAT_SWITCHED = "llm-tracker-chat-switched";

/* --------------------------------------------------
   UI INJECTION (Shadow DOM)
-------------------------------------------------- */

const mountSidebar = async () => {
  // Prevent duplicate mount
  if (document.getElementById(HOST_ID)) {
    console.warn("LLM Chat Tracker: Already mounted.");
    return;
  }
  const host = document.createElement("div");
  host.id = HOST_ID;

  Object.assign(host.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: "100%",
    height: "100%",
    zIndex: "2147483647",
    pointerEvents: "none",
    backgroundColor: "transparent",
  });

  document.body.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });
  // Load CSS safely
  try {
    const cssUrl = chrome.runtime.getURL("style.css");
    const response = await fetch(cssUrl);
    if (!response.ok) throw new Error("CSS fetch failed");
    const cssText = await response.text();

    const styleTag = document.createElement("style");
    styleTag.textContent = cssText;
    shadow.appendChild(styleTag);

    console.log("LLM Chat Tracker: CSS loaded.");
  } catch (error) {
    console.error("LLM Chat Tracker: CSS load failed.", error);
  }

  const rootDiv = document.createElement("div");
  rootDiv.id = "root";
  shadow.appendChild(rootDiv);

  const root = createRoot(rootDiv);
  root.render(<App />);
};

// Mount UI immediately
mountSidebar();

/* --------------------------------------------------
   SCROLL HANDLING
-------------------------------------------------- */
const handleScrollEvent = (event: Event) => {
  const customEvent = event as CustomEvent<{ id: string }>;
  const targetId = customEvent?.detail?.id;

  if (!targetId) return;

  const targetElement = document.querySelector(
    `[data-tracker-id="${targetId}"]`,
  );

  if (targetElement instanceof HTMLElement) {
    targetElement.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }
};

window.addEventListener(SCROLL_EVENT, handleScrollEvent);

/* --------------------------------------------------
   MESSAGE DETECTION
-------------------------------------------------- */

const processMessageNode = (node: Element) => {
  const userMessage =
    node.querySelector('[data-message-author-role="user"]') ||
    (node.getAttribute("data-message-author-role") === "user" ? node : null);

  if (!userMessage) return;

  if (userMessage.hasAttribute("data-tracker-id")) return;

  const textContent = userMessage.textContent?.trim() || "";
  if (!textContent) return;

  // 1. Generate Stable ID (Content Hash + Index)
  const allUserMessages = Array.from(
    document.querySelectorAll('[data-message-author-role="user"]'),
  );
  const index = allUserMessages.indexOf(userMessage);

  const hash = textContent
    .slice(0, 50)
    .split("")
    .reduce((a, b) => {
      a = (a << 5) - a + b.charCodeAt(0);
      return a & a;
    }, 0);

  const uniqueId =
    "msg_" + Math.abs(hash) + "_" + (index !== -1 ? index : Date.now());

  userMessage.setAttribute("data-tracker-id", uniqueId);

  console.log("LLM Chat Tracker: 💬 Message Detected ->", uniqueId);

  window.dispatchEvent(
    new CustomEvent(NEW_MESSAGE_EVENT, {
      detail: {
        id: uniqueId,
        text: textContent,
        timestamp: Date.now(),
      },
    }),
  );
};

/* --------------------------------------------------
   MUTATION OBSERVER
-------------------------------------------------- */

const observer = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    if (mutation.type !== "childList") continue;

    mutation.addedNodes.forEach((node) => {
      if (!(node instanceof Element)) return;

      processMessageNode(node);

      node
        .querySelectorAll('[data-message-author-role="user"]')
        .forEach((subNode) =>
          processMessageNode(subNode.parentElement || subNode),
        );
    });
  }
});

const chatContainer = document.querySelector("main") || document.body;

observer.observe(chatContainer, {
  childList: true,
  subtree: true,
});

/* --------------------------------------------------
   URL CHANGE DETECTION (Chat Switching)
-------------------------------------------------- */
let lastUrl = location.href;

// Helper: Scan for ANY user message (even if already processed)
const rescanMessages = () => {
  console.log("LLM Chat Tracker: Rescanning DOM for messages...");

  // 1. Process NEW messages (no ID yet)
  document
    .querySelectorAll('[data-message-author-role="user"]')
    .forEach((node) => {
      if (!(node instanceof Element)) return;

      // If it has an ID, it means content.tsx already tagged it.
      // BUT React state might be empty after switch. So we must re-emit event.
      if (node.hasAttribute("data-tracker-id")) {
        const id = node.getAttribute("data-tracker-id") || "";
        const text = node.textContent?.trim() || "";
        if (id && text) {
          window.dispatchEvent(
            new CustomEvent(NEW_MESSAGE_EVENT, {
              detail: {
                id,
                text,
                timestamp: Date.now(),
              },
            }),
          );
        }
      } else {
        // New message found? Process it normally
        processMessageNode(node);
      }
    });
};

new MutationObserver(() => {
  const url = location.href;
  if (url !== lastUrl) {
    lastUrl = url;
    console.log("LLM Chat Tracker: Chat Switched!");

    // Clear React State
    window.dispatchEvent(new CustomEvent(CHAT_SWITCHED));

    // Re-scan multiple times to catch delayed rendering / React hydration
    setTimeout(rescanMessages, 500);
    setTimeout(rescanMessages, 1500);
    setTimeout(rescanMessages, 3000);
  }
}).observe(document.body, { childList: true, subtree: true });

/* --------------------------------------------------
   INITIAL SCAN (optional logging only)
-------------------------------------------------- */
document
  .querySelectorAll('[data-message-author-role="user"]')
  .forEach((node) => {
    const textContent = node.textContent?.trim();
    if (textContent) {
      console.log(
        "LLM Chat Tracker: 🔍 Existing Message found ->",
        textContent,
      );
      // Process initial messages immediately
      processMessageNode(node);
    }
  });
