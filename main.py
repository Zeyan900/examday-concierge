import os
import logging
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv

# Load env variables from .env if present
load_dotenv()

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("examday-concierge")

app = FastAPI(title="ExamDay Concierge Backend")

# Enable CORS for local testing/development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize Gemini Client lazily or verify key presence
api_key_set = "GEMINI_API_KEY" in os.environ and bool(os.environ["GEMINI_API_KEY"].strip())

client = None
if api_key_set:
    try:
        from google import genai
        # Initialize the Client; it automatically picks up GEMINI_API_KEY from environment
        client = genai.Client()
        logger.info("Gemini API Client initialized successfully.")
    except Exception as e:
        logger.error(f"Error initializing Gemini API Client: {e}")
else:
    logger.warning("GEMINI_API_KEY is not set. Gemini API calls will fail until it is configured.")

from typing import List, Optional
import json

class ChatRequest(BaseModel):
    message: str

class ChatResponse(BaseModel):
    response: str
    model: str
    decision_reasoning: str

# Plan-related Pydantic schemas
class DaySchedule(BaseModel):
    day: int = Field(description="The day number of the schedule (1-indexed).")
    topic: str = Field(description="The topic allocated for this day. Must be exactly one of: Mechanics, Current Electricity, Magnetism, Modern Physics, Quantum Mechanics.")
    coverage: str = Field(description="Detailed CBSE syllabus subtopics to cover on this day.")
    hours: float = Field(description="Number of study hours allocated for this topic on this day.")
    is_weak_topic: bool = Field(description="True if this topic was flagged as weak by the student, indicating it received extra weight/focus.")
    completed: bool = Field(default=False, description="Whether this revision day has been completed by the student.")

class PlanRequest(BaseModel):
    days_remaining: int
    hours_per_day: float
    weak_topics: List[str]

class DayStatusRequest(BaseModel):
    day: int
    completed: bool

STATE_FILE = "data/state.json"

def load_state() -> Optional[dict]:
    """Helper to load revision plan state from disk."""
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r") as f:
                return json.load(f)
        except Exception as e:
            logger.error(f"Error loading state from {STATE_FILE}: {e}")
    return None

def save_state(state: dict):
    """Helper to save revision plan state to disk."""
    try:
        os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
        with open(STATE_FILE, "w") as f:
            json.dump(state, f, indent=2)
    except Exception as e:
        logger.error(f"Error saving state to {STATE_FILE}: {e}")

@app.get("/api/config")
async def get_config():
    """Check if the Gemini API Key is configured."""
    key_exists = "GEMINI_API_KEY" in os.environ and bool(os.environ["GEMINI_API_KEY"].strip())
    model_name = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
    return {
        "api_key_configured": key_exists,
        "model": model_name,
    }

@app.get("/api/plan")
async def get_plan():
    """Retrieve the current revision plan state."""
    state = load_state()
    if state is None:
        return {}
    return state

