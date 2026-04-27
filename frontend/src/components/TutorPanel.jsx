import React, { useEffect, useState, useRef, useCallback } from 'react';
import { LiveKitRoom, RoomAudioRenderer, useRoomContext, VoiceAssistantControlBar, BarVisualizer, useVoiceAssistant } from '@livekit/components-react';
import '@livekit/components-styles';
import ReactSimpleKeyboard from 'react-simple-keyboard';
import 'react-simple-keyboard/build/css/index.css';
import { getLayoutConfig } from '../constants/languages';

const Keyboard = ReactSimpleKeyboard.default || ReactSimpleKeyboard;

const buildMessageAnalysisPrompt = (message, tutorContext) => {
  if (!message) {
    return null;
  }

  return [
    `Please analyze this ${message.sender === 'traveler' ? 'traveler' : 'local speaker'} message from the conversation.`,
    `Target language: ${tutorContext.targetLanguageName}.`,
    `Traveler language: ${tutorContext.travelerLanguageName}.`,
    `Original: "${message.original_text}"`,
    `Translated: "${message.translated_text}"`,
    'Please explain:',
    '1. Literal translation',
    '2. Natural conversational meaning',
    '3. Word-by-word breakdown',
    '4. Grammar explanation',
    '5. Cultural context if relevant',
    '6. Alternative replies labeled Casual, Polite, Formal, and Friendly conversational',
  ].join('\n');
};

const buildPracticePrompt = (practiceText, tutorContext) => {
  return [
    `Please review my practice reply in ${tutorContext.targetLanguageName}.`,
    `Practice reply: "${practiceText}"`,
    'Evaluate grammar, naturalness, and politeness.',
    'Then suggest an improved version and explain the changes.',
  ].join('\n');
};

const buildQuickPrompt = (type, message, tutorContext) => {
  if (!message) {
    return null;
  }

  const quotedMessage = `Original: "${message.original_text}"\nTranslated: "${message.translated_text}"`;
  const promptMap = {
    meaning: `What does this sentence really mean in natural ${tutorContext.travelerLanguageName}?\n${quotedMessage}`,
    grammar: `Explain the grammar of this message in a teaching-focused way.\n${quotedMessage}`,
    reply: `How else could the other person reply to this message? Give Casual, Polite, Formal, and Friendly conversational versions.\n${quotedMessage}`,
    why: `Why did they reply like this in this conversation context? Explain the tone, intention, and cultural nuance if relevant.\n${quotedMessage}`,
  };

  return promptMap[type] || null;
};

const buildPronunciationPrompt = (transcript, target, tutorContext) => [
  `I tried to pronounce the following in ${tutorContext.targetLanguageName}:`,
  `Target phrase: "${target}"`,
  `What I said (transcribed): "${transcript}"`,
  'Please evaluate my pronunciation: what did I get right, what should I improve, and give me practical tips.',
].join('\n');

// Must be inside LiveKitRoom so room context is available
const TutorChatController = ({ queuedItem }) => {
  const room = useRoomContext();
  const lastIdRef = useRef(null);

  useEffect(() => {
    if (queuedItem && room?.localParticipant && queuedItem.id !== lastIdRef.current) {
      lastIdRef.current = queuedItem.id;
      const payload = new TextEncoder().encode(JSON.stringify({ message: queuedItem.prompt }));
      room.localParticipant.publishData(payload, { reliable: true, topic: 'cait-prompt' }).catch(() => {});
    }
  }, [queuedItem, room]);

  return null;
};

const TutorVisualizer = () => {
    const { state, audioTrack } = useVoiceAssistant();
    return (
        <div className="tutor-visualizer-container">
            <div className={`tutor-status ${state}`}>
              {state === 'listening' || state === 'thinking' || state === 'speaking'
                ? `CAIT is ${state}…`
                : state === 'connected' ? 'CAIT is ready' : state}
            </div>
            <BarVisualizer state={state} barCount={5} trackRef={audioTrack} className="cait-visualizer" />
            <VoiceAssistantControlBar controls={{ leave: false }} />
        </div>
    )
}

