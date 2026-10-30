import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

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
app.post("/api/ia/vision", async (req, res) => {
  try {
    const { productionData, maintenanceData, safetyData, prompt } = req.body;
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: "gemini-2.0-flash",
      config: { temperature: 0.15 },
      contents: `
        ${GROUNDING_RULES}

        Tu es l'IA Vision d'EXCELLENCE, l'analyste opérationnel d'un sous-traitant minier.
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
app.post("/api/ia/audit", async (req, res) => {
  try {
    const { contextData } = req.body;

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
app.post("/api/ia/assistant", async (req, res) => {
  try {
    const { skillId, customPrompt, appContext } = req.body;
    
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

        Tu es l'expert stratégie d'EXCELLENCE.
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
app.post("/api/ia/expert-analysis", async (req, res) => {
  try {
    const { expertName, profile, dataContext } = req.body;
    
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

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Global error handler for JSON responses
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("Global Error Handler:", err);
    res.status(500).json({ 
      error: err.message || "Internal Server Error",
      stack: process.env.NODE_ENV === "production" ? undefined : err.stack
    });
  });
}

startServer();
