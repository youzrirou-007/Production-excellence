import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

// Limit the JSON body size so a huge payload can't exhaust server memory.
app.use(express.json({ limit: '1mb' }));

// --- Simple in-memory rate limiter (per IP) for the AI endpoints ---
// Protects the paid Gemini quota from being drained by a flood of requests. Suitable for a
// single-process ERP server; for multi-instance, move this to a shared store (Redis) later.
const AI_RATE_WINDOW_MS = 60_000; // 1 minute
const AI_RATE_MAX = 20;           // max AI calls per IP per window
const aiHits = new Map<string, number[]>();

function aiRateLimiter(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const hits = (aiHits.get(ip) || []).filter(t => now - t < AI_RATE_WINDOW_MS);
  if (hits.length >= AI_RATE_MAX) {
    return res.status(429).json({ error: "Trop de requêtes. Réessayez dans une minute." });
  }
  hits.push(now);
  aiHits.set(ip, hits);
  next();
}

// Periodically purge stale IP entries so the map doesn't grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [ip, hits] of aiHits.entries()) {
    const fresh = hits.filter(t => now - t < AI_RATE_WINDOW_MS);
    if (fresh.length === 0) aiHits.delete(ip); else aiHits.set(ip, fresh);
  }
}, 5 * 60_000).unref?.();

// --- Super-admin gate for AI endpoints ---
// The AI analyses are reserved for the super-admin only (keeps the paid Gemini quota under the
// control of a single person). The client sends the signed-in user's email in `requesterEmail`;
// the server refuses anyone else. NOTE: this is a lightweight check — a technical attacker could
// spoof the email since it isn't a verified signed token yet. A future step replaces this with a
// real Firebase ID-token verification (firebase-admin). The rate limiter above still applies.
const SUPER_ADMIN_EMAIL = 'youzrirou@gmail.com';

function requireSuperAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const email = String(req.body?.requesterEmail || '').toLowerCase().trim();
  if (email !== SUPER_ADMIN_EMAIL) {
    return res.status(403).json({ error: "Accès refusé : les analyses IA sont réservées au super-administrateur." });
  }
  next();
}

// Règles de cadrage communes à TOUTES les analyses IA :
// uniquement les données de la plateforme, zéro invention, zéro spéculation souterraine.
const GROUNDING_RULES = `
RÈGLES ABSOLUES (À RESPECTER IMPÉRATIVEMENT) :
1. SOURCE UNIQUE : base-toi EXCLUSIVEMENT sur les données JSON fournies. Il est INTERDIT d'inventer, d'estimer ou de supposer un chiffre, un nom, un chantier ou un fait absent des données.
2. ZÉRO SPÉCULATION SOUTERRAINE : tu ne disposes d'AUCUNE information sur la géologie, la nature de la roche, la géomécanique, la ventilation, l'hydrogéologie ou la stabilité des galeries — n'en parle JAMAIS. Analyse uniquement les indicateurs opérationnels fournis (métrage prévu/réalisé, wagons, explosifs ANFO/Tovex/amorces, rendements, taux de réalisation, personnel, engins, dates, secteurs).
3. CHIFFRES EXACTS : appuie chaque affirmation sur une valeur précise des données (cite-la).
4. DONNÉES INSUFFISANTES : si les données ne permettent pas de conclure, dis-le clairement. Ne comble JAMAIS un manque par des généralités ou des connaissances externes.
5. Réponds en français, de façon concise et strictement factuelle.
`;

// API health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// Lazy initialization for Gemini
let aiClient: GoogleGenAI | null = null;
function getAI(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.warn("WARNING: GEMINI_API_KEY is not set. AI features will fail if invoked.");
    }
    aiClient = new GoogleGenAI({
      apiKey: apiKey || "dummy-key",
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

// Helper for retrying AI calls
function sanitizeBannedWords(text: string): string {
  return text
    .replace(/jumbos/g, "perforateurs Montabert T23")
    .replace(/Jumbos/g, "perforateurs Montabert T23")
    .replace(/jumbo/g, "perforateur pneumatique Montabert T23")
    .replace(/Jumbo/g, "perforateur pneumatique Montabert T23")
    .replace(/JUMBOS/g, "PERFORATEURS MONTABERT T23")
    .replace(/JUMBO/g, "PERFORATEUR PNEUMATIQUE MONTABERT T23");
}

async function generateWithRetry(modelName: string, prompt: string, schema: any, retries: number = 3) {
  const ai = getAI();
  for (let i = 0; i <= retries; i++) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: schema,
          temperature: 0.15
        }
      });
      const text = response.text || "{}";
      return JSON.parse(sanitizeBannedWords(text));
    } catch (error: any) {
      const isUnavailable = error.message?.includes("503") || error.message?.includes("UNAVAILABLE");
      if (i === retries) throw error;
      
      const waitTime = isUnavailable ? 5000 * (i + 1) : 2000 * (i + 1);
      console.warn(`AI Retry ${i+1}/${retries} after ${isUnavailable ? '503' : 'error'}:`, error.message);
      await new Promise(r => setTimeout(r, waitTime + Math.random() * 1000)); 
    }
  }
}

