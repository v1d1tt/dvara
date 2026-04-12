import os
import uuid
import tempfile
from flask import Flask, request, jsonify, send_from_directory, render_template, send_file
from werkzeug.utils import secure_filename
from evaluator import evaluate_response, generate_initial_question, transcribe_audio, generate_dynamic_tts, extract_text_from_pdf
from pdf_generator import generate_pdf_report

app = Flask(__name__)
# Ensure temp audio directory exists
AUDIO_DIR = os.path.join(os.path.dirname(__file__), 'temp_audio')
os.makedirs(AUDIO_DIR, exist_ok=True)

# In-memory state store (Perfect for hackathons. For prod, use Redis/DB)
SESSIONS = {}

@app.route('/')
def index():
    """Serves the frontend UI"""
    return render_template('index.html')

@app.route('/setup', methods=['POST'])
def setup_interview():
    """Initializes a new interview session"""
    session_id = str(uuid.uuid4())
    
    job_desc = request.form.get('job_desc')
    comps_input = request.form.get('competencies', 'Machine Learning, Python')
    cv_file = request.files.get('cv')
    
    cv_text = "No CV provided."
    if cv_file and cv_file.filename.endswith('.pdf'):
        cv_text = extract_text_from_pdf(cv_file)

    competencies = [c.strip() for c in comps_input.split(",")]
    
    # Initialize session state
    SESSIONS[session_id] = {
        "job_desc": job_desc,
        "cv_text": cv_text,
        "competencies": competencies,
        "current_comp_idx": 0,
        "question_count": 0,
        "chat_history": [],
        "evaluations": []
    }
    
    # Generate First Question
    first_q = generate_initial_question(job_desc, cv_text, competencies[0])
    SESSIONS[session_id]["chat_history"].append({"role": "assistant", "content": first_q})
    SESSIONS[session_id]["question_count"] += 1
    
    # Generate Audio for first question
    audio_path = generate_dynamic_tts(first_q, "positive")
    audio_filename = os.path.basename(audio_path)
    # Move temp file to our serving directory
    os.rename(audio_path, os.path.join(AUDIO_DIR, audio_filename))

    return jsonify({
        "session_id": session_id,
        "message": first_q,
        "audio_url": f"/audio/{audio_filename}",
        "current_competency": competencies[0]
    })

@app.route('/chat', methods=['POST'])
def chat():
    """Handles text or audio input and returns the agent's response"""
    session_id = request.form.get('session_id')
    if session_id not in SESSIONS:
        return jsonify({"error": "Invalid or expired session"}), 400
        
    state = SESSIONS[session_id]
    candidate_response = None
    
    # Check if audio blob was sent
    if 'audio' in request.files:
        audio_file = request.files['audio']
        audio_bytes = audio_file.read()
        candidate_response = transcribe_audio(audio_bytes)
    else:
        candidate_response = request.form.get('text')
        
    if not candidate_response:
        return jsonify({"error": "No input provided"}), 400

    # Add user message to history
    state["chat_history"].append({"role": "user", "content": candidate_response})
    
    current_comp = state["competencies"][state["current_comp_idx"]]
    
    # Evaluate
    eval_result = evaluate_response(
        state["job_desc"], 
        state["cv_text"], 
        current_comp, 
        candidate_response, 
        state["chat_history"]
    )
    
    agent_speech = eval_result.get("conversational_response", "Let's move on.")
    tone = eval_result.get("tone", "neutral")
    
    # Save Evaluation
    state["evaluations"].append({
        "competency": current_comp,
        "score": eval_result.get("score_1_to_5", 0),
        "similarity_score": eval_result.get("similarity_score", 0.0),
        "tone": tone,
        "evidence": eval_result.get("evidence_and_reasoning", ""),
        "gaps": eval_result.get("key_gaps", "")
    })
    
    next_action = eval_result.get("next_action")
    final_speech = agent_speech
    is_complete = False
    
    # Advance Logic
    if next_action == "advance":
        state["current_comp_idx"] += 1
        
        if state["current_comp_idx"] < len(state["competencies"]) and state["question_count"] < 9:
            next_comp = state["competencies"][state["current_comp_idx"]]
            transition_prompt = f"Transition from {current_comp} to {next_comp}. Ask a starting question."
            next_q = generate_initial_question(state["job_desc"], state["cv_text"], transition_prompt)
            final_speech = f"{agent_speech} {next_q}"
        else:
            final_speech = f"{agent_speech} That concludes our interview! Generating your report now."
            tone = "positive"
            is_complete = True
    else:
        if state["question_count"] >= 9:
            final_speech = f"{agent_speech} We are out of time. Generating report now."
            is_complete = True

    # Update State
    state["chat_history"].append({"role": "assistant", "content": final_speech})
    state["question_count"] += 1
    
    # Generate Audio
    audio_path = generate_dynamic_tts(final_speech, tone)
    audio_filename = os.path.basename(audio_path)
    os.rename(audio_path, os.path.join(AUDIO_DIR, audio_filename))

    return jsonify({
        "message": final_speech,
        "audio_url": f"/audio/{audio_filename}",
        "is_complete": is_complete,
        "transcribed_text": candidate_response # Return what we heard to the UI
    })

@app.route('/audio/<filename>')
def serve_audio(filename):
    """Serves the TTS generated files"""
    return send_from_directory(AUDIO_DIR, filename)

@app.route('/report/<session_id>')
def download_report(session_id):
    """Generates and serves the PDF report"""
    if session_id not in SESSIONS:
        return "Session not found", 404
        
    evaluations = SESSIONS[session_id]["evaluations"]
    pdf_path = generate_pdf_report(evaluations)
    return send_file(pdf_path, as_attachment=True, download_name="HireMind_Report.pdf")

if __name__ == '__main__':
    app.run(debug=True, port=5000)