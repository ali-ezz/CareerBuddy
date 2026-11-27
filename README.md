# CareerBuddy

CareerBuddy is a web app that lists remote jobs and asks a language model to estimate how exposed each job is to automation.

Live site: https://career-buddy-with-ai.vercel.app

![CareerBuddy job grid showing remote job cards with title, company, location, contract type and an automation score still loading](docs/images/careerbuddy-jobs.png)

## What it does

The front end loads remote job listings from the [Remotive API](https://remotive.com/). A serverless function sends job details to a model hosted by [Groq](https://groq.com/) and returns its answer. All scores and advice are model output, not measurements.

## Features

- Remote job listings with keyword search, search suggestions, and grid or list view
- Filters for experience level, location and salary range, and sorting by relevance, date, salary or score
- An "AI Safety Score" and automatability breakdown for each job (model estimate)
- A company score in the job details view (model estimate, not review data)
- Course ideas for a job's skills (model suggestions, not checked against any catalogue)
- A chat panel for career questions
- A "Skills in Demand" list counted from the jobs currently loaded

## How it works

```mermaid
flowchart LR
  B["Browser<br>index.html + script.js"] -->|"GET /api/jobFetcher"| J["Vercel function<br>api/jobFetcher.js"]
  J --> R["Remotive API"]
  B -->|"POST /api/grok"| G["Vercel function<br>api/grok.js"]
  G --> Q["Groq API"]
```

## Setup and run

You need Node.js 18 or newer, a [Groq API key](https://console.groq.com/keys) and a Vercel account for the CLI.

```bash
git clone https://github.com/ali-ezz/CareerBuddy.git
cd CareerBuddy
npm install
```

Create a `.env` file in the project root. It is ignored by Git.

```env
GROK_API_KEY=your-groq-api-key
```

The variable is spelled `GROK_API_KEY`, but it holds a **Groq** key (not an xAI Grok key).

| Variable | Required | Purpose |
| --- | --- | --- |
| `GROK_API_KEY` | Yes, for AI features | Groq API key |
| `GROQ_MODEL` | No | Model to use; the default is `llama-3.3-70b-versatile` |
| `GROQ_MODEL_FALLBACK` | No | Comma-separated models to try if a model is unavailable. If you set only this one, the default model is not tried |

Run locally:

```bash
npm run dev
```

## Deploy

1. Import the repository into [Vercel](https://vercel.com/new). No build step is needed; the files in `api/` become serverless functions.
2. Add `GROK_API_KEY` under the project's environment variables.
3. Deploy. Later pushes to `main` redeploy the site once the repository is connected.

After changing an environment variable, redeploy so the functions pick it up.

## What was checked

Checked on 27 November 2026, on the live site:

- The page returns HTTP 200 and shows job cards loaded from Remotive.
- `/api/grok` returned an "Invalid API Key" error from Groq, so **the AI features were not working** on the live site at that time. Job cards showed "Loading..." instead of a score.

Not verified: the AI features with a valid key, local development, filters and sorting, and the default model's availability. The project has no automated tests.

## Limitations

- Scores, company ratings, course suggestions and chat answers come from a language model. They can be wrong, can change between requests and should not drive career decisions.
- The model has no web access, so a suggested course may not exist.
- `/api/grok` has no authentication or rate limit. Anyone who finds the endpoint can use your Groq quota.
- The page requests a score for each listed job, so a free Groq key can hit rate limits.
- Experience level and skills are guessed from the job text.
- Job data depends on the Remotive API and its terms of use.

## Project structure

```text
.
├── api/
│   ├── grok.js          # Calls Groq
│   └── jobFetcher.js    # Fetches jobs from Remotive
├── docs/images/         # Screenshot
├── index.html           # Page markup
├── script.js            # Front-end logic
├── style.css            # Styles
└── package.json
```

## Data sources

- Job listings: [Remotive](https://remotive.com/)
- Model responses: [Groq](https://groq.com/)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).
