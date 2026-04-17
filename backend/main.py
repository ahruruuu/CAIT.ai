from fastapi import FastAPI, UploadFile, File, Form, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
import whisper
from googletrans import Translator
from gtts import gTTS
import os
import uuid
import datetime
from sqlalchemy import create_engine, Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.orm import declarative_base, sessionmaker, Session

# Configure DB
SQLALCHEMY_DATABASE_URL = "sqlite:///./chat.db"
engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class Conversation(Base):
    __tablename__ = "conversations"
    id = Column(Integer, primary_key=True, index=True)
    country = Column(String)
    language = Column(String)
    traveler_language = Column(String, default="en")
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class Message(Base):
    __tablename__ = "messages"
    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("conversations.id", ondelete="CASCADE"))
    sender = Column(String) # "traveler" or "local"
    original_text = Column(String)
    translated_text = Column(String)
    detected_language = Column(String)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)

Base.metadata.create_all(bind=engine)

app = FastAPI(title="AI Real-Time Conversation Translator")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

model = whisper.load_model("tiny")
translator = Translator()
os.makedirs("temp", exist_ok=True)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

@app.get("/")
def read_root():
    return {"message": "AI Translator Chat API"}

@app.post("/api/conversations")
def create_conversation(country: str = Form(...), language: str = Form(...), traveler_language: str = Form("en"), db: Session = Depends(get_db)):
    conv = Conversation(country=country, language=language, traveler_language=traveler_language)
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv

@app.get("/api/conversations")
def list_conversations(db: Session = Depends(get_db)):
    return db.query(Conversation).order_by(Conversation.created_at.desc()).all()

@app.delete("/api/conversations/{conv_id}")
def delete_conversation(conv_id: int, db: Session = Depends(get_db)):
    conv = db.query(Conversation).filter(Conversation.id == conv_id).first()
    if not conv:
        return JSONResponse(status_code=404, content={"error": "Conversation not found"})
    
    # Delete related messages first due to naive cascading lack in some sqlite contexts
    db.query(Message).filter(Message.conversation_id == conv_id).delete()
    db.delete(conv)
    db.commit()
    return {"message": "Success"}

@app.get("/api/conversations/{conv_id}/messages")
def get_messages(conv_id: int, db: Session = Depends(get_db)):
    return db.query(Message).filter(Message.conversation_id == conv_id).order_by(Message.timestamp).all()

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
        src_code = source_lang if source_lang != 'zh-cn' else 'zh-cn'
        result = translator.translate(text, dest=target_lang)
        
        msg = Message(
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
        import traceback
        traceback.print_exc()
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
        temp_audio_path = f"temp/{uuid.uuid4()}{file_ext}"
        
        with open(temp_audio_path, "wb") as buffer:
            content = await file.read()
            buffer.write(content)
            
        whisper_lang = source_lang[:2] if source_lang != "zh-cn" else "zh"
        result = model.transcribe(temp_audio_path, language=whisper_lang)
        transcribed_text = result["text"].strip()
        os.remove(temp_audio_path)

        if not transcribed_text:
            return JSONResponse(status_code=400, content={"error": "No speech detected"})

        trans_result = translator.translate(transcribed_text, dest=target_lang)

        msg = Message(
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
        import traceback
        traceback.print_exc()
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/text-to-speech")
async def text_to_speech(text: str = Form(...), lang: str = Form("es")):
    try:
        tts_lang = lang
        if tts_lang == 'zh-cn':
            tts_lang = 'zh-CN'
            
        tts = gTTS(text=text, lang=tts_lang)
        filename = f"temp/{uuid.uuid4()}.mp3"
        tts.save(filename)
        return FileResponse(filename, media_type="audio/mpeg", filename="output.mp3")
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
