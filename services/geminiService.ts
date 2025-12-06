import { GoogleGenAI } from "@google/genai";
import { Tournament } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

export const generateTournamentHype = async (tournament: Tournament): Promise<string> => {
  if (!process.env.API_KEY) {
    return "Join the arena. Prove your worth. Win the loot.";
  }

  try {
    const prompt = `
      You are a hype announcer for a cyberpunk battle royale tournament called 'LootZone'.
      Generate a short, punchy, high-energy 2-sentence intro for a tournament with these specs:
      Name: ${tournament.name}
      Mode: ${tournament.mode}
      Entry Fee: ₹${tournament.entry_fee}
      Max Players: ${tournament.max_players}
      
      Tone: Gen Z, slang allowed (bruv, lit, drop in), aggressive but welcoming.
      Do NOT mention specific dates. Focus on the stakes and the glory.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    return response.text || "Drop. Loot. Win.";
  } catch (error) {
    console.error("Gemini Hype Error:", error);
    return "System Glitch. Just drop and win.";
  }
};

export const analyzeDispute = async (reportText: string, reporterRank: string): Promise<string> => {
  if (!process.env.API_KEY) return "AI Analysis unavailable. Manual review required.";

  try {
    const prompt = `
      Analyze this cheating report for a gaming tournament.
      Reporter Rank: ${reporterRank}
      Report: "${reportText}"
      
      Provide a brief assessment (1 sentence) on whether this sounds credible based on typical cheat patterns (aimbot, wallhack) or just salt.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    return response.text || "Analysis pending.";
  } catch (error) {
    return "Manual review required.";
  }
};