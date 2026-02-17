
'use server';
/**
 * @fileOverview An AI flow for generating images from a text prompt, with optional image reference.
 */
import { ai } from '@/ai/genkit';
import { z } from 'zod';

interface ImagePromptInput {
  promptText: string;
  referenceImageUrl?: string;
}

export async function generateImageFromPrompt({ promptText, referenceImageUrl }: ImagePromptInput): Promise<string> {
    if (!promptText) {
        throw new Error("Prompt text cannot be empty.");
    }

    try {
        let media;
        if (referenceImageUrl) {
            // Image-to-image generation
            const response = await ai.generate({
                model: 'googleai/gemini-2.5-flash-image',
                prompt: [
                    { media: { url: referenceImageUrl } },
                    { text: promptText },
                ],
                config: {
                    responseModalities: ['TEXT', 'IMAGE'],
                },
            });
            media = response.media;
        } else {
            // Text-to-image generation
            const response = await ai.generate({
                model: 'googleai/imagen-4.0-fast-generate-001',
                prompt: promptText,
                output: { format: 'media' },
            });
            media = response.media;
        }
        
        if (!media?.url) {
            throw new Error("The AI failed to generate a valid image.");
        }
        
        return media.url;

    } catch (error: any) {
        console.error("Error in generateImageFromPrompt flow:", error);
        throw new Error(`An error occurred during image generation: ${error.message}`);
    }
}
