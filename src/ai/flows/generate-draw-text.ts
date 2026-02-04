'use server';
/**
 * @fileOverview An AI flow for generating text for a mutual knockout scenario.
 */
import { ai } from '@/ai/genkit';
import { z } from 'zod';

const drawTextPrompt = ai.definePrompt({
    name: 'drawTextPrompt',
    model: 'googleai/gemini-2.5-flash',
    output: { format: 'text' },
    prompt: `You are a fantasy narrator. A hero has defeated a monster but has also fallen in the same moment of combat. Write a short, epic paragraph (2-3 sentences) describing their heroic, mutual fall. Write in the second person ("You..."). The tone should be one of a pyrrhic victory, emphasizing the sacrifice and the hard-won success.`,
});

export async function generateDrawText(): Promise<string> {
    const { text } = await drawTextPrompt();
    return text;
}