@app.post("/api/generate_plan")
async def generate_plan_endpoint(payload: PlanRequest):
    """Generate a revision plan using Gemini function calling and save to state."""
    global client
    key_exists = "GEMINI_API_KEY" in os.environ and bool(os.environ["GEMINI_API_KEY"].strip())
    
    if not key_exists:
        raise HTTPException(
            status_code=400,
            detail="GEMINI_API_KEY is missing. Please add it to your .env file in the project root."
        )

    # Initialize client if not already done
    if client is None:
        try:
            from google import genai
            client = genai.Client()
        except Exception as e:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to initialize Gemini Client: {str(e)}"
            )

    model_id = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")

    # Local closures to capture Gemini parameters inside the request context
    captured_plan = None
    captured_reasoning = None

    def generate_plan(schedule: List[DaySchedule], reasoning: str) -> str:
        """
        Submit the generated day-by-day revision schedule for the student.
        
        Args:
            schedule: The list of day-by-day study sessions.
            reasoning: Detailed reasoning explaining how the plan was structured and why certain topics got more weight/hours.
        """
        nonlocal captured_plan, captured_reasoning
        captured_plan = [item.model_dump() for item in schedule]
        captured_reasoning = reasoning
        return "Plan captured successfully."

    # Construct the instruction/prompt
    all_topics = ["Mechanics", "Current Electricity", "Magnetism", "Modern Physics", "Quantum Mechanics"]
    weak_topics_str = ", ".join(payload.weak_topics) if payload.weak_topics else "None"
    strong_topics = [t for t in all_topics if t not in payload.weak_topics]
    strong_topics_str = ", ".join(strong_topics)

    prompt = (
        f"You are an expert CBSE Class 12 Physics revision tutor and planning agent.\n"
        f"Generate a tailored day-by-day revision plan based on the following student settings:\n"
        f"- Total days remaining until the exam: {payload.days_remaining} day(s)\n"
        f"- Study hours available per day: {payload.hours_per_day} hour(s)\n"
        f"- Weak topics (require significantly more study time/weight): {weak_topics_str}\n"
        f"- Strong/standard topics: {strong_topics_str}\n\n"
        f"Guidelines:\n"
        f"1. You MUST call the `generate_plan` function/tool with the complete schedule.\n"
        f"2. Generate exactly {payload.days_remaining} days of revision. Each day must be represented in order starting at day 1.\n"
        f"3. Each day's topic must be chosen from the 5 core CBSE topics: {', '.join(all_topics)}.\n"
        f"4. Allocate more days and/or more hours per day to the weak topics. They must represent a larger percentage of total revision hours compared to strong topics.\n"
        f"5. The total hours allocated on any day must not exceed the available daily hours ({payload.hours_per_day} hours).\n"
        f"6. In the reasoning, detail exactly how you weighted the weak topics and calculated the schedule."
    )

    decision_reasoning = (
        f"Intake form submitted: days={payload.days_remaining}, hours={payload.hours_per_day}, weak_topics={payload.weak_topics}. "
        f"Calling Gemini with tool 'generate_plan' in forced-execution mode (ANY)."
    )

    try:
        from google.genai import types
        
        # Configure tool use with forced calling
        config = types.GenerateContentConfig(
            tools=[generate_plan],
            tool_config=types.ToolConfig(
                function_calling_config=types.FunctionCallingConfig(
                    mode="ANY",
                    allowed_function_names=["generate_plan"]
                )
            ),
            temperature=0.2,
        )

        response = client.models.generate_content(
            model=model_id,
            contents=prompt,
            config=config
        )

        if captured_plan is None:
            raise HTTPException(
                status_code=500,
                detail="Gemini did not call the generate_plan function tool as requested."
            )

        # Create the plan state
        state_data = {
            "days_remaining": payload.days_remaining,
            "hours_per_day": payload.hours_per_day,
            "weak_topics": payload.weak_topics,
            "plan": captured_plan,
            "reasoning": captured_reasoning or "Plan generated with default weights."
        }

        save_state(state_data)
        
        return state_data

    except Exception as e:
        logger.error(f"Error in generate_plan_endpoint: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Error generating plan: {str(e)}"
        )

@app.post("/api/reset_plan")
async def reset_plan_endpoint():
    """Reset the current plan state by deleting the local state file."""
    if os.path.exists(STATE_FILE):
        try:
            os.remove(STATE_FILE)
            logger.info("Plan state reset successfully.")
        except Exception as e:
            logger.error(f"Error deleting state file: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to reset plan: {str(e)}")
    return {"status": "success"}

@app.post("/api/update_day_status")
async def update_day_status_endpoint(payload: DayStatusRequest):
    """Update completion status of a specific day in the plan."""
    state = load_state()
    if not state or "plan" not in state:
        raise HTTPException(status_code=400, detail="No active plan found to update.")

    updated = False
    for day_item in state["plan"]:
        if day_item["day"] == payload.day:
            day_item["completed"] = payload.completed
            updated = True
            break

    if not updated:
        raise HTTPException(status_code=404, detail=f"Day {payload.day} not found in current plan.")

    save_state(state)
    return state

@app.post("/api/chat", response_model=ChatResponse)
async def chat_endpoint(payload: ChatRequest):
    """Call the Gemini API and return the response."""
    global client
    # Recheck environment variables in case .env was modified after startup
    key_exists = "GEMINI_API_KEY" in os.environ and bool(os.environ["GEMINI_API_KEY"].strip())
    
    if not key_exists:
        raise HTTPException(
            status_code=400,
            detail="GEMINI_API_KEY is missing. Please add it to your .env file in the project root."
        )

    # Initialize client if not already done
    if client is None:
        try:
            from google import genai
            client = genai.Client()
        except Exception as e:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to initialize Gemini Client: {str(e)}"
            )

    model_id = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
    prompt = payload.message

    # Custom explanation to display in UI 'Agent Decisions' panel
    decision_reasoning = (
        f"Prompt received: '{prompt[:40]}...'. "
        f"Forwarding to Gemini API using model '{model_id}' via Google GenAI SDK. "
        "No caching applied."
    )

    try:
        response = client.models.generate_content(
            model=model_id,
            contents=prompt,
        )
        if not response.text:
            raise HTTPException(
                status_code=500,
                detail="Empty response received from the Gemini API."
            )
        
        return ChatResponse(
            response=response.text,
            model=model_id,
            decision_reasoning=decision_reasoning + " Response successfully generated."
        )
    except Exception as e:
        logger.error(f"Gemini API Error: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Gemini API Error: {str(e)}"
        )

# Mount the static files directory to serve the frontend.
# Make sure the 'static' directory exists before startup.
os.makedirs("static", exist_ok=True)
app.mount("/", StaticFiles(directory="static", html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