// Vision IA Endpoint: Strategic Synthesis
app.post("/api/ia/vision", aiRateLimiter, requireSuperAdmin, async (req, res) => {
  try {
    const { productionData, maintenanceData, safetyData, prompt } = req.body || {};
    if (typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: "Requête invalide : 'prompt' est requis." });
    }
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: "gemini-2.0-flash",
      config: { temperature: 0.15 },
      contents: `
        ${GROUNDING_RULES}

        Tu es l'IA Vision d'HYDROMINES, l'analyste opérationnel d'un sous-traitant minier.
        Analyse STRICTEMENT les données ci-dessous et réponds à la demande :

        Données de production : ${JSON.stringify(productionData)}
        Données de maintenance : ${JSON.stringify(maintenanceData)}
        Données de sécurité : ${JSON.stringify(safetyData)}

        Demande de l'utilisateur : ${prompt}

        Fournis une analyse factuelle fondée UNIQUEMENT sur ces chiffres : tendances observées, écarts/anomalies chiffrés, et opportunités d'optimisation justifiées par les données. Si une information n'est pas dans les données, ne la traite pas.
        IMPORTANT : n'utilise jamais les mots "jumbo"/"Jumbo"/"jumbos" ; désigne cet engin par "perforateur pneumatique Montabert T23" (singulier) ou "perforateurs Montabert T23" (pluriel).
      `
    });

    res.json({ result: sanitizeBannedWords(response.text) });
  } catch (error: any) {
    console.error("Vision IA Error:", error);
    res.status(500).json({ error: error.message });
  }
});

// Audit/Fraud Detection Endpoint
app.post("/api/ia/audit", aiRateLimiter, requireSuperAdmin, async (req, res) => {
  try {
    const { contextData } = req.body || {};
    if (contextData === undefined || contextData === null) {
      return res.status(400).json({ error: "Requête invalide : 'contextData' est requis." });
    }

    const schema = {
      type: Type.OBJECT,
      properties: {
        score: { type: Type.NUMBER },
        justification: { type: Type.STRING },
        flags: { type: Type.ARRAY, items: { type: Type.STRING } }
      },
      required: ["score", "justification"]
    };

    const prompt = `
        ${GROUNDING_RULES}

        Analyse les données opérationnelles suivantes pour détecter d'éventuelles anomalies, incohérences ou schémas suspects, UNIQUEMENT à partir des chiffres fournis (ex. écarts prévu/réalisé anormaux, incohérences gasoil vs production, avancements impossibles au vu des données, modifications fréquentes). Ne signale QUE ce que les données démontrent.

        Données à analyser : ${JSON.stringify(contextData)}

        Renvoie un score de 0 à 100 (100 = très suspect) et une justification brève ; chaque point doit s'appuyer sur une valeur précise des données.
        IMPORTANT : n'utilise jamais les mots "jumbo"/"Jumbo"/"jumbos" ; utilise "perforateur pneumatique Montabert T23" (singulier) ou "perforateurs Montabert T23" (pluriel).
    `;

    const result = await generateWithRetry("gemini-2.0-flash", prompt, schema);
    res.json(result);
  } catch (error: any) {
    console.error("IA Audit Error:", error);
    res.status(500).json({ error: error.message });
  }
});

