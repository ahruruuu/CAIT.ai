const API_BASE = 'http://localhost:8000/api';

const parseJsonResponse = async (res, fallbackMessage) => {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || fallbackMessage);
  }

  return data;
};

export const api = {
  getConversations: async () => {
    const res = await fetch(`${API_BASE}/conversations`);
    return await res.json();
  },

  createConversation: async (country, language, travelerLanguage) => {
    const fd = new FormData();
    fd.append("country", country);
    fd.append("language", language);
    fd.append("traveler_language", travelerLanguage);
    const res = await fetch(`${API_BASE}/conversations`, { method: 'POST', body: fd });
    return parseJsonResponse(res, 'Failed to create conversation');
  },

  deleteConversation: async (id) => {
    return await fetch(`${API_BASE}/conversations/${id}`, { method: 'DELETE' });
  },

  getMessages: async (convId) => {
    const res = await fetch(`${API_BASE}/conversations/${convId}/messages`);
    return await res.json();
  },

  translateMessage: async (data) => {
    const fd = new FormData();
    Object.keys(data).forEach(key => fd.append(key, data[key]));
    const res = await fetch(`${API_BASE}/translate-message`, { method: 'POST', body: fd });
    return await res.json();
  },

  speechToMessage: async (data, audioBlob) => {
    const fd = new FormData();
    Object.keys(data).forEach(key => fd.append(key, data[key]));
    fd.append("file", new File([audioBlob], "speech.webm", { type: "audio/webm" }));
    const res = await fetch(`${API_BASE}/speech-to-message`, { method: 'POST', body: fd });
    return await res.json();
  },

  textToSpeech: async (text, lang) => {
    const fd = new URLSearchParams();
    fd.append("text", text);
    fd.append("lang", lang);
    const res = await fetch(`${API_BASE}/text-to-speech`, {
      method: 'POST',
      body: fd,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    if (!res.ok) throw new Error("TTS failed");
    return await res.blob();
  },

  getTutorToken: async (conversationId) => {
    const res = await fetch(`${API_BASE}/tutor/token?conversation_id=${conversationId}`);
    if (!res.ok) throw new Error('Failed to get token');
    return await res.json();
  },

  translateOnly: async (text, sourceLang, targetLang) => {
    const fd = new URLSearchParams();
    fd.append("text", text);
    fd.append("source_lang", sourceLang);
    fd.append("target_lang", targetLang);
    const res = await fetch(`${API_BASE}/translate`, {
      method: 'POST',
      body: fd,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    if (!res.ok) throw new Error("Live translate failed");
    return await res.json();
  }
};
