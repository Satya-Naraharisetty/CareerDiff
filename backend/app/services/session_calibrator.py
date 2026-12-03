"""Unified pre-interview session calibration powered by Gemini 3.5 Flash.

Runs once during Review & Initialize Session to synthesize the candidate's stored resume,
target Job Description or discipline, seniority, preferred language, company persona,
and session format into a tailored interviewer briefing for Gemini 3.8 Live.
"""

import json
import logging
import re
from typing import Any

from app.core.config import get_settings
from app.core.llm import make_genai_client

logger = logging.getLogger("CareerDiff.session_calibrator")


async def calibrate_session_with_gemini(
    *,
    role_name: str,
    target_seniority: str,
    preferred_language: str,
    company_persona: str,
    target_company: str | None,
    duration_minutes: int,
    mode: str,
    jd_text: str | None,
    resume_text: str | None,
    resume_claims: list[str],
    topic_names: list[str],
) -> dict[str, Any]:
    """Perform a single Gemini 3.5 Flash calibration pass for the entire interview session."""
    settings = get_settings()
    fallback: dict[str, Any] = {
        "model": "deterministic-calibrator",
        "interviewer_brief": (
            f"Conduct a {duration_minutes}-minute {mode.lower()} {target_seniority} {role_name} interview "
            f"under the {company_persona} archetype using {preferred_language}."
        ),
        "tailored_probes": topic_names[:4],
        "resume_focus_claims": resume_claims[:4],
        "opening_focus": topic_names[0] if topic_names else role_name,
    }

    if not settings.gemini_api_key or settings.environment == "testing":
        return fallback

    try:
        from google.genai import types as genai_types

        client = make_genai_client(timeout_ms=15_000)
        resume_snippet = (resume_text or "")[:3000]
        jd_snippet = (jd_text or "")[:2500]
        claims_block = "\n".join(f"- {c}" for c in resume_claims[:8]) or "- General software engineering experience"
        topics_block = ", ".join(topic_names) or role_name

        prompt = (
            "You are CareerDiff's Interview Session Calibrator.\n"
            "Analyze the candidate's resume, target job description / discipline, and session parameters "
            "to produce a concise interviewer calibration briefing.\n\n"
            f"Role / Discipline: {role_name}\n"
            f"Seniority: {target_seniority}\n"
            f"Preferred Language: {preferred_language}\n"
            f"Company Persona: {company_persona}\n"
            f"Target Company: {target_company or 'Standard Enterprise'}\n"
            f"Format & Duration: {mode} interview, {duration_minutes} minutes\n"
            f"Blueprint Topics: {topics_block}\n\n"
            f"Extracted Resume Claims:\n{claims_block}\n\n"
            f"Resume Text Excerpt:\n<resume>\n{resume_snippet}\n</resume>\n\n"
            f"Job Description Excerpt:\n<jd>\n{jd_snippet or 'Standard discipline rubric'}\n</jd>\n\n"
            "Return strictly valid JSON with keys:\n"
            '{\n'
            '  "interviewer_brief": "2-3 sentence strategic briefing for the live interviewer",\n'
            '  "tailored_probes": ["specific technical probe 1", "specific probe 2", "specific probe 3"],\n'
            '  "resume_focus_claims": ["claim to verify 1", "claim to verify 2"],\n'
            '  "opening_focus": "concise topic or claim to start with after warmup"\n'
            '}'
        )

        response = await client.aio.models.generate_content(
            model=settings.gemini_turn_model,
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.2,
            ),
        )
        raw = (getattr(response, "text", None) or "").strip()
        if "```" in raw:
            m = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", raw)
            if m:
                raw = m.group(1).strip()
        data = json.loads(raw)
        if isinstance(data, dict):
            return {
                "model": settings.gemini_turn_model,
                "interviewer_brief": str(data.get("interviewer_brief") or fallback["interviewer_brief"])[:1000],
                "tailored_probes": [str(x) for x in (data.get("tailored_probes") or [])[:5]],
                "resume_focus_claims": [str(x) for x in (data.get("resume_focus_claims") or [])[:5]],
                "opening_focus": str(data.get("opening_focus") or fallback["opening_focus"])[:200],
            }
    except Exception as exc:
        logger.warning("Pre-interview Gemini calibration fallback triggered: %s", exc)

    return fallback
