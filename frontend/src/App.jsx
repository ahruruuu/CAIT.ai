import React, { useState, useRef, useEffect } from 'react';
import ReactSimpleKeyboard from 'react-simple-keyboard';
import 'react-simple-keyboard/build/css/index.css';
import './styles/index.css';

// Components
import ErrorBoundary from './components/ErrorBoundary';
import TutorPanel from './components/TutorPanel';

// Constants
import { COUNTRY_DATA, ALL_LANGUAGES, getLayoutConfig } from './constants/languages';

// Services
import { api } from './services/api';

// Fix for Vite CJS default export interop
const Keyboard = ReactSimpleKeyboard.default || ReactSimpleKeyboard;

function App() {
  const [conversations, setConversations] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [messages, setMessages] = useState([]);

  const [selCountry, setSelCountry] = useState('ES');
  const [selLang, setSelLang] = useState('es');
  const [selTravelerLang, setSelTravelerLang] = useState('en');

  // Input states
  const [inputText, setInputText] = useState('');
  const [currentTurn, setCurrentTurn] = useState('traveler');
  const [isTranslating, setIsTranslating] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [playingMsgId, setPlayingMsgId] = useState(null);
  const [convToDelete, setConvToDelete] = useState(null);

  // AI Tutor States
  const [isTutorMode, setIsTutorMode] = useState(false);
  const [tutorToken, setTutorToken] = useState(null);
  const [tutorUrl, setTutorUrl] = useState(null);
  const [selectedMessageForTutor, setSelectedMessageForTutor] = useState(null);

  // Live speech preview states
  const [liveTranscript, setLiveTranscript] = useState('');
  const [liveTranslation, setLiveTranslation] = useState('');
  const [isLiveTranslating, setIsLiveTranslating] = useState(false);

  // Keyboard States
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [layoutName, setLayoutName] = useState("default");
  const keyboard = useRef(null);

  const messagesEndRef = useRef(null);
  const mediaRecorder = useRef(null);
  const audioChunks = useRef([]);
  const audioObj = useRef(null);
  const speechRecognizer = useRef(null);
  const liveTranslateTimer = useRef(null);

  const liveTranscriptRef = useRef('');
  const silenceTimerRef = useRef(null);
  const isRecordingRef = useRef(false);

  const stopRecording = () => {
    if (isRecordingRef.current) {
      mediaRecorder.current?.stop();
      speechRecognizer.current?.stop();
      clearTimeout(liveTranslateTimer.current);
      clearTimeout(silenceTimerRef.current);
      setIsRecording(false);
      isRecordingRef.current = false;
    }
  };

  // Initial Load
  useEffect(() => {
    loadConversations();
    return () => {
      stopRecording();
      if (audioObj.current) audioObj.current.pause();
    };
  }, []);

  // Conversation Switch
  useEffect(() => {
    if (activeChat) {
      stopRecording();
      loadMessages(activeChat.id);
      setCurrentTurn('traveler');
      setShowKeyboard(false);
      setInputText('');
      setIsTutorMode(false);
      setTutorToken(null);
      setSelectedMessageForTutor(null);
    }
  }, [activeChat]);

  // Turn Change
  useEffect(() => {
    if (keyboard.current) keyboard.current.setInput("");
    setInputText("");
    if (currentTurn === 'traveler') setShowKeyboard(false);
  }, [currentTurn]);

  // Country Auto-Lang
  useEffect(() => {
    const cObj = COUNTRY_DATA.find(c => c.id === selCountry);
    if (cObj?.languages.length > 0) {
      setSelLang(cObj.languages[0].code);
    }
  }, [selCountry]);

  // Auto Scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, showKeyboard, isTranslating, liveTranscript]);

  // Helper Methods
  const getLanguageNativeName = (countryCode, langCode) => {
    const c = COUNTRY_DATA.find(x => x.id === countryCode);
    return c?.languages.find(x => x.code === langCode)?.nativeName || langCode;
  };

  const getLanguageName = (countryCode, langCode) => {
    const c = COUNTRY_DATA.find(x => x.id === countryCode);
    return c?.languages.find(x => x.code === langCode)?.name || langCode;
  };

  const getLanguageNativeNameByCode = (langCode) => {
    return ALL_LANGUAGES.find(x => x.code === langCode)?.nativeName || langCode;
  };

  const getCountryName = (code) => COUNTRY_DATA.find(x => x.id === code)?.name || code;

  // Data Actions
  const loadConversations = async () => {
    try {
      const data = await api.getConversations();
      setConversations(data || []);
    } catch (e) {
      console.error(e);
    }
  };

  const loadMessages = async (convId) => {
    try {
      const data = await api.getMessages(convId);
      setMessages(data || []);
    } catch (e) {
      console.error(e);
    }
  };

  const handleStartChat = async () => {
    try {
      const newChat = await api.createConversation(selCountry, selLang, selTravelerLang);
      setConversations(prev => [newChat, ...prev]);
      setActiveChat(newChat);
    } catch (e) {
      console.error(e);
      alert(e.message || 'Unable to start the conversation. Check that the backend is running.');
    }
  };

  const confirmDeleteConversation = async () => {
    if (!convToDelete) return;
    try {
      await api.deleteConversation(convToDelete);
      if (activeChat?.id === convToDelete) setActiveChat(null);
      loadConversations();
    } catch (e) {
      console.error(e);
    } finally {
      setConvToDelete(null);
    }
  };

  const playVoice = async (text, lang, msgId) => {
    if (!text) return;
    setPlayingMsgId(msgId);
    try {
      const blob = await api.textToSpeech(text, lang);
      const url = URL.createObjectURL(blob);
      if (audioObj.current) audioObj.current.pause();
      audioObj.current = new Audio(url);
      audioObj.current.onended = () => setPlayingMsgId(null);
      audioObj.current.play();
    } catch (e) {
      setPlayingMsgId(null);
    }
  };

  const handleSendText = async () => {
    if (!inputText.trim() || !activeChat) return;
    setIsTranslating(true);
    try {
      const payload = {
        conversation_id: activeChat.id,
        text: inputText,
        sender: currentTurn,
        source_lang: currentTurn === 'traveler' ? (activeChat.traveler_language || 'en') : activeChat.language,
        target_lang: currentTurn === 'traveler' ? activeChat.language : (activeChat.traveler_language || 'en')
      };

      const newMsg = await api.translateMessage(payload);
      setMessages(prev => [...prev, newMsg]);
      setInputText('');
      if (keyboard.current) keyboard.current.setInput('');
      
      playVoice(newMsg.translated_text, payload.target_lang, newMsg.id);
      setShowKeyboard(false);
    } catch (e) {
      console.error(e);
    } finally {
      setIsTranslating(false);
    }
  };

  const doLiveTranslate = async (text) => {
    if (!text.trim() || !activeChat) return;
    setIsLiveTranslating(true);
    try {
      const sourceLang = currentTurn === 'traveler' ? (activeChat.traveler_language || 'en') : activeChat.language;
      const targetLang = currentTurn === 'traveler' ? activeChat.language : (activeChat.traveler_language || 'en');
      const result = await api.translateOnly(text, sourceLang, targetLang);
      setLiveTranslation(result.translated || '');
    } catch (e) {
      // Silently fail — live preview is best-effort
    } finally {
      setIsLiveTranslating(false);
    }
  };

  const sendDetectedText = async (text) => {
    setIsTranslating(true);
    try {
      const payload = {
        conversation_id: activeChat.id,
        text: text,
        sender: currentTurn,
        source_lang: currentTurn === 'traveler' ? (activeChat.traveler_language || 'en') : activeChat.language,
        target_lang: currentTurn === 'traveler' ? activeChat.language : (activeChat.traveler_language || 'en')
      };

      const newMsg = await api.translateMessage(payload);
      setMessages(prev => [...prev, newMsg]);
      playVoice(newMsg.translated_text, payload.target_lang, newMsg.id);
    } catch (e) {
      console.error(e);
    } finally {
      setIsTranslating(false);
      setLiveTranscript('');
      setLiveTranslation('');
      liveTranscriptRef.current = '';
    }
  };

  const toggleRecording = async () => {
    if (isRecordingRef.current) {
      stopRecording();
      return;
    }
    setShowKeyboard(false);
    setLiveTranscript('');
    setLiveTranslation('');
    liveTranscriptRef.current = '';

    // Start live speech recognition (best-effort, not all browsers support it)
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition && activeChat) {
      const sourceLang = currentTurn === 'traveler' ? (activeChat.traveler_language || 'en') : activeChat.language;
      const recognizer = new SpeechRecognition();
      recognizer.lang = sourceLang;
      recognizer.continuous = true;
      recognizer.interimResults = true;

      recognizer.onresult = (event) => {
        let interim = '';
        let final = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0].transcript;
          if (event.results[i].isFinal) final += t;
          else interim += t;
        }
        const combined = (final + interim).trim();
        setLiveTranscript(combined);
        liveTranscriptRef.current = combined;

        // Debounce translate so we don't hammer the backend
        clearTimeout(liveTranslateTimer.current);
        liveTranslateTimer.current = setTimeout(() => {
          if (combined) doLiveTranslate(combined);
        }, 600);

        // Reset silence timeout AFTER they started speaking
        if (combined) {
          clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = setTimeout(() => {
            if (isRecordingRef.current) {
              stopRecording();
            }
          }, 2000);
        }
      };

      recognizer.onerror = () => {}; // Silently ignore errors
      recognizer.start();
      speechRecognizer.current = recognizer;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder.current = new MediaRecorder(stream);
      audioChunks.current = [];
      mediaRecorder.current.ondataavailable = (e) => audioChunks.current.push(e.data);
      mediaRecorder.current.onstop = async () => {
        const audioBlob = new Blob(audioChunks.current, { type: 'audio/webm' });
        mediaRecorder.current.stream.getTracks().forEach(track => track.stop());
        
        if (liveTranscriptRef.current) {
          sendDetectedText(liveTranscriptRef.current);
        } else {
          setLiveTranscript('');
          setLiveTranslation('');
          processSpeech(audioBlob);
        }
      };
      mediaRecorder.current.start();
      setIsRecording(true);
      isRecordingRef.current = true;
    } catch (err) {
      speechRecognizer.current?.stop();
      alert("Microphone access denied.");
    }
  };

  const processSpeech = async (audioBlob) => {
    setIsTranslating(true);
    try {
      const payload = {
        conversation_id: activeChat.id,
        sender: currentTurn,
        source_lang: currentTurn === 'traveler' ? (activeChat.traveler_language || 'en') : activeChat.language,
        target_lang: currentTurn === 'traveler' ? activeChat.language : (activeChat.traveler_language || 'en')
      };

      const newMsg = await api.speechToMessage(payload, audioBlob);
      setMessages(prev => [...prev, newMsg]);
      playVoice(newMsg.translated_text, payload.target_lang, newMsg.id);
    } catch (e) {
      console.error(e);
    } finally {
      setIsTranslating(false);
    }
  };

  const toggleTutorMode = async () => {
    if (isTutorMode) {
      setIsTutorMode(false);
      setTutorToken(null);
      setSelectedMessageForTutor(null);
    } else {
      try {
        const data = await api.getTutorToken(activeChat.id);
        setTutorToken(data.token);
        setTutorUrl(data.url);
        setIsTutorMode(true);
      } catch (e) {
        console.error("Failed to start AI Tutor", e);
        alert("Could not connect to AI Tutor. Check backend logs.");
      }
    }
  };

  const handleMessageClick = (msg) => {
    if (isTutorMode) {
      setSelectedMessageForTutor(msg);
      // Small timeout to reset so it triggers useEffect in TutorPanel again if clicking same msg
      setTimeout(() => setSelectedMessageForTutor(null), 100);
    }
  };

  // UI Handlers
  const onKeyboardKeyPress = button => {
    if (button === "{shift}" || button === "{lock}") {
      setLayoutName(layoutName === "default" ? "shift" : "default");
    }
    if (button === "{enter}") handleSendText();
  };

  const onChangeInput = e => {
    const val = e.target.value;
    setInputText(val);
    if (keyboard.current) keyboard.current.setInput(val);
  };

  const kbConfig = activeChat ? getLayoutConfig(activeChat.language) : {};

  return (
    <div className="app-wrapper">
      {/* Sidebar */}
      <div className="sidebar">
        <div className="sidebar-header">
          <h1>CAIT.ai</h1>
          <div className="brand-description">
            <strong>CAIT</strong><br />
            AI-Powered Conversation Translation Relay<br />
            <em>"Connecting you and the world, one sentence at a time."</em>
          </div>
          <button className="new-chat-btn" onClick={() => setActiveChat(null)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" /></svg>
            New Conversation
          </button>
        </div>
        <div className="history-list">
          {conversations.map(conv => (
            <div key={conv.id} className={`history-item ${activeChat?.id === conv.id ? 'active' : ''}`} onClick={() => setActiveChat(conv)}>
              <div style={{ flex: 1 }}>
                <div className="history-title">{getCountryName(conv.country)} - {getLanguageName(conv.country, conv.language)}</div>
                <div className="history-date">{new Date(conv.created_at).toLocaleString()}</div>
              </div>
              <button className="delete-conv-btn" onClick={(e) => { e.stopPropagation(); setConvToDelete(conv.id); }}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" /></svg>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="chat-area">
        {!activeChat ? (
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
                  {COUNTRY_DATA.find(c => c.id === selCountry)?.languages.map(l => <option key={l.code} value={l.code}>{l.nativeName}</option>)}
                </select>
              </div>
              <button className="start-btn" onClick={handleStartChat}>Start Conversation</button>
            </div>
          </div>
        ) : (
          <>
            <div className="chat-header">
              <div className="chat-info">
                <span className="chat-title">Conversation in {getCountryName(activeChat.country)}</span>
                <span className="chat-subtitle">Target: {getLanguageNativeName(activeChat.country, activeChat.language)}</span>
              </div>
              <div className="mode-toggles">
                <button className={`mode-btn ${!isTutorMode ? 'active' : ''}`} onClick={() => isTutorMode && toggleTutorMode()}>Translate Mode</button>
                <button className={`mode-btn tutor ${isTutorMode ? 'active' : ''}`} onClick={() => !isTutorMode && toggleTutorMode()}>AI Tutor CAIT</button>
              </div>
            </div>

            <div className="messages-container" onClick={() => setShowKeyboard(false)}>
              {messages.map((msg) => {
                const isTraveler = msg.sender === 'traveler';
                const targetVoiceLang = isTraveler ? activeChat.language : (activeChat.traveler_language || 'en');
                return (
                  <div key={msg.id} className={`message-wrapper ${isTraveler ? 'traveler' : 'local'} ${isTutorMode ? 'clickable-msg' : ''}`} onClick={() => handleMessageClick(msg)}>
                    <div className="bubble">
                      <div className="sender-name">{isTraveler ? 'You' : 'Local Speaker'}</div>
                      <div className="msg-text-main">{msg.original_text}</div>
                      <div className="msg-text-sub">{msg.translated_text}</div>
                      <button className="tts-inline-btn" onClick={(e) => { e.stopPropagation(); playVoice(msg.translated_text, targetVoiceLang, msg.id); }}>
                        {playingMsgId === msg.id ? <div className="loader-audio" /> : <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/></svg>}
                      </button>
                    </div>
                  </div>
                );
              })}
              {/* Live speech preview bubble */}
              {(isRecording || isTranslating) && (liveTranscript || liveTranslation) && (
                <div className={`message-wrapper ${currentTurn}`}>
                  <div className="bubble live-preview-bubble">
                    <div className="sender-name live-label">
                      <span className="live-dot" />
                      LIVE
                    </div>
                    <div className="msg-text-main live-transcript">
                      {liveTranscript || <span className="listening-dots"><span>.</span><span>.</span><span>.</span></span>}
                    </div>
                    {(liveTranslation || isLiveTranslating) && (
                      <div className="msg-text-sub">
                        {isLiveTranslating && !liveTranslation
                          ? <span className="listening-dots"><span>.</span><span>.</span><span>.</span></span>
                          : liveTranslation
                        }
                      </div>
                    )}
                  </div>
                </div>
              )}
              {isTranslating && !liveTranscript && <div className="message-wrapper"><div className="loader-small" /></div>}
              <div ref={messagesEndRef} />
            </div>

            <div className="chat-input-wrapper">
              {showKeyboard && currentTurn === 'local' && (
                <div className="virtual-kb-popup">
                  <div className="kb-header">
                    <span>{getLanguageNativeName(activeChat.country, activeChat.language)} Keyboard</span>
                    <button className="kb-close-btn" onClick={() => setShowKeyboard(false)}>×</button>
                  </div>
                  <ErrorBoundary>
                    <Keyboard
                      keyboardRef={r => (keyboard.current = r)}
                      layoutName={layoutName}
                      {...kbConfig}
                      onChange={v => setInputText(v)}
                      onKeyPress={onKeyboardKeyPress}
                      theme="hg-theme-default custom-kb-theme"
                    />
                  </ErrorBoundary>
                </div>
              )}
              <div className="turn-indicator-bar">
                <button className={`turn-btn traveler ${currentTurn === 'traveler' ? 'active' : ''}`} onClick={() => setCurrentTurn('traveler')}>Your Turn</button>
                <button className="switch-arrows-btn" onClick={() => setCurrentTurn(t => t === 'traveler' ? 'local' : 'traveler')}><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M6.99 11L3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z" /></svg></button>
                <button className={`turn-btn local ${currentTurn === 'local' ? 'active' : ''}`} onClick={() => setCurrentTurn('local')}>Local Speaker</button>
              </div>
              <div className="chat-input-area">
                <input
                  type="text" className={`chat-input ${currentTurn}`}
                  placeholder="Type message..." value={inputText}
                  onChange={onChangeInput} onFocus={() => currentTurn === 'local' && setShowKeyboard(true)}
                  onKeyDown={e => e.key === 'Enter' && handleSendText()}
                />
                <button className={`btn-circle send-btn ${currentTurn}`} onClick={handleSendText} disabled={!inputText.trim()}><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" /></svg></button>
                <button className={`btn-circle mic-btn ${currentTurn} ${isRecording ? 'recording' : ''}`} onClick={toggleRecording}><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" /></svg></button>
              </div>
            </div>
          </>
        )}
      </div>

      {isTutorMode && (
        <TutorPanel
          token={tutorToken}
          serverUrl={tutorUrl}
          messageToAnalyze={selectedMessageForTutor}
          tutorContext={{
            countryName: activeChat ? getCountryName(activeChat.country) : '',
            targetLanguageName: activeChat ? getLanguageNativeName(activeChat.country, activeChat.language) : '',
            travelerLanguageName: activeChat ? getLanguageNativeNameByCode(activeChat.traveler_language || 'en') : '',
            targetLangCode: activeChat?.language || 'en',
          }}
          onClose={toggleTutorMode}
        />
      )}

      {/* Modals */}
      {convToDelete && (
        <div className="setup-overlay">
          <div className="setup-card confirm-modal">
            <h2>Delete?</h2>
            <p>This action cannot be undone.</p>
            <div className="modal-actions">
              <button onClick={() => setConvToDelete(null)}>Cancel</button>
              <button className="confirm-delete-btn" onClick={confirmDeleteConversation}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
