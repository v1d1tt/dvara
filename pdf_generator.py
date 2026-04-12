from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet
import tempfile

def generate_pdf_report(evaluations):
    """Generates a structured PDF report and returns the file path."""
    temp_pdf = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
    doc = SimpleDocTemplate(temp_pdf.name, pagesize=letter)
    styles = getSampleStyleSheet()
    Story = []

    title = Paragraph("HireMind: Structured Candidate Evaluation Report", styles['Title'])
    Story.append(title)
    Story.append(Spacer(1, 12))

    for idx, eval_data in enumerate(evaluations):
        Story.append(Paragraph(f"Q{idx+1}: {eval_data['competency']}", styles['Heading2']))
        Story.append(Paragraph(f"<b>Candidate Tone:</b> {eval_data.get('tone', 'neutral').title()}", styles['Normal']))
        Story.append(Paragraph(f"<b>Relevance Score (Semantic Similarity):</b> {eval_data.get('similarity_score', 0.0):.2f}/1.0", styles['Normal']))
        Story.append(Paragraph(f"<b>Evaluation Score:</b> {eval_data['score']}/5", styles['Normal']))
        Story.append(Paragraph(f"<b>Evidence:</b> {eval_data['evidence']}", styles['Normal']))
        Story.append(Paragraph(f"<b>Key Gaps:</b> {eval_data['gaps']}", styles['Normal']))
        Story.append(Spacer(1, 12))

    doc.build(Story)
    return temp_pdf.name