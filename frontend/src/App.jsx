import React, { useState, useRef, useEffect } from 'react';
import ReactSimpleKeyboard from 'react-simple-keyboard';
import 'react-simple-keyboard/build/css/index.css';
import './index.css';

// Fix for Vite CJS default export interop
const Keyboard = ReactSimpleKeyboard.default || ReactSimpleKeyboard;

// Import layouts
import english from "simple-keyboard-layouts/build/layouts/english";
import spanish from "simple-keyboard-layouts/build/layouts/spanish";
import french from "simple-keyboard-layouts/build/layouts/french";
import german from "simple-keyboard-layouts/build/layouts/german";
import japanese from "simple-keyboard-layouts/build/layouts/japanese";
import chinese from "simple-keyboard-layouts/build/layouts/chinese";
import hindi from "simple-keyboard-layouts/build/layouts/hindi";
import bengali from "simple-keyboard-layouts/build/layouts/bengali";
import brazilian from "simple-keyboard-layouts/build/layouts/brazilian";
import russian from "simple-keyboard-layouts/build/layouts/russian";
import italian from "simple-keyboard-layouts/build/layouts/italian";
import korean from "simple-keyboard-layouts/build/layouts/korean";

const LAYOUT_MAP = {
  'en': english,
  'es': spanish,
  'ca': spanish,
  'fr': french,
  'de': german,
  'ja': japanese,
  'zh-cn': chinese,
  'hi': hindi,
  'bn': bengali,
  'pt': brazilian,
  'ru': russian,
  'it': italian,
  'ko': korean
};

const getLayoutConfig = (langCode) => {
  try {
    const layoutMod = LAYOUT_MAP[langCode];
    if (!layoutMod) return {};
    const obj = layoutMod.default || layoutMod;
    if (!obj || !obj.layout) return {};
    return { layout: obj.layout, display: obj.display };
  } catch (e) {
    return {};
  }
};

const COUNTRY_DATA = [
  { id: 'US', name: 'United States', languages: [{ code: 'en', name: 'English', nativeName: 'English' }] },
  { id: 'ES', name: 'Spain', languages: [{ code: 'es', name: 'Spanish', nativeName: 'Español' }, { code: 'ca', name: 'Catalan', nativeName: 'Català' }] },
  { id: 'FR', name: 'France', languages: [{ code: 'fr', name: 'French', nativeName: 'Français' }] },
  { id: 'DE', name: 'Germany', languages: [{ code: 'de', name: 'German', nativeName: 'Deutsch' }] },
  { id: 'JP', name: 'Japan', languages: [{ code: 'ja', name: 'Japanese', nativeName: '日本語 (Nihongo)' }] },
  { id: 'CN', name: 'China', languages: [{ code: 'zh-cn', name: 'Chinese (Simplified)', nativeName: '中文 (Zhōngwén)' }] },
  { id: 'IN', name: 'India', languages: [{ code: 'hi', name: 'Hindi', nativeName: 'हिन्दी (Hindī)' }, { code: 'bn', name: 'Bengali', nativeName: 'বাংলা (Bangla)' }] },
  { id: 'BR', name: 'Brazil', languages: [{ code: 'pt', name: 'Portuguese', nativeName: 'Português' }] },
  { id: 'RU', name: 'Russia', languages: [{ code: 'ru', name: 'Russian', nativeName: 'Русский (Russkiy)' }] },
  { id: 'IT', name: 'Italy', languages: [{ code: 'it', name: 'Italian', nativeName: 'Italiano' }] },
  { id: 'KR', name: 'South Korea', languages: [{ code: 'ko', name: 'Korean', nativeName: '한국어 (Hangugeo)' }] }
];

const ALL_LANGUAGES = (() => {
  const map = new Map();
  COUNTRY_DATA.forEach(c => {
    c.languages.forEach(l => map.set(l.code, l));
  });
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
})();

