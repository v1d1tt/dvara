import streamlit as st
from audio_recorder_streamlit import audio_recorder
from evaluator import evaluate_response, generate_initial_question, transcribe_audio, generate_dynamic_tts, extract_text_from_pdf
from pdf_generator import generate_pdf_report

st.set_page_config(page_title="HireMind Agentic Interviewer", layout="wide")

# --- STATE MANAGEMENT ---
if "interview_started" not in st.session_state:
    st.session_state.interview_started = False
if "competencies" not in st.session_state:
    st.session_state.competencies = []
if "current_comp_idx" not in st.session_state:
    st.session_state.current_comp_idx = 0
if "chat_history" not in st.session_state:
    st.session_state.chat_history = []
if "evaluations" not in st.session_state:
    st.session_state.evaluations = []
if "question_count" not in st.session_state:
    st.session_state.question_count = 0
if "cv_text" not in st.session_state:
    st.session_state.cv_text = "No CV provided."

def handle_agent_turn(text_response, tone="neutral"):
    st.session_state.chat_history.append({"role": "assistant", "content": text_response})
    audio_file = generate_dynamic_tts(text_response, tone)
    st.session_state["latest_audio"] = audio_file
    st.session_state.question_count += 1

# --- SIDEBAR: SETUP ---
with st.sidebar:
    st.header("Interview Configuration")
    uploaded_cv = st.file_uploader("Upload Candidate CV (PDF)", type="pdf")
    job_desc = st.text_area("Paste Job Description", height=150)
    comps_input = st.text_input("Competencies (comma separated)", "Machine Learning, Python, Systems Architecture")
    
    if st.button("Start Interview") and job_desc:
        if uploaded_cv is not None:
            st.session_state.cv_text = extract_text_from_pdf(uploaded_cv)
            
        st.session_state.competencies = [c.strip() for c in comps_input.split(",")]
        st.session_state.job_desc = job_desc
        st.session_state.interview_started = True
        
        first_comp = st.session_state.competencies[0]
        first_q = generate_initial_question(st.session_state.job_desc, st.session_state.cv_text, first_comp)
        handle_agent_turn(first_q, "positive")
        st.rerun()

# --- MAIN INTERVIEW UI ---
st.title("🎙️ Track A: Conversational AI Interviewer")

if not st.session_state.interview_started:
    st.info("Upload a CV and configure the interview in the sidebar to begin.")
else:
    # 10 Question hard limit
    is_finished = st.session_state.current_comp_idx >= len(st.session_state.competencies) or st.session_state.question_count >= 10

    st.progress(min(st.session_state.question_count / 10.0, 1.0), text=f"Questions Asked: {st.session_state.question_count} / 10 MAX")

    if "latest_audio" in st.session_state and st.session_state["latest_audio"]:
        st.audio(st.session_state["latest_audio"], format="audio/mp3", autoplay=True)
        st.session_state["latest_audio"] = None

    for msg in st.session_state.chat_history:
        with st.chat_message(msg["role"]):
            st.write(msg["content"])

    if not is_finished:
        st.write("---")
        col1, col2 = st.columns([1, 4])
        with col1:
            st.write("🎤 Speak:")
            audio_bytes = audio_recorder(text="", icon_size="2x", key=f"audio_{st.session_state.question_count}")
        with col2:
            text_input = st.chat_input("Or type your answer here...")

        candidate_response = None
        if audio_bytes:
            with st.spinner("Transcribing..."):
                candidate_response = transcribe_audio(audio_bytes)
        elif text_input:
            candidate_response = text_input

        if candidate_response:
            st.session_state.chat_history.append({"role": "user", "content": candidate_response})
            st.rerun()
            
    if not is_finished and st.session_state.chat_history and st.session_state.chat_history[-1]["role"] == "user":
        candidate_resp = st.session_state.chat_history[-1]["content"]
        
        with st.spinner("Agent is evaluating logic and semantic similarity..."):
            current_comp = st.session_state.competencies[st.session_state.current_comp_idx]
            
            eval_result = evaluate_response(st.session_state.job_desc, st.session_state.cv_text, current_comp, candidate_resp, st.session_state.chat_history)
            
            agent_speech = eval_result.get("conversational_response", "Let's move on.")
            tone = eval_result.get("tone", "neutral")
            
            # Save evaluation metrics
            st.session_state.evaluations.append({
                "competency": current_comp,
                "score": eval_result.get("score_1_to_5", 0),
                "similarity_score": eval_result.get("similarity_score", 0.0),
                "tone": tone,
                "evidence": eval_result.get("evidence_and_reasoning", ""),
                "gaps": eval_result.get("key_gaps", "")
            })

            # Logic to advance competency
            if eval_result.get("next_action") == "advance":
                st.session_state.current_comp_idx += 1
                
                if st.session_state.current_comp_idx < len(st.session_state.competencies) and st.session_state.question_count < 9:
                    next_comp = st.session_state.competencies[st.session_state.current_comp_idx]
                    transition_prompt = f"Transition smoothly from {current_comp} to the next topic: {next_comp}. Ask a starting question."
                    next_q = generate_initial_question(st.session_state.job_desc, st.session_state.cv_text, transition_prompt)
                    handle_agent_turn(f"{agent_speech} {next_q}", tone)
                else:
                    handle_agent_turn(f"{agent_speech} That concludes our interview! Generating your report now.", "positive")
            else:
                if st.session_state.question_count >= 9:
                     handle_agent_turn(f"{agent_speech} We are out of time. Thank you, generating report now.", "neutral")
                else:
                     handle_agent_turn(agent_speech, tone)
            st.rerun()

    # --- FINAL REPORT ---
    if is_finished:
        st.success("Interview Complete!")
        st.subheader("Structured Evaluation Report")
        
        # Display on screen
        for eval_data in st.session_state.evaluations:
            with st.expander(f"{eval_data['competency']} - AI Score: {eval_data['score']}/5 | Semantic Match: {eval_data['similarity_score']:.2f}"):
                st.write(f"**Tone Detected:** {eval_data['tone'].title()}")
                st.write(f"**Evidence:** {eval_data['evidence']}")
                st.write(f"**Gaps:** {eval_data['gaps']}")

        # Download PDF Button
        pdf_path = generate_pdf_report(st.session_state.evaluations)
        with open(pdf_path, "rb") as pdf_file:
            st.download_button(
                label="📄 Download Comprehensive PDF Report",
                data=pdf_file,
                file_name="HireMind_Candidate_Report.pdf",
                mime="application/pdf"
            )