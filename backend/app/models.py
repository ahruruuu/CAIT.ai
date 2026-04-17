from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.sql import func
from .database import Base

class Conversation(Base):
    __tablename__ = "conversations"
    id = Column(Integer, primary_key=True, index=True)
    country = Column(String)
    language = Column(String)
    traveler_language = Column(String, default="en")
    created_at = Column(DateTime, default=func.now())

class Message(Base):
    __tablename__ = "messages"
    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("conversations.id", ondelete="CASCADE"))
    sender = Column(String) # "traveler" or "local"
    original_text = Column(String)
    translated_text = Column(String)
    detected_language = Column(String)
    timestamp = Column(DateTime, default=func.now())