// Assistant IA Endpoint: Improvement Suggestions
app.post("/api/ia/assistant", aiRateLimiter, requireSuperAdmin, async (req, res) => {
  try {
    const { skillId, customPrompt, appContext } = req.body || {};
    if (appContext === undefined || appContext === null) {
      return res.status(400).json({ error: "Requête invalide : 'appContext' est requis." });
    }

    let systemPrompt = "";
    if (skillId === 'metier') {
      systemPrompt = "Focus on mining operations excellence: safety, efficiency, equipment utilization, and drilling quality.";
    } else if (skillId === 'app') {
      systemPrompt = "Focus on application improvement: UI/UX, feature richness, performance, and user productivity.";
    } else {
      systemPrompt = "Provide a holistic improvement plan covering both technical and operational excellence.";
    }

    const schema = {
      type: Type.OBJECT,
      properties: {
        suggestions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING },
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              description_fr: { type: Type.STRING },
              impact: { type: Type.STRING, enum: ["High", "Medium", "Low"] }
            },
            required: ["category", "title", "description", "impact"]
          }
        }
      },
      required: ["suggestions"]
    };

    const prompt = `
        ${GROUNDING_RULES}

        Tu es l'expert stratégie d'HYDROMINES.
        Contexte applicatif (données réelles) : ${appContext}
        Axe stratégique : ${systemPrompt}
        Demande spécifique de l'utilisateur : ${customPrompt}

        Génère 4 à 5 suggestions d'amélioration structurées et actionnables. Chaque suggestion DOIT découler d'une tendance ou d'un écart réellement observé dans les données fournies (interdiction de donner des conseils génériques non liés aux chiffres). Champs : category, title, description (+ description_fr), impact (High/Medium/Low).
        IMPORTANT : n'utilise jamais les mots "jumbo"/"Jumbo"/"jumbos" ; utilise "perforateur pneumatique Montabert T23" (singulier) ou "perforateurs Montabert T23" (pluriel).
    `;

    const result = await generateWithRetry("gemini-2.0-flash", prompt, schema);
    res.json(result);
  } catch (error: any) {
    console.error("Assistant IA Error:", error);
    res.status(500).json({ error: error.message });
  }
});

// Expert Panel Endpoint: Contextualized persona analysis
app.post("/api/ia/expert-analysis", aiRateLimiter, requireSuperAdmin, async (req, res) => {
  try {
    const { expertName, profile, dataContext } = req.body || {};
    if (dataContext === undefined || dataContext === null) {
      return res.status(400).json({ error: "Requête invalide : 'dataContext' est requis." });
    }

    const schema = {
      type: Type.OBJECT,
      properties: {
        analysis: { type: Type.STRING },
        anomalies: { type: Type.ARRAY, items: { type: Type.STRING } },
        suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
        logic: { type: Type.STRING }
      },
      required: ["analysis", "anomalies", "suggestions", "logic"]
    };

    const prompt = `
        ${GROUNDING_RULES}

        Tu es ${expertName} (${profile}). Tu interviens EXCLUSIVEMENT comme analyste des données opérationnelles fournies, sous l'angle de ta spécialité — et NON comme consultant théorique. Tu ne commentes JAMAIS la géologie, la roche ou les conditions souterraines : tu ne disposes que des chiffres ci-dessous.

        Données : ${JSON.stringify(dataContext)}

        Réponds en français, au format JSON, avec :
        1. analysis : synthèse factuelle fondée sur les chiffres.
        2. anomalies : écarts/incohérences réellement présents dans les données (chiffrés).
        3. suggestions : actions concrètes justifiées par ces données.
        4. logic : la méthode d'analyse appliquée aux données (pas de théorie externe).
        IMPORTANT : n'utilise jamais les mots "jumbo"/"Jumbo"/"jumbos" ; utilise "perforateur pneumatique Montabert T23" (singulier) ou "perforateurs Montabert T23" (pluriel).
    `;

    const result = await generateWithRetry("gemini-2.0-flash", prompt, schema);
    res.json(result);
  } catch (error: any) {
    console.error(`Expert Analysis Error:`, error);
    res.status(500).json({ error: error.message });
  }
});


async function startServer() {
  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Global error handler — MUST be registered after all routes/middleware and BEFORE listen,
  // otherwise Express never routes errors to it. The stack trace is exposed only when DEBUG is
  // explicitly enabled (never leak internal paths by default).
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("Global Error Handler:", err);
    res.status(500).json({
      error: err.message || "Internal Server Error",
      stack: process.env.DEBUG_ERRORS === "true" ? err.stack : undefined
    });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
