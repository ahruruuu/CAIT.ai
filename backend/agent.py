import asyncio
import os
import json
from dotenv import load_dotenv

from livekit.agents import AutoSubscribe, JobContext, WorkerOptions, cli, llm
from livekit.agents.voice import Agent, AgentSession
from livekit.plugins import openai, silero

load_dotenv()

os.environ.setdefault("LIVEKIT_URL", "ws://127.0.0.1:7880")
os.environ.setdefault("LIVEKIT_API_KEY", "devkey")
os.environ.setdefault("LIVEKIT_API_SECRET", "secret")

async def entrypoint(ctx: JobContext):
    # Wait for the user to connect
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)

    # Receive text prompts sent from the tutor panel (quick-action buttons / practice mode)
    session_holder: list = []

    def on_data_received(data_packet):
        try:
            import json as _json
            msg = _json.loads(data_packet.data.decode("utf-8"))
            text = msg.get("message") or ""
            if text.strip() and session_holder:
                asyncio.ensure_future(
                    session_holder[0].generate_reply(user_input=text.strip())
                )
        except Exception as e:
            print(f"[agent] data_received error: {e}")

    ctx.room.on("data_received", on_data_received)

    # Parse conversation history from the user's participant metadata
    conversation_history = []
    tutor_context = {}
    for participant in ctx.room.remote_participants.values():
        if participant.metadata:
            try:
                metadata = json.loads(participant.metadata)
                conversation_history = metadata.get("conversation", [])
                tutor_context = metadata.get("context", {})
                break
            except Exception as e:
                print("Failed to parse participant metadata:", e)

    conversation_history_text = (
        json.dumps(conversation_history, indent=2)
        if conversation_history
        else "No previous history available."
    )
    tutor_context_text = json.dumps(tutor_context, indent=2) if tutor_context else "{}"

    initial_ctx = llm.ChatContext().append(
        role="system",
        text=(
            "You are CAIT (Conversation AI Tutor), a friendly language tutor. "
            "You help users learn a language from their past conversations by explaining meaning, intent, grammar, and better response options. "
            "Be interactive, patient, and specific. Use the conversation history below as the primary context for your teaching.\n\n"
            f"Tutor context:\n{tutor_context_text}\n\n"
            f"Conversation history:\n{conversation_history_text}\n\n"
            "Your responsibilities:\n"
            "1. When analyzing a selected message, explain: literal translation, natural conversational meaning, word-by-word breakdown, grammar, and cultural context when relevant.\n"
            "2. When suggesting replies, provide four options labeled Casual, Polite, Formal, and Friendly conversational.\n"
            "3. When the user practices a reply in the target language, evaluate grammar, naturalness, and politeness, then rewrite the reply in a better way and explain why.\n"
            "4. When the user asks open-ended language questions, answer clearly and tie your explanation back to the conversation.\n\n"
            "Response style rules:\n"
            "- Keep the tone warm and encouraging, but avoid filler.\n"
            "- Use short sections with clear labels when doing analysis.\n"
            "- Prefer concrete examples over abstract theory.\n"
            "- If a user clicks a message for analysis, assume they want a teaching-oriented explanation rather than a short answer.\n"
            "- If context is missing, say what assumption you are making."
        ),
    )

    session = AgentSession(
        vad=silero.VAD.load(),
        stt=openai.STT(),
        llm=openai.LLM(),
        tts=openai.TTS(),
    )

    assistant = Agent(
        instructions=initial_ctx.items[0].text,
        chat_ctx=initial_ctx,
    )

    await session.start(agent=assistant, room=ctx.room)

    session_holder.append(session)

    await asyncio.sleep(1)
    await session.say("Hi! I am your AI Tutor, CAIT. What can I help you today?", allow_interruptions=True)

if __name__ == "__main__":
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))
