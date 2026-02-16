import { useState, useEffect } from "react";
// @ts-ignore
import scrollbarStyles from "./scrollbar.css?inline";
import { StarIcon } from "./StarIcon";

interface Message {
  id: string;
  text: string;
  timestamp: number;
  isFavorite?: boolean;
}

interface HoveredMessageState {
  msg: Message;
  top: number;
  right: number;
}

const FAVORITES_KEY = "llm-tracker-favorites";
const CHAT_SWITCHED = "llm-tracker-chat-switched";

const App = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);
  const [hoveredMessage, setHoveredMessage] =
    useState<HoveredMessageState | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(
    document.documentElement.classList.contains("dark"),
  );

  // ------------------------------
  // Handle Incoming Messages
  // ------------------------------
  useEffect(() => {
    // Watch for theme changes on <html> element
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === "class") {
          setIsDarkMode(document.documentElement.classList.contains("dark"));
        }
      });
    });
    observer.observe(document.documentElement, { attributes: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleNewMessage = (event: Event) => {
      const customEvent = event as CustomEvent;
      const newMessage = customEvent.detail;

      // --- NEW: Check LocalStorage for existing favorites ---
      try {
        const savedFavorites = JSON.parse(
          localStorage.getItem("llm-tracker-favorites") || "[]",
        );
        if (savedFavorites.includes(newMessage.id)) {
          newMessage.isFavorite = true;
        }
      } catch (e) {
        console.error("Failed to load favorites", e);
      }
      // -----------------------------------------------------

      setMessages((prev) => {
        if (prev.some((m) => m.id === newMessage.id)) return prev;
        return [...prev, newMessage];
      });
    };
    const handleChatSwitched = () => {
      setMessages([]);
    };
    window.addEventListener("llm-tracker-new-message", handleNewMessage);
    window.addEventListener(CHAT_SWITCHED, handleChatSwitched);
    return () => {
      window.removeEventListener("llm-tracker-new-message", handleNewMessage);
      window.removeEventListener(CHAT_SWITCHED, handleChatSwitched);
    };
  }, []);

  const getFavorites = (): string[] => {
    try {
      return JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    } catch {
      return [];
    }
  };

  const saveFavorites = (favorites: string[]) => {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
  };

  const toggleFavorite = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();

    setMessages((prev) => {
      const favorites = new Set(getFavorites());
      const updatedMessages = prev.map((msg) => {
        if (msg.id !== id) return msg;

        const isFavorite = !msg.isFavorite;

        if (isFavorite) {
          favorites.add(id);
        } else {
          favorites.delete(id);
        }

        return { ...msg, isFavorite };
      });

      saveFavorites(Array.from(favorites));
      return updatedMessages;
    });
  };

  const handleScrollTo = (id: string) => {
    const event = new CustomEvent("llm-tracker-scroll-to", { detail: { id } });
    window.dispatchEvent(event);
  };

  const handleMouseEnterItem = (e: React.MouseEvent, msg: Message) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const top = rect.top + rect.height / 2;
    const right = window.innerWidth - rect.left + 50;
    setHoveredMessage({ msg, top, right });
  };

  return (
    <>
      <div
        className={`fixed top-1/2 right-4 -translate-y-1/2 z-50 flex flex-col items-end transition-all duration-300 pointer-events-auto
          ${isSidebarHovered ? "w-fit" : "w-16"} 
        `}
        onMouseEnter={() => setIsSidebarHovered(true)}
        onMouseLeave={() => setIsSidebarHovered(false)}
      >
        <style>{scrollbarStyles}</style>

        {/* Scrollable List Container */}
        <div
          className={`
          flex flex-col gap-3 transition-all duration-300 overflow-y-auto custom-scrollbar max-h-[80vh]
          ${
            isSidebarHovered
              ? `p-3 rounded-xl shadow-2xl outline-none min-w-[60px]  
                 ${
                   isDarkMode
                     ? "bg-gray-900 border-gray-700 hover:border-gray-600"
                     : "bg-white border-transparent hover:border-gray-100"
                 }`
              : "bg-transparent p-2 w-full items-end"
          }
        `}
        >
          {messages.map((msg) => (
            <div
              key={msg.id || msg.text}
              className="relative group flex items-center justify-end gap-2 w-full"
              onMouseEnter={(e) => handleMouseEnterItem(e, msg)} // Capture Position
              onMouseLeave={() => setHoveredMessage(null)}
            >
              {/* The Bar (Minimap Item) */}
              <div
                onClick={() => handleScrollTo(msg.id)}
                className={`
                    h-3 rounded-sm cursor-pointer transition-all duration-200 shadow-sm
                    ${hoveredMessage?.msg.id === msg.id ? "bg-blue-500 w-16" : "bg-gray-400 hover:bg-gray-500 w-12"}
                  `}
              />

              {/* Star Icon (Right Side) */}
              <button
                onClick={(e) => toggleFavorite(e, msg.id)}
                className={`
                      ml-2 text-gray-300 hover:text-yellow-400 transition-all duration-200
                      ${(isSidebarHovered && hoveredMessage?.msg.id === msg.id) || msg.isFavorite ? "opacity-100 scale-100" : "opacity-0 scale-75 pointer-events-none"}
                      ${msg.isFavorite ? "text-yellow-400" : ""}
                  `}
                title="Favorite"
              >
                <StarIcon isFilled={msg.isFavorite} className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* --- Preview component when we hover over the bar(Outside Scroll Container) --- */}
      {hoveredMessage && (
        <div
          className={`fixed w-[24rem] p-5 rounded-2xl shadow-xl border z-[9999] animate-in fade-in slide-in-from-right-2 duration-150 origin-right text-left pointer-events-none
            ${isDarkMode ? "bg-[#033f7a]  text-white" : "bg-white  text-black"}
          `}
          style={{
            top: hoveredMessage.top,
            right: hoveredMessage.right,
            transform: "translateY(-50%)", // Vertically Center
          }}
        >
          {/* Main Text (Question Preview) */}
          <p className="text-black text-sm font-medium leading-relaxed font-sans line-clamp-[8]">
            {hoveredMessage.msg.text}
          </p>
        </div>
      )}
    </>
  );
};

export default App;
