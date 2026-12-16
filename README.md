# Trip-Sarthi-AI-A-Multi-Agent-Travel-Planner-with-LangGraph
An open-source AI travel planner that turns a natural-language trip request into a practical travel plan with flight suggestions, hotel ideas, and a day-by-day itinerary. The project uses a multi-agent workflow built with LangGraph, LangChain, and FastAPI.
## Live Demo

**Try the application here:** [Trip Sarthi – AI Travel Planner](https://trip-sarthi-ai-a-multi-agent-travel.onrender.com/)

Explore the live AI-powered travel planner and generate personalized travel plans using a multi-agent workflow.
## Why this project?

Planning a trip usually means jumping between multiple websites, tools, and spreadsheets. This project brings that flow into one experience by combining:

- a flight-search agent,
- a hotel-research agent,
- an itinerary-planning agent, and
- a final response agent,

all coordinated through a LangGraph workflow.

## Features

- ✈️ Flight research using AviationStack
- 🏨 Hotel suggestions using Tavily search
- 🧠 Multi-agent orchestration with LangGraph
- 📝 Structured travel itinerary generation
- 🌐 FastAPI backend with a simple web interface
- 💾 Conversation state persistence using PostgreSQL
- ⚡ LLM-powered responses with Groq

## Tech Stack

- Python 3.10+
- FastAPI
- Jinja2 + HTML/CSS/JavaScript frontend
- LangGraph
- LangChain
- Gemini LLMs
- PostgreSQL
- Tavily API
- AviationStack API

## Project Structure

```text
.
├── app.py                # FastAPI app entry point
├── backend.py            # LangGraph travel workflow
├── requirements.txt      # Python dependencies
├── static/               # Static frontend assets
├── templates/            # HTML templates
└── tools/                # Flight and web search integrations
└── tools/                # Flight and web search integrations
```

## Prerequisites

Before running the project locally, make sure you have:

- Python 3.10 or newer installed
- PostgreSQL running and accessible
- API keys for:
  - Groq
  - Tavily
  - AviationStack

## Environment Variables

Create a .env file in the project root with the following variables:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/travel_db
GROQ_API_KEY=your_groq_api_key
AVIATIONSTACK_API_KEY=your_aviationstack_api_key
TAVILY_API_KEY=your_tavily_api_key
DEFAULT_ORIGIN_IATA=IN 
LANGSMITH_TRACING="true"
LANGSMITH_ENDPOINT="https://api.smith.langchain.com"
LANGSMITH_API_KEY=your_langsmith_api_key
LANGSMITH_PROJECT="travel-agent"
```


## Installation 
```
python -m venv venv 

venv\Scripts\activate

pip install -r requirements.txt 

```

## Running the Application

Start the FastAPI server by running:

```bash
python app.py
```

Once the server starts, open your browser and navigate to:

```text
http://127.0.0.1:8000/
```

## API Endpoints

The application provides the following API endpoints:

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Check application health status |
| POST | `/api/travel` | Submit a travel planning request |

### Example API Request

You can test the travel planning endpoint using cURL:

```bash
curl -X POST http://127.0.0.1:8000/api/travel \
  -H "Content-Type: application/json" \
  -d '{"message":"Plan a 3-day trip to Tokyo with a budget of $1200"}'
```

## How the Workflow Works

The application follows a multi-agent workflow to transform natural-language travel requests into structured travel plans.

1. **User Request:** The user submits a travel request with destination, budget, and travel preferences.
2. **Flight Agent:** Collects flight-related information and suggestions.
3. **Hotel Agent:** Searches for suitable accommodation options.
4. **Itinerary Agent:** Creates a practical day-by-day travel itinerary.
5. **Final Response:** The final agent combines the results and presents a structured travel plan.

## Contributing

Contributions, suggestions, and improvements are always welcome!

To contribute to this project:

1. Fork the repository.
2. Create a new feature branch.
3. Implement your changes or fix existing issues.
4. Commit and push your changes.
5. Submit a Pull Request for review.

## Acknowledgments

This project is built using modern AI and LLM technologies, including **LangGraph, LangChain, and FastAPI**, along with external travel APIs.

Special thanks to the open-source community and developers whose tools and resources make projects like this possible.

The project demonstrates how multi-agent AI workflows can be integrated with real-world APIs to build practical, intelligent travel planning applications.
