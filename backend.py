import os
import time
import certifi
from dotenv import load_dotenv

load_dotenv()

os.environ["SSL_CERT_FILE"] = certifi.where()
os.environ["REQUESTS_CA_BUNDLE"] = certifi.where()

from typing import TypedDict, Annotated
import operator
import uuid

import psycopg
from psycopg.rows import dict_row

from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.postgres import PostgresSaver
from langchain_core.messages import (
    AnyMessage,
    HumanMessage,
    AIMessage,
    SystemMessage,
)
from langchain_google_genai import ChatGoogleGenerativeAI
from tools.tavily_tool import tavily_search
from tools.flight_tool import search_flights


def get_database_url():
    database_url = os.getenv("DATABASE_URL")

    if not database_url:
        raise ValueError(
            "DATABASE_URL is missing. Please add your Render PostgreSQL External Database URL to .env"
        )

    if "sslmode=" not in database_url:
        separator = "&" if "?" in database_url else "?"
        database_url = f"{database_url}{separator}sslmode=require"

    return database_url


GEMINI_API_KEY = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
if not GEMINI_API_KEY:
    raise ValueError("GEMINI_API_KEY is missing. Please add it to your .env file.")


# =========================
# LLM (Low-Latency Config)
# =========================

llm = ChatGoogleGenerativeAI(
    model="gemini-3.5-flash-lite",
    google_api_key=GEMINI_API_KEY,
    thinking_level="minimal",   # Cuts hidden reasoning latency
    temperature=0.4,
    max_output_tokens=2400,     # Keeps responses crisp and fast
)


def extract_text(content) -> str:
    """Normalize Gemini's string or content-block list response into plain text."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and block.get("type") == "text":
                parts.append(block.get("text", ""))
        return "\n".join(parts).strip()
    return str(content)


# =========================
# State
# =========================

class TravelState(TypedDict):
    messages: Annotated[list[AnyMessage], operator.add]
    user_query: str
    flight_results: str
    hotel_results: str
    itinerary: str
    # operator.add is required so parallel nodes can safely increment llm_calls
    llm_calls: Annotated[int, operator.add]


# =========================
# Flight Agent (Runs in Parallel)
# =========================

def flight_agent(state: TravelState):
    t0 = time.perf_counter()
    query = state["user_query"]
    flight_data = str(search_flights(query))[:4000]  # Cap raw payload size
    print(f"[Timing] flight_agent: {time.perf_counter() - t0:.2f}s")

    return {
        "flight_results": flight_data,
        "messages": [AIMessage(content="Flight results fetched.")],
        "llm_calls": 1,
    }


# =========================
# Hotel Agent (Runs in Parallel)
# =========================

def hotel_agent(state: TravelState):
    t0 = time.perf_counter()
    query = f"Best hotels for {state['user_query']}"
    hotel_results = str(tavily_search(query))[:4000]  # Cap raw payload size
    print(f"[Timing] hotel_agent: {time.perf_counter() - t0:.2f}s")

    return {
        "hotel_results": hotel_results,
        "messages": [AIMessage(content="Hotel information fetched.")],
        "llm_calls": 1,
    }


# =========================
# Combined Itinerary + Final Response Agent (Single LLM Call)
# =========================

def final_agent(state: TravelState):
    t0 = time.perf_counter()
    final_prompt = f"""
Create a complete, practical, budget-aware travel plan for the user.

User Request:
{state['user_query']}

Flights:
{state['flight_results']}

Hotels:
{state['hotel_results']}

Format the final answer cleanly in Markdown using these sections:

1. Trip Summary
2. Flight Information
3. Hotel Suggestions
4. Day-by-Day Itinerary
5. Estimated Budget
6. Final Recommendations

Important:
- Be clear, concise, and practical for real travel planning.
- Mention that the live flight API may not provide ticket prices if pricing is unavailable.
- NEVER use LaTeX formatting (such as $\\rightarrow$, $\\approx$, or $...$). Use plain Unicode symbols like →, ↔, ~, and ₹ instead.
"""

    response = llm.invoke([
        SystemMessage(content="You are Trip-Sarthi AI, a concise and practical travel planning assistant."),
        HumanMessage(content=final_prompt)
    ])

    final_text = extract_text(response.content)
    print(f"[Timing] final_agent (Gemini): {time.perf_counter() - t0:.2f}s")

    return {
        "itinerary": final_text,
        "messages": [AIMessage(content=final_text)],
        "llm_calls": 1,
    }


# =========================
# Build Parallel Graph
# =========================

graph = StateGraph(TravelState)

graph.add_node("flight_agent", flight_agent)
graph.add_node("hotel_agent", hotel_agent)
graph.add_node("final_agent", final_agent)

# Fan-out: Flight and Hotel research run concurrently
graph.add_edge(START, "flight_agent")
graph.add_edge(START, "hotel_agent")

# Fan-in: Wait for both, then synthesize in one Gemini call
graph.add_edge(["flight_agent", "hotel_agent"], "final_agent")
graph.add_edge("final_agent", END)


# =========================
# PostgreSQL Checkpointer
# =========================
DATABASE_URL = get_database_url()

_conn = psycopg.connect(
    DATABASE_URL,
    autocommit=True,
    row_factory=dict_row
)

checkpointer = PostgresSaver(_conn)
checkpointer.setup()

travel_graph = graph.compile(checkpointer=checkpointer)


# =========================
# Function for FastAPI
# =========================

def run_travel_agent(user_input: str, thread_id: str | None = None):
    t_total = time.perf_counter()

    if not thread_id:
        thread_id = f"user_{uuid.uuid4().hex}"

    config = {
        "configurable": {
            "thread_id": thread_id
        }
    }

    result = travel_graph.invoke(
        {
            "messages": [HumanMessage(content=user_input)],
            "user_query": user_input,
            "flight_results": "",
            "hotel_results": "",
            "itinerary": "",
            "llm_calls": 0,
        },
        config=config
    )

    final_answer = extract_text(result["messages"][-1].content)
    print(f"[Timing] TOTAL request: {time.perf_counter() - t_total:.2f}s")

    return {
        "thread_id": thread_id,
        "answer": final_answer,
        "flight_results": result.get("flight_results", ""),
        "hotel_results": result.get("hotel_results", ""),
        "itinerary": result.get("itinerary", ""),
        "llm_calls": result.get("llm_calls", 0),
    }