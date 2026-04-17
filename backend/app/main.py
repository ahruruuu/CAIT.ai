from fastapi import FastAPI, UploadFile, File, Form, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
import whisper
from googletrans import Translator
from gtts import gTTS
import os
import uuid
from sqlalchemy.orm import Session

from . import models
from .database import engine, get_db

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
translator = Translator()

# Ensure temp directory exists relative to backend root
TEMP_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "temp")
os.makedirs(TEMP_DIR, exist_ok=True)

@app.get("/")
def read_root():
    return {"message": "AI Translator Chat API"}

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
        result = translator.translate(text, dest=target_lang)
        
        msg = models.Message(
            conversation_id=conversation_id,
            sender=sender,
            original_text=text,
            translated_text=result.text,
            detected_language=source_lang
        )
        db.add(msg)
        db.commit()
        db.refresh(msg)
        return msg
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/speech-to-message")
async def speech_to_message(
    conversation_id: int = Form(...), 
    source_lang: str = Form("en"),
    target_lang: str = Form("es"),
    sender: str = Form("traveler"),
    file: UploadFile = File(...), 
    db: Session = Depends(get_db)
):
    try:
        file_ext = os.path.splitext(file.filename)[1] or '.webm'
        temp_filename = f"{uuid.uuid4()}{file_ext}"
        temp_audio_path = os.path.join(TEMP_DIR, temp_filename)
        
        with open(temp_audio_path, "wb") as buffer:
            content = await file.read()
            buffer.write(content)
            
        whisper_lang = source_lang[:2] if source_lang != "zh-cn" else "zh"
        result = model.transcribe(temp_audio_path, language=whisper_lang)
        transcribed_text = result["text"].strip()
        
        # Clean up temp file
        if os.path.exists(temp_audio_path):
            os.remove(temp_audio_path)

        if not transcribed_text:
            return JSONResponse(status_code=400, content={"error": "No speech detected"})

        trans_result = translator.translate(transcribed_text, dest=target_lang)

        msg = models.Message(
            conversation_id=conversation_id,
            sender=sender,
            original_text=transcribed_text,
            translated_text=trans_result.text,
            detected_language=source_lang
        )
        db.add(msg)
        db.commit()
        db.refresh(msg)

        return msg
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/text-to-speech")
async def text_to_speech(text: str = Form(...), lang: str = Form("es")):
    try:
        tts_lang = lang if lang != 'zh-cn' else 'zh-CN'
        tts = gTTS(text=text, lang=tts_lang)
        
        temp_filename = f"{uuid.uuid4()}.mp3"
        filename = os.path.join(TEMP_DIR, temp_filename)
        tts.save(filename)
        
        return FileResponse(filename, media_type="audio/mpeg", filename="output.mp3")
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})
