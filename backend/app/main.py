from fastapi import FastAPI, UploadFile, File, Form, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
import whisper
from deep_translator import GoogleTranslator
from gtts import gTTS
import os
import uuid
from sqlalchemy.orm import Session

from . import models
from .database import engine, get_db
import json

# Create database tables
models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="AI Real-Time Conversation Translator")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# AI Models and components
# Load model once on startup
model = whisper.load_model("tiny")

# Ensure temp directory exists relative to backend root
TEMP_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "temp")
os.makedirs(TEMP_DIR, exist_ok=True)


def normalize_language_code(lang_code: str) -> str:
    if lang_code == "zh-cn":
        return "zh-CN"
    return lang_code


def translate_text(text: str, source_lang: str, target_lang: str) -> str:
    translator = GoogleTranslator(
        source=normalize_language_code(source_lang),
        target=normalize_language_code(target_lang),
    )
    return translator.translate(text)

@app.get("/")
def read_root():
    return {"message": "AI Translator Chat API"}

@app.post("/api/translate")
def translate_text_only(
    text: str = Form(...),
    source_lang: str = Form("en"),
    target_lang: str = Form("es"),
):
    """Lightweight translate-only endpoint — no DB writes. Used for live speech preview."""
    try:
        translated_text = translate_text(text, source_lang, target_lang)
        return {"original": text, "translated": translated_text}
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/conversations")
def create_conversation(
    country: str = Form(...), 
    language: str = Form(...), 
    traveler_language: str = Form("en"), 
    db: Session = Depends(get_db)
):
    conv = models.Conversation(country=country, language=language, traveler_language=traveler_language)
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv

@app.get("/api/conversations")
def list_conversations(db: Session = Depends(get_db)):
    return db.query(models.Conversation).order_by(models.Conversation.created_at.desc()).all()

@app.delete("/api/conversations/{conv_id}")
def delete_conversation(conv_id: int, db: Session = Depends(get_db)):
    conv = db.query(models.Conversation).filter(models.Conversation.id == conv_id).first()
    if not conv:
        return JSONResponse(status_code=404, content={"error": "Conversation not found"})
    
    # Related messages are deleted automatically if CASCADE is working, 
    # but we'll do it explicitly for safety in SQLite
    db.query(models.Message).filter(models.Message.conversation_id == conv_id).delete()
    db.delete(conv)
    db.commit()
    return {"message": "Success"}

@app.get("/api/conversations/{conv_id}/messages")
def get_messages(conv_id: int, db: Session = Depends(get_db)):
    return db.query(models.Message).filter(models.Message.conversation_id == conv_id).order_by(models.Message.timestamp).all()

@app.post("/api/translate-message")
def translate_message(
    conversation_id: int = Form(...), 
    text: str = Form(...), 
    source_lang: str = Form("en"),
    target_lang: str = Form("es"), 
    sender: str = Form("traveler"),
    db: Session = Depends(get_db)
):
    try:
        translated_text = translate_text(text, source_lang, target_lang)
        
        msg = models.Message(
            conversation_id=conversation_id,
            sender=sender,
            original_text=text,
            translated_text=translated_text,
            detected_language=source_lang
        )
        db.add(msg)
        db.commit()
        db.refresh(msg)
        return msg
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/speech-to-message")
def speech_to_message(
    conversation_id: int = Form(...), 
    source_lang: str = Form("en"),
    target_lang: str = Form("es"),
    sender: str = Form("traveler"),
    file: UploadFile = File(...), 
    db: Session = Depends(get_db)
):
    try:
        original_filename = file.filename or "speech.webm"
        file_ext = os.path.splitext(original_filename)[1] or '.webm'
        temp_filename = f"{uuid.uuid4()}{file_ext}"
        temp_audio_path = os.path.join(TEMP_DIR, temp_filename)
        
        with open(temp_audio_path, "wb") as buffer:
            content = file.file.read()
            buffer.write(content)
            
        whisper_lang = source_lang[:2] if source_lang != "zh-cn" else "zh"
        result = model.transcribe(temp_audio_path, language=whisper_lang)
        transcribed_value = result.get("text", "")
        transcribed_text = transcribed_value.strip() if isinstance(transcribed_value, str) else ""
        
        # Clean up temp file
        if os.path.exists(temp_audio_path):
            os.remove(temp_audio_path)

        if not transcribed_text:
            return JSONResponse(status_code=400, content={"error": "No speech detected"})

        translated_text = translate_text(transcribed_text, source_lang, target_lang)

        msg = models.Message(
            conversation_id=conversation_id,
            sender=sender,
            original_text=transcribed_text,
            translated_text=translated_text,
            detected_language=source_lang
        )
        db.add(msg)
        db.commit()
        db.refresh(msg)

        return msg
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/text-to-speech")
def text_to_speech(text: str = Form(...), lang: str = Form("es")):
    try:
        tts_lang = lang if lang != 'zh-cn' else 'zh-CN'
        tts = gTTS(text=text, lang=tts_lang)
        
        temp_filename = f"{uuid.uuid4()}.mp3"
        filename = os.path.join(TEMP_DIR, temp_filename)
        tts.save(filename)
        
        return FileResponse(filename, media_type="audio/mpeg", filename="output.mp3")
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.get("/api/tutor/token")
def get_tutor_token(conversation_id: int, db: Session = Depends(get_db)):
    try:
        from livekit.api import AccessToken, VideoGrants

        conversation = db.query(models.Conversation).filter(models.Conversation.id == conversation_id).first()
        if not conversation:
            return JSONResponse(status_code=404, content={"error": "Conversation not found"})

        messages = db.query(models.Message).filter(models.Message.conversation_id == conversation_id).order_by(models.Message.timestamp).all()
        
        history = []
        for msg in messages:
            sender_value = getattr(msg, "sender", "local")
            history.append({
                "speaker": sender_value,
                "speaker_label": "Traveler" if sender_value == "traveler" else "Local Speaker",
                "original": msg.original_text,
                "translated": msg.translated_text,
                "detected_language": msg.detected_language,
            })
            
        metadata = json.dumps(
            {
                "conversation": history,
                "context": {
                    "conversation_id": conversation.id,
                    "country": conversation.country,
                    "target_language": conversation.language,
                    "traveler_language": conversation.traveler_language,
                },
            }
        )
        
        # Generate token
        room_name = f"tutor-{conversation_id}"
        grant = VideoGrants(room_join=True, room=room_name)
        
        # Will use environment variables LIVEKIT_API_KEY and LIVEKIT_API_SECRET
        api_key = os.getenv("LIVEKIT_API_KEY", "devkey")
        api_secret = os.getenv("LIVEKIT_API_SECRET", "secret")
        livekit_url = os.getenv("LIVEKIT_URL", "ws://127.0.0.1:7880")
        
        access_token = AccessToken(api_key, api_secret)
        access_token.with_identity(f"user-{uuid.uuid4().hex[:8]}")
        access_token.with_name("Traveler")
        access_token.with_grants(grant)
        
        # Instead of putting it all in token metadata (which has limits), 
        # we can put it in Room metadata via server API, but for dev token metadata is okay.
        # Actually it's better to just pass it in participant metadata if it fits.
        # We will use room metadata or participant metadata.
        # But AccessToken doesn't set room metadata directly. It sets participant metadata.
        access_token.with_metadata(metadata)
        
        return {
            "token": access_token.to_jwt(),
            "url": livekit_url
        }
    except ModuleNotFoundError:
        return JSONResponse(
            status_code=500,
            content={"error": "Tutor mode is unavailable because LiveKit is not installed on the backend."},
        )
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})