export default function TutorPanel({ token, serverUrl, messageToAnalyze, tutorContext, onClose }) {
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [queuedItem, setQueuedItem] = useState(null);   // {id, prompt}
  const [promptSentCount, setPromptSentCount] = useState(0);

  // Practice state
  const [practiceText, setPracticeText] = useState('');
  const [showPracticeKb, setShowPracticeKb] = useState(false);
  const [practiceKbLayout, setPracticeKbLayout] = useState('default');
  const [isPracticeMicRecording, setIsPracticeMicRecording] = useState(false);

  const practiceKbRef = useRef(null);
  const practiceSpeechRef = useRef(null);

  const practiceKbConfig = tutorContext.targetLangCode
    ? getLayoutConfig(tutorContext.targetLangCode)
    : {};

  // Core: create a uniquely-id'd queued item so same prompt type can be re-sent
  const sendPrompt = useCallback((prompt) => {
    if (!prompt) return;
    setQueuedItem({ id: Date.now(), prompt });
    setPromptSentCount(c => c + 1);
  }, []);

  // Auto-analyze when a message bubble is clicked
  useEffect(() => {
    if (!messageToAnalyze) return;
    setSelectedMessage(messageToAnalyze);
    sendPrompt(buildMessageAnalysisPrompt(messageToAnalyze, tutorContext));
  }, [messageToAnalyze]);   // eslint-disable-line react-hooks/exhaustive-deps

  const sendQuickPrompt = (type) => {
    const prompt = buildQuickPrompt(type, selectedMessage, tutorContext);
    if (prompt) sendPrompt(prompt);
  };

  const reviewPracticeReply = () => {
    if (!practiceText.trim()) return;
    sendPrompt(buildPracticePrompt(practiceText.trim(), tutorContext));
    setPracticeText('');
    setShowPracticeKb(false);
    if (practiceKbRef.current) practiceKbRef.current.setInput('');
  };

  const togglePracticeMic = async () => {
    if (isPracticeMicRecording) {
      practiceSpeechRef.current?.stop();
      setIsPracticeMicRecording(false);
      return;
    }

    const targetPhrase = practiceText.trim() || selectedMessage?.original_text || '';

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Pronunciation check is not supported in this browser.');
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = tutorContext.targetLangCode || 'en';
      rec.continuous = false;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onstart = () => setIsPracticeMicRecording(true);
      rec.onresult = (e) => {
        const transcript = e.results[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          sendPrompt(buildPronunciationPrompt(transcript, targetPhrase || transcript, tutorContext));
        }
      };
      rec.onerror = () => setIsPracticeMicRecording(false);
      rec.onend = () => setIsPracticeMicRecording(false);
      rec.start();
      practiceSpeechRef.current = rec;
    } catch {
      setIsPracticeMicRecording(false);
      alert('Could not start the pronunciation microphone.');
    }
  };

  if (!token || !serverUrl) return <div className="tutor-panel-loading"><div className="loader-small" /></div>;

  return (
    <div className="tutor-panel">
      <div className="tutor-panel-header">
        <h2>CAIT AI Tutor</h2>
        <button className="tutor-close-btn" onClick={onClose}>×</button>
      </div>

      <LiveKitRoom
        serverUrl={serverUrl}
        token={token}
        connect={true}
        audio={true}
        video={false}
        className="tutor-livekit-room"
      >
        <RoomAudioRenderer />
        <TutorChatController queuedItem={queuedItem} />

        <div className="tutor-panel-scroll">
          {/* Intro */}
          <div className="tutor-panel-intro">
            <h3>Learn From This Conversation</h3>
            <p>Click any chat bubble to ask CAIT about meaning, grammar, tone, or better reply options.</p>
            <div className="tutor-context-meta">
              <span>{tutorContext.countryName}</span>
              <span>{tutorContext.targetLanguageName}</span>
              <span>{tutorContext.travelerLanguageName}</span>
            </div>
            {promptSentCount > 0 && (
              <div className="tutor-sent-indicator">
                ✓ {promptSentCount} prompt{promptSentCount > 1 ? 's' : ''} sent — listen for CAIT's voice reply
              </div>
            )}
          </div>

          {/* Selected message analysis */}
          {selectedMessage && (
            <div className="selected-message-card">
              <div className="selected-message-label">Selected Message</div>
              <div className="selected-message-main">{selectedMessage.original_text}</div>
              <div className="selected-message-sub">{selectedMessage.translated_text}</div>
              <div className="tutor-quick-actions">
                <button type="button" onClick={() => sendQuickPrompt('why')}>Why this reply?</button>
                <button type="button" onClick={() => sendQuickPrompt('meaning')}>Natural meaning</button>
                <button type="button" onClick={() => sendQuickPrompt('grammar')}>Explain grammar</button>
                <button type="button" onClick={() => sendQuickPrompt('reply')}>Alternative replies</button>
              </div>
            </div>
          )}

          {/* Practice mode */}
          <div className="practice-card">
            <div className="practice-card-header">Practice Mode</div>
            <p>
              Try your own reply in {tutorContext.targetLanguageName}. CAIT will review grammar,
              naturalness, and politeness. Use the mic to check your pronunciation.
            </p>
            <textarea
              className="practice-input"
              value={practiceText}
              onChange={(e) => {
                setPracticeText(e.target.value);
                if (practiceKbRef.current) practiceKbRef.current.setInput(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  reviewPracticeReply();
                }
              }}
              placeholder={`Write your reply in ${tutorContext.targetLanguageName}…`}
            />

            <div className="practice-actions">
              {/* Pronunciation mic */}
              <button
                type="button"
                className={`practice-mic-btn ${isPracticeMicRecording ? 'recording' : ''}`}
                onClick={togglePracticeMic}
                title="Check pronunciation"
              >
                {isPracticeMicRecording ? (
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M6 6h12v12H6z"/></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                    <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z"/>
                    <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
                  </svg>
                )}
                {isPracticeMicRecording ? 'Stop' : 'Pronunciation'}
              </button>

              {/* Language keyboard toggle */}
              <button
                type="button"
                className={`practice-kb-toggle-btn ${showPracticeKb ? 'active' : ''}`}
                onClick={() => {
                  setShowPracticeKb(s => !s);
                  setPracticeKbLayout('default');
                }}
                title="Toggle language keyboard"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                  <path d="M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z"/>
                </svg>
                Keyboard
              </button>

              {/* Submit */}
              <button
                type="button"
                className="practice-submit-btn"
                onClick={reviewPracticeReply}
                disabled={!practiceText.trim()}
              >
                Review Reply
              </button>
            </div>

            {/* Virtual keyboard */}
            {showPracticeKb && (
              <div className="practice-kb-container">
                <Keyboard
                  keyboardRef={r => (practiceKbRef.current = r)}
                  layoutName={practiceKbLayout}
                  {...practiceKbConfig}
                  onChange={v => setPracticeText(v)}
                  onKeyPress={btn => {
                    if (btn === '{shift}' || btn === '{lock}') {
                      setPracticeKbLayout(l => l === 'default' ? 'shift' : 'default');
                    }
                    if (btn === '{enter}') reviewPracticeReply();
                  }}
                  theme="hg-theme-default custom-kb-theme"
                />
              </div>
            )}
          </div>
        </div>

        <TutorVisualizer />
      </LiveKitRoom>
    </div>
  );
}
