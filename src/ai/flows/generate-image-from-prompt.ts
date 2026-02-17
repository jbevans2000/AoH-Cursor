
'use server';
/**
 * @fileOverview An AI flow for generating images from a text prompt.
 */
import { ai } from '@/ai/genkit';
import { z } from 'zod';

const ImagePromptInputSchema = z.object({
  promptText: z.string().describe('The text prompt to generate an image from.'),
});

export async function generateImageFromPrompt(promptText: string): Promise<string> {
    if (!promptText) {
        throw new Error("Prompt text cannot be empty.");
    }
    try {
        const { media } = await ai.generate({
            model: 'googleai/imagen-4.0-fast-generate-001',
            prompt: promptText,
            output: { format: 'media' },
        });
        
        if (!media?.url) {
            throw new Error("The AI failed to generate a valid image.");
        }
        
        return media.url;

    } catch (error: any) {
        console.error("Error in generateImageFromPrompt flow:", error);
        throw new Error(`An error occurred during image generation: ${error.message}`);
    }
}
