'use server';
/**
 * @fileOverview An AI flow for generating defeat text.
 */
import { ai } from '@/ai/genkit';
import { z } from 'zod';

const defeatTextPrompt = ai.definePrompt({
    name: 'defeatTextPrompt',
    model: 'googleai/gemini-2.5-flash',
    output: { format: 'text' },
    prompt: `You are a fantasy narrator. A hero has been defeated in combat. Write a short, dramatic, but encouraging paragraph (2-3 sentences) describing their valiant fall and the lesson learned. Write in the second person ("You..."). The tone should be inspiring, not punishing, emphasizing that even in defeat, a hero grows stronger.`,
});

export async function generateDefeatText(): Promise<string> {
    const { text } = await defeatTextPrompt();
    return text;
}

    