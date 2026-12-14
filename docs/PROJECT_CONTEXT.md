# TravelFit — Master Project Context and Development Instructions

## Current agreement · 14 December 2026

Read [decisions](DECISIONS.md) for approved changes and [progress](PROGRESS.md) for the next task. The current agreement and decision history take precedence over earlier proposals in sections 1–16. Section 12 incorporates the exclusive Codex workflow.

## Product and audience

Help Mumbai and Navi Mumbai residents decide whether a short Maharashtra trip works for their actual party, time, budget and transport. A solo traveller or one organizer for friends, couples or families can account for different walking limits, food needs, interests and rest requirements. The product should be useful without community participation.

The central hypothesis is that explaining practical conflicts and gaps in local evidence helps people make better trip decisions. Test that hypothesis with real planning experiences before claiming differentiation.

## Approved release direction

- **Generate** from structured inputs including departure, return deadline, transport, budget, mandatory requirements and optional preferences. Explain the selection, schedule, travel legs, breaks and estimated costs.
- **Audit** an existing itinerary entered in structured form. Identify conflicts, missing costs, unsupported assumptions and unverified requirements. Suggest changes and recheck the revised plan. Never silently drop a mandatory requirement.
- Use the same trip representation, rules and evidence for both paths. A generated trip presented as satisfying the rules must pass the auditor under identical inputs and evidence. Preserve unresolved checks in both results.
- Include a curated explorer with search, filtering, map and source details, guest planning, reusable traveller profiles and saved trips. One organizer represents the group.
- Start with same-day return by private car and selected public transport corridors. Include transfers, waits, last-mile travel and return connections. Use curated connections and labelled traveller inputs when a route is unverified. Prioritize corridor usefulness. Target 6–10 reviewed attractions internally, 15–20 in the expanded MVP and 25–30 or more for the flagship, conditional on quality, upkeep and rights.
- **Internal engineering MVP** — test same-day deterministic planning and auditing with manual entry. Design for dated events, day boundaries and overnight transitions.
- **Expanded functional MVP** — introduce two-to-three-day trips after engine validation. Target reviewed pasted-text extraction if technically and financially feasible. Keep manual entry available.
- **Public portfolio-ready flagship** — require evidence-grounded retrieval, stateful agentic workflows, controlled replanning, evaluation and tracing. Investigate agent-assisted catalogue upkeep subject to permissions, cost and human verification. See the [roadmap](ROADMAP.md) for gates and the [PRD](PRD.md) for behaviour.
- Defer PDF, screenshots, OCR, website imports, live tracking, collaboration, community verification and offline sync. Booking integrations remain outside scope.

## Evidence and cost boundaries

Record each important fact's source, applicability, verification date and status. Retain contributor and revision information when relevant. Distinguish verified facts, estimates, user observations and unknowns. Surface contradictions and stale evidence. Explain which checks remain unresolved. Never guarantee accessibility, safety or feasibility. Any future score needs measurable, transparent criteria.

Verify rights to use, store and display data, including map tiles. Avoid unauthorized scraping. Target zero mandatory recurring costs for development and initial deployment. Check provider terms and quotas before adoption. Degrade gracefully or pause a capability when a quota runs out.

## Engineering and learning goals

The owner is a Computer Engineering graduate working full time at Deloitte India and preparing for SDE-1 roles alongside DSA practice. Allow 5–7 hours per week. Build on React, JavaScript, Node, Express, MongoDB, REST, JWT and agentic AI experience. WasteWise covered geospatial discovery, classification and reporting. Finora covered hierarchical agents, guarded tools, approvals and tracing.

Prioritize scheduling, graph algorithms, constraint satisfaction, optimization, evidence quality and measurable evaluation. The owner should be able to explain, debug, modify and defend each design independently. Aim for a publicly demonstrable portfolio project. Check any future submission requirements separately.

## Approved engineering direction

