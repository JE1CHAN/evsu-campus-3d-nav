"""POST /api/chat — the RAG endpoint.

Request flow:
    student question
      -> 1. log it in search_logs        (feeds the ML trending-FAQ job)
      -> 2. RETRIEVE relevant rows from MySQL
      -> 3. AUGMENT: put those rows + the question into a prompt
      -> 4. GENERATE: ask Gemini
      -> ChatResponse (answer + the records we used as sources)
"""
import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.entities import SearchLog
from app.schemas.chat import ChatRequest, ChatResponse
from app.services.llm import GeminiError, ask_gemini, build_prompt
from app.services.retrieval import retrieve_context

logger = logging.getLogger(__name__)
router = APIRouter()


def _log_search(db: Session, question: str) -> None:
    """Best-effort logging: a failed log write must never break the chat."""
    try:
        db.add(SearchLog(user_query=question))
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        logger.exception("Could not write search log")


@router.post("/chat", response_model=ChatResponse)
def chat(payload: ChatRequest, db: Session = Depends(get_db)) -> ChatResponse:
    # `payload` is already validated by Pydantic (length, whitespace, building_id >= 1).
    _log_search(db, payload.question)

    context = retrieve_context(db, payload.question, payload.building_id)
    prompt = build_prompt(payload.question, context.to_prompt_text())

    try:
        answer = ask_gemini(prompt)
    except GeminiError as exc:
        # 502 = our upstream (Gemini) failed; the client's request itself was fine.
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return ChatResponse(answer=answer, sources=context.to_sources())