const API_BASE = 'http://localhost:8000/api';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '20px', background: '#fee', color: '#c00', zIndex: 9999, position: 'absolute', top: 0, left: 0, right: 0 }}>
          <h3>Keyboard Widget Crashed</h3>
          <pre style={{ fontSize: '11px', whiteSpace: 'pre-wrap' }}>{this.state.error?.toString()}</pre>
          <button onClick={() => this.setState({ hasError: false })}>Dismiss</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  const [conversations, setConversations] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [messages, setMessages] = useState([]);

  const [selCountry, setSelCountry] = useState('ES');
  const [selLang, setSelLang] = useState('es');
  const [selTravelerLang, setSelTravelerLang] = useState('en');

  // Input states
  const [inputText, setInputText] = useState('');
  const [currentTurn, setCurrentTurn] = useState('traveler'); // 'traveler' or 'local'
  const [isTranslating, setIsTranslating] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [playingMsgId, setPlayingMsgId] = useState(null);
  const [convToDelete, setConvToDelete] = useState(null);

  // Keyboard States
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [layoutName, setLayoutName] = useState("default");
  const keyboard = useRef(null);

  const messagesEndRef = useRef(null);
  const mediaRecorder = useRef(null);
  const audioChunks = useRef([]);
  const audioObj = useRef(null);

  useEffect(() => {
    fetchConversations();
  }, []);

  useEffect(() => {
    if (activeChat) {
      fetchMessages(activeChat.id);
      setCurrentTurn('traveler');
      setShowKeyboard(false);
      setInputText('');
    }
  }, [activeChat]);

  useEffect(() => {
    if (keyboard.current) {
      keyboard.current.setInput("");
    }
    setInputText("");
    if (currentTurn === 'traveler') {
      setShowKeyboard(false);
    }
  }, [currentTurn]);

  useEffect(() => {
    if (selCountry) {
      const cObj = COUNTRY_DATA.find(c => c.id === selCountry);
      if (cObj && cObj.languages.length > 0) {
        setSelLang(cObj.languages[0].code);
      }
    }
  }, [selCountry]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, showKeyboard, isTranslating]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const getLanguageNativeName = (countryCode, langCode) => {
    const c = COUNTRY_DATA.find(x => x.id === countryCode);
    if (!c) return langCode;
    const l = c.languages.find(x => x.code === langCode);
    return l ? l.nativeName : langCode;
  };

  const getLanguageName = (countryCode, langCode) => {
    const c = COUNTRY_DATA.find(x => x.id === countryCode);
    if (!c) return langCode;
    const l = c.languages.find(x => x.code === langCode);
    return l ? l.name : langCode;
  };

  const getLanguageNativeNameByCode = (langCode) => {
    const l = ALL_LANGUAGES.find(x => x.code === langCode);
    return l ? l.nativeName : langCode;
  };

  const fetchConversations = async () => {
    try {
      const res = await fetch(`${API_BASE}/conversations`);
      const data = await res.json();
      setConversations(data || []);
    } catch (e) {
      console.error(e);
    }
  };

  const requestDeleteConversation = (e, convId) => {
    e.stopPropagation();
    setConvToDelete(convId);
  };

  const confirmDeleteConversation = async () => {
    if (!convToDelete) return;
    try {
      await fetch(`${API_BASE}/conversations/${convToDelete}`, { method: 'DELETE' });
      if (activeChat && activeChat.id === convToDelete) {
        setActiveChat(null);
      }
      fetchConversations();
    } catch (e) {
      console.error("Failed to delete", e);
    } finally {
      setConvToDelete(null);
    }
  };

  const fetchMessages = async (convId) => {
    try {
      const res = await fetch(`${API_BASE}/conversations/${convId}/messages`);
      const data = await res.json();
      setMessages(data || []);
    } catch (e) {
      console.error(e);
    }
  };

  const handleStartChat = async () => {
    try {
      const fd = new FormData();
      fd.append("country", selCountry);
      fd.append("language", selLang);
      fd.append("traveler_language", selTravelerLang);

      const res = await fetch(`${API_BASE}/conversations`, { method: 'POST', body: fd });
      const newChat = await res.json();
      setConversations([newChat, ...conversations]);
      setActiveChat(newChat);
    } catch (e) {
      console.error(e);
    }
  };

  const playVoice = async (text, lang, msgId) => {
    if (!text) return;
    setPlayingMsgId(msgId);
    try {
      const fd = new URLSearchParams();
      fd.append("text", text);
      fd.append("lang", lang);

      const res = await fetch(`${API_BASE}/text-to-speech`, {
        method: 'POST',
        body: fd,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      });
      if (!res.ok) throw new Error("TTS failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      if (audioObj.current) audioObj.current.pause();
      audioObj.current = new Audio(url);
      audioObj.current.onended = () => setPlayingMsgId(null);
      audioObj.current.play();
    } catch (e) {
      console.error(e);
      setPlayingMsgId(null);
    }
  };

  const handleSendText = async () => {
    if (!inputText.trim() || !activeChat) return;
    setIsTranslating(true);
    try {
      const fd = new FormData();
      fd.append("conversation_id", activeChat.id);
      fd.append("text", inputText);
      fd.append("sender", currentTurn);

      if (currentTurn === 'traveler') {
        fd.append("source_lang", activeChat.traveler_language || 'en');
        fd.append("target_lang", activeChat.language);
      } else {
        fd.append("source_lang", activeChat.language);
        fd.append("target_lang", activeChat.traveler_language || 'en');
      }

      const res = await fetch(`${API_BASE}/translate-message`, { method: 'POST', body: fd });
      const newMsg = await res.json();
      setMessages(prev => [...prev, newMsg]);

      setInputText('');
      if (keyboard.current) keyboard.current.setInput('');

      const targetLang = currentTurn === 'traveler' ? activeChat.language : (activeChat.traveler_language || 'en');
      playVoice(newMsg.translated_text, targetLang, newMsg.id);

      setShowKeyboard(false);

    } catch (e) {
      console.error(e);
    } finally {
      setIsTranslating(false);
    }
  };

  const toggleRecording = async () => {
    if (isRecording) {
      if (mediaRecorder.current) mediaRecorder.current.stop();
      setIsRecording(false);
      return;
    }
    setShowKeyboard(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder.current = new MediaRecorder(stream);
      audioChunks.current = [];

      mediaRecorder.current.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunks.current.push(e.data);
      };

      mediaRecorder.current.onstop = async () => {
        const audioBlob = new Blob(audioChunks.current, { type: 'audio/webm' });
        mediaRecorder.current.stream.getTracks().forEach(track => track.stop());
        await processSpeech(audioBlob);
      };

      mediaRecorder.current.start();
      setIsRecording(true);
    } catch (err) {
      console.error("Mic error:", err);
      alert("Microphone access denied.");
    }
  };

  const processSpeech = async (audioBlob) => {
    setIsTranslating(true);
    try {
      const fd = new FormData();
      fd.append("conversation_id", activeChat.id);
      fd.append("sender", currentTurn);

      if (currentTurn === 'traveler') {
        fd.append("source_lang", activeChat.traveler_language || 'en');
        fd.append("target_lang", activeChat.language);
      } else {
        fd.append("source_lang", activeChat.language);
        fd.append("target_lang", activeChat.traveler_language || 'en');
      }

      fd.append("file", new File([audioBlob], "speech.webm", { type: "audio/webm" }));

      const res = await fetch(`${API_BASE}/speech-to-message`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error("STT failed");
      const newMsg = await res.json();
      setMessages(prev => [...prev, newMsg]);

      const targetLang = currentTurn === 'traveler' ? activeChat.language : (activeChat.traveler_language || 'en');
      playVoice(newMsg.translated_text, targetLang, newMsg.id);

    } catch (e) {
      console.error(e);
    } finally {
      setIsTranslating(false);
    }
  };

  const getCountryName = (code) => {
    const c = COUNTRY_DATA.find(x => x.id === code);
    return c ? c.name : code;
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendText();
    }
  };

  const toggleTurn = () => {
    setCurrentTurn(prev => prev === 'traveler' ? 'local' : 'traveler');
  };

  // Keyboard Handlers
  const onKeyboardChange = input => {
    setInputText(input);
  };

  const onKeyboardKeyPress = button => {
    if (button === "{shift}" || button === "{lock}") {
      setLayoutName(layoutName === "default" ? "shift" : "default");
    }
    if (button === "{enter}" || button === "{enter}") {
      handleSendText();
    }
  };

  const onChangeInput = e => {
    const val = e.target.value;
    setInputText(val);
    if (keyboard.current) {
      keyboard.current.setInput(val);
    }
  };

  const handleInputFocus = () => {
    if (currentTurn === 'local' && activeChat) {
      setShowKeyboard(true);
    }
  };

  const kbConfig = activeChat ? getLayoutConfig(activeChat.language) : {};
  const kbProps = {};
  if (kbConfig.layout) kbProps.layout = kbConfig.layout;
  if (kbConfig.display) kbProps.display = kbConfig.display;

  return (
    <div className="app-wrapper">

      <div className="sidebar">
        <div className="sidebar-header">
          <h1>CAIT.ai</h1>
          <div className="brand-description">
            <strong>CAIT</strong><br />
            AI-Powered Conversation Translation Relay<br />
            <em>"Connecting you and the world, one sentence at a time."</em>
          </div>
          <button className="new-chat-btn" onClick={() => setActiveChat(null)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
              <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
            </svg>
            New Conversation
          </button>
        </div>
        <div className="history-list">
          {conversations.map(conv => (
            <div
              key={conv.id}
              className={`history-item ${activeChat?.id === conv.id ? 'active' : ''}`}
              onClick={() => setActiveChat(conv)}
            >
              <div style={{ flex: 1 }}>
                <div className="history-title">{getCountryName(conv.country)} - {getLanguageName(conv.country, conv.language)}</div>
                <div className="history-date">{new Date(conv.created_at).toLocaleString()}</div>
              </div>
              <button
                className="delete-conv-btn"
                title="Delete Conversation"
                onClick={(e) => requestDeleteConversation(e, conv.id)}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                  <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="chat-area">
        {!activeChat && (
          <div className="setup-overlay">
            <div className="setup-card">
              <h2>Start Translation</h2>
              <div className="select-group">
                <label>Your Native Language</label>
                <select value={selTravelerLang} onChange={(e) => setSelTravelerLang(e.target.value)}>
                  {ALL_LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.name} ({l.nativeName})</option>)}
                </select>
              </div>
              <div className="select-group">
                <label>Country Destination</label>
                <select value={selCountry} onChange={(e) => setSelCountry(e.target.value)}>
                  {COUNTRY_DATA.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="select-group">
                <label>Target Native Language</label>
                <select value={selLang} onChange={(e) => setSelLang(e.target.value)}>
                  {COUNTRY_DATA.find(c => c.id === selCountry)?.languages.map(l => (
                    <option key={l.code} value={l.code}>{l.nativeName}</option>
                  ))}
                </select>
              </div>
              <button className="start-btn" onClick={handleStartChat}>Start Conversation</button>
            </div>
          </div>
        )}

        {/* Chat Header */}
        {activeChat && (
          <div className="chat-header">
            <div className="chat-info">
              <span className="chat-title">Conversation in {getCountryName(activeChat.country)}</span>
              <span className="chat-subtitle">Target: {getLanguageNativeName(activeChat.country, activeChat.language)} ({getLanguageName(activeChat.country, activeChat.language)})</span>
            </div>
          </div>
        )}

        {/* Messages */}
        <div className="messages-container" onClick={() => setShowKeyboard(false)}>
          {messages.map((msg) => {
            const isTraveler = msg.sender === 'traveler';
            return (
              <div key={msg.id} className={`message-wrapper ${isTraveler ? 'traveler' : 'local'}`}>
                <div className="bubble">
                  <div className="sender-name">{isTraveler ? 'You' : 'Local Speaker'}</div>
                  <div className="msg-text-main">{msg.original_text}</div>
                  <div className="msg-text-sub">{msg.translated_text}</div>

                  <button
                    className="tts-inline-btn"
                    title="Play voice"
                    onClick={(e) => {
                      e.stopPropagation();
                      const voiceLang = isTraveler ? activeChat.language : (activeChat.traveler_language || 'en');
                      playVoice(msg.translated_text, voiceLang, msg.id);
                    }}
                  >
                    {playingMsgId === msg.id ? (
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                        <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                        <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
            );
          })}

          {isTranslating && (
            <div className="message-wrapper">
              <div className="bubble" style={{ background: 'transparent', boxShadow: 'none' }}>
                <div className="loader-small"></div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} style={{ height: 1 }} />
        </div>

        {/* Input Area */}
        {activeChat && (
          <div className="chat-input-wrapper">
            {showKeyboard && currentTurn === 'local' && (
              <div className="virtual-kb-popup">
                <div className="kb-header">
                  <span>{getLanguageNativeName(activeChat.country, activeChat.language)} Keyboard</span>
                  <button className="kb-close-btn" onClick={() => setShowKeyboard(false)}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" /></svg>
                  </button>
                </div>
                <ErrorBoundary>
                  <Keyboard
                    keyboardRef={r => (keyboard.current = r)}
                    layoutName={layoutName}
                    {...kbProps}
                    onChange={onKeyboardChange}
                    onKeyPress={onKeyboardKeyPress}
                    theme={"hg-theme-default custom-kb-theme"}
                  />
                </ErrorBoundary>
              </div>
            )}
            <div className="turn-indicator-bar">
              <button className={`turn-btn ${currentTurn === 'traveler' ? 'active traveler' : ''}`} onClick={() => setCurrentTurn('traveler')}>
                Your Turn ({getLanguageNativeNameByCode(activeChat.traveler_language || 'en')})
              </button>
              <div className="turn-divider">
                <button className="switch-arrows-btn" onClick={toggleTurn} title="Switch active speaker">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                    <path d="M6.99 11L3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z" />
                  </svg>
                </button>
              </div>
              <button className={`turn-btn ${currentTurn === 'local' ? 'active local' : ''}`} onClick={() => setCurrentTurn('local')}>
                Local Speaker ({getLanguageNativeName(activeChat.country, activeChat.language)})
              </button>
            </div>

            <div className="chat-input-area">
              <input
                type="text"
                className={`chat-input ${currentTurn}`}
                placeholder={currentTurn === 'traveler' ? `Type in ${getLanguageNativeNameByCode(activeChat.traveler_language || 'en')}...` : `Type in ${getLanguageNativeName(activeChat.country, activeChat.language)}...`}
                value={inputText}
                onChange={onChangeInput}
                onKeyDown={handleKeyDown}
                onFocus={handleInputFocus}
              />
              <button className={`btn-circle send-btn ${currentTurn}`} title="Send Text" onClick={handleSendText} disabled={isTranslating || !inputText.trim() || isRecording}>
                <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                  <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                </svg>
              </button>
              <button
                className={`btn-circle mic-btn ${currentTurn} ${isRecording ? 'recording' : ''}`}
                title="Record Voice"
                onClick={toggleRecording}
                disabled={isTranslating}
              >
                <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                  <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.91-3c-.49 0-.9.36-.98.85C16.52 14.2 14.47 16 12 16s-4.52-1.8-4.93-4.15c-.08-.49-.49-.85-.98-.85-.61 0-1.09.54-1 1.14.49 3 2.89 5.35 5.91 5.78V20c0 .55.45 1 1 1s1-.45 1-1v-2.08c3.02-.43 5.42-2.78 5.91-5.78.1-.6-.39-1.14-1-1.14z" />
                </svg>
              </button>
            </div>

          </div>
        )}

        {/* Delete Confirmation Modal */}
        {convToDelete && (
          <div className="setup-overlay">
            <div className="setup-card confirm-modal">
              <h2>Delete Conversation</h2>
              <p>Are you sure you want to delete this conversation? This action cannot be undone.</p>
              <div className="modal-actions">
                <button className="cancel-btn" onClick={() => setConvToDelete(null)}>Cancel</button>
                <button className="confirm-delete-btn" onClick={confirmDeleteConversation}>Yes, Delete</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