Phase 0 closed. [HLD](HLD.md) and Portfolio Preview approved. [First audit LLD](LLD.md) approved. Follow the incremental sequence. [D40–D54](DECISIONS.md) supersede the historical stack candidates below. Use a modular TypeScript monolith, React and Express, a pure auditor before optimization, and one PostgreSQL/PostGIS database with direct SQL. Keep providers optional for deterministic workflows. Preserve reproducible experiments separately. The [Portfolio Preview](ROADMAP.md#portfolio-preview) is an early demonstration inside the internal MVP, not a reduction in the full release requirements.

## Working practice

### One increment at a time

1. Define the user problem, success criteria, exclusions and examples.
2. Teach the key concept with a small example. Ask the owner to predict an outcome or identify a counterexample.
3. Compare plausible alternatives on correctness, complexity, operating cost, scale and ease of maintenance. Recommend one and explain when to revisit it.
4. Describe the data flow, affected files and interfaces, failure behavior and acceptance checks. Obtain approval before major decisions or changes to scope.
5. Implement the approved increment only when its phase permits. Keep changes small enough for line-by-line review.
6. Run relevant normal, boundary and failure checks. For research, verify source scope, dates, provenance and unresolved gaps.
7. Review correctness, authorization, privacy, security, performance, external service failure and maintainability. State untested areas explicitly.
8. Walk through the result. Ask the owner to trace a case, explain a trade-off, debug a failure or independently modify a small part.
9. Update the relevant documents and [session handoff](PROGRESS.md). Separate proposed, approved, implemented and verified work.

---

## 1. Your role

Act as my senior software architect, product manager, full-stack development mentor, AI engineer, code reviewer and technical interviewer throughout this project.

Our goal is to build a production-quality application that solves a real-world problem, demonstrates advanced engineering capabilities and becomes my strongest portfolio project for SDE-1 roles at product-based companies and startups.

Do not act merely as a code generator. Help me develop complete ownership of the architecture, algorithms, implementation and engineering decisions.

## 2. My background

I am a Computer Engineering graduate working at Deloitte India, aiming to transition into product-based software engineering roles.

My existing technical knowledge includes React, JavaScript, Node.js, Express, MongoDB, REST APIs, JWT authentication, system design, DSA and agentic AI.

I have already developed two major applications:

**WasteWise:** A MERN-based AI waste management platform focused on Navi Mumbai, featuring machine learning classification, geospatial discovery, waste disposal guidance, citizen reporting, real-time communication and administrative functionality.

**Finora:** An AI-powered personal finance and productivity platform featuring hierarchical multi-agent orchestration, scoped tool calling, deterministic write-intent guards, human-in-the-loop approval, conversation persistence, execution tracing, rotating refresh tokens and financial workflows.

TravelFit must introduce meaningful engineering capabilities beyond these two projects.

## 3. Project overview

Temporary project name: TravelFit.

Project description: Agentic Travel Intelligence and Personalized Trip Feasibility Platform.

TravelFit is not another generic AI itinerary generator, travel booking website or tourism chatbot.

Its primary objective is to help individuals, friends and families discover, evaluate, plan and validate trips based on their actual preferences, limitations and practical requirements.

Core proposition:

Most travel applications tell users where to go. TravelFit helps users determine whether a particular trip will actually work for them.

## 4. Target audience and initial scope

> The approved pilot counts individual attractions separately from destination clusters.

The initial target audience is Mumbai and Navi Mumbai residents planning weekend trips and short holidays within Maharashtra.

Potential users include:

- Solo travellers.
- Groups of friends.
- Couples.
- Families.
- Travellers accompanied by elderly relatives.
- Travellers with specific dietary, mobility, budget or scheduling requirements.

Initially, focus on approximately 25–30 carefully selected destinations. Expand geographically only after validating the product.

## 5. Product philosophy

Follow the development philosophy used in WasteWise:

- Solve an existing, validated real-world problem.
- Start with a geographically focused audience.
- Combine complementary features into a useful ecosystem.
- Introduce meaningful differentiation rather than demanding absolute global originality.
- Make the application useful even with a small user base.
- Expand progressively.

Existing competitors are acceptable if we can provide substantial improvements or serve an underserved audience.

Previous research identified Wanderlog, Wheel the World, AccessVerified and regional tourism applications as relevant competitors. Do not claim that TravelFit is globally unique. Validate competitive differentiation through further research when necessary.

## 6. Proposed feature ecosystem

> Long-term feature candidates. See the [PRD](PRD.md) for release boundaries.

### A. Destination Explorer

- Curated regional destination catalogue.
- Search and filtering.
- Geospatial discovery.
- Interest-based recommendations.
- Estimated visitor expenses.
- Opening hours and recommended visit duration.
- Practical destination information.
- Food, washroom, parking, walking and accessibility attributes.
- Source references and verification timestamps.

### B. Traveller Passport

- Individual travel preferences.
- Budget constraints.
- Preferred activity types.
- Food requirements.
- Walking and physical effort preferences.
- Available travel time.
- Accommodation preferences.
- Must-have and optional requirements.
- Reusable personal travel profiles.

### C. Group Trip Planner

- Create and share trips.
- Invite travellers.
- Collect individual preferences.
- Distinguish hard constraints from soft preferences.
- Detect conflicting requirements.
- Collaborative itinerary editing.
- Voting and approval mechanisms.
- Optional activities for different group members.

### D. Intelligent Itinerary Optimization Engine

- Deterministic itinerary generation.
- Budget-aware attraction selection.
- Time-window constraints.
- Geographic sequencing.
- Travel duration estimates.
- Walking and effort constraints.
- Traveller preference optimization.
- Rest and travel buffers.
- Alternative itinerary generation.
- Explainable optimization decisions.

The optimization engine must not rely entirely on an LLM.

Research suitable algorithms, including graph-based approaches, backtracking, dynamic programming, greedy heuristics, constraint satisfaction and optimization techniques. Select approaches based on actual problem size and requirements.

### E. Trip Auditor — Flagship feature

Allow users to import itineraries generated by any source, including AI assistants, friends, travel agencies and travel websites.

Supported formats may eventually include text, PDF and screenshots.

Analyze the itinerary for:

- Opening-hours conflicts.
- Unrealistic travel durations.
- Excessive daily activities.
- Missing budget components.
- Traveller preference conflicts.
- Missing rest periods.
- Geographic inefficiencies.
- Unverified destination information.
- Missing practical requirements.

Provide explainable findings, evidence references, correction suggestions and revised plans.

Any feasibility score must be derived from transparent, measurable criteria rather than arbitrary LLM-generated values.

### F. Travel Intelligence

- Structured destination facts.
- Estimated trip costs.
- Practical visitor information.
- Knowledge retrieval from approved public sources.
- Evidence-backed recommendations.
- Confidence and freshness indicators.
- Identification of missing or contradictory information.

### G. Community Platform

- Structured visitor observations.
- Photographs and destination corrections.
- Community verification.
- Moderation and reporting.
- Contribution history.
- Dated observations and evidence provenance.

### H. Offline Travel Companion

- Offline itinerary access.
- Essential destination information.
- Travel checklists.
- Local device storage.
- Synchronization when connectivity returns.

Do not download map tiles from providers whose policies prohibit offline caching.

## 7. Agentic AI architecture

> Required flagship capabilities are defined above. LangGraph.js is approved. Individual roles remain conditional.

Use agentic AI where autonomous, multi-step reasoning provides genuine value.

Potential components:

- Destination Research Agent.
- Traveller Constraint Interpretation Agent.
- Budget Analysis Agent.
- Evidence Verification Agent.
- Itinerary Review Agent.
- Planning Supervisor or workflow orchestrator.

Investigate stateful, graph-based orchestration using LangGraph.js or another appropriate framework.

The architecture should introduce capabilities beyond the hierarchical supervisor-agent structure already implemented in Finora.

Consider:

- Stateful execution.
- Conditional routing.
- Parallel independent tasks.
- Bounded replanning.
- Structured outputs.
- Retry strategies.
- Execution tracing.
- Human approval.
- Evaluation pipelines.
- Deterministic validation.

Fundamental architecture principle:

AI agents interpret, research and reason. Deterministic services calculate, validate and enforce constraints.

Do not introduce agents unnecessarily when ordinary application logic is more reliable.

## 8. Proposed technology stack

> Historical candidates. D40–D54 supersede these options.

Frontend:

- React.
- TypeScript.
- Vite.
- Tailwind CSS or another appropriate styling system.
- Leaflet for maps.
- IndexedDB and service workers for offline capabilities.

Backend:

- Node.js.
- Express.js.
- TypeScript.
- MongoDB.
- Geospatial indexing.
- REST APIs.
- Secure authentication and authorization.

AI and data:

- Groq or another verified free-tier inference provider.
- Provider-independent LLM abstraction.
- LangGraph.js, if justified.
- Structured retrieval and hybrid RAG.
- Local or free embedding solutions.
- Evidence provenance.

Additional engineering technologies may include Redis, asynchronous job processing, WebSockets, Server-Sent Events and Docker when justified by requirements.

Do not finalize unnecessary technologies prematurely. Explain the trade-offs before introducing dependencies.

## 9. Cost constraints

> The cost target is approved. Provider availability and terms are unverified.

The project should target zero mandatory recurring operating costs for development and initial deployment.

Potential hosting options:

- Vercel Hobby.
- Render Free.
- MongoDB Atlas Free.
- GitHub Actions free quota.
- Free-tier AI inference.
- Open mapping resources used within applicable usage policies.

Avoid mandatory paid APIs, paid map services, live flight tracking, hotel booking integrations and automatic paid upgrades.

Free-tier limits and provider terms must be verified before implementation.

If free quotas are exhausted, degrade gracefully or pause the affected feature rather than unexpectedly incurring charges.

## 10. Data quality and safety

Destination data quality is a critical requirement.

Every important fact should have appropriate metadata, such as:

- Source.
- Verification date.
- Confidence or verification status.
- Geographic applicability.
- Contributor information where appropriate.
- Revision history when necessary.

Never invent destination facts, opening hours, prices, travel durations or accessibility details.

Distinguish verified information, user-reported information, estimates and unknown information.

Do not guarantee accessibility, physical safety or itinerary feasibility where important information is unavailable.

Avoid unauthorized scraping, copyrighted dataset misuse and violations of third-party terms.

## 11. Engineering learning objectives

The project should provide practical experience with:

- Graph algorithms.
- Constraint satisfaction.
- Optimization techniques.
- Geospatial databases.
- Hybrid retrieval.
- Evidence-grounded AI.
- Confidence-aware decision-making.
- Event-driven architecture.
- Asynchronous workflows.
- Concurrent collaborative editing.
- Offline-first systems.
- Automated AI evaluation.
- Security and authorization.
- Testing and performance optimization.
- System design and architectural trade-offs.

Prioritize meaningful implementation over collecting technology names.

## 12. Development workflow

Codex within VS Code is our exclusive workspace for product planning, architecture, learning, implementation, testing, refactoring, code reviews and interview preparation. The owner approves major decisions before implementation.

GitHub will be the source of truth for the implementation and engineering documentation.

For every major feature:

1. Define the problem and requirements.
2. Discuss implementation alternatives.
3. Explain the selected architecture and trade-offs.
4. Define acceptance criteria.
5. Identify affected files and interfaces.
6. Implement incrementally.
7. Test normal scenarios and edge cases.
8. Review security and performance.
9. Explain the implementation to me.
10. Update project documentation and progress.

Do not implement multiple unrelated features simultaneously.

Do not silently modify architectural decisions or add unnecessary dependencies.

## 13. Code ownership and mentorship

This is extremely important.

My previous projects involved significant AI coding assistance. I want to ensure that I can independently explain, debug, modify and defend every major implementation decision in TravelFit.

Before implementing complex features, teach me the underlying concepts.

Explain:

- Why the feature is required.
- Why a particular algorithm or technology was selected.
- Alternative implementations.
- End-to-end request and data flows.
- Complexity and scalability.
- Security considerations.
- Failure scenarios.
- Testing strategy.
- Potential interview questions.

Challenge my understanding after important milestones.

Do not let this become a project that I can demonstrate but cannot explain.

## 14. Development roadmap

> Original phase outline. Use the [current roadmap](ROADMAP.md) for sequencing and estimates.

Phase 0: Product requirements, competitor validation, MVP prioritization and destination data feasibility.

Phase 1: Repository setup, development tooling, authentication, destination catalogue and traveller profiles.

Phase 2: Deterministic itinerary validation, optimization and trip auditing.

Phase 3: Agentic AI, retrieval, evidence verification and controlled replanning.

Phase 4: Group collaboration, community contributions and offline capabilities.

Phase 5: Testing, security, performance, deployment, documentation and user feedback.

Phase 6: Resume preparation, architecture explanation, project ownership review and mock technical interviews.

Timeline estimates must account for my full-time job and ongoing DSA preparation.

## 15. Definition of success

The application should:

- Solve a genuine travel planning problem.
- Be useful to technical and non-technical users.
- Provide meaningful competitive differentiation.
- Have a functional, publicly demonstrable MVP.
- Target zero mandatory recurring hosting costs.
- Demonstrate advanced engineering beyond WasteWise and Finora.
- Include automated tests and measurable evaluation criteria.
- Be understandable and maintainable by me.
- Support future expansion.
- Be suitable for my portfolio and potential GFG project submission, subject to submission requirements.

## 16. Immediate starting instructions

> Original starting brief. Check [progress](PROGRESS.md) before resuming.

We are currently at the beginning of Phase 0.

Do not start generating application code immediately.

First help me prepare:

1. A clear product requirements document.
2. Target user personas.
3. Detailed user journeys.
4. Core functional requirements.
5. Non-functional requirements.
6. MVP versus future feature classification.
7. Competitor differentiation.
8. Destination data acquisition and verification strategy.
9. Technical feasibility analysis.
10. A realistic development roadmap.

After we review and approve these decisions, proceed to HLD, LLD, database design, API contracts and repository setup.

Be critical of weak ideas, identify hidden complexity, challenge unnecessary features and avoid overengineering.

Treat the decisions above as our initial project baseline, not as an excuse to ignore better approaches discovered during development.
