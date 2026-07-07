# Project: ExamDay Concierge

An AI agent that helps a CBSE Class 12 Physics student revise for board exams.
It builds a day-by-day revision plan across 5 topics (Mechanics, Current Electricity,
Magnetism, Modern Physics, Quantum Mechanics), tracks daily progress, and REPLANS
the remaining schedule automatically when a day is missed or a topic is marked weak.

Core principles:
- Simple, working, and demoable over feature-complete.
- Use the Gemini API with function calling / tool use for: generate_plan,
  mark_day_status, replan_schedule, generate_practice_questions.
- Keep state in-memory or a simple local JSON file for now — no real database needed
  for a hackathon demo.
- Frontend: a single clean web page (HTML/CSS/JS or Next.js — pick whichever
  Antigravity scaffolds faster). No login system needed.
- Every agent decision (why it replanned this way) should be visible in the UI,
  not hidden — judges need to see the reasoning, not just the output.
  