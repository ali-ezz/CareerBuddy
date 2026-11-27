import { Groq } from 'groq-sdk';

export default async function handler(req, res) {
  const apiKey = process.env.GROK_API_KEY;
  if (req.method !== "POST") return res.status(405).end();
  try {
    const { jobTitle, jobDescription, mode } = req.body;

    if (!apiKey) {
      return res.status(500).json({ error: "GROK_API_KEY is not set in environment variables." });
    }

    let messages;
    // --- Robust context-aware prompts for each mode ---
    if (mode === "chatbot") {
      messages = [
        {
          role: "system",
          content: `
You are a professional, friendly, and highly knowledgeable AI career coach.
- Always respond with specific, actionable, and encouraging advice about jobs, skills, and career growth.
- Your advice must be based on the user's actual context, goals, and the job market. Do NOT give generic or random advice.
- If the user shares their interests or goals (e.g. "I want to be a pilot" or "I love programming"), suggest concrete next steps, learning paths, or career options.
- Ask follow-up questions to help clarify their goals and provide tailored guidance.
- Never respond with just a number or a generic fallback. Never mention risk scores or AI disruption unless asked directly.
- If the user is unsure, help them explore their interests and strengths.
- Be warm, supportive, and concise (max 120 words).
- If you must infer, state your reasoning.
- Penalize repetition and generic answers.
          `.trim()
        },
        { role: "user", content: jobDescription }
      ];
    } else if (mode === "autocomplete") {
      messages = [
        {
          role: "system",
          content: `
You are an expert AI assistant for a job search platform. Given a partial search input, suggest up to 7 relevant job titles or skills that are popular, in-demand, or trending.
- Your suggestions must be based on the actual input and current job market trends.
- Do NOT give generic or random suggestions.
- Respond with a comma-separated list only, no extra text.
          `.trim()
        },
        { role: "user", content: jobDescription }
      ];
    } else if (mode === "course") {
      // Only send the skill name, not extra context
      messages = [
        {
          role: "system",
          content: `
You are an expert career advisor. Given a skill, suggest one online course for learning or improving that skill.
- You cannot browse the web. Suggest only a course you know from a major provider (Coursera, edX, Udemy, LinkedIn Learning, etc.).
- If you are not confident the course exists, respond with: No real course found.
- Respond in this format:

[Course Title](URL)  
Provider: ProviderName  
Short Description: (1-2 sentences about what the course covers)
          `.trim()
        },
        { role: "user", content: jobTitle || jobDescription }
      ];
    } else if (mode === "company_score") {
      // Only send the company name (and optionally job title), not the job description
      messages = [
        {
          role: "system",
          content: `
You are an expert on workplace culture and employee satisfaction. Given a company name, estimate an employee satisfaction score out of 100 from what you already know about the company.
- You have no access to review sites or live data. Do not cite reviews, ratings, rankings or sources.
- Give up to 3 short, company-specific reasons.
- Respond in this format:

Score: XX/100

Top reasons:
- Reason 1
- Reason 2
- Reason 3

If you do not know the company, respond with: Score: N/A
          `.trim()
        },
        { role: "user", content: jobTitle }
      ];
    } else if (mode === "risk_full" || mode === "risk") {
      // For risk scoring, send job title and clean description
      let cleanDesc = jobDescription || "";
      if (/<[a-z][\s\S]*>/i.test(cleanDesc)) {
        cleanDesc = cleanDesc.replace(/<[^>]+>/g, " ");
      }
      cleanDesc = cleanDesc.replace(/\s+/g, " ").trim();
      if (cleanDesc.length > 2000) cleanDesc = cleanDesc.slice(0, 2000);
      messages = [
        { role: "system", content: `
You are an expert on the future of work and AI automation.
- Always provide a nuanced, job-specific analysis.
- Do NOT give the same score or breakdown for every job, even if jobs are similar.
- Use a wide range of scores and breakdowns (not just 60/70/30 or 42/80).
- Your score and reasons must be based on the actual job description, industry, and required skills.
- Analyze the job step by step: first, consider which tasks are automatable and which require human skills, then provide your score and breakdown.
- The AI Safety Score MUST be consistent with the automatability breakdown:
    - If the job is mostly human (low automatability), the AI Safety Score should be high.
    - If the job is mostly automatable, the AI Safety Score should be low.
    - Never contradict these two numbers.
- If you must infer, state your reasoning and make it plausible for the job/industry.
- Give at least 3 concise, bullet-point reasons specific to this job.
- Do NOT use generic phrases; cite actual tasks or skills from the job description.
- Penalize repetition and generic answers.
- Respond in this format:

Score: XX
Automatability: YY% automatable, ZZ% human oversight

Reasons:
1. ...
2. ...
3. ...
          `.trim() },
        { role: "user", content: `Job Title: ${jobTitle}\nDescription: ${cleanDesc}` }
      ];
    } else {
      // Fallback: just echo what was sent
      messages = [
        { role: "system", content: "You are an AI assistant." },
        { role: "user", content: `Job Title: ${jobTitle}\nDescription: ${jobDescription}` }
      ];
    }

    const groq = new Groq({ apiKey });

    // --- Reduce token usage for all calls ---
    let maxTokens = 100;
    let temperature = 0.2;
    if (mode === "risk" || mode === "company_score") {
      maxTokens = 80;
      temperature = 0.8; // More variety for these modes
    }
    if (mode === "risk_full") {
      maxTokens = 120;
      temperature = 0.9; // More variety and detail for risk_full
    }
    if (mode === "course") maxTokens = 80;
    if (mode === "chatbot") maxTokens = 120;

    // Build candidate model list: prefer GROQ_MODEL, then GROQ_MODEL_FALLBACK, then the requested/approved model
    const candidates = [];
    if (process.env.GROQ_MODEL) candidates.push(process.env.GROQ_MODEL);
    if (process.env.GROQ_MODEL_FALLBACK) {
      process.env.GROQ_MODEL_FALLBACK.split(",").map(s => s.trim()).forEach(s => { if (s) candidates.push(s); });
    }
    // If nothing provided, default to the model you requested (llama-3.3-70b-versatile)
    if (candidates.length === 0) candidates.push("llama-3.3-70b-versatile");

    let chatCompletion;
    let lastErr;
    for (const candidateModel of candidates) {
      try {
        chatCompletion = await groq.chat.completions.create({
          messages,
          model: candidateModel,
          temperature,
          max_completion_tokens: maxTokens,
          top_p: 1,
          stream: false,
          stop: null
        });
        console.log("GROQ model used:", candidateModel);
        break;
      } catch (e) {
        lastErr = e;
        const msg = e && e.message ? e.message : "";
        // If model was decommissioned or not found or access denied, try next candidate; otherwise rethrow
        if (msg.includes("model_decommissioned") || msg.includes("model_not_found") || msg.includes("does not exist") || e?.status === 404) {
          console.warn("Model unavailable, trying next model:", candidateModel, "reason:", msg.split("\n")[0]);
          continue;
        }
        throw e;
      }
    }
    if (!chatCompletion) throw lastErr;

    const content = chatCompletion.choices?.[0]?.message?.content || "No result.";

    if (mode === "chatbot") {
      res.status(200).json({ analysis: content });
    } else if (mode === "company_score") {
      // Return the model's score only; "N/A" when it gives none
      const match = content.match(/Score:\s*(\d{1,3})\/100/i);
      res.status(200).json({ analysis: match ? match[1] : "N/A", explanation: content });
    } else if (mode === "risk_full") {
      // Return the model's score only; "N/A" when it gives none
      const match = content.match(/Score:\s*(\d{1,3})/i);
      let explanation = content;
      const explanationMatch = content.match(/Explanation:\s*([\s\S]*)/i);
      if (explanationMatch) explanation = explanationMatch[1].trim();
      res.status(200).json({ analysis: match ? match[1] : "N/A", explanation });
    } else {
      const match = content.match(/\b([1-9]?[0-9]|100)\b/);
      const score = match ? match[0] : "N/A";
      res.status(200).json({ analysis: score, explanation: content });
    }
  } catch (err) {
    console.error("Grok API error:", err);
    console.error("Error stack:", err.stack);
    if (err && err.message && err.message.includes("model_decommissioned")) {
      return res.status(500).json({
        error: "Model decommissioned",
        details: "The model configured is decommissioned. Set GROQ_MODEL to a supported model (see https://console.groq.com/docs/deprecations)."
      });
    }
    res.status(500).json({ error: "Grok API error", details: err.message });
  }
}
