import os
import json
import tempfile
import asyncio
import edge_tts
from PyPDF2 import PdfReader
from openai import OpenAI
from dotenv import load_dotenv
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity
from prompts import SYSTEM_PERSONA, EVALUATION_PROMPT

load_dotenv()

client = OpenAI(
    api_key=os.getenv("GROQ_API_KEY"),
    base_url="https://api.groq.com/openai/v1"
)
MODEL_NAME = "llama-3.3-70b-versatile"

# Load the local embedding model for semantic similarity scoring
embedder = SentenceTransformer('all-MiniLM-L6-v2')

def extract_text_from_pdf(pdf_file):
    reader = PdfReader(pdf_file)
    text = ""
    for page in reader.pages:
        text += page.extract_text() + "\n"
    return text[:2000] # Truncate to avoid massive context window limits

def calculate_similarity(expected_concept, candidate_answer):
    """Calculates cosine similarity between the required skill and the answer."""
    embeddings = embedder.encode([expected_concept, candidate_answer])
    sim_score = cosine_similarity([embeddings[0]], [embeddings[1]])[0][0]
    return float(sim_score)

async def async_generate_tts(text, tone):
    """Uses Edge TTS to dynamically alter speed and pitch based on tone."""
    voice = "en-US-AriaNeural" # Friendly neural voice
    
    # Dynamic Voice Modulation parameters
    if tone == "positive":
        rate = "+15%"   # Speak faster
        pitch = "+5Hz"  # More welcoming, slightly higher pitch
    elif tone == "negative":
        rate = "-10%"   # Speak slower, more strict/deliberate
        pitch = "-10Hz" # Lower, more serious pitch
    else:
        rate = "+0%"
        pitch = "+0Hz"

    communicate = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".mp3")
    await communicate.save(temp_file.name)
    return temp_file.name

def generate_dynamic_tts(text, tone="neutral"):
    """Synchronous wrapper for the async TTS generator."""
    return asyncio.run(async_generate_tts(text, tone))

def transcribe_audio(audio_bytes):
    # CHANGED: suffix is now .webm to match the browser's recording format
    with tempfile.NamedTemporaryFile(delete=False, suffix=".webm") as temp_audio:
        temp_audio.write(audio_bytes)
        temp_audio_path = temp_audio.name
        
    try:
        with open(temp_audio_path, "rb") as file:
            transcription = client.audio.transcriptions.create(
                file=(temp_audio_path, file.read()),
                model="whisper-large-v3",
                response_format="text"
            )
        os.remove(temp_audio_path)
        return transcription
    except Exception as e:
        print(f"Whisper API Error: {str(e)}") # Added print for terminal debugging
        return None

def evaluate_response(job_description, cv_text, competency, candidate_response, chat_history):
    prompt = EVALUATION_PROMPT.format(
        job_description=job_description,
        cv_text=cv_text,
        competency=competency,
        candidate_response=candidate_response
    )

    messages = [{"role": "system", "content": SYSTEM_PERSONA}]
    for msg in chat_history[-4:]:
        messages.append({"role": msg["role"], "content": msg["content"]})
    messages.append({"role": "user", "content": prompt})

    try:
        response = client.chat.completions.create(
            model=MODEL_NAME,
            messages=messages,
            response_format={"type": "json_object"},
            temperature=0.4
        )
        eval_data = json.loads(response.choices[0].message.content)
        
        # Calculate Semantic Similarity
        sim_score = calculate_similarity(f"Knowledge of {competency} for the role: {job_description}", candidate_response)
        eval_data["similarity_score"] = sim_score
        
        return eval_data
    except Exception as e:
        return {"error": str(e)}

def generate_initial_question(job_description, cv_text, competency):
    prompt = f"JD: {job_description}\nCandidate CV: {cv_text}\nGenerate a friendly opening question for the competency: {competency}. Reference their CV if relevant."
    response = client.chat.completions.create(
        model=MODEL_NAME,
        messages=[{"role": "system", "content": SYSTEM_PERSONA}, {"role": "user", "content": prompt}],
        temperature=0.5
    )
    return response.choices[0].message.content