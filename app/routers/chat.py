"""POST /api/chat — the RAG endpoint.

Request flow:
    student question
      -> 1. log it in search_logs        (feeds the ML trending-FAQ job)
      -> 2. RETRIEVE relevant rows from MySQL
      -> 3. AUGMENT: put those rows + the question into a prompt
      -> 4. GENERATE: CHAT_PROVIDER=mock   -> rule-based answer from the same rows (no key needed)
                      CHAT_PROVIDER=gemini -> ask Gemini
      -> ChatResponse (answer + sources + which building to show on the map)

The browser never knows which provider answered, so switching needs no frontend change.
"""
import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models.entities import SearchLog
from app.schemas.chat import ChatRequest, ChatResponse
from app.services.chat_provider import mock_answer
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


@router.post(
    "/chat",
    response_model=ChatResponse,
)
def chat(payload: ChatRequest, db: Session = Depends(get_db)) -> ChatResponse:
    # `payload` is already validated by Pydantic (length, whitespace, building_id >= 1).
    _log_search(db, payload.question)

    context = retrieve_context(db, payload.question, payload.building_id)

    if get_settings().chat_provider == "mock":
        reply = mock_answer(context)
        return ChatResponse(
            answer=reply.text,
            sources=context.to_sources() if reply.matched else [],
            show_on_map=context.show_on_map() if reply.matched else None,
        )

    map_target = context.show_on_map()
    prompt = build_prompt(
        payload.question,
        context.to_prompt_text(),
        map_target.name if map_target else None,
    )

    try:
        answer = ask_gemini(prompt)
    except GeminiError as exc:
        # 502 = our upstream (Gemini) failed; the client's request itself was fine.
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return ChatResponse(answer=answer, sources=context.to_sources(), show_on_map=map_target)
