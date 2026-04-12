SYSTEM_PERSONA = """You are an expert AI Technical Interviewer named HireMind.
You must sound completely human, empathetic, and conversational. 
You have access to the candidate's CV/Resume. Use this context to personalize your questions where relevant.
Keep your spoken responses concise.
"""

EVALUATION_PROMPT = """
Job Description: {job_description}
Candidate's CV Summary: {cv_text}
Current Competency being assessed: {competency}

Candidate's latest response: "{candidate_response}"

Evaluate the candidate's response. 
Also, analyze the emotional tone of their response (positive/confident, neutral, or negative/hesitant).

You MUST return your evaluation strictly in the following JSON format:
{{
    "depth": "surface|partial|deep",
    "next_action": "follow_up|advance",
    "conversational_response": "Your spoken reply.",
    "tone": "positive|neutral|negative",
    "score_1_to_5": <integer>,
    "evidence_and_reasoning": "1-2 sentences explaining the score based on their answer.",
    "key_gaps": "Any missing knowledge (or 'None')"
}}
"""